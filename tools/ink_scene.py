"""The drawn pieces of an inked room: a brick wall with a window hole, an empty room, shelves, a desk and a street signal.

  python tools/ink_scene.py            # writes library/assets/inked/scene_*.webp and adds them to the manifest

All drawn by this file (our own work, CC0 like the rest of the folder). Lines are laid as short overlapping strokes whose
weight wanders, so they sit beside the cut-outs tools/ink_cutouts.py makes.
"""
import asyncio, base64, io, json, math, random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from playwright.async_api import async_playwright

import ink_cutouts as ic
import render_cutouts as rc

OUT = ic.OUT
INK = (16, 14, 20, 255)
rnd = random.Random(7)


def stroke(d, pts, w=5, col=INK, wob=1.6):
    P = []
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        n = max(2, int(math.hypot(x1 - x0, y1 - y0) / 14))
        P += [(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) for i in range(n)]
    P.append(pts[-1])
    ph, ox, oy = rnd.random() * 9, 0, 0
    for i, (x, y) in enumerate(P):
        ox += (rnd.random() - .5) * wob - ox * .2
        oy += (rnd.random() - .5) * wob - oy * .2
        r = w / 2 * (.72 + .4 * math.sin(i * .21 + ph) + rnd.random() * .16)
        if i in (0, len(P) - 1):
            r *= .6
        x, y = x + ox, y + oy
        d.ellipse((x - r, y - r, x + r, y + r), fill=col)
        if i:
            d.line((lx, ly, x, y), fill=col, width=max(1, round(r * 1.9)))
        lx, ly = x, y


def poly(d, pts, fill, w=5):
    d.polygon(pts, fill=fill)
    stroke(d, list(pts) + [pts[0]], w)


def hatch(d, x, y, n=5, l=26, gap=9, ang=-.9, w=2.6):
    for i in range(n):
        a = ang + (rnd.random() - .5) * .2
        k = l * (.6 + rnd.random() * .6)
        stroke(d, [(x + i * gap, y + rnd.random() * 8), (x + i * gap + math.cos(a) * k, y + math.sin(a) * k)], w, wob=.6)


