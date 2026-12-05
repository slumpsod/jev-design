"""Have the harness worker record a preview video for each gallery card (a feature demo or a site), and check it.

  python tools/make_previews.py --only blend-difference-dot-cursor,odama [--redo] [--until HH:MM] [--worker strata]

An id is a feature (library/features/<id>/demo.html) or a site (library/remakes/<id>/ or library/builds/<id>/).
Each job: read what the effect is and what sets it off, write a gesture script, record it with
tools/preview_clip.py, look at the frame strip, and redo it until the clip shows the effect. One job at a time;
stops when Jed's own task takes the model or after --until. Logs and timings in workspace/logs/previews/.
"""
import argparse
import json
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from ask_harness import ROOT, WORKERS, busy, run  # noqa: E402

LIB = ROOT / "library"
LOGS = ROOT / "workspace/logs/previews"

JOB = """Job: record the preview video for one card of the Jev Design gallery, and check it yourself.

The card: {what}. Its page is `library/{page}`. Read {read} first: what the effect or the site does, and what
sets each part off (load, mouse move, hover, click, drag, scroll, key).

The clip loops silently on the card, about 8 seconds, and has one job: show someone in a glance what this {kind}
does. Plan it like a short screen recording by a designer showing it off: start on a good frame, then the
gestures that make the effect happen, slowly enough to read, on the parts of the page where it happens (find
them: read the page's HTML/CSS/JS for where things sit in a 1280x800 window, or take a look first with
`python tools/shoot.py {page} --path "..." --scroll 600`, which prints screenshot paths you can look_at).
{kind_note}

1. Write the gesture script `workspace/previews/{id}.json`, a JSON list of steps. The format is at the top of
   `tools/preview_clip.py` (read it): wait, move (glides over ms), click, down/up (drags), wheel (spread over ms),
   key, start. Total about 8 seconds; the recorder cuts at 10.
2. Record: `python tools/preview_clip.py {page} --script workspace/previews/{id}.json`. It writes
   `{folder}/preview.mp4` and `{folder}/preview-strip.png` (six frames across the clip) and prints page errors.
3. look_at `{folder}/preview-strip.png`. Ask: do the frames differ, and does the difference show the effect (not
   just a cursor dot moving over a still page)? Is the first frame a good-looking frame, not a loader or a blank?
   Is anything covering the effect? If the strip passes, STOP: the job is done. Do not record again to polish
   it, do not double-check it, go straight to step 4. Only if it fails, change the script and record again
   (at most four recordings).
4. Finish with one line saying what the clip shows, frame by frame, and anything you could not get to show.

Write only `workspace/previews/{id}.json` and the two files in `{folder}/`; change nothing else.
Aim to finish in about 10 minutes."""

FEATURE_NOTE = """It is one feature's demo page (a small composed page around the effect); the knob panel is hidden
while recording. Move the mouse as a person would, with pauses: an effect that follows the pointer needs long
sweeps across the part of the page it covers; a hover effect needs the pointer to rest on the elements, one after
another; a scroll effect needs wheel steps with waits between them."""

SITE_NOTE = """It is a whole remade site: show its best moments in order, as a short tour: the opening frame, the
main interaction on the first screen (the mouse over the hero), then two or three scroll stops that change the
most. Leave time on each so it can be read; do not race to the footer."""


def card(cid):
    if (LIB / "features" / cid / "demo.html").exists():
        f = LIB / "features" / f"{cid}.yaml"
        return dict(id=cid, kind="feature", page=f"features/{cid}/demo.html", folder=f"library/features/{cid}",
                    what=f"the feature `{cid}`", read=f"`library/features/{cid}.yaml` (`what`, `how`, the trigger)"
                    + (" and the demo's own HTML/JS" if f.exists() else ""), kind_note=FEATURE_NOTE)
    for folder, file in (("remakes", "recipe.yaml"), ("builds", "build.yaml")):
        if (LIB / folder / cid / "index.html").exists():
            return dict(id=cid, kind="site", page=f"{folder}/{cid}/index.html", folder=f"library/{folder}/{cid}",
                        what=f"the site `{cid}` ({'a remake of a studied site' if folder == 'remakes' else 'an original build'})",
                        read=f"`library/{folder}/{cid}/{file}` and the page's index.html", kind_note=SITE_NOTE)
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="", help="comma-separated feature or site ids (default: every card)")
    ap.add_argument("--redo", action="store_true")
    ap.add_argument("--until", default="")
    ap.add_argument("--worker", choices=list(WORKERS), default="strata")
    ap.add_argument("--kind", choices=["all", "site", "feature"], default="all",
                    help="without --only: just the sites (remakes, builds) or just the features")
    a = ap.parse_args()
    os.environ["JEVH_NO_LEARN"] = "1"   # the harness's after-turn learning call cost ~4 min a clip and learns nothing here
    sites =(sorted(p.parent.name for p in (LIB / "remakes").glob("*/index.html"))
             + sorted(p.parent.name for p in (LIB / "builds").glob("*/index.html")))
    feats = sorted(p.parent.name for p in (LIB / "features").glob("*/demo.html"))
    ids = [s for s in a.only.split(",") if s] or (
        (sites if a.kind != "feature" else []) + (feats if a.kind != "site" else []))
    stats = []
    for cid in ids:
        c = card(cid)
        if not c:
            print(f"{cid}: no demo or site page, skipped", flush=True)
            continue
        mp4 = ROOT / c["folder"] / "preview.mp4"
        if mp4.exists() and not a.redo:
            continue
        if a.until and time.strftime("%H:%M") >= a.until:
            print(f"past {a.until}: stopping", flush=True)
            break
        if busy(a.worker):
            print(f"{a.worker} is busy with another task (Jed's?): stopping; run again later to carry on.", flush=True)
            break
        before = mp4.stat().st_mtime if mp4.exists() else 0
        code, secs = run(JOB.format(**c), LOGS / f"{cid}.{a.worker}.log", timeout=1200, worker=a.worker)
        ok = mp4.exists() and mp4.stat().st_mtime > before
        stats.append({"id": cid, "kind": c["kind"], "exit": code, "secs": round(secs), "clip": ok})
        print(f"{cid}: exit {code}, {secs:.0f}s, {'clip written' if ok else 'NO CLIP'}", flush=True)
        LOGS.mkdir(parents=True, exist_ok=True)
        (LOGS / "stats.json").write_text(json.dumps(stats, indent=1))
    print(f"done: {sum(s['clip'] for s in stats)}/{len(stats)} clips written")


if __name__ == "__main__":
    main()
