"""tools/analyse_ref.py on a video made here, whose shots, moves, text and beat are known."""
import json
import subprocess
import sys
import tempfile
import unittest
import wave
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import analyse_ref as ar  # noqa: E402

W, H, FPS = 640, 360, 30


def texture(seed, h, w, tint):
    rng = np.random.default_rng(seed)

    def up(a, hh, ww):                      # bilinear upsampling
        ys, xs = np.linspace(0, a.shape[0] - 1, hh), np.linspace(0, a.shape[1] - 1, ww)
        y0, x0 = ys.astype(int).clip(0, a.shape[0] - 2), xs.astype(int).clip(0, a.shape[1] - 2)
        fy, fx = (ys - y0)[:, None], (xs - x0)[None]
        return (a[y0][:, x0] * (1 - fy) * (1 - fx) + a[y0 + 1][:, x0] * fy * (1 - fx)
                + a[y0][:, x0 + 1] * (1 - fy) * fx + a[y0 + 1][:, x0 + 1] * fy * fx)
    g = up(rng.random((h // 40 + 2, w // 40 + 2)), h, w) + 0.35 * up(rng.random((h // 10 + 2, w // 10 + 2)), h, w)
    g = (g - g.min()) / (g.max() - g.min()) * 190 + 30
    return np.clip(g[..., None] * np.array(tint)[None, None], 0, 255)


def crop_zoom(canvas, scale, ox=0.0):
    """A W x H view of canvas, centred (plus ox px to the right), zoomed in by scale."""
    ch, cw = canvas.shape[:2]
    ys = (ch - 1) / 2 + (np.arange(H) - (H - 1) / 2) / scale
    xs = (cw - 1) / 2 + ox + (np.arange(W) - (W - 1) / 2) / scale
    return canvas[np.clip(np.round(ys).astype(int), 0, ch - 1)][:, np.clip(np.round(xs).astype(int), 0, cw - 1)]


def make_video(path):
    from PIL import Image, ImageDraw, ImageFont
    A = texture(1, H, W, (1.0, 0.85, 0.7))
    B = texture(2, H, W * 3, (0.6, 0.8, 1.0))
    C = texture(3, H * 2, W * 2, (0.7, 1.0, 0.7))
    D = texture(4, H, W, (1.0, 0.7, 0.9))
    try:
        font = ImageFont.load_default(size=40)
    except TypeError:
        font = ImageFont.load_default()
    pan = 0.2 * W / FPS                                              # 20% of the frame a second
    out = []
    for f in range(240):
        if f < 60:                                                   # 1: still, a line of text from 1.0 s
            img = A.copy()
            if f >= 30:
                im = Image.fromarray(img.astype(np.uint8))
                ImageDraw.Draw(im).text((W / 2, H * 0.8), "LAUNCH WEEK", fill=(255, 255, 255), font=font, anchor="mm")
                img = np.asarray(im).astype(np.float64)
        elif f < 128:                                                # 2: pans right, then fades through black
            img = crop_zoom(B, 1.0, (f - 60) * pan - W * 0.4)
            if 112 <= f < 120:
                img = img * (1 - (f - 111) / 9)
            elif f >= 120:
                img = img * 0
        elif f < 211:                                                # 3: pushes in 15%, then dissolves into 4
            img = crop_zoom(C, 1 + 0.15 * (f - 128) / 82) * min(1, (f - 127) / 9)
            if f >= 196:
                a = (f - 195) / 15
                img = img * (1 - a) + D * a
        else:                                                        # 4: still, with a one-frame white flash
            img = D if f != 225 else np.full_like(D, 255)
        out.append(np.clip(img, 0, 255).astype(np.uint8))
    sr = 48000
    y = np.zeros(sr * 8, np.float32)
    t = np.arange(int(0.08 * sr)) / sr
    for k in range(16):                                              # 120 BPM: a thump and a click on every beat
        i = int(k * 0.5 * sr)
        hit = (np.sin(2 * np.pi * 70 * t) * np.exp(-t * 40) + 0.3 * np.sin(2 * np.pi * 2000 * t) * np.exp(-t * 90))
        y[i:i + len(t)] += hit * (1.0 if k % 4 == 0 else 0.6)
    wav = path.with_suffix(".wav")
    with wave.open(str(wav), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((np.clip(y * 0.6, -1, 1) * 32767).astype(np.int16).tobytes())
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                    "-r", str(FPS), "-i", "-", "-i", str(wav), "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-shortest", str(path)], input=b"".join(f.tobytes() for f in out), check=True)


class Analyse(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.video = Path(cls.tmp.name) / "ref.mp4"
        make_video(cls.video)
        cls.a = ar.analyse(cls.video)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_shots_and_changes(self):
        s = self.a["shots"]
        self.assertEqual([x["into"] for x in s], ["start", "cut", "fade_black", "dissolve"], json.dumps(s, indent=1)[:3000])
        self.assertAlmostEqual(s[1]["start"], 2.0, delta=1 / FPS + 1e-6)              # the cut, to the frame
        self.assertAlmostEqual(s[2]["start"], 4.13, delta=0.15)                        # the middle of the fade
        self.assertAlmostEqual(s[3]["start"], 6.77, delta=0.2)                         # the middle of the dissolve
        self.assertGreater(s[2]["transition"]["to"] - s[2]["transition"]["from"], 0.3)  # the fade's ramps found too

    def test_camera(self):
        s = self.a["shots"]
        self.assertEqual(s[0]["camera"]["moves"], [{"move": "static"}])
        pan = s[1]["camera"]["moves"][0]
        self.assertEqual(pan["move"], "pan right")
        self.assertAlmostEqual(pan["per_s"], 20, delta=3)
        push = s[2]["camera"]["moves"][0]
        self.assertEqual(push["move"], "push in", s[2]["camera"])
        self.assertTrue(6 < push["amount"] < 15, push)
        self.assertEqual(s[3]["camera"]["moves"], [{"move": "static"}])

    def test_text(self):
        t = self.a["text"]
        self.assertEqual(len(t), 1, t)
        self.assertAlmostEqual(t[0]["start"], 1.0, delta=0.15)
        self.assertAlmostEqual(t[0]["end"], 2.0, delta=0.15)
        self.assertEqual(t[0]["place"], "bottom-centre")
        self.assertTrue(4 < t[0]["height"] < 16, t[0])
        self.assertEqual(self.a["shots"][0]["text"][0]["start"], t[0]["start"])

    def test_beat_and_look(self):
        m = self.a["music"]
        self.assertIsNotNone(m)
        self.assertAlmostEqual(m["bpm"], 120, delta=0.5)
        self.assertGreaterEqual(m["cuts_on_beat"], 1)                                  # the cut at 2.0 s
        cols = [c for c, _ in self.a["shots"][1]["look"]["palette"]]
        r, g, b = (int(cols[0][i:i + 2], 16) for i in (1, 3, 5))
        self.assertGreater(b, r)                                                       # shot 2 is the blue one

    def test_write_up(self):
        md = ar.motion_md(self.a)
        self.assertIn("| 2 | 2.00-", md)
        self.assertIn("pan right", md)
        self.assertIn("120 BPM", md)
        out = Path(self.tmp.name) / "sheet.jpg"
        ar.contact_sheet(self.video, self.a, out)
        self.assertGreater(out.stat().st_size, 5000)


if __name__ == "__main__":
    unittest.main()
