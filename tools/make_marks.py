"""Author the abstract vector marks in library/assets/marks/ (all our own geometry, CC0).

  python tools/make_marks.py          # writes <id>.svg, catalog.json, preview-sheet data

Every mark is one <path> on a 64x64 viewBox, filled with currentColor, fill-rule evenodd (so rings and cut-outs
are just extra subpaths). `catalog.json` also carries the path data `d`, so a feature can sample it directly
(glyph-cloud-morph-scrub `mark-source`) without fetching the SVG. None of them is, or is meant to look like, a real
brand's logo: they are circles, polygons, arcs and noise blobs.
"""
import json
import math
import random
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "library/assets/marks"
C = 32.0


def f(x):
    s = f"{x:.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def poly(pts, close=True):
    return "M" + " L".join(f"{f(x)} {f(y)}" for x, y in pts) + ("Z" if close else "")


def circ(cx, cy, r):
    return f"M{f(cx - r)} {f(cy)}a{f(r)} {f(r)} 0 1 0 {f(2 * r)} 0a{f(r)} {f(r)} 0 1 0 {f(-2 * r)} 0Z"


def rect(x, y, w, h):
    return poly([(x, y), (x + w, y), (x + w, y + h), (x, y + h)])


def rot(pts, deg, cx=C, cy=C):
    a = math.radians(deg)
    ca, sa = math.cos(a), math.sin(a)
    return [(cx + (x - cx) * ca - (y - cy) * sa, cy + (x - cx) * sa + (y - cy) * ca) for x, y in pts]


def ngon(n, r, start=-90, cx=C, cy=C):
    return [(cx + r * math.cos(math.radians(start + 360 * i / n)), cy + r * math.sin(math.radians(start + 360 * i / n))) for i in range(n)]


def star(n, ro, ri, start=-90):
    pts = []
    for i in range(2 * n):
        r = ro if i % 2 == 0 else ri
        a = math.radians(start + 180 * i / n)
        pts.append((C + r * math.cos(a), C + r * math.sin(a)))
    return pts


def lens(x1, y1, x2, y2, bulge):
    """a vesica between two points, bulging by `bulge` each side."""
    r = ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5 / 2
    R = (r * r + bulge * bulge) / (2 * bulge)
    return f"M{f(x1)} {f(y1)}A{f(R)} {f(R)} 0 0 1 {f(x2)} {f(y2)}A{f(R)} {f(R)} 0 0 1 {f(x1)} {f(y1)}Z"


