// Starter pages: apply a colour scheme (library/schemes.json, or the signed-in person's own) and a font pair (demo
// kit), show the feature slots, and offer a small switcher so a person can try schemes on the layout.
//   ?scheme=<id>   pick a scheme (default: <html data-scheme>); "mine:<id>" is one of your saved schemes
//   ?roles=<json>  colours given directly ({"bg":"#..",...}), e.g. a scheme being made
//   ?fonts=<pair>  studio | grotesk | editorial | brutal | luxe | tech (default: the scheme's)
//   ?only=2,5      show only these top-level sections (0-based, in page order): how a custom template is previewed
//   ?slots=0       hide the feature-slot labels        ?clean=1  no switcher (screenshots, clips, previews)
// A parent page (the scheme maker) can post {type: "jevd-scheme", roles, fonts} to recolour live.
// window.__sections lists the page's sections: [{index, label}] (the template maker reads it).
import { fonts } from "../demo-kit/kit.js";

const url = new URLSearchParams(location.search);
const root = document.documentElement;
const ROLES = ["bg", "surface", "ink", "muted", "line", "accent", "on-accent"];
const HEX = /^#[0-9a-fA-F]{6}$/;
const FONT_SETS = ["studio", "grotesk", "editorial", "brutal", "luxe", "tech"];
const SCHEMES = await fetch(new URL("../schemes.json", import.meta.url)).then(r => r.json());
try {                                               // your own schemes, when the gallery server knows you
  const who = await fetch("/api/me", { credentials: "same-origin" }).then(r => r.ok ? r.json() : {});
  const me = who.user ? await fetch("/api/profile", { credentials: "same-origin" }) : { ok: false };
  if (me.ok) for (const s of (await me.json()).schemes || []) SCHEMES.unshift({ ...s, id: "mine:" + s.id, name: "★ " + s.name });
} catch { /* a plain file server: built-in schemes only */ }

function setRoles(roles, mode) {
  for (const k of ROLES) if (HEX.test(roles?.[k] || "")) root.style.setProperty(`--${k}`, roles[k]);
  if (mode) root.dataset.mode = mode;
}

export function applyScheme(id, fontPair) {
  const s = SCHEMES.find(x => x.id === id) || SCHEMES.find(x => x.id === root.dataset.scheme) || SCHEMES.find(x => !x.id.startsWith("mine:"));
  setRoles(s.roles, s.mode);
  root.dataset.activeScheme = s.id;
  const f = FONT_SETS.includes(fontPair) ? fontPair : s.fonts;
  fonts(f);
  root.dataset.activeFonts = f;
  return s;
}

applyScheme(url.get("scheme") || root.dataset.scheme, url.get("fonts"));
if (url.get("roles")) {
  try { setRoles(JSON.parse(url.get("roles"))); } catch { /* ignore a broken roles param */ }
}
if (url.get("slots") === "0") root.classList.add("no-slots");

// the page's sections: the top-level blocks of <body> (header, sections, bands, footer), not scripts or overlays
const blocks = [...document.body.children].filter(el => !["SCRIPT", "STYLE", "TEMPLATE"].includes(el.tagName));
window.__sections = blocks.map((el, index) => {
  const head = el.querySelector("h1, h2, h3, .logo, .label");
  const name = el.id || [...el.classList].find(c => !["wrap", "grid", "rule"].includes(c)) || el.tagName.toLowerCase();
  const slots = [el, ...el.querySelectorAll("[data-slot]")].filter(s => s.dataset?.slot).map(s => s.dataset.slot.split("|"));
  return { index, label: `${name}${head ? ": " + head.textContent.trim().slice(0, 40) : ""}`, slots };
});
if (url.get("only") !== null && url.get("only") !== "") {
  const keep = new Set(url.get("only").split(",").map(Number));
  blocks.forEach((el, i) => { if (!keep.has(i)) el.style.display = "none"; });
}

// every [data-slot="feature-a|feature-b"] gets a label naming the library features that fit there
for (const el of document.querySelectorAll("[data-slot]")) {
  const tag = document.createElement("span");
  tag.className = "slot-tag";
  tag.textContent = "slot: " + el.dataset.slot.split("|").join(" / ");
  el.append(tag);
}

addEventListener("message", e => {
  if (e.origin !== location.origin || e.data?.type !== "jevd-scheme") return;
  setRoles(e.data.roles, e.data.mode);
  if (FONT_SETS.includes(e.data.fonts) && e.data.fonts !== root.dataset.activeFonts) { fonts(e.data.fonts); root.dataset.activeFonts = e.data.fonts; }
  if ("slots" in e.data) root.classList.toggle("no-slots", !e.data.slots);
});

if (!url.get("clean")) {
  const bar = document.createElement("div");
  bar.className = "starter-switch";
  const opt = (v, t, on) => `<option value="${v}"${on ? " selected" : ""}>${t}</option>`;
  bar.innerHTML = `<select aria-label="Colour scheme">${SCHEMES.map(s => opt(s.id, `${s.name} (${s.mode})`, s.id === root.dataset.activeScheme)).join("")}</select>
    <select aria-label="Fonts">${FONT_SETS.map(f => opt(f, f, f === root.dataset.activeFonts)).join("")}</select>
    <button type="button" aria-pressed="true">slots</button>`;
  const [sch, fnt] = bar.querySelectorAll("select");
  const go = () => { applyScheme(sch.value, fnt.value); const u = new URL(location); u.searchParams.set("scheme", sch.value); u.searchParams.set("fonts", fnt.value); u.searchParams.delete("roles"); history.replaceState(null, "", u); };
  sch.onchange = () => { fnt.value = SCHEMES.find(s => s.id === sch.value).fonts; go(); };
  fnt.onchange = go;
  bar.querySelector("button").onclick = e => { const off = root.classList.toggle("no-slots"); e.target.setAttribute("aria-pressed", String(!off)); };
  document.body.append(bar);
}
window.__demoReady = true;
