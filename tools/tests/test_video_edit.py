"""tools/video_edit.py end to end on a made-up clip (FFmpeg only: no whisper, no browser, no GPU needed):
python -m unittest discover tools/tests"""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import video_edit as ve  # noqa: E402

HAS_FFMPEG = bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))


def make_clip(path, seconds=6.0, w=640, h=360):
    """A test picture with a tone that stops for 1.5 s in the middle (2.0-3.5 s): a pause to cut."""
    tone = f"sine=f=440:d={seconds}:r=48000,volume='if(between(t,2,3.5),0,0.5)':eval=frame"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"testsrc2=s={w}x{h}:r=30:d={seconds}",
                    "-f", "lavfi", "-i", tone, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-shortest", str(path)], check=True)


@unittest.skipUnless(HAS_FFMPEG, "needs ffmpeg")
class EndToEnd(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="video-edit-test-"))
        cls.p = ve.Project(cls.tmp / "video")
        cls.p.new()
        make_clip(cls.p.assets / "talk.mp4")
        words = [{"id": f"w{i}", "text": t, "start": s, "end": s + 0.35, "p": 1.0}
                 for i, (t, s) in enumerate([("Hello", 0.2), ("um", 0.7), ("this", 1.2), ("is", 1.6),
                                             ("a", 3.6), ("test", 4.0), ("of", 4.5), ("cuts.", 5.0)])]
        (cls.p.tr / "talk.words.json").write_text(json.dumps({"words": words}), encoding="utf-8")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def edit(self, **kw):
        e = {"clips": [{"src": "assets/talk.mp4"}], "fillers": True, "silence": 0.6, "captions": {"style": "none"},
             "formats": ["16:9"]} | kw
        self.p.edit_file.write_text(json.dumps(e), encoding="utf-8")
        return e

    def test_plan_cuts_the_filler_and_the_pause_and_times_words(self):
        self.edit()
        pl = ve.plan(self.p)
        removed = 6.0 - pl["length"]
        self.assertGreater(removed, 1.3)                      # the 1.5 s pause less its air, and "um"
        self.assertNotIn("w1", pl["word_times"])              # um is gone
        self.assertLess(pl["word_times"]["w4"], 2.5)          # "a" moved up into the pause's place
        self.assertEqual(pl["canvas"], (640, 360))
        self.assertEqual(pl["fps"], 30)

    def test_word_cut_and_unknown_word(self):
        self.edit(clips=[{"src": "assets/talk.mp4", "cut": ["w4-w6"]}])
        self.assertNotIn("w5", ve.plan(self.p)["word_times"])
        self.edit(titles=[{"piece": "lower-third", "at": "w5"}], clips=[{"src": "assets/talk.mp4", "cut": ["w5"]}])
        with self.assertRaises(SystemExit) as x:
            ve.graphics_config(self.p, self.p.edit(), ve.plan(self.p), "16:9")
        self.assertIn("w5", str(x.exception))

    def test_missing_files_are_named(self):
        self.edit(clips=[{"src": "assets/nope.mp4"}])
        with self.assertRaises(SystemExit) as x:
            ve.plan(self.p)
        self.assertIn("talk.mp4", str(x.exception))          # it lists what is there
        with self.assertRaises(SystemExit):
            ve.Project(self.tmp / "video").src("../../outside.mp4")

    def test_render_both_formats_at_the_planned_length(self):
        self.edit(formats=["16:9", "9:16"], crop={"9:16": "center"}, jumpcut_zoom=1.1)
        r = ve.render(self.p, draft=True, log=lambda m: None)
        length = r["length"]
        for o in r["outputs"]:
            m = ve.probe(Path(o["file"]))
            self.assertAlmostEqual(m["duration"], length, delta=0.1)
            self.assertTrue(m["audio"])
            self.assertEqual(m["w"] > m["h"], o["format"] == "16:9")
        # the second render reuses the cut pieces
        before = sorted(f.name for f in (self.p.work / "pieces").glob("*.mov"))
        ve.render(self.p, ["16:9"], draft=True, log=lambda m: None)
        self.assertEqual(before, sorted(f.name for f in (self.p.work / "pieces").glob("*.mov")))

    def test_words_text_marks_doubts_and_unheard_speech(self):
        ws = [{"id": "w0", "text": "about", "start": 0.0, "end": 0.3, "p": 1},
              {"id": "w1", "text": "6,000", "start": 0.3, "end": 0.4, "p": 0.4, "doubt": {"span": "w1-w2", "why": [], "heard": "six trillion"}},
              {"id": "w2", "text": "miles", "start": 0.4, "end": 0.5, "p": 0.9, "doubt": {"span": "w1-w2", "why": [], "heard": "six trillion"}},
              {"id": "w3", "text": "away", "start": 2.0, "end": 2.3, "p": 1}]
        t = ve.words_text(ws, unheard=[{"id": "u0", "start": 0.9, "end": 1.6, "heard": "and to view it"}])
        self.assertIn("{?6,000(w1) miles(w2)?} (heard again as: \"six trillion\")", t)
        self.assertIn('[unheard speech? 0.7s (u0): "and to view it"]', t)

    def test_words_text_marks_cuts_and_pauses(self):
        words = json.loads((self.p.tr / "talk.words.json").read_text())["words"]
        t = ve.words_text(words, kept=[(0.0, 0.65), (1.1, 6.0)])
        self.assertIn("[-um(w1)-]", t)
        self.assertIn("[pause 1.6s]", t)
        self.assertIn("Hello(w0)", t)


