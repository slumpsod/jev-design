"""Record a short looping preview video of a feature demo or a site, for its card in library/index.html.

  python tools/preview_clip.py features/x/demo.html --script workspace/previews/x.json
  python tools/preview_clip.py remakes/odama/index.html --script workspace/previews/odama.json

The script is a JSON list of steps, run in order after the page is ready; the clip is everything from
`"start"` (or from the first step) to the end, at most 10 s:

  {"do": "wait",  "ms": 800}
  {"do": "move",  "to": [x, y], "ms": 900}         mouse glides there over ms (viewport 1280x800)
  {"do": "click", "at": [x, y]}
  {"do": "down",  "at": [x, y]}  /  {"do": "up"}   press and hold, release (drags: down, move, up)
  {"do": "wheel", "dy": 600, "ms": 1000}           scrolls dy px, spread over ms
  {"do": "key",   "key": "ArrowRight"}
  {"do": "start"}                                  the clip begins here (what came before is cut)
  {"do": "crop", "box": [x, y, w]}                 film only this part of the window, zoomed to fill the card
                                                   (w wide, w*10/16 tall, from x,y): for small effects
  {"do": "reload"}                               reload the page, to film an effect that only runs on load
                                                   (put "start" just before it; the first frames may be blank)

Writes <page folder>/preview.mp4 (H.264, 640x400, muted, about 8-10 s, loops) and
<page folder>/preview-strip.png (six frames side by side, to check the clip without playing it), and prints
the page's errors. A clip that shows nothing moving is a failed clip: change the script and run it again.
"""
import argparse
import asyncio
import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_demo as cd  # noqa: E402
from playwright.async_api import async_playwright  # noqa: E402

W, H = 1280, 800
MAX_S = 10.0


async def record(page_path: str, steps: list, tmp: Path) -> tuple[Path, float, float, list]:
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=cd.GPU_ARGS)
        ctx = await b.new_context(viewport={"width": W, "height": H}, record_video_dir=str(tmp),
                                  record_video_size={"width": W, "height": H})
        page = await ctx.new_page()
        t0 = time.monotonic()
        page.on("pageerror", lambda e: errs.append("uncaught: " + str(e)[:300]))
        page.on("console", lambda m: m.type == "error" and errs.append("console: " + m.text[:300]))
        await page.goto(f"http://127.0.0.1:{cd.PORT}/{page_path}", wait_until="load")
        try:
            await page.wait_for_function("window.__demoReady === true", timeout=15000)
        except Exception:
            pass                                   # sites do not call ready(); give them a settle instead
        await page.add_style_tag(content=".lil-gui.lil-root,.lil-gui.root{display:none!important}")   # the demo kit's knob panel
        await page.wait_for_timeout(1500)
        start = time.monotonic() - t0
        x, y = W / 2, H / 2
        for s in steps:
            d = s.get("do")
            if d == "start":
                start = time.monotonic() - t0
            elif d == "wait":
                await page.wait_for_timeout(int(s.get("ms", 500)))
            elif d == "move":
                tx, ty = s["to"]
                n = max(2, int(s.get("ms", 800) / 16))
                for i in range(1, n + 1):
                    await page.mouse.move(x + (tx - x) * i / n, y + (ty - y) * i / n)
                    await page.wait_for_timeout(16)
                x, y = tx, ty
            elif d == "click":
                x, y = s["at"]
                await page.mouse.click(x, y)
            elif d == "down":
                x, y = s["at"]
                await page.mouse.move(x, y)
                await page.mouse.down()
            elif d == "up":
                await page.mouse.up()
            elif d == "wheel":
                n = max(1, int(s.get("ms", 800) / 50))
                for _ in range(n):
                    await page.mouse.wheel(0, s["dy"] / n)
                    await page.wait_for_timeout(50)
            elif d == "key":
                await page.keyboard.press(s["key"])
            elif d == "reload":                    # replay a load-time effect (intro, count-up, reveal cues) on camera
                await page.reload(wait_until="commit")   # not "load": by then a short intro has already played
                await page.add_style_tag(content=".lil-gui.lil-root,.lil-gui.root{display:none!important}")
            if time.monotonic() - t0 - start > MAX_S:
                break
        await page.wait_for_timeout(400)
        end = time.monotonic() - t0
        video = await page.video.path()
        await ctx.close()
        await b.close()
    return Path(video), start, end, errs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("page", help="path under library/, e.g. features/x/demo.html")
    ap.add_argument("--script", required=True, help="JSON list of steps (see the top of this file)")
    a = ap.parse_args()
    steps = json.loads(Path(a.script).read_text(encoding="utf-8"))
    out_dir = (cd.LIB / a.page).parent
    cd.serve()
    tmp = Path(tempfile.mkdtemp(prefix="jevd-clip-"))
    try:
        video, start, end, errs = asyncio.run(record(a.page, steps, tmp))
        # The recording starts at page creation; the timestamps above share that origin, so cut [start, end].
        dur = min(MAX_S, max(1.0, end - start))
        mp4 = out_dir / "preview.mp4"
        vf = "scale=640:400:flags=lanczos,fps=30"
        box = next((s["box"] for s in steps if s.get("do") == "crop"), None)
        if box:
            bx, by, bw = (int(v) for v in box[:3])
            bw = max(160, min(bw, W)); bh = bw * 10 // 16
            bx = max(0, min(bx, W - bw)); by = max(0, min(by, H - bh))
            vf = f"crop={bw}:{bh}:{bx}:{by}," + vf
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{start:.2f}", "-i", str(video), "-t", f"{dur:.2f}",
                        "-vf", vf, "-c:v", "libx264", "-pix_fmt", "yuv420p",
                        "-crf", "26", "-preset", "slow", "-an", "-movflags", "+faststart", str(mp4)], check=True)
        strip = out_dir / "preview-strip.png"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(mp4), "-vf",
                        f"fps=6/{dur:.2f},scale=320:200,tile=6x1", "-frames:v", "1", str(strip)], check=True)
        print(f"clip {dur:.1f} s -> {mp4.relative_to(cd.ROOT)} ({mp4.stat().st_size // 1024} KB); frames -> {strip.relative_to(cd.ROOT)}")
        for e in errs:
            print("  ", e)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
