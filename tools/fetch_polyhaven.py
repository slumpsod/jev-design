"""Vendor a CC0 model or HDRI from Poly Haven into library/assets/ and record it in the manifest.

  python tools/fetch_polyhaven.py model medical_tape [--res 1k]
  python tools/fetch_polyhaven.py hdri studio_small_09 [--res 1k]

Poly Haven assets are CC0 (https://polyhaven.com/license): free to copy, change and ship, no credit needed
(we record the source anyway). Models land in library/assets/models/<id>/ as glTF + textures, HDRIs in
library/assets/hdri/<id>_<res>.hdr.
"""
import argparse
import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "library/assets"
UA = {"User-Agent": "jev-design-asset-fetch"}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read()


def add_to_manifest(kind, entry):
    path = ASSETS / kind / "manifest.json"
    items = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
    items = [e for e in items if e.get("dir") != entry.get("dir") and e.get("file") != entry.get("file")]
    items.append(entry)
    path.write_text(json.dumps(items, indent=1), encoding="utf-8")


def model(aid, res):
    files = json.loads(get(f"https://api.polyhaven.com/files/{aid}"))
    g = files["gltf"][res]["gltf"]
    out = ASSETS / "models" / aid
    out.mkdir(parents=True, exist_ok=True)
    name = g["url"].rsplit("/", 1)[1]
    total = 0
    (out / name).write_bytes(data := get(g["url"]))
    total += len(data)
    for rel, inc in g["include"].items():
        p = out / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data := get(inc["url"]))
        total += len(data)
    add_to_manifest("models", {"dir": f"models/{aid}", "gltf": f"models/{aid}/{name}",
                               "source": f"https://polyhaven.com/a/{aid}", "licence": "CC0", "bytes": total})
    print(f"models/{aid}/{name}  ({total} bytes)")


def hdri(aid, res):
    files = json.loads(get(f"https://api.polyhaven.com/files/{aid}"))
    f = files["hdri"][res]["hdr"]
    name = f"{aid}_{res}.hdr"
    (ASSETS / "hdri" / name).write_bytes(data := get(f["url"]))
    add_to_manifest("hdri", {"file": f"hdri/{name}", "source": f"https://polyhaven.com/a/{aid}",
                             "licence": "CC0", "bytes": len(data)})
    print(f"hdri/{name}  ({len(data)} bytes)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("kind", choices=["model", "hdri"])
    ap.add_argument("id")
    ap.add_argument("--res", default="1k")
    a = ap.parse_args()
    (model if a.kind == "model" else hdri)(a.id, a.res)
