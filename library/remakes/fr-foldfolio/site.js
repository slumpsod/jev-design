// Noor Vale: our remake of a portfolio that plays inside a folding phone (studied: fr-foldfolio - study only; none of
// its code, copy, pictures, fonts or marks). Photos are picsum placeholders.
import { mount as stageMount } from "../../features/sticky-clip-device-stage/feature.js";
import { mount as foldMount } from "../../features/css-3d-cover-fold/feature.js";
import { mount as furniture } from "../../features/device-screen-furniture/feature.js";
import { mount as chips } from "../../features/scene-chip-radio-switcher/feature.js";
import { mount as halo } from "../../features/artwork-halo-backdrop/feature.js";
import { mount as contrast } from "../../features/sampled-artwork-contrast/feature.js";

const $ = (s) => document.querySelector(s), P = (id, w = 700, h = 900) => `https://picsum.photos/id/${id}/${w}/${h}`;
const WORK = [[1080, "01", "Food", "Red season", "A spring campaign shot in one colour, one wall and one afternoon.", "#2f4fd8", "#fff"], [835, "02", "Still life", "Amber hour", "Glass, citrus and late light for a small perfumer.", "#e8a33a", "#fff"], [535, "03", "Fashion", "Rail", "Shirts on a rail, a studio and a borrowed truck.", "#dda493", "#111"], [1062, "04", "Portrait", "Blindfold", "A short film and its stills for a coastal label.", "#9aa58f", "#111"], [21, "05", "Product", "White heel", "One shoe, six walls and a paint bucket.", "#4c4c4f", "#fff"]];
async function main() {
  const small = innerWidth < 810;
  $("#stack").innerHTML = `<div class="panel intro" data-panel data-img="${P(64)}"><div class="ph" style="background-image:url(${P(64)})"></div><div class="side"><p class="no">Noor<br>Vale</p><p class="de">Art director and photographer in Porto. Campaigns, still life and portraits for brands that care how things look.</p><a class="go" href="#work">Selected work &darr;</a></div></div>`
    + WORK.map(([id, no, cat, ti, de, pc, pi]) => `<div class="panel" data-panel data-img="${P(id)}" style="--pc:${pc};--pi:${pi}"><div class="ph" style="background-image:url(${P(id)})"></div><div class="side"><p class="no">${no}</p><p class="de">${de}</p><a class="go" href="#top">View project &#8599;</a><p class="cat">${cat}</p><p class="ti">${ti}</p></div></div>`).join("")
    + `<div class="panel arch" data-panel data-img="${P(102)}" style="--pc:#111;--pi:#fff"><div class="ph">${[102, 488, 674, 493, 1059, 312].map((i) => `<div style="background-image:url(${P(i, 300, 300)})"></div>`).join("")}</div><div class="side"><p class="no">Archive</p><ul>${["Field jam|2024", "Grape soda|2024", "Yogurt pots|2023", "Dune room|2023", "Hive honey|2022"].map((s) => `<li>${s.split("|")[0]}<span>${s.split("|")[1]}</span></li>`).join("")}</ul></div></div>`
    + `<div class="panel" data-panel data-img="${P(1005)}" style="--pc:#efeeea;--pi:#111"><div class="ph" style="background-image:url(${P(1005)})"></div><div class="side"><p class="no">About</p><p class="de">Twelve years behind the camera and the brief. Small crews, one idea per story, prints you can hold. Booking autumn 2026.</p><a class="go" href="mailto:hello@noorvale.example">hello@noorvale.example</a><p class="cat">Porto — Lisbon — Paris</p><p class="ti">Say hello</p></div></div>`;
  const lock = await furniture($("#lock"), { part: "lock", "time-mode": "fixed", time: "14:32", "role-line": "Art director \u00b7 Porto", portrait: P(64, 700, 1000), rows: [{ title: "Red season is live", meta: "A fruit co-op \u00b7 launch film \u00b7 now", src: P(1080, 80, 80) }, { title: "Amber hour \u2014 shortlisted", meta: "Print awards 2026 \u00b7 2h ago", src: P(835, 80, 80) }], "display-face": "var(--disp)", "mono-face": "var(--mono)" });
  await furniture($("#call"), { part: "call", name: "Noor Vale", subject: "Incoming call \u00b7 about your next project", portrait: P(64, 400, 400), handle: "hello@noorvale.example", href: "mailto:hello@noorvale.example", "display-face": "var(--disp)", "mono-face": "var(--mono)" });
  await furniture($("#sb"), { part: "status", "time-mode": "fixed", time: "09:41", network: "5G" });
  const nav = await furniture($("#nav"), { part: "nav", "nav-items": "Home, Work, Archive, About, Contact" });
  const ink = await contrast($("#rig"), { threshold: 0.6 });
  const fold = await foldMount($("#rig"), { "corner-radius-closed": 44, "corner-radius-open": 12, perspective: 2800 });
  const glow = await halo($("#fold .stage"), { blur: 80, "opacity-max": 0.85 });
  const stage = await stageMount($("#fold"), { "lead-px": 300, "unfold-px": 1112, "close-px": 900, "outro-px": 309, smoothing: 0.14 });
  const panels = [...document.querySelectorAll("[data-panel]")], names = [$(".name.l"), $(".name.r")];
  const fitNames = () => { const W = $("#rig").clientWidth / 2, room = innerWidth / 2 - W / 2 - 40; names.forEach((n) => { n.style.fontSize = "200px"; const w = n.getBoundingClientRect().width; n.style.fontSize = Math.min(420, 200 * room / Math.max(1, w), innerHeight * .45) + "px"; }); };
  await document.fonts?.ready; fitNames(); addEventListener("resize", fitNames, { passive: true });
  let lastPanel = -1, scene = "basic";
  stage.onProgress((p) => {
    const u = p.close > 0 ? 1 - p.close : p.open; fold.set(u);
    const calling = p.close > 0.02; $("#lock").hidden = calling; $("#call").hidden = !calling;
    const ph = $("#rig").clientHeight - 14, idx = Math.min(panels.length - 1, Math.round(p.innerPx / Math.max(1, ph)));
    if (idx !== lastPanel) { lastPanel = idx; const img = panels[idx].dataset.img; ink.from(img).then(() => { const pc = getComputedStyle(panels[idx]).getPropertyValue("--pi").trim(); if (pc) $("#rig").style.setProperty("--ink-right", pc); }); glow.set([img, img]); nav.setCurrent(idx === 0 ? 0 : idx === panels.length - 1 ? 3 : idx === panels.length - 2 ? 2 : 1); }
    names[0].style.transform = `translateX(${(-u * 30).toFixed(1)}vw)`; names[1].style.transform = `translateX(${(u * 30).toFixed(1)}vw)`; names.forEach((n) => (n.style.opacity = String(1 - u * .9)));
    glow.set(null, scene === "glow" ? Math.max(.25, u) : 0);
  });
  const ch = await chips($("#chips"), { options: "Basic, Glow, Orbit", corner: "inline", target: document.documentElement, "pill-height": 32, "min-hit-area": 32 });
  document.addEventListener("scene:change", (e) => { scene = e.detail.name; glow.set(null, scene === "glow" ? Math.max(.25, stage.progress.open) : 0); });
  // four hardware colours
  const SW = [["Titanium", "#d9d9db", "#bfc0c2", "#efeff0", "#9c9da0"], ["Graphite", "#4a4a4d", "#2c2c2e", "#6a6a6e", "#1c1c1e"], ["Coral", "#e7a593", "#c97f6c", "#f3c4b6", "#a9614f"], ["Sage", "#b9c0b2", "#97a08f", "#d5dacf", "#7a8473"]];
  $("#sw").innerHTML = SW.map(([n, c], i) => `<button type="button" role="radio" aria-checked="${i === 0}" aria-label="${n}" style="--c:${c}"></button>`).join("");
  $("#sw").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; const i = [...$("#sw").children].indexOf(b), [, a, r0, r1, r3] = SW[i]; document.documentElement.style.setProperty("--frame", `linear-gradient(145deg, ${a} 0%, ${r0} 30%, ${r1} 55%, ${r0} 75%, ${r3} 100%)`); [...$("#sw").children].forEach((x, j) => x.setAttribute("aria-checked", String(j === i))); });
  // orbit scene: the work's thumbnails on an ellipse round the device
  const orb = $("#orbit"); orb.innerHTML = [1080, 835, 535, 1062, 21, 102, 488, 674].map((i) => `<i style="background-image:url(${P(i, 220, 280)})"></i>`).join("");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  (function spin(t) { if (scene === "orbit") [...orb.children].forEach((el, i, a) => { const ang = (reduced ? 0 : t * 1.2e-4) + i * 2 * Math.PI / a.length, x = Math.sin(ang) * innerWidth * .38, y = Math.cos(ang) * innerHeight * .3, s = .7 + .3 * (Math.cos(ang) * .5 + .5); el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${s.toFixed(3)})`; el.style.zIndex = Math.cos(ang) > 0 ? 3 : 0; }); requestAnimationFrame(spin); })(0);
  window.__demoReady = true;
}
main();
