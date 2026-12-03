// library/features/live-clock-dial/feature.js
//
// The hero is a working clock built from DOM and SVG: one rAF loop, ONE truth. Every frame reads Date() once
// and derives three hand angles and four corner strings from that single reading, so a hand can never disagree
// with the digits beside it. Hands are absolutely positioned bars rotating about the dial centre; markers are
// SVG circles placed by cos/sin; the face is one radial-gradient layer. No canvas, no WebGL - the studied page's
// empty canvas list is accurate, and this rig renders the same way in software.
//
// Our own build of the technique recorded in library/sources/sites/petrillo.yaml (study only - none of that
// site's markup, copy, code, fonts or assets are used). No third-party code: the YAML's `needs:` stays empty, so
// the entrance sweep is eased by the cubic-bezier solver below rather than by an animation library.
//
// Published contract: writes --clock-h / --clock-m / --clock-s (degrees) and --clock-face-t (0..1 sweep
// progress) on its host, and fires "jev:clock-tick" / "jev:clock-minute" CustomEvents on the host with
// { detail: { strength } } - which is how synth-oscillator-sfx can be told to sound without importing anything.

function bezier(x1, y1, x2, y2) {                       // cubic-bezier(x1,y1,x2,y2) as a 0..1 -> 0..1 function
  const px = (t) => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  const py = (t) => 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  return (x) => { let t = x;
    for (let i = 0; i < 16; i++) { const e = px(t) - x; if (Math.abs(e) < 1e-4) break; t = Math.min(1, Math.max(0, t - e * 0.5)); }
    return py(t); };
}
const EASE_SWEEP = bezier(0.32, 0.72, 0.16, 1);         // the page's one shared ease, from the site entry
const MONTHS = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
const WEEKDAYS = ["SUN","MON","TUE","WED","THU","FRI","SAT"];
const pad2 = (n) => String(n).padStart(2, "0");

export const defaults = {
  "clock-source": "local-time",           // | utc | fixed-moment | count-up-from-load | countdown-to-moment
  target: null,                           // an ISO string or Date for the two moment sources
  "second-sweep": "smooth",               // | once-per-second | half-tick
  "hour-format": "24h",                  // | 12h | no-hour-hand
  "numeral-set": ["hour", "minute", "month", "day"],   // which four readings live in the corners; weekday|week|year|am-pm|blank
  "numeral-size": 20,                   // artboard units -> calc(N * --u)
  "numeral-pad": true,
  "tabular-figures": true,
  "dial-hours": 12,                       // hours in one turn of the hour hand: 12 | 24
  "hand-lengths": [0.52, 0.8, 0.94],      // hour, minute, second: share of the dial radius
  "drag-hands": true,                     // grab a hand and swing it; it springs back to the real time
  "hand-count": 3,
  "dial-radius": 19,                    // artboard units; the circle markers and hand tips sit on
  "marker-count": 12,
  "marker-size": 1.2,
  "face-disc": "soft-disc",             // | hard-disc | none
  "face-blur": 26,                      // px blur on the disc edge
  "sweep-in": true,
  "sweep-duration": 1.5,
  "sweep-delay": 0.45,
  "hand-stroke": 0.5,
  "hand-colour": null,                  // null = the page accent (--accent)
  "tick-sound": false,
  "pause-offscreen": true,
  "idle-freeze": false,
  "numeral-crop": "let-crop",           // | always-inside | hug-edge
  "aria-reading": "dial",               // | live | none
  unit: null,                           // px; null = read --u off the host, else min(vw,vh)/19
};

