"""Screenshot each starter (library/starters/<id>/index.html) for its gallery card: thumb.png, 1280x800 scaled
to 640x400, clean (no switcher, no slot labels), in its default scheme.

  python tools/starter_thumbs.py [id ...]
"""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_demo as cd  # noqa: E402
from playwright.async_api import async_playwright  # noqa: E402

STARTERS = cd.LIB / "starters"


async def shoot(ids):
    async with async_playwright() as p:
        b = await p.chromium.launch(args=cd.GPU_ARGS)
        for sid in ids:
            pg = await b.new_page(viewport={"width": 1280, "height": 800}, device_scale_factor=0.5)
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
            await pg.goto(f"http://127.0.0.1:{cd.PORT}/starters/{sid}/index.html?clean=1&slots=0", wait_until="networkidle")
            try:
                await pg.wait_for_function("window.__demoReady === true", timeout=10000)
            except Exception:
                errs.append("never ready")
            await pg.wait_for_timeout(700)
            await pg.screenshot(path=str(STARTERS / sid / "thumb.png"))
            print(sid, "thumb.png", *errs)
            await pg.close()
        await b.close()


def main():
    ids = sys.argv[1:] or sorted(p.parent.name for p in STARTERS.glob("*/starter.yaml"))
    cd.serve()
    asyncio.run(shoot(ids))


if __name__ == "__main__":
    main()
