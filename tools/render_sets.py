"""Path-trace our still lifes (tools/render_sets.html) into library/assets/stills/ as transparent WebP.

  python tools/render_sets.py desk shelf [--samples 400]
  python tools/render_sets.py pouch letter --loop     # turning loops, H.264 with the matte under the picture (clips/)

Our geometry, plus CC0 models and a CC0 wood texture (Poly Haven, fetched into workspace/tex/). Needs a GPU.
"""
import argparse
import asyncio
import base64
import functools
import http.server
import io
import json
import shutil
import subprocess
import tempfile
import socketserver
import threading
import urllib.request
from pathlib import Path

from PIL import Image
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT, TEX, PORT = ROOT / "library/assets/stills", ROOT / "workspace/tex", 8778
CLIPS = ROOT / "library/assets/clips"
UA = {"User-Agent": "jev-design-asset-fetch"}
WOOD = "dark_wood"
INFO = {"desk": ("desk_monitor_cut", ["television", "monitor", "desk", "cutout"]),
        "shelf": ("shelf_laptop_cut", ["laptop", "shelf", "cutout"])}


def get(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=90).read()


def textures():
    TEX.mkdir(parents=True, exist_ok=True)
    f = None
    for name, keys in (("diff", ["Diffuse", "diff", "col1"]), ("nor", ["nor_gl"]), ("rough", ["Rough", "rough"])):
        p = TEX / f"wood_{name}.jpg"
        if not p.exists():
            f = f or json.loads(get(f"https://api.polyhaven.com/files/{WOOD}"))
            k = next(k for k in keys if k in f)
            p.write_bytes(get(f[k]["2k"]["jpg"]["url"]))


async def loop(pg, i, n, samples):
    tmp = Path(tempfile.mkdtemp())

    async def save(k, url):
        im = Image.open(io.BytesIO(base64.b64decode(url.split(",")[1]))).convert("RGBA")
        alpha = im.getchannel("A")
        rgb = Image.new("RGB", im.size, (128, 128, 128))
        rgb.paste(im.convert("RGB"), mask=alpha.point(lambda v: 255 if v else 0))
        out = Image.new("RGB", (im.width, im.height * 2))
        out.paste(rgb, (0, 0))
        out.paste(Image.merge("RGB", [alpha] * 3), (0, im.height))
        out.save(tmp / f"{k:04d}.png")
        if k == 0:
            im.save(CLIPS / f"{i}_keyed.webp", quality=88)
            save.size = im.size

    await pg.expose_function("saveFrame", save)
    await pg.evaluate("([i,n,s])=>frames(i,n,s)", [i, n, samples])
    out = CLIPS / f"{i}_keyed.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "24", "-i", str(tmp / "%04d.png"), "-c:v", "libx264", "-crf", "21",
                    "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)], check=True)
    shutil.rmtree(tmp)
    mf = CLIPS / "manifest.json"
    items = [x for x in json.loads(mf.read_text(encoding="utf-8")) if x["id"] != f"{i}_keyed"]
    items.append({"id": f"{i}_keyed", "mp4": f"clips/{i}_keyed.mp4", "poster": f"clips/{i}_keyed.webp", "w": save.size[0], "h": save.size[1],
                  "layout": "color-top-matte-bottom", "tags": [i, "keyed"], "licence": "CC0 (our render)", "source": "tools/render_sets.html"})
    mf.write_text(json.dumps(items, indent=1), encoding="utf-8")
    print(out.name, round(out.stat().st_size / 1024), "KB")


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--samples", type=int, default=400)
    ap.add_argument("--loop", action="store_true")
    ap.add_argument("--frames", type=int, default=96)
    a = ap.parse_args()
    textures()
    quiet = type("Q", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *x: None})
    s = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), functools.partial(quiet, directory=str(ROOT)))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"])
        for i in a.ids or INFO:
            pg = await b.new_page()
            pg.set_default_timeout(600000)
            pg.on("console", lambda m: m.type == "error" and print(m.text[:600]))
            pg.on("pageerror", lambda e: print("ERR", e))
            await pg.goto(f"http://127.0.0.1:{PORT}/tools/render_sets.html")
            await pg.wait_for_function("window.__ready")
            if a.loop:
                await loop(pg, i, a.frames, a.samples)
                await pg.close()
                continue
            r = await pg.evaluate("([i,n])=>render(i,n)", [i, a.samples])
            await pg.close()
            name, tags = INFO[i]
            Image.open(io.BytesIO(base64.b64decode(r["url"].split(",")[1]))).save(OUT / f"{name}.webp", quality=88, method=6)
            mf = OUT / "manifest.json"
            items = [x for x in json.loads(mf.read_text(encoding="utf-8")) if x["id"] != name]
            e = {"id": name, "file": f"stills/{name}.webp", "w": r["w"], "h": r["h"], "tags": tags,
                 "licence": "CC0 (our render)", "source": "tools/render_sets.html"}
            if r["screen"]:
                e["screen"] = r["screen"]
            mf.write_text(json.dumps(items + [e], indent=1), encoding="utf-8")
            print(name, r["samples"], round(r["s"]), "s", r["screen"])
        await b.close()


asyncio.run(main())
