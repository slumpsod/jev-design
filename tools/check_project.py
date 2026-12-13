"""Check an app project's site in a headless browser: errors, failed requests, layout problems, and screenshots.

  python tools/check_project.py <pid> [--path index.html]

Loads http://127.0.0.1:8770/p/<pid>/_live/<path> (the site as the worker has it now) (the gallery server must be running) at 1440x900 and at phone size,
scrolls, and writes screenshots to workspace/projects/<pid>/logs/check/. Prints the screenshot paths, every page
error, console error and failed request, and the layout problems a screenshot is easy to miss them in:

- a heading or paragraph sitting in a grid cell beside the cards of that grid, so the cards wrap unevenly;
- text that collides with other text, or half-covers a picture, canvas or video;
- anything wider than the page (sideways scrolling);
- the hero's main button (the first button-like link next to the h1) starting below the first screen;
- (desktop) things the pointer changes and leaves changed after it moves away: letters that stay stretched, panels
  that stay tilted. It moves the pointer over the first screens, takes it off the page, and compares every element
  with how it was before (ignoring things that animate on their own); a screenshot of the first one is written as
  desktop_4_after_pointer.png, to look at.

Each is a hint, not a verdict: look at the element and fix it if it looks wrong.
"""
import argparse
import asyncio
import io
import os
import sys
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = int(os.environ.get("JEVD_CHECK_PORT", "8770"))

# shared helpers for the page scripts: visibility, a short readable selector, document-space boxes
HELPERS = r"""
const vis = (el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el);
  return r.width > 4 && r.height > 4 && s.visibility !== "hidden" && s.display !== "none" && +s.opacity > 0.05; };
const nm = (el) => { const t = el.tagName.toLowerCase(); if (el.id) return t + "#" + el.id;
  const c = [...el.classList].filter((c) => !/^(psl|cit|is-|js-)/.test(c) && c.length < 30).slice(0, 2);
  return t + (c.length ? "." + c.join(".") : ""); };
const pth = (el) => { const p = []; for (let e = el; e && e !== document.body && p.length < 3; e = e.parentElement) p.unshift(nm(e)); return p.join(" > "); };
const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; };
const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const hidden = (el) => !!el.closest('[aria-hidden="true"]');
const settled = (el) => { let o = 1;   // fully faded in, not mid-reveal (faded or still sliding into place)
  for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const s = getComputedStyle(e); o *= +s.opacity;
    if (s.transform !== "none" && Math.abs(new DOMMatrix(s.transform).m42) > 2 && (o < 0.999 || e.parentElement && getComputedStyle(e.parentElement).overflow !== "visible")) return false; }
  return o > 0.9; };
"""

