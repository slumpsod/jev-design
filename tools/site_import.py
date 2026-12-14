"""Bring an existing website's own pictures and words into a project, for a revamp that keeps the client's assets.

Opens the site in a real browser (so pictures a script loads, lazy images and CSS backgrounds count too), walks the
start page and a few pages it links to on the same site, and keeps:
  - pictures: <img> (the largest of its srcset), <picture> sources, CSS background images, inline <svg> logos, the
    favicon / app icon and the share image (og:image), video posters. Each is saved once (by content) as
    assets/old-<name>.<ext>, the same place uploads go, so the canvas lists them and the worker uses them as assets/...
  - imported/manifest.json: each picture's source address, the page it was on, its alt text, size and a guess at its
    role (logo, icon, photo, background, share).
  - imported/content.md: each page's title, description, headings, paragraphs, buttons and links, and the contact
    details found (emails, phone numbers, addresses' lines), for reusing the client's own words.
  - imported/brand.json: the colours used most (text, backgrounds, buttons) and the font families named, to keep or
    refresh the brand. Font files are not copied: they are licensed to the site, not to us.

Only for sites the person owns or may reuse (the app says so). No logins, no forms; at most --pages pages,
--max files and --max-mb in all.

  python tools/site_import.py https://example.com --out workspace/projects/<id>/site [--pages 6]
"""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import re
import sys
import time
from collections import Counter
from pathlib import Path
from urllib.parse import urljoin, urlsplit, urlunsplit

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
IMAGE_EXT = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif",
             "image/svg+xml": "svg", "image/x-icon": "png", "image/vnd.microsoft.icon": "png"}
MIN_BYTES = 1500          # smaller than this: a spacer, a tracking pixel or a tiny UI glyph (icons and logos excepted)

