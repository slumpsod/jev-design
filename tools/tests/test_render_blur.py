"""The renderer's motion blur passes end to end with a stand-in for the browser: a tiny film drawn by numpy, so the
pass order, the refinement, the cut handling and the ffmpeg encode are checked without Playwright or Chromium.
python -m unittest discover tools/tests (needs ffmpeg)."""
import asyncio
import base64
import io
import shutil
import subprocess
import sys
import tempfile
import types
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import render_motion as rm  # noqa: E402

W, H, FPS, DUR, CUT = 320, 180, 30, 1.0, 0.7


def draw(t):
    """The stand-in film: a 40 px block crossing at 240 px/s until the cut at 0.7 s, then a 6 px spark jumping 30 px a
    frame on a lighter ground."""
    if t < CUT:
        im = np.full((H, W, 3), 20, np.uint8)
        x = int(round(20 + 240 * t))
        im[60:100, x:x + 40] = 235
    else:
        im = np.full((H, W, 3), 90, np.uint8)
        x = int(round(10 + 900 * (t - CUT)))
        im[80:86, x:x + 6] = 255
    return im


def jpeg_b64(im):
    b = io.BytesIO()
    Image.fromarray(im).save(b, "JPEG", quality=95)
    return base64.b64encode(b.getvalue()).decode()


class FakePage:
    async def evaluate(self, js):
        return {"window.__motion.grade || null": None, "window.__motion.sounds || []": [], "window.__motion.music || null": None,
                "window.__motion.shutter ?? null": None, "window.__motion.cuts || []": [CUT]}[js]


class FakeBrowser:
    async def close(self):
        pass


class Harness(unittest.TestCase):
    def setUp(self):
        self.order = []           # each browser's moments, in the order it shot them
        async def open_film(pw, film, scale=1.0):
            return FakeBrowser(), FakePage(), {"w": W, "h": H, "fps": FPS, "duration": DUR, "lastMove": DUR}, []
        async def shoot_frames(pw, film, scale, frames, fps, buf, ready, quality=94):
            seen = []
            for i in frames:
                seen.append(i / fps)
                buf[i] = jpeg_b64(draw(i / fps))
                ready.set()
                await asyncio.sleep(0)
            self.order.append(seen)
            return [], "fake GPU"
        async def shoot_samples(pw, film, scale, jobs, first, samples, ready):
            seen = []
            for i, t, times in jobs:
                got = samples.setdefault(i, {})
                for s in times:
                    seen.append(s)
                    got[s] = base64.b64decode(first[i]) if abs(s - t) < 1e-9 else base64.b64decode(jpeg_b64(draw(s)))
                await asyncio.sleep(0)
            self.order.append(seen)
            return [], "fake GPU"
        self.patches = {"open_film": open_film, "_shoot_frames": shoot_frames, "_shoot_samples": shoot_samples,
                        "nvenc_ok": lambda gpu: False}
        self.saved = {k: getattr(rm, k) for k in self.patches}
        for k, v in self.patches.items():
            setattr(rm, k, v)
        fake = types.ModuleType("playwright.async_api")
        class _PW:
            async def __aenter__(self):
                return object()
            async def __aexit__(self, *a):
                return False
        fake.async_playwright = _PW
        self.saved_mods = {k: sys.modules.get(k) for k in ("playwright", "playwright.async_api")}
        sys.modules["playwright"] = types.ModuleType("playwright")
        sys.modules["playwright.async_api"] = fake
        self.dir = Path(tempfile.mkdtemp())

    def tearDown(self):
        for k, v in self.saved.items():
            setattr(rm, k, v)
        for k, v in self.saved_mods.items():
            if v is None:
                sys.modules.pop(k, None)
            else:
                sys.modules[k] = v
        shutil.rmtree(self.dir, ignore_errors=True)

    def frames(self, path):
        raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(path), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                             capture_output=True, check=True).stdout
        return np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)

    def render(self, **kw):
        out = self.dir / "film.mp4"
        asyncio.run(rm.render({"url": "x", "path": str(self.dir / "film.html")}, out, 1.0, workers=3, sound=False, **kw))
        return self.frames(out)

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_blur_streaks_the_motion_and_keeps_the_cut_clean(self):
        v = self.render()
        self.assertEqual(len(v), int(DUR * FPS))
        row = v[10, 80, :, 0].astype(int)                      # t = 1/3 s: the block moves 8 px a frame
        # without blur the block's edges are hard (20 to 235 in a pixel or two); with a 180-degree shutter they ramp
        # over the 4 px it travels while the shutter is open
        ramp = np.where((row > 60) & (row < 200))[0]
        self.assertGreaterEqual(len(ramp), 4)
        # the first frame after the cut has none of the block in it, and the last before it none of the spark's ground
        cut_frame = int(np.ceil(CUT * FPS - 1e-9))
        self.assertLess(abs(int(np.median(v[cut_frame, :, :, 0])) - 90), 4)
        self.assertLess(abs(int(np.median(v[cut_frame - 1, :, :, 0])) - 20), 4)
        self.assertLess(int(v[cut_frame, 60:100, :, 0].max()), 140 + 120)   # no block ghost (only the spark is bright)
        # every browser shot its moments in time order in every pass
        for seen in self.order:
            self.assertEqual(seen, sorted(seen))

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_spark_is_refined_into_a_smooth_streak(self):
        v = self.render(most=33)
        f = v[int(np.ceil(CUT * FPS)) + 3, 83, :, 0].astype(int)   # the spark crosses 15 px while the shutter is open
        lit = np.where(f > 100)[0]                             # above the ground (90)
        self.assertGreater(len(lit), 12)                       # one streak, not three dots with ground between
        self.assertEqual(int(lit.max() - lit.min() + 1), len(lit))

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_blur_off_is_one_pass(self):
        v = self.render(blur="off")
        self.assertEqual(len(v), int(DUR * FPS))
        self.assertEqual(len(self.order), 3)                   # three browsers, one pass
        row = v[10, 80, :, 0].astype(int)
        self.assertLessEqual(len(np.where((row > 60) & (row < 200))[0]), 3)


