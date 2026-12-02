"""Have a harness worker build an original site from the library: a brief + a handful of features.

  python tools/build_site.py <id> [--worker strata|sensenova] [--timeout 3600]

Reads library/builds/<id>/brief.md, follows docs/building-a-site.md, writes library/builds/<id>/index.html and
build.yaml. The point is to test the library: the model composes from our features, code and assets.
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from ask_harness import ROOT, WORKERS, run  # noqa: E402

JOB = """Job: build an original website from the Jev Design library.

Read `docs/building-a-site.md` (how to build from the library: templates, features, real code, assets, kit) and the
brief `library/builds/{id}/brief.md`. Then build it:

- Write `library/builds/{id}/index.html` (plus `site.js` / `site.css` beside it if you want) and
  `library/builds/{id}/build.yaml` as the doc describes. Load the kit with `../../demo-kit/kit.js` and
  `../../demo-kit/kit.css` (paths are relative to the page). No knob panel on a real site: put the knob values in
  one CONFIG object at the top of the script instead.
- For every feature the brief names, read its YAML in `library/features/`; if it has a `feature.js`, import it and
  mount it with your knob values (never copy or bundle its code into the page: pages are served over http);
  otherwise reuse its demo's code; for the rest, adapt the real code the brief points to in `workspace/vendor/` (keep licence comments).
- Real photos via `photos()`, a font pairing via `fonts()`, GSAP + Lenis from `CDN`. Invent the copy for the brand;
  never a source site's name, copy or images.
- Check it: `python tools/check_demo.py --page builds/{id}/index.html`, fix every error, look_at
  `workspace/demos/builds__{id}__index/default_1_load.png`, `default_2_mouse.png`, `default_4_scroll.png` and
  `phone_1_load.png`, and improve the weakest thing you see; repeat at least once. It should look like a finished,
  premium studio site, not a demo.
- In build.yaml set `model:` to the model you are.

Write only under library/builds/{id}/."""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("id")
    ap.add_argument("--worker", choices=list(WORKERS), default="strata")
    ap.add_argument("--timeout", type=int, default=3600)
    a = ap.parse_args()
    if not (ROOT / f"library/builds/{a.id}/brief.md").exists():
        sys.exit(f"no brief at library/builds/{a.id}/brief.md")
    code, secs = run(JOB.format(id=a.id), ROOT / f"workspace/logs/builds/{a.id}.{a.worker}.log",
                     timeout=a.timeout, worker=a.worker)
    ok = (ROOT / f"library/builds/{a.id}/index.html").exists()
    print(f"{a.id}: exit {code}, {secs:.0f}s, {'site written' if ok else 'NO SITE'}")


if __name__ == "__main__":
    main()
