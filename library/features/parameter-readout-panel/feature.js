// library/features/parameter-readout-panel/feature.js
// Instrument furniture over a picture that is computed: a hairline panel with a caps title, a pause glyph and range
// rows that are the simulation's real parameters (move one and the picture changes); one value read back from the
// same state, printed large in a ring badge and tied by a hairline leader to a dot on the subject; a framed inset with
// L-shaped corner brackets; a barcode strip with a two-line caption. Positions are percentages of the host, so it
// scales with the artwork it sits on. No library; code ours (studied: motionsites, a public poster only).

export const defaults = {
  title: "Test the rig", rows: [],           // [{ key, label, value 0..1 }]
  "panel-at": [3, 6], "panel-width": 22,      // % of host: left, top; width
  "value-format": "percent",                  // percent | raw
  "state-glyph": "pause",                     // pause | none
  badge: null,                                // { value: (state) => "01", unit: "%", label: "Surface\nwetness", at: [x, y] %, anchor: [x, y] % }
  inset: null,                                // { src, at: [x, y, w] % , ratio }
  barcode: null,                              // { at: [x, y, w] %, caption: "two\nlines" }
  "refresh-time": 0.4,
  "track-colour": "rgba(255,255,255,.45)", "track-fill": "#ffffff", "value-colour": "rgba(255,255,255,.75)",
  "panel-border": "rgba(255,255,255,.35)", "panel-fill": "rgba(255,255,255,.08)", accent: "#07c4f8", ink: "#ffffff",
  "label-size": 11, "leader-width": 1, "badge-size": 8,  // badge-size: % of host width
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root, subs = new Set(), ac = new AbortController();
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  const lay = document.createElement("div"); lay.className = "prp"; host.append(lay);
  const state = Object.fromEntries(k.rows.map((r) => [r.key, r.value])); state.paused = false;
  const css = document.createElement("style"); document.head.append(css);
  const P = (a) => `left:${a[0]}%;top:${a[1]}%`;
  function style() { css.textContent = `.prp{position:absolute;inset:0;pointer-events:none;color:${k.ink};container-type:inline-size;font-family:inherit}
.prp-panel{position:absolute;${P(k["panel-at"])};width:${k["panel-width"]}%;padding:1.4cqw 1.5cqw 1.6cqw;border:1px solid ${k["panel-border"]};background:${k["panel-fill"]};backdrop-filter:blur(2px);pointer-events:auto;box-sizing:border-box}
.prp-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:1.3cqw;font-weight:700;font-size:1.25cqw;line-height:1;text-transform:uppercase;letter-spacing:-.02em}
.prp-glyph{width:1.6cqw;height:1.6cqw;border:0;padding:0;background:rgba(255,255,255,.25);display:grid;place-items:center;cursor:pointer;color:inherit}.prp-glyph svg{width:70%}
.prp-row{display:grid;grid-template-columns:1fr auto;row-gap:.6cqw;margin-top:1.2cqw;font-size:clamp(6px,1.1cqw,${k["label-size"]}px);color:${k["value-colour"]}}.prp-row output{font-variant-numeric:tabular-nums}
.prp-row input{grid-column:1/-1;width:100%;height:max(6px,1.4cqw);margin:0;-webkit-appearance:none;appearance:none;background:linear-gradient(${k["track-fill"]},${k["track-fill"]}) 0/var(--f) 1px no-repeat,linear-gradient(${k["track-colour"]},${k["track-colour"]}) 0/100% 1px no-repeat;cursor:pointer}
.prp-row input::-webkit-slider-thumb{-webkit-appearance:none;width:10px;height:10px;background:${k.ink};border:0}.prp-row input::-moz-range-thumb{width:10px;height:10px;background:${k.ink};border:0;border-radius:0}
.prp svg.prp-lead{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.prp-badge{position:absolute;translate:-50% -50%;display:grid;place-items:center;width:${k["badge-size"]}cqw;aspect-ratio:1.9;border:2px solid ${k.ink};border-radius:999px;font-weight:300;font-size:${k["badge-size"] * .5}cqw;line-height:1;font-variant-numeric:tabular-nums}.prp-badge small{font-size:.5em}
.prp-blab{position:absolute;font-weight:500;font-size:1cqw;line-height:1.15;text-transform:uppercase;white-space:pre;opacity:.85}
.prp-inset{position:absolute;padding:.5cqw}.prp-inset img{display:block;width:100%;aspect-ratio:var(--r);object-fit:cover;background:#ddd;filter:grayscale(1) contrast(1.15)}.prp-inset i{position:absolute;width:.9cqw;height:.9cqw;border:0 solid ${k.accent}}.prp-inset i:nth-of-type(1){left:0;top:0;border-width:2px 0 0 2px}.prp-inset i:nth-of-type(2){right:0;top:0;border-width:2px 2px 0 0}.prp-inset i:nth-of-type(3){left:0;bottom:0;border-width:0 0 2px 2px}.prp-inset i:nth-of-type(4){right:0;bottom:0;border-width:0 2px 2px 0;background:${k.ink}}
.prp-bar{position:absolute}.prp-bar canvas{display:block;width:100%;height:2.6cqw}.prp-bar p{margin:.7cqw 0 0;font-weight:400;font-size:.95cqw;line-height:1.25;white-space:pre;text-align:right;opacity:.9}`; }
  const fmt = (v) => k["value-format"] === "percent" ? Math.round(v * 100) + "%" : (+v).toFixed(2);
  function build() {
    const b = k.badge, ins = k.inset, bc = k.barcode;
    lay.innerHTML = `<div class="prp-panel" role="group" aria-label="${k.title}"><div class="prp-head"><span>${k.title}</span>${k["state-glyph"] === "pause" ? `<button type="button" class="prp-glyph" aria-label="Pause"><svg viewBox="0 0 10 10" fill="currentColor"><rect x="2" y="2" width="2" height="6"/><rect x="6" y="2" width="2" height="6"/></svg></button>` : ""}</div>
${k.rows.map((r) => `<label class="prp-row"><span>${r.label}</span><output>${fmt(state[r.key])}</output><input type="range" min="0" max="1" step="0.01" value="${state[r.key]}" data-k="${r.key}" style="--f:${state[r.key] * 100}%"></label>`).join("")}</div>
${b ? `<svg class="prp-lead" aria-hidden="true"><line stroke="${k.ink}" stroke-width="${k["leader-width"]}"/><circle r="4" fill="${k.ink}"/></svg><div class="prp-badge" style="${P(b.at)}" aria-live="off"><span class="prp-bv"></span></div><div class="prp-blab" style="left:${b.at[0] + k["badge-size"] * .25}%;top:${b.at[1] + k["badge-size"] * .9}%">${b.label || ""}</div>` : ""}
${ins ? `<figure class="prp-inset" style="${P(ins.at)};width:${ins.at[2]}%;margin:0;--r:${ins.ratio || 1.3}"><img src="${ins.src}" alt=""><i></i><i></i><i></i><i></i></figure>` : ""}
${bc ? `<div class="prp-bar" style="${P(bc.at)};width:${bc.at[2]}%"><canvas width="300" height="40"></canvas><p>${bc.caption || ""}</p></div>` : ""}`;
    const cv = lay.querySelector(".prp-bar canvas"); if (cv) { const x = cv.getContext("2d"); let s = 11; x.fillStyle = k.ink; for (let px = 0; px < 300;) { s = (s * 16807) % 2147483647; const w = 1 + (s % 4); if (s % 3) x.fillRect(px, (s % 5 === 0) ? 22 : 0, w, (s % 5 === 0) ? 18 : 40); px += w + 1 + (s % 3); } }
    lead();
  }
  function lead() { const b = k.badge; if (!b) return; const svg = lay.querySelector(".prp-lead"), r = host.getBoundingClientRect(), bw = r.width * k["badge-size"] / 100, ax = b.anchor[0] / 100 * r.width, ay = b.anchor[1] / 100 * r.height, bx = b.at[0] / 100 * r.width, by = b.at[1] / 100 * r.height, ang = Math.atan2(ay - by, ax - bx), ex = bx + Math.cos(ang) * bw / 2, ey = by + Math.sin(ang) * bw / 3.8; const l = svg.querySelector("line"), c = svg.querySelector("circle"); l.setAttribute("x1", ex); l.setAttribute("y1", ey); l.setAttribute("x2", ax); l.setAttribute("y2", ay); c.setAttribute("cx", ax); c.setAttribute("cy", ay); }
  lay.addEventListener("input", (e) => { const i = e.target.closest("input[data-k]"); if (!i) return; state[i.dataset.k] = +i.value; i.style.setProperty("--f", i.value * 100 + "%"); i.previousElementSibling.textContent = fmt(+i.value); subs.forEach((f) => f(state)); }, { signal: ac.signal });
  lay.addEventListener("click", (e) => { const g = e.target.closest(".prp-glyph"); if (!g) return; state.paused = !state.paused; g.setAttribute("aria-label", state.paused ? "Play" : "Pause"); g.innerHTML = state.paused ? '<svg viewBox="0 0 10 10" fill="currentColor"><path d="M3 2l5 3-5 3z"/></svg>' : '<svg viewBox="0 0 10 10" fill="currentColor"><rect x="2" y="2" width="2" height="6"/><rect x="6" y="2" width="2" height="6"/></svg>'; subs.forEach((f) => f(state)); }, { signal: ac.signal });
  const tick = setInterval(() => { const v = lay.querySelector(".prp-bv"); if (v && k.badge?.value) v.innerHTML = `${k.badge.value(state)}<small>${k.badge.unit || ""}</small>`; }, k["refresh-time"] * 1000);
  const ro = new ResizeObserver(lead); ro.observe(host);
  style(); build();
  return { ok: true, state, on(f) { subs.add(f); f(state); return () => subs.delete(f); }, set(key, v) { state[key] = v; build(); subs.forEach((f) => f(state)); },
    update(n) { Object.assign(k, n); style(); build(); }, destroy() { ac.abort(); clearInterval(tick); ro.disconnect(); css.remove(); lay.remove(); } };
}
