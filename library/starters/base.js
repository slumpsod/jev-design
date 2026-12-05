// Starter pages: apply a colour scheme (library/schemes.json) and a font pair (demo kit), show the feature
// slots, and offer a small switcher so a person can try schemes on the layout.
//   ?scheme=<id>   pick a scheme (default: <html data-scheme>)
//   ?fonts=<pair>  studio | grotesk | editorial | brutal | luxe | tech (default: the scheme's)
//   ?slots=0       hide the feature-slot labels        ?clean=1  no switcher (screenshots, clips)
import { fonts } from "../demo-kit/kit.js";

const url = new URLSearchParams(location.search);
const root = document.documentElement;
const SCHEMES = await fetch(new URL("../schemes.json", import.meta.url)).then(r => r.json());
const FONT_SETS = ["studio", "grotesk", "editorial", "brutal", "luxe", "tech"];

export function applyScheme(id, fontPair) {
  const s = SCHEMES.find(x => x.id === id) || SCHEMES.find(x => x.id === root.dataset.scheme) || SCHEMES[0];
  for (const [k, v] of Object.entries(s.roles)) root.style.setProperty(`--${k}`, v);
  root.dataset.mode = s.mode;
  root.dataset.activeScheme = s.id;
  fonts(fontPair || s.fonts);
  root.dataset.activeFonts = fontPair || s.fonts;
  return s;
}

applyScheme(url.get("scheme") || root.dataset.scheme, url.get("fonts"));
if (url.get("slots") === "0") root.classList.add("no-slots");

// every [data-slot="feature-a|feature-b"] gets a label naming the library features that fit there
for (const el of document.querySelectorAll("[data-slot]")) {
  const tag = document.createElement("span");
  tag.className = "slot-tag";
  tag.textContent = "slot: " + el.dataset.slot.split("|").join(" / ");
  el.append(tag);
}

if (!url.get("clean")) {
  const bar = document.createElement("div");
  bar.className = "starter-switch";
  const opt = (v, t, on) => `<option value="${v}"${on ? " selected" : ""}>${t}</option>`;
  bar.innerHTML = `<select aria-label="Colour scheme">${SCHEMES.map(s => opt(s.id, `${s.name} (${s.mode})`, s.id === root.dataset.activeScheme)).join("")}</select>
    <select aria-label="Fonts">${FONT_SETS.map(f => opt(f, f, f === root.dataset.activeFonts)).join("")}</select>
    <button type="button" aria-pressed="true">slots</button>`;
  const [sch, fnt] = bar.querySelectorAll("select");
  const go = () => { applyScheme(sch.value, fnt.value); const u = new URL(location); u.searchParams.set("scheme", sch.value); u.searchParams.set("fonts", fnt.value); history.replaceState(null, "", u); };
  sch.onchange = () => { fnt.value = SCHEMES.find(s => s.id === sch.value).fonts; go(); };
  fnt.onchange = go;
  bar.querySelector("button").onclick = e => { const off = root.classList.toggle("no-slots"); e.target.setAttribute("aria-pressed", String(!off)); };
  document.body.append(bar);
}
window.__demoReady = true;
