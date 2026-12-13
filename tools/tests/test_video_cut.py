"""Tests for tools/video_cut.py: the decisions behind a video edit (no FFmpeg, no browser, no model):
python -m unittest discover tools/tests"""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import video_cut as vc  # noqa: E402


def words(text, start=0.0, step=0.4, dur=0.3):
    return [{"id": f"w{i}", "text": t, "start": round(start + i * step, 3), "end": round(start + i * step + dur, 3), "p": 1.0}
            for i, t in enumerate(text.split())]


class WhisperWords(unittest.TestCase):
    def test_tokens_join_into_words_by_leading_space(self):
        data = {"transcription": [{"tokens": [
            {"text": "[_BEG_]", "offsets": {"from": 0, "to": 0}, "p": 1},
            {"text": " Using", "offsets": {"from": 40, "to": 330}, "p": 0.95},
            {"text": " Rem", "offsets": {"from": 330, "to": 530}, "p": 0.6},
            {"text": "otion", "offsets": {"from": 530, "to": 860}, "p": 0.3},
            {"text": "'s", "offsets": {"from": 860, "to": 990}, "p": 0.9},
            {"text": " template", "offsets": {"from": 1430, "to": 1840}, "p": 0.9},
            {"text": ",", "offsets": {"from": 1950, "to": 1970}, "p": 0.9, "t_dtw": 180},
        ]}]}
        w = vc.words_from_whisper(data)
        self.assertEqual([x["text"] for x in w], ["Using", "Remotion's", "template,"])
        self.assertEqual([x["id"] for x in w], ["w0", "w1", "w2"])
        self.assertAlmostEqual(w[1]["start"], 0.33)
        self.assertAlmostEqual(w[1]["end"], 0.99)
        self.assertAlmostEqual(w[1]["p"], 0.3)          # the word's weakest token
        self.assertAlmostEqual(w[2]["end"], 1.97)       # punctuation stretches the word, DTW ignored by default

    def test_clean_drops_noise_and_words_after_the_sound_ends(self):
        w = words("hello there [Music] ♪ thank you.")
        keep, notes = vc.clean_words(w, duration=10, tail_silence=1.5)
        self.assertEqual([x["text"] for x in keep], ["hello", "there"])
        self.assertTrue(any("after the sound ends" in n for n in notes))

    def test_trim_to_sound_pulls_a_word_out_of_the_pause_after_it(self):
        w = [{"id": "w0", "text": "engaging", "start": 2.78, "end": 3.64, "p": 1}]
        t = vc.trim_to_sound(w, [(3.0, 3.5)])
        self.assertAlmostEqual(t[0]["start"], 2.78)
        self.assertAlmostEqual(t[0]["end"], 3.0)
        t = vc.trim_to_sound(w, [(2.7, 3.3)])            # quiet at the start: the word starts after it
        self.assertAlmostEqual(t[0]["start"], 3.3)

    def test_quiet_stretches_are_relative_to_the_speech_level(self):
        lv = [-20.0] * 50 + [-60.0] * 20 + [-22.0] * 50 + [-50.0] * 5 + [-20.0] * 20
        q = vc.quiet_stretches(lv, 0.02, min_len=0.25)
        self.assertEqual(q, [(1.0, 1.4)])                # 0.1 s of quiet is too short to count


