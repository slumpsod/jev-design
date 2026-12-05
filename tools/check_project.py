"""Check an app project's site in a headless browser: errors, failed requests, and screenshots to look at.

  python tools/check_project.py <pid> [--path index.html]

Loads http://127.0.0.1:8770/p/<pid>/_live/<path> (the site as the worker has it now) (the gallery server must be running) at 1440x900 and at phone size,
scrolls, and writes screenshots to workspace/projects/<pid>/logs/check/. Prints the screenshot paths and every page
error, console error and failed request.
"""
import argparse
import asyncio
import os
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = int(os.environ.get("JEVD_CHECK_PORT", "8770"))


async def main(pid, page_path):
    out = ROOT / "workspace/projects" / pid / "logs/check"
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
            shots = [out / f"{tag}_1_top.png"]
            await pg.screenshot(path=str(shots[0]))
            await pg.mouse.wheel(0, 900)
            await pg.wait_for_timeout(1200)
            shots.append(out / f"{tag}_2_scrolled.png")
            await pg.screenshot(path=str(shots[1]))
            shots.append(out / f"{tag}_3_full.png")
            await pg.screenshot(path=str(shots[2]), full_page=True)
            print(f"{tag}: {len(errs)} problems; screenshots:", *[str(s.relative_to(ROOT)) for s in shots])
            for e in errs:
                print("  ", e)
            await pg.close()
        await b.close()


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("pid")
    ap.add_argument("--path", default="index.html")
    a = ap.parse_args()
    asyncio.run(main(a.pid, a.path))
