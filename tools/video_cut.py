"""The decisions behind a video edit, as plain functions (no FFmpeg, no browser): tools/video_edit.py runs them.

  words_from_whisper(json)        whisper.cpp's full JSON -> words [{id, text, start, end, p}]
  clean_words(words, duration)    drop junk tokens and words made up over a silent tail
  compile_cuts(words, duration, remove=..., remove_words=..., fillers=..., silence=...)   -> kept [(start, end)]
  remap(kept, t) / remap_words(words, kept)   source time -> time in the edit (None where it was cut)
  caption_groups(words, energy)   words -> caption screens [{start, end, words}]
  speaker_cuts(levels, hop)       loudness per camera -> [(start, end, angle)] (a podcast cut to whoever talks)
  crop_path(centres, duration, src_w, crop_w)  face centres -> a steady crop that moves only when it must
  sync_offset(a, b, sr)           how far clip b's sound lags clip a's (cross-correlation)

The cut-list rules (merge, invert, drop kept bits under 0.2 s, pad silence cuts by 0.15 s, frame-exact times) and
the caption rules (2-3 / 3-5 / 4-6 words, breaks at 150 ms pauses and sentence ends, one screen at a time, the first
not before 0.1 s) follow HyperFrames' media and caption skills (Apache 2.0, HeyGen): see NOTICE.md and
docs/research/video-frameworks.md. This is our own implementation.
"""
from __future__ import annotations

import math
import re

MIN_KEEP = 0.2            # a kept piece shorter than this is dropped (a flash of a frame or two)
SILENCE_PAD = 0.15        # a silence cut leaves this much air either side of the words
FILLERS = ("um", "uh", "uhm", "umm", "uh-huh", "er", "erm", "ah", "hmm", "mm", "mhm", "eh")
JUNK = re.compile(r"^[\s♪♫♬♩�\-–—.,!?…]*$|^\[.*\]$|^\(.*\)$|^<\|.*\|>$")


# ---------------------------------------------------------------- words

def _bare(text: str) -> str:
    return re.sub(r"^[^\w]+|[^\w]+$", "", str(text).lower())


def words_from_whisper(data: dict, offset: float = 0.0, use_dtw: bool = False) -> list[dict]:
    """whisper.cpp `-ojf` JSON -> words. Its tokens are pieces of words: a token that starts with a space starts a new
    word, the rest join the word before ("Rem" "otion" "'s"). Times are the tokens' offsets (from the first token's
    start to the last one's end). whisper.cpp's DTW times (-dtw, t_dtw) were measured on 2026-12-13 to sit near each
    token's end, about 0.25 s late, so they are used only with use_dtw. p is the lowest token probability in the
    word: under about 0.4 the word is worth a look. Whisper stretches words over the pauses after them: trim them
    with trim_to_sound()."""
    words = []
    for seg in data.get("transcription", []):
        for tok in seg.get("tokens", []):
            text = tok.get("text", "")
            if text.startswith("[_") or text.startswith("<|"):
                continue
            off = tok.get("offsets") or {}
            a, b = off.get("from", 0) / 1000, off.get("to", 0) / 1000
            dtw = tok.get("t_dtw", -1)
            if use_dtw and dtw is not None and dtw >= 0:
                a = dtw / 100
            p = float(tok.get("p", 1.0))
            if text.startswith(" ") or not words or words[-1].get("_end_seg"):
                if not text.strip():
                    continue
                words.append({"text": text.strip(), "start": a, "end": max(a, b), "p": p})
            else:
                w = words[-1]
                w["text"] += text
                w["end"] = max(w["end"], b)
                w["p"] = min(w["p"], p)
        if words:
            words[-1]["_end_seg"] = True
    out = []
    for i, w in enumerate(words):
        nxt = words[i + 1]["start"] if i + 1 < len(words) else None
        end = w["end"] if nxt is None else min(w["end"], max(nxt, w["start"]))
        out.append({"text": w["text"], "start": round(w["start"] + offset, 3), "end": round(max(end, w["start"] + 0.02) + offset, 3),
                    "p": round(w["p"], 3)})
    for i, w in enumerate(out):
        w["id"] = f"w{i}"
    return out


def clean_words(words: list[dict], duration: float | None = None, tail_silence: float | None = None) -> tuple[list[dict], list[str]]:
    """Drop what isn't speech: music notes, bracketed noises ([Music], (laughs)), and words whisper makes up over a
    silent end ("Thank you." / a repeated line), i.e. words that start after tail_silence (where the last real sound
    stops). Ids are kept, so a dropped word leaves a gap in the numbering. Returns (words, notes)."""
    keep, notes, junk = [], [], 0
    for w in words:
        if JUNK.match(w["text"]):
            junk += 1
            continue
        if tail_silence is not None and w["start"] >= tail_silence:
            notes.append(f"dropped {w['id']} “{w['text']}” at {w['start']:.2f} s: after the sound ends ({tail_silence:.2f} s)")
            continue
        if duration and w["start"] >= duration:
            continue
        keep.append(w)
    if words and junk / len(words) > 0.2:
        notes.append(f"{junk} of {len(words)} tokens were music or noise: the transcript is probably wrong (music? "
                     "another language?): try a bigger model or give the words yourself")
    return keep, notes


