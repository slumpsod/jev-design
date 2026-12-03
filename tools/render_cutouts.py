"""Render CC0 photoscanned objects (Poly Haven) to transparent cut-out pictures for the library.

  python tools/render_cutouts.py                 # every object in CUTOUTS below
  python tools/render_cutouts.py --only boombox  # one

Downloads each model (1k glTF) into workspace/models_src/ (not committed: we ship the renders, not the
models), renders it in headless Chromium with three.js under a studio HDRI, crops to its alpha, and writes
library/assets/cutouts/<id>[-<view>].webp plus manifest.json (source, licence CC0, tags, size).
Poly Haven assets are CC0 (https://polyhaven.com/license): free to render, change and ship.
Use them with photos-like pictures: kit.js cutouts({ tags, n }).
"""
import argparse
import asyncio
import base64
import functools
import http.server
import io
import json
import socketserver
import threading
import urllib.request
from pathlib import Path

from PIL import Image
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "workspace/models_src"
OUT = ROOT / "library/assets/cutouts"
UA = {"User-Agent": "jev-design-asset-fetch"}
PORT = 8779
GPU_ARGS = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]

# id: (tags, views [(name, yaw, pitch, tilt, roll)])
FRONT = [("", 25, 24, 0, 0)]
CUTOUTS = {
    "classic_laptop":           (["laptop", "computer", "tech", "retro"], [("", 28, 26, 0, 0)]),
    "boombox":                  (["boombox", "music", "audio", "retro"], [("", 20, 12, 0, 0)]),
    "portable_cassette_player": (["cassette", "music", "audio", "retro"], [("", 30, 40, 0, 0)]),
    "cassette_player":          (["cassette", "music", "audio", "retro"], FRONT),
    "gamepad":                  (["gamepad", "game", "toy", "tech"], [("", 0, 55, 0, 0)]),
    "digital_wrist_watch":      (["watch", "time", "wearable"], [("", 10, 60, 0, 0)]),
    "alarm_clock_01":           (["clock", "time", "retro"], [("", 20, 10, 0, 0)]),
    "vintage_lighter":          (["lighter", "pocket", "metal"], FRONT),
    "round_spectacles":         (["glasses", "spectacles", "wearable"], [("", 0, 15, 0, 0)]),
    "pocket_watch":             (["watch", "time", "pocket", "metal"], [("", 0, 70, 0, 0)]),
    "seadogs_compass":          (["compass", "travel", "metal"], [("", 0, 50, 0, 0)]),
    "magnifying_glass_01":      (["magnifier", "lens", "tool"], [("", 0, 20, -70, -35)]),
    "vintage_stapler":          (["stapler", "office", "metal"], [("", 35, 20, 0, 0)]),
    "rubber_duck_toy":          (["duck", "toy", "bath"], [("", 35, 12, 0, 0)]),
    "Camera_01":                (["camera", "photo", "retro"], [("", 30, 14, 0, 0)]),
    "vintage_video_camera":     (["camera", "video", "film", "retro"], [("", 40, 14, 0, 0)]),
    "lightbulb_led":            (["bulb", "light", "glass"], FRONT),
    "retro_multimeter":         (["multimeter", "tool", "tech", "retro"], [("", 0, 40, 0, 0)]),
    "croissant":                (["croissant", "food", "bakery"], [("", 20, 45, 0, 0)]),
    "lemon":                    (["lemon", "food", "fruit"], FRONT),
    "carved_wooden_elephant":   (["elephant", "carving", "wood", "toy"], [("", 60, 10, 0, 0)]),
    "Ukulele_01":               (["ukulele", "music", "instrument", "wood"], [("", 0, 80, 0, 35)]),
    "baseball_01":              (["baseball", "ball", "sport"], FRONT),
    "cigarette_case":           (["case", "pocket", "metal"], [("", 20, 55, 0, 0)]),
    "vintage_flashlight":       (["flashlight", "torch", "metal", "retro"], [("", 70, 20, 0, 0)]),
    "mantel_clock_01":          (["clock", "time", "wood"], [("", 15, 8, 0, 0)]),
    "binoculars":               (["binoculars", "travel", "optics"], [("", 30, 35, 0, 0)]),
    "vintage_pocket_watch":     (["watch", "time", "pocket", "metal"], [("", 0, 65, 0, 0)]),
}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
        return r.read()


def fetch_model(aid):
    d = SRC / aid
    files = json.loads(get(f"https://api.polyhaven.com/files/{aid}"))
    g = files["gltf"]["1k"]["gltf"]
    name = g["url"].rsplit("/", 1)[1]
    if not (d / name).exists():
        d.mkdir(parents=True, exist_ok=True)
        for rel, inc in g["include"].items():
            p = d / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(get(inc["url"]))
        (d / name).write_bytes(get(g["url"]))
    info = json.loads(get(f"https://api.polyhaven.com/info/{aid}"))
    return f"workspace/models_src/{aid}/{name}", info


def serve():
    handler = functools.partial(type("Q", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *a: None}),
                                directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


async def main(only, size):
    OUT.mkdir(parents=True, exist_ok=True)
    man_path = OUT / "manifest.json"
    manifest = {e["file"]: e for e in json.loads(man_path.read_text(encoding="utf-8"))} if man_path.exists() else {}
    serve()
    async with async_playwright() as p:
        b = await p.chromium.launch(args=GPU_ARGS)
        page = await b.new_page(viewport={"width": 300, "height": 300})
        page.on("console", lambda m: m.type == "error" and print("   console:", m.text[:200]))
        await page.goto(f"http://127.0.0.1:{PORT}/tools/render_cutout.html")
        await page.wait_for_function("window.__ready === true", timeout=30000)
        for aid, (tags, views) in CUTOUTS.items():
            if only and aid not in only:
                continue
            try:
                model, info = fetch_model(aid)
            except Exception as e:
                print(f"{aid}: fetch failed {e!r}")
                continue
            for (view, yaw, pitch, tilt, roll) in views:
                r = await page.evaluate("o => render(o)", {
                    "model": f"/{model}", "size": size, "yaw": yaw, "pitch": pitch, "tilt": tilt, "roll": roll,
                    "hdri": "/library/assets/hdri/studio_small_09_1k.hdr", "exposure": 1.0})
                png = base64.b64decode(r["url"].split(",", 1)[1])
                im = Image.open(io.BytesIO(png)).convert("RGBA")
                im.thumbnail((900, 900), Image.LANCZOS)
                fid = aid.lower() + (f"-{view}" if view else "")
                f = OUT / f"{fid}.webp"
                im.save(f, "WEBP", quality=88, method=6)
                manifest[f"cutouts/{fid}.webp"] = {
                    "file": f"cutouts/{fid}.webp", "id": fid, "name": info.get("name", aid),
                    "tags": tags, "w": im.width, "h": im.height,
                    "source": f"https://polyhaven.com/a/{aid}", "licence": "CC0",
                    "authors": list((info.get("authors") or {}).keys()),
                    "note": "rendered from the Poly Haven photoscan by tools/render_cutouts.py",
                }
                print(f"{fid}: {im.width}x{im.height}  {f.stat().st_size // 1024} KB")
        await b.close()
    man_path.write_text(json.dumps(sorted(manifest.values(), key=lambda e: e["id"]), indent=1), encoding="utf-8")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--size", type=int, default=1400)
    a = ap.parse_args()
    asyncio.run(main(set(a.only or []), a.size))
