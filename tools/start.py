"""Start Pantheon: check that everything it needs is here, then run the app and open it in your browser.

  python tools/start.py              # check, start on http://127.0.0.1:8770/app/ and open the browser
  python tools/start.py --check      # only check (prints what is missing and how to get it)
  python tools/start.py --port 8775 --no-browser
  python tools/start.py --setup-video  # get whisper.cpp and its model for video editing (about 1.7 GB with a GPU)

Run it with the Python you installed requirements.txt into. See BETA.md for the whole setup.
"""
from __future__ import annotations

import argparse
import importlib.util
import os
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import local  # noqa: E402

PACKAGES = {"playwright": "playwright", "yaml": "PyYAML", "numpy": "numpy", "PIL": "Pillow", "cv2": "opencv-python-headless",
            "scipy": "scipy", "skimage": "scikit-image"}


def checks() -> list[tuple[bool, str, str]]:
    """(ok, what, how to fix) for each thing the app needs."""
    out = []
    ok = sys.version_info >= (3, 11)
    out.append((ok, f"Python {sys.version.split()[0]} ({sys.executable})", "use Python 3.11 or newer"))

    missing = [pip for mod, pip in PACKAGES.items() if importlib.util.find_spec(mod) is None]
    out.append((not missing, "Python packages" + (f": missing {', '.join(missing)}" if missing else ""),
                f'"{sys.executable}" -m pip install -r requirements.txt'))

    browser = False
    if importlib.util.find_spec("playwright"):
        code = ("import pathlib; from playwright.sync_api import sync_playwright\n"
                "with sync_playwright() as pw: print(pathlib.Path(pw.chromium.executable_path).exists())")
        try:     # in a child process: playwright prints shutdown noise on some Pythons
            r = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, timeout=120)
            browser = r.stdout.strip().endswith("True")
        except Exception:  # noqa: BLE001
            browser = False
    out.append((browser, "Playwright's Chromium (Jev checks the sites it builds with it)",
                f'"{sys.executable}" -m playwright install chromium'))

    ff = shutil.which("ffmpeg")
    out.append((bool(ff), f"ffmpeg ({ff or 'not on PATH'}): films, grading and sound",
                "install ffmpeg and put it on PATH (Windows: winget install Gyan.FFmpeg)"))

    repo = local.harness_repo()
    out.append((bool(repo and local._is_harness(repo)), f"Paragon checkout ({repo or 'not found'})",
                "clone jev-harness next to this folder, or set JEVH_HOME_REPO to its folder"))
    exe = local.jevh_exe()
    good = False
    if exe:
        try:
            r = subprocess.run([str(exe), "--help"], capture_output=True, text=True, timeout=120)
            good = all(f in r.stdout for f in ("--project", "--as", "--tier", "-c"))
        except Exception:  # noqa: BLE001
            good = False
    out.append((good, f"jevh command ({exe or 'not found'})",
                "install the harness (its README), then `paragon update` so it has --project; or set JEVH_EXE"))
    if repo:
        persona = any((d / "front_end_designer.yaml").is_file()
                      for d in (repo / "personas", Path(os.environ.get("JEVH_HOME", Path.home() / ".jevh")) / "personas"))
        out.append((persona, "the harness's front_end_designer persona (it builds the sites)", "run `paragon update`"))
    return out


def video_checks() -> list[tuple[bool, str, str]]:
    """Video editing's extra tools (tools/video_setup.py). Optional: the rest of the app works without them."""
    try:
        import video_setup
        return video_setup.status()
    except Exception as e:  # noqa: BLE001
        return [(False, f"video editing tools ({e})", f'"{sys.executable}" -m pip install -r requirements.txt')]


def setup_video(ask: bool) -> None:
    """First run: offer to fetch whisper.cpp and its model (a download, so only with a yes, or --setup-video)."""
    import video_setup
    missing = [w for ok, w, _ in video_setup.status() if not ok and ("whisper" in w or "face" in w)]
    if not missing:
        return
    if ask:
        if not sys.stdin.isatty():
            return
        size = video_setup.MODEL_INFO[video_setup.model_name()][0]
        a = input(f"\nVideo editing transcribes speech with whisper.cpp. Download it and its model now (about {size + 50} MB)? [y/N] ")
        if a.strip().lower() not in ("y", "yes"):
            print("  skipped: run `python tools/start.py --setup-video` later")
            return
    video_setup.install_whisper()
    video_setup.install_model()
    video_setup.install_face_model()


def report(results) -> bool:
    for ok, what, fix in results:
        print(("  ok    " if ok else "  MISSING ") + what)
        if not ok:
            print("          fix: " + fix)
    return all(ok for ok, _, _ in results)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=8770)
    ap.add_argument("--check", action="store_true", help="only check what is installed")
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--anyway", action="store_true", help="start even if a check fails")
    ap.add_argument("--setup-video", action="store_true", help="download whisper.cpp and its model for video editing, then stop")
    a = ap.parse_args(argv)

    if a.setup_video:
        setup_video(ask=False)
        report(video_checks())
        return
    print("Pantheon: checking what it needs\n")
    ready = report(checks())
    print("\nVideo editing (optional)")
    report(video_checks())
    if a.check:
        sys.exit(0 if ready else 1)
    if not ready and not a.anyway:
        sys.exit("\nFix the MISSING lines above, then run this again (or --anyway to start without them).")

    try:
        setup_video(ask=True)
    except (Exception, SystemExit) as e:  # noqa: BLE001 - never stops the app from starting
        print(f"  video setup failed: {e}")
    url = f"http://127.0.0.1:{a.port}/app/"
    print(f"\nStarting Pantheon at {url}  (Ctrl+C stops it)\n")
    if not a.no_browser:
        def open_when_up():
            for _ in range(60):
                try:
                    urllib.request.urlopen(f"http://127.0.0.1:{a.port}/api/me", timeout=2)
                    webbrowser.open(url)
                    return
                except Exception:  # noqa: BLE001
                    time.sleep(0.5)
        threading.Thread(target=open_when_up, daemon=True).start()
    try:
        subprocess.run([sys.executable, str(ROOT / "tools/gallery_server.py"), "--port", str(a.port)], cwd=ROOT)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
