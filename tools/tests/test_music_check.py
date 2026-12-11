"""--check's notes on a film's music (render_motion.music_notes): no browser needed."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import render_motion as rm  # noqa: E402

MUSIC = {"track": "tech-124", "bpm": 120, "first_downbeat": 0.25, "at": 0, "from": 0, "length": 30, "drop": 8.25,
         "sync": {"moved": [{"from": 2.1, "to": 2.25}], "missed": [], "slowest": 0.95, "fastest": 1.04}}


class MusicNotes(unittest.TestCase):
    def test_no_music(self):
        self.assertEqual(rm.music_notes(None, 10, [1.0], [], 30), ([], None))

    def test_on_and_off_the_beat(self):
        # beats at 0.25 + k/2, half beats between: 0.75 and 2.25 are on the grid, 1.1 is 0.1 s (3 frames) late
        notes, line = rm.music_notes(MUSIC, 20, [0.75, 2.25, 1.1], [{"sound": "whoosh", "at": 4.0},
                                     {"sound": "room", "at": 3.37, "free": True}, {"sound": "hit", "at": 5.33}], 30)
        self.assertEqual(len([n for n in notes if n.startswith("beat:")]), 2, notes)
        self.assertTrue(any("cut at 1.10 s is +3.0 frames" in n for n in notes), notes)
        self.assertTrue(any("hit at 5.33" in n for n in notes))
        self.assertIn("tech-124 at 120 BPM, drop at 8.25 s", line)
        self.assertIn("moved 1 moments", line)

    def test_track_too_short_and_hard_stretch(self):
        m = dict(MUSIC, length=12, sync=dict(MUSIC["sync"], fastest=1.12, unpinned=True))
        notes, _ = rm.music_notes(m, 20, [], [], 30)
        self.assertTrue(any("ends at 12.0 s, 8.0 s before" in n for n in notes), notes)
        self.assertTrue(any("12% slower" in n for n in notes), notes)
        self.assertTrue(any("could not be kept" in n for n in notes), notes)


if __name__ == "__main__":
    unittest.main()
