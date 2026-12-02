"""Load each site, record libraries/runtime facts, move the mouse, scroll, screenshot."""
import json, re, sys, pathlib, asyncio
from playwright.async_api import async_playwright

OUT = pathlib.Path(sys.argv[1])
SITES = [l.split()[:2] for l in pathlib.Path(sys.argv[2]).read_text().splitlines() if l.strip() and not l.startswith("#")]
ONLY = set(sys.argv[3:])

LIBS = {
    "three": r"REVISION\s*=\s*['\"]\d+|three\.module|WebGLRenderer",
    "r3f": r"@react-three|react-three-fiber|useFrame",
    "ogl": r"\bogl\b|new Renderer\(\{.*dpr",
    "pixi": r"pixi\.js|PIXI\.",
    "gsap": r"gsap|GreenSock",
    "ScrollTrigger": r"ScrollTrigger",
    "SplitText": r"SplitText|split-type|SplitType",
    "lenis": r"lenis",
    "locomotive": r"locomotive-scroll",
    "barba/swup/taxi": r"barba|swup|@unseenco/taxi|highway",
    "framer-motion": r"framer-motion|motion/react|useMotionValue",
    "lottie": r"lottie|bodymovin",
    "rive": r"@rive-app",
    "spline": r"@splinetool|prod\.spline\.design",
    "unicorn.studio": r"unicorn\.studio|UnicornStudio",
    "matter.js": r"matter-js|Matter\.Engine",
    "theatre.js": r"@theatre",
    "curtains/shaders": r"curtainsjs|gl_FragColor|fragmentShader",
    "postprocessing": r"EffectComposer|postprocessing",
    "hls video": r"hls\.js|Hls\.",
    "webgpu": r"navigator\.gpu|WebGPU",
}

PROBE_JS = r"""() => {
  const cs = [...document.querySelectorAll('canvas')].map(c => {
    let t = 'unknown';
    try { if (c.getContext('webgl2')) t = 'webgl2?'; } catch(e) {}
    return {w: c.width, h: c.height, cls: c.className && c.className.toString().slice(0,60), t};
  });
  const vids = [...document.querySelectorAll('video')].map(v => (v.currentSrc || v.src || '').slice(0,120));
  const fonts = new Set();
  document.querySelectorAll('h1,h2,h3,p,a,span,div').forEach((el, i) => {
    if (i < 400) fonts.add(getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g,'').trim());
  });
  const bodyCursor = getComputedStyle(document.body).cursor;
  const cursorEls = [...document.querySelectorAll('[class*=cursor i],[id*=cursor i]')].length;
  const g = {};
  for (const k of ['THREE','gsap','ScrollTrigger','Lenis','lenis','PIXI','UnicornStudio','lottie','bodymovin','__NEXT_DATA__','__NUXT__','Webflow','barba','Swup']) g[k] = typeof window[k] !== 'undefined';
  const h1 = [...document.querySelectorAll('h1,h2')].slice(0,4).map(e => e.innerText.trim().slice(0,80));
  const bg = getComputedStyle(document.body).backgroundColor;
  return {canvases: cs, videos: vids, fonts: [...fonts].filter(Boolean).slice(0,8), bodyCursor, cursorEls, globals: g, headings: h1, bg,
          height: document.documentElement.scrollHeight};
}"""


async def probe(browser, name, url):
    d = OUT / name
    d.mkdir(parents=True, exist_ok=True)
    ctx = await browser.new_context(viewport={"width": 1440, "height": 900}, user_agent=
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")
    page = await ctx.new_page()
    js_bodies, req_urls = [], []

    async def on_resp(r):
        u = r.url
        req_urls.append(u)
        if (r.request.resource_type == "script" or u.split("?")[0].endswith((".js", ".mjs"))) and len(js_bodies) < 80:
            try:
                b = await r.body()
                js_bodies.append(b[:4_000_000].decode("utf-8", "ignore"))
            except Exception:
                pass
    page.on("response", lambda r: asyncio.ensure_future(on_resp(r)))
    info = {"name": name, "url": url}
    try:
        await page.goto(url, wait_until="domcontentloaded", timeout=45000)
        await page.wait_for_timeout(int(__import__("os").environ.get("PROBE_SETTLE", "30")) * 1000)  # loaders run 5-20 s: shoot the page, not its loader
        await page.screenshot(path=str(d / "1_load.png"), timeout=90000)
        # mouse sweep
        for i, (x, y) in enumerate([(200, 200), (720, 450), (1200, 300), (900, 700), (720, 450)]):
            await page.mouse.move(x, y, steps=25)
            await page.wait_for_timeout(350)
        await page.screenshot(path=str(d / "2_mouse.png"), timeout=90000)
        # hover first link-ish thing in middle
        await page.mouse.move(400, 600, steps=20)
        await page.wait_for_timeout(500)
        await page.screenshot(path=str(d / "3_mouse2.png"), timeout=90000)
        for k in range(3):
            await page.mouse.wheel(0, 900)
            await page.wait_for_timeout(1200)
        await page.screenshot(path=str(d / "4_scroll.png"), timeout=90000)
        for k in range(4):
            await page.mouse.wheel(0, 1400)
            await page.wait_for_timeout(1000)
        await page.screenshot(path=str(d / "5_scroll2.png"), timeout=90000)
        info.update(await page.evaluate(PROBE_JS))
    except Exception as e:
        info["error"] = repr(e)[:300]
    await page.wait_for_timeout(500)
    blob = "\n".join(js_bodies) + "\n" + "\n".join(req_urls)
    info["libs"] = [k for k, p in LIBS.items() if re.search(p, blob, re.I)]
    m = re.search(r"REVISION\s*=\s*['\"](\d+)", blob)
    if m: info["three_rev"] = m.group(1)
    hosts = sorted({re.sub(r"^https?://([^/]+).*", r"\1", u) for u in req_urls})
    info["hosts"] = hosts[:40]
    info["n_requests"] = len(req_urls)
    (d / "info.json").write_text(json.dumps(info, indent=1))
    await ctx.close()
    print(name, "ok" if "error" not in info else info["error"][:120], info.get("libs"), flush=True)


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"])
        sem = asyncio.Semaphore(int(__import__("os").environ.get("PROBE_PAR", "2")))
        async def run(n, u):
            async with sem:
                try:
                    await asyncio.wait_for(probe(browser, n, u.strip()), int(__import__("os").environ.get("PROBE_TIMEOUT", "240")))
                except Exception as e:
                    print(n, "FAILED", repr(e)[:150], flush=True)
        await asyncio.gather(*(run(n, u) for n, u in SITES if not ONLY or n in ONLY))
        await browser.close()

asyncio.run(main())
