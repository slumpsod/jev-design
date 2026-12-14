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


class CutEdges(unittest.TestCase):
    """snap_edges: a cut edge moves to the quiet between words (whisper times short words short)."""
    def levels(self, loud):          # dB every 10 ms over 3 s: -60 except the loud (start, end) stretches at -10
        lv = np.full(300, -60.0)
        for a, b in loud:
            lv[int(a * 100):int(b * 100)] = -10.0
        return lv

    def test_a_filler_cut_widens_to_the_dips_either_side(self):
        # "so" 0.2-0.8, the "um" really sounds 0.9-1.35 but whisper says 1.0-1.2, "then" 1.5-2.2
        lv = self.levels([(0.2, 0.8), (0.9, 1.35), (1.5, 2.2)])
        words = [{"id": "w0", "text": "so", "start": 0.2, "end": 0.8}, {"id": "w1", "text": "um", "start": 1.0, "end": 1.2},
                 {"id": "w2", "text": "then", "start": 1.5, "end": 2.2}]
        kept = vc.compile_cuts(words, 0.0, 3.0, fillers=True)
        snapped = vc.snap_edges(kept, words, lv, 0.01, 0.0, 3.0)
        (a0, b0), (a1, b1) = snapped
        self.assertTrue(0.8 <= b0 <= 0.9, snapped)          # the first piece ends in the quiet before the "um"
        self.assertTrue(1.35 <= a1 <= 1.5, snapped)         # the next starts in the quiet after it

    def test_the_last_word_keeps_its_tail(self):
        # "sky" sounds 0.5-0.95 though whisper ends it at 0.8; the cut word "and" starts at 0.8 (sounds 1.02-1.4)
        lv = self.levels([(0.5, 0.95), (1.02, 1.4)])
        words = [{"id": "w0", "text": "sky", "start": 0.5, "end": 0.8}, {"id": "w1", "text": "and", "start": 0.8, "end": 1.4}]
        kept = vc.compile_cuts(words, 0.0, 1.4, remove_words=["w1"])
        (a, b), = vc.snap_edges(kept, words, lv, 0.01, 0.0, 1.4)
        self.assertTrue(0.95 <= b <= 1.02, (a, b))

    def test_an_edge_in_silence_stays_and_pieces_never_overlap(self):
        lv = self.levels([(0.2, 0.6), (1.6, 2.0)])
        words = [{"id": "w0", "text": "one", "start": 0.2, "end": 0.6}, {"id": "w1", "text": "two", "start": 1.6, "end": 2.0}]
        kept = [(0.0, 0.75), (1.45, 3.0)]
        self.assertEqual(vc.snap_edges(kept, words, lv, 0.01, 0.0, 3.0), kept)
        close = [(0.0, 1.0), (1.05, 3.0)]
        out = vc.snap_edges(close, words, self.levels([(0.2, 1.3), (1.6, 2.0)]), 0.01, 0.0, 3.0)
        self.assertLessEqual(out[0][1], out[1][0])


class Speaker(unittest.TestCase):
    def frames(self, n, talker):     # two faces, left and right; the talker's mouth moves
        return [[{"x": 0.3, "y": 0.4, "w": 0.12, "h": 0.2, "m": 4.0 if talker(i) == 0 else 0.3},
                 {"x": 0.7, "y": 0.4, "w": 0.1, "h": 0.18, "m": 4.0 if talker(i) == 1 else 0.3}] for i in range(n)]

    def test_follows_whoever_talks_not_the_biggest_face(self):
        tr = vc.speaker_track(self.frames(80, lambda i: 1 if i < 40 else 0), 0.125)
        self.assertEqual(tr[0][1], 0.7)                    # the right one talks from the start (look-ahead at a new shot)
        self.assertEqual(tr[30][1], 0.7)
        self.assertEqual(tr[79][1], 0.3)                   # then the left one
        self.assertTrue(all(tr[i][1] == 0.7 for i in range(40)))

    def test_a_short_twitch_does_not_swing_it(self):
        tr = vc.speaker_track(self.frames(60, lambda i: 0 if 30 <= i < 32 else 1), 0.125)
        self.assertTrue(all(x == 0.7 for _, x, _ in tr))

    def test_one_face_and_none(self):
        tr = vc.speaker_track([[{"x": 0.5, "y": 0.4, "w": 0.2, "h": 0.3, "m": 0}], []], 0.125)
        self.assertEqual(tr[0][1], 0.5)
        self.assertEqual(tr[1], (0.125, None, None))


