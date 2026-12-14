"""tools/video_edit.py end to end on a made-up clip (FFmpeg only: no whisper, no browser, no GPU needed):
python -m unittest discover tools/tests"""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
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

    def test_hidden_words_play_but_get_no_caption(self):
        self.edit(captions={"style": "karaoke", "hide": "w5-w6"})
        pl = ve.plan(self.p)
        self.assertIn("w5", pl["word_times"])                  # still in the edit: its sound plays
        cfg = ve.graphics_config(self.p, self.p.edit(), pl, "16:9")
        said = " ".join(w["text"] for g in cfg["captions"]["groups"] for w in g["words"])
        self.assertNotIn("test", said)
        self.assertNotIn(" of", said)
        self.assertIn("cuts.", said)
        self.edit(captions={"style": "karaoke", "hide": "w99"})
        with self.assertRaises(SystemExit) as x:
            ve.plan(self.p)
        self.assertIn("captions.hide", str(x.exception))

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
            # measured after the AAC encode, decoded: never over -1 dBTP, and the speech near the platforms' level
            self.assertLessEqual(o["true_peak"], -1.0)
            self.assertLess(abs(o["lufs"] - ve.LOUDNESS), 1.5)
        # the second render reuses the cut pieces
        before = sorted(f.name for f in (self.p.work / "pieces").glob("*.mov"))
        ve.render(self.p, ["16:9"], draft=True, log=lambda m: None)
        self.assertEqual(before, sorted(f.name for f in (self.p.work / "pieces").glob("*.mov")))

    def test_a_photo_is_drawn_by_ffmpeg_with_its_fade_and_kept(self):
        red = self.p.assets / "red.png"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=red:s=800x600", "-frames:v", "1", str(red)], check=True)
        self.edit(photos=[{"src": "assets/red.png", "at": 1.0, "dur": 1.5, "fade": 0.3}], captions={"style": "none"})
        r = ve.render(self.p, ["16:9"], draft=True, log=lambda m: None)
        f = r["outputs"][0]["file"]

        def rgb(t):
            x = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", f, "-frames:v", "1", "-vf", "scale=1:1:flags=area",
                                "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
            return tuple(x[:3])
        mid = rgb(1.75)
        self.assertGreater(mid[0], 200)
        self.assertLess(mid[1], 60)                            # all red: the photo covers the frame
        self.assertLess(rgb(0.5)[0] - rgb(0.5)[1], 100)        # before it: the test picture, not red
        half = rgb(1.12)                                       # in its fade: part red
        self.assertTrue(rgb(0.5)[0] < half[0] < mid[0] or abs(half[1] - mid[1]) > 20)
        made = list(self.p.work.glob("photo-*.mkv"))
        self.assertEqual(len(made), 1)
        ve.render(self.p, ["16:9"], draft=True, log=lambda m: None)        # the second export reuses the clip
        self.assertEqual(made, list(self.p.work.glob("photo-*.mkv")))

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


@unittest.skipUnless(HAS_FFMPEG, "needs ffmpeg")
class Loudness(unittest.TestCase):
    def test_encode_measures_after_aac_and_goes_quieter_until_the_peak_holds(self):
        import sound as snd
        tmp = Path(tempfile.mkdtemp(prefix="video-loud-test-"))
        try:
            # bursts of full-band noise with hard edges at -2 dBFS: AAC alone overshoots them to over 0 dBTP
            src = tmp / "harsh.mov"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i",
                            "aevalsrc='0.79*sgn(random(0)-0.5)*lt(mod(t,0.5),0.05)':s=48000:d=3", "-ac", "2",
                            "-c:a", "pcm_s24le", str(src)], check=True)
            plain = tmp / "plain.m4a"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-c:a", "aac", "-b:a", "192k", str(plain)], check=True)
            self.assertGreater(snd.loudness(plain)["true_peak"], snd.TP_MAX)
            got = snd.encode(src, tmp / "held.m4a", rate="192k")        # the rate it overshoots at: the loop must hold it
            self.assertLessEqual(got["true_peak"], snd.TP_AIM)
            self.assertLessEqual(snd.loudness(tmp / "held.m4a")["true_peak"], snd.TP_MAX)
            self.assertGreater(got["tries"], 1)
            self.assertLess(got["gain_db"], 0)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_the_limiter_is_oversampled(self):
        import sound as snd
        self.assertIn("aresample=192000,alimiter", snd.limiter(0.79))


