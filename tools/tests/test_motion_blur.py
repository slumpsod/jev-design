"""Tests for tools/motion_blur.py (no browser needed): python -m unittest discover tools/tests"""
import io
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import motion_blur as mb  # noqa: E402


def jpeg(arr, q=95):
    from PIL import Image
    b = io.BytesIO()
    Image.fromarray(arr).save(b, "JPEG", quality=q)
    return b.getvalue()


def square(x, w=320, h=180, size=40, bg=20, fg=235):
    """A grey frame with a bright square whose left edge is at x (float: anti-aliased by coverage)."""
    im = np.full((h, w, 3), bg, np.float32)
    xs = np.arange(w)[None, :]
    cover = np.clip(xs + 1 - x, 0, 1) * np.clip(x + size - xs, 0, 1)
    im[60:60 + size] = bg + (fg - bg) * cover[..., None]
    return np.clip(np.rint(im), 0, 255).astype(np.uint8)


class Window(unittest.TestCase):
    def test_centred(self):
        lo, hi = mb.window(1.0, 30, 10, [], 0.5)
        self.assertAlmostEqual(lo, 1 - 1 / 120)
        self.assertAlmostEqual(hi, 1 + 1 / 120)

    def test_never_crosses_a_cut(self):
        # the frame just before a cut sees only before it; the frame at the cut only after it
        lo, hi = mb.window(2.1 - 1 / 30, 30, 10, [2.1], 1.0)
        self.assertLess(hi, 2.1)
        lo, hi = mb.window(2.1, 30, 10, [2.1], 1.0)
        self.assertGreaterEqual(lo, 2.1)
        for s in mb.sample_times(2.1 - 1 / 60, 30, 10, [2.1], 1.0, 9):
            self.assertLess(s, 2.1)

    def test_samples_in_time_order_and_centred(self):
        ts = mb.sample_times(3.0, 30, 10, [], 0.5, 9)
        self.assertEqual(ts, sorted(ts))
        self.assertAlmostEqual(ts[4], 3.0)                    # odd count: the frame's own moment is one of them
        self.assertAlmostEqual(ts[-1] - ts[0], 0.5 / 30)            # opening to closing

    def test_grids_nest(self):
        for n in (3, 5, 9, 17):
            ts = mb.sample_times(3.0, 30, 10, [], 0.5, n)
            both = sorted(ts + mb.refine(ts))
            self.assertEqual(len(both), 2 * n - 1)
            for a, b in zip(both, mb.sample_times(3.0, 30, 10, [], 0.5, 2 * n - 1)):
                self.assertAlmostEqual(a, b)
        self.assertEqual(mb.next_count(9, 17), 17)
        self.assertIsNone(mb.next_count(17, 17))

    def test_weights(self):
        self.assertEqual(mb.weights(3).tolist(), [0.25, 0.5, 0.25])
        self.assertAlmostEqual(float(mb.weights(17).sum()), 1.0, places=6)

    def test_film_edges(self):
        ts = mb.sample_times(0.0, 30, 5, [], 0.5, 5)
        self.assertTrue(all(0 <= s <= 0.5 / 60 for s in ts))


class Counts(unittest.TestCase):
    def test_still_is_one_sample(self):
        self.assertEqual(mb.samples_for(0, 0.5, 17), 1)
        self.assertEqual(mb.samples_for(0.6, 0.5, 17), 1)

    def test_faster_needs_more(self):
        counts = [mb.samples_for(px, 0.5, 33) for px in (4, 10, 30, 60, 200)]
        self.assertEqual(counts, sorted(counts))
        self.assertTrue(all(c % 2 for c in counts))
        self.assertEqual(mb.samples_for(10_000, 0.5, 17), 17)  # capped


