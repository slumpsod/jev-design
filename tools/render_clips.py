"""Render the library's own short silent loops (H.264 mp4, VP9 webm with alpha) from its CC0 models.

  python tools/render_clips.py                  # every clip
  python tools/render_clips.py --only bust_turn # one

Turntables of the CC0 models in library/assets/models and drawn screen readouts, rendered frame by frame in headless
Chromium with three.js and encoded with ffmpeg (must be on PATH). Writes library/assets/clips/<id>.mp4|webm, a poster
for each and manifest.json. The renders are ours and CC0 like the models they show.
"""
import argparse
import asyncio
import base64
import functools
import http.server
import json
import socketserver
import subprocess
import tempfile
import threading
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "library/assets/clips"
PORT = 8778
M = "/library/assets/models/"
H = "/library/assets/hdri/"
WARM, STUDIO, NIGHT = H + "brown_photostudio_02_1k.hdr", H + "studio_small_09_1k.hdr", H + "moonless_golf_1k.hdr"
BUST = dict(model=M + "marble_bust_01/marble_bust_01_1k.gltf", hdri=STUDIO, mode="ground", ground="#0d0b0a", ground2="#2a201a",
            env=.22, key=3.2, keyColour="#ffd9b0", rim=4, rimColour="#ff5a2a", yaw=.5, fov=20, dist=3.1, camY=.02)
CLIPS = {
    "bust_turn":    (dict(BUST, w=1600, h=900, shiftX=.16), 8, 24, ["bust", "marble", "turntable", "dark"], "A marble bust turning in warm light"),
    "bust_turn_portrait": (dict(BUST, w=720, h=1280, dist=4.6), 8, 24, ["bust", "marble", "turntable", "dark"], "The same loop, re-cropped for phones"),
    "duck_keyed":   (dict(model=M + "rubber_duck_toy/rubber_duck_toy_1k.gltf", hdri=STUDIO, mode="stacked", w=600, h=600, env=.9, key=1.2, fov=24, dist=3.5, camY=.4, bob=.03, roll=.06), 6, 24, ["duck", "toy", "keyed"], "A rubber duck turning, colour over matte"),
    "camera_keyed": (dict(model=M + "Camera_01/Camera_01_1k.gltf", hdri=STUDIO, mode="stacked", w=720, h=600, env=1.1, key=2, fov=24, dist=2.35, camY=.4, bob=.02, roll=.03), 6, 24, ["camera", "keyed"], "A rangefinder camera turning, colour over matte"),
    "apple_chroma": (dict(model=M + "food_apple_01/food_apple_01_1k.gltf", hdri=STUDIO, mode="flat", ground="#0000ff", w=600, h=600, env=.9, key=1.4, fov=24, dist=3.4, camY=.5, bob=.03), 6, 24, ["apple", "fruit", "chroma"], "An apple turning on a flat blue field"),
    "helmet_alpha": (dict(model=M + "scifi_helmet/scifi_helmet_1k.gltf", hdri=WARM, mode="alpha", w=640, h=640, env=1.1, key=2, rim=2, fov=24, dist=2.75, camY=.1, bob=.02), 6, 24, ["helmet", "alpha"], "A helmet turning, real alpha in the file"),
    "screen_scope": (dict(screen="scope", w=640, h=480), 6, 24, ["screen", "oscilloscope"], "An oscilloscope trace"),
    "screen_tide":  (dict(screen="tide", w=640, h=480), 8, 24, ["screen", "chart", "water"], "A harbour tide readout"),
    "screen_roll":  (dict(screen="roll", w=640, h=480), 9, 24, ["screen", "type"], "Rolling type"),
}


def serve():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    h.log_message = lambda *a: None
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    s = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), h)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s


def ff(*a):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *map(str, a)], check=True)


async def one(browser, cid):
    spec, secs, fps, tags, what = CLIPS[cid]
    if spec.get("model") and not (ROOT / spec["model"].lstrip("/")).exists():      # the helmet's file name differs by source
        d = (ROOT / spec["model"].lstrip("/")).parent
        spec = dict(spec, model="/" + next(d.glob("*.gltf")).relative_to(ROOT).as_posix())
    page = await browser.new_page()
    page.on("pageerror", lambda e: print("  page:", e))
    await page.goto(f"http://127.0.0.1:{PORT}/tools/render_clips.html")
    await page.wait_for_function("window.isReady === true")
    await page.evaluate("s => window.setup(s)", spec)
    n, alpha = secs * fps, spec.get("mode") == "alpha"
    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        ext = "png" if alpha else "jpg"
        for i in range(n):
            url = await page.evaluate("([t, a]) => window.shot(t, a)", [i / n, alpha])
            (td / f"{i:04d}.{ext}").write_bytes(base64.b64decode(url.split(",", 1)[1]))
        src = ["-framerate", fps, "-i", td / f"%04d.{ext}"]
        OUT.mkdir(parents=True, exist_ok=True)
        files = {}
        if alpha:
            ff(*src, "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-crf", 32, "-b:v", 0, "-an", OUT / f"{cid}.webm")
            files["webm"] = f"clips/{cid}.webm"
        else:
            ff(*src, "-c:v", "libx264", "-preset", "slow", "-crf", 23, "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", OUT / f"{cid}.mp4")
            files["mp4"] = f"clips/{cid}.mp4"
        ff("-i", td / f"0000.{ext}", "-frames:v", 1, OUT / f"{cid}_poster.webp")
        files["poster"] = f"clips/{cid}_poster.webp"
        if spec.get("mode") == "stacked":                                             # the poster is a real cut-out: colour half, matte half as alpha
            ff("-i", td / "0000.jpg", "-filter_complex", f"[0]crop=iw:ih/2:0:0[c];[0]crop=iw:ih/2:0:ih/2,format=gray[m];[c][m]alphamerge", "-frames:v", 1, OUT / f"{cid}_poster.webp")
    await page.close()
    size = sum((ROOT / "library/assets" / f).stat().st_size for f in files.values())
    print(f"{cid}: {n} frames, {size // 1024} KB")
    return dict(id=cid, **files, w=spec["w"], h=spec["h"], seconds=secs, fps=fps, layout=spec.get("mode", "plain"), tags=tags, what=what, licence="CC0 (our render)",
                source=spec.get("model", "drawn in tools/render_clips.html").replace("/library/", ""))


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only")
    a = ap.parse_args()
    s = serve()
    man = OUT / "manifest.json"
    have = {c["id"]: c for c in json.loads(man.read_text(encoding="utf-8"))} if man.exists() else {}
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        for cid in ([a.only] if a.only else CLIPS):
            have[cid] = await one(b, cid)
        await b.close()
    man.write_text(json.dumps([have[c] for c in CLIPS if c in have], indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    s.shutdown()


if __name__ == "__main__":
    asyncio.run(main())