LAYOUT = "() => {" + HELPERS + r"""
  const out = [];
  // 1. text taking a grid cell beside that grid's cards
  for (const g of document.querySelectorAll("body *")) {
    const d = getComputedStyle(g).display;
    if (d !== "grid" && d !== "inline-grid") continue;
    const kids = [...g.children].filter(vis);
    if (kids.length < 3) continue;
    const key = (k) => k.tagName + "." + [...k.classList].sort().join(".");
    const n = {}; kids.forEach((k) => (n[key(k)] = (n[key(k)] || 0) + 1));
    const ck = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
    if (n[ck] < 2) continue;
    const cards = kids.filter((k) => key(k) === ck), gw = g.getBoundingClientRect().width;
    const bad = kids.filter((k) => key(k) !== ck && /^(H[1-6]|P|HEADER|HGROUP)$/.test(k.tagName) && k.getBoundingClientRect().width < gw * 0.8
      && cards.some((c) => { const a = c.getBoundingClientRect(), b = k.getBoundingClientRect(); return Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 8; }));
    if (bad.length) out.push(`grid ${pth(g)}: ${bad.map(nm).join(", ")} take grid cells beside its cards (${nm(cards[0])} x${cards.length}), so the cards wrap unevenly: move them out of the grid or give them grid-column: 1 / -1`);
  }
  // 2. text on text, text half over a picture
  const ink = (el) => {   // the box of the text that shows: hidden measuring copies and screen-reader text left out
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement;
      if (!n.textContent.trim() || !p || !vis(p) || hidden(p) || !settled(p)) continue;   // (a line still rising behind its mask)
      const r = document.createRange(); r.selectNodeContents(n);
      for (const q of r.getClientRects()) { if (q.width < 2 || q.height < 2) continue;
        x0 = Math.min(x0, q.left); y0 = Math.min(y0, q.top); x1 = Math.max(x1, q.right); y1 = Math.max(y1, q.bottom); }
    }
    return x1 < x0 ? { x: 0, y: 0, w: 0, h: 0 } : { x: x0 + scrollX, y: y0 + scrollY, w: x1 - x0, h: y1 - y0 };
  };
  const texts = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,a,button,figcaption,blockquote,label,dt,dd")]
    .filter((e) => vis(e) && !hidden(e) && settled(e) && e.textContent.trim() && !e.querySelector("h1,h2,h3,h4,h5,h6,p,li,blockquote"))
    .map((e) => ({ e, b: ink(e) })).filter((t) => t.b.w > 2 && t.b.h > 2);
  const seen = new Set();
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], b = texts[j];
    if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
    const core = (q) => ({ x: q.x, y: q.y + q.h * 0.22, w: q.w, h: q.h * 0.56 });   // glyphs, not the line's leading
    const o = inter(core(a.b), core(b.b)), small = Math.min(a.b.w * a.b.h, b.b.w * b.b.h) * 0.56;
    if (o > small * 0.2 && !seen.has(a.e) && out.length < 12) { seen.add(a.e); out.push(`text on text: "${a.e.textContent.trim().slice(0, 40)}" (${pth(a.e)}) runs into "${b.e.textContent.trim().slice(0, 40)}" (${pth(b.e)})`); }
  }
  const media = [...document.querySelectorAll("img,video,canvas")].filter((m) => vis(m) && !hidden(m) && getComputedStyle(m).pointerEvents !== "none")
    .map((m) => ({ m, b: box(m) })).filter((x) => x.b.w * x.b.h > innerWidth * innerHeight * 0.02 && x.b.w < innerWidth * 0.9);
  for (const t of texts) for (const x of media) {
    if (x.m.contains(t.e) || t.e.contains(x.m) || seen.has(t.e)) continue;
    const o = inter(t.b, x.b), a = t.b.w * t.b.h;
    if (o > a * 0.15 && o < a * 0.95) { seen.add(t.e); out.push(`text half over a ${x.m.tagName.toLowerCase()}: "${t.e.textContent.trim().slice(0, 50)}" (${pth(t.e)}) is partly on ${pth(x.m)}: move it clear, or put it fully on the picture with a backing that keeps it readable`); }
  }
  // 3. wider than the page
  if (document.documentElement.scrollWidth > innerWidth + 1) {
    const wide = [...document.querySelectorAll("body *")].filter((e) => vis(e) && e.getBoundingClientRect().right > innerWidth + 1
      && !(e.parentElement && e.parentElement.getBoundingClientRect().right > innerWidth + 1)).slice(0, 3);
    out.push(`the page scrolls sideways (${document.documentElement.scrollWidth}px wide in ${innerWidth}px): ${wide.map(pth).join("; ") || "find what overflows"}`);
  }
  // 4. the hero's main action below the first screen (checked at the top of the page, before any scrolling)
  const h1 = document.querySelector("h1");
  const hero = h1 && (h1.closest("section,header,main > *,body > *") || h1.parentElement);
  if (hero) {
    const shown = (e) => { const s = getComputedStyle(e); return s.display !== "none" && s.visibility !== "hidden" && e.getBoundingClientRect().width > 4; };
    const looksLikeButton = (e) => { const s = getComputedStyle(e), bg = s.backgroundColor.match(/[\d.]+/g) || [];
      const filled = bg.length >= 3 && (bg.length < 4 || +bg[3] > 0.3), edged = parseFloat(s.borderTopWidth) > 0 && parseFloat(s.paddingLeft) >= 8;
      return e.tagName === "BUTTON" || e.getAttribute("role") === "button" || filled || edged; };
    const actions = [...hero.querySelectorAll("a,button,[role=button]")].filter((e) => shown(e) && !e.closest("nav")
      && e.textContent.trim().length > 0 && e.textContent.trim().length < 40 && looksLikeButton(e));
    const fold = innerHeight;
    if (actions.length && actions.every((e) => e.getBoundingClientRect().top + scrollY >= fold)) {
      const a = actions[0], y = Math.round(a.getBoundingClientRect().top + scrollY);
      out.push(`main action below the fold: the first screen (${innerWidth}x${fold}) shows no button; "${a.textContent.trim().slice(0, 30)}" (${pth(a)}) starts at y=${y}. Make the headline smaller or the hero shorter so it shows without scrolling`);
    }
  }
  return out;
}"""

