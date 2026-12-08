"""A quick check that the app works on this computer, with no model: what a tester's first ten minutes touch.

  python tools/smoke.py [--port 8790] [--shots DIR]

It runs the setup check, starts the app on a spare port (local mode: the harness must have no accounts, as a fresh
install has none), then: makes a project and sets its picks, uploads a picture and a video to the Grade tab, tries a
look, downloads a graded picture, learns a look from a before/after pair, grades a whole video, fetches it in byte
ranges (as a <video> does), opens every page on a desktop and a phone screen (console errors fail it), and checks that
Stop ends a worker and everything it started. Prints one line per check and exits non-zero if any failed.
Made for the beta's macOS check (.github/workflows/macos.yml); runs anywhere.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
RESULTS: list[tuple[bool, str, str]] = []


def check(name):
    def wrap(fn):
        def run(*a, **k):
            t = time.time()
            try:
                note = fn(*a, **k) or ""
                RESULTS.append((True, name, f"{note} ({time.time() - t:.1f} s)"))
            except Exception as e:  # noqa: BLE001
                RESULTS.append((False, name, f"{type(e).__name__}: {str(e)[:300]}"))
            print(("  ok    " if RESULTS[-1][0] else "  FAIL  ") + name + "  " + RESULTS[-1][2], flush=True)
        return run
    return wrap


class App:
    def __init__(self, port):
        self.base = f"http://127.0.0.1:{port}"

    def req(self, method, path, body=None, raw=None, headers=None, page="/app/"):
        h = {"X-Jevd": "1", "Referer": self.base + page} | (headers or {})
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        if raw is None and body is not None:
            h["Content-Type"] = "application/json"
        r = urllib.request.urlopen(urllib.request.Request(self.base + path, method=method, data=data, headers=h), timeout=180)
        return r

    def json(self, method, path, body=None, **k):
        return json.loads(self.req(method, path, body, **k).read())


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8790)
    ap.add_argument("--shots", default=str(ROOT / "workspace/smoke"))
    a = ap.parse_args(argv)
    shots = Path(a.shots)
    shots.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix="jevd-smoke-"))
    app = App(a.port)
    print(f"Jev Design smoke test ({sys.platform}, Python {sys.version.split()[0]})\n")

    @check("setup check (tools/start.py --check)")
    def setup():
        r = subprocess.run([sys.executable, str(ROOT / "tools/start.py"), "--check"], capture_output=True, text=True, timeout=300)
        print(r.stdout)
        assert r.returncode == 0, "a check is MISSING"
    setup()

    server = subprocess.Popen([sys.executable, str(ROOT / "tools/gallery_server.py"), "--port", str(a.port)],
                              stdout=open(tmp / "server.log", "w"), stderr=subprocess.STDOUT, cwd=ROOT)
    try:
        @check("server starts, local mode signs in")
        def start():
            for _ in range(120):
                try:
                    me = app.json("GET", "/api/me")
                    break
                except OSError:
                    time.sleep(0.5)
            else:
                raise RuntimeError("no answer on the port: " + (tmp / "server.log").read_text()[-500:])
            assert me == {"user": "local", "accounts": True, "local": True}, me
            return str(me)
        start()

        state = {}

        @check("project: create, picks, its page")
        def project():
            p = app.json("POST", "/api/projects", {"name": "Smoke Café", "brief": "a test"})
            cat = json.loads(app.req("GET", "/app/catalog.json").read())
            feat = cat["cards"][0]["variants"][0]["id"]
            p = app.json("PATCH", f"/api/projects/{p['id']}", {"starter": cat["starters"][0]["id"], "features": [feat]},
                         page="/app/canvas.html")
            assert p["features"] == [feat]
            html = app.req("GET", f"/p/{p['id']}/").read().decode()
            assert "Smoke Caf" in html
            state["pid"] = p["id"]
            return p["id"]
        project()

        # pictures and a video for the Grade tab
        sample = ROOT / "library/grades/_sample.jpg"
        video = tmp / "clip.mp4"
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
                        "testsrc2=size=640x360:rate=25", "-t", "3", "-pix_fmt", "yuv420p", str(video)], check=True)
        import grade as g
        after = tmp / "after.jpg"
        g.save(g.apply(g.read_cube(ROOT / "library/grades/teal-orange.cube"), g.load(sample)), after)

        def up(path, name):
            return json.loads(app.req("PUT", "/api/grade/files/" + name, raw=path.read_bytes(), page="/app/grade.html").read())

        @check("grade: upload a picture and a video")
        def uploads():
            state["pic"], state["aft"], state["vid"] = up(sample, "street.jpg"), up(after, "street-graded.jpg"), up(video, "clip.mp4")
            st = app.json("GET", "/api/grade")
            assert len(st["files"]) >= 3 and len(st["looks"]) == 12, (len(st["files"]), len(st["looks"]))
        uploads()

        @check("grade: a look preview, then the full picture")
        def picture():
            r = app.req("GET", f"/api/grade/preview?file={state['pic']['id']}&look=builtin:warm-film&s=0.6&size=s")
            assert r.headers["Content-Type"] == "image/jpeg" and len(r.read()) > 2000
            o = app.json("POST", "/api/grade/apply", {"file": state["pic"]["id"], "look": "builtin:teal-orange", "strength": 1},
                         page="/app/grade.html")
            assert o["state"] == "done" and len(app.req("GET", o["url"] + "?download").read()) > 10000
        picture()

        @check("grade: sliders on a look, a preset of it, its .cube")
        def sliders():
            import urllib.parse
            adj = {"blacks": -0.4, "vibrance": 0.5, "temperature": 0.2}
            q = urllib.parse.quote(json.dumps(adj))
            plain = app.req("GET", f"/api/grade/preview?file={state['pic']['id']}&look=builtin:warm-film&s=1&size=s").read()
            moved = app.req("GET", f"/api/grade/preview?file={state['pic']['id']}&look=builtin:warm-film&s=1&size=s&a={q}").read()
            assert plain != moved, "the sliders changed nothing"
            ps = app.json("POST", "/api/grade/presets", {"look": "builtin:warm-film", "strength": 0.8, "adjust": adj, "name": "Smoke preset"},
                          page="/app/grade.html")
            assert ps["id"].startswith("mine:") and ps["name"] == "Smoke preset", ps
            cube = app.req("GET", f"/api/grade/cube?look=builtin:warm-film&s=0.8&a={q}&download").read().decode()
            assert "LUT_3D_SIZE" in cube
            st = app.json("GET", "/api/grade")
            assert len(st["sliders"]) >= 10 and any(l["id"] == ps["id"] for l in st["mine"])
            return f"{len(st['sliders'])} sliders"
        sliders()

        @check("grade: learn a look from a before/after pair")
        def learn():
            lk = app.json("POST", "/api/grade/learn", {"before": state["pic"]["id"], "after": state["aft"]["id"], "name": "Learned"},
                          page="/app/grade.html")
            assert lk["id"].startswith("mine:") and "reproduces it to" in lk["fit"], lk
            state["look"] = lk["id"]
            return lk["fit"]
        learn()

        @check("grade: a whole video in the learned look, played in byte ranges")
        def vid():
            o = app.json("POST", "/api/grade/apply", {"file": state["vid"]["id"], "look": state.get("look", "builtin:sepia"),
                                                      "strength": 0.7}, page="/app/grade.html")
            for _ in range(240):
                j = app.json("GET", "/api/grade/job/" + o["out"])
                if j["state"] != "working":
                    break
                time.sleep(0.5)
            assert j["state"] == "done", j
            r = app.req("GET", j["url"], headers={"Range": "bytes=0-99"})
            assert r.status == 206 and len(r.read()) == 100 and r.headers["Content-Range"].startswith("bytes 0-99/")
        vid()

        @check("film: create, picks, upload, its film.html and rendered video")
        def film():
            f = app.json("POST", "/api/projects", {"name": "Smoke Film", "brief": "a test film", "kind": "film"}, page="/app/motion.html")
            state["film"] = fid = f["id"]
            assert f["kind"] == "film", f
            m = json.loads(app.req("GET", "/app/motion.json").read())
            picks = {"pieces": [m["pieces"][0]["id"], "nope"], "base": m["films"][0]["id"], "grade": m["looks"][0]["id"],
                     "sound": "none", "format": "9:16", "length": 12}
            f = app.json("PATCH", f"/api/projects/{fid}", picks, page="/app/motion.html")
            assert f["pieces"] == [m["pieces"][0]["id"]] and f["format"] == "9:16" and f["sound"] == "none" and f["length"] == 12, f
            assert "Smoke Film" in app.req("GET", f"/p/{fid}/film/film.html").read().decode()
            pic = app.json("PUT", f"/api/projects/{fid}/assets/logo.jpg", raw=sample.read_bytes(), page="/app/film.html")["assets"]
            assert pic and pic[0]["url"].startswith(f"/p/{fid}/film/assets/"), pic
            assert len(app.req("GET", pic[0]["url"]).read()) > 1000
            listed = app.json("GET", "/api/projects")["projects"]
            assert any(x["id"] == fid and x["kind"] == "film" for x in listed)
            assert app.json("GET", f"/api/projects/{fid}/status")["version"] == 0
            # a turn's render: out/film.mp4 becomes the version, and plays in byte ranges
            out = ROOT / "workspace/projects" / fid / "film/out"
            out.mkdir(parents=True, exist_ok=True)
            shutil.copy(video, out / "film.mp4")
            assert app.json("GET", f"/api/projects/{fid}/status")["version"] > 0
            r = app.req("GET", f"/p/{fid}/film/out/film.mp4", headers={"Range": "bytes=0-99"})
            assert r.status == 206 and len(r.read()) == 100
            # what the worker is told
            import projects as pj
            p = pj.load(fid)
            text = pj.film_picks_text(p) + pj.piece_cards(p["pieces"])
            assert "9:16" in text and m["pieces"][0]["id"] in text and "silent" in text, text[:400]
            return fid
        film()

        @check("pages: desktop and phone, no console errors")
        def pages():
            from playwright.sync_api import sync_playwright
            errors = []
            with sync_playwright() as pw:
                b = pw.chromium.launch()
                for tag, vp in (("desktop", {"width": 1440, "height": 900}), ("phone", {"width": 390, "height": 844})):
                    ctx = b.new_context(viewport=vp, is_mobile=tag == "phone", has_touch=tag == "phone")
                    pg = ctx.new_page()
                    pg.on("console", lambda m, t=tag: errors.append(f"{t} {m.text[:160]}") if m.type == "error" else None)
                    pg.on("pageerror", lambda e, t=tag: errors.append(f"{t} {str(e)[:160]}"))
                    for name, path in (("library", "/app/"), ("canvas", f"/app/canvas.html?p={state.get('pid', '')}"),
                                       ("motion", "/app/motion.html"), ("film", f"/app/film.html?p={state.get('film', '')}"),
                                       ("grade", "/app/grade.html"), ("gallery", "/")):
                        pg.goto(app.base + path)
                        pg.wait_for_timeout(2500)
                        pg.screenshot(path=str(shots / f"{tag}_{name}.png"))
                        wide = pg.evaluate("document.documentElement.scrollWidth")
                        if wide > vp["width"] + 1:
                            errors.append(f"{tag} {name}: {wide}px wide on a {vp['width']}px screen")
                    ctx.close()
                b.close()
            # (a feature that loads a library from a CDN may log a network error offline; those are not the app's)
            errors = [e for e in errors if "net::ERR" not in e]
            assert not errors, "; ".join(errors[:6])
            return f"screenshots in {shots}"
        pages()

        @check("Stop ends a worker and what it started")
        def stop():
            import ask_harness as ah
            code = ("import subprocess, sys, time; "
                    "[subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(120)']) for _ in range(2)]; time.sleep(120)")
            p = subprocess.Popen([sys.executable, "-c", code], **ah.NEW_SESSION)
            time.sleep(3)
            kids = _children(p.pid)
            assert len(kids) >= 2, f"the test worker didn't start its children ({kids})"
            ah._kill_tree(p.pid)
            time.sleep(2)
            alive = [k for k in kids if _alive(k)]
            assert p.poll() is not None and not alive, f"still running: {alive}"
            return f"worker and {len(kids)} children stopped"
        stop()
    finally:
        server.terminate()
        try:
            server.wait(10)
        except subprocess.TimeoutExpired:
            server.kill()
        shutil.rmtree(tmp, ignore_errors=True)
        # the smoke test's own files in the app's workspace
        import grading
        shutil.rmtree(grading.area("local"), ignore_errors=True)
        for k in ("pid", "film"):
            if state.get(k):
                shutil.rmtree(ROOT / "workspace/projects" / state[k], ignore_errors=True)

    bad = [r for r in RESULTS if not r[0]]
    print(f"\n{len(RESULTS) - len(bad)}/{len(RESULTS)} checks passed" + (": FAILED " + ", ".join(r[1] for r in bad) if bad else ""))
    sys.exit(1 if bad else 0)


def _children(pid):
    if os.name == "nt":
        r = subprocess.run(["powershell", "-NoProfile", "-Command",
                            f"(Get-CimInstance Win32_Process -Filter 'ParentProcessId={pid}').ProcessId"], capture_output=True, text=True)
    else:
        r = subprocess.run(["pgrep", "-P", str(pid)], capture_output=True, text=True)
    return [int(x) for x in r.stdout.split() if x.strip().isdigit()]


def _alive(pid):
    if os.name == "nt":
        r = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True)
        return str(pid) in r.stdout
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


if __name__ == "__main__":
    main()
