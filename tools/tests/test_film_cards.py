"""library/motion/SHOTS.md and library/motion/styles/: every piece, scheme, look, bed and sound they name exists.
python -m pytest tools/tests"""
import re
import sys
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
LIB = ROOT / "library"
sys.path.insert(0, str(ROOT / "tools"))


def cards():
    return [LIB / "motion/SHOTS.md", *sorted((LIB / "motion/styles").glob("*.md"))]


class Cards(unittest.TestCase):
    def setUp(self):
        self.pieces = {p.name for p in (LIB / "motion/pieces").iterdir() if (p / "piece.js").exists()}
        s = yaml.safe_load((LIB / "schemes.yaml").read_text(encoding="utf-8"))
        s = s.get("schemes", s)
        self.schemes = {x["id"] for x in s} if isinstance(s, list) else set(s)
        self.grades = {p.stem for p in (LIB / "grades").glob("*.cube")}
        self.beds = {p.name for p in (LIB / "music").iterdir() if p.is_dir()}

    def test_named_things_exist(self):
        bad = []
        for f in cards():
            text = f.read_text(encoding="utf-8")
            for name in re.findall(r"`([a-z0-9]+(?:-[a-z0-9]+)+)`", text):
                known = name in self.pieces | self.schemes | self.grades | self.beds
                if not known and not self.is_sound(name) and not self.is_shot(name):
                    bad.append(f"{f.name}: {name}")
        self.assertEqual(bad, [], "names in the cards that are no piece, scheme, look, bed, sound or shot")

    def test_sound_ids_exist(self):
        bad = []
        for f in cards():
            for sid in re.findall(r'film\.sound\("([a-z0-9-]+)"', f.read_text(encoding="utf-8")):
                if not self.is_sound(sid):
                    bad.append(f"{f.name}: {sid}")
        self.assertEqual(bad, [])

    def test_styles_have_every_section(self):
        for f in sorted((LIB / "motion/styles").glob("*.md")):
            if f.name == "README.md":
                continue
            heads = re.findall(r"^\d+\. \*\*([^*]+)\*\*", f.read_text(encoding="utf-8"), re.M)
            self.assertEqual(len(heads), 10, f.name)

    def is_sound(self, name):
        import sound
        if not hasattr(self, "_sounds"):
            self._sounds = set(sound.library())
        return name in self._sounds

    def is_shot(self, name):
        if not hasattr(self, "_shots"):
            self._shots = set(re.findall(r"^### ([a-z0-9-]+)", (LIB / "motion/SHOTS.md").read_text(encoding="utf-8"), re.M))
        return name in self._shots


if __name__ == "__main__":
    unittest.main()