class Motion(unittest.TestCase):
    def test_measures_how_far_a_square_moved(self):
        for d in (2, 5, 12, 30):
            a, b = square(100), square(100 + d)
            got = mb.motion_px(mb.grey_small(jpeg(a), 1), mb.grey_small(jpeg(b), 1), 1.0)
            self.assertAlmostEqual(got, d, delta=max(1.0, d * 0.35), msg=f"moved {d}px, measured {got:.2f}")

    def test_downsized_estimate(self):
        a, b = square(100, 1280, 720, 160), square(140, 1280, 720, 160)
        got = mb.motion_px(mb.grey_small(jpeg(a)), mb.grey_small(jpeg(b)), 2.0)
        self.assertAlmostEqual(got, 40, delta=16)

    def test_jpeg_noise_is_not_motion(self):
        a = square(100)
        self.assertLess(mb.motion_px(mb.grey_small(jpeg(a, 95), 1), mb.grey_small(jpeg(a, 90), 1), 1.0), 0.5)

    def test_plan_skips_cuts_and_holds(self):
        frames = [square(100)] * 3 + [square(100 + 8 * i) for i in range(1, 5)] + [square(10)]
        smalls = [mb.grey_small(jpeg(f), 1) for f in frames]
        counts = mb.plan(smalls, 0.5, 17, {7}, scale=1.0)
        self.assertEqual(counts[:2], [1, 1])                  # a hold
        self.assertTrue(all(c > 1 for c in counts[3:7]))       # moving 8 px a frame
        self.assertEqual(mb.cut_frames([7 / 30], 30, 20), {7})
        # without the cut, the jump back to x=10 would read as fast motion
        self.assertGreater(mb.plan(smalls, 0.5, 17, set(), scale=1.0)[7], counts[7])



class Average(unittest.TestCase):
    def test_linear_light(self):
        black, white = np.zeros((2, 2, 3), np.uint8), np.full((2, 2, 3), 255, np.uint8)
        mid = mb.average([black, white])
        self.assertEqual(int(mid[0, 0, 0]), 188)              # half the light, not the number 128
        self.assertTrue(np.array_equal(mb.average([white]), white))

    def test_streak(self):
        # a square moving 24 px over the shutter becomes a streak: full in the middle, a ramp at each end
        shots = [square(100 + s) for s in np.linspace(0, 24, 17)]
        out = mb.average(shots)[80, :, 0].astype(int)
        self.assertEqual(out[130], 235)                       # covered all the time
        self.assertTrue(20 < out[102] < 235 and 20 < out[162] < 235)
        ramp = out[98:126]
        self.assertTrue(all(ramp[i] <= ramp[i + 1] + 1 for i in range(len(ramp) - 1)))


class Settled(unittest.TestCase):
    def shots(self, size, travel, n):
        return [square(100 + s, 640, 180, size=size) for s in np.linspace(0, travel, n)]

    def test_well_sampled_streak_is_settled(self):
        self.assertTrue(mb.settled(self.shots(60, 12, 9))[1])

    def test_small_fast_spark_is_not_settled_until_enough(self):
        # a 10 px spark crossing 20 px in the shutter: three copies at first, which the check catches
        ok = {n: mb.settled(self.shots(10, 20, n))[1] for n in (3, 5, 9, 17)}
        self.assertEqual(ok, {3: False, 5: False, 9: False, 17: True})
        # one that jumps much further than it is wide is caught at first and settles once the gaps are small (at 33
        # the gaps are 1.9 px, which the estimate reads as a little over 2)
        ok = {n: mb.settled(self.shots(10, 60, n))[1] for n in (3, 9, 33, 65)}
        self.assertEqual(ok, {3: False, 9: False, 33: False, 65: True})

    def test_a_fade_settles_at_once(self):
        # a quick fade: black to white in a third of a second is about 30 levels across a 180-degree shutter
        shots = [square(100, 640, 180, size=60, fg=int(v)) for v in np.linspace(80, 110, 3)]
        self.assertTrue(mb.settled(shots)[1])

    def test_still_frame(self):
        self.assertTrue(mb.settled([square(100)])[1])


if __name__ == "__main__":
    unittest.main()
