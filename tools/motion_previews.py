"""Preview clips for the motion library, for the app's Motion page (library/app/motion.html).

For each piece, writes library/motion/pieces/<id>/preview.html (the piece with its default knobs, over a photo when
it is an overlay or a transition) and renders it to preview.mp4 (640 px wide, small); for each example film,
renders films/<id>/preview.mp4 from its film.html. Then writes library/app/motion.json, the page's catalogue.

  python tools/motion_previews.py            # only what is missing or older than its piece / film
  python tools/motion_previews.py --all      # everything again
  python tools/motion_previews.py --only led-sign,glitch
"""
import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "library"
PIECES = LIB / "motion/pieces"
FILMS = LIB / "motion/films"

# pieces that need something behind them to show what they do
OVER_PHOTO = {"callout", "lower-third", "glitch", "film-texture", "captions", "wipe-transition", "tv-static", "veil-intro",
              "noise-dissolve", "line-draw"}
SCHEME = "ember-stage"
# pieces that act on something: what to build before them, and the knobs to show them with
CUSTOM = {"pixel-fx": ("""import * as photoPush from "/motion/pieces/photo-push/piece.js";
await photoPush.build(film, { tags: ["architecture"], dur: 7, fadeIn: 0, fadeOut: 0, seed: 2 }, { at: 0 });
await pixelFx.build(film, { effect: "sparks", x: 50, y: 50, dur: 1.5 }, { at: 0.3 });
await pixelFx.build(film, { effect: "confetti", dur: 2 }, { at: 2.2 });
await photoPush.build(film, { tags: ["nature"], dur: 3, fadeIn: 0, fadeOut: 0, seed: 4 }, { at: 5.9 });
""", "{ effect: \"diamond\", dur: 1.4 }"),
          "cursor": ("""const card = film.add(`<div style="position:absolute;left:30%;top:30%;width:22%;height:36%;border-radius:calc(24*var(--u));
  background:var(--surface,#222);border:2px solid var(--line,#444);display:grid;place-items:center;font:600 calc(44*var(--u)) var(--font-body);color:var(--ink)">Drag me</div>`);
const btn = film.add(`<div style="position:absolute;left:62%;top:44%;padding:calc(22*var(--u)) calc(44*var(--u));border-radius:99px;
  background:var(--accent);color:var(--on-accent,#000);font:600 calc(40*var(--u)) var(--font-body)">Save</div>`);
film.show(card, 0); film.show(btn, 0);
""", "{ steps: [{ to: btn, do: \"click\", wait: 0.3 }, { to: card, do: \"drag\", drop: [50, 62] }] }"),
          "shape-morph": ("""const disc = film.add(`<div style="position:absolute;left:50%;top:50%;width:calc(220*var(--u));height:calc(220*var(--u));
  margin:calc(-110*var(--u)) 0 0 calc(-110*var(--u));border-radius:50%;background:var(--accent)"></div>`);
const next = film.add(`<div style="position:absolute;inset:0;display:grid;place-items:center;font:600 calc(120*var(--u)) var(--font-display);color:var(--bg)">Next scene.</div>`);
film.show(disc, 0, 1.6); film.show(next, 1.4);
""", "{ from: disc, colour: \"var(--ink)\", next }")}


def alias(pid):
    a, *rest = pid.split("-")
    return a + "".join(w.title() for w in rest)


def page(pid):
    a = alias(pid)
    behind = ""
    if pid in OVER_PHOTO:
        behind = ('import * as photoPush from "/motion/pieces/photo-push/piece.js";\n'
                  'await photoPush.build(film, { tags: ["architecture"], dur: 6, fadeIn: 0, fadeOut: 0, seed: 2 }, { at: 0 });\n')
    knobs = "{}"
    if pid in CUSTOM:
        behind, knobs = CUSTOM[pid]
    at = 0 if pid == "veil-intro" else 5.2 if pid == "pixel-fx" else 0.8 if pid in OVER_PHOTO else 0.3
    return f"""<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Motion piece: {pid}</title>
<body>
<script type="module">
// {pid} with its default knobs: the app's preview of the piece (written by tools/motion_previews.py).
import {{ Film }} from "/motion/core/motion.js";
import * as {a} from "/motion/pieces/{pid}/piece.js";
const film = await Film.create({{ scheme: "{SCHEME}" }});
{behind}await {a}.build(film, {knobs}, {{ at: {at} }});
if (film.tl.end < 4) film.duration = 5;            // a background or an overlay alone runs on; show it a while
film.ready();
</script>
</body></html>
"""


