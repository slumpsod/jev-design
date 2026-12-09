// Shared by the makers (scheme.html, template.html, view.html): sign-in widget and the profile API.
export const ROLES = ["bg", "surface", "ink", "muted", "line", "accent", "on-accent"];
export const FONT_SETS = ["studio", "grotesk", "editorial", "brutal", "luxe", "tech"];

async function call(method, path, body) {
  const r = await fetch(path, { method, credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-Jevd": "1" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({ error: `server said ${r.status}` }));
  if (!r.ok) throw new Error(j.error || `server said ${r.status}`);
  return j;
}
export const api = {
  me: () => fetch("/api/me", { credentials: "same-origin" }).then(r => r.ok ? r.json() : { user: null, accounts: false }).catch(() => ({ user: null, accounts: false })),
  login: (name, password) => call("POST", "/api/login", { name, password }),
  logout: () => call("POST", "/api/logout"),
  profile: async () => (await api.me()).user ? fetch("/api/profile", { credentials: "same-origin" }).then(r => r.ok ? r.json() : null).catch(() => null) : null,
  save: (kind, id, item) => call("PUT", `/api/profile/${kind}/${id}`, item),
  remove: (kind, id) => call("DELETE", `/api/profile/${kind}/${id}`),
};

export const slug = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "untitled";
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// colour maths (same formulas as tools/make_schemes.py)
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const hex = c => "#" + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
export const mix = (a, b, t) => hex(rgb(a).map((x, i) => x + (rgb(b)[i] - x) * t));
export const lum = h => rgb(h).reduce((s, v, i) => s + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), 0);
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const onAccent = a => contrast(a, "#000000") >= contrast(a, "#ffffff") ? "#000000" : "#ffffff";
export function derive({ bg, ink, accent, muted }) {
  return { bg, surface: mix(bg, ink, 0.06), ink, muted: muted || mix(bg, ink, 0.6), line: mix(bg, ink, 0.16), accent, "on-accent": onAccent(accent) };
}

// the account widget: shows who is signed in, or a small sign-in form; calls onChange(user)
export async function account(el, onChange = () => {}) {
  const draw = async () => {
    const me = await api.me();
    if (!me.accounts) {
      el.innerHTML = `<span class="who">Saving is off here (this server has no accounts). Start the gallery with <code>tools/gallery_server.py</code>.</span>`;
      return onChange(null);
    }
    if (me.local) {   // a fresh harness with no accounts: on this computer, nobody needs to sign in
      el.innerHTML = `<span class="who" title="Nobody has a Paragon account on this computer yet, so the app is yours here without signing in. To let other devices in, make one: paragon users add NAME">On this computer</span>`;
      return onChange(me.user);
    }
    if (me.user) {
      el.innerHTML = `<span class="who">Signed in as <b>${esc(me.user)}</b></span> <button class="link" type="button">Sign out</button>`;
      el.querySelector("button").onclick = async () => { await api.logout(); draw(); };
      return onChange(me.user);
    }
    el.innerHTML = `<form class="signin"><span class="who">Sign in with your Paragon account (made with <code>paragon users add NAME</code>):</span>
      <input name="name" placeholder="Name" autocomplete="username" required>
      <input name="password" type="password" placeholder="Password" autocomplete="current-password" required>
      <button>Sign in</button><span class="err"></span></form>`;
    const f = el.querySelector("form");
    f.onsubmit = async e => {
      e.preventDefault();
      try { await api.login(f.name.value, f.password.value); draw(); }
      catch (err) { f.querySelector(".err").textContent = err.message; }
    };
    onChange(null);
  };
  await draw();
}

// built-in schemes plus yours ("mine:<id>")
export async function allSchemes() {
  const base = await fetch("/schemes.json").then(r => r.json());
  const p = await api.profile();
  return [...(p?.schemes || []).map(s => ({ ...s, id: "mine:" + s.id, name: "★ " + s.name })), ...base];
}
