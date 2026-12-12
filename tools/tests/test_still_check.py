"""The film check's "nothing new on screen" measure (tools/render_motion.py): what counts as new, and how long a
screen may hold. No browser. python -m unittest discover tools/tests"""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import render_motion as rm  # noqa: E402


def grid(fill=0.0, box=None):
    e = np.zeros((4, 8), np.float32)
    lum = np.full((4, 8), 0.5, np.float32)
    if box:
        y0, y1, x0, x1 = box
        e[y0:y1, x0:x1] = fill
    return e, lum


class Still(unittest.TestCase):
    def test_a_screen_that_never_changes_is_one_stretch(self):
        looks = [(round(t * 0.3, 1), grid(0.5, (1, 2, 2, 6)), "Order from your phone") for t in range(40)]
        self.assertEqual(rm.still_stretches(looks, 12.0), [(0.0, 12.0 - rm.STILL_HOLD)])

    def test_new_words_count_as_new(self):
        looks = [(0.0, grid(), "Now in Europe"), (0.3, grid(), "Now in Europe"), (0.6, grid(), "Now in Brazil"),
                 (0.9, grid(), "Now in Brazil")]
        self.assertEqual(rm.still_stretches(looks, 5.0), [(0.0, 0.6), (0.6, 3.5)])

    def test_a_new_picture_counts_but_a_small_change_does_not(self):
        small = grid(0.5, (0, 1, 0, 2))                   # 2 of 32 cells: a drift, a blink
        big = grid(0.5, (0, 3, 0, 4))                     # 12 of 32 cells: a new screen
        looks = [(0.0, grid(), ""), (0.3, small, ""), (0.6, big, "")]
        self.assertEqual(rm.still_stretches(looks, 10.0), [(0.0, 0.6), (0.6, 10.0 - rm.STILL_HOLD)])

    def test_allowance_grows_with_words_and_is_shortest_for_stings(self):
        self.assertLess(rm.still_allowance(5, 1080, 1080, 4), rm.still_allowance(16, 1080, 1920, 4))
        self.assertLess(rm.still_allowance(16, 1080, 1920, 4), rm.still_allowance(30, 1920, 1080, 4))
        self.assertAlmostEqual(rm.still_allowance(30, 1920, 1080, 10) - rm.still_allowance(30, 1920, 1080, 0), 3.0)


if __name__ == "__main__":
    unittest.main()