# Everything the page can tell about its pictures, words and colours, read in the page itself.
COLLECT = r"""() => {
  const abs = u => { try { return new URL(u, location.href).href } catch { return null } };
  const best = img => {
    if (img.currentSrc) return img.currentSrc;
    const set = (img.getAttribute("srcset") || "").split(",").map(s => s.trim().split(/\s+/)).filter(x => x[0]);
    set.sort((a, b) => (parseFloat(b[1]) || 0) - (parseFloat(a[1]) || 0));
    return set.length ? abs(set[0][0]) : abs(img.getAttribute("src") || img.getAttribute("data-src") || "");
  };
  const logoish = el => /logo|brand|wordmark/i.test([el.className?.baseVal ?? el.className, el.id, el.getAttribute?.("alt"),
    el.closest("a")?.getAttribute("aria-label"), el.closest("[class*=logo],[id*=logo],[class*=brand]") ? "logo" : ""].join(" "));
  const inHeader = el => !!el.closest("header, nav, [class*=header], [class*=navbar]");
  // the site's OWN logo, not a sponsor's or partner's: it links home, or sits at the top of the header, and isn't in a
  // sponsor, partner, client or footer strip
  const sponsor = el => !!el.closest("footer, [class*=sponsor], [id*=sponsor], [class*=partner], [id*=partner], [class*=client], [class*=footer], [class*=supporter]");
  const homeLink = el => { const a = el.closest("a[href]"); if (!a) return false;
    try { const u = new URL(a.getAttribute("href"), location.href); return u.origin === location.origin && /^\/?(index\.\w+)?$/.test(u.pathname); } catch { return false; } };
  const own = el => !sponsor(el) && (homeLink(el) || (inHeader(el) && el.getBoundingClientRect().top < 220));
  const out = { pics: [], svgs: [], links: [], text: [], colours: { text: {}, bg: {}, button: {} }, fonts: {} };
  for (const img of document.images) {
    const u = best(img);
    if (u) out.pics.push({ url: u, alt: img.alt || "", w: img.naturalWidth, h: img.naturalHeight,
      role: logoish(img) || (inHeader(img) && img.naturalHeight < 200) ? "logo" : "photo", own: own(img) });
  }
  for (const s of document.querySelectorAll("picture source[srcset]")) {
    const first = s.getAttribute("srcset").split(",").map(x => x.trim().split(/\s+/)).sort((a, b) => (parseFloat(b[1]) || 0) - (parseFloat(a[1]) || 0))[0];
    if (first) out.pics.push({ url: abs(first[0]), alt: s.closest("picture")?.querySelector("img")?.alt || "", role: "photo" });
  }
  for (const v of document.querySelectorAll("video[poster]")) out.pics.push({ url: abs(v.getAttribute("poster")), alt: "", role: "photo" });
  for (const l of document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"]'))
    out.pics.push({ url: abs(l.href), alt: "", role: "icon" });
  const og = document.querySelector('meta[property="og:image"], meta[name="twitter:image"]');
  if (og) out.pics.push({ url: abs(og.content), alt: "", role: "share" });
  const all = [...document.querySelectorAll("body *")].slice(0, 6000);
  for (const el of all) {
    const cs = getComputedStyle(el);
    const bg = cs.backgroundImage;
    if (bg && bg !== "none") for (const m of bg.matchAll(/url\(["']?([^"')]+)["']?\)/g))
      if (!m[1].startsWith("data:")) out.pics.push({ url: abs(m[1]), alt: el.getAttribute("aria-label") || "", role: logoish(el) ? "logo" : "background" });
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || cs.visibility === "hidden" || cs.display === "none") continue;
    const area = Math.min(r.width * r.height, 400000);
    if (el.childNodes.length && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) {
      out.colours.text[cs.color] = (out.colours.text[cs.color] || 0) + (el.textContent.trim().length);
      const fam = cs.fontFamily.split(",")[0].replace(/["']/g, "").trim();
      out.fonts[fam] = (out.fonts[fam] || 0) + el.textContent.trim().length;
    }
    if (cs.backgroundColor && !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor))
      out.colours.bg[cs.backgroundColor] = (out.colours.bg[cs.backgroundColor] || 0) + area;
    if (el.matches("button, a[class*=btn], a[class*=button], .button, [role=button]") && !/rgba\(0, 0, 0, 0\)/.test(cs.backgroundColor))
      out.colours.button[cs.backgroundColor] = (out.colours.button[cs.backgroundColor] || 0) + 1;
  }
  for (const svg of document.querySelectorAll("svg")) {
    const r = svg.getBoundingClientRect();
    if (r.width < 24 || r.height < 12 || r.width > 900) continue;
    if (logoish(svg) || (inHeader(svg) && r.width > 60)) {
      const c = svg.cloneNode(true);
      if (!c.getAttribute("xmlns")) c.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      if (!c.getAttribute("viewBox")) c.setAttribute("viewBox", `0 0 ${Math.round(r.width)} ${Math.round(r.height)}`);
      c.setAttribute("fill", c.getAttribute("fill") || getComputedStyle(svg).color);
      out.svgs.push({ svg: c.outerHTML, w: Math.round(r.width), h: Math.round(r.height), label: svg.getAttribute("aria-label") || svg.closest("a")?.getAttribute("aria-label") || "", own: own(svg) });
    }
  }
  for (const a of document.querySelectorAll("a[href]")) out.links.push({ href: abs(a.getAttribute("href")), text: a.textContent.trim().replace(/\s+/g, " ").slice(0, 80) });
  const seen = new Set();
  // shops cut long names short on the page ("A Light in the ...") and keep the whole name in a title or alt: use it
  const cut = /(\.\.\.|\u2026)$/;
  const whole = (el) => {
    let t = el.innerText?.trim().replace(/\s+/g, " ");
    if (!t || !cut.test(t) && ![...el.querySelectorAll("a, span, abbr")].some((a) => cut.test(a.innerText?.trim() || ""))) return t;
    for (const a of [el, ...el.querySelectorAll("a, span, abbr")]) {
      const shown = a.innerText?.trim().replace(/\s+/g, " ") || "", stem = shown.replace(cut, "").trim();
      const full = (a.getAttribute("title") || a.querySelector?.("img[alt]")?.getAttribute("alt")
        || a.closest("article, li, .product, [class*=product]")?.querySelector("img[alt]")?.getAttribute("alt") || "").trim();
      if (stem.length >= 3 && cut.test(shown) && full.length > stem.length && full.toLowerCase().startsWith(stem.toLowerCase()))
        t = t.replace(shown, full);
    }
    return t;
  };
  for (const el of document.querySelectorAll("h1, h2, h3, h4, p, li, blockquote, figcaption, button, a[class*=btn], address, td")) {
    const t = whole(el);
    if (!t || t.length < 2 || seen.has(t) || el.closest("script, style, noscript")) continue;
    if (el.matches("li, td") && el.querySelector("p, h1, h2, h3, li")) continue;
    seen.add(t);
    out.text.push({ tag: el.tagName.toLowerCase(), text: t.slice(0, 1200) });
  }
  out.title = document.title;
  out.description = document.querySelector('meta[name="description"]')?.content || "";
  return out;
}"""


