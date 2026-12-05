"""Build library/schemes.yaml + library/schemes.json: named colour schemes with fixed roles, contrast-checked.

  python tools/make_schemes.py

Each scheme has the roles bg, surface, ink, muted, line, accent, on-accent (every starter page and the site
builder read these as CSS variables --bg, --surface, ...), a mood line, light/dark, a font set from the demo kit,
and where it came from. Most are taken from the studied sites' palettes (library/templates/*.yaml); a few
everyday ones cover businesses the studied set doesn't (shops, food, services). surface/line/muted are derived when
the source has none. A scheme whose ink, muted or on-accent fails WCAG contrast is reported and fixed here by hand.
"""
import json
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "library"

# id, name, mood, bg, ink, accent, muted (or None), font set, from
SCHEMES = [
    # from the studied sites
    ("ember-stage", "Ember stage", "dark studio, one hot orange, confident", "#202020", "#eeede4", "#f54304", "#8b8a83", "studio", "heatbureau"),
    ("ink-press", "Ink press", "off-white paper, black type, one red stamp", "#f4f4f4", "#000000", "#e51b1c", "#6b6b6b", "grotesk", "fr-mondragon"),
    ("night-blue", "Night blue", "pure black, white type, one electric blue", "#000000", "#ffffff", "#0099ff", "#969696", "grotesk", "fr-justin"),
    ("signal-green", "Signal green", "black hardware showroom, green status light", "#000000", "#ffffff", "#0be369", "#8a8a8a", "tech", "thibaut"),
    ("mono-stage", "Mono stage", "black and white only, no accent", "#000000", "#ffffff", "#ffffff", "#a4a4a4", "brutal", "newmix"),
    ("blade-ember", "Blade ember", "warm near-black, bone type, vermilion", "#0d0d0b", "#efece4", "#ff3d17", "#8a877f", "editorial", "fr-louver"),
    ("fog-campaign", "Fog campaign", "pale putty ground, navy ink, hot magenta", "#dcdcd0", "#070e1c", "#eb167a", "#5f5f55", "studio", "shopifyeditions"),
    ("track-cream", "Track cream", "cream paper, near-black, acid yellow-green", "#f4f4ed", "#111112", "#d2ff00", "#5e5e57", "grotesk", "landonorris"),
    ("glow-shelf", "Glow shelf", "dark catalogue, hot pink glow", "#121212", "#f5f5f5", "#ff2a77", "#8a8a8a", "tech", "motionsites"),
    ("cocoa-paper", "Cocoa paper", "warm paper, cocoa ink, signal orange", "#f7f6f0", "#2b190f", "#fe3d06", "#63544b", "editorial", "studioloop"),
    ("tool-dark", "Tool dark", "near-black product, orange action", "#040406", "#ffffff", "#ff8a3c", "#a8a8a8", "tech", "asciimagic"),
    ("lilac-gate", "Lilac gate", "cool lilac, black type, magenta", "#dcd8e3", "#000000", "#e0298a", "#55525c", "brutal", "noomo"),
    ("ticker-noir", "Ticker noir", "black, soft grey type, blood red", "#050505", "#e3e3e3", "#d62222", "#ababab", "studio", "rohith"),
    ("clock-red", "Clock red", "saturated red field, black type", "#ff3b2f", "#000000", "#0a0a0a", "#3a0500", "brutal", "petrillo"),
    ("letterpress", "Letterpress", "white sheet, black type, amber detail", "#ffffff", "#0a0a0a", "#d07301", "#6f6f6f", "editorial", "fr-theonolan"),
    ("putty-cabinet", "Putty cabinet", "mid grey, black type, red and blue marks", "#cbcbcb", "#000000", "#d74848", "#3f3f3f", "tech", "laxspace"),
    ("zinc", "Zinc", "pale zinc, near-black, quiet", "#f4f4f5", "#18181b", "#09090b", "#5f5f68", "grotesk", "fr-studiohrse"),
    ("cobalt-room", "Cobalt room", "electric cobalt, white type, orange spark", "#1500e1", "#ffffff", "#f04010", "#c9c4ff", "tech", "k95"),
    ("lab-black", "Lab black", "instrument black, white readouts", "#0a0a0a", "#ffffff", "#ffffff", "#9d9d9d", "tech", "fr-umbra"),
    ("poster-pop", "Poster pop", "black field, white plates, red and yellow", "#000000", "#ffffff", "#fbf002", "#9a9a9a", "brutal", "fr-juicylads"),
    ("steel-red", "Steel red", "near-black, steel type, deep red", "#0c0c0c", "#dcdedd", "#b91c1c", "#8a8a8a", "studio", "rolfjensen"),
    ("ultramarine", "Ultramarine", "ultramarine field, white type, coral", "#1129e2", "#ffffff", "#ff5a5a", "#c3cafa", "grotesk", "found"),
    ("zero-g", "Zero-g", "white air, black type, lime", "#f7f7f7", "#0a0a0a", "#e2ff70", "#5c5c5c", "grotesk", "twomuch"),
    ("showroom", "Showroom", "warm white, graphite, safety orange", "#ffffff", "#161617", "#ff5b01", "#6b6b6b", "tech", "odama"),
    ("blueprint-paper", "Blueprint paper", "paper grey, black type, pure blue", "#f4f4f4", "#000000", "#0039ff", "#6b6b6b", "grotesk", "fr-mondragon4"),
    ("stone-device", "Stone device", "warm stone white, black device, clay", "#f8f7f6", "#111111", "#b4614c", "#4c4c4f", "luxe", "fr-foldfolio"),
    ("ice-grey", "Ice grey", "cold grey ground, slate ink", "#a0a5b1", "#14141e", "#ffffff", "#2a2a3e", "tech", "igloo"),
    ("vermilion-sheet", "Vermilion sheet", "one red hue on warm paper", "#f8f3f0", "#151111", "#ea2a1e", "#6b5f5c", "brutal", "fr-nikastern"),
    ("acid-white", "Acid white", "white page, near-black, acid green", "#ffffff", "#1b1b1b", "#9eff00", "#6b6b6b", "grotesk", "wixtransparent"),
    # everyday schemes for sites the studied set doesn't cover
    ("clean-product", "Clean product", "white, slate type, trustworthy blue: SaaS, apps, services", "#ffffff", "#0f172a", "#2563eb", "#64748b", "grotesk", "everyday"),
    ("warm-kitchen", "Warm kitchen", "cream, espresso, tomato: cafés, food, bakeries", "#fbf6ee", "#2a1d15", "#d9442b", "#7a6556", "editorial", "everyday"),
    ("forest-goods", "Forest goods", "soft sage paper, deep green, brass: shops, outdoors, wellness", "#f1f3ec", "#1d2b22", "#b8862f", "#5c6b60", "luxe", "everyday"),
    ("midnight-pro", "Midnight pro", "deep navy, white, mint: tech, finance, events", "#0b1220", "#f1f5f9", "#34d399", "#94a3b8", "tech", "everyday"),
    ("sand-studio", "Sand studio", "sand, charcoal, terracotta: architects, craft, interiors", "#efe8dc", "#262421", "#b4532a", "#6e665b", "luxe", "everyday"),
    ("plum-salon", "Plum salon", "blush, plum ink, berry: beauty, fashion, boutiques", "#f8eef0", "#2d1a2b", "#a3245a", "#6f5868", "luxe", "everyday"),
]


