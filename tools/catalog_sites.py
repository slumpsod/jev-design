"""Have the harness worker write one library entry per site, from the probe's facts and screenshots.

  python tools/catalog_sites.py [--only id1,id2] [--redo]

Reads workspace/probe/<id>/ (info.json + screenshots, made by tools/probe_sites.py) and
library/sources/sites.txt; writes library/sources/sites/<id>.yaml through the worker, then splits each site into a template and features
(library/templates/, library/features/; see docs/library-format.md). One job per step, one at a
time (Strata has one slot); stops when Jed's own task takes the model. Logs and timings in workspace/logs/.
"""
import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from ask_harness import ROOT, busy, run  # noqa: E402

import yaml  # noqa: E402

PROBE = ROOT / "workspace/probe"
OUT = ROOT / "library/sources/sites"
LOGS = ROOT / "workspace/logs/catalog"

JOB = """Job: write the Jev Design library entry for one website.

Site id: {id}
URL: {url}
{note}
A headless browser already loaded it (1440x900), moved the mouse across it and scrolled. What it recorded is in
`{probe}/info.json` (libraries found in its scripts, canvases, videos, fonts, cursor elements, headings), and the
screenshots are `{probe}/1_load.png` (after load), `2_mouse.png` (after mouse moves), `3_mouse2.png`,
`4_scroll.png` and `5_scroll2.png` (after scrolling). Note: headless WebGL is software-rendered, so a 3D scene
may show blank or half-loaded in the screenshots; say so rather than guess. The `libs` list is a loose text
match over the scripts: "webgpu" and "curtains/shaders" also match plain three.js builds (which contain WebGPU
code and shader strings), so list WebGPU or custom shaders only if you see them used.

1. Read info.json. Look at the screenshots with look_at (at least 1_load, 2_mouse and 4_scroll), asking what is
   on screen, the layout, the type, the colours, and what changed between them.
2. If the screenshots leave the main effect unclear, open the site with your browser tool and look for yourself
   (mouse over the hero, scroll). Don't sign up, buy or submit anything.
3. Write `library/sources/sites/{id}.yaml` with exactly these keys (YAML, short values):

```yaml
id: {id}
name: <site or studio name>
url: {url}
kind: <portfolio | agency | brand | product | campaign | template | tool>
licence: <"All rights reserved (live site)" unless the site says otherwise>
use: study
stack: [<frameworks and libraries, from info.json; only what it shows>]
look: <one or two sentences: layout, type, colours, mood>
techniques:            # the effects worth learning, most important first; 2-6 of them
  - name: <short name, e.g. "cursor-following 3D object">
    trigger: <mouse | scroll | load | hover | click | time>
    how: <how it is likely built, naming the library if info.json shows it>
    seen: <yes = you saw it in a screenshot or the live site | guess>
fonts: [<from info.json>]
palette: [<3-5 hex colours you can read off the screenshots>]
recipe_ideas:          # recipes we could write from this site, in our own code
  - <one line each, 1-4 of them>
notes: <anything odd: didn't render headless, needs WebGPU, heavy video, etc.>
```

Go deep on the 2-4 effects that make the site worth studying (reading its HTML, CSS and scripts is fine: we
study, we never copy). Aim to be done in about 10 minutes. If the probe saw little (an iframe wrapper, nothing
rendered headless), find the real page as you would by hand. Only the YAML file; no other files."""


