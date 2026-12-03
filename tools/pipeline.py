"""Take studied sites through the whole library pipeline, one worker job at a time.

  python tools/pipeline.py [--sites a,b] [--until HH:MM] [--worker strata] [--no-demos] [--split-only]

Per site: entry (catalog_sites) -> split into template + features -> remake from library parts (writes the
feature modules it needs) -> demos for that site's features still without one. Skips steps already done, so it
resumes where it stopped. --split-only: entry + split, no remake (the quality session builds the page). Stops before a step when: past --until, the worker is busy with someone else's task, or
workspace/STOP exists (create it to stop after the current job; the pipeline deletes it). Sites go in sites.txt
order, the ones already split first.
"""
import argparse
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from ask_harness import ROOT, busy  # noqa: E402
from catalog_sites import sites, split_done  # noqa: E402

import yaml  # noqa: E402

STOP = ROOT / "workspace/STOP"
PY = sys.executable


def site_features(sid):
    out = []
    for f in sorted((ROOT / "library/features").glob("*.yaml")):
        try:
            d = yaml.safe_load(f.read_text(encoding="utf-8")) or {}
        except yaml.YAMLError:
            continue
        if isinstance(d, dict) and sid in (d.get("seen_in") or []):
            out.append(f.stem)
    return out


def step(args, label):
    print(f"[{time.strftime('%H:%M')}] {label}", flush=True)
    subprocess.run([PY, *args], cwd=ROOT)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sites", default="")
    ap.add_argument("--until", default="")
    ap.add_argument("--worker", default="strata")
    ap.add_argument("--no-demos", action="store_true")
    ap.add_argument("--split-only", action="store_true")
    a = ap.parse_args()
    order = [s for s, _, _ in sites()]
    if a.sites:
        order = [s for s in a.sites.split(",") if s]
    else:
        order.sort(key=lambda s: not split_done(s))           # split sites first: they can go straight to a remake
    STOP.unlink(missing_ok=True)
    started = time.strftime("%H:%M")
    overnight = bool(a.until) and a.until <= started      # e.g. started 23:14, --until 08:00: stop tomorrow morning

    def past_until():
        now = time.strftime("%H:%M")
        if overnight:
            return a.until <= now < started                 # after midnight and past the hour, before today's start
        return now >= a.until

    def halt():
        if STOP.exists():
            STOP.unlink(); print("STOP file found: stopping.", flush=True); return True
        if a.until and past_until():
            print(f"past {a.until}: stopping.", flush=True); return True
        if busy(a.worker):
            print(f"{a.worker} is busy with another task: stopping.", flush=True); return True
        return False

    w = ["--worker", a.worker]
    for sid in order:
        if not (ROOT / f"library/sources/sites/{sid}.yaml").exists() or not split_done(sid):
            if halt():
                return
            step(["tools/catalog_sites.py", "--only", sid, *w], f"{sid}: entry + split")
            if not split_done(sid):
                print(f"{sid}: no split written, moving on", flush=True)
                continue
        if a.split_only:
            continue
        if not (ROOT / f"library/remakes/{sid}/recipe.yaml").exists():
            if halt():
                return
            step(["tools/remake_site.py", sid, *w], f"{sid}: remake")
        if a.no_demos:
            continue
        todo = [f for f in site_features(sid) if not (ROOT / f"library/features/{f}/feature.js").exists()
                or not (ROOT / f"library/features/{f}/demo.html").exists()]
        for fid in todo:
            if halt():
                return
            step(["tools/build_demos.py", "--only", fid, "--redo", *w], f"{sid}: demo {fid}")
    print("pipeline: all sites done", flush=True)


if __name__ == "__main__":
    main()