def rgb(h):
    h = h.lstrip("#")
    return [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]


def hexof(c):
    return "#" + "".join(f"{round(max(0, min(1, v)) * 255):02x}" for v in c)


def mix(a, b, t):
    return hexof([x + (y - x) * t for x, y in zip(rgb(a), rgb(b))])


def lum(h):
    return sum(w * (v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for w, v in zip((0.2126, 0.7152, 0.0722), rgb(h)))


def contrast(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def main():
    out, problems = [], []
    for sid, name, mood, bg, ink, accent, muted, fonts, src in SCHEMES:
        dark = lum(bg) < lum(ink)
        on_accent = "#000000" if contrast(accent, "#000000") >= contrast(accent, "#ffffff") else "#ffffff"
        roles = {"bg": bg, "surface": mix(bg, ink, 0.06), "ink": ink, "muted": muted or mix(bg, ink, 0.6),
                 "line": mix(bg, ink, 0.16), "accent": accent, "on-accent": on_accent}
        c = {k: round(contrast(roles[k], bg), 2) for k in ("ink", "muted", "accent")}
        c["on-accent"] = round(contrast(on_accent, accent), 2)
        if c["ink"] < 7 or c["muted"] < 4.5 or c["on-accent"] < 4.5:
            problems.append(f"{sid}: {c}")
        out.append({"id": sid, "name": name, "mood": mood, "mode": "dark" if dark else "light", "fonts": fonts,
                     "from": src, "roles": roles, "contrast": c,
                     "accent_as_text": c["accent"] >= 4.5})
    head = ("# Colour schemes: generated by tools/make_schemes.py (edit the list there, then run it).\n"
            "# Roles are CSS variables on every starter page: --bg --surface --ink --muted --line --accent --on-accent.\n"
            "# contrast: WCAG ratio against bg (on-accent: against accent). accent_as_text false = use the accent for\n"
            "# fills, rules and marks, not for small text.\n")
    (LIB / "schemes.yaml").write_text(head + yaml.safe_dump({"schemes": out}, sort_keys=False, width=110), encoding="utf-8")
    (LIB / "schemes.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    print(f"{len(out)} schemes")
    for p in problems:
        print("  contrast below target:", p)


if __name__ == "__main__":
    main()