class SafeRender(Harness):
    """A render that fails or hangs keeps the last good video, and two renders don't run at once."""
    def setUp(self):
        super().setUp()
        self.out = self.dir / "film.mp4"
        self.out.write_bytes(b"the last good film")
        self.saved["LOCK_FILE"] = rm.LOCK_FILE
        rm.LOCK_FILE = self.dir / "render.lock"

    def leftovers(self):
        return sorted(p.name for p in self.dir.iterdir() if p.name not in ("film.mp4", "film.jpg", "render.lock"))

    def test_a_failed_render_keeps_the_last_good_film(self):
        async def broken(pw, film, scale, frames, fps, buf, ready, quality=94):
            for i in frames:
                if i > 6:
                    raise RuntimeError("the browser crashed")
                buf[i] = jpeg_b64(draw(i / fps))
                ready.set()
                await asyncio.sleep(0)
            return [], "fake GPU"
        rm._shoot_frames = broken
        with self.assertRaises(RuntimeError):
            asyncio.run(rm.render({"url": "x", "path": str(self.dir / "film.html")}, self.out, 1.0, workers=3,
                                  sound=False, blur="off"))
        self.assertEqual(self.out.read_bytes(), b"the last good film")
        self.assertEqual(self.leftovers(), [])

    def test_a_stuck_render_is_stopped_and_keeps_the_last_good_film(self):
        async def stuck(pw, film, scale, frames, fps, buf, ready, quality=94):
            for i in frames:
                if i > 6:
                    await asyncio.sleep(3600)
                buf[i] = jpeg_b64(draw(i / fps))
                ready.set()
                await asyncio.sleep(0)
            return [], "fake GPU"
        rm._shoot_frames = stuck
        with self.assertRaises(SystemExit) as e:
            asyncio.run(rm.render({"url": "x", "path": str(self.dir / "film.html")}, self.out, 1.0, workers=3,
                                  sound=False, blur="off", stall=1.0))
        self.assertIn("no new frame", str(e.exception))
        self.assertIn("untouched", str(e.exception))
        self.assertEqual(self.out.read_bytes(), b"the last good film")
        self.assertEqual(self.leftovers(), [])

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_a_good_render_replaces_the_film(self):
        asyncio.run(rm.render({"url": "x", "path": str(self.dir / "film.html")}, self.out, 1.0, workers=3, sound=False,
                              blur="off"))
        self.assertEqual(len(self.frames(self.out)), int(DUR * FPS))
        self.assertEqual(self.leftovers(), [])

    def test_a_second_render_waits_for_the_first(self):
        async def two():
            first = await rm._one_at_a_time()
            try:
                with self.assertRaises(SystemExit) as e:
                    await rm._one_at_a_time(wait=1)
                self.assertIn("still rendering", str(e.exception))
            finally:
                first.close()
            again = await rm._one_at_a_time(wait=1)          # free once the first lets go
            again.close()
        asyncio.run(two())


if __name__ == "__main__":
    unittest.main()