@unittest.skipUnless(HAS_FFMPEG, "needs ffmpeg")
class Pieces(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="video-piece-test-"))

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_a_piece_from_mid_file_has_all_its_sound(self):
        src = self.tmp / "long.mp4"
        make_clip(src, seconds=20.0)
        out = self.tmp / "piece.mov"
        ve.cut_piece({"v": str(src), "a": str(src), "s": 12.5, "e": 17.5, "zoom": 1.0}, 1, 3, (640, 360), 30.0, out)
        ve.check_piece(out, 5.0, 30.0)                     # raises if picture and sound differ

    def test_a_short_sound_is_caught(self):
        src = self.tmp / "short.mov"                        # 3 s of picture, 1.5 s of sound
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=30:d=3", "-f", "lavfi",
                        "-i", "sine=d=1.5:r=48000", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "pcm_s16le", str(src)],
                       check=True)
        with self.assertRaises(SystemExit):
            ve.check_piece(src, 3.0, 30.0)

    def test_strength_is_baked_into_the_look(self):
        cube = self.tmp / "warm.cube"
        n = 2
        rows = [f"{min(1, r * 0.8 + 0.2):.6f} {g:.6f} {b * 0.5:.6f}" for b in (0, 1) for g in (0, 1) for r in (0, 1)]
        cube.write_text("TITLE \"warm\"\nLUT_3D_SIZE 2\n" + "\n".join(rows) + "\n", encoding="utf-8")
        half = ve.strength_cube(cube, 0.5, self.tmp)
        vals = [tuple(map(float, x.split())) for x in half.read_text().splitlines() if len(x.split()) == 3 and x[0] in "0123456789."]
        self.assertEqual(len(vals), n ** 3)
        self.assertAlmostEqual(vals[0][0], 0.1)             # black's red: half of 0.2
        self.assertAlmostEqual(vals[7][2], 0.75)            # white's blue: halfway between 1 and 0.5
        self.assertEqual(ve.strength_cube(cube, 0.5, self.tmp), half)   # cached


class Clips(unittest.TestCase):
    def test_add_clip_joins_the_end_once(self):
        tmp = Path(tempfile.mkdtemp(prefix="video-clip-test-"))
        try:
            p = ve.Project(tmp)
            p.new()
            self.assertTrue(p.add_clip(p.assets / "a.mp4"))
            self.assertFalse(p.add_clip(p.assets / "a.mp4"))
            self.assertTrue(p.add_clip(p.assets / "b.mp4"))
            self.assertEqual([c["src"] for c in p.edit()["clips"]], ["assets/a.mp4", "assets/b.mp4"])
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_face_box_follows_the_crop(self):
        decided = {"mode": "smart", "src": [1920, 1080], "crop_w": 606, "keys": [(0.0, 900.0)]}
        box = ve.face_box([(1.0, 0.55, (0.5, 0.2, 0.6, 0.4))], decided, 1080, 1920, 0.5, 2.0)
        self.assertLess(box[0], (0.5 * 1920 - 900) * 1080 / 606)       # padded a little
        self.assertGreater(box[2], (0.6 * 1920 - 900) * 1080 / 606)
        self.assertIsNone(ve.face_box([(9.0, 0.5, (0.4, 0.2, 0.6, 0.4))], decided, 1080, 1920, 0.5, 2.0))


class Memory(unittest.TestCase):
    def test_room_goes_smaller_rather_than_failing(self):
        real = ve.free_commit_gb
        try:
            ve.free_commit_gb = lambda: 4.0
            self.assertEqual(ve.room("test", need=15, wait=0, log=lambda m: None), 1)
            ve.free_commit_gb = lambda: 40.0
            self.assertEqual(ve.room("test", need=15, wait=0, log=lambda m: None), ve.WORKERS)
        finally:
            ve.free_commit_gb = real
        self.assertLessEqual(ve.WORKERS, 3)


if __name__ == "__main__":
    unittest.main()