SPLIT_JOB = """Job: split one studied website into a Jev Design template and features.

Read `docs/library-format.md` first: it defines templates, features, slots and knobs. Then read the site's entry
`library/sources/sites/{id}.yaml`, and the screenshots in `{probe}/` with look_at if the layout isn't clear from the
entry. Read `library/features/INDEX.md` (every feature so far) and `library/templates/INDEX.md`.

1. Features: for each technique in the entry worth reusing (skip analytics, CMS plumbing and anything that only
   makes sense for that brand), either
   - add this site to an existing feature that does the same thing (append `{id}` to its `seen_in`, add any new
     knobs, note a variant under `how`), or
   - write a new `library/features/<feature-id>.yaml` in the format from the doc.
   Make the knobs generous and concrete (colours, sizes, speeds, counts, easing, images, text, on/off parts):
   they are how a design gets customised. Describe the build in your own words; never paste the site's code.
2. Template: write `library/templates/<template-id>.yaml` for the site's page composition, in the format from the
   doc, with `based_on: [{id}]`. Name it by what it is (e.g. `one-screen-object-cabinet`), not after the site.
   Fill every slot with a feature id from step 1 or the index. Suggest free fonts (Google Fonts / Fontshare) that
   match the site's type instead of its own fonts. If an existing template is the same composition, add `{id}` to
   its `based_on` and note the differences instead of making a new one.
3. Run `python tools/library_index.py` so the indexes include your files, and check it reports no BROKEN YAML.

Write only under library/features/ and library/templates/; leave the site entry as it is."""


NO_BROWSER = """

Don't use the browser tool for this job (it can hang on heavy WebGL pages). Instead of step 2: fetch the page's
HTML, and the scripts and CSS it loads, with Python (urllib, a desktop browser User-Agent, 20 s timeouts) and read
them; the probe screenshots are what the page looks like."""


def split_done(sid: str) -> bool:
    for f in (ROOT / "library/templates").glob("*.yaml"):
        try:
            d = yaml.safe_load(f.read_text(encoding="utf-8")) or {}
        except yaml.YAMLError:
            continue
        if isinstance(d, dict) and sid in (d.get("based_on") or []):
            return True
    return False


def sites():
    for line in (ROOT / "library/sources/sites.txt").read_text().splitlines():
        if line.strip() and not line.startswith("#"):
            sid, url, *rest = line.split(None, 2)
            yield sid, url, (rest[0] if rest else "")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--redo", action="store_true")
    ap.add_argument("--no-split", action="store_true", help="write site entries only")
    ap.add_argument("--worker", choices=["strata", "sensenova"], default="strata")
    ap.add_argument("--until", default="", help="HH:MM: start no new site after this time (Jed's Strata window)")
    a = ap.parse_args()
    only = {s for s in a.only.split(",") if s}
    OUT.mkdir(parents=True, exist_ok=True)
    stats = []
    for sid, url, note in sites():
        if only and sid not in only:
            continue
        need_entry = a.redo or not (OUT / f"{sid}.yaml").exists()
        need_split = not a.no_split and (need_entry or not split_done(sid))
        if not (need_entry or need_split):
            continue
        if not (PROBE / sid / "info.json").exists():
            print(f"{sid}: no probe, skipped", flush=True)
            continue
        for step in (["entry"] if need_entry else []) + (["split"] if need_split else []):
            if a.until and time.strftime("%H:%M") >= a.until:
                print(f"past {a.until}: stopping; run again later to carry on.", flush=True)
                return finish(stats)
            if busy(a.worker):
                print(f"{a.worker} is busy with another task (Jed's?): stopping; run again later to carry on.", flush=True)
                return finish(stats)
            if step == "entry":
                job = JOB.format(id=sid, url=url, probe=f"workspace/probe/{sid}",
                                 note=f"Jed's note: {note}\n" if note else "")
            elif (OUT / f"{sid}.yaml").exists():
                job = SPLIT_JOB.format(id=sid, probe=f"workspace/probe/{sid}")
            else:
                continue
            if a.worker == "sensenova":
                job += NO_BROWSER
            code, secs = run(job, LOGS / f"{sid}.{step}.{a.worker}.log", timeout=3600, worker=a.worker)
            ok = (OUT / f"{sid}.yaml").exists() if step == "entry" else split_done(sid)
            stats.append({"id": sid, "step": step, "exit": code, "secs": round(secs), "ok": ok})
            print(f"{sid} {step}: exit {code}, {secs:.0f}s, {'ok' if ok else 'NOTHING WRITTEN'}", flush=True)
            (LOGS / "stats.json").write_text(json.dumps(stats, indent=1))
    finish(stats)


def finish(stats):
    print(f"done: {sum(s['ok'] for s in stats)}/{len(stats)} steps wrote their files")


if __name__ == "__main__":
    main()