class CutList(unittest.TestCase):
    def test_word_ranges_and_time_ranges_cut_and_merge(self):
        w = words("so today we are going to talk about bread")      # w_i at 0.4 i
        kept = vc.compile_cuts(w, 0, 4.0, remove_words=["w0", "w3-w4"], remove="2.4-2.6")
        self.assertEqual(kept, [(0.3, 1.2), (1.9, 2.4), (2.6, 4.0)])      # w3-w4 run 1.2-1.9

    def test_fillers_and_stutters(self):
        w = words("and um how how does it uh feel")
        kept = vc.compile_cuts(w, 0, 3.4, fillers=True, repeats=True)
        removed = vc.invert(kept, 0, 3.4)
        # um (0.4-0.7) and the first "how" (0.8-1.2) leave 0.1 s between them, under MIN_KEEP: one cut
        self.assertEqual(removed, [(0.4, 1.2), (2.4, 2.7)])

    def test_repeats_find_two_word_runs(self):
        w = words("the space station, space station is big")
        self.assertEqual(vc.repeat_ranges(w), [(0.4, 1.2)])
        self.assertEqual(vc.repeat_ranges(words("we had had to go")), [(0.4, 0.8)])
        self.assertEqual(vc.repeat_ranges(words("that that")), [(0.0, 0.4)])
        self.assertEqual(vc.repeat_ranges(words("no repeats here at all")), [])

    def test_silence_from_word_gaps_keeps_air(self):
        w = [{"id": "w0", "text": "one", "start": 0.0, "end": 0.5}, {"id": "w1", "text": "two", "start": 2.0, "end": 2.5}]
        kept = vc.compile_cuts(w, 0, 2.5, silence=0.6)
        self.assertEqual(kept, [(0.0, 0.65), (1.85, 2.5)])

    def test_silence_from_the_sound_cuts_to_the_clip_edges(self):
        w = [{"id": "w0", "text": "one", "start": 1.0, "end": 1.5}]
        kept = vc.compile_cuts(w, 0, 4.0, silence=0.5, quiet=[(0.0, 0.95), (1.6, 4.0)])
        # the quiet at each end goes to the clip's edge; the gaps between words count too, and the tighter wins
        self.assertEqual(kept, [(0.85, 1.65)])
        self.assertEqual(vc.compile_cuts(w, 0, 4.0, silence=0.5, quiet=[(0.0, 0.95)]), [(0.85, 1.65)])

    def test_tiny_pieces_are_dropped_and_keep_is_exclusive(self):
        w = words("a b c d e")
        kept = vc.compile_cuts(w, 0, 2.0, remove="0.1-1.0,1.1-2.0")
        self.assertEqual(kept, [])                       # 0.1 s pieces are under MIN_KEEP
        self.assertEqual(vc.compile_cuts(w, 0, 2.0, keep="0.5-1.5"), [(0.5, 1.5)])
        with self.assertRaises(ValueError):
            vc.compile_cuts(w, 0, 2.0, keep="0-1", fillers=True)

    def test_bad_input_says_what_is_wrong(self):
        w = words("a b c")
        with self.assertRaises(ValueError):
            vc.parse_word_ranges("w9", w)
        with self.assertRaises(ValueError):
            vc.parse_word_ranges("w2-w0", w)
        with self.assertRaises(ValueError):
            vc.parse_ranges("5-2")
        with self.assertRaises(ValueError):
            vc.parse_ranges("soon")

    def test_remap_plays_kept_pieces_back_to_back(self):
        kept = [(1.0, 2.0), (3.0, 4.5)]
        self.assertEqual(vc.remap(kept, 1.5), 0.5)
        self.assertIsNone(vc.remap(kept, 2.5))
        self.assertEqual(vc.remap(kept, 3.25, base=10), 11.25)
        w = [{"id": "w0", "text": "x", "start": 1.2, "end": 1.6}, {"id": "w1", "text": "y", "start": 2.2, "end": 2.6},
             {"id": "w2", "text": "z", "start": 3.1, "end": 3.4}]
        out = vc.remap_words(w, kept)
        self.assertEqual([x["id"] for x in out], ["w0", "w2"])
        self.assertAlmostEqual(out[1]["start"], 1.1)

    def test_splice_fades_only_at_joins(self):
        self.assertEqual(vc.splice_fades(2.0, False, False), "")
        self.assertIn("afade=t=in", vc.splice_fades(2.0, True, False))
        self.assertNotIn("afade=t=in", vc.splice_fades(2.0, False, True))
        self.assertIn("d=0.010", vc.splice_fades(0.04, True, True))      # a short piece: ramps a quarter of it
        self.assertEqual(vc.frame_time(12.866666, 30), "12.866666")


class Captions(unittest.TestCase):
    def test_groups_by_energy_pause_and_sentence(self):
        w = words("one two three four five six seven eight")
        self.assertEqual([len(g["words"]) for g in vc.caption_groups(w, "high")], [3, 3, 2])
        self.assertEqual([len(g["words"]) for g in vc.caption_groups(w, "calm")], [6, 2])
        w = words("Hi there. How are you doing today")
        self.assertEqual([g["words"][0]["text"] for g in vc.caption_groups(w)], ["Hi", "How"])
        w = words("a b c d")
        w[2]["start"], w[2]["end"] = 2.0, 2.3                # a pause before c
        self.assertEqual([len(g["words"]) for g in vc.caption_groups(w)], [2, 2])

    def test_one_screen_at_a_time_and_not_at_zero(self):
        g = vc.caption_groups(words("one two three four five six seven", start=0.0, step=0.3, dur=0.25), "high")
        self.assertGreaterEqual(g[0]["start"], 0.1)
        for a, b in zip(g, g[1:]):
            self.assertLessEqual(a["end"], b["start"])

    def test_max_chars_splits_long_words(self):
        w = words("internationalisation telecommunications decentralised")
        self.assertEqual(len(vc.caption_groups(w, "conversational", max_chars=24)), 3)


