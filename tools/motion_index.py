"""Write library/motion/PIECES.md: one card per motion piece (what it is, when to use it, its knobs with their
defaults and comments, what build() returns), from each piece's piece.yaml and the `defaults` in its piece.js.
Run it after adding or changing a piece:  python tools/motion_index.py
then python tools/motion_previews.py (the app's Motion page: a preview clip per piece and film, library/app/motion.json).
"""
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
PIECES = ROOT / "library/motion/pieces"


def alias(pid):
    """kinetic-title -> kineticTitle: the name a film imports the piece as."""
    a, *rest = pid.split("-")
    return a + "".join(w.title() for w in rest)


def card(d):
    y = yaml.safe_load((d / "piece.yaml").read_text(encoding="utf-8"))
    js = (d / "piece.js").read_text(encoding="utf-8")
    m = re.search(r"export const defaults = \{\n(.*?)\n\};", js, re.S)
    knobs = m.group(1).rstrip() if m else ""
    ex = re.search(r"^//\s+(?:const \w+ = )?await build\(.*$", js, re.M)
    out = [f"## {y['id']}", "", y["what"], "", f"**Use for:** {y['when']}  ", f"**Avoid:** {y['avoid']}  ",
           f"**Returns:** {y['returns']}" + ("  " if y.get("from") else ""),
           *([f"**From the website library:** {y['from']}"] if y.get("from") else []), "",
           "```js", f'import * as {alias(y["id"])} from "/motion/pieces/{y["id"]}/piece.js";']
    if ex:
        out.append(ex.group(0).lstrip("/ ").strip().replace("await build(", "await " + alias(y["id"]) + ".build("))
    out += ["// knobs (defaults):", "{", knobs, "}", "```", ""]
    return "\n".join(out)


def main():
    cards = [card(d) for d in sorted(PIECES.iterdir()) if (d / "piece.yaml").exists()]
    head = ("# Motion pieces\n\nWritten by `tools/motion_index.py` from each piece's piece.yaml and piece.js: don't edit by hand.\n"
            "Every piece: `const r = await NAME.build(film, { knobs }, { at, parent })`. Knobs you leave out keep their "
            "defaults. `at` is when it starts (s); r.end is when it is done, r.shown when its text has landed.\n\n")
    (ROOT / "library/motion/PIECES.md").write_text(head + "\n".join(cards), encoding="utf-8")
    print(f"library/motion/PIECES.md: {len(cards)} pieces")


if __name__ == "__main__":
    main()