def quiet_stretches(levels_db, hop: float, min_len: float = 0.25, below: float = 28.0, floor: float = -55.0) -> list[tuple[float, float]]:
    """Where a clip is quiet: windows (hop s each) more than `below` dB under its speech level (the 90th percentile of
    its loudness), or under `floor` dB, for at least min_len seconds. Measured on the sound, so it finds the pauses
    whisper hides inside its word times, and works on clips with no transcript."""
    import numpy as np
    x = np.asarray(levels_db, dtype=float)
    if not len(x):
        return []
    thr = max(floor, float(np.percentile(x, 90)) - below)
    quiet = x < thr
    out, i = [], 0
    while i < len(x):
        if quiet[i]:
            j = i
            while j < len(x) and quiet[j]:
                j += 1
            if (j - i) * hop >= min_len:
                out.append((round(i * hop, 3), round(j * hop, 3)))
            i = j
        else:
            i += 1
    return out


def trim_to_sound(words: list[dict], quiet: list[tuple[float, float]], keep: float = 0.08) -> list[dict]:
    """Pull each word's start and end in to the sound: a word that runs into (or out of) a quiet stretch stops where
    the quiet starts (or starts where it ends), keeping at least `keep` seconds of the word."""
    out = []
    for w in words:
        a, b = w["start"], w["end"]
        for q0, q1 in quiet:
            if q1 <= a or q0 >= b:
                continue
            if q0 <= a + keep and q1 < b - keep:        # quiet at the word's start: it starts after
                a = q1
            elif q0 > a + keep:                        # quiet after the word has started: it ends there
                b = min(b, q0)
        out.append(w | {"start": round(a, 3), "end": round(max(b, a + 0.04), 3)})
    return out


# ---------------------------------------------------------------- the cut list

def _clean(a: float, b: float) -> tuple[float, float]:
    a, b = float(a), float(b)
    if not (math.isfinite(a) and math.isfinite(b)):
        raise ValueError("a range needs two numbers")
    if b < a:
        raise ValueError(f"range ends ({b}) before it starts ({a})")
    return a, b


def parse_ranges(spec) -> list[tuple[float, float]]:
    """"12-15.5, 40.2-41" or [[12, 15.5], {"start": 40.2, "end": 41}] -> [(12, 15.5), (40.2, 41)]"""
    if spec in (None, "", False):
        return []
    if isinstance(spec, str):
        out = []
        for part in filter(None, (x.strip() for x in spec.split(","))):
            m = re.fullmatch(r"(\d*\.?\d+)\s*-\s*(\d*\.?\d+)", part)
            if not m:
                raise ValueError(f"not a time range: {part!r} (write 12.4-15)")
            out.append(_clean(m.group(1), m.group(2)))
        return out
    return [_clean(*(r if isinstance(r, (list, tuple)) else (r["start"], r["end"]))) for r in spec]


def word_index(words: list[dict]) -> dict[str, int]:
    return {w["id"]: i for i, w in enumerate(words)}


def word_ids(spec, words: list[dict], prefix: str = "") -> set[str]:
    """The ids in "w12-w18, w40" (a list works too) that belong to one clip: with a prefix ("talk:"), only the parts
    that carry it; without, only the parts that carry none. Unknown ids raise ValueError."""
    if spec in (None, "", False):
        return set()
    parts = spec.split(",") if isinstance(spec, str) else list(spec)
    idx, out = word_index(words), set()
    for part in parts:
        part = str(part).strip()
        if not part or (":" in part) != bool(prefix) or (prefix and not part.startswith(prefix)):
            continue
        part = part[len(prefix):]
        m = re.fullmatch(r"(w\d+)(?:\s*-\s*(w\d+))?", part)
        if not m:
            raise ValueError(f"not a word range: {part!r} (write w12-w18 or w40)")
        a, b = m.group(1), m.group(2) or m.group(1)
        if a not in idx or b not in idx:
            raise ValueError(f"no word {a if a not in idx else b} in this transcript")
        out.update(w["id"] for w in words[idx[a]:idx[b] + 1])
    return out


