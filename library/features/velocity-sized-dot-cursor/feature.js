// library/features/velocity-sized-dot-cursor/feature.js
// The native cursor goes and a small ink dot stands in: it follows on a stiff spring, grows with pointer speed
// (held a moment after a fast move, then settles), shrinks while pressed, and over a [data-cursor-host] turns into
// its variant - "accent" (the accent colour), "label" (a dark chip with the dot and a word, data-cursor-label) or
// "image" (data-cursor-image). Over form fields and [data-cursor-native] the native cursor comes back (the veil).
// Keyboard focus on a host shows the same chip at the element's corner. Fine pointers only. No library; code ours
// (studied: fr-nikastern).

export const defaults = {
  "dot-size": 10, "press-size": 7, "size-min": 6, "size-max": 17, "velocity-max": 60,
  stiffness: 900, damping: 40, "dwell-min": 100, "dwell-max": 200,
  "dot-colour": "#151111", "accent-colour": "#EA2A1E", "chip-colour": "#151111", "chip-ink": "#F8F3F0",
  label: "View case", "label-size": 11, "label-place": "right", // right | left | above | below
  "host-attribute": "data-cursor-host", veil: true, "click-pulse": false, "idle-hide-seconds": 0,
  "hide-native-cursor": true, "keyboard-parity": true,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, ac = new AbortController(), on = { signal: ac.signal, passive: true };
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches, reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const el = document.createElement("div"), css = document.createElement("style"); el.className = "vdc"; el.setAttribute("aria-hidden", "true");
  el.innerHTML = `<i class="vdc-dot"></i><span class="vdc-label"></span><img class="vdc-img" alt="">`; document.head.append(css);
  if (fine) document.body.append(el);
  const dot = el.querySelector(".vdc-dot"), lab = el.querySelector(".vdc-label"), img = el.querySelector(".vdc-img");
  function style() {
    const pl = { right: "left:14px;top:50%;translate:0 -50%", left: "right:14px;top:50%;translate:0 -50%", above: "left:50%;bottom:14px;translate:-50% 0", below: "left:50%;top:14px;translate:-50% 0" }[k["label-place"]];
    css.textContent = `.vdc{position:fixed;left:0;top:0;z-index:2147483646;pointer-events:none;opacity:0;transition:opacity .2s}
.vdc-dot{position:absolute;left:0;top:0;display:block;width:${k["dot-size"]}px;height:${k["dot-size"]}px;border-radius:50%;background:${k["dot-colour"]};translate:-50% -50%;transition:width .18s,height .18s,background .18s}
.vdc-label{position:absolute;${pl};display:none;white-space:nowrap;padding:6px 10px 6px 22px;border-radius:4px;background:${k["chip-colour"]};color:${k["chip-ink"]};font:500 ${k["label-size"]}px/1 var(--mono,ui-monospace,monospace);letter-spacing:.04em;text-transform:uppercase;box-shadow:0 6px 18px rgba(0,0,0,.25)}
.vdc-label::before{content:"";position:absolute;left:9px;top:50%;width:6px;height:6px;margin-top:-3px;border-radius:50%;background:${k["accent-colour"]}}
.vdc-img{position:absolute;left:0;top:0;width:34px;height:34px;object-fit:cover;border-radius:3px;translate:-50% -50%;display:none}
.vdc.is-label .vdc-label,.vdc.is-kb .vdc-label{display:block}.vdc.is-label .vdc-dot,.vdc.is-kb .vdc-dot{opacity:0}
.vdc.is-image .vdc-img{display:block}.vdc.is-image .vdc-dot{opacity:0}
${fine && k["hide-native-cursor"] ? `html.vdc-on,html.vdc-on *{cursor:none!important}${k.veil ? "html.vdc-on :is(input,textarea,select,[contenteditable],[data-cursor-native]),html.vdc-on :is(input,textarea,select,[contenteditable],[data-cursor-native]) *{cursor:auto!important}" : ""}` : ""}`;
  }
  style(); if (fine) document.documentElement.classList.add("vdc-on");
  let x = -99, y = -99, px = x, py = y, vx = 0, vy = 0, lx = 0, ly = 0, size = k["dot-size"], target = size, hold = 0, down = false, raf = 0, last = performance.now(), idleT = 0, host = null;
  const H = `[${k["host-attribute"]}]`, veilSel = "input,textarea,select,[contenteditable],[data-cursor-native]";
  function setHost(h) {
    host = h; const v = h?.getAttribute(k["host-attribute"]) || "";
    el.classList.toggle("is-label", v === "label"); el.classList.toggle("is-image", v === "image");
    dot.style.background = v === "accent" ? k["accent-colour"] : k["dot-colour"];
    if (v === "label") lab.textContent = h.dataset.cursorLabel || k.label;
    if (v === "image" && h.dataset.cursorImage) img.src = h.dataset.cursorImage;
  }
  function step(now) {
    raf = 0; const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (reduced) { px = x; py = y; } else { const ax = k.stiffness * (x - px) - k.damping * vx, ay = k.stiffness * (y - py) - k.damping * vy; vx += ax * dt; vy += ay * dt; px += vx * dt; py += vy * dt; }
    const speed = Math.hypot(x - lx, y - ly) * (16.7 / Math.max(1, dt * 1000)); lx = x; ly = y;
    const grow = k["size-min"] + (k["size-max"] - k["size-min"]) * Math.min(1, speed / k["velocity-max"]);
    if (grow > target || now > hold) { target = Math.max(k["dot-size"] * (speed > 2 ? 0 : 1), grow); if (speed > 2) hold = now + Math.min(k["dwell-max"], Math.max(k["dwell-min"], speed * 1.8)); }
    const want = down ? k["press-size"] : target; size += (want - size) * .3;
    dot.style.width = dot.style.height = size.toFixed(1) + "px";
    el.style.transform = `translate3d(${px}px,${py}px,0)`;
    if (Math.abs(x - px) + Math.abs(y - py) + Math.abs(want - size) > .05 || now < hold) raf = requestAnimationFrame(step);
  }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } };
  if (fine) {
    addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return; x = e.clientX; y = e.clientY;
      if (el.style.opacity !== "1") { px = lx = x; py = ly = y; }
      const t = e.target, veiled = k.veil && t.closest?.(veilSel);
      el.style.opacity = veiled ? 0 : 1; el.classList.remove("is-kb");
      const h = t.closest?.(H) || null; if (h !== host) setHost(h);
      clearTimeout(idleT); if (k["idle-hide-seconds"]) idleT = setTimeout(() => (el.style.opacity = 0), k["idle-hide-seconds"] * 1000);
      kick();
    }, on);
    addEventListener("pointerdown", () => { down = true; if (k["click-pulse"]) el.animate([{ scale: 1 }, { scale: 1.6 }, { scale: 1 }], 300); kick(); }, on);
    addEventListener("pointerup", () => { down = false; kick(); }, on);
    document.documentElement.addEventListener("pointerleave", () => (el.style.opacity = 0), on);
    if (k["keyboard-parity"]) {
      document.addEventListener("focusin", (e) => { const h = e.target.closest?.(H); if (!h || !e.target.matches(":focus-visible")) return; const r = h.getBoundingClientRect(); x = px = r.left + 12; y = py = r.top + 12; setHost(h); el.classList.add("is-kb"); lab.textContent = h.dataset.cursorLabel || k.label; el.style.opacity = 1; kick(); }, on);
      document.addEventListener("focusout", () => el.classList.remove("is-kb"), on);
    }
  }
  return {
    ok: fine, el, get size() { return size; },
    moveTo(nx, ny) { x = nx; y = ny; el.style.opacity = 1; kick(); },
    update(n) { Object.assign(k, n); style(); kick(); },
    destroy() { ac.abort(); cancelAnimationFrame(raf); el.remove(); css.remove(); document.documentElement.classList.remove("vdc-on"); },
  };
}
