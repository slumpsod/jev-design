"""Tag the picsum (Unsplash) photo list with the second worker's vision, so demos can ask for photos by subject/mood.

  python tools/tag_photos.py [--limit N] [--until HH:MM]

Reads library/assets/photos/picsum-list.json, looks at a 320px thumbnail of each photo with SenseNova (the 4080),
and appends to library/assets/photos/catalog.json: id, author, unsplash link, orientation, subject, tags, mood,
colours, use. Resumable. Waits while SenseNova is busy with something else. Photos are never stored: the kit loads
them from picsum.photos (Unsplash licence: free to use, credit appreciated - the catalog keeps the author).
"""
import argparse
import base64
import json
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from ask_harness import WORKERS, _processing  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
P = ROOT / "library/assets/photos"
URL = WORKERS["sensenova"]["slots"]

ASK = """Tag this photo for a web designer's image library. Reply with JSON only, no prose:
{"subject": "<3-6 words: what it shows>", "category": "<one of: people, portrait, nature, landscape, city, architecture,
interior, object, product, food, animal, texture, abstract, vehicle, tech, fashion, water, sky>", "tags": ["<5-8 single
words>"], "mood": "<1-2 words>", "colours": ["#hex", "#hex", "#hex"], "tone": "<light|dark|mid>",
"use": ["<from: hero, background, card, gallery, texture, portrait-slot>"]}"""


def call(img_b64):
    body = {"model": "sensenova-loop-9b", "max_tokens": 900, "temperature": 0.2,
            "messages": [{"role": "user", "content": [
                {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + img_b64}},
                {"type": "text", "text": ASK}]}]}
    req = urllib.request.Request(URL + "/v1/chat/completions", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json"})
    r = json.loads(urllib.request.urlopen(req, timeout=180).read())
    m = r["choices"][0]["message"]
    txt = m.get("content") or ""
    if "????????" in (m.get("reasoning_content") or "") + txt:
        raise SystemExit("SenseNova is producing '????' garbage: its server needs a restart (seen 2026-12-01)")
    s, e = txt.find("{"), txt.rfind("}")
    return json.loads(txt[s:e + 1])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--until", default="")
    a = ap.parse_args()
    photos = json.loads((P / "picsum-list.json").read_text())
    cat_f = P / "catalog.json"
    cat = json.loads(cat_f.read_text()) if cat_f.exists() else []
    done = {c["id"] for c in cat}
    n = 0
    for p in photos:
        if p["id"] in done:
            continue
        if a.limit and n >= a.limit:
            break
        if a.until and time.strftime("%H:%M") >= a.until:
            print(f"past {a.until}: stopping"); break
        while _processing("sensenova"):
            time.sleep(15)
        try:
            th = urllib.request.urlopen(f"https://picsum.photos/id/{p['id']}/320/213", timeout=30).read()
            t = call(base64.b64encode(th).decode())
        except SystemExit:
            cat_f.write_text(json.dumps(cat, indent=0))
            raise
        except Exception as e:
            print(f"{p['id']}: skipped ({str(e)[:80]})", flush=True)
            continue
        cat.append({"id": p["id"], "author": p["author"], "unsplash": p["unsplash"],
                    "orientation": "landscape" if p["w"] > p["h"] * 1.1 else "portrait" if p["h"] > p["w"] * 1.1 else "square",
                    "ratio": round(p["w"] / p["h"], 3), **t})
        n += 1
        if n % 10 == 0:
            cat_f.write_text(json.dumps(cat, indent=0))
            print(f"{len(cat)} tagged (last: {p['id']} {t.get('subject')})", flush=True)
    cat_f.write_text(json.dumps(cat, indent=0))
    print(f"done: {len(cat)} photos in the catalog")


if __name__ == "__main__":
    main()