def parse_word_ranges(spec, words: list[dict], extra: list[dict] = ()) -> list[tuple[float, float]]:
    """"w12-w18, w40, u3" (word ids, inclusive; u ids: unheard speech, unheard_gaps) -> the time they take."""
    if spec in (None, "", False):
        return []
    parts = spec.split(",") if isinstance(spec, str) else list(spec)
    if extra:
        words = sorted([*words, *extra], key=lambda w: w["start"])
    idx, out = word_index(words), []
    for part in parts:
        part = str(part).strip()
        if not part:
            continue
        m = re.fullmatch(r"([wu]\d+)(?:\s*-\s*([wu]\d+))?", part)
        if not m:
            raise ValueError(f"not a word range: {part!r} (write w12-w18, w40 or u3)")
        a, b = m.group(1), m.group(2) or m.group(1)
        if a not in idx or b not in idx:
            raise ValueError(f"no word {a if a not in idx else b} in this transcript")
        i, j = idx[a], idx[b]
        if j < i:
            raise ValueError(f"{part}: the second word comes first")
        out.append((words[i]["start"], words[j]["end"]))
    return out


def filler_ranges(words: list[dict], fillers=True) -> list[tuple[float, float]]:
    """The fillers' own time. fillers: True for the usual ones (um, uh, er, ah, hmm...), or a list of your own."""
    if not fillers:
        return []
    fs = set(FILLERS if fillers is True else (_bare(f) for f in fillers))
    return [(w["start"], w["end"]) for w in words if _bare(w["text"]) in fs]


def repeat_ranges(words: list[dict], on=True) -> list[tuple[float, float]]:
    """Stutters: a word said twice in a row ("how, how", "and and", or a two-word run like "space station, space
    station"): the first saying is cut, from its start to the start of the second."""
    if not on:
        return []
    bare = [_bare(w["text"]) for w in words]
    out, i = [], 0
    while i < len(words) - 1:
        hit = 0
        for n in (2, 1):                      # the longer run first
            if i + 2 * n <= len(words) and all(bare[i + k] and bare[i + k] == bare[i + n + k] for k in range(n)) \
                    and words[i + n]["start"] - words[i + n - 1]["end"] < 1.0:
                hit = n
                break
        if hit:
            out.append((words[i]["start"], words[i + hit]["start"]))
            i += hit
        else:
            i += 1
    return out


def silence_ranges(words: list[dict], longer_than: float | None, start: float = 0.0, end: float | None = None,
                   pad: float = SILENCE_PAD) -> list[tuple[float, float]]:
    """Pauses between words longer than `longer_than` seconds, leaving `pad` of air each side. The stretch before
    the first word and after the last count too (from `start`, to `end`)."""
    if not longer_than:
        return []
    if longer_than <= 0:
        raise ValueError("silence must be a positive number of seconds")
    out = []
    edges = [(None, start)] + [(w["start"], w["end"]) for w in words] + [(end, None)]
    for (_, a_end), (b_start, _) in zip(edges, edges[1:]):
        if a_end is None or b_start is None:
            continue
        if b_start - a_end > longer_than:
            a, b = a_end + pad, b_start - pad
            if b > a:
                out.append((a, b))
    return out


def merge(ranges) -> list[tuple[float, float]]:
    out = []
    for a, b in sorted((round(a, 6), round(b, 6)) for a, b in ranges):
        if out and a <= out[-1][1]:
            out[-1] = (out[-1][0], max(out[-1][1], b))
        else:
            out.append((a, b))
    return out


def invert(removed, start: float, end: float) -> list[tuple[float, float]]:
    kept, cur = [], start
    for a, b in removed:
        if a > cur:
            kept.append((cur, a))
        cur = max(cur, b)
    if cur < end:
        kept.append((cur, end))
    return kept


def compile_cuts(words: list[dict], start: float, end: float, remove=None, remove_words=None, fillers=False,
                 silence=None, keep=None, min_keep: float = MIN_KEEP, quiet=None, repeats=False,
                 unheard: list[dict] = ()) -> list[tuple[float, float]]:
    """What stays of a clip's [start, end] once the cuts are made. keep (time ranges) is the other way round: only
    those. silence: cut pauses longer than this many seconds, from `quiet` (the clip's quiet stretches, measured on
    its sound) when given, else from the gaps between words. Ranges are clamped to the clip; kept pieces under
    min_keep are dropped. repeats: cut the first of a stuttered word or pair ("and, and")."""
    if keep:
        if remove or remove_words or fillers or silence or repeats:
            raise ValueError("keep can't be mixed with cuts: give one or the other")
        ranges = merge((max(start, a), min(end, b)) for a, b in parse_ranges(keep) if min(end, b) > max(start, a))
        return [(a, b) for a, b in ranges if round(b - a, 3) >= min_keep]
    inside = [w for w in words if w["end"] > start and w["start"] < end]
    if silence and quiet is not None:
        if silence <= 0:
            raise ValueError("silence must be a positive number of seconds")
        pauses = [(a + SILENCE_PAD, b - SILENCE_PAD) for a, b in quiet if b - a > silence and b - a > 2 * SILENCE_PAD]
        # a quiet stretch at the clip's very start or end is cut to its edge (no air needed before the first word)
        pauses = [(start if a - SILENCE_PAD <= start + 1e-3 else a, end if b + SILENCE_PAD >= end - 1e-3 else b) for a, b in pauses]
        # noisy sound (a room, a phone line) hides pauses from the meter: the gaps between words count too
        pauses += silence_ranges(inside, silence, start, end)
    else:
        pauses = silence_ranges(inside, silence, start, end)
    removed = (parse_ranges(remove) + parse_word_ranges(remove_words, words, unheard) + filler_ranges(inside, fillers) + pauses
               + repeat_ranges(inside, repeats))
    removed = merge((max(start, a), min(end, b)) for a, b in removed if min(end, b) > max(start, a))
    return [(round(a, 6), round(b, 6)) for a, b in invert(removed, start, end) if round(b - a, 3) >= min_keep]


