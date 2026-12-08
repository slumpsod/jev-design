"""The gallery server: serves library/ (the gallery, demos, starters) and lets a signed-in person save their own colour
schemes and templates to their profile.

  python tools/gallery_server.py [--port 8770]

Sign-in uses the Jev harness's accounts (the same name and password as the Jev dashboard; a new person gets an invite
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
  PUT/DELETE     /api/projects/<pid>/assets/<name>  raw file body (images, 3D, audio, video; up to 80 MB)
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
import local  # noqa: E402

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
# the harness has an account (`jevh users add NAME`), everyone signs in. JEVD_LOCAL=0 turns it off.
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
            if rest[:1] == ["_live"]:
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
            return self.reply(200, p | {"assets": pj.assets(pid), "version": pj.version(pid), "live": pj.version(pid, "site"), "job": RUNNER.status(pid)})
        if parts[1] == "status":
            return self.reply(200, {"version": pj.version(pid), "live": pj.version(pid, "site"), "job": RUNNER.status(pid), "chat": len(p["chat"]),
                                    "comments": p["comments"], "updated": p.get("updated")})
        return self.reply(404, {"error": "no such api"})

    def projects_change(self, u, method):
        parts = self.path.split("?")[0].split("/")[3:]
        if method == "POST" and parts in ([], [""]):
            d = self.body()
            return self.reply(200, pj.create(u, d.get("name"), d.get("brief")))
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
                raise ValueError("allowed: images (png jpg webp gif avif svg), 3D (glb gltf bin hdr), audio (mp3 wav ogg m4a), video (mp4 webm)")
            f = pj.path(pid) / "site/assets" / name
            if method == "DELETE":
                f.unlink(missing_ok=True)
                return self.reply(200, {"assets": pj.assets(pid)})
            if method == "PUT":
                n = int(self.headers.get("Content-Length") or 0)
                if not 0 < n <= pj.MAX_ASSET:
                    raise ValueError(f"files up to {pj.MAX_ASSET // 1024 // 1024} MB")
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
                return self.reply(200, {"assets": pj.assets(pid)})
        return self.reply(404, {"error": "no such api"})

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
        if not self.path.startswith("/api/"):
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
        if self.path.startswith("/api/projects"):
            return self.api_change("PATCH")
        self.reply(404, {"error": "no such api"})

    def do_POST(self):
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