def smooth(pts):
    """closed Catmull-Rom through pts, as cubic Beziers."""
    n = len(pts)
    d = f"M{f(pts[0][0])} {f(pts[0][1])}"
    for i in range(n):
        p0, p1, p2, p3 = pts[(i - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        d += f"C{f(c1[0])} {f(c1[1])} {f(c2[0])} {f(c2[1])} {f(p2[0])} {f(p2[1])}"
    return d + "Z"


def blob(seed, n=7, r0=22, var=0.22):
    rnd = random.Random(seed)
    pts = []
    for i in range(n):
        a = math.radians(360 * i / n + rnd.uniform(-8, 8))
        r = r0 * (1 + rnd.uniform(-var, var))
        pts.append((C + r * math.cos(a), C + r * math.sin(a)))
    return smooth(pts)


def band(fn, t0, t1, w0, w1, steps=60):
    """a ribbon along a centre-line fn(t)->(x,y), width from w0 to w1."""
    left, right = [], []
    for i in range(steps + 1):
        t = t0 + (t1 - t0) * i / steps
        x, y = fn(t)
        x2, y2 = fn(t + 1e-3)
        dx, dy = x2 - x, y2 - y
        L = math.hypot(dx, dy) or 1
        nx, ny = -dy / L, dx / L
        w = (w0 + (w1 - w0) * i / steps) / 2
        left.append((x + nx * w, y + ny * w))
        right.append((x - nx * w, y - ny * w))
    return poly(left + right[::-1])


def ring_sector(r_out, r_in, a0, a1):
    p = lambda r, a: (C + r * math.cos(math.radians(a)), C + r * math.sin(math.radians(a)))
    big = 1 if (a1 - a0) % 360 > 180 else 0
    o0, o1, i1, i0 = p(r_out, a0), p(r_out, a1), p(r_in, a1), p(r_in, a0)
    return (f"M{f(o0[0])} {f(o0[1])}A{r_out} {r_out} 0 {big} 1 {f(o1[0])} {f(o1[1])}L{f(i1[0])} {f(i1[1])}"
            f"A{r_in} {r_in} 0 {big} 0 {f(i0[0])} {f(i0[1])}Z")


M = []   # (id, name, tags, d)


def add(id, name, tags, *parts):
    M.append((id, name, tags, "".join(parts)))


# ---------------------------------------------------------------- round
add("ring", "Ring", ["round", "geometric", "ring"], circ(C, C, 24), circ(C, C, 15))
add("ring-thin", "Thin ring", ["round", "geometric", "ring", "light"], circ(C, C, 25), circ(C, C, 22))
add("eclipse", "Eclipse", ["round", "geometric", "ring"], circ(C, C, 24), circ(C + 9, C - 3, 19))
add("orbit-dot", "Orbit dot", ["round", "geometric", "ring"], circ(C, C, 24), circ(C, C, 20), circ(C + 14, C - 14, 6))
add("venn", "Venn", ["round", "geometric", "overlap"], circ(23, C, 17), circ(41, C, 17))
add("venn-three", "Venn three", ["round", "geometric", "overlap"], circ(32, 22, 15), circ(23, 38, 15), circ(41, 38, 15))
add("target", "Target", ["round", "geometric", "ring"], circ(C, C, 25), circ(C, C, 19), circ(C, C, 13), circ(C, C, 7))
add("moon", "Crescent", ["round", "organic", "symbol"],
    f"M40 7A25 25 0 1 0 57 42A20 20 0 1 1 40 7Z")
add("half-disc", "Half disc", ["round", "geometric", "half"], f"M7 38A25 25 0 0 1 57 38Z")
add("quarter", "Quarter fan", ["round", "geometric", "half"], f"M10 54L10 10A44 44 0 0 1 54 54Z")
add("lens-v", "Vesica", ["round", "geometric", "symbol"], lens(32, 6, 32, 58, 16))
add("lens-pair", "Vesica cross", ["round", "geometric", "symbol"], lens(32, 8, 32, 56, 14), lens(8, 32, 56, 32, 14))
add("bubbles", "Bubbles", ["round", "geometric", "cluster"], circ(24, 40, 17), circ(44, 22, 11), circ(46, 47, 6))
add("sun", "Sun", ["round", "geometric", "symbol", "radial"], circ(C, C, 11),
    *[poly(rot([(32, 7), (35, 20), (29, 20)], a)) for a in range(0, 360, 30)])
add("flower-six", "Six petals", ["round", "organic", "radial"],
    *[lens(32, 32, *[(32 + 25 * math.sin(math.radians(a))), 32 - 25 * math.cos(math.radians(a))], 7) for a in range(0, 360, 60)])
add("flower-eight", "Eight petals", ["round", "organic", "radial"],
    *[lens(32, 32, *[(32 + 26 * math.sin(math.radians(a))), 32 - 26 * math.cos(math.radians(a))], 5.5) for a in range(0, 360, 45)])
add("dots-grid", "Dot grid", ["round", "geometric", "grid"],
    *[circ(14 + 18 * i, 14 + 18 * j, 5.5) for i in range(3) for j in range(3)])
add("dot-arc", "Dot arc", ["round", "geometric", "arc"],
    *[circ(32 + 22 * math.cos(math.radians(180 + a)), 46 + 28 * math.sin(math.radians(180 + a)), 4 + i * 0.7)
      for i, a in enumerate(range(0, 181, 30))])
add("ripple", "Ripple", ["round", "geometric", "arc"],
    ring_sector(26, 22, 200, 340), ring_sector(18, 14, 200, 340), ring_sector(10, 6, 200, 340), circ(32, 40, 3.5))
add("segments", "Ring segments", ["round", "geometric", "ring", "radial"],
    *[ring_sector(25, 14, a + 4, a + 86) for a in range(0, 360, 90)])
# ---------------------------------------------------------------- angular
add("diamond", "Diamond", ["angular", "geometric"], poly([(32, 5), (59, 32), (32, 59), (5, 32)]))
add("diamond-nest", "Nested diamonds", ["angular", "geometric", "ring"],
    poly([(32, 4), (60, 32), (32, 60), (4, 32)]), poly([(32, 13), (51, 32), (32, 51), (13, 32)]),
    poly([(32, 22), (42, 32), (32, 42), (22, 32)]))
add("triangle", "Triangle", ["angular", "geometric"], poly([(32, 6), (59, 54), (5, 54)]))
add("triangle-hollow", "Hollow triangle", ["angular", "geometric", "ring"],
    poly([(32, 5), (60, 55), (4, 55)]), poly([(32, 21), (46, 46), (18, 46)]))
add("chevrons", "Chevrons", ["angular", "geometric", "stack"],
    *[poly([(8, 10 + 17 * i), (32, 24 + 17 * i), (56, 10 + 17 * i), (56, 19 + 17 * i), (32, 33 + 17 * i), (8, 19 + 17 * i)]) for i in range(3)])
add("hexagon", "Hexagon ring", ["angular", "geometric", "ring"], poly(ngon(6, 27)), poly(ngon(6, 16)))
add("cube", "Cube", ["angular", "geometric", "isometric"],
    poly([(32, 5), (55, 18), (32, 31), (9, 18)]), poly([(9, 22), (30, 34), (30, 59), (9, 46)]),
    poly([(55, 22), (34, 34), (34, 59), (55, 46)]))
add("spark", "Spark", ["angular", "geometric", "star"],
    poly([(32, 4), (38, 26), (60, 32), (38, 38), (32, 60), (26, 38), (4, 32), (26, 26)]))
add("star-eight", "Eight-point star", ["angular", "geometric", "star", "radial"], poly(star(8, 28, 12)))
add("star-five", "Five-point star", ["angular", "geometric", "star"], poly(star(5, 28, 11.5)))
add("pinwheel", "Pinwheel", ["angular", "geometric", "radial"],
    *[poly(rot([(32, 32), (32, 6), (52, 6)], a)) for a in (0, 90, 180, 270)])
add("arrow-ne", "Arrow", ["angular", "geometric", "symbol", "arrow"],
    poly([(15, 14), (50, 14), (50, 49), (42, 49), (42, 28), (21, 49), (15, 43), (36, 22), (15, 22)]))
add("bolt", "Zigzag bolt", ["angular", "geometric", "symbol"],
    poly([(38, 4), (14, 36), (29, 36), (24, 60), (50, 26), (35, 26)]))
add("notched-square", "Notched square", ["angular", "geometric", "square"],
    poly([(8, 8), (44, 8), (56, 20), (56, 56), (8, 56)]), poly([(20, 22), (38, 22), (38, 28), (20, 28)]))
add("stairs", "Stairs", ["angular", "geometric", "stack"],
    poly([(6, 58), (6, 44), (20, 44), (20, 30), (34, 30), (34, 16), (48, 16), (48, 6), (58, 6), (58, 58)]))
add("bars", "Rising bars", ["angular", "geometric", "stack"],
    rect(8, 38, 10, 20), rect(24, 26, 10, 32), rect(40, 10, 10, 48))
add("plus", "Plus", ["angular", "geometric", "symbol", "cross"],
    poly([(25, 6), (39, 6), (39, 25), (58, 25), (58, 39), (39, 39), (39, 58), (25, 58), (25, 39), (6, 39), (6, 25), (25, 25)]))
add("asterisk", "Asterisk", ["angular", "geometric", "radial", "cross"],
    *[poly(rot([(28.5, 6), (35.5, 6), (35.5, 58), (28.5, 58)], a)) for a in (0, 60, 120)])
add("quad", "Quad", ["angular", "geometric", "square", "grid"],
    rect(8, 8, 22, 22), circ(44, 19, 11), poly([(19, 34), (30, 56), (8, 56)]), rect(36, 36, 20, 20))
add("split-square", "Split square", ["angular", "geometric", "square"],
    poly([(6, 6), (58, 6), (6, 58)]), poly([(58, 14), (58, 58), (14, 58)]))
add("parallels", "Parallels", ["angular", "geometric", "stack"],
    poly([(14, 6), (26, 6), (14, 58), (2, 58)]), poly([(32, 6), (44, 6), (32, 58), (20, 58)]), poly([(50, 6), (62, 6), (50, 58), (38, 58)]))
add("kite", "Kite", ["angular", "geometric"], poly([(32, 4), (52, 22), (32, 60), (12, 22)]), poly([(32, 20), (40, 27), (32, 42), (24, 27)]))
add("arrowhead", "Arrowhead", ["angular", "geometric", "arrow"], poly([(32, 5), (56, 56), (32, 44), (8, 56)]))
add("frame-corners", "Corner frame", ["angular", "geometric", "square", "frame"],
    poly([(6, 6), (26, 6), (26, 12), (12, 12), (12, 26), (6, 26)]), poly([(58, 6), (58, 26), (52, 26), (52, 12), (38, 12), (38, 6)]),
    poly([(6, 58), (6, 38), (12, 38), (12, 52), (26, 52), (26, 58)]), poly([(58, 58), (38, 58), (38, 52), (52, 52), (52, 38), (58, 38)]))

# ---------------------------------------------------------------- monograms (letterforms built from strokes)
add("mono-a", "Monogram A", ["monogram", "angular", "letter"],
    poly([(32, 5), (58, 59), (47, 59), (41.5, 47), (22.5, 47), (17, 59), (6, 59)]), poly([(32, 20), (38, 36), (26, 36)]))
add("mono-v", "Monogram V", ["monogram", "angular", "letter"],
    poly([(5, 6), (17, 6), (32, 40), (47, 6), (59, 6), (38, 58), (26, 58)]))
add("mono-m", "Monogram M", ["monogram", "angular", "letter"],
    poly([(6, 58), (6, 6), (17, 6), (32, 34), (47, 6), (58, 6), (58, 58), (48, 58), (48, 26), (36, 50), (28, 50), (16, 26), (16, 58)]))
add("mono-n", "Monogram N", ["monogram", "angular", "letter"],
    poly([(8, 58), (8, 6), (19, 6), (45, 40), (45, 6), (56, 6), (56, 58), (45, 58), (19, 24), (19, 58)]))
add("mono-x", "Monogram X", ["monogram", "angular", "letter", "cross"],
    poly([(6, 6), (19, 6), (32, 24), (45, 6), (58, 6), (39, 32), (58, 58), (45, 58), (32, 40), (19, 58), (6, 58), (25, 32)]))
add("mono-z", "Monogram Z", ["monogram", "angular", "letter"],
    poly([(8, 6), (56, 6), (56, 15), (23, 49), (56, 49), (56, 58), (8, 58), (8, 49), (41, 15), (8, 15)]))
add("mono-k", "Monogram K", ["monogram", "angular", "letter"],
    poly([(9, 6), (20, 6), (20, 28), (42, 6), (56, 6), (31, 31), (57, 58), (43, 58), (20, 35), (20, 58), (9, 58)]))
add("mono-h", "Monogram H", ["monogram", "angular", "letter"],
    poly([(8, 6), (19, 6), (19, 26), (45, 26), (45, 6), (56, 6), (56, 58), (45, 58), (45, 36), (19, 36), (19, 58), (8, 58)]))
add("mono-e", "Monogram E", ["monogram", "angular", "letter"],
    poly([(10, 6), (56, 6), (56, 15), (21, 15), (21, 27), (50, 27), (50, 36), (21, 36), (21, 49), (56, 49), (56, 58), (10, 58)]))
add("mono-t", "Monogram T", ["monogram", "angular", "letter"],
    poly([(6, 6), (58, 6), (58, 16), (37.5, 16), (37.5, 58), (26.5, 58), (26.5, 16), (6, 16)]))
add("mono-o", "Monogram O", ["monogram", "round", "letter", "ring"], circ(C, C, 26), circ(C, C, 15))
add("mono-c", "Monogram C", ["monogram", "round", "letter"],
    "M50.5 15.6A26 26 0 1 0 50.5 48.4L42 42.8A15.5 15.5 0 1 1 42 21.2Z")
add("mono-b", "Monogram B", ["monogram", "round", "letter"],
    "M10 6H34A13 13 0 0 1 41 30A15 15 0 0 1 36 58H10Z" + poly([(21, 15), (21, 25), (31, 25), (31, 15)]) +
    poly([(21, 35), (21, 49), (33, 49), (33, 35)]))
add("mono-p", "Monogram P", ["monogram", "round", "letter"],
    "M10 6H36A16 16 0 0 1 36 38H21V58H10Z" + poly([(21, 16), (21, 28), (34, 28), (34, 16)]))
add("mono-d", "Monogram D", ["monogram", "round", "letter"],
    "M8 6H30A26 26 0 0 1 30 58H8Z" + poly([(19, 16), (19, 48), (30, 48), (30, 16)]))
add("mono-ij", "Monogram IJ", ["monogram", "round", "letter"],
    "M33 6H55V42A16 16 0 0 1 39 58H33V48H39A6 6 0 0 0 44 42V16H33Z", rect(10, 6, 11, 52))

# ---------------------------------------------------------------- organic
add("leaf", "Leaf", ["organic", "nature", "symbol"],
    "M10 54C10 24 28 8 56 8C56 38 40 54 10 54Z", poly([(8, 56), (30, 34), (31.5, 35.5), (10, 58)]))
add("drop", "Drop", ["organic", "nature", "symbol"],
    "M32 5C46 22 54 32 54 41A22 22 0 0 1 10 41C10 32 18 22 32 5Z")
add("flame", "Flame", ["organic", "symbol"],
    "M33 4C36 18 52 26 52 42A20 20 0 0 1 12 42C12 33 17 27 22 22C22 30 26 34 29 34C32 28 28 14 33 4Z")
add("seed", "Seed", ["organic", "nature"], lens(32, 5, 32, 59, 14), circ(32, 32, 5.5))
add("blob-a", "Blob A", ["organic", "blob"], blob(3))
add("blob-b", "Blob B", ["organic", "blob"], blob(11, 6, 23, 0.25))
add("blob-c", "Blob C", ["organic", "blob"], blob(27, 8, 22, 0.2))
add("blob-ring", "Blob ring", ["organic", "blob", "ring"], blob(5, 7, 25, 0.12), blob(5, 7, 12, 0.12))
add("pebbles", "Pebbles", ["organic", "blob", "cluster"], smooth(
    [(8 + 0, 40), (12, 28), (24, 24), (32, 30), (30, 42), (18, 48)]),
    smooth([(36, 20), (42, 10), (54, 12), (58, 24), (50, 32), (40, 30)]),
    smooth([(38, 44), (46, 38), (56, 42), (56, 54), (46, 58), (38, 54)]))
add("wave", "Wave", ["organic", "wave"],
    *[band(lambda t, y=y: (6 + 52 * t, y + 6 * math.sin(t * 2 * math.pi * 1.5)), 0, 1, 7, 7, 60) for y in (16, 32, 48)])
add("sprout", "Sprout", ["organic", "nature", "symbol"],
    rect(29.5, 30, 5, 28), "M32 34C32 20 22 12 8 12C8 26 18 34 32 34Z", "M32 28C32 16 40 8 56 8C56 20 48 28 32 28Z")
add("tulip", "Tulip", ["organic", "nature", "symbol"],
    "M32 6C42 14 52 24 48 38C44 48 36 52 32 52C28 52 20 48 16 38C12 24 22 14 32 6Z", rect(30, 52, 4, 8))
add("shell", "Shell", ["organic", "nature", "radial"],
    "M32 8C14 8 6 26 8 48H56C58 26 50 8 32 8Z", *[poly(rot([(31, 22), (33, 22), (33, 46), (31, 46)], a, 32, 52)) for a in (-40, -20, 0, 20, 40)])
add("cloud", "Cloud", ["organic", "round", "symbol"],
    "M18 50A12 12 0 0 1 16 26A16 16 0 0 1 46 22A14 14 0 0 1 48 50Z")
# ---------------------------------------------------------------- write
def sanitize(d):
    return d.replace("  ", " ")


def count_sub(d):
    return d.count("M")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.svg"):
        old.unlink()
    catalog = []
    seen = set()
    for id, name, tags, d in M:
        assert id not in seen, id
        seen.add(id)
        d = sanitize(d)
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="currentColor">'
               f'<path fill-rule="evenodd" d="{d}"/></svg>\n')
        (OUT / f"{id}.svg").write_text(svg, encoding="utf-8")
        catalog.append({"id": id, "name": name, "file": f"{id}.svg", "viewBox": "0 0 64 64",
                        "source": "authored-jev-design", "licence": "CC0-1.0", "tags": tags,
                        "paths": 1, "subpaths": count_sub(d), "d": d})
    (OUT / "catalog.json").write_text(json.dumps(catalog, indent=1) + "\n", encoding="utf-8")
    print(f"{len(catalog)} marks -> {OUT}")


if __name__ == "__main__":
    main()
