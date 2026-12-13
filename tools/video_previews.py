"""The Video page's catalogue (library/video/video.json) and a short preview of each caption style.

    python tools/video_previews.py SOURCE_CLIP [--from 41.5 --to 51]   # renders library/video/styles/<style>.mp4

The previews were made from a public-domain NASA clip ("Astronauts Koch and Meir React to International Space Station
Mission Updates", 2019, NASA Johnson, Wikimedia Commons), imported with `video_edit.py import <link>`. The clip
itself is not kept in the repo; only the few seconds each preview shows.
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import video_edit as ve  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "library/video"

# Kept in step with STYLES in library/video/overlay.js
CAPTION_STYLES = [
    {"id": "karaoke", "what": "Sentence case on a soft plate; words light up as they are said.",
     "when": "Talking heads, interviews, tutorials: the safe default."},
    {"id": "pop", "what": "Bold capitals, 2-3 words a screen; the word being said jumps up in the accent colour.",
     "when": "Social clips, hype, product drops: high energy."},
    {"id": "highlight", "what": "Bold capitals; a block of accent colour sweeps behind the word being said.",
     "when": "TikTok and Reels, lists, punchy advice."},
    {"id": "clean", "what": "Plain subtitles on a plate sized to the text, no motion.",
     "when": "Long talks, interviews, anything meant to be read quietly; accessibility."},
    {"id": "editorial", "what": "Display type, a calm fade up; emphasis words in the accent colour, italic.",
     "when": "Documentary, stories, brand films with a voice."},
]
TIDY = [{"id": "off", "what": "Keep every word and pause."},
        {"id": "gentle", "what": "Fillers and stutters out, pauses over 1 s cut."},
        {"id": "normal", "what": "Fillers and stutters out, pauses over 0.6 s cut."},
        {"id": "tight", "what": "Fillers and stutters out, pauses over 0.35 s cut: fast, social pace."}]
SOURCE = {"title": "Astronauts Koch and Meir React to International Space Station Mission Updates",
          "by": "NASA Johnson Space Center (2019)", "licence": "Public domain (a work of NASA)",
          "url": "https://commons.wikimedia.org/wiki/File:Astronauts_Koch_and_Meir_React_to_International_Space_Station_Mission_Updates.webm"}


def catalogue(styles_with_clips=()):
    have = set(styles_with_clips) or {s["id"] for s in CAPTION_STYLES if (OUT / "styles" / f"{s['id']}.mp4").exists()}
    return {"styles": [s | ({"clip": f"video/styles/{s['id']}.mp4", "poster": f"video/styles/{s['id']}.jpg"} if s["id"] in have else {})
                       for s in CAPTION_STYLES],
            "formats": [{"id": k, "w": w, "h": h} for k, (w, h) in ve.FORMATS.items()], "tidy": TIDY,
            "preview_source": SOURCE}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source", nargs="?", help="the clip to make previews from (skip: only rewrite video.json)")
    ap.add_argument("--from", dest="frm", type=float, default=41.5)
    ap.add_argument("--to", type=float, default=51.0)
    ap.add_argument("--work", default=str(ROOT / "workspace/video-previews"))
    a = ap.parse_args(argv)
    made = []
    if a.source:
        (OUT / "styles").mkdir(parents=True, exist_ok=True)
        p = ve.Project(a.work)
        p.new()
        src = p.assets / Path(a.source).name
        if not src.exists():
            shutil.copy2(a.source, src)
        if not p.words(src):
            ve.transcribe(p, src)
        for s in CAPTION_STYLES:
            p.edit_file.write_text(json.dumps({"clips": [{"src": f"assets/{src.name}", "in": a.frm, "out": a.to}],
                                               "fillers": True, "repeats": True, "silence": 0.6,
                                               "captions": {"style": s["id"]}, "formats": ["9:16"]}), encoding="utf-8")
            r = ve.render(p, ["9:16"], draft=True)
            f = Path(r["outputs"][0]["file"])
            ve.run(["ffmpeg", "-y", "-v", "error", "-i", str(f), "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "30",
                    "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(OUT / "styles" / f"{s['id']}.mp4")])
            ve.run(["ffmpeg", "-y", "-v", "error", "-ss", "2.2", "-i", str(f), "-frames:v", "1", "-q:v", "4",
                    str(OUT / "styles" / f"{s['id']}.jpg")])
            made.append(s["id"])
            print(f"{s['id']}: library/video/styles/{s['id']}.mp4")
    (OUT / "video.json").write_text(json.dumps(catalogue(made), indent=1) + "\n", encoding="utf-8")
    print("wrote library/video/video.json")


if __name__ == "__main__":
    main()
