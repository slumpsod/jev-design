"""Check a feature demo in a real (headless) browser: does it load, run, respond, and survive its knob extremes?

  python tools/check_demo.py <feature-id> [<feature-id> ...]     # check, screenshots + report in workspace/demos/<id>/
  python tools/check_demo.py --page builds/<id>/index.html     # check a built site the same way
  python tools/check_demo.py --serve                              # just serve library/ at http://127.0.0.1:8770/

For each demo (library/features/<id>/demo.html) it:
  1. loads it at 1440x900 and waits for the demo to call ready() (kit.js), up to 20 s;
  2. screenshots it, sweeps the mouse across it, scrolls and then clicks (the probe's own gestures), screenshots after each;
  3. reloads with every numeric knob at the top of its YAML range, then the bottom, then with
     prefers-reduced-motion, then at phone size (390x844, touch), screenshotting each;
  4. records console errors, uncaught exceptions and failed requests for every run.
It prints one line per run and writes report.json. It doesn't judge looks: look at the screenshots.
"""
import argparse
import asyncio
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
from pathlib import Path
from urllib.parse import urlencode

import yaml
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "library"
OUT = Path(os.environ.get("JEVD_CHECK_OUT", ROOT / "workspace/demos"))
PORT = int(os.environ.get("JEVD_CHECK_PORT", "8770"))   # a worktree sets its own port so it never tests the main checkout's pages
GPU_ARGS = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist",
            "--enable-unsafe-webgpu", "--autoplay-policy=no-user-gesture-required"]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve(block=False):
    handler = functools.partial(Quiet, directory=str(LIB))
    socketserver.TCPServer.allow_reuse_address = True
    try:
        class Server(socketserver.ThreadingTCPServer):
            request_queue_size = 128          # a page importing many feature modules at once overflowed the default 5
            daemon_threads = True
        httpd = Server(("127.0.0.1", PORT), handler)
    except OSError:
        return None   # already being served (another checker or --serve): use that one
    if block:
        print(f"serving {LIB} at http://127.0.0.1:{PORT}/  (demos at /features/<id>/demo.html); Ctrl+C to stop")
        httpd.serve_forever()
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def page_of(fid):
    """(path under library/, output folder name): a feature id, or a page path like builds/x/index.html."""
    if fid.endswith(".html"):
        return fid.replace("\\", "/").lstrip("/"), fid.replace("/", "__").replace(".html", "")
    return f"features/{fid}/demo.html", fid


def extremes(fid):
    """Query strings with every numeric knob at the top / bottom of its YAML range."""
    try:
        d = yaml.safe_load((LIB / "features" / f"{fid}.yaml").read_text(encoding="utf-8")) or {}
    except Exception:
        return {}, {}
    hi, lo = {}, {}
    for k in d.get("knobs") or []:
        if isinstance(k, dict) and isinstance(k.get("range"), list) and len(k["range"]) == 2:
            lo[k["name"]], hi[k["name"]] = k["range"]
    return hi, lo


