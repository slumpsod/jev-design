"""Tests for tools/beats.py and tools/music.py against tracks whose beats are known (no browser needed; ffmpeg for
the level check): python -m unittest discover tools/tests"""
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import beats as bt  # noqa: E402
import music as mu  # noqa: E402


def click_track(bpm, seconds=16.0, sr=22050, hats=True, start=0.0, swing_kick=False):
    """Kicks on every beat (accented on the bar), hats on the eighths: the beats are exactly start + n * 60/bpm."""
    n = int(seconds * sr)
    y = np.zeros(n, np.float32)
    t = np.arange(int(0.25 * sr)) / sr
    k = (np.sin(2 * np.pi * (50 + 80 * np.exp(-t / 0.03)) * t) * np.exp(-t / 0.12)).astype(np.float32)
    rng = np.random.default_rng(1)
    h = (rng.standard_normal(int(0.05 * sr)) * np.exp(-np.arange(int(0.05 * sr)) / sr / 0.01)).astype(np.float32)
    h = np.diff(h, prepend=0) * 0.3
    beat = 60.0 / bpm
    i = 0
    while start + i * beat < seconds - 0.3:
        a = int((start + i * beat) * sr)
        y[a:a + k.size] += k[: n - a] * (1.0 if i % 4 == 0 else 0.7)
        if hats:
            b = int((start + (i + 0.5) * beat) * sr)
            y[b:b + h.size] += h[: max(0, n - b)]
        i += 1
    return y


class Helpers(unittest.TestCase):
    def test_uniform_and_peaks(self):
        x = np.array([0, 1, 5, 1, 0, 0, 3, 3, 0, 4, 0], float)
        self.assertTrue(np.allclose(bt.uniform1d(x, 3)[1:-1], np.convolve(x, np.ones(3) / 3, "valid")))
        self.assertEqual(bt.find_peaks(x).tolist(), [2, 6, 9])          # a plateau counts once
        self.assertEqual(bt.find_peaks(x, height=3.5).tolist(), [2, 9])
        self.assertEqual(bt.find_peaks(x, distance=5).tolist(), [2, 9])  # 6 is within 5 of the taller 9... and of 2
        self.assertEqual(bt.maximum1d(x, 3)[2], 5)


class Tempo(unittest.TestCase):
    def check(self, bpm, start=0.0, **kw):
        g = bt.analyse(click_track(bpm, start=start), bt.SR, **kw)
        self.assertIsNotNone(g["bpm"], f"{bpm}: no grid")
        self.assertAlmostEqual(g["bpm"], bpm, delta=0.3, msg=f"{bpm}: read {g['bpm']}")
        per = 60.0 / bpm
        err = [abs(((b - start) / per) - round((b - start) / per)) * per for b in g["beats"]]
        self.assertLess(max(err), 0.02, f"{bpm}: a beat {max(err) * 1000:.0f} ms off")
        self.assertLess(abs(g["first_beat"] - start % per), 0.02)
        return g

    def test_tempos(self):
        for bpm in (90, 100, 120, 128, 140, 174):
            self.check(bpm)

    def test_late_start_and_downbeat(self):
        g = self.check(120, start=0.37)
        self.assertLess(abs(g["first_downbeat"] - 0.37), 0.02)          # the accented kick is beat one

    def test_silence_has_no_grid(self):
        self.assertIsNone(bt.analyse(np.zeros(int(bt.SR) * 5, np.float32))["bpm"])

    def test_off_beat(self):
        g = {"bpm": 120, "first_beat": 0.1, "first_downbeat": 0.1}
        bad = bt.off_beat([0.6, 0.62, 0.75, 1.1], g, fps=30)
        self.assertEqual([b[0] for b in bad], [0.75])                   # 0.62 is 0.6 frames off: on the beat
        self.assertEqual(bt.off_beat([2.6], g, fps=30, offset=2.0), [])    # the track starts 2 s into the film


class Beds(unittest.TestCase):
    """The music beds: their grid.json is exact by construction; the analyser must agree (with the tempo a listener
    hears given for the slow ones, which can read at double speed)."""
    def test_beds_match_their_grids(self):
        for bed in mu.BEDS:
            if bed.id not in ("tech-124", "teaser-96", "playful-108"):
                continue                                        # three kinds, to keep the test quick
            mix, grid = mu.render(bed)
            mono = mix.mean(axis=0)
            t = np.arange(0, mono.size / mu.SR, 1 / bt.SR)        # to the analyser's rate, as load() gives it
            y = np.interp(t, np.arange(mono.size) / mu.SR, mono).astype(np.float32)
            hint = {"tempo": 90} if bed.bpm < 100 else {}
            g = bt.analyse(y, bt.SR, **hint)
            self.assertAlmostEqual(g["bpm"], bed.bpm, delta=0.2, msg=bed.id)
            self.assertLess(abs(g["first_downbeat"] - grid["first_downbeat"]), 0.02, bed.id)
            per = 60 / bed.bpm                                  # the grid stays on the beat to the end of the track
            self.assertLess(abs(bt.beat_time(g, 60) - 60 * per), 0.016, bed.id)
            if bed.drop:
                self.assertEqual(grid["drops"][0]["at"], round(bed.drop * 4 * 60 / bed.bpm, 4))

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_build_levels_the_bed(self):
        with tempfile.TemporaryDirectory() as d:
            bed = next(b for b in mu.BEDS if b.id == "drive-128")
            g = mu.build(bed, Path(d))
            self.assertLess(abs(g["loudness_lufs"] - mu.TARGET_LUFS), 0.6)
            self.assertTrue((Path(d) / "drive-128" / "track.ogg").stat().st_size > 100_000)


if __name__ == "__main__":
    unittest.main()