// ONE truth: the only place angles and strings are computed. Hands, markers, corners and any cached state
// all read its result.
function readMoment(k, now) {
  let d = now;
  if (k["clock-source"] === "utc") d = new Date(now.getTime() + now.getTimezoneOffset() * 60000);
  let ms = d.getMilliseconds(), s = d.getSeconds(), m = d.getMinutes(), h = d.getHours(), day = d.getDate();
  if (k["clock-source"] === "count-up-from-load") {                 // the page's own age, as a dial
    const e = Math.max(0, (now - k.__boot) / 1000);
    ms = Math.floor((e % 1) * 1000); s = Math.floor(e) % 60; m = Math.floor(e / 60) % 60; h = Math.floor(e / 3600) % 24;
  } else if (k["clock-source"] === "countdown-to-moment") {           // what is left of it
    const left = Math.max(0, (new Date(k.target) - now) / 1000);
    ms = Math.floor((left % 1) * 1000); s = Math.floor(left) % 60; m = Math.floor(left / 60) % 60; h = Math.floor(left / 3600) % 24; day = Math.floor(left / 86400);
  } else if (k["clock-source"] === "fixed-moment") {
    d = new Date(k.target); ms = d.getMilliseconds(); s = d.getSeconds(); m = d.getMinutes(); h = d.getHours(); day = d.getDate();
  }
  if (k["second-sweep"] === "once-per-second") ms = 0;
  else if (k["second-sweep"] === "half-tick") ms = (s % 2) * 500;
  const sec = s * 6 + ms * 0.006;                          // degrees, continuous
  const min = m * 6 + s * 0.1;
  const hour = h % (+k["dial-hours"] || 12) * 360 / (+k["dial-hours"] || 12) + m * 6 / (+k["dial-hours"] || 12);
  const corner = {
    hour: (k["hour-format"] === "24h") ? pad2(h) : String(h % 12 || 12),
    minute: pad2(m), month: MONTHS[d.getMonth()], day: pad2(day),
    weekday: WEEKDAYS[d.getDay()], week: pad2(Math.ceil((day + 6 - d.getDay()) / 7)),
    year: pad2(d.getFullYear() % 100), "am-pm": h < 12 ? "AM" : "PM", blank: "",
    h: h, m: m, s: s,
  };
  if (!k["numeral-pad"]) { corner.hour = corner.hour.replace(/^0/, "") || "0"; corner.day = corner.day.replace(/^0/, "") || "0"; }
  return { sec, min, hour, corner, ms };
}

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const NS = "http://www.w3.org/2000/svg";
  let raf = 0, visible = true, seen = { sec: -1, min: -1, hour: -1 }, lastSecond = -1, lastMinute = -1;
  let strings = {}, hands = [], markerEls = [], cornerEls = [], svg = null, disc = null, dial = null;
  const cornerOrder = ["top-left", "top-right", "bottom-left", "bottom-right"];

  function unit() {
    if (k.unit) return +k.unit;
    const raw = getComputedStyle(host).getPropertyValue("--u").trim();
    if (/^[\d.]+(px)?$/.test(raw)) return parseFloat(raw);
    if (raw) {                                             // a vmin, a clamp(), a calc(): let the page resolve it
      const probe = document.createElement("i"); probe.style.cssText = "position:absolute;visibility:hidden;width:var(--u)"; host.append(probe);
      const px = parseFloat(getComputedStyle(probe).width); probe.remove(); if (px) return px;
    }
    return Math.min(innerWidth, innerHeight) / 19;
  }

  function build() {
    const u = unit();
    dial = document.createElement("div"); dial.className = "live-clock-dial-dial";
    disc = document.createElement("div"); disc.className = "live-clock-dial-disc";
    dial.appendChild(disc);
    svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "live-clock-dial-marks");
    dial.appendChild(svg);
    hands = [];
    for (let i = 0; i < Math.max(1, Math.min(4, Math.round(k["hand-count"]))); i++) {
      const hand = document.createElement("div");
      hand.className = "live-clock-dial-hand live-clock-dial-hand-" + ["h", "m", "s", "x"][i];
      const tip = document.createElement("span"); tip.className = "live-clock-dial-tip";
      hand.appendChild(tip); dial.appendChild(hand); hands.push(hand);
    }
    host.appendChild(dial);
    cornerEls = (k["numeral-set"] || []).slice(0, 4).map((name, i) => {
      const el = document.createElement("div");
      el.className = "live-clock-dial-corner " + cornerOrder[i];
      el.style.fontSize = `calc(${+k["numeral-size"]} * ${u}px)`;
      el.style.fontVariantNumeric = k["tabular-figures"] ? "tabular-nums" : "normal";
      el.dataset.crop = k["numeral-crop"];
      host.appendChild(el); return el;
    });
    layout(u); paintFace();
  }

  // dial geometry: markers by cos/sin on the dial radius, hands as bars about the dial centre
  function layout(u) {
    const r = Math.max(1, +k["dial-radius"]) * u;
    const box = Math.ceil(r * 2 + u * 4);
    dial.style.width = dial.style.height = box + "px";
    svg.setAttribute("viewBox", `${-box / 2} ${-box / 2} ${box} ${box}`);
    svg.replaceChildren();
    markerEls = [];
    const n = Math.max(0, Math.min(60, Math.round(+k["marker-count"])));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      const c = document.createElementNS(NS, "circle");
      c.setAttribute("cx", (Math.cos(a) * r).toFixed(2));
      c.setAttribute("cy", (Math.sin(a) * r).toFixed(2));
      c.setAttribute("r", (Math.max(0.05, +k["marker-size"]) * u * 0.5).toFixed(2));
      svg.appendChild(c); markerEls.push(c);
    }
    const stroke = Math.max(0.08, +k["hand-stroke"]) * u;
    const lengths = [0, 1, 2].map(i => r * (k["hand-lengths"][i] ?? .8)).concat(r * .4);
    hands.forEach((hand, i) => {
      hand.style.width = stroke + "px";
      hand.style.height = lengths[i % lengths.length] + "px";
      hand.style.transformOrigin = `${stroke / 2}px ${stroke / 2}px`;
    });
    if (k["hour-format"] === "no-hour-hand" && hands[0]) hands[0].style.display = "none";
  }

  function paintFace() {
    const u = unit(), r = Math.max(1, +k["dial-radius"]) * u;
    disc.style.width = disc.style.height = (r * 2) + "px";
    disc.style.filter = (k["face-disc"] === "soft-disc") ? `blur(${+k["face-blur"]}px)` : "none";
    disc.style.borderRadius = "50%";
    dial.style.setProperty("--clock-ink", k["hand-colour"] || "var(--accent, currentColor)");
  }

  // The entrance: hands spin up from one full turn short, after a delay - the whole page's choreography
  // starts on this beat, and prefers-reduced-motion simply skips it.
  function sweepAt(now) {
    if (!k["sweep-in"] || reducedMotionNow()) return 1;
    const t = (now - k.__boot) / 1000 - +k["sweep-delay"];
    if (t <= 0) return 0;
    const d = Math.max(0.05, +k["sweep-duration"]);
    if (t >= d) return 1;
    return EASE_SWEEP(t / d);
  }

  function reducedMotionNow() {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function frame() {
    raf = 0;
    if (!visible || (k["pause-offscreen"] && document.hidden)) return;
    const now = new Date(), r = readMoment(k, now);
    const p = sweepAt(now);
    dial.style.setProperty("--clock-face-t", p.toFixed(3));
    const spin = (1 - p) * -360;                          // the one-turn lead-in the sweep unwinds
    const set = [r.hour + spin, r.min + spin, r.sec + spin, r.sec * 1.6 + spin];
    hands.forEach((hand, i) => {
      if (set[i] === undefined) return;
      if (grab !== i && off[i]) { vel[i] += (-off[i] * 130 - vel[i] * 11) * 1 / 60; off[i] += vel[i] / 60; if (Math.abs(off[i]) < .05 && Math.abs(vel[i]) < .5) off[i] = vel[i] = 0; }
      hand.style.transform = `rotate(${(set[i] + (off[i] || 0) + 180).toFixed(2)}deg)`;   // the bar hangs from the centre: 180 turns it up to twelve
    });
    dial.style.setProperty("--clock-h", set[0].toFixed(2) + "deg");
    dial.style.setProperty("--clock-m", set[1].toFixed(2) + "deg");
    dial.style.setProperty("--clock-s", set[2].toFixed(2) + "deg");
    (k["numeral-set"] || []).slice(0, 4).forEach((field, i) => {
      const val = String(r.corner[field] ?? "");
      if (val !== strings[i]) { cornerEls[i].textContent = val; strings[i] = val; }
    });
    if (r.corner.s !== lastSecond) {
      lastSecond = r.corner.s;
      if (k["tick-sound"]) host.dispatchEvent(new CustomEvent("jev:clock-tick", { detail: { strength: 0.25 } }));
      if (k["aria-reading"] === "live") dial.setAttribute("aria-label", `${r.corner.hour}:${r.corner.minute}`);
    }
    if (r.corner.m !== lastMinute) {
      lastMinute = r.corner.m;
      if (k["aria-reading"] !== "none") dial.setAttribute("aria-label", `the clock reads ${r.corner.hour} ${r.corner.minute}`);
      host.dispatchEvent(new CustomEvent("jev:clock-minute", { detail: { strength: 0.6 } }));
    }
    if (k["idle-freeze"] && (k["clock-source"] === "fixed-moment")) return;   // the value can never change again
    raf = requestAnimationFrame(frame);
  }

  function start() { if (!raf) raf = requestAnimationFrame(frame); }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  // a hand can be grabbed and swung; let go, and it springs home past the true time and settles
  const off = [0, 0, 0, 0], vel = [0, 0, 0, 0]; let grab = -1, from = 0, prev = 0;
  const angle = (e) => { const b = dial.getBoundingClientRect(); return Math.atan2(e.clientX - b.left - b.width / 2, -(e.clientY - b.top - b.height / 2)) * 180 / Math.PI; };
  const onDown = (e) => { const i = hands.indexOf(e.target.closest?.(".live-clock-dial-hand")); if (!k["drag-hands"] || i < 0) return; grab = i; from = angle(e) - off[i]; prev = off[i]; vel[i] = 0; e.preventDefault(); host.classList.add("live-clock-dial-grabbing"); };
  const onMove = (e) => { if (grab < 0) return; let a = angle(e) - from; a -= Math.round((a - off[grab]) / 360) * 360; vel[grab] = (a - prev) * 30; prev = off[grab] = a; };
  const onUp = () => { grab = -1; host.classList.remove("live-clock-dial-grabbing"); };
  addEventListener("pointerdown", onDown); addEventListener("pointermove", onMove); addEventListener("pointerup", onUp); addEventListener("pointercancel", onUp);

  let io = null;
  build(); k.__boot = Date.now();
  if (k["pause-offscreen"]) {
    io = new IntersectionObserver((es) => { visible = es.some(e => e.isIntersecting); if (visible) start(); else stop(); });
    io.observe(dial);
  }
  const onVis = () => { if (document.hidden) stop(); else start(); };
  document.addEventListener("visibilitychange", onVis);
  const onResize = () => { const u = unit(); cornerEls.forEach((el) => { el.style.fontSize = `calc(${+k["numeral-size"]} * ${u}px)`; }); layout(u); paintFace(); };
  addEventListener("resize", onResize);
  start();

  return {
    update(next) {
      const was = { ...k }; Object.assign(k, next);
      if (k["numeral-set"] !== was["numeral-set"] || k["numeral-size"] !== was["numeral-size"] ||
          k["numeral-crop"] !== was["numeral-crop"]) {
        cornerEls.forEach((el) => { el.dataset.crop = k["numeral-crop"]; });
        cornerEls.forEach((el, i) => {
          el.style.fontSize = `calc(${+k["numeral-size"]} * ${unit()}px)`;
          el.textContent = ""; strings[i] = "";
        });
      }
      layout(unit()); paintFace(); start();
    },
    state() { const r = readMoment(k, new Date()); return { h: r.corner.h, m: r.corner.m, s: r.corner.s, hands: hands.length, corners: cornerEls.length }; },
    reveal() { k.__boot = Date.now(); start(); },                 // replay the sweep (route changes)
    start, stop,
    destroy() { stop(); io && io.disconnect(); document.removeEventListener("visibilitychange", onVis);
      removeEventListener("pointerdown", onDown); removeEventListener("pointermove", onMove); removeEventListener("pointerup", onUp); removeEventListener("pointercancel", onUp);
      removeEventListener("resize", onResize); dial.remove(); cornerEls.forEach(c => c.remove()); },
  };
}