SNAP = "() => {" + HELPERS + r"""
  const m = new Map();
  for (const el of document.querySelectorAll("body *"))
    if (vis(el) && !el.closest("canvas,svg") && getComputedStyle(el).pointerEvents !== "none") m.set(el, { ...box(el), t: el.textContent.length });
  return m;
}"""

# elements the pointer changed and left changed: compare with the snapshot before (window.__jcB), skipping what
# moved by itself between two snapshots taken without the pointer (window.__jcA vs __jcB)
DRIFT = "() => {" + HELPERS + r"""
  const A = window.__jcA, B = window.__jcB, B2 = window.__jcB2, self = new Set();
  const diff = (p, q) => Math.abs(p.w - q.w) > Math.max(3, p.w * 0.06) || Math.abs(p.h - q.h) > Math.max(3, p.h * 0.06)
    || Math.abs(p.x - q.x) > 12 || Math.abs(p.y - q.y) > 12;
  for (const [el, b] of B2) { const a = A.get(el), m = B.get(el); if (!a || !m || diff(a, m) || diff(m, b) || a.t !== b.t) self.add(el); }
  const changed = [];
  for (const [el, b] of B2) {
    if (!el.isConnected || self.has(el)) continue;
    const c = box(el);   // size only: things below a grown element move down without being changed themselves
    if (Math.abs(b.w - c.w) > Math.max(3, b.w * 0.06) || Math.abs(b.h - c.h) > Math.max(3, b.h * 0.06)) changed.push({ el, b, c });
  }
  const leaves = changed.filter((x) => !changed.some((y) => y.el !== x.el && x.el.contains(y.el)));
  const groups = new Map();
  for (const x of leaves) {
    const home = x.el.closest("[id],h1,h2,h3,figure,li,article,section") || x.el;
    const g = groups.get(home) || { n: 0, ex: `${Math.round(x.b.w)}x${Math.round(x.b.h)} -> ${Math.round(x.c.w)}x${Math.round(x.c.h)}`, y: x.c.y };
    g.n++; groups.set(home, g);
  }
  return [...groups].slice(0, 5).map(([el, g]) => ({ y: g.y, text: `${pth(el)}: the pointer changes it and it stays changed after the pointer leaves (${g.n} part(s), e.g. ${g.ex}); look at desktop_4_after_pointer.png: if it looks broken at rest, make it settle back (a relax/leave knob, or a rest state). If it is a number counting up, a ticker or a marquee still moving on its own, it is fine: say so and move on` }));
}"""


HIDE_FIXED = """() => { const hid = [];
  for (const el of document.querySelectorAll('body *')) { const p = getComputedStyle(el).position;
    if ((p === 'fixed' || p === 'sticky') && el.style.visibility !== 'hidden') { hid.push(el); el.style.visibility = 'hidden'; } }
  window.__jevHid = hid; }"""


