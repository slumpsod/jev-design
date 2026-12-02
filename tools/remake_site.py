"""Have a harness worker remake a studied site from library parts only, and judge how close it got.

  python tools/remake_site.py <site> [--worker strata] [--timeout 5400]

Reads the site entry, its template and features, and the probe screenshots; writes library/remakes/<site>/
(index.html + recipe.yaml) and the feature modules it needs (library/features/<id>/feature.js). The remake is the
library's test: what can't be remade goes back into the library as a feature or knob.
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from ask_harness import ROOT, WORKERS, run  # noqa: E402

JOB = """Job: remake the website `{site}` from Jev Design library parts, and record how close it got.

The library exists so any model can reproduce a design from assets, code and instructions instead of reinventing
it. This job is its test. Read `docs/library-format.md` (templates, features, the `feature.js` module contract,
remakes) first.

What the original looks like: `library/sources/sites/{site}.yaml` (techniques, fonts, palette) and the probe
screenshots `workspace/probe/{site}/1_load.png`, `2_mouse.png`, `3_mouse2.png`, `4_scroll.png`, `5_scroll2.png`
(look at them with look_at; headless WebGL may show blank where the real page has a 3D scene: the entry says so).
Its parts: the template in `library/templates/` whose `based_on` lists `{site}`, and the features it names
(`library/features/<id>.yaml`, and `<id>/feature.js` where one exists already).

1. For each feature the template uses that has no `feature.js` yet, write it (most important to the site's look
   first): the module contract from the doc, built from real licensed code in `workspace/vendor/` (see
   `library/sources/snippets.yaml`; Codrops, three.js, OGL, Lenis, postprocessing) where something fits, licence
   lines kept, GSAP / Lenis / three / OGL from the kit's `CDN`. Premium quality: eased motion, no placeholders.
   Never copy the live site's code. Set the feature's YAML `status: demo` only if you also write its `demo.html`
   (a page importing `./feature.js` with the knob panel); otherwise leave the status.
2. Write `library/remakes/{site}/index.html` (+ `site.css` / `site.js`): the template's structure, mounting the
   feature modules with knob values tuned to match the original, our own placeholder copy in the same lengths and
   rhythm, photos from the kit's `photos()` (pick by category/tags/tone to match the original's imagery), and
   free fonts close to the original's (kit `fonts()` pairs, or other Fontshare / Google Fonts links). One Lenis +
   GSAP system for the page. Pages are served over http (the checker, the library server on :8770), so
   import the feature modules (`import * as trail from "../../features/<id>/feature.js"`) and the kit; never copy
   or bundle module code into the page (that forks the library: a fix to a feature must reach every page). Load the kit with `../../demo-kit/kit.js` and `../../demo-kit/kit.css`. No knob panel:
   one CONFIG object at the top of the script. Never the brand's name, copy, images, logo or code.
3. Check it: `python tools/check_demo.py --page remakes/{site}/index.html`, fix every error. Then look_at your
   `workspace/demos/remakes__{site}__index/default_1_load.png` next to `workspace/probe/{site}/1_load.png`, and your
   `default_4_scroll.png` next to the probe's `4_scroll.png`. Ask what differs (layout, scale, type, colour,
   imagery, motion) and close the biggest gap by tuning knobs or improving a feature module (not by special-casing
   the remake). At least two rounds.
4. Write `library/remakes/{site}/recipe.yaml` in the doc's format: template, fonts, palette, every slot's feature
   with the knob values you used, assets, a `fidelity` verdict (match / close / missing + what differs) for every
   technique in the site entry, and `gaps`: what the library still lacks to remake it fully. Set `model:` to the
   model you are (the model name you run as, not a tool or environment variable). If you changed the template's or a feature's YAML (new knob, better `how`), say so under `notes:`.
5. Run `python tools/library_index.py`.

Write a first recipe.yaml as soon as the page loads clean, then refine it: a run cut off without one is wasted.
Aim to finish in about 75 minutes. Write only under library/remakes/{site}/ and library/features/."""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("site")
    ap.add_argument("--worker", choices=list(WORKERS), default="strata")
    ap.add_argument("--timeout", type=int, default=5400)
    a = ap.parse_args()
    if not (ROOT / f"library/sources/sites/{a.site}.yaml").exists():
        sys.exit(f"no site entry library/sources/sites/{a.site}.yaml")
    job = JOB.format(site=a.site)
    notes = ROOT / f"docs/redo/{a.site}.md"                # the reviewer's notes on an earlier try
    if notes.exists():
        job += "\n\nReviewer's notes on the last try (they outrank the general steps above):\n" + notes.read_text(encoding="utf-8")
    code, secs = run(job, ROOT / f"workspace/logs/remakes/{a.site}.{a.worker}.log",
                     timeout=a.timeout, worker=a.worker)
    ok = (ROOT / f"library/remakes/{a.site}/index.html").exists()
    recipe = (ROOT / f"library/remakes/{a.site}/recipe.yaml").exists()
    print(f"{a.site}: exit {code}, {secs:.0f}s, {'remake written' if ok else 'NO REMAKE'}"
          f"{'' if recipe else ' (no recipe)'}", flush=True)
    return ok


if __name__ == "__main__":
    main()
