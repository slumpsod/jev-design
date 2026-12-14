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
  create: (name, brief, kind = "site") => call("POST", "/api/projects", { name, brief, kind }),
  createPrint: (name, brief, template, fields) => call("POST", "/api/projects", { name, brief, kind: "print", template, fields }),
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
    <a href="print.html" class="${page === "print" ? "on" : ""}">Print</a></nav>
    <div class="acct"></div><a class="fb" href="${FEEDBACK}" target="_blank" rel="noopener" title="Something broken, confusing or good? Tell us (a GitHub issue)"><span class="wide">Beta · </span>feedback</a>`;
  const acct = top.querySelector(".acct");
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
