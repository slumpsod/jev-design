"""Print projects for the app: business cards, flyers, roll-ups and banners (library/print).

  workspace/projects/<pid>/print/design.html   the design, copied from a template, its words in one CONFIG block
  workspace/projects/<pid>/print/assets/       the person's uploads (a logo, photos)
  workspace/projects/<pid>/print/out/          what tools/render_print.py makes: print.pdf, print-marks.pdf,
                                               spot.pdf (foil), a PNG proof of each side, sheet.png, check.json

The Details form edits the CONFIG block in place (set_config), so the file stays the hand-editable source; the
worker edits the same file for anything the form can't do. Rendering runs tools/render_print.py in the background.

  python tools/printwork.py catalog      # rebuild library/app/print.json and each template's preview.png
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "library"
TEMPLATES = LIB / "print/templates"
CATALOG = LIB / "app/print.json"
FONT_SETS = ("studio", "grotesk", "editorial", "brutal", "luxe", "tech")
HEX = re.compile(r"^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$")
ASSET = re.compile(r"^assets/[A-Za-z0-9][A-Za-z0-9._ -]{0,90}\.(png|jpe?g|webp|gif|avif|svg)$", re.I)
PICTURE_KEYS = ("logo", "photo")

RENDERS: dict[str, dict] = {}
_lock = threading.Lock()


# ---------------------------------------------------------------- the CONFIG block of a design.html
_BLOCK = re.compile(r"(const CONFIG = \{\n)(.*?)(\n\};)", re.S)
_LINE = re.compile(r'^(\s*)("?[A-Za-z_][\w-]*"?)\s*:\s*(.*)$')


def _js_value(s):
    """The JS literal at the start of `s` (a string, number, bool or a flat { key: "value" } object) and what follows."""
    norm = re.sub(r'([{,]\s*)([A-Za-z_][\w-]*)\s*:', r'\1"\2":', s) if s.lstrip().startswith("{") else s
    v, end = json.JSONDecoder().raw_decode(norm.strip())
    lead = len(norm) - len(norm.lstrip())
    if norm is not s:                        # map the end back to the original text (the keys gained quotes)
        depth, i, q = 0, lead, False
        while i < len(s):
            c = s[i]
            if q:
                if c == "\\":
                    i += 1
                elif c == '"':
                    q = False
            elif c == '"':
                q = True
            elif c == "{":
                depth += 1
            elif c == "}":
                depth -= 1
                if depth == 0:
                    return v, s[i + 1:]
            i += 1
        raise ValueError("unclosed object")
    return v, s[lead + end:]


def get_config(html: str) -> dict:
    m = _BLOCK.search(html)
    if not m:
        return {}
    out = {}
    for line in m.group(2).splitlines():
        lm = _LINE.match(line)
        if not lm or lm.group(3).lstrip().startswith("//"):
            continue
        try:
            out[lm.group(2).strip('"')] = _js_value(lm.group(3))[0]
        except ValueError:
            continue
    return out


def _js(v):
    # JSON is valid JS; "<" escaped so a value can never close the <script>
    return json.dumps(v, ensure_ascii=False).replace("<", "\\u003c")


def set_config(html: str, values: dict) -> str:
    """The design with the CONFIG keys in `values` changed in place (comments and layout kept). Unknown keys are
    ignored: a template only has the fields its design uses."""
    m = _BLOCK.search(html)
    if not m:
        raise ValueError("this design has no CONFIG block")
    lines = m.group(2).splitlines()
    for i, line in enumerate(lines):
        lm = _LINE.match(line)
        if not lm:
            continue
        key = lm.group(2).strip('"')
        if key not in values:
            continue
        try:
            _, rest = _js_value(lm.group(3))
        except ValueError:
            continue
        rest = rest.lstrip()
        rest = rest[1:] if rest.startswith(",") else rest
        lines[i] = f"{lm.group(1)}{lm.group(2)}: {_js(values[key])},{rest}"
    return html[:m.start(2)] + "\n".join(lines) + html[m.end(2):]


def clean_values(values: dict, current: dict, formats=()) -> dict:
    """What the Details form may set: text fields as text, colours as hex, pictures as one of the uploads."""
    out = {}
    for k, v in (values or {}).items():
        if k not in current:
            continue
        old = current[k]
        if k == "format":
            if v in formats or not formats:
                out[k] = str(v)
        elif k == "fonts":
            if v in FONT_SETS:
                out[k] = v
        elif k == "colours":
            if isinstance(v, dict):
                ok = {str(n)[:20]: c for n, c in v.items() if isinstance(c, str) and HEX.match(c) and re.match(r"^[a-z][a-z-]*$", str(n))}
                out[k] = {**(old if isinstance(old, dict) else {}), **ok}      # the colours not sent stay as they were
        elif k in PICTURE_KEYS:
            if v == "" or (isinstance(v, str) and ASSET.match(v)):
                out[k] = v
        elif isinstance(old, bool):
            out[k] = bool(v)
        elif isinstance(old, (int, float)):
            try:
                out[k] = max(-1e6, min(1e6, float(v)))
                out[k] = int(out[k]) if out[k] == int(out[k]) else out[k]
            except (TypeError, ValueError):
                pass
        else:
            out[k] = str(v if v is not None else "")[:400]
    return out


# ---------------------------------------------------------------- templates
def templates() -> list[dict]:
    import yaml
    out = []
    for f in sorted(TEMPLATES.glob("*/template.yaml")):
        t = yaml.safe_load(f.read_text(encoding="utf-8")) or {}
        html = (f.parent / "design.html").read_text(encoding="utf-8")
        t["fields"] = get_config(html)
        t["preview"] = f"/print/templates/{f.parent.name}/preview.png"
        out.append(t)
    return out


def formats() -> dict:
    js = (LIB / "print/core/print.js").read_text(encoding="utf-8")
    return {m.group(1): m.group(2) for m in re.finditer(r'"([a-z0-9-]+)":\s*\{\s*label:\s*"([^"]+)"', js)}


def template(tid: str) -> dict:
    t = next((x for x in templates() if x.get("id") == tid), None)
    if not t:
        raise ValueError(f"no print template {tid!r}")
    return t


def new_design(folder: Path, tid: str, values: dict) -> dict:
    """Copy a template into a project's print/ folder, with the person's details in its CONFIG."""
    t = template(tid)
    html = (TEMPLATES / tid / "design.html").read_text(encoding="utf-8")
    vals = clean_values(values, t["fields"], t.get("formats") or ())
    (folder / "assets").mkdir(parents=True, exist_ok=True)
    (folder / "out").mkdir(exist_ok=True)
    (folder / "design.html").write_text(set_config(html, vals), encoding="utf-8")
    return t


# ---------------------------------------------------------------- rendering (in the background)
def render_state(pid: str, folder: Path) -> dict:
    st = dict(RENDERS.get(pid) or {"state": "none"})
    chk = folder / "out" / "check.json"
    if chk.exists():
        try:
            st["check"] = json.loads(chk.read_text(encoding="utf-8"))
        except ValueError:
            pass
        st["checked"] = chk.stat().st_mtime
    st["files"] = [{"name": f.name, "size": f.stat().st_size, "mtime": f.stat().st_mtime}
                   for f in sorted((folder / "out").glob("*")) if f.suffix in (".pdf", ".png")] if (folder / "out").is_dir() else []
    return st


def start_render(pid: str, folder: Path, check_only=False) -> dict:
    with _lock:
        cur = RENDERS.get(pid)
        if cur and cur.get("state") == "running":
            cur["again"] = True               # changed while rendering: render once more when this one ends
            return cur
        RENDERS[pid] = {"state": "running", "started": time.time()}

    def go():
        while True:
            try:
                r = subprocess.run([sys.executable, str(ROOT / "tools/render_print.py"), str(folder)] + (["--check"] if check_only else []),
                                   capture_output=True, text=True, timeout=900, cwd=ROOT)
                st = {"state": "done" if r.returncode == 0 else "failed", "at": time.time()}
                if r.returncode:
                    st["error"] = (r.stdout + r.stderr).strip()[-1200:]
            except (subprocess.TimeoutExpired, OSError) as e:
                st = {"state": "failed", "at": time.time(), "error": str(e)}
            with _lock:
                again = RENDERS.get(pid, {}).get("again")
                RENDERS[pid] = st if not again else {"state": "running", "started": time.time()}
            if not again:
                return

    threading.Thread(target=go, daemon=True).start()
    return RENDERS[pid]


# ---------------------------------------------------------------- the catalogue (previews)
def build_catalog(only=None):
    """Render each template, keep a preview (the sides side by side, as cut), and write library/app/print.json."""
    from PIL import Image
    for t in templates():
        tid = t["id"]
        if only and tid not in only:
            continue
        d = TEMPLATES / tid
        r = subprocess.run([sys.executable, str(ROOT / "tools/render_print.py"), str(d)], capture_output=True, text=True, timeout=900)
        print(tid, (r.stdout.strip().splitlines() or ["?"])[-1][:100])
        chk = json.loads((d / "out/check.json").read_text(encoding="utf-8"))
        pngs = [Image.open(d / f).convert("RGB") for f in chk["files"] if f.endswith(".png") and not f.endswith("sheet.png")]
        H = 420
        pngs = [im.resize((max(1, round(im.width * H / im.height)), H), Image.LANCZOS) for im in pngs]
        gap = 24
        sheet = Image.new("RGB", (sum(p.width for p in pngs) + gap * (len(pngs) - 1), H), (236, 234, 228))
        x = 0
        for p in pngs:
            sheet.paste(p, (x, 0))
            x += p.width + gap
        if sheet.width > 1100:
            sheet = sheet.resize((1100, round(H * 1100 / sheet.width)), Image.LANCZOS)
        sheet.save(d / "preview.png", optimize=True)
    cat = {"templates": [{k: t.get(k) for k in ("id", "name", "what", "when", "features", "formats", "fields", "preview")} for t in templates()],
           "formats": formats(), "fonts": list(FONT_SETS)}
    CATALOG.write_text(json.dumps(cat, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {CATALOG.relative_to(ROOT)}: {len(cat['templates'])} templates")


if __name__ == "__main__":
    if sys.argv[1:2] == ["catalog"]:
        build_catalog(sys.argv[2:] or None)
    else:
        print(__doc__)