def render(html_dir: Path, out: Path):
    """Render the film in html_dir at half size, then shrink it to a small 640 px clip."""
    with tempfile.TemporaryDirectory() as td:
        big = Path(td) / "big.mp4"
        r = subprocess.run([sys.executable, str(ROOT / "tools/render_motion.py"), str(html_dir), "--out", str(big),
                            "--scale", "0.5", "--dir", td], capture_output=True, text=True, encoding="utf-8", errors="replace")
        if r.returncode or not big.exists():
            raise RuntimeError((r.stdout + r.stderr)[-600:])
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(big), "-vf", "scale=640:-2", "-c:v", "libx264",
                        "-crf", "30", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", str(out)], check=True)


def stale(out: Path, *srcs: Path) -> bool:
    return not out.exists() or any(s.exists() and s.stat().st_mtime > out.stat().st_mtime for s in srcs)


def catalogue():
    pieces = []
    for d in sorted(PIECES.iterdir()):
        y = d / "piece.yaml"
        if not y.exists():
            continue
        c = yaml.safe_load(y.read_text(encoding="utf-8"))
        src = [s.strip() for s in str(c.get("from", "")).split(",") if s.strip()]
        feats = [re.sub(r"\s*\(.*\)$", "", s) for s in src]
        pieces.append({"id": c["id"], "what": c["what"], "when": c["when"], "avoid": c["avoid"],
                       "from": [{"id": f, "demo": f"features/{f}/demo.html" if (LIB / f"features/{f}/demo.html").exists() else ""}
                                for f in feats],
                       "clip": f"motion/pieces/{c['id']}/preview.mp4" if (d / "preview.mp4").exists() else "",
                       "page": f"motion/pieces/{c['id']}/preview.html"})
    films = []
    for d in sorted(FILMS.iterdir()):
        f = d / "film.html"
        if not f.exists():
            continue
        text = f.read_text(encoding="utf-8")
        title = re.search(r"<title>(.*?)</title>", text)
        about = re.search(r"<script[^>]*>\s*//\s*(.*?)\n(?://\s*Shot list|import)", text, re.S)
        films.append({"id": d.name, "title": d.name.title(),
                      "about": re.sub(r"\s*\n//\s*", " ", about.group(1)).strip() if about else (title.group(1) if title else ""),
                      "clip": f"motion/films/{d.name}/preview.mp4" if (d / "preview.mp4").exists() else "",
                      "page": f"motion/films/{d.name}/film.html"})
    looks = []
    try:
        sys.path.insert(0, str(ROOT / "tools"))
        from make_grades import LOOKS
        for gid, (_chain, what, when) in LOOKS.items():
            if (LIB / f"grades/{gid}.cube").exists():
                looks.append({"id": gid, "what": what, "when": when, "cube": f"grades/{gid}.cube",
                              "preview": f"grades/{gid}.jpg" if (LIB / f"grades/{gid}.jpg").exists() else ""})
    except ImportError:
        pass
    (LIB / "app/motion.json").write_text(json.dumps({"films": films, "pieces": pieces, "looks": looks}, ensure_ascii=False, separators=(",", ":")),
                                          encoding="utf-8")
    return len(films), len(pieces)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--only", default="")
    ap.add_argument("--no-render", action="store_true", help="only write the pages and the catalogue")
    a = ap.parse_args()
    only = {x.strip() for x in a.only.split(",") if x.strip()}
    core = LIB / "motion/core/motion.js"
    failed = []
    for d in sorted(PIECES.iterdir()):
        if not (d / "piece.js").exists() or (only and d.name not in only):
            continue
        html = d / "preview.html"
        want = page(d.name)
        if not html.exists() or html.read_text(encoding="utf-8") != want:
            html.write_text(want, encoding="utf-8")
        out = d / "preview.mp4"
        if a.no_render or not (a.all or only or stale(out, d / "piece.js", html, core)):
            continue
        # the renderer looks for film.html: give it a folder holding this page under that name
        staged = d / "_preview_film"
        try:
            staged.mkdir(exist_ok=True)
            (staged / "film.html").write_text(want, encoding="utf-8")
            render(staged, out)
            print(f"{d.name}: {out.stat().st_size // 1024} KB", flush=True)
        except Exception as e:  # noqa: BLE001
            failed.append(d.name)
            print(f"{d.name}: FAILED {e}", flush=True)
        finally:
            shutil.rmtree(staged, ignore_errors=True)
    for d in sorted(FILMS.iterdir()):
        if not (d / "film.html").exists() or (only and d.name not in only):
            continue
        out = d / "preview.mp4"
        if a.no_render or not (a.all or only or stale(out, d / "film.html", core)):
            continue
        try:
            render(d, out)
            print(f"film {d.name}: {out.stat().st_size // 1024} KB", flush=True)
        except Exception as e:  # noqa: BLE001
            failed.append(d.name)
            print(f"film {d.name}: FAILED {e}", flush=True)
    nf, np_ = catalogue()
    print(f"library/app/motion.json: {nf} films, {np_} pieces" + (f"; failed: {', '.join(failed)}" if failed else ""))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
