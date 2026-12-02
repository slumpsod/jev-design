"""Turn CC0 object renders into hand-inked cut-outs for the library (flat tones, brush outlines, hatching).

  python tools/ink_cutouts.py                  # everything in EXTRA, LOCAL and FROM_CUTOUTS
  python tools/ink_cutouts.py --only gnome

Renders come from tools/render_cutouts.py (Poly Haven models, CC0) or from library/assets/models (CC0). The inking is
ours (numpy + OpenCV). Writes library/assets/inked/<id>.webp and manifest.json with source and licence.
"""
import argparse, asyncio, base64, io, json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from playwright.async_api import async_playwright

import render_cutouts as rc

ROOT = rc.ROOT
OUT = ROOT / "library/assets/inked"
EXTRA = {  # Poly Haven id: (our id, tags, yaw, pitch, tilt, roll)
    "desk_lamp_arm_01": ("desk_lamp", ["lamp", "light", "desk"], 35, 10, 0, 0),
    "garden_gnome": ("gnome", ["gnome", "toy", "garden"], 10, 6, 0, 0),
    "old_gas_mask": ("gas_mask", ["mask"], 25, 8, 0, 0),
    "Sofa_01": ("sofa", ["sofa", "furniture"], 22, 12, 0, 0),
    "ArmChair_01": ("armchair", ["chair", "furniture"], -28, 12, 0, 0),
    "wooden_ladder": ("ladder", ["ladder", "tool"], 20, 8, 0, 0),
    "potted_plant_02": ("plant", ["plant"], 0, 8, 0, 0),
    "potted_plant_04": ("plant_small", ["plant"], 0, 12, 0, 0),
    "football": ("football", ["ball", "sport"], 0, 8, 0, 0),
    "Megaphone_01": ("megaphone", ["megaphone", "audio"], 40, 8, 0, 0),
    "spray_paint_bottles": ("spray_cans", ["paint", "spray"], 10, 10, 0, 0),
    "binder_notebook": ("binder", ["book", "paper"], 25, 40, 0, 0),
    "book_encyclopedia_set_01": ("books", ["books"], 15, 8, 0, 0),
    "cardboard_box_01": ("box", ["box", "parcel"], 30, 22, 0, 0),
    "hanging_industrial_lamp": ("hanging_lamp", ["lamp", "light"], 0, -6, 0, 0),
    "vintage_telephone_wall_clock": ("phone_clock", ["clock", "phone"], 12, 0, 0, 0),
    "metal_stool_01": ("stool", ["stool", "furniture"], 20, 12, 0, 0),
    "fire_hydrant": ("hydrant", ["hydrant", "street"], 20, 8, 0, 0),
    "baseball_bat": ("bat", ["bat", "sport"], 0, 0, 0, 12),
    "rubber_boots": ("boots", ["boots", "wearable"], 30, 12, 0, 0),
    "modular_fire_escape": None,
    "hanging_picture_frame_01": ("frame", ["frame", "picture"], 0, 0, 0, 0),
    "american_football": ("rugby", ["ball", "sport"], 20, 8, 0, 20),
    "vintage_radio_transceiver": ("radio", ["radio", "audio"], 20, 12, 0, 0),
    "korean_public_payphone_01": ("payphone", ["phone", "street"], 18, 6, 0, 0),
    "street_lamp_01": ("street_lamp", ["lamp", "street"], 0, 4, 0, 0),
}
LOCAL = {
    "bust": ("marble_bust_01/marble_bust_01_1k.gltf", ["bust", "statue"], 8, 2),
    "cat": ("concrete_cat_statue/concrete_cat_statue_1k.gltf", ["cat", "statue"], -20, 4),
    "horse": ("horse_statue_01/horse_statue_01_1k.gltf", ["horse", "statue"], 60, 6),
    "television": ("television_02/television_02_1k.gltf", ["television", "tech"], -24, 8),
}
FROM_CUTOUTS = ["alarm_clock_01", "boombox", "camera_01", "cassette_player", "classic_laptop", "gamepad", "lightbulb_led",
                "mantel_clock_01", "round_spectacles", "rubber_duck_toy", "ukulele_01", "vintage_video_camera", "baseball_01",
                "vintage_stapler", "binoculars", "croissant", "retro_multimeter", "carved_wooden_elephant", "magnifying_glass_01"]


