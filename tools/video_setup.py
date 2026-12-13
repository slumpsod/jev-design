"""What video editing needs beyond the rest of Pantheon: whisper.cpp (speech to words with timings) and yt-dlp (a
clip from a link). FFmpeg is already needed by films.

    python tools/video_setup.py              # what is here and what is missing
    python tools/video_setup.py --install    # get whisper.cpp and its model (asks nothing; a few hundred MB to 1.6 GB)

whisper.cpp goes in a cache shared by every checkout (~/.cache/pantheon/whisper, or JEVD_WHISPER_HOME):
  - Windows x64: the official release build, CUDA 12 when an NVIDIA card is present, else the CPU build;
  - macOS: `whisper-cli` from Homebrew (`brew install whisper-cpp`, Metal) if it is on PATH, else built from source;
  - Linux: built from source with cmake (CUDA when nvcc is found), or `whisper-cli` already on PATH.
JEVD_WHISPER_CLI points at a whisper-cli you built yourself; JEVD_WHISPER_MODEL picks the model (default
large-v3-turbo with a GPU, base on the CPU; models are the ggml files from huggingface.co/ggerganov/whisper.cpp).

GPU: transcription runs on GPU index 0 (JEVD_WHISPER_GPU), counted in PCI bus order like nvidia-smi, so it never
lands on the card a local model is using. Licences: whisper.cpp is MIT, yt-dlp is the Unlicense.
"""
from __future__ import annotations

import json
import os
import platform
import shutil
import subprocess
import sys
import tarfile
import urllib.request
import zipfile
from pathlib import Path

WHISPER_BUILD = "b5907"                    # a whisper.cpp release build with Windows binaries (2026-11-20)
WHISPER_TAG = "v1.9.6"                     # the source tag for a build from source
RELEASES = "https://github.com/ggml-org/whisper.cpp/releases/download"
MODELS = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main"
# (model, size MB, DTW preset for word timing)
MODEL_INFO = {"tiny": (75, "tiny"), "tiny.en": (75, "tiny.en"), "base": (142, "base"), "base.en": (142, "base.en"),
              "small": (466, "small"), "small.en": (466, "small.en"), "medium": (1500, "medium"),
              "medium.en": (1500, "medium.en"), "large-v3": (2900, "large.v3"), "large-v3-turbo": (1600, "large.v3.turbo")}


def home() -> Path:
    return Path(os.environ.get("JEVD_WHISPER_HOME") or Path.home() / ".cache" / "pantheon" / "whisper")


# The face finder for the 9:16 smart crop: OpenCV 4 has Haar cascades built in; OpenCV 5 dropped them for YuNet,
# a small ONNX model from OpenCV's model zoo (MIT licence).
YUNET_URL = "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx"


def yunet_path() -> Path:
    return home().parent / "face_detection_yunet_2023mar.onnx"


def face_finder_ok() -> bool:
    try:
        import cv2
    except ImportError:
        return False
    return hasattr(cv2, "CascadeClassifier") or yunet_path().exists()


def install_face_model(say=print) -> Path | None:
    import cv2
    if hasattr(cv2, "CascadeClassifier"):
        return None
    if not yunet_path().exists():
        say("  the face finder for smart crops (YuNet, 230 KB)")
        _download(YUNET_URL, yunet_path(), say)
    return yunet_path()


def has_nvidia() -> bool:
    smi = shutil.which("nvidia-smi")
    if not smi:
        return False
    try:
        return subprocess.run([smi, "-L"], capture_output=True, timeout=20).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def model_name() -> str:
    return os.environ.get("JEVD_WHISPER_MODEL") or ("large-v3-turbo" if has_nvidia() or sys.platform == "darwin" else "base")


def model_path(name: str | None = None) -> Path:
    return home() / "models" / f"ggml-{name or model_name()}.bin"


def _exe(name: str) -> str:
    return name + (".exe" if os.name == "nt" else "")


def whisper_cli() -> Path | None:
    """The whisper-cli to run, or None."""
    env = os.environ.get("JEVD_WHISPER_CLI")
    if env and Path(env).is_file():
        return Path(env)
    for p in sorted(home().glob(f"*/**/{_exe('whisper-cli')}")):
        return p
    found = shutil.which("whisper-cli") or shutil.which("whisper-cpp")
    return Path(found) if found else None


def gpu_env(gpu: int | None = None) -> dict:
    """The environment for a GPU program: only GPU `gpu` (default 0, the 4080) visible, in nvidia-smi's order."""
    g = str(os.environ.get("JEVD_WHISPER_GPU", 0) if gpu is None else gpu)
    return os.environ | {"CUDA_DEVICE_ORDER": "PCI_BUS_ID", "CUDA_VISIBLE_DEVICES": g}


def ytdlp_ok() -> bool:
    import importlib.util
    return importlib.util.find_spec("yt_dlp") is not None


