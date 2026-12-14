"""The caption styles in a real browser: every word keeps a visible space from the next, including while it is
highlighted (pop scales the word being said: "SCIENTISTSKNOW ABOUT" in the first video testing round).
python -m pytest tools/tests/test_video_overlay.py"""
import asyncio
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import video_edit as ve  # noqa: E402

try:
    import playwright  # noqa: F401
    HAS_BROWSER = True
except ImportError:
    HAS_BROWSER = False

WORDS = ["SCIENTISTS", "KNOW", "ABOUT", "SUPERMASSIVE", "HOLES"]
STYLES = ["pop", "karaoke", "highlight", "clean", "editorial"]
MIN_GAP = 0.15          # of the font size: a space a reader sees (a typeface's own space is 0.2-0.3 em)


def config(style, w, h):
    words = [{"id": f"w{i}", "text": t, "start": 0.5 + i * 0.4, "end": 0.5 + i * 0.4 + 0.35} for i, t in enumerate(WORDS)]
    return {"w": w, "h": h, "fps": 30, "duration": 3.0, "scheme": "", "fonts": "", "accent": "", "titles": [], "photos": [],
            "clear": [], "captions": {"style": style, "size": 1.0, "place": "auto", "emphasis": [],
                                      "groups": [{"start": 0.4, "end": 2.6, "words": words}]}}


GAPS = r"""(() => {
  const ws = [...document.querySelectorAll('.vc-group .vc-w')].filter(w => w.offsetParent);
  const fs = parseFloat(getComputedStyle(ws[0]).fontSize);
  const r = ws.map(w => w.getBoundingClientRect());
  const out = [];
  for (let i = 0; i + 1 < r.length; i++) if (Math.abs(r[i].top - r[i + 1].top) < r[i].height / 2)
    out.push((r[i + 1].left - r[i].right) / fs);
  return { fs, gaps: out };
})()"""


async def measure(tmp: Path, style: str, w: int, h: int) -> list[tuple[float, list[float]]]:
    import render_motion as rm
    from playwright.async_api import async_playwright
    page = tmp / f"_caps-{style}-{w}x{h}.html"
    page.write_text(ve.OVERLAY_PAGE.format(cfg=json.dumps(config(style, w, h))), encoding="utf-8")
    srv = rm.serve(tmp)
    try:
        async with async_playwright() as pw:
            b, pg, _, errors = await rm.open_film(pw, {"url": f"http://127.0.0.1:{srv.server_port}/film/{page.name}"}, 1.0)
            out = []
            # each word at the peak of its highlight (pop's scale lands 0.08 s in), and between words
            for i in range(len(WORDS)):
                t = 0.5 + i * 0.4 + 0.1
                await rm.seek(pg, t)
                out.append((t, (await pg.evaluate(GAPS))["gaps"]))
            await b.close()
            return out, errors
    finally:
        srv.shutdown()


@unittest.skipUnless(HAS_BROWSER, "needs playwright")
class CaptionSpaces(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="video-captions-test-"))

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_every_style_keeps_a_space_between_words(self):
        for style in STYLES:
            for w, h in ((1080, 1920), (1920, 1080)):
                with self.subTest(style=style, frame=f"{w}x{h}"):
                    res, errors = asyncio.run(measure(self.tmp, style, w, h))
                    self.assertEqual(errors, [])
                    for t, gaps in res:
                        self.assertTrue(gaps, f"{style}: no words side by side at {t:.2f} s")
                        self.assertGreaterEqual(min(gaps), MIN_GAP, f"{style} {w}x{h} at {t:.2f} s: gaps {gaps}")


if __name__ == "__main__":
    unittest.main()
