"""Quick look at one library page while working on it: load, act, screenshot. Faster than check_demo.py.

  python tools/shoot.py remakes/laxspace/index.html --path "300,250 720,450 1150,300 950,700" --wait 1500
  python tools/shoot.py features/x/demo.html --scroll 900 --scroll 900 --phone --reduced

Serves library/ itself (JEVD_CHECK_PORT, default 8770), writes workspace/shots/<page>/<n>.png and prints the
console errors. Actions run in order: --path moves the mouse through the points, --click x,y clicks,
--scroll px wheels, --key presses a key, --eval runs JS; a screenshot is taken after each action.
"""
import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_demo as cd  # noqa: E402
from playwright.async_api import async_playwright  # noqa: E402

OUT = cd.ROOT / "workspace/shots"


async def run(a):
    name = a.page.replace("/", "__").replace(".html", "").replace("?", "_").replace("=", "-").replace("&", "_") + ("_phone" if a.phone else "") + ("_rm" if a.reduced else "")
    d = OUT / name
    d.mkdir(parents=True, exist_ok=True)
    for f in d.glob("*.png"):
        f.unlink()
    async with async_playwright() as p:
        b = await p.chromium.launch(args=cd.GPU_ARGS)
        opts = {"viewport": {"width": 390, "height": 844}, "is_mobile": True, "has_touch": True} if a.phone else \
            {"viewport": {"width": a.w, "height": a.h}}
        ctx = await b.new_context(reduced_motion="reduce" if a.reduced else "no-preference", **opts)
        page = await ctx.new_page()
        errs = []
        page.on("console", lambda m: m.type in ("error", "warning") and errs.append(f"{m.type}: {m.text[:300]}"))
        page.on("pageerror", lambda e: errs.append("uncaught: " + str(e)[:400]))
        page.on("response", lambda r: r.status >= 400 and errs.append(f"HTTP {r.status} {r.url[:150]}"))
        await page.goto(f"http://127.0.0.1:{cd.PORT}/{a.page}" + (f"?{a.query}" if a.query else ""), wait_until="load")
        try:
            await page.wait_for_function("window.__demoReady === true", timeout=25000)
        except Exception:
            errs.append("never called ready()")
        await page.wait_for_timeout(a.wait)
        n = 0

        async def shot(tag):
            nonlocal n
            n += 1
            f = d / f"{n}_{tag}.png"
            await page.screenshot(path=str(f), full_page=a.full)
            print(f)
        await shot("load")
        for kind, val in a.actions or []:
            if kind == "path":
                for pt in val.split():
                    x, y = map(float, pt.split(","))
                    await page.mouse.move(x, y, steps=a.steps)
                    await page.wait_for_timeout(60)
            elif kind == "click":
                x, y = map(float, val.split(","))
                await page.mouse.click(x, y)
            elif kind == "scroll":
                await page.mouse.wheel(0, float(val))
            elif kind == "key":
                await page.keyboard.press(val)
            elif kind == "eval":
                print("eval ->", await page.evaluate(val))
            await page.wait_for_timeout(a.wait)
            await shot(kind)
        await b.close()
    for e in errs:
        print("  ", e)


class Act(argparse.Action):
    def __call__(self, parser, ns, values, option_string=None):
        acts = getattr(ns, "actions", None) or []
        acts.append((self.dest, values))
        ns.actions = acts


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("page")
    ap.add_argument("--query", default="")
    ap.add_argument("--wait", type=int, default=1200)
    ap.add_argument("--steps", type=int, default=12)
    ap.add_argument("--w", type=int, default=1440)
    ap.add_argument("--h", type=int, default=900)
    ap.add_argument("--phone", action="store_true")
    ap.add_argument("--reduced", action="store_true")
    ap.add_argument("--full", action="store_true", help="full-page screenshots")
    for n in ["path", "click", "scroll", "key", "eval"]:
        ap.add_argument(f"--{n}", dest=n, action=Act)
    ap.set_defaults(actions=[])
    a = ap.parse_args()
    cd.serve()
    asyncio.run(run(a))


if __name__ == "__main__":
    main()
