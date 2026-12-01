"""Clone the vetted code sources (library/sources/snippets.yaml) into workspace/vendor/<id>/ for the workers to read.

  python tools/fetch_sources.py            # clone what's missing (shallow; `sparse` paths only where given)
  python tools/fetch_sources.py --update   # pull the ones already there

workspace/ is gitignored: the clones are reference material. Code adapted from them into a demo keeps its licence
line in a comment and is recorded in the feature's `built_from`.
"""
import argparse
import subprocess
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
VENDOR = ROOT / "workspace/vendor"


def git(*a, cwd=None):
    return subprocess.run(["git", *a], cwd=cwd, capture_output=True, text=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--update", action="store_true")
    a = ap.parse_args()
    VENDOR.mkdir(parents=True, exist_ok=True)
    for s in yaml.safe_load((ROOT / "library/sources/snippets.yaml").read_text(encoding="utf-8")):
        repo = s.get("repo")
        if not repo:
            continue
        d = VENDOR / s["id"]
        if d.exists():
            if a.update:
                git("pull", "--ff-only", cwd=d)
            print(f"have   {s['id']}")
            continue
        if s.get("sparse"):
            r = git("clone", "--depth", "1", "--filter=blob:none", "--sparse", repo, str(d))
            if r.returncode == 0:
                git("sparse-checkout", "set", "--no-cone", *s["sparse"], cwd=d)
        else:
            r = git("clone", "--depth", "1", repo, str(d))
        print(f"{'cloned' if r.returncode == 0 else 'FAILED'} {s['id']}" + ("" if r.returncode == 0 else f": {r.stderr.strip()[:200]}"))
    (VENDOR / "README.txt").write_text("Clones of library/sources/snippets.yaml (tools/fetch_sources.py). Reference "
                                       "code: adapt with the licence line kept; never copy their images.\n")


if __name__ == "__main__":
    main()
