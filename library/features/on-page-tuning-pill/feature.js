// library/features/on-page-tuning-pill/feature.js
//
// The scene admits it is tunable. A one-word capsule in a corner opens into a hairline panel of colour chips and
// range sliders, each naming a real parameter and printing its current number; every control writes where the
// page says - a scene uniform, a CSS custom property, or a callback - so the visitor tunes the same material the
// code does. The panel folds back to its label when the visit stops using it. Our own build after the "customize
// me" sliders described in library/sources/sites/noomo.yaml; none of that site's copy, code or assets are used.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "label": "tune", "corner": "bottom-right",       // bottom-right | bottom-left | top-right | bottom-center
  "pill-height": 34, "panel-width": 320,
  "open-mode": "hover-and-click",                   // click | hover | hover-and-click
  "controls": [],                                   // [{name, value, min, max, step, unit, kind: range|colour,
  //                                                    cssVar, uniform, set(v)] - the page names what can move
  "swatch-count": 4, "swatch-size": 28,
  "slider-track": "filled",                         // hairline | filled | stepped
  "fill-colour": "#000000", "panel-ink": "#000000", "panel-fill": "#ffffff",
  "label-style": "mono-micro",                      // mono-micro | sentence | none
  "value-readout": true, "apply-to": "both",        // uniform | css-var | both
  "focus-ring": true, "reset-button": true, "persist": "visit",   // none | visit | local-storage
  "idle-collapse": 8, "min-target": 44, "clamp-guard": true,
  "hide-when": "never",                             // never | reduced-motion | narrow
  "uniforms": null,                                 // the THREE uniform map the controls write, if apply-to says so
  "key": "jev-tune",                                // localStorage key when persist is local-storage
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const clampn = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document.body;
  const store = k["persist"] === "local-storage" ? (() => { try { return JSON.parse(localStorage.getItem(k["key"]) || "{}"); } catch { return {}; } })() : {};
  const ctl = (k["controls"] || []).map((c) => ({ ...c, value: store[c.name] ?? c.value, at: c.value }));
  const hide = k["hide-when"] === "reduced-motion" && reducedMotion
    || k["hide-when"] === "narrow" && innerWidth < 700;

  const pill = document.createElement("button");
  pill.className = "on-page-tuning-pill";
  pill.type = "button";
  pill.setAttribute("aria-label", `${k["label"]}: open the tuning panel`);
  pill.innerHTML = `<span class="otp-label">${esc(k["label"])}</span><span class="otp-mark" aria-hidden="true"></span>`;
  const panel = document.createElement("section");
  panel.className = "on-page-tuning-panel";
  panel.setAttribute("aria-label", "Scene controls");
  panel.hidden = true;
  const style = () => {
    const s = (el) => { el.style.setProperty("--otp-height", k["pill-height"] + "px");
      el.style.setProperty("--otp-width", k["panel-width"] + "px");
      el.style.setProperty("--otp-paint", k["fill-colour"]); el.style.setProperty("--otp-ink", k["panel-ink"]);
      el.style.setProperty("--otp-fill", k["panel-fill"]); el.dataset.corner = k["corner"]; };
    s(pill); s(panel);
  };
  style();
  host.append(pill, panel);
  if (hide) { pill.hidden = true; panel.hidden = true; }

  const rows = [];
  function paint(c, v) {
    const row = c.row || {};
    if (k["clamp-guard"] && c.kind !== "colour") v = clampn(v, (c.min ?? 0), (c.max ?? 1));
    c.value = v;
    if (k["apply-to"] !== "css-var" && c.uniform && k["uniforms"]?.[c.uniform]) {
      const u = k["uniforms"][c.uniform];
      if (u && typeof u === "object" && "value" in u) u.value = v; else if (u) u.set?.(v);
    }
    if (k["apply-to"] !== "uniform" && c.cssVar) document.documentElement.style.setProperty(c.cssVar, String(v));
    try { c.set && c.set(v, c); } catch (e) { console.warn("tune:", e); }
    if (row.out) row.out.textContent = c.kind === "colour" ? String(v).toUpperCase()
      : `${(+v).toFixed(c.step && c.step >= 1 ? 0 : 2)}${c.unit && c.unit !== "colour" ? c.unit : ""}`;
    if (row.fill) row.fill.style.width = `${(((v - (c.min ?? 0)) / ((c.max ?? 1) - (c.min ?? 0))) * 100).toFixed(1)}%`;
    if (row.input && +row.input.value !== +v) row.input.value = v;
    if (row.chips) [...row.chips.children].forEach((ch) => ch.classList.toggle("otp-on", ch.dataset.hex === String(v).toLowerCase()));
    if (k["persist"] === "local-storage") { store[c.name] = v; try { localStorage.setItem(k["key"], JSON.stringify(store)); } catch {} }
  }
  function paintUI(c) {       // refresh a row's readout and fill without writing the value anywhere
    const row = c.row, v = c.value;
    if (row.out) row.out.textContent = c.kind === "colour" ? String(v).toUpperCase() : `${(+v).toFixed(c.step && c.step >= 1 ? 0 : 2)}${c.unit && c.unit !== "colour" ? c.unit : ""}`;
    if (row.fill) row.fill.style.width = `${(((v - (c.min ?? 0)) / ((c.max ?? 1) - (c.min ?? 0))) * 100).toFixed(1)}%`;
    if (row.chips) [...row.chips.children].forEach((ch) => ch.classList.toggle("otp-on", ch.dataset.hex === String(v).toLowerCase()));
  }
  function build() {
    panel.innerHTML = "";
    rows.length = 0;
    ctl.forEach((c, i) => {
      const row = document.createElement("div");
      row.className = "otp-row" + (c.kind === "colour" ? " otp-colour" : "");
      const lab = document.createElement("span"); lab.className = "otp-name"; lab.textContent = k["label-style"] === "none" ? "" : c.name;
      if (k["label-style"] === "sentence") lab.style.cssText = "text-transform:none;letter-spacing:0";
      c.row = row;
      const out = document.createElement("output"); out.className = "otp-out";
      row.append(lab, out);
      if (c.kind === "colour") {
        const chips = document.createElement("span"); chips.className = "otp-chips";
        chips.style.setProperty("--otp-swatch", k["swatch-size"] + "px");
        const n = Math.max(0, k["swatch-count"]);
        for (let s = 0; s < n; s++) {
          const chip = document.createElement("button");
          const hexv = c.palette?.[s] ?? shade(c.at, n > 1 ? (s / (n - 1)) * 2 - 1 : 0);
          chip.type = "button"; chip.className = "otp-chip"; chip.dataset.hex = hexv.toLowerCase(); chip.style.background = hexv;
          chip.setAttribute("aria-label", `${c.name}: ${hexv}`);
          chip.addEventListener("click", () => paint(c, hexv));
          chips.appendChild(chip);
        }
        row.appendChild(chips);
        row.out = out; row.chips = chips;
      } else {
        const track = document.createElement("span"); track.className = "otp-track otp-" + k["slider-track"];
        const fill = document.createElement("i"); track.appendChild(fill);
        const input = document.createElement("input");
        input.type = "range"; input.min = c.min ?? 0; input.max = c.max ?? 1; input.step = c.step ?? 0.01;
        input.value = c.value; input.setAttribute("aria-label", c.name);
        input.setAttribute("aria-valuemin", input.min); input.setAttribute("aria-valuemax", input.max);
        input.addEventListener("input", () => { input.setAttribute("aria-valuenow", input.value); paint(c, Number(input.value)); });
        track.appendChild(input);
        row.appendChild(track);
        row.out = out; row.fill = fill; row.input = input;
      }
      if (!k["value-readout"]) out.hidden = true;
      panel.appendChild(row);
      rows.push(row);
      paintUI(c);
    });
    if (k["reset-button"]) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "otp-reset"; b.textContent = "reset";
      b.setAttribute("aria-label", "reset the scene controls");
      b.addEventListener("click", () => ctl.forEach((c) => paint(c, c.at)));
      panel.appendChild(b);
    }
  }
  build();

  // -- open and close: the capsule is the only thing on screen when the panel is not wanted --------------
  let open = false, idle = 0;
  function fold(now = true) { panel.hidden = true; open = false; pill.classList.remove("otp-open"); pill.setAttribute("aria-expanded", "false"); }
  function show() {
    if (open) return;
    open = true; panel.hidden = false; pill.classList.add("otp-open"); pill.setAttribute("aria-expanded", "true");
    
    bump();
  }
  function bump() {
    clearTimeout(idle);
    if (k["idle-collapse"] > 0) idle = setTimeout(() => fold(), k["idle-collapse"] * 1000);
  }
  pill.addEventListener("click", (e) => { e.preventDefault(); open ? fold() : show(); });
  if (k["open-mode"] === "hover" || k["open-mode"] === "hover-and-click") pill.addEventListener("pointerenter", show);
  pill.addEventListener("focus", show);
  pill.addEventListener("pointerenter", bump);
  panel.addEventListener("pointerenter", bump);
  panel.addEventListener("pointerdown", bump);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && open) fold(); }, false);
  if (coarsePointer) { pill.style.minWidth = pill.style.minHeight = k["min-target"] + "px"; }

  const api = {
    ok: true, pill, panel,
    values() { return Object.fromEntries(ctl.map((c) => [c.name, c.value])); },
    open(showNow = false) { if (showNow) show(); return api; },
    fold() { fold(); return api; },
    set(name, v) { const c = ctl.find((x) => x.name === name); if (c) paint(c, v); return api; },
    uniforms(map) { k["uniforms"] = map; ctl.forEach((c) => paint(c, c.value)); return api; },
    update(next) { Object.assign(k, next); style(); build(); ctl.forEach((c) => paint(c, c.value)); return api; },
    destroy() { pill.remove(); panel.remove(); },
  };
  fold();
  return api;
}
function shade(hexv, f) {                       // f in -1..1: darker to lighter, in the chip's own ramp
  const m = /^#?([0-9a-f]{3,6})$/i.exec(String(hexv || "#000000"));
  let n = parseInt(m ? m[1] : "000000", 16);
  const L = n >> 16 & 255, M = n >> 8 & 255, S = n & 255;
  const t = f < 0 ? 0 : 255, a = Math.abs(f);
  const ch = (v) => Math.round(v + (t - v) * a * 0.55);
  return "#" + [ch(L), ch(M), ch(S)].map((v) => v.toString(16).padStart(2, "0")).join("");
}
