// Shared by the app's pages (index.html: the library, canvas.html: the canvas, motion.html: films and their pieces,
// video.html and video-canvas.html: editing their own footage, grade.html: colour grading).
import { account, allSchemes, api as profileApi, esc } from "../make/make.js";
export { esc, allSchemes };

async function call(method, path, body, raw) {
  const r = await fetch(path, { method, credentials: "same-origin",
    headers: raw ? { "X-Jevd": "1" } : { "Content-Type": "application/json", "X-Jevd": "1" },
    body: raw ? body : body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({ error: `server said ${r.status}` }));
  if (!r.ok) throw new Error(j.error || `server said ${r.status}`);
  return j;
}
const get = p => fetch(p, { credentials: "same-origin" }).then(async r => {
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `server said ${r.status}`);
  return j;
});

export const api = {
  me: profileApi.me,
  profile: profileApi.profile,
  projects: () => get("/api/projects").then(j => j.projects),
  create: (name, brief, kind = "site", mylib) => call("POST", "/api/projects", { name, brief, kind, mylib }),
  createPrint: (name, brief, template, fields, mylib) => call("POST", "/api/projects", { name, brief, kind: "print", template, fields, mylib }),
  print: pid => get(`/api/projects/${pid}/print`),
  setPrint: (pid, values) => call("PATCH", `/api/projects/${pid}/print`, { values }),
  renderPrint: pid => call("POST", `/api/projects/${pid}/print/render`),
  project: pid => get(`/api/projects/${pid}`),
  status: pid => get(`/api/projects/${pid}/status`),
  importSite: (pid, url) => call("POST", `/api/projects/${pid}/import`, { url }),
  importState: pid => get(`/api/projects/${pid}/import`),
  patch: (pid, d) => call("PATCH", `/api/projects/${pid}`, d),
  chat: (pid, text) => call("POST", `/api/projects/${pid}/chat`, { text }),
  stop: pid => call("POST", `/api/projects/${pid}/stop`),
  comment: (pid, c) => call("POST", `/api/projects/${pid}/comments`, c),
  setComment: (pid, cid, d) => call("PATCH", `/api/projects/${pid}/comments/${cid}`, d),
  dropComment: (pid, cid) => call("DELETE", `/api/projects/${pid}/comments/${cid}`),
  dropAsset: (pid, name) => call("DELETE", `/api/projects/${pid}/assets/${encodeURIComponent(name)}`),
  // Your library (tools/mylibrary.py)
  library: () => get("/api/library"),
  libraryPicker: kind => get(`/api/library/picker?kind=${encodeURIComponent(kind)}`),
  libraryJob: () => get("/api/library/job"),
  setBrand: d => call("PATCH", "/api/library/brand", d),
  brandFromSite: url => call("POST", "/api/library/brand/from-site", { url }),
  styleFromLink: (url, name, source) => call("POST", "/api/library/styles/from-link", { url, name, source }),
  styleFromProject: (pid, name) => call("POST", "/api/library/styles/from-project", { pid, name }),
  setStyle: (id, d) => call("PATCH", `/api/library/styles/${encodeURIComponent(id)}`, d),
  dropStyle: id => call("DELETE", `/api/library/styles/${encodeURIComponent(id)}`),
  setMedia: (name, d) => call("PATCH", `/api/library/media/${encodeURIComponent(name)}`, d),
  dropMedia: name => call("DELETE", `/api/library/media/${encodeURIComponent(name)}`),
  keepUpload: (pid, name) => call("POST", "/api/library/keep", { pid, name }),
  share: (to, what, on = true) => call("POST", "/api/library/share", { to, what, on }),
  uploadMedia: (name, file, onProgress) => rawPut(`/api/library/media/${encodeURIComponent(name)}`, file, onProgress),
  // raw upload with progress (fetch has no upload progress)
  upload: (pid, name, file, onProgress) => new Promise((ok, fail) => {
    const x = new XMLHttpRequest();
    x.open("PUT", `/api/projects/${pid}/assets/${encodeURIComponent(name)}`);
    x.setRequestHeader("X-Jevd", "1");
    x.upload.onprogress = e => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch {}
      x.status < 300 ? ok(j) : fail(new Error(j.error || `server said ${x.status}`)); };
    x.onerror = () => fail(new Error("upload failed (connection)"));
    x.send(file);
  }),
};

function rawPut(path, file, onProgress) {
  return new Promise((ok, fail) => {
    const x = new XMLHttpRequest();
    x.open("PUT", path);
    x.setRequestHeader("X-Jevd", "1");
    x.upload.onprogress = e => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch {}
      x.status < 300 ? ok(j) : fail(new Error(j.error || `server said ${x.status}`)); };
    x.onerror = () => fail(new Error("upload failed (connection)"));
    x.send(file);
  });
}

