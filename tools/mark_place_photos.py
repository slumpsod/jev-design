"""Mark photos in the catalogue that show a particular place or carry words: skylines, streets, landmarks, named
places, signs, shop fronts, painted names. photos({strict: true}) leaves them out, so a site about one town never gets
another town's street, while generic subjects (a cup, a desk, a boat, a beach) stay usable.

  python tools/mark_place_photos.py [--dry]      # rewrites library/assets/photos/catalog.json ("place": true)

The catalogue's tags come from a vision model; this reads them, so it misses what the tagger didn't name. Re-run
after tag_photos.py adds photos.
"""
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CAT = ROOT / "library/assets/photos/catalog.json"

# words that tie a photo to one place, or put readable words in it
PLACE = re.compile(r"\b(skyline|skyscrapers?|cityscape|downtown|landmark|monument|cathedral|basilica|temple|mosque|palace|castle|"
                   r"tower|bridge|street|streets|avenue|alley|alleyway|road sign|street sign|signs?|signage|lettering|text|"
                   r"neon|graffiti|mural|billboard|storefront|shop ?front|shop sign|facade|façade|town|village|city|"
                   r"harbou?r town|canal houses|rooftops|plaza|square|metro|subway|tram|tuk-tuk|taxi|bus stop|stamp|"
                   r"flag|license plate|number plate|map)\b", re.I)
# named places and peoples' places the tagger wrote out
NAMED = re.compile(r"\b(london|paris|new york|manhattan|brooklyn|tokyo|kyoto|venice|rome|lisbon|porto|amsterdam|berlin|prague|"
                   r"barcelona|madrid|san francisco|golden gate|chicago|seattle|hong kong|singapore|dubai|istanbul|"
                   r"st\.? paul'?s|big ben|eiffel|thai|cuban|chinese|japanese|dutch|venetian|parisian|italian|greek|"
                   r"oxford|cambridge|edinburgh|dublin|sydney|vancouver|toronto|cuba|thailand|china|japan|india)\b", re.I)
# architecture that doesn't say where it is: kept generic
GENERIC_ARCH = re.compile(r"\b(stair(case|s)?|spiral|ceiling|interior|window|doorway|arch|column|pattern|geometric|abstract|"
                          r"concrete texture|brick texture|wall texture|detail|close-up|underside)\b", re.I)


def is_place(p):
    words = f"{p.get('subject', '')} | {' '.join(p.get('tags', []))}"
    if NAMED.search(words):
        return True
    if p.get("category") == "city":
        return True
    if PLACE.search(words):
        # a building detail, a staircase or a pattern doesn't say where it is
        return not (p.get("category") == "architecture" and GENERIC_ARCH.search(p.get("subject", "")) and not
                    re.search(r"skyline|street|landmark|sign|lettering|text|named", words, re.I))
    return False


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry", action="store_true", help="list what would be marked, change nothing")
    a = ap.parse_args(argv)
    cat = json.loads(CAT.read_text(encoding="utf-8"))
    n = 0
    for p in cat:
        place = is_place(p)
        n += place
        if a.dry:
            if place:
                print(f"{p['id']:>5}  {p.get('category', ''):12}  {p.get('subject', '')}")
            continue
        if place:
            p["place"] = True
        else:
            p.pop("place", None)
    if not a.dry:
        CAT.write_text(json.dumps(cat, indent=0), encoding="utf-8")
    print(f"{n} of {len(cat)} photos show a particular place or carry words")


if __name__ == "__main__":
    main()
