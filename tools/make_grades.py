"""The looks library: library/grades/<id>.cube (+ a before/after preview and GRADES.md), each made from an ffmpeg
colour filter chain written here (our own looks: no third-party LUTs).

  python tools/make_grades.py

Use a look on a film (Film.create({ grade: "warm-film" }) or render_motion.py --grade warm-film), a video
(tools/grade.py video library/grades/warm-film.cube in.mp4 --out out.mp4) or a picture (tools/grade.py apply ...).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import grade as G  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "library/grades"

LOOKS = {
    "teal-orange": ("selectivecolor=correction_method=relative:reds='-0.12 0.04 0.18 0':yellows='-0.15 0.1 0.08 0'"
                    ":greens='0.3 0 -0.15 0':cyans='0.25 0 -0.25 0':blues='0.3 -0.12 -0.2 0':neutrals='0.06 0 -0.05 0',"
                    "eq=saturation=1.1:contrast=1.06",
                    "The blockbuster look: skin and warm colours pushed orange, sky, water and shadows pushed teal.",
                    "Action, travel, sport, bold brand films."),
    "warm-film": ("colortemperature=temperature=4600:mix=0.6,curves=master='0/0.06 0.25/0.24 0.75/0.78 1/0.94',eq=saturation=0.92",
                  "Warm, soft film: lifted blacks, rolled-off highlights, a little less colour.", "Food, craft, hospitality, lifestyle."),
    "golden-hour": ("colorbalance=rm=0.06:gm=0.02:bm=-0.08:rh=0.1:gh=0.04:bh=-0.1,eq=saturation=1.12,curves=master='0/0.02 0.5/0.53 1/1'",
                    "Late-afternoon sun: warm, glowing highlights and midtones.", "Outdoor, property, travel, anything sunny."),
    "cool-night": ("colortemperature=temperature=9000:mix=0.7,eq=brightness=-0.05:saturation=0.8:contrast=1.08",
                   "Blue, darker and quieter.", "Night scenes, tech, calm or moody films."),
    "bleach-bypass": ("hue=s=0.5,curves=preset=strong_contrast",
                      "Silvery and harsh: little colour, hard contrast.", "War, industry, gritty drama, sport grit."),
    "faded-matte": ("curves=master='0/0.12 0.5/0.5 1/0.9':g='0/0.03 1/1':b='0/0.06 1/0.97',eq=saturation=0.85",
                    "Matte and faded: grey blacks with a cool cast, soft whites.", "Fashion, editorial, indie, nostalgia."),
    "vintage": ("curves=preset=vintage", "Old print: faded, magenta-warm, low contrast.", "Retro, archive, heritage brands."),
    "cross-process": ("curves=preset=cross_process", "Cross-processed film: yellow-green highlights, blue shadows, punchy.",
                      "Music, youth culture, experimental."),
    "punchy": ("eq=contrast=1.15:saturation=1.35:gamma=0.97", "Vivid and contrasty, made for phones.", "Social clips, product colour, kids."),
    "clean-commercial": ("eq=contrast=1.06:saturation=1.06,colortemperature=temperature=7400:mix=0.35",
                         "Neutral and crisp: a touch more contrast and colour, slightly cool whites.", "Corporate, SaaS, product demos."),
    "mono-contrast": ("hue=s=0,curves=preset=medium_contrast", "Black and white with firm contrast.", "Portraits, architecture, documentary."),
    "sepia": ("hue=s=0,colorchannelmixer=rr=0.393:rg=0.769:rb=0.189:gr=0.349:gg=0.686:gb=0.168:br=0.272:bg=0.534:bb=0.131",
              "Brown-toned old photograph.", "History, archive moments (sparingly)."),
}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    sample = ROOT / "library/grades/_sample.jpg"
    lines = ["# Looks (colour grades)", "", "Written by `tools/make_grades.py`: don't edit by hand. Each look is a 33-point 3D LUT "
             "(.cube). On a film: `Film.create({ scheme, grade: \"warm-film\" })` (the renderer grades the video as it encodes; "
             "the browser preview stays ungraded). A video: `python tools/grade.py video library/grades/<id>.cube in.mp4 --out out.mp4`. "
             "A picture: `python tools/grade.py apply ...`. A client's own look from their before/after stills: "
             "`python tools/grade.py fit before.jpg after.jpg --out workspace/<project>/look.cube`.", ""]
    for gid, (chain, what, when) in LOOKS.items():
        lut = G.from_ffmpeg(chain)
        G.write_cube(lut, OUT / f"{gid}.cube", gid)
        words = G.describe(lut)["words"]
        if sample.exists():
            import numpy as np
            b = G.load(sample, 640)
            G.save(np.concatenate([b, G.apply(lut, b)], 1), OUT / f"{gid}.jpg")
        lines += [f"## {gid}", "", what, "", f"**Use for:** {when}  ", f"**In numbers:** {words}  ",
                  f"**Preview:** `{gid}.jpg` (left as shot, right graded)", ""]
        print(f"{gid}: {words}")
    (OUT / "GRADES.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    main()