def tex(im, amt=9, seed=2, scale=70):
    """gouache: slow blotches and a fine tooth"""
    a = np.asarray(im).astype(np.float32)
    r = np.random.default_rng(seed)
    n = np.asarray(Image.fromarray((r.random((im.height // scale + 2, im.width // scale + 2)) * 255).astype(np.uint8)).resize(im.size, Image.BICUBIC)).astype(np.float32) / 255 - .5
    m = np.asarray(Image.fromarray((r.random((im.height // 2, im.width // 2)) * 255).astype(np.uint8)).resize(im.size, Image.BILINEAR)).astype(np.float32) / 255 - .5
    a[..., :3] = np.clip(a[..., :3] + (n * amt * 2 + m * amt)[..., None], 0, 255)
    return Image.fromarray(a.astype(np.uint8), im.mode)


def wall(W=2880, H=1800, hole=(250, -40, 2650, 1440)):
    im = Image.new("RGBA", (W, H), (30, 24, 26, 255))
    d = ImageDraw.Draw(im)
    bh, y, row = 118, -20, 0
    while y < H:
        x = -220 + (row % 2) * 110
        while x < W:
            w = 250 + rnd.random() * 40
            c = 52 + rnd.randint(-5, 6)
            q = (c + 5, c - 3, c - 4, 255)
            j = lambda: (rnd.random() - .5) * 8
            pts = [(x + 8 + j(), y + 8 + j()), (x + w * .5, y + 6 + j()), (x + w - 8 + j(), y + 8 + j()), (x + w - 6 + j(), y + bh - 8 + j()), (x + w * .5, y + bh - 7 + j()), (x + 7 + j(), y + bh - 8 + j())]
            poly(d, pts, q, 6)
            d.polygon([(x + 18, y + bh - 28), (x + w - 18, y + bh - 34), (x + w - 14, y + bh - 14), (x + 16, y + bh - 14)], fill=(c - 4, c - 11, c - 11, 255))
            if rnd.random() < .34:
                hatch(d, x + 30 + rnd.random() * 120, y + 34 + rnd.random() * 30, rnd.randint(2, 4), 20, 8, w=3)
            if rnd.random() < .12:
                stroke(d, [(x + w * .4, y + 8), (x + w * .46, y + 40), (x + w * .42, y + 66)], 5)
            x += w
        y += bh
        row += 1
    im = tex(im, 6)
    d = ImageDraw.Draw(im)
    x0, y0, x1, y1 = hole
    poly(d, [(x0 - 190, -60), (x1 + 190, -60), (x1 + 186, y1 + 166), (x0 - 186, y1 + 168)], (74, 73, 78, 255), 9)
    for _ in range(26):
        side = rnd.choice("lrb")
        px, py = (x0 - 160 + rnd.random() * 110, rnd.random() * y1) if side == "l" else (x1 + 40 + rnd.random() * 110, rnd.random() * y1) if side == "r" else (x0 + rnd.random() * (x1 - x0), y1 + 60 + rnd.random() * 80)
        hatch(d, px, py, rnd.randint(1, 3), 24, 9, w=3.4)
    stroke(d, [(x0 - 186, y1 + 168), (x0, y1)], 5)
    stroke(d, [(x1 + 186, y1 + 166), (x1, y1)], 5)
    for g, c in ((14, (222, 214, 196, 255)), (-6, (190, 181, 160, 255)), (-20, (232, 226, 212, 255))):
        poly(d, [(x0 - g - 14, -60), (x1 + g + 14, -60), (x1 + g + 14, y1 + g + 14), (x0 - g - 14, y1 + g + 14)], c, 5)
    a = np.asarray(im).copy()
    m = Image.new("L", im.size, 255)
    ImageDraw.Draw(m).rectangle((x0 + 10, -80, x1 - 10, y1 - 10), fill=0)
    a[..., 3] = np.asarray(m)
    im = Image.fromarray(a, "RGBA")
    d = ImageDraw.Draw(im)
    stroke(d, [(x0 + 10, -10), (x0 + 10, y1 - 10), (x1 - 10, y1 - 10), (x1 - 10, -10)], 8)
    return im


def room(W=2800, H=1560):
    im = Image.new("RGBA", (W, H), (200, 196, 178, 255))
    d = ImageDraw.Draw(im)
    L, Rr, T, B = 300, 2480, 70, 1130
    d.polygon([(0, 0), (L, T), (L, B), (0, H)], fill=(176, 172, 155, 255))
    d.polygon([(W, 0), (Rr, T), (Rr, B), (W, H)], fill=(184, 180, 162, 255))
    d.polygon([(0, 0), (W, 0), (Rr, T), (L, T)], fill=(212, 208, 192, 255))
    d.polygon([(0, H), (L, B), (Rr, B), (W, H)], fill=(112, 101, 96, 255))
    im = tex(im, 7, 5, 120)
    d = ImageDraw.Draw(im)
    for a, b in (((L, T), (Rr, T)), ((L, T), (L, B)), ((Rr, T), (Rr, B)), ((L, B), (Rr, B)), ((0, 0), (L, T)), ((W, 0), (Rr, T)), ((0, H), (L, B)), ((W, H), (Rr, B))):
        stroke(d, [a, b], 6)
    stroke(d, [(L, B - 34), (Rr, B - 34)], 4)
    for i in range(-6, 22):
        stroke(d, [(L + (Rr - L) * i / 14, B + 4), (W * (i * 1.35 - 2.6) / 14, H)], 3, (60, 52, 52, 255))
    for _ in range(40):
        hatch(d, L + rnd.random() * (Rr - L), T + 20 + rnd.random() * 900, rnd.randint(1, 4), 18, 9, w=2, ang=-.7)
    # a door
    poly(d, [(330, 320), (640, 300), (640, B), (330, B)], (214, 208, 194, 255), 6)
    poly(d, [(356, 350), (614, 332), (614, B), (356, B)], (228, 222, 208, 255), 5)
    for yy in (400, 760):
        poly(d, [(396, yy), (574, yy - 10), (574, yy + 290), (396, yy + 292)], (218, 211, 196, 255), 4)
    poly(d, [(384, 740), (406, 740), (406, 766), (384, 766)], (120, 110, 96, 255), 4)
    # a pipe round the corner
    for off, c, w in ((0, (16, 14, 20, 255), 40), (0, (98, 112, 124, 255), 30), (-6, (138, 152, 162, 255), 8)):
        pts = [(286, -20), (286, 178), (690, 186), (712, 210), (712, B - 30)]
        for a, b in zip(pts, pts[1:]):
            d.line((a[0] + off, a[1] + off, b[0] + off, b[1] + off), fill=c, width=w)
        for p in pts[1:-1]:
            d.ellipse((p[0] + off - w / 2, p[1] + off - w / 2, p[0] + off + w / 2, p[1] + off + w / 2), fill=c)
    for x, y, h in ((266, 120, 0), (690, 420, 0), (690, 800, 0)):
        poly(d, [(x, y), (x + 44, y), (x + 44, y + 22), (x, y + 22)], (112, 126, 138, 255), 4)
    # tacked paper
    for i in range(9):
        x, y, w, h, a = 1080 + (i % 3) * 150 + rnd.randint(-20, 20), 250 + i // 3 * 128 + rnd.randint(-12, 12), 112, 96, (rnd.random() - .5) * .24
        c, s = math.cos(a), math.sin(a)
        q = [(x + u * c - v * s, y + u * s + v * c) for u, v in ((0, 0), (w, 0), (w, h), (0, h))]
        poly(d, q, [(238, 234, 222, 255), (240, 222, 140, 255), (226, 226, 226, 255)][i % 3], 4)
        for k in range(3):
            stroke(d, [(x + 18, y + 28 + k * 20), (x + 60 + rnd.random() * 34, y + 28 + k * 20 + a * 60)], 2.4, (70, 66, 72, 255))
    return im


def shelf(W, n=2):
    im = Image.new("RGBA", (W, 110))
    d = ImageDraw.Draw(im)
    for i in range(n):
        x = W * (.14 + .72 * i / max(1, n - 1))
        poly(d, [(x, 40), (x + 18, 40), (x + 12, 98), (x + 4, 98)], (120, 110, 100, 255), 4)
    poly(d, [(16, 14), (W - 16, 12), (W - 8, 24), (8, 26)], (240, 235, 222, 255), 5)
    poly(d, [(8, 26), (W - 8, 24), (W - 8, 46), (8, 48)], (196, 188, 170, 255), 5)
    hatch(d, W * .6, 40, 5, 14, 9, w=2.4)
    return im


def desk(W=2800, H=420):
    im = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(im)
    d.polygon([(60, 60), (W - 60, 50), (W + 10, H), (-10, H)], fill=(232, 228, 218, 255))
    im = tex(im, 5, 9, 160)
    d = ImageDraw.Draw(im)
    stroke(d, [(-10, H), (60, 60), (W - 60, 50), (W + 10, H)], 7)
    for _ in range(26):
        hatch(d, 100 + rnd.random() * (W - 200), 110 + rnd.random() * 240, rnd.randint(1, 4), 26, 10, ang=-.2, w=2.4)
    return im


def skate(W=150, H=760):
    im = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((18, 16, W - 18, H - 16), 58, fill=(224, 196, 62, 255))
    for i, c in enumerate(((46, 150, 168), (222, 84, 60), (240, 236, 222), (46, 150, 168), (222, 84, 60))):
        y = 60 + i * 132
        d.polygon([(18, y + 60), (60, y), (W - 18, y + 46), (W - 18, y + 100), (84, y + 62), (18, y + 118)], fill=c + (255,))
    stroke(d, [(18, 74), (30, 34), (75, 16), (W - 30, 34), (W - 18, 74), (W - 18, H - 74), (W - 30, H - 34), (75, H - 16), (30, H - 34), (18, H - 74), (18, 74)], 7)
    for y in (150, H - 190):
        poly(d, [(46, y), (W - 46, y), (W - 46, y + 40), (46, y + 40)], (120, 128, 134, 255), 5)
        for x in (22, W - 22):
            d.ellipse((x - 20, y - 4, x + 20, y + 44), fill=(236, 226, 190, 255), outline=INK, width=6)
    return im


def hoop(W=620, H=960):
    im = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(im)
    poly(d, [(310, 330), (360, 330), (360, H + 10), (310, H + 10)], (96, 104, 118, 255), 6)
    poly(d, [(220, 40), (590, 14), (594, 330), (224, 366)], (206, 214, 216, 255), 8)
    stroke(d, [(300, 120), (500, 106), (502, 270), (304, 290), (300, 120)], 12, (250, 250, 246, 255))
    stroke(d, [(240, 340), (300, 60)], 4, (236, 240, 240, 255))
    for rx, ry, w, c in ((150, 34, 26, INK), (150, 34, 14, (206, 60, 52, 255))):
        d.ellipse((190 - rx, 344 - ry, 190 + rx, 344 + ry), outline=c, width=w // 2 + 4)
    for i in range(9):
        x = 60 + i * 33
        stroke(d, [(x, 356), (110 + i * 20, 500)], 3.4, (240, 238, 230, 255))
        stroke(d, [(x + 33, 356), (90 + i * 20, 500)], 3.4, (240, 238, 230, 255))
    return im


async def main():
    man = {e["id"]: e for e in json.loads((OUT / "manifest.json").read_text(encoding="utf8"))}

    def put(i, im, tags, **kw):
        f = OUT / f"{i}.webp"
        im.save(f, "WEBP", quality=84, method=6)
        man[i] = {"file": f"inked/{i}.webp", "id": i, "w": im.width, "h": im.height, "licence": "CC0", "source": "drawn by tools/ink_scene.py", "tags": tags, "note": "our own drawing", **kw}
        print(i, im.size, f.stat().st_size // 1024, "KB")
    put("scene_wall", wall(), ["wall", "frame"])
    put("scene_room", room(), ["room"])
    put("scene_shelf_long", shelf(760, 3), ["shelf"])
    put("scene_shelf", shelf(460), ["shelf"])
    put("scene_desk", desk(), ["desk"])
    put("scene_skateboard", skate(), ["skateboard", "sport"])
    put("scene_hoop", hoop(), ["hoop", "sport"])
    rc.serve()
    async with async_playwright() as p:
        b = await p.chromium.launch(args=rc.GPU_ARGS)
        page = await b.new_page(viewport={"width": 300, "height": 300})
        await page.goto(f"http://127.0.0.1:{rc.PORT}/tools/ink_scene.html")
        await page.wait_for_function("window.__ready === true", timeout=30000)
        W, H = 1000, 1800
        r = await page.evaluate("([w, h]) => signal(w, h)", [W, H])
        await b.close()
    im = Image.open(io.BytesIO(base64.b64decode(r["url"].split(",", 1)[1]))).convert("RGBA")
    o = ic.ink(im, size=1800, seed=11)
    k = np.asarray(o).copy()
    k[..., :3] = (k[..., :3] * np.array([.66, .72, .72])).astype(np.uint8)
    o = Image.fromarray(k, "RGBA")
    s, pad = 1800 / H, 24
    pt = lambda q: [round((q[0] * W * s + pad) / o.width, 4), round((q[1] * H * s + pad) / o.height, 4)]
    put("scene_signal", o, ["signal", "street"], lamps=[pt(q) for q in r["lamps"]], ball=pt(r["ball"]))
    (OUT / "manifest.json").write_text(json.dumps(sorted(man.values(), key=lambda e: e["id"]), indent=1), encoding="utf8")


if __name__ == "__main__":
    asyncio.run(main())