def same_page(url: str) -> str:
    """One address per page: no fragment or query, /index.html the same as /, www. the same as none."""
    s = urlsplit(url)
    path = re.sub(r"/index\.html?$", "/", s.path) or "/"
    return urlunsplit((s.scheme, s.netloc.lower().removeprefix("www."), path, "", ""))


def clean_name(url: str, ext: str) -> str:
    stem = Path(urlsplit(url).path).stem or "image"
    stem = re.sub(r"[^A-Za-z0-9._-]+", "-", stem).strip("-._")[:50] or "image"
    return f"old-{stem}.{ext}"


def ext_of(ctype: str, url: str) -> str | None:
    ctype = (ctype or "").split(";")[0].strip().lower()
    if ctype in IMAGE_EXT:
        return IMAGE_EXT[ctype]
    m = re.search(r"\.(png|jpe?g|webp|gif|avif|svg|ico)(?:$|\?)", url.lower())
    return {"jpeg": "jpg", "ico": "png"}.get(m.group(1), m.group(1)) if m else None


def size_of(data: bytes, ext: str) -> tuple[int, int]:
    if ext == "svg":
        return 0, 0
    try:
        from io import BytesIO

        from PIL import Image
        with Image.open(BytesIO(data)) as im:
            return im.size
    except Exception:  # noqa: BLE001
        return 0, 0


def colour_hex(c: str) -> str | None:
    m = re.match(r"rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)", c)
    if not m or (m.group(4) is not None and float(m.group(4)) < 0.5):
        return None
    return "#{:02x}{:02x}{:02x}".format(*map(int, m.groups()[:3]))


