"""Have the harness worker build a working demo for each feature, and check it in a browser itself.

  python tools/build_demos.py [--only id1,id2] [--redo] [--until HH:MM]

For each library/features/<id>.yaml without library/features/<id>/demo.html, one worker job (Strata, through
jevh) writes the demo with the shared kit (library/demo-kit/), runs tools/check_demo.py on it, looks at the
screenshots, fixes what is wrong, and sets the feature's status to `demo`. One job at a time; stops when Jed's
own task takes the model or after --until. Logs and timings in workspace/logs/demos/.
"""
import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from ask_harness import ROOT, busy, run  # noqa: E402

FEAT = ROOT / "library/features"
LOGS = ROOT / "workspace/logs/demos"

JOB = """Job: build a PREMIUM demo of one Jev Design feature from real, licensed code and assets, and check it yourself.

Feature: `{id}`, described in `library/features/{id}.yaml`{create_note}. Read all of it (`how`, `knobs`,
`fallbacks`). Its source sites are the `seen_in` ids: entries in `library/sources/sites/`, screenshots in
`workspace/probe/<site>/`. The format is in `docs/library-format.md`.

The bar: this demo is a premium feature someone would pay for. It should look like a section of an award-winning
site (the source sites are the standard), not a code sample. Hand-rolled vanilla effects on gradient placeholders
are what we are replacing.

1. Find real code to build from (do this first, before writing anything):
   - `library/sources/snippets.yaml` lists vetted, licensed sources; clones are in `workspace/vendor/<id>/`
     (Codrops demo repos, all MIT; three.js examples, MIT; OGL examples, Unlicense; Lenis, MIT; postprocessing,
     Zlib). Search them for the closest real implementation of this effect (e.g. grep for the technique's words in
     `workspace/vendor/*/js` and `*.html`), read it, and adapt it. Prefer proven code over writing from scratch.
   - Build on the libraries premium sites use, from `CDN` in the kit: GSAP 3.15 (timelines, expo/power easing,
     ScrollTrigger, SplitText, Flip, Observer - free incl. plugins), Lenis smooth scroll, three.js r181 or OGL for
     WebGL, postprocessing for bloom/grain/chromatic aberration.
   - Keep the licence: at the top of adapted code put a comment like
     `// Adapted from codrops/MotionTrailAnimations (MIT, (c) Codrops)`. Never copy code from the live source sites
     and never use a repo's images (they belong to photographers).
2. Write the effect as a module, `library/features/{id}/feature.js` (+ `feature.css` if it needs styles), with
   the contract in docs/library-format.md ("Feature code"): `defaults` holding every knob, `mount(root, knobs)`
   returning `update()` and `destroy()`, licence lines at the top, no page content inside. This module is what
   remakes and new sites reuse, so all the quality lives here.{existing}
   Then write `library/features/{id}/demo.html`, one page, full window, that imports `./feature.js`, mounts it,
   and wires the knob panel to `update()`:
   - Kit: `<link rel="stylesheet" href="../../demo-kit/kit.css">` and import from `../../demo-kit/kit.js`
     (read it): `knobs`, `photos`, `fonts`, `CDN`, `asset`, `HDRI`, `MODELS`, `ready`, `reducedMotion`, `coarsePointer`.
   - Real assets: `await photos({{ n, category, tags, tone, orientation, w, h }})` for photography (Unsplash via
     picsum; credit the author somewhere small), `fonts("studio" | "grotesk" | "editorial" | "brutal" | "luxe" |
     "tech")` for type that matches the source site's feel, `asset(MODELS.bust)` / `asset(HDRI.studio)` for CC0 3D
     (three's GLTFLoader / HDRLoader). No gradient placeholders unless the effect is about abstract colour.
   - Craft: a composed page around the effect (real-feeling headline and copy, nav, a second section), an intro
     animation on load, eased motion everywhere (no linear tweens, no instant jumps), hover/cursor states,
     consistent spacing and a type scale. The effect is the star; the page makes it read as premium.
   - Every YAML knob that can be shown live is in the panel (same name, default, range) and changes the effect
     without a reload. Call `ready()` once it runs. Honour the YAML `fallbacks`.
3. Check it: `python tools/check_demo.py {id}` (headless browser: load, mouse, click, scroll, knob extremes,
   reduced motion, phone; screenshots in `workspace/demos/{id}/`). Fix every error. Then look_at your
   `default_2_mouse.png` AND the source site's screenshot (`workspace/probe/<site>/2_mouse.png`) and ask: does mine
   look as finished as the source? what is missing (depth, motion, type, imagery, spacing)? Fix the biggest gap
   and check again - at least one improvement round. Headless WebGL is software-rendered: slow is fine, blank is not.
4. Update the YAML: `status: demo` (only when feature.js and demo.html both work); `built_from:` a list of {{source, files, licence}} for the code you adapted
   (or `[]` with a note if none fitted); `assets:` what the demo uses (photo ids/authors, models, fonts); any knob
   you added. Run `python tools/library_index.py`. If it doesn't work, leave the status and say why under `notes:`.

Aim to finish in about 35 minutes. Write only under library/features/ (the feature's folder and its YAML)."""


CREATE = {
    # features to write from scratch (YAML + demo) because a source site has the technique but no split yet
    "cursor-image-trail": ("heatbureau", "the cursor image trail"),
}


def create_note(fid):
    if (FEAT / f"{fid}.yaml").exists() or fid not in CREATE:
        return ""
    site, what = CREATE[fid]
    return (f" - this file doesn't exist yet: write it first, in the feature format from docs/library-format.md, for "
            f"{what} seen on `{site}` (library/sources/sites/{site}.yaml), with `seen_in: [{site}]`")


def existing_note(fid):
    if not (FEAT / fid / "demo.html").exists():
        return ""
    return (f"\n   A demo already exists (`library/features/{fid}/demo.html`, written before modules and possibly below the"
            f"\n   premium bar: check its notes in docs/review-log.md). Move its effect into feature.js, raising it to the bar"
            f"\n   and fixing what the review log says, rather than starting over if it is sound.")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--redo", action="store_true")
    ap.add_argument("--until", default="")
    ap.add_argument("--worker", choices=["strata", "sensenova"], default="strata")
    a = ap.parse_args()
    only = [s for s in a.only.split(",") if s]
    ids = only or sorted(f.stem for f in FEAT.glob("*.yaml"))
    stats = []
    for fid in ids:
        if (FEAT / fid / "feature.js").exists() and not a.redo:
            continue
        if a.until and time.strftime("%H:%M") >= a.until:
            print(f"past {a.until}: stopping", flush=True)
            break
        if busy(a.worker):
            print(f"{a.worker} is busy with another task (Jed's?): stopping; run again later to carry on.", flush=True)
            break
        code, secs = run(JOB.format(id=fid, create_note=create_note(fid), existing=existing_note(fid)), LOGS / f"{fid}.{a.worker}.log", timeout=2400, worker=a.worker)
        ok = (FEAT / fid / "feature.js").exists() and (FEAT / fid / "demo.html").exists()
        stats.append({"id": fid, "exit": code, "secs": round(secs), "demo": ok})
        print(f"{fid}: exit {code}, {secs:.0f}s, {'demo written' if ok else 'NO DEMO'}", flush=True)
        LOGS.mkdir(parents=True, exist_ok=True)
        (LOGS / "stats.json").write_text(json.dumps(stats, indent=1))
    print(f"done: {sum(s['demo'] for s in stats)}/{len(stats)} demos written")


if __name__ == "__main__":
    main()