def status() -> list[tuple[bool, str, str]]:
    """(ok, what, how to fix) for the video tools, in the shape tools/start.py prints."""
    cli = whisper_cli()
    m = model_path()
    py = f'"{sys.executable}"'
    return [
        (bool(shutil.which("ffmpeg")) and bool(shutil.which("ffprobe")), "ffmpeg and ffprobe (video editing cuts, crops and mixes with them)",
         "install ffmpeg and put it on PATH (Windows: winget install Gyan.FFmpeg)"),
        (cli is not None, f"whisper.cpp ({cli or 'not installed'}): transcribes video for word cuts and captions",
         f"{py} tools/video_setup.py --install"),
        (m.exists(), f"whisper model {m.name} ({'here' if m.exists() else 'not downloaded'})", f"{py} tools/video_setup.py --install"),
        (ytdlp_ok(), "yt-dlp (imports a clip from a link)", f"{py} -m pip install -r requirements.txt"),
        (face_finder_ok(), "a face finder for the 9:16 smart crop (OpenCV)", f"{py} tools/video_setup.py --install"),
    ]


def _download(url: str, dest: Path, say=print):
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(dest.name + ".part")
    say(f"  downloading {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "pantheon-setup"})
    with urllib.request.urlopen(req, timeout=60) as r, open(tmp, "wb") as f:
        total, got, last = int(r.headers.get("Content-Length") or 0), 0, -10
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            f.write(chunk)
            got += len(chunk)
            pct = got * 100 // total if total else 0
            if total and pct >= last + 10:
                say(f"    {pct}% of {total // (1 << 20)} MB")
                last = pct
    tmp.replace(dest)


def _windows_asset() -> str:
    arm = platform.machine().lower() in ("arm64", "aarch64")
    if arm:
        return "whisper-bin-win-cpu-arm64.zip"
    return "whisper-bin-win-cuda-12.4.0-x64.zip" if has_nvidia() else "whisper-bin-x64.zip"


def _release_url(asset: str) -> str:
    return f"{RELEASES}/{WHISPER_BUILD}/{asset}"


def _build_from_source(say=print) -> Path:
    """Linux and macOS without a packaged whisper-cli: clone the tag and build it with cmake."""
    if not (shutil.which("git") and shutil.which("cmake")):
        raise SystemExit("building whisper.cpp needs git and cmake (and a C++ compiler); or install whisper-cli yourself "
                         "and set JEVD_WHISPER_CLI. macOS: brew install whisper-cpp")
    src = home() / f"src-{WHISPER_TAG}"
    if not src.exists():
        subprocess.run(["git", "clone", "--depth", "1", "--branch", WHISPER_TAG, "https://github.com/ggml-org/whisper.cpp",
                        str(src)], check=True)
    flags = ["-DGGML_CUDA=1"] if shutil.which("nvcc") else []
    say("  building whisper.cpp" + (" with CUDA" if flags else ""))
    subprocess.run(["cmake", "-B", str(src / "build"), "-S", str(src), "-DCMAKE_BUILD_TYPE=Release", *flags], check=True)
    subprocess.run(["cmake", "--build", str(src / "build"), "-j", "--config", "Release", "--target", "whisper-cli"], check=True)
    cli = next((src / "build").rglob(_exe("whisper-cli")), None)
    if not cli:
        raise SystemExit("the whisper.cpp build finished but made no whisper-cli")
    return cli


def install_whisper(say=print) -> Path:
    cli = whisper_cli()
    if cli:
        say(f"  whisper-cli: {cli}")
        return cli
    if os.name == "nt":
        asset = _windows_asset()
        z = home() / "downloads" / asset
        if not z.exists():
            _download(_release_url(asset), z, say)
        dest = home() / f"{WHISPER_BUILD}-{asset.removesuffix('.zip')}"
        with zipfile.ZipFile(z) as zf:
            for n in zf.namelist():           # only plain relative names (a zip can name ../ paths)
                if n.startswith(("/", "\\")) or ".." in Path(n).parts or ":" in n:
                    raise SystemExit(f"refusing a strange path in {asset}: {n}")
            zf.extractall(dest)
    elif sys.platform.startswith("linux") and platform.machine() in ("x86_64", "AMD64") and not shutil.which("nvcc"):
        asset = "whisper-bin-ubuntu-x64.tar.gz"
        t = home() / "downloads" / asset
        if not t.exists():
            _download(_release_url(asset), t, say)
        dest = home() / f"{WHISPER_BUILD}-ubuntu-x64"
        with tarfile.open(t) as tf:
            tf.extractall(dest, filter="data")
    else:
        _build_from_source(say)
    cli = whisper_cli()
    if not cli:
        raise SystemExit("whisper.cpp was unpacked but no whisper-cli was found in it")
    say(f"  whisper-cli: {cli}")
    return cli


def install_model(name: str | None = None, say=print) -> Path:
    name = name or model_name()
    if name not in MODEL_INFO:
        raise SystemExit(f"unknown whisper model {name}: one of {', '.join(MODEL_INFO)}")
    p = model_path(name)
    if not p.exists():
        say(f"  whisper model {name} (about {MODEL_INFO[name][0]} MB)")
        _download(f"{MODELS}/ggml-{name}.bin", p, say)
    return p


def main(argv=None):
    import argparse
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--install", action="store_true", help="download whisper.cpp and its model")
    ap.add_argument("--model", help="the whisper model to get (default: " + model_name() + ")")
    a = ap.parse_args(argv)
    if a.install:
        install_whisper()
        install_model(a.model)
        install_face_model()
    ok = True
    for good, what, fix in status():
        print(("  ok    " if good else "  MISSING ") + what)
        if not good:
            print("          fix: " + fix)
            ok = False
    print(json.dumps({"whisper_home": str(home()), "model": model_name()}))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
