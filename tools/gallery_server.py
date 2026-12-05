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

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "library"
PROFILES = ROOT / "workspace/profiles"
HARNESS = Path(os.environ.get("JEVH_HOME_REPO", Path.home() / "Projects/jev-harness"))
ACCOUNTS_DB = Path(os.environ.get("JEVD_ACCOUNTS", HARNESS / "workspace/accounts.db"))
COOKIE = "jevd_session"
ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,47}$")
HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
ROLES = ("bg", "surface", "ink", "muted", "line", "accent", "on-accent")
FONT_SETS = ("studio", "grotesk", "editorial", "brutal", "luxe", "tech")
MAX_BODY = 64 * 1024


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
        return self.accounts.session_user(tok) if (tok and self.accounts) else None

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
        if self.path.endswith((".html", "/")) or self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    # -- routes
    def do_GET(self):
        if not self.path.startswith("/api/"):
            return super().do_GET()
        u = self.user()
        if self.path == "/api/me":
            return self.reply(200, {"user": u, "accounts": self.accounts is not None})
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
        self.reply(404, {"error": "no such api"})

    def mutating(self):
        if self.headers.get("X-Jevd") != "1":
            self.reply(403, {"error": "missing X-Jevd header"})
            return False
        return True

    def do_POST(self):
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
    try:
        Handler.accounts = load_accounts()
    except Exception as e:  # noqa: BLE001 - the gallery still works without sign-in
        print(f"no accounts ({e}): saving to profiles is off", file=sys.stderr)

    class Server(socketserver.ThreadingTCPServer):
        allow_reuse_address = True
        daemon_threads = True
        request_queue_size = 128

    with Server((a.host, a.port), Handler) as httpd:
        print(f"gallery at http://{a.host}:{a.port}/  (accounts: {ACCOUNTS_DB if Handler.accounts else 'none'})", flush=True)
        httpd.serve_forever()


if __name__ == "__main__":
    main()
