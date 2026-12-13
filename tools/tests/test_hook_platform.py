"""The film check's opening (hook:) and vertical-app (platform:) notes, and the poster's moment. No browser.
python -m unittest discover tools/tests"""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import render_motion as rm  # noqa: E402

BLANK = (np.zeros((4, 8), np.float32), np.full((4, 8), 0.5, np.float32))
BUSY = (np.full((4, 8), 0.5, np.float32), np.full((4, 8), 0.2, np.float32))


def text(words=3, box=(400, 600, 700, 700), shown=True, id_="a"):
    return {"id": id_, "text": "x " * words, "words": words, "shown": shown, "box": list(box)}


def run(dur, change_at=None, read_at=None, step=0.1):
    looks = [(round(t * 0.3, 2), BUSY if change_at is not None and t * 0.3 >= change_at else BLANK, "")
             for t in range(int(dur / 0.3) + 1)]
    samples = [(round(i * step, 2), {"texts": [text()] if read_at is not None and i * step >= read_at else []})
               for i in range(int(dur / step) + 1)]
    return rm.hook_notes(looks, samples, dur)


class Hook(unittest.TestCase):
    def test_moving_and_reading_early_is_fine(self):
        self.assertEqual(run(20, change_at=0.3, read_at=1.0), [])

    def test_a_still_opening_is_flagged(self):
        notes = run(20, change_at=1.5, read_at=1.6)
        self.assertEqual(len(notes), 1)
        self.assertIn("nothing moves or reads for the first 1.5", notes[0])

    def test_words_on_the_first_frame_count_as_a_hook(self):
        self.assertEqual(run(20, change_at=None, read_at=0.0), [])

    def test_nothing_to_read_until_late(self):
        notes = run(20, change_at=0.3, read_at=3.5)
        self.assertTrue(any("nothing to read until 3.5" in n for n in notes))

    def test_a_sting_may_read_late(self):
        self.assertEqual(run(6, change_at=0.3, read_at=3.0), [])


class HookRound7(unittest.TestCase):
    def test_a_tiny_kicker_is_not_a_hook(self):
        looks = [(round(i * 0.3, 2), BLANK, "") for i in range(70)]
        small = [(round(i * 0.1, 2), {"texts": [dict(text(), fsize=18)]}) for i in range(200)]
        self.assertTrue(any("nothing moves or reads" in n for n in rm.hook_notes(looks, small, 20)))

    def test_words_a_piece_draws_count(self):
        looks = [(round(i * 0.3, 2), BLANK, "") for i in range(70)]
        drawn = [(round(i * 0.1, 2), {"texts": [], "reads": "KESTREL ONE"}) for i in range(200)]
        self.assertEqual(rm.hook_notes(looks, drawn, 20), [])

    def test_a_small_move_counts(self):
        e = np.zeros((4, 8), np.float32); e[0, 0] = 0.5          # one cell of 32 changes: about 3% of the picture
        looks = [(0.0, BLANK, ""), (0.3, (e, BLANK[1]), "")] + [(round(i * 0.3, 2), (e, BLANK[1]), "") for i in range(2, 70)]
        samples = [(round(i * 0.1, 2), {"texts": [text()] if i >= 10 else []}) for i in range(200)]
        self.assertEqual(rm.hook_notes(looks, samples, 20), [])


class Platform(unittest.TestCase):
    W, H = 1080, 1920

    def notes(self, box, secs=1.0):
        samples = [(round(i * 0.1, 2), {"texts": [text(box=box)]}) for i in range(int(secs / 0.1))]
        return rm.platform_notes(samples, self.W, self.H, 0.1)

    def test_middle_is_fine(self):
        self.assertEqual(self.notes((100, 600, 900, 800)), [])

    def test_too_high_too_low_and_under_buttons(self):
        self.assertIn("above 13%", self.notes((100, 100, 900, 200))[0])
        self.assertIn("below 80%", self.notes((100, 1600, 900, 1700))[0])
        self.assertIn("right-hand buttons", self.notes((300, 1200, 1000, 1300))[0])

    def test_right_edge_above_the_buttons_is_fine(self):
        self.assertEqual(self.notes((300, 700, 1000, 900)), [])

    def test_passing_through_is_not_flagged(self):
        self.assertEqual(self.notes((100, 1600, 900, 1700), secs=0.3), [])


class Poster(unittest.TestCase):
    def test_middle_of_the_end_hold(self):
        self.assertAlmostEqual(rm.poster_time({"duration": 10, "lastMove": 8}), 9.0)

    def test_the_films_own_choice(self):
        self.assertAlmostEqual(rm.poster_time({"duration": 10, "lastMove": 8, "poster": 4.2}), 4.2)

    def test_no_end_hold(self):
        self.assertAlmostEqual(rm.poster_time({"duration": 10, "lastMove": 9.9}), 9.9)


if __name__ == "__main__":
    unittest.main()
