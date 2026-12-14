"""The gallery server: serves library/ (the gallery, demos, starters) and lets a signed-in person save their own colour
schemes and templates to their profile.

  python tools/gallery_server.py [--port 8770]

Sign-in uses Paragon's accounts (the same name and password as the Paragon dashboard; a new person gets an invite
from the dashboard). Saved items live in workspace/profiles/<name>/schemes/<id>.json and .../templates/<id>.json, one
file each, so the site worker can read them too (docs/building-a-site.md).

API (JSON; every change needs the header X-Jevd: 1, which a page on another site cannot send without our permission):
  GET    /api/me                          {"user": name or null}
  POST   /api/login   {name, password}    sets the jevd_session cookie (HttpOnly, SameSite=Strict)
  POST   /api/logout
  GET    /api/profile                     {"user", "schemes": [...], "templates": [...]}
  PUT    /api/profile/<schemes|templates>/<id>   body: the item (validated)
  DELETE /api/profile/<schemes|templates>/<id>

The app (library/app/: the library page and the canvas), owner only:
  GET/POST       /api/projects                      list yours / create {name, brief}
  GET/PATCH/DELETE /api/projects/<pid>              the project (+ assets, version, job) / picks {features, starter,
                                                    template, scheme, fonts, name, brief}
  GET            /api/projects/<pid>/status         {version, job, chat, comments}: the canvas polls this
  POST           /api/projects/<pid>/chat {text}    a message to the harness; queued as a turn on the main model
  POST           /api/projects/<pid>/stop
  POST/PATCH/DELETE /api/projects/<pid>/comments[/<cid>]   pinned comments {text, selector, quote, x, y}
  GET/POST /api/projects/<pid>/import                  bring an existing site's pictures and words in {url, pages, again} (site_import.py);
                                                       GET for its progress (a POST soon after one finished returns it, unless again)
  POST           /api/projects {kind: "print", template, fields}   a print piece from a template (printwork.py)
  GET/PATCH      /api/projects/<pid>/print          its CONFIG, render state, check and files / {values}: change CONFIG, re-render
  POST           /api/projects/<pid>/print/render   render again (print.pdf, print-marks.pdf, spot.pdf, PNG proofs)
  POST           /api/projects {kind: "video"}      a video edit of their own footage (tools/video_edit.py)
  GET            /api/projects/<pid>/video          edit.json, each clip's words (cut ones marked), the exports, the job
  POST           /api/projects/<pid>/video/import {url}            a clip from a link (yt-dlp), then transcribed
  POST           /api/projects/<pid>/video/transcribe {name}       whisper.cpp on GPU 0 (uploads are transcribed by themselves)
  POST           /api/projects/<pid>/video/render {formats, draft} export without the chat
  PATCH          /api/projects/<pid>/video/cuts {clip, cut}        the transcript pane's cut words (["w12-w18"])
  PUT/DELETE     /api/projects/<pid>/assets/<name>  raw file body (images, 3D, audio, video; up to 80 MB)
  The Grade tab (library/app/grade.html, tools/grading.py), each person's own files only:
  GET            /api/grade                         {looks, mine, files, jobs}
  PUT            /api/grade/files/<name>            raw upload: a picture or a video (up to 500 MB)
  POST           /api/grade/apply {file, look, strength}   the graded file (a video: a background job)
  POST           /api/grade/learn {before, after, name}    a look from a before/after pair
  POST           /api/grade/copy {reference, target, name} a look copied from a graded reference picture
  GET            /api/grade/preview?file=&look=&s=  a small graded still;  /api/grade/job/<out>  a video's progress
  GET            /api/grade/raw/<files|thumbs|looks|out|previews>/<name>[?download]
  POST           /api/grade/ask {file, look, strength, adjust, text, history}   a change in words, for the worker
  GET            /api/grade/ask/<id>  its state, then {adjust, reply, look};  POST /api/grade/ask/<id>/stop
  POST           /api/grade/presets {look, strength, adjust, name}  save it as their own look
  (preview takes &a=<adjustments JSON> and apply takes "adjust": the sliders on top of the look)
  DELETE         /api/grade/files/<id>, /api/grade/looks/mine:<id>
  /p/<pid>/...   the project's site as the last turn left it, no sign-in (the id is the secret);
                 /p/<pid>/_live/... the work in progress

Changes are accepted only from /app/ and /make/ pages (Referer). A built site's own scripts run on this origin, so
that check is a speed bump, not a wall: the worker is told never to call /api/.
"""
import argparse
import functools
import http.server
import importlib.util
import json
import os
import re
import socketserver
import sys
import time
from http.cookies import SimpleCookie
from pathlib import Path
from urllib.parse import unquote, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
import projects as pj  # noqa: E402
import printwork  # noqa: E402
import local  # noqa: E402
import grading as gd  # noqa: E402
import mylibrary as ml  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "library"
PROFILES = ROOT / "workspace/profiles"
HARNESS = local.harness_repo() or Path.home() / "Projects/jev-harness"   # tools/local.py
ACCOUNTS_DB = Path(os.environ.get("JEVD_ACCOUNTS", HARNESS / "workspace/accounts.db"))
COOKIE = "jevd_session"
ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,47}$")
HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
ROLES = ("bg", "surface", "ink", "muted", "line", "accent", "on-accent")
FONT_SETS = ("studio", "grotesk", "editorial", "brutal", "luxe", "tech")
MAX_BODY = 64 * 1024
# Local mode: on a harness with no accounts yet (a fresh install), whoever uses the app on this computer itself is
# signed in as LOCAL_USER, with no account to make. Only for requests from this computer (not through a proxy); once
# the harness has an account (`paragon users add NAME`), everyone signs in. JEVD_LOCAL=0 turns it off.
LOCAL_USER = "local"
LOCAL_MODE = os.environ.get("JEVD_LOCAL", "1") != "0"
RUNNER = None          # projects.Runner, started in main(): the app's chat turns, one at a time