def _spoken_len(text: str) -> int:
    """About how many letters a word takes to say: a number is said in words ("6,000" -> six thousand)."""
    bare = _bare(text)
    digits = sum(ch.isdigit() for ch in bare)
    return len(bare) - digits + 4 * digits


_SMALL = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen " \
         "seventeen eighteen nineteen".split()
_TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()
_BIG = [(10 ** 12, "trillion"), (10 ** 9, "billion"), (10 ** 6, "million"), (1000, "thousand"), (100, "hundred")]
_SAY = {"gonna": "going to", "wanna": "want to", "gotta": "got to", "kinda": "kind of", "'s": " is", "'re": " are",
        "'ll": " will", "'ve": " have", "n't": " not", "'m": " am", "'d": " would"}


def _number_words(n: int) -> list[str]:
    if n < 20:
        return [_SMALL[n]]
    if n < 100:
        return [_TENS[n // 10]] + (_number_words(n % 10) if n % 10 else [])
    for v, name in _BIG:
        if n >= v:
            return _number_words(n // v) + [name] + (_number_words(n % v) if n % v else [])
    return [str(n)]


def said_words(texts) -> list[str]:
    """Words as they are said, to compare two hearings of one stretch: contractions spelt out ("mission's gonna" ->
    "mission is going to"), numbers in words ("6,000" -> "six thousand"), no punctuation or case."""
    out = []
    for t in texts:
        t = t.lower().replace("’", "'")
        for a, b in _SAY.items():
            t = re.sub(rf"\b{a}\b" if a[0] != "'" and a != "n't" else re.escape(a) + r"\b", b, t)
        for tok in re.findall(r"[\w,.]+", t):
            num = tok.replace(",", "").rstrip(".")
            if num.isdigit() and len(num) < 16:
                out += _number_words(int(num))
            elif (b := _bare(tok)):
                out.append(b)
    return out


def doubtful_spans(words: list[dict], window: float = 20.0) -> list[dict]:
    """Stretches whisper may have made up (it fills a pause with a phrase it heard before, or squeezes in words no one
    said). Three signs, measured on a real case ("One light year is about 6,000 miles per second. Six trillion miles":
    the speaker said "about six trillion miles"):
      fast: three or more words said impossibly fast (4 words in 0.35 s; speech runs at 12-15 letters a second, this
            was over 40);
      echo: three or more words repeating a phrase from the last `window` s ("miles per second" 2 s earlier);
      unsure: whisper's own confidence under 0.6 on a word of it.
    A stretch is a candidate when it shows two of the three; transcribe() then hears each candidate again with a few
    seconds around it and keeps the doubt only where the two hearings disagree. Returns [{i, j (inclusive), why}]."""
    n = len(words)
    bare = [_bare(w["text"]) for w in words]
    fast = [False] * n
    for i in range(n - 2):                                    # runs of 3 words
        a, b = words[i]["start"], words[i + 2]["end"]
        letters = sum(_spoken_len(words[k]["text"]) for k in range(i, i + 3))
        if b - a > 0 and letters / (b - a) > 30 and letters >= 9:
            for k in range(i, i + 3):
                fast[k] = True
    echo = [False] * n
    for i in range(n - 2):
        tri = tuple(bare[i:i + 3])
        if not all(tri):
            continue
        for k in range(i - 1, -1, -1):
            if words[i]["start"] - words[k]["start"] > window:
                break
            if k + 3 <= i and tuple(bare[k:k + 3]) == tri:
                for m in range(i, i + 3):
                    echo[m] = True
                break
    unsure = [w.get("p", 1.0) < 0.6 for w in words]
    out, i = [], 0
    while i < n:
        if not (fast[i] or echo[i]):
            i += 1
            continue
        j = i
        while j + 1 < n and (fast[j + 1] or echo[j + 1]):
            j += 1
        why = []
        if any(fast[i:j + 1]):
            secs = words[j]["end"] - words[i]["start"]
            why.append(f"{j - i + 1} words in {secs:.2f} s")
        if any(echo[i:j + 1]):
            why.append("repeats a phrase said just before")
        if any(unsure[i:j + 1]):
            why.append("whisper was unsure")
        if len(why) >= 2:                  # one sign alone is common in real speech (whisper squeezes a segment's first words)
            out.append({"i": i, "j": j, "why": why})
        i = j + 1
    return out


def unheard_gaps(words: list[dict], levels, hop: float, start: float, end: float, below: float = 18.0,
                 min_loud: float = 0.4, edge: float = 0.08) -> list[dict]:
    """Speech whisper never wrote down ("and to view it" left out of an interview, so it couldn't be cut and leaked
    into the edit): stretches between transcribed words (and before the first, after the last, within [start, end])
    where the sound stays near the speech level (within `below` dB of its 90th percentile) for at least min_loud s.
    Returns [{id: "u0", start, end}] for the transcript to show and cuts to name."""
    import numpy as np
    lv = np.asarray(levels, dtype=float)
    if not len(lv):
        return []
    loud = lv > float(np.percentile(lv, 90)) - below
    edges = [start] + [x for w in words for x in (w["start"], w["end"])] + [end]
    out = []
    for a, b in zip(edges[0::2], edges[1::2]):             # (previous end, next start)
        a, b = max(a, start) + edge, min(b, end) - edge
        if b - a < min_loud:
            continue
        i0, i1 = int(math.ceil(a / hop)), int(b / hop)
        seg = loud[i0:i1]
        if seg.sum() * hop < min_loud:
            continue
        on = np.flatnonzero(seg)
        s, e = (i0 + on[0]) * hop - 0.05, (i0 + on[-1] + 1) * hop + 0.05
        out.append({"id": f"u{len(out)}", "start": round(max(a - edge, s), 3), "end": round(min(b + edge, e), 3)})
    return out


EDGE_REACH = 0.2         # a cut edge may move this far to land in the quiet between two words
EDGE_COST = 20.0          # dB per second moved: of two dips about as deep, the nearer wins
EDGE_GAIN = 3.0           # move only to a dip at least this much quieter than where the edge is
EDGE_GUARD = 0.06         # never closer than this to the inside of a kept word


def snap_edges(kept, words: list[dict], levels, hop: float, start: float, end: float,
               reach: float = EDGE_REACH) -> list[tuple[float, float]]:
    """Move each cut edge of `kept` to the quiet between words, measured on the sound (levels: dB every hop s from 0).

    Whisper times short words short: an "um" sounds before its start and after its end, and a word before a cut often
    ends after whisper says (the tail of "sky" was lost). So a cut at whisper's times lands in speech: the filler
    stays audible, the last word is clipped. Here each edge looks up to `reach` s either way for the quietest moment
    (smoothed over 30 ms, a little cost per second moved), never into a kept word's body nor past a neighbouring
    piece, and moves there when that is EDGE_GAIN dB quieter. An edge already in silence stays (its air is kept)."""
    import numpy as np
    lv = np.asarray(levels, dtype=float)
    if not len(lv) or not kept:
        return list(kept)
    sm = np.convolve(lv, np.ones(3) / 3, mode="same")
    quiet = float(np.percentile(lv, 90)) - 30.0

    def at(t):
        return float(sm[min(len(sm) - 1, max(0, int(round(t / hop))))])

    def best(t0, lo, hi):
        if hi - lo < hop or at(t0) < quiet:
            return t0
        ts = np.arange(lo, hi + 1e-9, hop)
        cost = np.array([at(t) + EDGE_COST * abs(t - t0) for t in ts])
        t = float(ts[int(np.argmin(cost))])
        return round(t, 3) if at(t) <= at(t0) - EDGE_GAIN else t0

    out = [list(k) for k in kept]
    for i, (a, b) in enumerate(kept):
        mine = [w for w in words if w["start"] >= a - 0.02 and w["end"] <= b + 0.02]
        prev_end = out[i - 1][1] if i else start      # already moved: the two pieces never overlap
        next_start = kept[i + 1][0] if i + 1 < len(kept) else end
        if a > start + 1e-3:                       # a cut before this piece: where the piece starts
            hi = min(a + reach, b - MIN_KEEP, (mine[0]["end"] - EDGE_GUARD) if mine else b)
            out[i][0] = best(a, max(a - reach, prev_end + 0.02, start), hi)
        if b < end - 1e-3:                         # a cut after it: where the piece ends
            lo = max(b - reach, out[i][0] + MIN_KEEP, (mine[-1]["start"] + EDGE_GUARD) if mine else a)
            out[i][1] = best(b, lo, min(b + reach, next_start - 0.02, end))
    return [(round(a, 6), round(b, 6)) for a, b in out if round(b - a, 3) >= MIN_KEEP]


def remap(kept, t: float, base: float = 0.0):
    """A source time -> its time in the edit (kept pieces played back to back from `base`), or None if it was cut."""
    pos = base
    for a, b in kept:
        if a <= t < b or (t == b and (a, b) == kept[-1]):
            return round(pos + t - a, 6)
        pos += b - a
    return None


def remap_words(words: list[dict], kept, base: float = 0.0, min_share: float = 0.5) -> list[dict]:
    """The words that survive the cut, timed in the edit. A word survives when at least min_share of it was kept;
    one that straddles a cut ends at the cut."""
    out = []
    for w in words:
        dur = max(1e-6, w["end"] - w["start"])
        kept_part = sum(max(0.0, min(b, w["end"]) - max(a, w["start"])) for a, b in kept)
        if kept_part / dur < min_share:
            continue
        s = remap(kept, max(w["start"], next((a for a, b in kept if b > w["start"]), w["start"])), base)
        # the word's end: the last kept moment of it
        e_src = min(w["end"], max(b for a, b in kept if a < w["end"]))
        e = remap(kept, e_src - 1e-6, base)
        if s is None or e is None:
            continue
        out.append(w | {"start": round(s, 3), "end": round(max(e + 1e-6, s + 0.02), 3), "src_start": w["start"]})
    return out


def frame_time(t: float, fps: float) -> str:
    """A time ffmpeg will read as the right frame: 6 decimals (3 can land a frame late at 30 fps)."""
    return f"{max(0.0, t):.6f}"


def splice_fades(dur: float, fade_in: bool, fade_out: bool, ramp: float = 0.03) -> str:
    """30 ms ramps that stop a click where two pieces of sound are joined (none at the edit's true start and end);
    shorter on a piece under four ramps long."""
    if dur <= 0.01 or not (fade_in or fade_out):
        return ""
    d = min(ramp, dur / 4)
    parts = []
    if fade_in:
        parts.append(f"afade=t=in:st=0:d={d:.3f}")
    if fade_out:
        parts.append(f"afade=t=out:st={max(0.0, dur - d):.6f}:d={d:.3f}")
    return ",".join(parts)


# ---------------------------------------------------------------- captions

ENERGY = {"high": (2, 3), "conversational": (3, 5), "calm": (4, 6)}
PAUSE_BREAK = 0.15
SENTENCE_END = re.compile(r"[.!?…]['\")\]]*$")
CLAUSE_END = re.compile(r"[,;:]['\")\]]*$")


def caption_groups(words: list[dict], energy: str = "conversational", max_chars: int | None = None,
                   first_at: float = 0.1, hold: float = 0.35) -> list[dict]:
    """Words (already timed in the edit) -> caption screens. A screen holds up to the energy's word count (high 2-3,
    conversational 3-5, calm 4-6) and breaks early at a sentence end, a pause of 150 ms or more, or max_chars; it
    breaks at a comma once it has the fewest words. Each screen shows from its first word's start (not before
    first_at) until the next screen starts or `hold` after its last word, whichever is first: one screen at a time."""
    lo, hi = ENERGY.get(energy, ENERGY["conversational"])
    groups, cur = [], []
    for i, w in enumerate(words):
        if cur:
            prev = cur[-1]
            chars = sum(len(x["text"]) + 1 for x in cur) + len(w["text"])
            if (len(cur) >= hi or SENTENCE_END.search(prev["text"]) or w["start"] - prev["end"] >= PAUSE_BREAK
                    or (max_chars and chars > max_chars) or (len(cur) >= lo and CLAUSE_END.search(prev["text"]))):
                groups.append(cur)
                cur = []
        cur.append(w)
    if cur:
        groups.append(cur)
    out = []
    for i, g in enumerate(groups):
        start = max(first_at, g[0]["start"])
        nxt = groups[i + 1][0]["start"] if i + 1 < len(groups) else None
        end = g[-1]["end"] + hold
        if nxt is not None:
            end = min(end, nxt)
        out.append({"start": round(start, 3), "end": round(max(end, start + 0.2), 3),
                    "words": [{k: x[k] for k in ("id", "text", "start", "end")} for x in g]})
    return out


# ---------------------------------------------------------------- podcast: cut to whoever is talking

def speaker_cuts(levels: list[list[float]], hop: float, min_shot: float = 2.0, switch_db: float = 4.0,
                 wide: int | None = None, both_db: float = 2.0, wide_after: float = 0.0) -> list[tuple[float, float, int]]:
    """levels[angle][i]: each camera's own microphone loudness (dB) over window i (hop seconds each). The loudest
    angle wins a window when it beats the rest by switch_db; a shot lasts at least min_shot. With a `wide` angle,
    stretches where two people are within both_db of each other (crosstalk, laughter) go wide, and so does any shot
    longer than wide_after seconds (0 = never), for a moment's relief. Returns [(start, end, angle)]."""
    n_ang = len(levels)
    if not n_ang:
        return []
    n = min(len(x) for x in levels)
    talk = [a for a in range(n_ang) if a != wide] or [0]
    want = []
    cur = talk[0]
    for i in range(n):
        lv = sorted(((levels[a][i], a) for a in talk), reverse=True)
        best, a = lv[0]
        second = lv[1][0] if len(lv) > 1 else -120.0
        if wide is not None and len(lv) > 1 and best - second < both_db and best > -45:
            want.append(wide)
            continue
        if a != cur and best - (levels[cur][i] if cur in talk else -120.0) >= switch_db:
            cur = a
        want.append(cur)
    # smooth: no shot shorter than min_shot (a short one joins the shot before it)
    shots = []
    for i, a in enumerate(want):
        if shots and shots[-1][2] == a:
            shots[-1][1] = i + 1
        else:
            shots.append([i, i + 1, a])
    min_n = max(1, round(min_shot / hop))

    def coalesce(xs):
        out = []
        for s in xs:
            if out and out[-1][2] == s[2]:
                out[-1][1] = s[1]
            else:
                out.append(list(s))
        return out
    shots = coalesce(shots)
    while len(shots) > 1:                 # the shortest too-short shot joins its neighbour, until none is too short
        short = [k for k, s in enumerate(shots) if s[1] - s[0] < min_n]
        if not short:
            break
        k = min(short, key=lambda k: shots[k][1] - shots[k][0])
        if k > 0:
            shots[k - 1][1] = shots[k][1]
        else:
            shots[k + 1][0] = shots[k][0]
        del shots[k]
        shots = coalesce(shots)
    out = [(round(a * hop, 3), round(b * hop, 3), ang) for a, b, ang in shots]
    if wide is not None and wide_after > 0:
        split = []
        for a, b, ang in out:
            if ang != wide and b - a > wide_after * 2:
                mid = a + wide_after
                split += [(a, round(mid, 3), ang), (round(mid, 3), round(mid + min_shot, 3), wide), (round(mid + min_shot, 3), b, ang)]
            else:
                split.append((a, b, ang))
        out = split
    return out


def sync_offset(a, b, sr: int, max_lag: float = 10.0) -> float:
    """Seconds clip b's sound starts after clip a's (positive: b started recording later, so b's time t is a's
    t + offset). Cross-correlates the two loudness envelopes (robust to different microphones)."""
    import numpy as np
    from scipy.signal import correlate

    def env(x):
        x = np.abs(np.asarray(x, dtype=np.float32))
        k = max(1, sr // 100)                      # 10 ms windows
        x = x[: len(x) // k * k].reshape(-1, k).mean(axis=1)
        x = np.log1p(x * 1000)
        return x - x.mean()
    ea, eb = env(a), env(b)
    c = correlate(ea, eb, mode="full", method="fft")
    lags = np.arange(-len(eb) + 1, len(ea))
    lim = int(max_lag * 100)
    sel = (lags >= -lim) & (lags <= lim)
    lag = lags[sel][int(np.argmax(c[sel]))]
    return round(float(lag) / 100, 3)


# ---------------------------------------------------------------- smart crop

def crop_path(centres: list[tuple[float, float | None]], duration: float, src_w: float, crop_w: float,
              cuts: list[float] = (), dead_zone: float = 0.12, settle: float = 0.6, default: float = 0.5) -> list[tuple[float, float]]:
    """Where a crop window crop_w wide sits over a src_w wide picture, over time: keyframes [(t, left x in px)].
    centres: (t, subject centre as a fraction of the width, or None when nothing was found). Like a camera operator:
    the crop holds still while the subject stays inside the middle dead_zone of it, and when the subject leaves, it
    eases to them over `settle` seconds; at a cut (a jump cut, a new shot) it jumps instead. Never past the edges."""
    if crop_w >= src_w:
        return [(0.0, 0.0)]
    lo, hi = 0.0, src_w - crop_w
    clamp = lambda x: min(hi, max(lo, x))
    known = [(t, c) for t, c in centres if c is not None]
    if not known:
        return [(0.0, round(clamp(default * src_w - crop_w / 2), 2))]
    # fill gaps with the last known centre; median-smooth over 5 samples
    filled, last = [], known[0][1]
    for t, c in centres:
        last = c if c is not None else last
        filled.append((t, last))
    xs = [c for _, c in filled]
    sm = [sorted(xs[max(0, i - 2): i + 3])[len(xs[max(0, i - 2): i + 3]) // 2] for i in range(len(xs))]
    cuts = sorted(cuts)
    keys = []
    pos = clamp(sm[0] * src_w - crop_w / 2)
    keys.append((0.0, pos))
    moving_until = -1.0
    ci = 0
    for (t, _), c in zip(filled, sm):
        target = clamp(c * src_w - crop_w / 2)
        crossed = False
        while ci < len(cuts) and cuts[ci] <= t:
            crossed = True
            cut_t = cuts[ci]
            ci += 1
        if crossed and abs(target - pos) > dead_zone * crop_w / 2:
            keys.append((round(cut_t - 1e-3, 3), pos))
            pos = target
            keys.append((round(cut_t, 3), pos))
            continue
        if t < moving_until:
            continue
        if abs((c * src_w) - (pos + crop_w / 2)) > dead_zone * crop_w:
            keys.append((round(t, 3), pos))
            pos = target
            keys.append((round(min(duration, t + settle), 3), pos))
            moving_until = t + settle
    keys.append((round(duration, 3), pos))
    # drop repeats
    out = []
    for t, x in keys:
        x = round(x, 2)
        if out and abs(out[-1][0] - t) < 1e-6:
            out[-1] = (t, x)
        elif len(out) >= 2 and out[-1][1] == x and out[-2][1] == x:
            out[-1] = (t, x)
        else:
            out.append((t, x))
    return out


def speaker_track(samples: list[list[dict]], step: float, hold: float = 1.0, switch: float = 1.6,
                  memory: float = 0.75) -> list[tuple[float, float | None, tuple | None]]:
    """Who to follow, from faces found every `step` s: samples[i] = [{x, y, w, h, m}] (x, y the face's centre and
    w, h its size, as fractions of the frame; m how much its mouth moved since the last sample, head movement taken
    out). With one face, that face. With several, the one whose mouth has moved most lately (an average over
    `memory` s): the speaker, not the biggest face. The choice changes only when another face's mouth moves `switch`
    times as much and the current one has been held `hold` s, so a nod or a laugh doesn't swing the crop.
    Returns [(t, x, (x0, y0, x1, y1))] per sample, None where there is no face."""
    tracks: list[dict] = []          # {x, y, last, score}
    decay = math.exp(-step / max(memory, step))
    out, cur, since, fresh = [], None, 0.0, None
    for i, faces in enumerate(samples):
        t = round(i * step, 3)
        for tr in tracks:
            tr["score"] *= decay
        seen = []
        for f in sorted(faces, key=lambda f: -f["w"] * f["h"]):
            near = [tr for tr in tracks if tr not in seen and abs(tr["x"] - f["x"]) < max(f["w"], 0.04) * 0.8
                    and abs(tr["y"] - f["y"]) < max(f["h"], 0.04) * 0.8]
            tr = min(near, key=lambda tr: abs(tr["x"] - f["x"])) if near else None
            if tr is None:
                tr = {"score": 0.0}
                tracks.append(tr)
            tr.update(x=f["x"], y=f["y"], w=f["w"], h=f["h"], last=i)
            tr["score"] += (1 - decay) * max(0.0, f.get("m", 0.0))
            seen.append(tr)
        tracks = [tr for tr in tracks if i - tr["last"] <= round(2.0 / step)]    # a face gone 2 s is forgotten
        if not seen:
            out.append((t, None, None))
            continue
        if cur not in seen:
            cur = max(seen, key=lambda tr: (tr["score"], tr["w"] * tr["h"]))
            since, fresh = t, len(out)              # a new shot: nobody has talked in it yet, so this is a guess
        elif len(seen) > 1 and t - since >= hold:
            best = max(seen, key=lambda tr: tr["score"])
            if best is not cur and best["score"] > switch * cur["score"] + 1e-3:
                cur, since = best, t
                # the guess at a shot's start proved wrong within its first moments: it was the talker all along
                # (the edit isn't live, so the crop can start on them)
                if fresh is not None and t - out[fresh][0] <= hold + memory:
                    box = (cur["x"] - cur["w"] / 2, cur["y"] - cur["h"] / 2, cur["x"] + cur["w"] / 2, cur["y"] + cur["h"] / 2)
                    for k in range(fresh, len(out)):
                        if out[k][1] is not None:
                            out[k] = (out[k][0], round(cur["x"], 4), tuple(round(v, 4) for v in box))
                fresh = None
        if fresh is not None and fresh < len(out) and t - out[fresh][0] > hold + memory:
            fresh = None                            # past the shot's first moments: the choice stands
        out.append((t, round(cur["x"], 4), tuple(round(v, 4) for v in (cur["x"] - cur["w"] / 2, cur["y"] - cur["h"] / 2,
                                                                         cur["x"] + cur["w"] / 2, cur["y"] + cur["h"] / 2))))
    return out


def piecewise_expr(keys: list[tuple[float, float]], var: str = "t") -> str:
    """Keyframes [(t, v)] -> an ffmpeg expression that holds and eases (smoothstep) between them."""
    if len(keys) == 1:
        return f"{keys[0][1]:.2f}"
    expr = f"{keys[-1][1]:.2f}"
    for (t0, v0), (t1, v1) in reversed(list(zip(keys, keys[1:]))):
        if abs(v1 - v0) < 0.01 or t1 - t0 < 1e-6:
            seg = f"{v0:.2f}"
        else:
            p = f"(({var}-{t0:.3f})/{t1 - t0:.3f})"
            seg = f"({v0:.2f}+({v1 - v0:.2f})*{p}*{p}*(3-2*{p}))"
        expr = f"if(lt({var},{t1:.3f}),{seg},{expr})"
    return f"if(lt({var},{keys[0][0]:.3f}),{keys[0][1]:.2f},{expr})"