class Hearing(unittest.TestCase):
    def test_windows_are_long_enough_even_at_the_start_and_end(self):
        for a, b in ((0.0, 1.8), (1.0, 3.5), (50.0, 51.0), (58.5, 59.5)):
            wins = ve.hear_windows(a, b, 60.0)
            self.assertGreaterEqual(len(wins), 2)
            for lo, hi in wins:
                self.assertGreaterEqual(hi - lo, ve.HEAR_MIN - 0.1)
                self.assertTrue(0.0 <= lo <= a and b <= hi <= 60.0)
        self.assertEqual(len(ve.hear_windows(30.0, 31.0, 60.0)), len(ve.HEAR_CONTEXT))

    def test_hearings_agree(self):
        self.assertTrue(ve.hearings_agree([["space"], ["space"]]))
        self.assertFalse(ve.hearings_agree([["space"], []]))                 # the V2 opening: a word against nothing
        self.assertFalse(ve.hearings_agree([["space"], ["um", "yeah"]]))
        self.assertTrue(ve.hearings_agree([[], []]))
        long = "one light year is about six trillion miles".split()
        self.assertTrue(ve.hearings_agree([long, long[1:]]))                 # a boundary word on a long stretch
        self.assertFalse(ve.hearings_agree([long, long[:3] + ["about", "six", "thousand", "miles"]]))

    def test_a_hearing_is_matched_by_words_not_times(self):
        words = [{"id": f"w{i}", "text": t, "start": i * 0.5, "end": i * 0.5 + 0.4}
                 for i, t in enumerate("Space is really big. Thinking about".split())]
        # whisper put "Space" two seconds late, under the music: still the same word
        heard = [{"text": t, "start": s, "end": s + 0.3} for t, s in
                 (("Space", 2.0), ("is", 2.4), ("really", 2.8), ("big.", 3.0), ("Thinking", 3.3))]
        got, extra = ve.match_hearing(words, [0], heard)
        self.assertEqual(got, {0})
        self.assertEqual(extra, [])
        # a hearing that adds words where the stretch is, and misses its word
        heard = [{"text": t, "start": s, "end": s + 0.3} for t, s in
                 (("Um,", 0.1), ("yeah.", 0.5), ("is", 0.9), ("really", 1.2))]
        got, extra = ve.match_hearing(words, [0], heard)
        self.assertEqual(got, set())
        self.assertEqual(extra, ["Um,", "yeah."])


class Matching(unittest.TestCase):
    def test_spoken_forms_match_and_no_word_takes_part_of_another(self):
        """V2: the transcript has "One light year is about 6,000 miles per second. Six trillion miles"; every hearing
        has "...186,000 miles per second. One light-year is about 6 (or six) trillion miles"."""
        text = "One light year is about 6,000 miles per second. Six trillion miles.".split()
        words = [{"id": f"w{72 + k}", "text": t, "start": 28 + k * 0.4, "end": 28.3 + k * 0.4} for k, t in enumerate(text)]
        stretch = list(range(len(words)))
        for said in ("Light travels at 186,000 miles per second. One light-year is about 6 trillion miles. The",
                     "Light travels at 186,000 miles per second. One light year is about six trillion miles. The"):
            heard = [{"text": t, "start": 26 + k * 0.4, "end": 26.3 + k * 0.4} for k, t in enumerate(said.split())]
            got, _ = ve.match_hearing(words, stretch, heard)
            ids = {words[i]["id"] for i in got}
            self.assertTrue({"w72", "w73", "w74", "w75", "w76", "w81", "w82", "w83"} <= ids, (said, sorted(ids)))
            self.assertFalse({"w77"} & ids, said)       # "6,000" is not "186,000", and doesn't take "six"


