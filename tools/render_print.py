"""Turn a print design (library/print: a design.html of sides sized in mm with bleed) into files a printer takes.

  python tools/render_print.py <folder with design.html>            # everything, into <folder>/out/
  python tools/render_print.py <folder> --check                     # only the check and the sheet (fast)

Writes into <folder>/out/:
  print.pdf         the one to send: each side a page at trim + bleed, vector, fonts embedded, text still text
                    (it opens for editing in Illustrator, Affinity, Inkscape or Acrobat)
  print-marks.pdf   the same on larger pages with crop marks and a label (to print at home and cut, or to check)
  spot.pdf          only when the design has .spot parts (foil, spot UV): those parts solid black, for the printer
  <side>.png        a proof of each side as cut, at 300 dpi (smaller for banners: at most 5000 px long)
  sheet.png         the sides with their bleed, trim and safe lines, to look at
  check.json        what the check found
The PDFs are RGB: most online printers convert them; a printer that asks for CMYK converts it with its own profile
(or: gs -sDEVICE=pdfwrite -sColorConversionStrategy=CMYK ... with Ghostscript, if you have it).

The check: text outside the safe area or off the trim, text under 6 pt, pictures under 250 dpi at their printed size,
missing pictures, fonts that did not load, text cut off by its box.
"""
from __future__ import annotations

import argparse
import asyncio
import functools
import http.server
import json
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "library"
MM = 96 / 25.4          # CSS px per mm