class Doubts(unittest.TestCase):
    """Words whisper may have made up, and speech it wrote nothing for (the first video testing round)."""
    def words(self, spec):
        return [{"id": f"w{i}", "text": t, "start": a, "end": b, "p": p} for i, (t, a, b, p) in enumerate(spec)]

    def test_the_made_up_echo_is_doubtful_and_plain_speech_is_not(self):
        # "Light travels at 186,000 miles per second. One light year is about [6,000 miles per second] six trillion"
        ws = self.words([("Light", 25.1, 25.4, .99), ("travels", 25.42, 25.77, .99), ("at", 25.77, 25.9, .99),
                         ("186,000", 25.9, 27.19, .95), ("miles", 27.19, 27.51, .98), ("per", 27.51, 27.67, .99),
                         ("second.", 27.7, 28.32, .93), ("One", 28.32, 28.52, .8), ("light", 28.66, 28.86, .99),
                         ("year", 28.86, 29.13, .95), ("is", 29.32, 29.36, .99), ("about", 29.4, 29.57, .99),
                         ("6,000", 29.63, 29.77, .40), ("miles", 29.79, 29.83, .61), ("per", 29.83, 29.87, .97),
                         ("second.", 29.86, 29.98, .85), ("trillion", 30.27, 31.06, .87), ("miles.", 31.06, 31.86, .94)])
        spans = vc.doubtful_spans(ws)
        self.assertEqual(len(spans), 1)
        self.assertTrue(spans[0]["i"] <= 12 and spans[0]["j"] >= 15, spans)
        self.assertEqual(vc.doubtful_spans(ws[:12]), [])

    def test_one_sign_alone_is_not_enough(self):
        # whisper squeezes a segment's first words into no time: fast, but sure and no echo
        ws = self.words([("So", 1.0, 1.0, .9), ("will", 1.0, 1.01, .9), ("our", 1.01, 1.02, .9), ("sun", 1.02, 1.5, .9)])
        self.assertEqual(vc.doubtful_spans(ws), [])

    def test_said_words_compare_two_hearings(self):
        self.assertEqual(vc.said_words(["mission", "is", "going", "to", "be"]), vc.said_words(["mission's", "gonna", "be"]))
        self.assertEqual(vc.said_words(["6,000"]), ["six", "thousand"])
        self.assertEqual(vc.said_words(["186,000"]), ["one", "hundred", "eighty", "six", "thousand"])

    def test_unheard_speech_between_words_and_cutting_it(self):
        lv = np.full(500, -60.0)                          # 5 s at 10 ms
        lv[50:100] = lv[300:360] = lv[400:450] = -10.0    # words at 0.5-1 and 4-4.5; speech at 3.0-3.6 nobody wrote
        ws = self.words([("one", 0.5, 1.0, 1), ("two", 4.0, 4.5, 1)])
        un = vc.unheard_gaps(ws, lv, 0.01, 0.0, 5.0)
        self.assertEqual(len(un), 1)
        self.assertEqual(un[0]["id"], "u0")
        self.assertTrue(2.9 <= un[0]["start"] <= 3.0 and 3.6 <= un[0]["end"] <= 3.7, un)
        kept = vc.compile_cuts(ws, 0.0, 5.0, remove_words=["u0"], unheard=un)
        self.assertFalse(any(a < 3.3 < b for a, b in kept))
        with self.assertRaises(ValueError):
            vc.compile_cuts(ws, 0.0, 5.0, remove_words=["u1"], unheard=un)