def load_accounts():
    """jevh/accounts.py by file (stdlib only), so this server doesn't need the harness's dependencies."""
    spec = importlib.util.spec_from_file_location("jevh_accounts", HARNESS / "jevh/accounts.py")
    mod = importlib.util.module_from_spec(spec)
    sys.modules["jevh_accounts"] = mod          # dataclasses look their module up while the file runs
    spec.loader.exec_module(mod)
    return mod.Accounts(ACCOUNTS_DB)


def text(v, n=200):
    return str(v or "").strip()[:n]


def clean_scheme(d, sid):
    roles = d.get("roles") or {}
    if set(roles) != set(ROLES) or not all(HEX_RE.match(str(roles[k])) for k in ROLES):
        raise ValueError(f"a scheme needs all of {', '.join(ROLES)} as #rrggbb")
    fonts = d.get("fonts") if d.get("fonts") in FONT_SETS else "grotesk"
    return {"id": sid, "name": text(d.get("name"), 60) or sid, "mood": text(d.get("mood"), 160),
            "mode": "dark" if d.get("mode") == "dark" else "light", "fonts": fonts,
            "roles": {k: roles[k].lower() for k in ROLES}, "from": text(d.get("from"), 60) or "mine"}


def clean_template(d, sid, starters):
    secs = d.get("sections")
    if not isinstance(secs, list) or not 1 <= len(secs) <= 40:
        raise ValueError("a template needs 1-40 sections")
    out = []
    for s in secs:
        st = text(s.get("starter"), 48)
        if st not in starters:
            raise ValueError(f"unknown starter {st!r}")
        try:
            i = int(s.get("index"))
        except (TypeError, ValueError):
            raise ValueError("a section needs its index in the starter")
        picks = s.get("picks") or {}
        picks = {text(k, 60): text(v, 60) for k, v in list(picks.items())[:12]} if isinstance(picks, dict) else {}
        out.append({"starter": st, "index": i, "label": text(s.get("label"), 80), "picks": picks})
    return {"id": sid, "name": text(d.get("name"), 60) or sid, "notes": text(d.get("notes"), 600),
            "scheme": text(d.get("scheme"), 60), "roles": d.get("roles") if isinstance(d.get("roles"), dict)
            and all(HEX_RE.match(str(d["roles"].get(k, ""))) for k in ROLES) else None,
            "fonts": d.get("fonts") if d.get("fonts") in FONT_SETS else "", "sections": out}


