"""tools/beats.py hits(): kicks, snares and hats on the percussive part; audio_offset(). python -m pytest tools/tests"""
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import beats as bt  # noqa: E402
import music as mu  # noqa: E402

SR = 22050
LIB = Path(__file__).resolve().parent.parent.parent / "library" / "music"


def drum_track(dur=8.0, seed=1):
    """Kicks on the beat, snares between, hats on the off-beats, over a chord that changes every 2 s (not a hit)."""
    n = int(SR * dur)
    t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    y = np.zeros(n, np.float32)
    for k, f0 in enumerate([220, 247, 196, 262]):
        seg = (t >= k * 2) & (t < k * 2 + 2)
        for m in (1, 1.25, 1.5):
            y[seg] += 0.08 * np.sin(2 * np.pi * f0 * m * t[seg])

    def add(at, sig):
        i = int(at * SR)
        y[i:i + len(sig)] += sig[:n - i]
    L = int(0.25 * SR)
    tt = np.arange(L) / SR
    kick = 0.9 * np.sin(2 * np.pi * (55 + 60 * np.exp(-tt * 30)) * tt) * np.exp(-tt * 12)
    snare = 0.5 * rng.standard_normal(L) * np.exp(-tt * 25) + 0.4 * np.sin(2 * np.pi * 200 * tt) * np.exp(-tt * 20)
    m = int(0.05 * SR)
    hat = np.diff(rng.standard_normal(m + 1)) * 0.25 * np.exp(-np.arange(m) / SR * 80)
    truth = []
    for b in range(15):
        at = 0.5 + b * 0.5
        add(at, kick if b % 2 == 0 else snare)
        truth.append((at, "kick" if b % 2 == 0 else "snare"))
        add(at + 0.25, hat)
        truth.append((at + 0.25, "hat"))
    return y, truth


def score(found, truth, tol=0.02):
    out = {}
    for k in ("kick", "snare", "hat"):
        want = [a for a, kk in truth if kk == k]
        got = [h["at"] for h in found if h["kind"] == k]
        hit = [w for w in want if got and min(abs(g - w) for g in got) <= tol]
        right = [g for g in got if want and min(abs(g - w) for w in want) <= tol]
        out[k] = (len(hit) / max(1, len(want)), len(right) / max(1, len(got)))
    return out


class Hits(unittest.TestCase):
    def test_each_drum_found_on_time_and_chords_are_not_hits(self):
        y, truth = drum_track()
        found = bt.hits(y, SR)
        for k, (recall, precision) in score(found, truth, tol=0.005).items():
            self.assertEqual(recall, 1.0, k)
            self.assertEqual(precision, 1.0, k)

    def test_hits_have_beats_when_given(self):
        y, _ = drum_track()
        found = bt.hits(y, SR, beats=[0.5 + 0.5 * i for i in range(15)])
        kick = next(h for h in found if h["kind"] == "kick")
        self.assertEqual(kick["beat"][1], 0.0)

    def test_on_our_beds_whose_drums_are_known(self):
        # the beds are made by tools/music.py, which lists every drum it plays (drum_hits): a real mix, with bass,
        # plucks, pads, reverb and a soft clip, and an exact answer. Measured at this commit: kicks 0.73 / 0.79,
        # hats 0.81 / 0.92 (recall / precision); snares and claps are the weak class (0.37 / 0.51)
        tot = {k: [0, 0, 0, 0] for k in ("kick", "snare", "hat")}
        for bed in mu.BEDS:
            f = LIB / bed.id / "track.ogg"
            if not f.exists():
                self.skipTest("the music beds aren't built")
            truth = [(h["at"], h["kind"]) for h in mu.drum_hits(bed) if h["kind"] in tot]
            found = bt.hits(bt.load(f))
            for k, (r, p) in score(found, truth).items():
                n_want = sum(kk == k for _, kk in truth)
                n_got = sum(h["kind"] == k for h in found)
                tot[k][0] += r * n_want
                tot[k][1] += n_want
                tot[k][2] += p * n_got
                tot[k][3] += n_got
        rate = {k: (v[0] / v[1], v[2] / max(1, v[3])) for k, v in tot.items()}
        self.assertGreater(rate["kick"][0], 0.65)
        self.assertGreater(rate["kick"][1], 0.7)
        self.assertGreater(rate["hat"][0], 0.7)
        self.assertGreater(rate["hat"][1], 0.85)
        self.assertGreater(rate["snare"][1], 0.4)

    def test_bed_grids_list_their_drums(self):
        import json
        g = json.loads((LIB / "drive-128" / "grid.json").read_text(encoding="utf-8"))
        kinds = {h["kind"] for h in g["hits"]}
        self.assertTrue({"kick", "snare", "hat", "drop", "end"} <= kinds)
        self.assertEqual(g["hits"], sorted(g["hits"], key=lambda h: h["at"]))


@unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
class Offset(unittest.TestCase):
    def test_a_track_played_late_in_a_film_is_measured(self):
        tmp = Path(tempfile.mkdtemp(prefix="beats-offset-"))
        try:
            y, _ = drum_track()
            track, film = tmp / "track.wav", tmp / "film.wav"
            for path, x in ((track, y), (film, np.concatenate([np.zeros(int(0.04 * SR), np.float32), y]))):
                subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                                str(path)], input=x.astype(np.float32).tobytes(), check=True)
            off = bt.audio_offset(film, track, span=7)
            self.assertAlmostEqual(off, 0.04, delta=0.004)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