// "From your library" on a new-project page: a style of theirs (or shared with them) and their brand kit, kept in
// draft.mylib = {style, brand, media} and sent with the project's picks. A style marked default is pre-picked.
export async function libraryPicker(el, kind, draft, keep) {
  let pk;
  try { pk = await api.libraryPicker(kind); } catch { el.hidden = true; return; }
  if (!draft.mylib) { draft.mylib = { style: pk.default || "", brand: pk.brand, media: true }; keep(); }
  const draw = () => {
    const m = draft.mylib;
    if (!pk.styles.length && !pk.brand && !pk.media) {
      el.innerHTML = `<div class="mylib empty"><b>Your library</b> <span class="muted">Keep your brand, photos and styles
        once and use them on every project.</span> <a href="mine.html">Start your library →</a></div>`;
      return;
    }
    el.innerHTML = `<div class="mylib"><b>From your library</b> <a class="muted" href="mine.html" style="font-size:12px">manage ↗</a>
      <label>Style <select class="st"><option value="">None: the picks below</option>${pk.styles.map(s =>
        `<option value="${esc(s.ref)}" ${m.style === s.ref ? "selected" : ""}>${esc(s.name)}${s.by ? ` (shared by ${esc(s.by)})` : ""}${s.default ? " ★" : ""}</option>`).join("")}</select></label>
      ${pk.brand ? `<label class="chk"><input type="checkbox" class="br" ${m.brand ? "checked" : ""}> Brand kit${pk.brand_name ? `: ${esc(pk.brand_name)}` : ""}</label>` : ""}
      ${pk.media ? `<label class="chk"><input type="checkbox" class="md" ${m.media ? "checked" : ""}> My media (${pk.media})</label>` : ""}</div>`;
    el.querySelector(".st").onchange = e => { draft.mylib.style = e.target.value; keep(); };
    el.querySelector(".br")?.addEventListener("change", e => { draft.mylib.brand = e.target.checked; keep(); });
    el.querySelector(".md")?.addEventListener("change", e => { draft.mylib.media = e.target.checked; keep(); });
  };
  draw();
}

let catalogP;
export const catalog = () => (catalogP ||= fetch("catalog.json").then(r => r.json()));

// where beta testers report problems (a new GitHub issue, title filled in)
export const FEEDBACK = "https://github.com/slumpsod/jev-design/issues/new?title=" + encodeURIComponent("Beta feedback: ");

// the top bar: brand, the pages, the account. Resolves with the signed-in name; if nobody is signed in,
// the page body is replaced by a sign-in box (the app saves everything to the person's projects).
export async function shell(page, pid) {
  const top = document.querySelector(".top");
  top.innerHTML = `<a class="brand" href="/"><b>Pantheon</b></a>
    <nav class="nav"><a href="./${pid ? "?p=" + pid : ""}" class="${page === "library" ? "on" : ""}">Library</a>
    <a href="${pid ? "canvas.html?p=" + pid : "./"}" class="${page === "canvas" ? "on" : ""}">Canvas</a>
    <a href="motion.html${pid ? "?p=" + pid : ""}" class="${page === "motion" ? "on" : ""}">Motion</a>
    <a href="video.html" class="${page === "video" ? "on" : ""}">Video</a>
    <a href="grade.html${pid ? "?p=" + pid : ""}" class="${page === "grade" ? "on" : ""}">Grade</a>
    <a href="print.html" class="${page === "print" ? "on" : ""}">Print</a>
    <a href="mine.html" class="${page === "mine" ? "on" : ""}">Your library</a></nav>
    <div class="acct"></div><a class="fb" href="${FEEDBACK}" target="_blank" rel="noopener" title="Something broken, confusing or good? Tell us (a GitHub issue)"><span class="wide">Beta · </span>feedback</a>`;
  const acct = top.querySelector(".acct");
  const nav = top.querySelector(".nav");          // on a phone the tabs scroll: show the page's tab, and that there are more
  const edge = () => { nav.classList.toggle("more", nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 4);
    nav.classList.toggle("less", nav.scrollLeft > 4); };
  nav.addEventListener("scroll", edge, { passive: true });
  requestAnimationFrame(() => { nav.querySelector("a.on")?.scrollIntoView({ inline: "nearest", block: "nearest" }); edge(); });
  return new Promise(resolve => {
    let gate = null;
    account(acct, user => {
      if (user) {
        if (gate) location.reload();
        return resolve(user);
      }
      if (gate) return;
      gate = document.createElement("div");
      gate.className = "gate";
      gate.innerHTML = `<h1>Build a website with Jev</h1>
        <p class="muted">Pick features from the library, then watch Jev, the AI running on your own computer, build your site
        on the canvas. Talk to it and pin comments on anything as it works.</p><div class="slot"></div>`;
      document.querySelectorAll("body > :not(.top):not(script)").forEach(el => el.hidden = true);
      document.body.append(gate);
      acct.innerHTML = "";
      account(gate.querySelector(".slot"), u => u && location.reload());
    });
  });
}

// the print templates' CONFIG fields, in words (print.html, print-canvas.html); `long` ones get a text box
export const PRINT_FIELDS = {
  name: "Name", title: "Job title", company: "Company", tagline: "Tagline", phone: "Phone", email: "Email", web: "Website",
  address: "Address", coords: "Corner line (coordinates, a year, a motto)", kicker: "Small label", headline: "Headline",
  subhead: "Under the headline", point1: "Point 1", point2: "Point 2", point3: "Point 3", when: "When", where: "Where",
  contact: "Contact line", scan: "Beside the QR code", scan_note: "Small print by the QR code", dot: "Dot spacing (mm)",
  pattern: "Pattern number (each draws a different one)",
};
export const PRINT_LONG = new Set(["address", "coords", "subhead"]);
export const PRINT_COLOURS = { bg: "Paper", ink: "Ink", accent: "Accent", "on-accent": "Text on accent", foil: "Foil (on screen)", muted: "Muted" };

export const kb = n => n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