async def full_shot(pg, vp, path, first=None, most=30000):
    """The whole page as a visitor sees it: a viewport shot at each scroll position, taken once that part has been on
    screen long enough for its scroll reveals and counters to run, stacked into one picture. (A single full-page shot
    at the end shows headlines that hide again once scrolled past as blank, and counters at 0.) The header and other
    fixed or sticky parts show in the first slice only.

    It only ever scrolls down, half a screen at a time, starting from `first` (the shot of the top taken on load):
    scrolling back up would re-run reveals that hide a heading once it leaves (the first screen came out blank). Each
    slice is pasted over the one before, so what shows from each is its top half, which was already on screen one step
    earlier and has finished revealing; a heading across a join is never caught half-revealed."""
    from PIL import Image
    h, step = vp["height"], vp["height"] // 2
    parts, total = [], 0
    if first is not None:
        parts.append((round(await pg.evaluate("() => window.scrollY")), first))
    else:
        await pg.evaluate("() => window.scrollTo(0, 0)")
    y = parts[0][0] + step if parts else 0
    try:
        while True:
            if len(parts) == 1:
                await pg.evaluate(HIDE_FIXED)
            total = min(await pg.evaluate("() => document.documentElement.scrollHeight"), most)
            if parts and parts[-1][0] + h >= total - 1:
                break
            y = min(y, max(0, total - h))
            await pg.evaluate(f"() => window.scrollTo(0, {y})")
            await pg.wait_for_timeout(900 if parts else 1500)
            got = round(await pg.evaluate("() => window.scrollY"))
            if parts and got <= parts[-1][0]:                # the page did not move (it stopped growing at the end)
                break
            parts.append((got, Image.open(io.BytesIO(await pg.screenshot()))))
            if got + h >= total - 1 or len(parts) > most // step:
                break
            y = got + step
    finally:
        await pg.evaluate("() => { (window.__jevHid || []).forEach(el => el.style.visibility = ''); window.scrollTo(0, 0); }")
    k = parts[0][1].width / vp["width"]                     # device pixels per CSS pixel
    end = parts[-1][0] + h
    img = Image.new("RGB", (parts[0][1].width, round(end * k)), "white")
    for top, im in parts:
        img.paste(im.convert("RGB"), (0, round(top * k)))  # later slices cover any overlap with the one before
    img.save(path)