async def run(url: str, out: Path, pages: int = 6, max_files: int = 150, max_mb: float = 80, log=print) -> dict:
    from playwright.async_api import async_playwright
    if not re.match(r"^https?://", url):
        url = "https://" + url
    start = urlsplit(url)
    host = start.netloc.lower().removeprefix("www.")
    assets = out / "assets"
    imp = out.parent / "imported"
    assets.mkdir(parents=True, exist_ok=True)
    imp.mkdir(parents=True, exist_ok=True)
    bodies: dict[str, tuple[bytes, str]] = {}     # every picture the browser loaded: url -> (bytes, content type)
    found: dict[str, dict] = {}                   # url -> what the pages said about it
    svgs, texts, links = [], [], []
    colours = {"text": Counter(), "bg": Counter(), "button": Counter()}
    fonts = Counter()
    visited: list[str] = []

    async def keep(resp):
        try:
            if resp.request.resource_type == "image" and resp.ok:
                body = await resp.body()
                if body:
                    bodies[resp.url] = (body, resp.headers.get("content-type", ""))
        except Exception:  # noqa: BLE001 - a body the browser no longer holds
            pass

    async with async_playwright() as pw:
        b = await pw.chromium.launch()
        ctx = await b.new_context(viewport={"width": 1440, "height": 900}, user_agent=UA, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on("response", lambda r: asyncio.ensure_future(keep(r)))
        queue = [url]
        while queue and len(visited) < pages:
            page_url = queue.pop(0)
            norm = same_page(page_url)
            if norm in visited:
                continue
            visited.append(norm)
            log(f"page {len(visited)}/{pages}: {page_url}")
            try:
                await pg.goto(page_url, wait_until="domcontentloaded", timeout=45000)
                await pg.wait_for_load_state("networkidle", timeout=15000)
            except Exception as e:  # noqa: BLE001 - a slow page: take what loaded
                log(f"  (slow or failed: {str(e).splitlines()[0][:120]})")
            # scroll down and back so lazy pictures load
            for y in range(0, 20):
                done = await pg.evaluate("(y) => { scrollTo(0, y * innerHeight * 0.9); return scrollY + innerHeight >= document.body.scrollHeight; }", y)
                await pg.wait_for_timeout(250)
                if done:
                    break
            await pg.wait_for_timeout(800)
            await pg.evaluate("scrollTo(0, 0)")
            try:
                data = await pg.evaluate(COLLECT)
            except Exception as e:  # noqa: BLE001
                log(f"  could not read the page: {e}")
                continue
            for p in data["pics"]:
                if p.get("url") and p["url"].startswith("http"):
                    have = found.setdefault(p["url"], {**p, "page": page_url})
                    if have["role"] in ("photo", "background") and p["role"] in ("logo", "icon", "share"):
                        have["role"] = p["role"]
                    have["alt"] = have.get("alt") or p.get("alt", "")
                    have["own"] = bool(have.get("own") or p.get("own"))
            svgs.extend({**s, "page": page_url} for s in data["svgs"])
            texts.append({"url": page_url, "title": data["title"], "description": data["description"], "text": data["text"]})
            for k in colours:
                for c, n in data["colours"][k].items():
                    h = colour_hex(c)
                    if h:
                        colours[k][h] += n
            fonts.update(data["fonts"])
            for a in data["links"]:
                h = a["href"] or ""
                s = urlsplit(h)
                if s.scheme in ("http", "https") and s.netloc.lower().removeprefix("www.") == host and not re.search(
                        r"\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|mp3)$|/(cart|checkout|account|login|wp-admin|feed)\b", s.path.lower()):
                    clean = same_page(h)
                    if clean not in visited and clean not in queue:
                        queue.append(clean)
                links.append(a)
        # pictures the pages named but the browser never loaded (a larger srcset size, a CSS background off screen)
        for u in list(found)[: max_files * 2]:
            if u not in bodies:
                try:
                    r = await ctx.request.get(u, timeout=20000)
                    if r.ok:
                        bodies[u] = (await r.body(), r.headers.get("content-type", ""))
                except Exception:  # noqa: BLE001
                    pass
        await b.close()

    # save each picture once, largest and most useful first
    order = {"logo": 0, "icon": 1, "share": 2, "photo": 3, "background": 4}
    cands = []
    for u, (data, ctype) in bodies.items():
        ext = ext_of(ctype, u)
        if not ext:
            continue
        info = found.get(u, {"url": u, "alt": "", "role": "photo", "page": visited[0] if visited else url})
        if len(data) < MIN_BYTES and info["role"] not in ("logo", "icon"):
            continue
        cands.append((order.get(info["role"], 5), -len(data), u, data, ext, info))
    cands.sort()
    saved, hashes, names, total = [], set(), set(), 0
    for _, _, u, data, ext, info in cands:
        h = hashlib.sha1(data).hexdigest()
        if h in hashes or len(saved) >= max_files or total + len(data) > max_mb * 1024 * 1024:
            continue
        hashes.add(h)
        w, hh = size_of(data, ext)
        if ext != "svg" and info["role"] == "photo" and w and hh and max(w, hh) < 120:
            continue                                  # a thumbnail or a UI glyph
        name = clean_name(u, ext)
        n = 2
        while name in names or (assets / name).exists() and hashlib.sha1((assets / name).read_bytes()).hexdigest() != h:
            name = re.sub(r"(-\d+)?\.(\w+)$", f"-{n}.\\2", name)
            n += 1
        names.add(name)
        (assets / name).write_bytes(data)
        total += len(data)
        saved.append({"file": f"assets/{name}", "url": u, "page": info.get("page", ""), "alt": info.get("alt", ""),
                      "role": info["role"], "w": w, "h": hh, "bytes": len(data), "own": bool(info.get("own"))})
    for i, s in enumerate(svgs[:6]):              # inline SVG logos (the page's own markup)
        data = s["svg"].encode("utf-8")
        h = hashlib.sha1(data).hexdigest()
        if h in hashes:
            continue
        hashes.add(h)
        name = f"old-logo-inline{'' if i == 0 else '-' + str(i + 1)}.svg"
        (assets / name).write_bytes(data)
        saved.append({"file": f"assets/{name}", "url": "(inline svg)", "page": s["page"], "alt": s["label"], "role": "logo",
                      "w": s["w"], "h": s["h"], "bytes": len(data), "own": bool(s.get("own"))})

    # the words, page by page, and the contact details found anywhere
    every = " ".join(t["text"] for p in texts for t in p["text"])
    emails = sorted(set(re.findall(r"[\w.+-]+@[\w-]+\.[\w.-]+", every + " " + " ".join(l["href"] or "" for l in links))))
    tel = {re.sub(r"^tel:", "", l["href"] or "").strip() for l in links if (l["href"] or "").startswith("tel:")}
    loose = {m.strip() for m in re.findall(r"(?:\+\d{1,3}[ .-])?\(?\d{2,4}\)?[ .-]\d{3,4}[ .-]\d{3,5}", every)
             if not re.search(r"(19|20)\d\d", m)}            # (years and dates look like numbers too)
    phones = sorted(tel | loose)[:8]
    socials = sorted({l["href"] for l in links if l["href"] and re.search(r"(instagram|facebook|linkedin|x\.com|twitter|tiktok|youtube|pinterest)\.com", l["href"])})
    md = [f"# The old site: {url}", "", f"Imported {time.strftime('%Y-%m-%d %H:%M')} from {len(visited)} page(s). Their own words, to reuse "
          "(tidy them, don't invent new facts).", ""]
    if emails or phones or socials:
        md += ["## Contact details found", *[f"- email: {e}" for e in emails[:6]], *[f"- phone: {p}" for p in phones],
               *[f"- {s}" for s in socials[:8]], ""]
    for p in texts:
        md += [f"## Page: {p['title'] or p['url']}", f"<{p['url']}>", ""]
        if p["description"]:
            md += [f"Description: {p['description']}", ""]
        for t in p["text"]:
            md.append(("#" * min(6, int(t["tag"][1]) + 2) + " " if re.match(r"h\d", t["tag"]) else "- " if t["tag"] in ("li", "button", "a") else "") + t["text"])
        md.append("")
    (imp / "content.md").write_text("\n".join(md), encoding="utf-8")
    brand = {"text": [c for c, _ in colours["text"].most_common(5)], "backgrounds": [c for c, _ in colours["bg"].most_common(6)],
             "buttons": [c for c, _ in colours["button"].most_common(3)], "fonts": [f for f, _ in fonts.most_common(4)]}
    (imp / "brand.json").write_text(json.dumps(brand, indent=2), encoding="utf-8")
    summary = {"url": url, "pages": visited, "pictures": saved, "brand": brand,
               "title": texts[0]["title"] if texts else "", "description": texts[0]["description"] if texts else "",
               "counts": {r: sum(1 for s in saved if s["role"] == r) for r in order}, "at": time.strftime("%Y-%m-%d %H:%M")}
    (imp / "manifest.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    log(f"saved {len(saved)} pictures ({total // 1024} KB), the words of {len(visited)} pages, {len(brand['text'] + brand['backgrounds'])} colours")
    return summary


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("url")
    ap.add_argument("--out", required=True, help="the project's site/ (or film/) folder: pictures go in its assets/")
    ap.add_argument("--pages", type=int, default=6)
    ap.add_argument("--max", type=int, default=150, help="most pictures to keep")
    ap.add_argument("--max-mb", type=float, default=80)
    a = ap.parse_args(argv)
    s = asyncio.run(run(a.url, Path(a.out), a.pages, a.max, a.max_mb))
    print(json.dumps(s["counts"]))


if __name__ == "__main__":
    sys.exit(main())