class _Handler(http.server.SimpleHTTPRequestHandler):
    design_dir = None

    def translate_path(self, p):
        p = p.split("?", 1)[0].split("#", 1)[0]
        if p.startswith("/design/"):
            return str(self.design_dir / p[len("/design/"):])
        return super().translate_path(p)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def serve(folder: Path):
    h = type("H", (_Handler,), {"design_dir": folder})
    srv_cls = type("S", (http.server.ThreadingHTTPServer,), {"request_queue_size": 128, "daemon_threads": True})
    srv = srv_cls(("127.0.0.1", 0), functools.partial(h, directory=str(LIB)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


CHECK = r"""() => {
  const P = window.__print, out = { problems: [], notes: [] }, px = 96 / 25.4;
  for (const side of document.querySelectorAll('.side')) {
    const S = side.getBoundingClientRect(), z = S.width / side.offsetWidth, b = P.bleed * px * z, sf = P.safe * px * z, name = side.dataset.side || 'side';
    const trim = { l: S.left + b, t: S.top + b, r: S.right - b, btm: S.bottom - b };
    const safe = { l: trim.l + sf, t: trim.t + sf, r: trim.r - sf, btm: trim.btm - sf };
    const walker = document.createTreeWalker(side, NodeFilter.SHOW_TEXT);
    const seen = new Set(), boxes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement, txt = n.textContent.trim();
      if (!txt || seen.has(el) || el.closest('.guides, svg, .micro, .art')) continue;
      seen.add(el);
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      const r = document.createRange(); r.selectNodeContents(el);
      const rb = r.getBoundingClientRect();
      if (!rb.width) continue;
      // across: the letters (the range); up and down: a block's own line boxes, since the range is the font's
      // whole ascent-to-descent area, which pokes above a tight line-height though no letter does
      const eb = el.getBoundingClientRect(), block = !cs.display.startsWith('inline');
      const box = { left: rb.left, right: rb.right, top: block ? Math.max(rb.top, eb.top) : rb.top, bottom: block ? Math.min(rb.bottom, eb.bottom) : rb.bottom };
      const pt = parseFloat(cs.fontSize) * 0.75, q = txt.slice(0, 40);
      if (pt < 6) out.problems.push(`${name}: text under 6 pt (${pt.toFixed(1)} pt) may not print sharply: "${q}"`);
      const e = 0.5 * px * z;   // half a millimetre: a line box sits a little above its letters
      if (box.left < trim.l - e || box.top < trim.t - e || box.right > trim.r + e || box.bottom > trim.btm + e)
        out.problems.push(`${name}: text crosses the trim (it would be cut off): "${q}"`);
      else if (box.left < safe.l - e || box.top < safe.t - e || box.right > safe.r + e || box.bottom > safe.btm + e)
        out.problems.push(`${name}: text outside the safe area (too close to the cut): "${q}"` + ` [${[box.left - safe.l, box.top - safe.t, safe.r - box.right, safe.btm - box.bottom].map(v => (v / px / z).toFixed(1)).join(" ")} mm]`);
      for (const [oel, ob, oq] of boxes) {       // two pieces of text on top of each other
        if (oel.contains(el) || el.contains(oel)) continue;
        const ix = Math.min(box.right, ob.right) - Math.max(box.left, ob.left), iy = Math.min(box.bottom, ob.bottom) - Math.max(box.top, ob.top);
        if (ix > 2 * e && iy > 2 * e) out.problems.push(`${name}: text overlaps other text: "${q}" and "${oq}"`);
      }
      boxes.push([el, box, q]);
      if (el.scrollWidth > el.clientWidth + 1 && cs.overflow !== 'visible') out.problems.push(`${name}: text cut off by its box: "${q}"`);
    }
    for (const img of side.querySelectorAll('img')) {
      const r = img.getBoundingClientRect();
      if (!img.complete || !img.naturalWidth) { out.problems.push(`${name}: a picture did not load: ${img.getAttribute('src')}`); continue; }
      if (/\.svg($|\?)/i.test(img.currentSrc) || !r.width) continue;
      const dpi = img.naturalWidth / (r.width / z / px / 25.4);
      if (dpi < 250) out.problems.push(`${name}: ${img.getAttribute('src')} is ${Math.round(dpi)} dpi at this size (want 300): it will print soft`);
    }
  }
  const failed = [...document.fonts].filter(f => f.status === 'error').map(f => f.family);
  if (failed.length) out.problems.push('fonts that did not load (a fallback is used): ' + [...new Set(failed)].join(', '));
  out.notes.push(`${P.label}: ${P.sides.length} side(s), trim ${P.w} x ${P.h} mm, bleed ${P.bleed} mm, safe ${P.safe} mm`);
  if (P.spot) out.notes.push('has spot / foil parts: spot.pdf is their mask');
  return out;
}"""


async def _open(b, url, w=1400, h=900, scale=1):
    ctx = await b.new_context(viewport={"width": w, "height": h}, device_scale_factor=scale)
    pg = await ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(f"page error: {e}"))
    pg.on("console", lambda m: m.type == "error" and errors.append(f"console: {m.text[:200]}"))
    pg.on("requestfailed", lambda r: "ERR_ABORTED" in str(r.failure) or errors.append(f"failed request: {r.url[:120]} ({r.failure})"))
    await pg.goto(url)
    try:
        await pg.wait_for_function("window.__print && window.__print.ready === true", timeout=60000)
    except Exception:
        raise SystemExit("the design never finished (design(CONFIG) not reached in 60 s):\n  " + "\n  ".join(errors or ["no errors logged"]))
    return ctx, pg, errors


async def render(folder: Path, check_only=False):
    from playwright.async_api import async_playwright
    out = folder / "out"
    out.mkdir(exist_ok=True)
    srv = serve(folder)
    base = f"http://127.0.0.1:{srv.server_address[1]}/design/design.html"
    result = {"files": [], "problems": [], "notes": []}
    async with async_playwright() as pw:
        b = await pw.chromium.launch()
        # the check, and the sheet with guides
        ctx, pg, errors = await _open(b, base)
        info = await pg.evaluate("window.__print")
        chk = await pg.evaluate(CHECK)
        result["problems"] += errors + chk["problems"]
        result["notes"] += chk["notes"]
        await pg.screenshot(path=str(out / "sheet.png"), full_page=True)
        result["files"].append("out/sheet.png")
        await ctx.close()
        W, H = info["w"] + 2 * info["bleed"], info["h"] + 2 * info["bleed"]
        if not check_only:
            ctx, pg, errors = await _open(b, base + "?render")
            await pg.pdf(path=str(out / "print.pdf"), width=f"{W}mm", height=f"{H}mm", print_background=True,
                         margin={"top": "0", "right": "0", "bottom": "0", "left": "0"})
            result["files"].append("out/print.pdf")
            await ctx.close()
            ctx, pg, _ = await _open(b, base + "?render&marks")
            await pg.pdf(path=str(out / "print-marks.pdf"), width=f"{W + 24}mm", height=f"{H + 24}mm", print_background=True,
                         margin={"top": "0", "right": "0", "bottom": "0", "left": "0"})
            result["files"].append("out/print-marks.pdf")
            await ctx.close()
            if info.get("spot"):
                ctx, pg, _ = await _open(b, base + "?render&spot")
                await pg.pdf(path=str(out / "spot.pdf"), width=f"{W}mm", height=f"{H}mm", print_background=True,
                             margin={"top": "0", "right": "0", "bottom": "0", "left": "0"})
                result["files"].append("out/spot.pdf")
                await ctx.close()
            elif (out / "spot.pdf").exists():
                (out / "spot.pdf").unlink()
            # proofs: each side as cut, at 300 dpi (at most 5000 px on the long side)
            scale = min(300 / 96, 5000 / (max(info["w"], info["h"]) * MM))
            vw, vh = int(W * MM) + 40, int(H * MM) + 40
            ctx, pg, _ = await _open(b, base + "?render", vw, vh, scale)
            sides = await pg.query_selector_all(".side")
            names = []
            for i, s in enumerate(sides):
                box = await s.bounding_box()
                bl = info["bleed"] * MM
                clip = {"x": box["x"] + bl, "y": box["y"] + bl, "width": info["w"] * MM, "height": info["h"] * MM}
                await s.scroll_into_view_if_needed()
                box = await s.bounding_box()
                clip = {"x": box["x"] + bl, "y": box["y"] + bl, "width": info["w"] * MM, "height": info["h"] * MM}
                nm = (info["sides"][i] if i < len(info["sides"]) and info["sides"][i] else f"side-{i + 1}").lower()
                nm = "".join(c if c.isalnum() or c == "-" else "-" for c in nm)
                while nm in names:
                    nm += "-2"
                names.append(nm)
                await pg.screenshot(path=str(out / f"{nm}.png"), clip=clip)
                result["files"].append(f"out/{nm}.png")
            await ctx.close()
        await b.close()
    srv.shutdown()
    result["format"] = {k: info[k] for k in ("format", "label", "w", "h", "bleed", "safe", "sides")}
    (out / "check.json").write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    return result


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("folder", help="the folder holding design.html")
    ap.add_argument("--check", action="store_true", help="only the check and the sheet")
    a = ap.parse_args(argv)
    folder = Path(a.folder).resolve()
    if not (folder / "design.html").exists():
        raise SystemExit(f"no design.html in {folder}")
    r = asyncio.run(render(folder, a.check))
    print("; ".join(r["notes"]))
    for p in r["problems"]:
        print("  problem:", p)
    print(f"{len(r['problems'])} problems. Files: " + ", ".join(r["files"]) + f" (in {folder / 'out'})")
    return 1 if any(p.startswith(("page error", "failed request", "the design")) for p in r["problems"]) else 0


if __name__ == "__main__":
    sys.exit(main())