async def pointer_drift(pg, out):
    """Sweep the pointer over the first screens, take it off the page, list what stayed changed."""
    await pg.evaluate("() => window.scrollTo(0, 0)")
    await pg.wait_for_timeout(600)
    await pg.evaluate(f"() => {{ window.__jcA = ({SNAP})(); }}")
    await pg.wait_for_timeout(1500)
    await pg.evaluate(f"() => {{ window.__jcB = ({SNAP})(); }}")
    await pg.wait_for_timeout(1500)
    await pg.evaluate(f"() => {{ window.__jcB2 = ({SNAP})(); }}")
    h = await pg.evaluate("() => document.documentElement.scrollHeight")
    for y in range(0, min(h, 900 * 4), 900):
        await pg.evaluate(f"() => window.scrollTo(0, {y})")
        await pg.wait_for_timeout(300)
        for i in range(24):
            await pg.mouse.move(60 + (i % 12) * 115, 120 + (i // 12) * 420 + (i % 3) * 90, steps=3)
            await pg.wait_for_timeout(20)
    await pg.mouse.move(720, -40)            # off the page
    await pg.evaluate("() => { document.documentElement.dispatchEvent(new PointerEvent('pointerleave')); "
                      "document.dispatchEvent(new MouseEvent('mouseout', {relatedTarget: null})); window.scrollTo(0, 0); }")
    await pg.wait_for_timeout(2000)
    found = await pg.evaluate(DRIFT)
    shot = None
    if found:
        await pg.evaluate(f"() => window.scrollTo(0, {max(0, found[0]['y'] - 200)})")
        await pg.wait_for_timeout(400)
        shot = out / "desktop_4_after_pointer.png"
        await pg.screenshot(path=str(shot))
    return [f["text"] for f in found], shot


PICS = r"""() => {
  const big = (e) => { const r = e.getBoundingClientRect(); return r.width >= 120 && r.height >= 80 && getComputedStyle(e).visibility !== "hidden"; };
  const isPic = (e) => (/^(IMG|PICTURE|VIDEO|CANVAS)$/.test(e.tagName) || /url\(/.test(getComputedStyle(e).backgroundImage)) && big(e);
  const all = [...document.querySelectorAll("body *")].filter(isPic);
  const h1 = document.querySelector("h1");
  const hero = h1 && (h1.closest("section,header,main > *,body > *") || h1.parentElement);
  return { total: all.length, hero: hero ? all.filter((e) => hero.contains(e) || e.contains(hero)).length : -1 };
}"""


CONTRAST = r"""() => {
  // rgb()/rgba(), and color(srgb r g b / a) with 0-1 values (what color-mix() and relative colours compute to)
  const rgba = (c) => { const s = c.match(/color\(srgb ([^)]+)\)/);
    if (s) { const v = s[1].split(/[ \/]+/).filter(Boolean).map(Number); return [v[0] * 255, v[1] * 255, v[2] * 255, v.length > 3 ? v[3] : 1]; }
    const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number);
    return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; };
  const lum = ([r, g, b]) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const over = (top, under) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1); };
  // the colour behind an element: its own and its ancestors' backgrounds blended down to the page; null under a picture
  const behind = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e);
      if (cs.backgroundImage && cs.backgroundImage !== "none") return null;
      const c = rgba(cs.backgroundColor); if (c && c[3] > 0) { stack.push(c); if (c[3] >= 1) break; } }
    let col = [255, 255, 255, 1]; for (const c of stack.reverse()) col = over(c, col); return col; };
  const seen = new Set(), out = [], overPic = [];
  for (const el of document.querySelectorAll("body *")) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1)) continue;
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    if (cs.visibility === "hidden" || +cs.opacity === 0 || r.width < 4 || r.height < 4) continue;
    const behindPic = [...document.querySelectorAll("img,video,canvas,picture")].some((m) => { const q = m.getBoundingClientRect();
      return q.width > 40 && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top && m !== el && !el.contains(m); });
    const bg = behind(el), fg = rgba(cs.color);
    if (fg && (!bg || behindPic)) {        // over a picture: measured from the pixels in Python (overPic)
      if (overPic.length < 14 && r.top + scrollY >= 0) { el.setAttribute("data-jev-cc", overPic.length);
        overPic.push({ i: overPic.length, text: el.textContent.trim().replace(/\s+/g, " ").slice(0, 50), fg: cs.color, rgb: fg,
          big: parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.6 && +cs.fontWeight >= 600), y: Math.round(r.top + scrollY) }); }
      continue;
    }
    if (!bg || !fg) continue;
    const f = over(fg, bg), a = lum(f), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const size = parseFloat(cs.fontSize), big = size >= 24 || (size >= 18.6 && +cs.fontWeight >= 600);
    if (ratio < (big ? 3 : 4.5) - 0.01) {
      const text = el.textContent.trim().replace(/\s+/g, " ").slice(0, 50);
      if (seen.has(text)) continue; seen.add(text);
      const part = el.closest("nav,header,footer,section,article,aside,li,main > *,body > *");
      out.push({ ratio, text, y: Math.round(r.top + scrollY), big, fg: cs.color, bg: `rgb(${bg.slice(0, 3).map(Math.round).join(", ")})`,
        part: part ? (part.tagName === "LI" ? (part.parentElement.closest("nav,header,footer,section,article,aside,main > *,body > *") || part) : part).__jevPart ??= Math.random().toString(36).slice(2) : "page" });
    }
  }
  // one line per part of the page (its nav, a menu, a card row): the worst there, and how many more; so a menu of
  // twelve faint dish names doesn't crowd out a faint nav
  const groups = new Map();
  for (const x of out.sort((a, b) => a.ratio - b.ratio)) { const g = groups.get(x.part); if (g) g.more++; else groups.set(x.part, { ...x, more: 0 }); }
  return { flat: [...groups.values()].slice(0, 10), overPic };
}"""


async def picture_contrast(pg, cands):
    """Words over a picture or a frosted card: shoot what is behind them (the words made transparent for the shot)
    and measure it, since no CSS colour says what a photo is there."""
    import numpy as np
    from PIL import Image
    lum = lambda a: 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    lin = lambda a: np.where(a <= 0.03928, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    out = []
    for c in cands:
        sel = f'[data-jev-cc="{c["i"]}"]'
        try:
            ok = await pg.evaluate(f"""() => {{ const e = document.querySelector('{sel}'); if (!e) return false;
              // instant, not smooth: a page with scroll-behavior: smooth would still be moving when the shot is taken
              e.scrollIntoView({{block: "center", behavior: "instant"}});
              if (!document.getElementById("jev-cc")) {{ const st = document.createElement("style"); st.id = "jev-cc";
                st.textContent = "[data-jev-hide],[data-jev-hide] *{{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;text-decoration-color:transparent!important}}";
                document.head.appendChild(st); }}
              e.setAttribute("data-jev-hide", "");     // the words and everything inside them, whatever colours them
              return true; }}""")
            if not ok:
                continue
            await pg.wait_for_timeout(700)          # let a scroll reveal or a fade finish first
            # measured after the wait, in window coordinates (what a screenshot without full_page clips by)
            box = await pg.evaluate(f"""() => {{ const r = document.querySelector('{sel}').getBoundingClientRect();
              const x = Math.max(0, r.left), y = Math.max(0, r.top);
              return {{x, y, width: Math.min(r.right, innerWidth) - x, height: Math.min(r.bottom, innerHeight) - y}}; }}""")
            if box["width"] < 4 or box["height"] < 4:
                await pg.evaluate(f"""() => document.querySelector('{sel}').removeAttribute("data-jev-hide")""")
                continue
            shot = await pg.screenshot(clip=box)
            await pg.evaluate(f"""() => {{ const e = document.querySelector('{sel}'); e.removeAttribute("data-jev-hide"); }}""")
        except Exception:  # noqa: BLE001 - a part that won't measure is skipped, not a failed check
            continue
        px = np.asarray(Image.open(io.BytesIO(shot)).convert("RGB"), np.float32) / 255
        L = lum(lin(px)).ravel()
        tl = float(lum(lin(np.array(c["rgb"][:3], np.float32) / 255)))
        # the part of the picture most like the words decides whether they can be read: the 25% of it nearest them
        bgl = float(np.median(L[np.argsort(np.abs(L - tl))[: max(1, len(L) // 4)]]))
        ratio = (max(tl, bgl) + 0.05) / (min(tl, bgl) + 0.05)
        if ratio < (3 if c["big"] else 4.5) - 0.01:
            g = round((bgl ** (1 / 2.2)) * 255)
            out.append({**c, "ratio": ratio, "bg": f"a picture or panel about rgb({g}, {g}, {g}) behind it"})
    return out


PICS_USED = r"""() => { const ids = [];
  const take = (u, el) => { const m = /picsum\.photos\/id\/(\d+)/.exec(u || ""); if (!m) return;
    const sec = el.closest("section,header,footer,main > *,body > *"), h = sec && sec.querySelector("h1,h2,h3");
    ids.push({ id: m[1], where: (h ? h.textContent.trim().replace(/\s+/g, " ").slice(0, 40) : sec ? (sec.id || sec.tagName.toLowerCase()) : "page") }); };
  for (const i of document.querySelectorAll("img")) take(i.currentSrc || i.src, i);
  for (const e of document.querySelectorAll("body *")) { const b = getComputedStyle(e).backgroundImage; if (b && b.includes("picsum")) take(b, e); }
  return ids; }"""


def contrast_notes(found):
    return [f'contrast: "{x["text"]}" (y {x["y"]}) is {x["fg"]} on {x["bg"]}, a contrast of {x["ratio"]:.1f}:1; it needs '
            f'{3 if x["big"] else 4.5}:1 to be read{" (large text)" if x["big"] else ""}'
            + (f', and {x["more"]} more line{"s" if x["more"] > 1 else ""} in the same part of the page' if x.get("more") else "")
            + ". Darken the text or the panel behind it (a frosted or tinted card over a light page is the usual cause)"
            for x in found]


def picture_subjects(used):
    """What each catalogue photo on the page shows (its catalogue subject), so a laptop on a café's hero is seen."""
    import json
    try:
        cat = {p["id"]: p["subject"] for p in json.loads((ROOT / "library/assets/photos/catalog.json").read_text(encoding="utf-8"))}
    except Exception:  # noqa: BLE001
        return ""
    seen, parts = set(), []
    for u in used:
        if u["id"] in seen or u["id"] not in cat:
            continue
        seen.add(u["id"])
        parts.append(f'{cat[u["id"]]} ({u["where"]})')
    if not parts:
        return ""
    return ("pictures from the catalogue, by what they show: " + "; ".join(parts[:10]) + ". Say for each whether it shows "
            "this business's own world; swap any that doesn't (photos() with the business's own tags, strict) or leave it out")


def picture_plan(pid):
    """Which of the starter's sections plan a picture: (the hero does, how many sections do). (False, 0) when the
    project has no starter, or its plan has no photos (a typographic page that is meant to be pictureless)."""
    import json
    try:
        import yaml
        proj = json.loads((ROOT / "workspace/projects" / pid / "project.json").read_text(encoding="utf-8"))
        plan = yaml.safe_load((ROOT / "library/starters" / proj["starter"] / "starter.yaml").read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001 - no project file, no starter: nothing planned
        return False, 0
    wants = [any(w in f"{x.get('layout', '')} {x.get('slots', '')}".lower() for w in ("photo", "picture", "image"))
             for x in plan.get("sections") or [] if x.get("id") not in ("nav", "footer")]
    return bool(wants and wants[0]), sum(wants)


def picture_notes(plan, pics):
    hero_wants, n = plan
    if not n:
        return []
    if pics["total"] == 0:
        return [f"no pictures: the starter plans a picture in {n} section{'s' if n > 1 else ''} (the hero among them) "
                "and the page has none. Use the person's uploads, or photos() with generic on-subject tags (a cup, a "
                "pastry, the sea, hands at work); leave one out only when it would show the wrong place"
                .replace(" (the hero among them)", " (the hero among them)" if hero_wants else "")]
    if hero_wants and pics["hero"] == 0:
        return ["no hero picture: the starter's hero is a photo and this hero has none. Give it the person's upload or "
                "the nearest generic on-subject photo"]
    return []


async def main(pid, page_path, out=None):
    out = Path(out) if out else ROOT / "workspace/projects" / pid / "logs/check"
    out.mkdir(parents=True, exist_ok=True)
    url = f"http://127.0.0.1:{PORT}/p/{pid}/_live/{page_path}"   # the work in progress, not the last finished copy
    import urllib.error
    import urllib.request
    try:
        urllib.request.urlopen(url, timeout=10).close()
    except urllib.error.HTTPError:                              # an older server without _live serves site/ at /p/<pid>/
        url = f"http://127.0.0.1:{PORT}/p/{pid}/{page_path}"
    except OSError:
        pass
    plan = picture_plan(pid)
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"])
        for tag, vp in (("desktop", {"width": 1440, "height": 900}), ("phone", {"width": 390, "height": 844})):
            pg = await b.new_page(viewport=vp)
            errs = []
            pg.on("pageerror", lambda e: errs.append("uncaught: " + str(e)[:300]))
            pg.on("console", lambda m: m.type == "error" and errs.append("console: " + m.text[:300]))
            pg.on("requestfailed", lambda r: errs.append(f"failed: {r.url} ({r.failure})"))
            pg.on("response", lambda r: r.status >= 400 and errs.append(f"HTTP {r.status}: {r.url}"))
            try:
                await pg.goto(url, wait_until="load", timeout=30000)
            except Exception as e:  # noqa: BLE001
                errs.append(f"load: {e}")
            await pg.wait_for_timeout(2500)
            shots = [out / f"{tag}_1_top.png", out / f"{tag}_2_scrolled.png", out / f"{tag}_3_full.png"]
            top = await pg.screenshot(path=str(shots[0]))
            layout, subjects = [], ""
            try:
                layout = await pg.evaluate(LAYOUT)
                if tag == "desktop":
                    layout += picture_notes(plan, await pg.evaluate(PICS))
                    subjects = picture_subjects(await pg.evaluate(PICS_USED))
                cc = await pg.evaluate(CONTRAST)
                layout += contrast_notes(cc["flat"] + await picture_contrast(pg, cc["overPic"]))
                await pg.evaluate("() => window.scrollTo(0, 0)")
            except Exception as e:  # noqa: BLE001 - a check that fails must not hide the screenshots
                layout = [f"(layout check failed: {str(e)[:120]})"]
            from PIL import Image
            await full_shot(pg, vp, shots[2], first=Image.open(io.BytesIO(top)))   # before anything scrolls back up
            await pg.wait_for_timeout(1500)
            await pg.mouse.wheel(0, 900)
            await pg.wait_for_timeout(1200)
            await pg.screenshot(path=str(shots[1]))
            if tag == "desktop":
                try:
                    drift, shot = await pointer_drift(pg, out)
                    layout += drift
                    if shot:
                        shots.append(shot)
                except Exception as e:  # noqa: BLE001
                    layout.append(f"(pointer check failed: {str(e)[:120]})")
            print(f"{tag}: {len(errs)} errors, {len(layout)} layout things to look at; screenshots:",
                  *[str(s.relative_to(ROOT)) if s.is_relative_to(ROOT) else str(s) for s in shots])
            if tag == "desktop" and subjects:
                print("   " + subjects)
            for e in errs:
                print("  ", e)
            for line in layout:
                print("   layout:", line)
            if layout:
                print("   Each layout warning is a fault until the screenshot shows it isn't (look at that spot).")
            await pg.close()
        await b.close()


if __name__ == "__main__":
    for _s in (sys.stdout, sys.stderr):     # a page's or film's words (an accent, a curly quote) must never crash the
        try:                                # report on a Windows console: print UTF-8, replacing what can't show
            _s.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass
    ap = argparse.ArgumentParser()
    ap.add_argument("pid")
    ap.add_argument("--path", default="index.html")
    ap.add_argument("--out", help="screenshot folder (default: the project's logs/check)")
    a = ap.parse_args()
    limit = float(os.environ.get("JEVD_CHECK_LIMIT", "300"))

    async def run():
        try:
            await asyncio.wait_for(main(a.pid, a.path, a.out), limit)
        except asyncio.TimeoutError:
            print(f"check stopped: it ran past its {limit:.0f} s limit (the machine is probably busy, or the page never "
                  "settles). Nothing above this line is wrong because of it; run the check again once, and if it stops "
                  "again, say so rather than waiting on it")
            raise SystemExit(3)

    asyncio.run(run())