class Podcast(unittest.TestCase):
    def test_cut_to_the_louder_microphone_with_a_minimum_shot(self):
        hop = 0.25
        a = [-20.0] * 40 + [-40.0] * 40 + [-20.0] * 4 + [-40.0] * 36       # a short blip from A at 20-21 s
        b = [-40.0] * 40 + [-20.0] * 40 + [-40.0] * 4 + [-20.0] * 36
        shots = vc.speaker_cuts([a, b], hop, min_shot=2.0)
        self.assertEqual([s[2] for s in shots], [0, 1])
        self.assertEqual(shots[0][:2], (0.0, 10.0))
        self.assertEqual(shots[-1][1], 30.0)

    def test_crosstalk_goes_wide(self):
        a = [-20.0] * 40 + [-21.0] * 20 + [-40.0] * 20
        b = [-40.0] * 40 + [-20.0] * 20 + [-20.0] * 20
        wide = [-120.0] * 80
        shots = vc.speaker_cuts([a, b, wide], 0.25, min_shot=2.0, wide=2)
        self.assertEqual([s[2] for s in shots], [0, 2, 1])

    def test_sync_offset_finds_a_late_camera(self):
        rng = np.random.default_rng(3)
        sr = 8000
        env = np.repeat(rng.random(400) > 0.6, sr // 20).astype(np.float32)   # bursts of sound
        sound = env * rng.standard_normal(len(env)).astype(np.float32)
        late = 1.37
        b = sound[int(late * sr):]                                             # camera b started 1.37 s later
        self.assertAlmostEqual(vc.sync_offset(sound, b, sr), late, delta=0.02)


class SmartCrop(unittest.TestCase):
    def test_holds_still_inside_the_dead_zone_and_moves_when_the_face_leaves(self):
        centres = [(i * 0.25, 0.5 + (0.01 if i % 2 else -0.01)) for i in range(20)] + [(5 + i * 0.25, 0.8) for i in range(20)]
        keys = vc.crop_path(centres, 10.0, 1920, 608)
        xs = sorted({x for _, x in keys})
        self.assertEqual(len(xs), 2)                                           # one hold, one move
        self.assertAlmostEqual(xs[0], 1920 * 0.5 - 304, delta=25)
        self.assertAlmostEqual(xs[1], min(1920 - 608, 1920 * 0.8 - 304), delta=1)

    def test_jumps_at_a_cut_and_stays_in_frame(self):
        centres = [(i * 0.25, 0.2) for i in range(20)] + [(5 + i * 0.25, 0.95) for i in range(20)]
        keys = vc.crop_path(centres, 10.0, 1920, 608, cuts=[5.0])
        self.assertTrue(all(0 <= x <= 1920 - 608 for _, x in keys))
        at_cut = [k for k in keys if abs(k[0] - 5.0) < 0.01]
        self.assertTrue(at_cut and at_cut[-1][1] == 1920 - 608)
        self.assertEqual(vc.crop_path([(0, None)], 5, 1920, 608), [(0.0, 656.0)])    # no face: the middle

    def test_expression_holds_and_eases(self):
        e = vc.piecewise_expr([(0.0, 100.0), (2.0, 100.0), (2.6, 400.0), (5.0, 400.0)])
        ev = lambda t: eval(e.replace("if(", "_if(").replace("lt(", "_lt("), {"_if": lambda c, a, b: a if c else b,
                                                                          "_lt": lambda a, b: a < b, "t": t})
        self.assertEqual(ev(1.0), 100.0)
        self.assertAlmostEqual(ev(2.3), 250.0, delta=1)
        self.assertEqual(ev(4.0), 400.0)


if __name__ == "__main__":
    unittest.main()