async def run_one(browser, fid, name, query="", reduced=False, phone=False):
    d = OUT / page_of(fid)[1]
    d.mkdir(parents=True, exist_ok=True)
    opts = {"viewport": {"width": 390, "height": 844}, "is_mobile": True, "has_touch": True} if phone else \
        {"viewport": {"width": 1440, "height": 900}}
    ctx = await browser.new_context(reduced_motion="reduce" if reduced else "no-preference", **opts)
    page = await ctx.new_page()
    errors, failed = [], []
    page.on("console", lambda m: m.type == "error" and errors.append(m.text[:300]))
    page.on("pageerror", lambda e: errors.append("uncaught: " + str(e)[:300]))
    page.on("requestfailed", lambda r: failed.append(f"{r.url[:150]} ({r.failure})"))
    page.on("response", lambda r: r.status >= 400 and failed.append(f"{r.url[:150]} (HTTP {r.status})"))
    url = f"http://127.0.0.1:{PORT}/{page_of(fid)[0]}" + (f"?{query}" if query else "")
    res = {"run": name, "url": url, "ready": False}
    try:
        await page.goto(url, wait_until="load", timeout=30000)
        try:
            await page.wait_for_function("window.__demoReady === true", timeout=20000)
            res["ready"] = True
        except Exception:
            pass
        await page.wait_for_timeout(1200)
        shots = [f"{name}_1_load.png"]
        await page.screenshot(path=str(d / shots[0]))
        if not phone:
            # the same gestures as tools/probe_sites.py, so a remake's stops line up with the studied site's; the click comes last
            for x, y in [(200, 200), (720, 450), (1200, 300), (900, 700), (720, 450), (400, 600)]:
                await page.mouse.move(x, y, steps=25)
                await page.wait_for_timeout(350)
            shots.append(f"{name}_2_mouse.png")
            await page.screenshot(path=str(d / shots[-1]))
            for n, (shot, times, dy) in enumerate((("4_scroll", 3, 900), ("5_scroll2", 4, 1400))):
                for _ in range(times):
                    await page.mouse.wheel(0, dy)
                    await page.wait_for_timeout(1200 if n == 0 else 1000)
                shots.append(f"{name}_{shot}.png")
                await page.screenshot(path=str(d / shots[-1]))
            await page.mouse.wheel(0, -20000)
            await page.wait_for_timeout(1500)
            await page.mouse.move(720, 450, steps=10)
            await page.mouse.click(720, 450)
            await page.wait_for_timeout(900)
            shots.append(f"{name}_6_click.png")
            await page.screenshot(path=str(d / shots[-1]))
        else:
            await page.touchscreen.tap(195, 420)
            await page.wait_for_timeout(900)
            shots.append(f"{name}_2_tap.png")
            await page.screenshot(path=str(d / shots[-1]))
        res["knobs"] = await page.evaluate("window.__knobs || null")
        res["shots"] = shots
    except Exception as e:
        errors.append("checker: " + repr(e)[:300])
    res["errors"], res["failed_requests"] = errors, failed
    await ctx.close()
    return res


async def check(fid):
    if not (LIB / page_of(fid)[0]).exists():
        print(f"{fid}: no page at library/{page_of(fid)[0]}")
        return None
    hi, lo = extremes(fid)
    runs = [("default", "", False, False)]
    if hi:
        runs += [("knobs_max", urlencode(hi), False, False), ("knobs_min", urlencode(lo), False, False)]
    runs += [("reduced_motion", "", True, False), ("phone", "", False, True)]
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=GPU_ARGS)
        results = [await run_one(browser, fid, *r) for r in runs]
        await browser.close()
    report = {"feature": fid, "runs": results,
              "ok": all(r["ready"] and not r["errors"] for r in results)}
    (OUT / page_of(fid)[1] / "report.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(f"{fid}: {'OK' if report['ok'] else 'PROBLEMS'}  (workspace/demos/{page_of(fid)[1]}/)")
    for r in results:
        print(f"  {r['run']:<15} ready={'yes' if r['ready'] else 'NO '}  errors={len(r['errors'])}  "
              f"failed_requests={len(r['failed_requests'])}  shots={','.join(r.get('shots', []))}")
        for e in (r["errors"] + r["failed_requests"])[:4]:
            print(f"      {e}")
    return report


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--page", action="append", default=[], help="a page under library/, e.g. builds/x/index.html")
    ap.add_argument("--serve", action="store_true")
    a = ap.parse_args()
    if a.serve:
        serve(block=True)
        return
    a.ids += a.page
    if not a.ids:
        ap.error("give feature ids, or --serve")
    serve()
    bad = 0
    for fid in a.ids:
        r = asyncio.run(check(fid))
        bad += not (r and r["ok"])
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