class Handler(http.server.SimpleHTTPRequestHandler):
    accounts = None

    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(LIB), **k)

    def log_message(self, *a):
        pass

    # -- helpers
    def user(self):
        c = SimpleCookie(self.headers.get("Cookie") or "")
        tok = c[COOKIE].value if COOKIE in c else None
        u = self.accounts.session_user(tok) if (tok and self.accounts) else None
        return u or (LOCAL_USER if self.local() else None)

    def local(self):
        """Local mode applies to this request: no accounts yet, and it comes from this computer itself."""
        if not LOCAL_MODE or self.client_address[0] not in ("127.0.0.1", "::1") or self.headers.get("X-Forwarded-For"):
            return False
        try:
            return not (self.accounts and self.accounts.has_users())
        except Exception:  # noqa: BLE001 - an unreadable accounts file: no local mode
            return False

    def reply(self, code, obj, cookie=None):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if cookie is not None:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_BODY:
            raise ValueError("too big")
        return json.loads(self.rfile.read(n) or b"{}")

    def folder(self, user, kind):
        return PROFILES / re.sub(r"[^a-z0-9._-]", "_", user.lower()) / kind

    def end_headers(self):
        if self.path.split("?")[0].endswith((".html", "/", ".js", ".css")) or self.path.startswith(("/api/", "/p/")):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def translate_path(self, path):
        """/p/<pid>/... is a project's site (workspace/projects/<pid>/site/); everything else is library/."""
        parts = urlsplit(path).path.split("/")
        if len(parts) > 2 and parts[1] == "p" and pj.PID_RE.match(parts[2]):
            # /p/<pid>/_live/... is the work in progress (site/); /p/<pid>/assets/... the uploads (site/assets/);
            # everything else the copy made when the last turn ended (shown/)
            rest = [unquote(x) for x in parts[3:]]
            d = pj.PROJECTS / parts[2]
            if rest[:1] == ["film"] and (d / "film").is_dir():      # a film: its film.html (scrubbable), assets and out/film.mp4
                rest, site = rest[1:], d / "film"
            elif rest[:1] == ["print"] and (d / "print").is_dir():  # a print piece: design.html, assets and out/ (PDFs, proofs)
                rest, site = rest[1:], d / "print"
            elif rest[:1] == ["video"] and (d / "video").is_dir():  # a video edit: assets (their footage) and out/ (the exports)
                rest, site = rest[1:], d / "video"
                if rest[:1] not in (["assets"], ["out"]):            # edit.json, transcripts and work/ stay private
                    return str(site / "__denied__" / "x")
            elif rest[:1] == ["_live"]:
                rest, site = rest[1:], d / "site"
            elif rest[:1] == ["assets"] or not (d / "shown").is_dir():
                site = d / "site"
            else:
                site = d / "shown"
            site = site.resolve()
            if any(x in (".", "..") or "/" in x or "\\" in x or ":" in x or "\0" in x for x in rest):
                return str(site / "__denied__" / "x")                   # never exists: a 404
            rest = [x for x in rest if x]
            f = site.joinpath(*rest).resolve() if rest else site
            if f != site and site not in f.parents:
                return str(site / "__denied__" / "x")
            return str(f) + (os.sep if not rest or path.split("?")[0].endswith("/") else "")
        return super().translate_path(path)

    def print_state(self, pid):
        d = pj.work_dir(pid)
        return {"config": printwork.get_config((d / "design.html").read_text(encoding="utf-8")),
                "render": printwork.render_state(pid, d), "formats": printwork.formats()}

    def owned(self, pid, u):
        p = pj.load(pid)
        if p.get("owner", "").lower() != (u or "").lower():
            raise PermissionError("not your project")
        return p

    # -- projects (the app)
    def projects_get(self, u):
        parts = self.path.split("?")[0].split("/")[3:]          # after /api/projects
        if not parts or parts == [""]:
            return self.reply(200, {"projects": pj.mine(u)})
        pid = parts[0]
        p = self.owned(pid, u)
        if len(parts) == 1:
            return self.reply(200, p | {"assets": pj.assets(pid), "version": pj.version(pid), "live": pj.version(pid, "site"), "job": RUNNER.status(pid),
                                        "kind": p.get("kind") or "site"})
        if parts[1] == "import":          # an existing site being brought in (site_import.py), and the last one's summary
            m = pj.imported(pid)
            return self.reply(200, (pj.IMPORTS.get(pid) or {"state": "done" if m else "none"})
                              | {"last": {k: m[k] for k in ("url", "at", "counts", "pages", "brand")} if m else None})
        if parts[1] == "print" and pj.is_print(pid):
            return self.reply(200, self.print_state(pid))
        if parts[1] == "video" and pj.is_video(pid):
            return self.reply(200, pj.video_state(pid))
        if parts[1] == "status":
            return self.reply(200, {"version": pj.version(pid), "live": pj.version(pid, "site"), "job": RUNNER.status(pid), "chat": len(p["chat"]),
                                    "comments": p["comments"], "updated": p.get("updated")})
        return self.reply(404, {"error": "no such api"})

    def projects_change(self, u, method):
        parts = self.path.split("?")[0].split("/")[3:]
        if method == "POST" and parts in ([], [""]):
            d = self.body()
            kind = d.get("kind") if d.get("kind") in ("film", "print", "video") else "site"
            p = pj.create(u, d.get("name"), d.get("brief"), kind, str(d.get("template") or ""),
                          d.get("fields") if isinstance(d.get("fields"), dict) else {})
            if d.get("mylib"):                   # Your library's pick, chosen on the new-project page
                pj.save(pj.update(p, {"mylib": d["mylib"]}))
            return self.reply(200, p)
        pid = parts[0]
        p = self.owned(pid, u)
        sub = parts[1] if len(parts) > 1 else ""
        if method == "PATCH" and not sub:
            pj.save(pj.update(p, self.body()))
            return self.reply(200, p)
        if method == "DELETE" and not sub:
            import shutil
            shutil.rmtree(pj.path(pid))
            return self.reply(200, {"deleted": pid})
        if sub == "chat" and method == "POST":
            text = str(self.body().get("text") or "").strip()[:6000]
            if not text:
                raise ValueError("write a message first")
            p["chat"].append({"role": "user", "text": text, "at": time.strftime("%H:%M")})
            pj.save(p)
            RUNNER.submit(pid)
            return self.reply(200, {"queued": True, "job": RUNNER.status(pid)})
        if sub == "import" and method == "POST":
            d = self.body()
            return self.reply(200, pj.start_import(pid, d.get("url"), d.get("pages") or 6, bool(d.get("again"))))
        if sub == "print" and pj.is_print(pid):
            f = pj.work_dir(pid) / "design.html"
            if method == "PATCH":                 # the Details form: CONFIG values, then a fresh render
                cur = printwork.get_config(f.read_text(encoding="utf-8"))
                t = next((x for x in printwork.templates() if x.get("id") == p.get("print_template")), {})
                vals = printwork.clean_values(self.body().get("values") or {}, cur, t.get("formats") or ())
                if vals:
                    f.write_text(printwork.set_config(f.read_text(encoding="utf-8"), vals), encoding="utf-8")
                    printwork.start_render(pid, pj.work_dir(pid))
                return self.reply(200, self.print_state(pid))
            if method == "POST" and parts[2:3] == ["render"]:
                printwork.start_render(pid, pj.work_dir(pid))
                return self.reply(200, self.print_state(pid))
        if sub == "video" and pj.is_video(pid):
            d = self.body() if method in ("POST", "PATCH") else {}
            act = parts[2] if len(parts) > 2 else ""
            if method == "POST" and act == "import":
                return self.reply(200, pj.start_video_job(pid, "import", url=d.get("url")))
            if method == "POST" and act == "transcribe":
                return self.reply(200, pj.start_video_job(pid, "transcribe", name=str(d.get("name") or "")))
            if method == "POST" and act == "render":
                fm = d.get("formats") if isinstance(d.get("formats"), list) else None
                return self.reply(200, pj.start_video_job(pid, "render", formats=fm, draft=bool(d.get("draft"))))
            if method == "PATCH" and act == "cuts":
                pj.set_video_cuts(pid, d.get("clip", 0), d.get("cut") or [])
                return self.reply(200, pj.video_state(pid))
        if sub == "stop" and method == "POST":
            return self.reply(200, {"stopped": RUNNER.stop(pid)})
        if sub == "comments":
            if method == "POST":
                c = pj.add_comment(p, self.body())
                pj.save(p)
                return self.reply(200, c)
            cid = parts[2] if len(parts) > 2 else ""
            c = next((x for x in p["comments"] if x["id"] == cid), None)
            if not c:
                raise ValueError("no such comment")
            if method == "PATCH":
                d = self.body()
                if d.get("status") in ("open", "done"):
                    c["status"] = d["status"]
                if "text" in d:
                    c["text"] = str(d["text"])[:1000]
            elif method == "DELETE":
                p["comments"].remove(c)
            pj.save(p)
            return self.reply(200, {"comments": p["comments"]})
        if sub == "assets" and len(parts) > 2:
            name = unquote(parts[2])
            if not pj.ASSET_RE.match(name):
                raise ValueError("allowed: images (png jpg webp gif avif svg), 3D (glb gltf bin hdr), audio (mp3 wav ogg m4a flac), video (mp4 webm mov m4v mkv), looks (cube)")
            f = pj.work_dir(pid) / "assets" / name
            if method == "DELETE":
                f.unlink(missing_ok=True)
                return self.reply(200, {"assets": pj.assets(pid)})
            if method == "PUT":
                n = int(self.headers.get("Content-Length") or 0)
                cap = pj.MAX_VIDEO_ASSET if pj.is_video(pid) else pj.MAX_ASSET
                if not 0 < n <= cap:
                    raise ValueError(f"files up to {cap // 1024 // 1024} MB")
                tmp = f.with_name(f.name + ".part")
                with open(tmp, "wb") as out:
                    left = n
                    while left:
                        chunk = self.rfile.read(min(left, 1 << 20))
                        if not chunk:
                            break
                        out.write(chunk)
                        left -= len(chunk)
                if left:
                    tmp.unlink(missing_ok=True)
                    raise ValueError("upload cut short")
                tmp.replace(f)
                if pj.is_video(pid) and pj.kind_of(name) == "video":     # their footage: into the edit, and transcribed
                    pj.add_clip(pid, name)
                    if pj.can_transcribe():
                        pj.start_video_job(pid, "transcribe", name=f"assets/{name}")
                return self.reply(200, {"assets": pj.assets(pid)})
        return self.reply(404, {"error": "no such api"})

    # -- the Grade tab (tools/grading.py): no model, owner only
    def send_path(self, f: Path):
        """A file, with byte ranges (a <video> asks for them to seek)."""
        import mimetypes
        size = f.stat().st_size
        ctype = {".cube": "text/plain; charset=utf-8"}.get(f.suffix.lower()) or mimetypes.guess_type(f.name)[0] or "application/octet-stream"
        start, end = 0, size - 1
        m = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range") or "")
        if m and (m.group(1) or m.group(2)):
            if m.group(1):
                start, end = int(m.group(1)), min(int(m.group(2) or size - 1), size - 1)
            else:
                start = max(0, size - int(m.group(2)))
            if start > end:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.end_headers()
                return
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        else:
            self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Accept-Ranges", "bytes")
        if "download" in (urlsplit(self.path).query or ""):
            self.send_header("Content-Disposition", f'attachment; filename="{f.name.split("__", 1)[-1]}"')
        self.end_headers()
        with open(f, "rb") as src:
            src.seek(start)
            left = end - start + 1
            while left > 0:
                chunk = src.read(min(left, 1 << 20))
                if not chunk:
                    break
                self.wfile.write(chunk)
                left -= len(chunk)

    def grade_api(self, method):
        if method != "GET" and not self.mutating():
            return
        u = self.user()
        if not u:
            return self.reply(401, {"error": "sign in first"})
        url = urlsplit(self.path)
        parts = [unquote(x) for x in url.path.split("/")[3:]]         # after /api/grade
        q = dict(x.split("=", 1) for x in url.query.split("&") if "=" in x)
        try:
            if method == "GET":
                if parts in ([], [""]):
                    return self.reply(200, gd.state(u))
                if parts[0] == "raw" and len(parts) == 3:
                    f = gd.raw(u, parts[1] + "/" + parts[2])
                    return self.send_path(f) if f else self.reply(404, {"error": "no such file"})
                if parts[0] == "preview" and len(parts) == 1:
                    adj = json.loads(unquote(q.get("a", "")) or "{}")
                    return self.send_path(gd.preview(u, q.get("file", ""), unquote(q.get("look", "")), float(q.get("s", 1)),
                                                     q.get("size", "l"), adj))
                if parts[0] == "job" and len(parts) == 2:
                    return self.reply(200, gd.job(u, parts[1]))
                if parts[0] == "cube" and len(parts) == 1:
                    return self.send_path(gd.cube_file(u, unquote(q.get("look", "")), float(q.get("s", 1)),
                                                       json.loads(unquote(q.get("a", "")) or "{}")))
                if parts[0] == "ask" and len(parts) == 2:
                    return self.reply(200, gd.ask_status(u, parts[1]))
            elif method == "PUT" and parts[0] == "files" and len(parts) == 2:
                return self.reply(200, gd.add_file(u, parts[1], self.rfile, int(self.headers.get("Content-Length") or 0)))
            elif method == "POST" and len(parts) == 3 and parts[0] == "ask" and parts[2] == "stop":
                gd.cancel_ask(u, parts[1])
                return self.reply(200, gd.ask_status(u, parts[1]))
            elif method == "POST" and len(parts) == 1:
                d = self.body()
                if parts[0] == "apply":
                    return self.reply(200, gd.apply(u, str(d.get("file")), str(d.get("look")), float(d.get("strength", 1)),
                                                    d.get("adjust")))
                if parts[0] == "ask":
                    return self.reply(200, gd.ask(u, str(d.get("file")), str(d.get("look") or ""), float(d.get("strength", 1)),
                                                  d.get("adjust"), str(d.get("text") or ""), d.get("history")))
                if parts[0] == "presets":
                    return self.reply(200, gd.save_preset(u, str(d.get("look") or ""), float(d.get("strength", 1)),
                                                          d.get("adjust"), text(d.get("name"), 60)))
                if parts[0] == "learn":
                    return self.reply(200, gd.learn(u, str(d.get("before")), str(d.get("after")), text(d.get("name"), 60)))
                if parts[0] == "copy":
                    return self.reply(200, gd.copy_look(u, str(d.get("reference")), str(d.get("target")), text(d.get("name"), 60)))
            elif method == "DELETE" and len(parts) == 2:
                if parts[0] == "files":
                    gd.remove_file(u, parts[1])
                    return self.reply(200, gd.state(u))
                if parts[0] == "looks":
                    gd.remove_look(u, parts[1])
                    return self.reply(200, gd.state(u))
        except (ValueError, TypeError) as e:
            return self.reply(400, {"error": str(e)})
        except Exception as e:  # noqa: BLE001 - a picture the grader choked on: say so, keep serving
            return self.reply(500, {"error": f"grading failed: {type(e).__name__}"})
        return self.reply(404, {"error": "no such api"})

    def library_api(self, method):
        """Your library (tools/mylibrary.py): their brand kit, media and styles, and what others share with them."""
        if method != "GET" and not self.mutating():
            return
        u = self.user()
        if not u:
            return self.reply(401, {"error": "sign in first"})
        url = urlsplit(self.path)
        parts = [unquote(x) for x in url.path.split("/")[3:]]         # after /api/library
        q = dict(x.split("=", 1) for x in url.query.split("&") if "=" in x)
        try:
            if method == "GET":
                if parts in ([], [""]):
                    return self.reply(200, ml.state(u))
                if parts == ["picker"]:
                    return self.reply(200, ml.picker(u, unquote(q.get("kind", "site"))))
                if parts == ["job"]:
                    return self.reply(200, ml.job(u))
                if parts[0] == "raw" and len(parts) >= 4:            # raw/<owner>/media/<file> or raw/<owner>/styles/<id>/<file>
                    owner = parts[1]
                    mine = owner == ml.safe(u)
                    ids = ml.shares(owner)["to"].get(u.lower()) or []
                    if parts[2] == "media" and len(parts) == 4 and (mine or "*" in ids):
                        f = ml.media_path(owner, parts[3])
                    elif parts[2] == "styles" and len(parts) == 5 and (mine or "*" in ids or parts[3] in ids):
                        f = ml._style_dir(owner, parts[3]) / parts[4]
                        if not re.fullmatch(r"[A-Za-z0-9._-]{1,80}", parts[4]):
                            raise ValueError("no such file")
                    else:
                        raise PermissionError("not yours, and not shared with you")
                    return self.send_path(f) if f.is_file() else self.reply(404, {"error": "no such file"})
            elif method == "PUT" and len(parts) == 2 and parts[0] == "media":
                return self.reply(200, ml.add_media(u, parts[1], self.rfile, int(self.headers.get("Content-Length") or 0)))
            elif method == "PATCH" and parts == ["brand"]:
                return self.reply(200, ml.set_brand(u, self.body()))
            elif method == "PATCH" and len(parts) == 2 and parts[0] == "media":
                return self.reply(200, ml.set_media(u, parts[1], self.body()))
            elif method == "PATCH" and len(parts) == 2 and parts[0] == "styles":
                return self.reply(200, ml.set_style(u, parts[1], self.body()))
            elif method == "DELETE" and len(parts) == 2 and parts[0] in ("media", "styles"):
                (ml.drop_media if parts[0] == "media" else ml.drop_style)(u, parts[1])
                return self.reply(200, ml.state(u))
            elif method == "POST":
                d = self.body()
                if parts == ["brand", "from-site"]:
                    return self.reply(200, ml.brand_from_site(u, d.get("url")))
                if parts == ["styles", "from-link"]:
                    return self.reply(200, ml.start_reference(u, d.get("url"), text(d.get("name"), 60), str(d.get("source") or d.get("kind") or "")))
                if parts == ["styles", "from-project"]:
                    self.owned(str(d.get("pid") or ""), u)
                    return self.reply(200, ml.style_from_project(u, str(d.get("pid")), text(d.get("name"), 60)))
                if parts == ["keep"]:                                 # keep a project's upload in their library
                    self.owned(str(d.get("pid") or ""), u)
                    return self.reply(200, ml.save_from_project(u, str(d.get("pid")), str(d.get("name") or "")))
                if parts == ["share"]:
                    if self.accounts and not self.accounts_has(str(d.get("to") or "")):
                        raise ValueError("there's no account with that name here")
                    return self.reply(200, ml.share(u, str(d.get("to") or ""), str(d.get("what") or "*"), d.get("on", True) is not False))
        except PermissionError as e:
            return self.reply(403, {"error": str(e)})
        except (ValueError, TypeError) as e:
            return self.reply(400, {"error": str(e)})
        except SystemExit as e:
            return self.reply(400, {"error": str(e)})
        return self.reply(404, {"error": "no such api"})

    def accounts_has(self, name):
        try:
            return any(x["name"].lower() == name.strip().lower() for x in self.accounts.users())
        except Exception:  # noqa: BLE001 - an accounts module without users(): can't check, so allow it
            return True

    def api_change(self, method):
        """PUT/PATCH/DELETE/POST under /api/projects: signed in, and from the app's own pages."""
        if not self.mutating():
            return
        u = self.user()
        if not u:
            return self.reply(401, {"error": "sign in first"})
        try:
            return self.projects_change(u, method)
        except PermissionError as e:
            return self.reply(403, {"error": str(e)})
        except ValueError as e:
            return self.reply(400, {"error": str(e)})

    # -- routes
    def do_GET(self):
        if self.path.startswith("/api/library"):
            return self.library_api("GET")
        if self.path.startswith("/api/grade"):
            return self.grade_api("GET")
        if not self.path.startswith("/api/"):
            if self.path.startswith("/p/") and urlsplit(self.path).path.lower().endswith((".mp4", ".webm", ".mov", ".m4v", ".mkv")):
                f = Path(self.translate_path(self.path))       # (a film's video: byte ranges, so the player can seek)
                if f.is_file():
                    return self.send_path(f)
            return super().do_GET()
        u = self.user()
        if self.path == "/api/me":
            loc = self.local()
            return self.reply(200, {"user": u, "accounts": self.accounts is not None or loc, "local": loc})
        if self.path == "/api/profile":
            if not u:
                return self.reply(401, {"error": "sign in first"})
            out = {"user": u}
            for kind in ("schemes", "templates"):
                items = []
                for f in sorted(self.folder(u, kind).glob("*.json"), key=lambda p: -p.stat().st_mtime):
                    try:
                        items.append(json.loads(f.read_text(encoding="utf-8")))
                    except ValueError:
                        pass
                out[kind] = items
            return self.reply(200, out)
        if self.path.startswith("/api/projects"):
            if not u:
                return self.reply(401, {"error": "sign in first"})
            try:
                return self.projects_get(u)
            except PermissionError as e:
                return self.reply(403, {"error": str(e)})
            except ValueError as e:
                return self.reply(404, {"error": str(e)})
        self.reply(404, {"error": "no such api"})

    def mutating(self):
        """A change must carry X-Jevd: 1 (a page on another site can't send it) and come from our own app or maker
        pages, not from a project's site (/p/...): a built site's scripts run on this origin and must not be able
        to change anyone's profile or projects."""
        if self.headers.get("X-Jevd") != "1":
            self.reply(403, {"error": "missing X-Jevd header"})
            return False
        ref = urlsplit(self.headers.get("Referer") or "").path
        if not ref.startswith(("/app/", "/make/")):
            self.reply(403, {"error": "changes are only accepted from the app's own pages"})
            return False
        return True

    def do_PATCH(self):
        if self.path.startswith("/api/library"):
            return self.library_api("PATCH")
        if self.path.startswith("/api/projects"):
            return self.api_change("PATCH")
        self.reply(404, {"error": "no such api"})

    def do_POST(self):
        if self.path.startswith("/api/library"):
            return self.library_api("POST")
        if self.path.startswith("/api/grade"):
            return self.grade_api("POST")
        if self.path.startswith("/api/projects"):
            return self.api_change("POST")
        if not self.mutating():
            return
        if self.path == "/api/login":
            if not self.accounts:
                return self.reply(503, {"error": "no accounts database"})
            try:
                d = self.body()
            except ValueError:
                return self.reply(400, {"error": "bad request"})
            who = self.headers.get("X-Forwarded-For") or self.client_address[0]
            name = self.accounts.verify(text(d.get("name"), 40), str(d.get("password") or ""), who)
            if not name:
                time.sleep(0.4)
                return self.reply(401, {"error": "That name and password don't match (or too many tries: wait 5 minutes)."})
            tok = self.accounts.start_session(name, "jev-design gallery " + text(self.headers.get("User-Agent"), 150))
            return self.reply(200, {"user": name}, f"{COOKIE}={tok}; Path=/; HttpOnly; SameSite=Strict; Max-Age={30 * 86400}")
        if self.path == "/api/logout":
            c = SimpleCookie(self.headers.get("Cookie") or "")
            if self.accounts and COOKIE in c:
                self.accounts.end_session(c[COOKIE].value)
            return self.reply(200, {"user": None}, f"{COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0")
        self.reply(404, {"error": "no such api"})

    def item_path(self):
        m = re.fullmatch(r"/api/profile/(schemes|templates)/([^/?#]+)", self.path)
        if not m:
            return None, None
        kind, sid = m.group(1), m.group(2)
        if not ID_RE.match(sid):
            raise ValueError("ids are lowercase letters, digits and dashes, up to 48")
        return kind, sid

    def do_PUT(self):
        if self.path.startswith("/api/library"):
            return self.library_api("PUT")
        if self.path.startswith("/api/grade"):
            return self.grade_api("PUT")
        if self.path.startswith("/api/projects"):
            return self.api_change("PUT")
        if not self.mutating():
            return
        u = self.user()
        if not u:
            return self.reply(401, {"error": "sign in first"})
        try:
            kind, sid = self.item_path()
            if not kind:
                return self.reply(404, {"error": "no such api"})
            d = self.body()
            starters = {p.parent.name for p in (LIB / "starters").glob("*/starter.yaml")}
            item = clean_scheme(d, sid) if kind == "schemes" else clean_template(d, sid, starters)
        except ValueError as e:
            return self.reply(400, {"error": str(e)})
        item["saved"] = time.strftime("%Y-%m-%d %H:%M")
        item["by"] = u
        f = self.folder(u, kind) / f"{sid}.json"
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(json.dumps(item, indent=1), encoding="utf-8")
        self.reply(200, item)

    def do_DELETE(self):
        if self.path.startswith("/api/library"):
            return self.library_api("DELETE")
        if self.path.startswith("/api/grade"):
            return self.grade_api("DELETE")
        if self.path.startswith("/api/projects"):
            return self.api_change("DELETE")
        if not self.mutating():
            return
        u = self.user()
        if not u:
            return self.reply(401, {"error": "sign in first"})
        try:
            kind, sid = self.item_path()
        except ValueError as e:
            return self.reply(400, {"error": str(e)})
        if not kind:
            return self.reply(404, {"error": "no such api"})
        f = self.folder(u, kind) / f"{sid}.json"
        if f.exists():
            f.unlink()
        self.reply(200, {"deleted": sid})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=int(os.environ.get("JEVD_CHECK_PORT", "8770")))
    ap.add_argument("--host", default="127.0.0.1")
    a = ap.parse_args()
    os.environ["JEVD_CHECK_PORT"] = str(a.port)   # the worker's preview address and check_project.py follow it
    try:
        Handler.accounts = load_accounts()
    except Exception as e:  # noqa: BLE001 - the gallery still works without sign-in
        print(f"no accounts ({e}): saving to profiles is off", file=sys.stderr)

    global RUNNER
    RUNNER = pj.Runner(os.environ.get("JEVD_WORKER", "strata"))

    class Server(socketserver.ThreadingTCPServer):
        allow_reuse_address = True
        daemon_threads = True
        request_queue_size = 128

    with Server((a.host, a.port), Handler) as httpd:
        print(f"gallery at http://{a.host}:{a.port}/  (accounts: {ACCOUNTS_DB if Handler.accounts else 'none'})", flush=True)
        httpd.serve_forever()


if __name__ == "__main__":
    main()
