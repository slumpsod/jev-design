"""Where things are on this computer: Paragon, its `paragon` command, and the Python that runs the tools.

Nothing here assumes one person's folders. Each can be set with an environment variable; otherwise it is looked for:

  JEVH_HOME_REPO   the harness checkout (the folder with jevh/): next to this one (../jev-harness), then
                   ~/Projects/jev-harness, ~/jev-harness, then the folder of a `paragon` (or `jevh`) found on PATH
  JEVH_EXE         the paragon command (jevh still works): the harness's own .venv (Scripts/jevh.exe on Windows, bin/jevh elsewhere),
                   then `paragon` on PATH
  JEVD_PYTHON      the Python with this repo's requirements (requirements.txt): default, the one running now

  python tools/local.py      # prints what was found
"""
from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _is_harness(p: Path) -> bool:
    return (p / "jevh" / "accounts.py").is_file()


def harness_repo() -> Path | None:
    env = os.environ.get("JEVH_HOME_REPO")
    if env:
        return Path(env).expanduser()
    home = Path.home()
    for p in (ROOT.parent / "jev-harness", home / "Projects" / "jev-harness", home / "jev-harness"):
        if _is_harness(p):
            return p
    exe = shutil.which("paragon") or shutil.which("jevh")
    if exe:   # .../jev-harness/.venv/Scripts/jevh(.exe): walk up to the checkout
        for parent in Path(exe).resolve().parents:
            if _is_harness(parent):
                return parent
    return None


def jevh_exe() -> Path | None:
    env = os.environ.get("JEVH_EXE")
    if env:
        return Path(env).expanduser()
    repo = harness_repo()
    if repo:
        for p in (repo / ".venv" / "Scripts" / "jevh.exe", repo / ".venv" / "bin" / "jevh"):
            if p.is_file():
                return p
    exe = shutil.which("paragon") or shutil.which("jevh")
    return Path(exe) if exe else None


def python() -> str:
    """The Python the worker should run this repo's tools with (grade.py needs numpy, scipy, OpenCV...)."""
    return (os.environ.get("JEVD_PYTHON") or sys.executable).replace("\\", "/")


if __name__ == "__main__":
    print("Pantheon:     ", ROOT)
    print("harness repo: ", harness_repo() or "NOT FOUND (set JEVH_HOME_REPO)")
    print("jevh command: ", jevh_exe() or "NOT FOUND (set JEVH_EXE)")
    print("tools python: ", python())