def ink(im, size=1100, levels=5, seed=1):
    """flat tones + XDoG lines + a brush outline whose weight wanders"""
    im = im.convert("RGBA")
    s = size / max(im.size)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    pad = 24
    c = Image.new("RGBA", (im.width + pad * 2, im.height + pad * 2))
    c.paste(im, (pad, pad))
    a = np.asarray(c).astype(np.float32)
    al = cv2.GaussianBlur(a[..., 3] / 255, (0, 0), 1.2)
    solid = a[..., 3:] / 255
    rgb = a[..., :3] * solid + 205 * (1 - solid)
    b = rgb.astype(np.uint8)
    for _ in range(5):
        b = cv2.bilateralFilter(b, 9, 46, 9)
    hsv = cv2.cvtColor(b, cv2.COLOR_RGB2HSV).astype(np.float32)
    v = hsv[..., 2] / 255
    inside = al > .5
    lo, hi = np.percentile(v[inside], [3, 97]) if inside.any() else (0, 1)
    v = np.clip((v - lo) / max(.05, hi - lo), 0, 1) ** .82
    q = np.floor(v * levels) / levels + .5 / levels
    edge = (v * levels) % 1
    q += np.clip((edge - .9) / .1, 0, 1) / levels                        # a soft step, as gouache leaves
    hsv[..., 2] = np.clip(38 + q * 205, 0, 255)
    hsv[..., 1] = np.clip(hsv[..., 1] * 1.28 + 6, 0, 235)
    flat = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2RGB).astype(np.float32)
    g = cv2.cvtColor(b, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255
    g1, g2 = cv2.GaussianBlur(g, (0, 0), 1.5), cv2.GaussianBlur(g, (0, 0), 3.0)
    d = g1 - .985 * g2
    line = np.where(d > -.001, 1, 1 + np.tanh(38 * (d + .001)))
    line = cv2.GaussianBlur(line.astype(np.float32), (0, 0), .8)
    h, w = g.shape
    rng = np.random.default_rng(seed)
    n = cv2.resize(rng.random((max(4, h // 46), max(4, w // 46))).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
    yy, xx = np.mgrid[0:h, 0:w]
    hatch = ((xx + yy * .9 + n * 30) % 15) < (2.2 + n * 1.4)
    dark = (v < .17) & inside
    flat[dark & hatch] *= .5
    flat = flat * line[..., None] + np.array([16, 14, 20]) * (1 - line[..., None])
    dist_out = cv2.distanceTransform((al <= .5).astype(np.uint8), cv2.DIST_L2, 5)
    dist_in = cv2.distanceTransform((al > .5).astype(np.uint8), cv2.DIST_L2, 5)
    wgt = 2.2 + n * 4.2
    rim = np.clip(wgt * .55 - dist_in + .5, 0, 1) * (al > .5)
    flat = flat * (1 - rim[..., None]) + np.array([16, 14, 20]) * rim[..., None]
    halo = np.clip(wgt - dist_out + .5, 0, 1)
    alpha = np.where(al > .5, 1, halo)
    flat[al <= .5] = (16, 14, 20)
    out = np.dstack([np.clip(flat, 0, 255), alpha * 255]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


async def main(only):
    OUT.mkdir(parents=True, exist_ok=True)
    man, mp = {}, OUT / "manifest.json"
    if mp.exists():
        man = {e["id"]: e for e in json.loads(mp.read_text(encoding="utf8"))}

    def save(id_, im, **kw):
        o = ink(im, seed=len(id_) * 7 + 3)
        f = OUT / f"{id_}.webp"
        o.save(f, "WEBP", quality=84, method=6)
        man[id_] = {"file": f"inked/{id_}.webp", "id": id_, "w": o.width, "h": o.height, "licence": "CC0",
                    "note": "inked by tools/ink_cutouts.py", **kw}
        print(id_, o.size, f.stat().st_size // 1024, "KB")

    cut = {e["id"]: e for e in json.loads((ROOT / "library/assets/cutouts/manifest.json").read_text(encoding="utf8"))}
    for i in FROM_CUTOUTS:
        if not only or i in only:
            save(i, Image.open(ROOT / f"library/assets/cutouts/{i}.webp"), source=cut[i]["source"], tags=cut[i]["tags"])
    rc.serve()
    async with async_playwright() as p:
        b = await p.chromium.launch(args=rc.GPU_ARGS)
        page = await b.new_page(viewport={"width": 300, "height": 300})
        await page.goto(f"http://127.0.0.1:{rc.PORT}/tools/render_cutout.html")
        await page.wait_for_function("window.__ready === true", timeout=30000)

        async def shot(model, yaw, pitch, tilt=0, roll=0):
            r = await page.evaluate("o => render(o)", {"model": model, "size": 1400, "yaw": yaw, "pitch": pitch, "tilt": tilt, "roll": roll,
                                                       "hdri": "/library/assets/hdri/studio_small_09_1k.hdr", "exposure": 1.0})
            return Image.open(io.BytesIO(base64.b64decode(r["url"].split(",", 1)[1]))).convert("RGBA")
        for i, (m, tags, yaw, pitch) in LOCAL.items():
            if not only or i in only:
                save(i, await shot("/library/assets/models/" + m, yaw, pitch), source="assets/models/" + m, tags=tags)
        for aid, v in EXTRA.items():
            if not v or (only and v[0] not in only):
                continue
            try:
                model, _ = rc.fetch_model(aid)
                save(v[0], await shot("/" + model, *v[2:]), source=f"https://polyhaven.com/a/{aid}", tags=v[1])
            except Exception as e:
                print(aid, "failed", repr(e)[:160])
        await b.close()
    mp.write_text(json.dumps(sorted(man.values(), key=lambda e: e["id"]), indent=1), encoding="utf8")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*")
    asyncio.run(main(set(ap.parse_args().only or [])))
