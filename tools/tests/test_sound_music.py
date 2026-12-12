"""Music in the sound mix (tools/sound.py): placed where the film says, levelled, faded and ducked under the effects.
Needs ffmpeg; no browser. python -m unittest discover tools/tests"""
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import sound as snd  # noqa: E402

TRACK = "/music/tech-124/track.ogg"


def silent_video(path, seconds):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", f"color=black:s=64x64:d={seconds}:r=30",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", str(path)], check=True)


def audio(path):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(path), "-f", "f32le", "-ac", "2", "-ar", "48000", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).mean(axis=1)


def rms_db(x):
    return 20 * np.log10(np.sqrt(np.mean(x.astype(np.float64) ** 2)) + 1e-9)


@unittest.skipUnless(shutil.which("ffmpeg") and (snd.ROOT / "library" / TRACK[1:]).exists(), "needs ffmpeg and the beds")
class MusicMix(unittest.TestCase):
    def setUp(self):
        self.d = Path(tempfile.mkdtemp())
        self.video = self.d / "v.mp4"
        silent_video(self.video, 8)

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)

    def mix(self, cues, music, name):
        out = self.d / name
        snd.mix(self.video, cues, out, music=music, film_dir=self.d)
        return audio(out)

    def test_placed_levelled_and_faded(self):
        y = self.mix([], {"file": TRACK, "at": 1.0, "from": 0.0, "fade_out": 1.0}, "a.mp4")
        sr = 48000
        self.assertLess(rms_db(y[: int(0.9 * sr)]), -70)                 # nothing before the music starts
        self.assertGreater(rms_db(y[int(1.1 * sr): int(3 * sr)]), -45)
        # levelled to MUSIC_LUFS: the bed's own level is -16, so this sits about 6 dB under the bed as built
        body = rms_db(y[int(2 * sr): int(6.5 * sr)])
        self.assertLess(body, -20)
        self.assertLess(rms_db(y[int(7.85 * sr):]), body - 12)            # faded out at the end

    def test_ducks_under_an_effect(self):
        music = {"file": TRACK, "at": 0.0, "from": 16.0, "fade_out": 0}     # from the drop: a steady loud part
        cue = [{"sound": "impact-heavy-hard", "at": 4.0}]
        both = self.mix(cue, music, "b.mp4")
        alone = self.mix(cue, dict(music, duck=False), "c.mp4")
        sr = 48000
        music_only = self.mix([], dict(music, duck=False), "m.mp4")
        ducked = both - (alone - music_only)                  # the music left in the ducked mix
        level = lambda x, a, b: rms_db(x[int(a * sr): int(b * sr)])
        # before the effect: untouched; under it: several dB down; a second after it: back (the music never stops)
        self.assertLess(abs(level(ducked, 1, 3) - level(music_only, 1, 3)), 0.5)
        self.assertLess(level(ducked, 4.02, 4.3), level(music_only, 4.02, 4.3) - 4)
        for a in (5.5, 6.5, 7.0):
            self.assertLess(abs(level(ducked, a, a + 0.5) - level(music_only, a, a + 0.5)), 1.0, a)

    def test_film_folder_track(self):
        shutil.copy(snd.ROOT / "library" / TRACK[1:], self.d / "song.ogg")
        y = self.mix([], {"file": "/film/song.ogg", "at": 0.0}, "d.mp4")
        self.assertGreater(rms_db(y[48000: 48000 * 3]), -45)


if __name__ == "__main__":
    unittest.main()


@unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
class EffectsOnly(unittest.TestCase):
    """Effects that all end well before the film: the mix used to hang (or stop the sound early) about three times in
    four on ffmpeg 8, from a bare apad cut by atrim. It must end, at the film's length, every time."""

    def test_ends_at_the_films_length_every_time(self):
        d = Path(tempfile.mkdtemp())
        try:
            video = d / "v.mp4"
            silent_video(video, 5)
            cues = [{"sound": "sting-minimal-short", "at": 0.45}, {"sound": "whoosh-medium-soft", "at": 1.4}]
            for i in range(6):
                out = d / f"o{i}.mp4"
                snd.mix(video, cues, out)
                self.assertAlmostEqual(len(audio(out)) / 48000, 5.0, delta=0.03)
        finally:
            shutil.rmtree(d, ignore_errors=True)