class Unclear(unittest.TestCase):
    """The V2 line: "about 6,000 miles per second. Six trillion miles": "6,000 miles per second" is never heard, "Six"
    is heard in some hearings, and whisper loops in one."""
    TEXT = "Our galaxy is big. Light travels about 6,000 miles per second. Six trillion miles a year, they say".split()

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="hear-test-"))
        self.p = ve.Project(self.tmp / "video")
        self.p.new()
        self.src = self.p.assets / "talk.mp4"
        self.src.write_bytes(b"")
        self.words = [{"id": f"w{70 + k}", "text": t, "start": 28.0 + k * 0.45, "end": 28.35 + k * 0.45, "p": 0.9}
                      for k, t in enumerate(self.TEXT)]
        (self.p.tr / "talk.words.json").write_text(json.dumps({"words": self.words}), encoding="utf-8")
        (self.p.work / "talk.16k.wav").write_bytes(b"")
        six, first = next(w for w in self.words if w["text"] == "Six"), self.words[7]
        wins, (c6, c1) = ve.grid_windows([(six["start"], six["end"]), (first["start"], first["end"])], 120.0)
        self.loop_at = wins[min(set(c1) - set(c6))][0]   # a hearing every range asked uses goes round in a loop
        self.no_six = wins[c6[-1]][0]                    # and one of the three that have "Six" misses it

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def whisper(self, wav, wins, *a):
        out = []
        for lo, hi in wins:
            if lo == self.loop_at:
                out.append([{"text": t, "start": lo + k * 0.3, "end": lo + k * 0.3 + 0.2}
                            for k, t in enumerate("across the globe our milky way galaxy is".split() * 3)])
                continue
            got = []
            for w in self.words:
                if not (lo + 0.3 <= w["start"] and w["end"] <= hi - 0.3):
                    continue                                      # lost at the window's edge
                if w["id"] in ("w77", "w78", "w79", "w80"):
                    continue                                      # never heard
                if w["text"] == "Six" and lo == self.no_six:
                    continue                                      # heard only in some windows
                got.append({"text": w["text"], "start": w["start"], "end": w["end"]})
            out.append(got)
        return out

    def hear(self, what):
        with mock.patch.object(ve, "whisper_windows", self.whisper), mock.patch.object(ve, "probe", lambda s: {"duration": 120.0}), \
                mock.patch.object(ve, "unheard", lambda *a: []), \
                mock.patch.object(ve.video_setup, "whisper_cli", lambda: "whisper-cli"), \
                mock.patch.object(ve.video_setup, "model_path", lambda: self.src):
            out = []
            return ve.hear(self.p, self.src, what, log=out.append), out[0]

    def test_the_hide_list_is_the_same_whatever_range_is_asked(self):
        got = {what: self.hear(what) for what in ("w72-w83", "w75-w83", "w77-w81")}
        hides = {what: r["hide"] for what, (r, _) in got.items()}
        self.assertEqual(set(map(tuple, hides.values())), {("w77-w80",)}, hides)
        six = {what: r["counts"]["w81"] for what, (r, _) in got.items()}
        self.assertEqual(len(set(map(tuple, six.values()))), 1, six)      # "Six": the same count every time
        self.assertGreater(six["w77-w81"][0] * 2, six["w77-w81"][1])      # heard most of the time: kept
        for r, text in got.values():
            self.assertTrue(r["unclear"])
            self.assertEqual(r["dropped"], 1)
            self.assertIn("repeated itself in a loop", text)
            self.assertIn('"hide": "w77-w80"', text)
            self.assertIn("Don't cut it", text)
            self.assertIn("Ask the person", text)

    def test_grid_windows_give_each_word_room(self):
        wins, cover = ve.grid_windows([(30.0, 30.4), (1.0, 1.3), (118.0, 119.5)], 120.0)
        self.assertGreaterEqual(len(cover[0]), 3)        # in the middle of a file: three or four hearings
        for (a, b), c in zip([(30.0, 30.4), (1.0, 1.3), (118.0, 119.5)], cover):
            self.assertGreaterEqual(len(c), 1)          # at its ends, the first or last window
            for k in c:
                lo, hi = wins[k]
                self.assertAlmostEqual(hi - lo, ve.HEAR_LEN)
                self.assertTrue((lo <= a - ve.HEAR_ROOM or lo == 0) and (hi >= b + ve.HEAR_ROOM or hi == 120.0))

    def test_looped(self):
        say = lambda t: [{"text": x} for x in t.split()]                  # noqa: E731
        self.assertTrue(ve.looped(say("our milky way galaxy is " * 3)))
        self.assertFalse(ve.looped(say("six trillion miles, six trillion miles, that's far")))
        self.assertFalse(ve.looped(say("Light travels about 6,000 miles per second")))


class OnCamera(unittest.TestCase):
    def test_inserts_are_judged_by_the_footage_under_them(self):
        pl = {"pieces": [{"v": "talk.mp4", "s": 10.0, "e": 20.0, "out": 0.0},
                         {"v": "card.png", "s": 0.0, "e": 3.0, "out": 10.0, "still": True}]}
        screens = {Path("talk.mp4"): [0.4] * 15 + [0.0] * 10}       # someone on camera for 15 s, then animation
        self.assertTrue(ve.on_camera(None, pl, 2.0, screens))        # source 12 s
        self.assertFalse(ve.on_camera(None, pl, 7.0, screens))       # source 17 s: animation
        self.assertFalse(ve.on_camera(None, pl, 11.0, screens))      # a still is a picture already
        self.assertIsNone(ve.on_camera(None, pl, 30.0, screens))     # after the edit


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
