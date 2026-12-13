"""Running short of memory: a render tries again with fewer browsers, and a grade fit keeps the LUT and says what it
left out. No browser. python -m unittest discover tools/tests"""
import asyncio
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import grade as G  # noqa: E402
import render_motion as rm  # noqa: E402


class RenderRetry(unittest.TestCase):
    def run_with(self, fails, workers=8, error=MemoryError):
        calls, real = [], rm._render

        async def fake(film, part, scale, *args, prog=None, shown=None, **kw):
            calls.append(args[1] if len(args) > 1 else kw.get("workers"))
            if len(calls) <= fails:
                raise error()
            part.write_bytes(b"x")

        rm._render = fake
        try:
            out = Path(tempfile.mkdtemp()) / "o.mp4"
            asyncio.run(rm.render("f", out, 1.0, None, workers, lock=False))
            return calls, out.exists()
        finally:
            rm._render = real

    def test_halves_the_browsers(self):
        self.assertEqual(self.run_with(2), ([8, 4, 2], True))

    def test_gives_up_after_three_tries(self):
        with self.assertRaises(MemoryError):
            self.run_with(3)

    def test_other_errors_are_not_retried(self):
        with self.assertRaises(ValueError):
            self.run_with(1, error=ValueError)

    def test_what_counts_as_out_of_memory(self):
        self.assertTrue(rm._out_of_memory(RuntimeError("Target crashed")))
        try:
            try:
                raise MemoryError()
            except MemoryError as m:
                raise RuntimeError("frame 3 failed") from m
        except RuntimeError as e:
            self.assertTrue(rm._out_of_memory(e))
        self.assertFalse(rm._out_of_memory(RuntimeError("no such film")))


class FitFallback(unittest.TestCase):
    def test_keeps_the_lut_and_says_so(self):
        rng = np.random.default_rng(1)
        before = rng.random((60, 80, 3)).astype(np.float32)
        yy, xx = np.mgrid[0:60, 0:80]
        vignette = 1 - 0.6 * (((xx - 40) / 40) ** 2 + ((yy - 30) / 30) ** 2)[..., None]
        after = np.clip(before ** 0.8 * vignette, 0, 1).astype(np.float32)
        real = G.fit_local

        def boom(*a, **k):
            raise MemoryError()

        G.fit_local = boom
        try:
            lut, coef, total, rest = G.fit_grade([(before, after)])
        finally:
            G.fit_local = real
        self.assertIsNone(coef)
        self.assertEqual(len(rest), 1)
        if G.local_edit(rest[0], total[0]):     # only when a brightness map was wanted is anything left out
            self.assertIn("memory", G.LAST_NOTE)

    def test_retries_the_map_after_running_short(self):
        rng = np.random.default_rng(1)
        before = rng.random((60, 80, 3)).astype(np.float32)
        yy, xx = np.mgrid[0:60, 0:80]
        vignette = 1 - 0.6 * (((xx - 40) / 40) ** 2 + ((yy - 30) / 30) ** 2)[..., None]
        after = np.clip(before ** 0.8 * vignette, 0, 1).astype(np.float32)
        real, calls = G.fit_local, []

        def first_fails(pairs, *a, **k):        # short of memory once: the second try (on smaller copies) works
            calls.append(1)
            if len(calls) == 1:
                raise MemoryError()
            return real(pairs, *a, **k)

        G.fit_local = first_fails
        try:
            G.fit_grade([(before, after)])
        finally:
            G.fit_local = real
        if calls:                               # a brightness map was wanted
            self.assertEqual(len(calls), 2)
            self.assertEqual(G.LAST_NOTE, "")
        self.assertEqual(G._shrink(np.zeros((900, 1200, 3), np.float32), 800).shape[:2], (600, 800))

if __name__ == "__main__":
    unittest.main()
