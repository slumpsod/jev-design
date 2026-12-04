// Pellet: our remake of an operable machine showroom (studied: odama - study only; none of its code, copy, model,
// pictures, sounds or marks). Built from library parts; the console is our own object, made of primitives.
import { photos, asset, reducedMotion } from "../../demo-kit/kit.js";
import { mount as rigMount } from "../../features/scene-timeline-scroll-rig/feature.js";
import { mount as machine } from "../../features/named-glb-part-controls/feature.js";
import { mount as diodes } from "../../features/diode-matrix-marquee/feature.js";
import { mount as bloom } from "../../features/ascii-cursor-bloom/feature.js";
import { mount as decode } from "../../features/scramble-decode-headline/feature.js";
import { mount as rise } from "../../features/masked-line-rise/feature.js";
import { mount as quoteRows } from "../../features/numbered-quote-rows/feature.js";
import { mount as sound } from "../../features/analyser-band-scene-drive/feature.js";
import { mount as legend } from "../../features/keycap-hint-legend/feature.js";
import { mount as smooth } from "../../features/smooth-scroll-lerp/feature.js";

const $ = (s) => document.querySelector(s), html = document.documentElement;
const PROJECTS = [
  { name: "Tidepool", kind: "booking app for small harbours", src: asset("clips/screen_tide.mp4"), video: true, line: ["We make products that feel", "obvious from the first tap."] },
  { name: "Scope", kind: "lab readings for the shop floor", src: asset("clips/screen_scope.mp4"), video: true, line: ["Scope: lab readings anyone", "on the floor can follow."] },
  { name: "Roller", kind: "a type tool for a busy newsroom", src: asset("clips/screen_roll.mp4"), video: true, line: ["Roller: a type tool for a", "newsroom that never stops."] },
  { name: "Halyard", kind: "one app for a fleet of rental boats", src: "", video: false, line: ["Halyard: one app for a whole", "fleet of rental boats."] },
];
const ticker = (p) => `APP PROJECT · ${p.name.toUpperCase()} :: ${p.kind.toUpperCase()} · `;

async function main() {
  const quiet = localStorage.getItem("pellet-quiet") === "1"; if (quiet) html.classList.add("quiet");
    PROJECTS[3].src = "https://picsum.photos/id/3/1024/668";
  $("#reel-img").src = "https://picsum.photos/id/341/1800/1000";
  const pics = ["60", "0", "201", "48"].map((id) => `https://picsum.photos/id/${id}/1200/900`);
  $("#cards").innerHTML = PROJECTS.map((p, i) => `<li><a href="#top" data-go="${i}" style="text-decoration:none"><figure><div class="pic"><img src="${pics[i]}" alt="" loading="lazy"></div><figcaption><b>${p.name}</b><span>${p.kind}</span></figcaption></figure></a></li>`).join("");
  const people = await photos({ n: 3, category: "portrait", w: 300, h: 300, seed: 9 }).catch(() => []);
  await quoteRows($("#quotes"), { "row-pad": 86, quotes: [
    { text: "Pellet listened longer than anyone we've hired. The first prototype already answered the question we'd been arguing about for a year.", name: "Mira Santos", org: "Harbourline", photo: people[0]?.src || "", alt: "Mira Santos" },
    { text: "They found the one screen our customers actually needed and made it impossible to get wrong. Support tickets halved in a month.", name: "Theo Barreto", org: "Gaugeworks", photo: people[1]?.src || "", alt: "Theo Barreto" },
    { text: "Quick, plain-spoken and careful. Our engineers asked to keep working with them after the project ended, which has never happened before.", name: "Ana Lindqvist", org: "Daily Slate", photo: people[2]?.src || "", alt: "Ana Lindqvist" },
  ] });

  // sound: off until chosen, remembered
  const snd = await sound(null, { "storage-key": "pellet-muted", "start-muted": true });
  const sb = $("#m-sound"); snd.onMuted((m) => sb.setAttribute("aria-pressed", String(!m))); sb.onclick = () => snd.toggle();
  $("#m-quiet").setAttribute("aria-pressed", String(quiet)); $("#m-full").classList.toggle("on", !quiet); $("#m-full").setAttribute("aria-pressed", String(!quiet));
  $("#m-quiet").onclick = () => { localStorage.setItem("pellet-quiet", "1"); location.reload(); }; $("#m-full").onclick = () => { if (quiet) { localStorage.removeItem("pellet-quiet"); location.reload(); } };
  $("#menu-btn").onclick = (e) => { const m = $("#menu"), o = m.hidden; m.hidden = !o; e.currentTarget.setAttribute("aria-expanded", String(o)); };
  $("#menu").onclick = () => { $("#menu").hidden = true; $("#menu-btn").setAttribute("aria-expanded", "false"); };

  // headline: decodes on load, re-decodes per project
  const head = await decode($("#head"), { source: reducedMotion || quiet ? "manual" : "time", duration: 1.2, "unresolved-colour": "#ff5b01" }); if (reducedMotion || quiet) head.set(1);

  // the console
  const stage = $("#stage"), rig = await rigMount(stage, { stations: [{ name: "front", pos: [0, 3.9, 13.2], look: [0, 2.05, 0], fov: 30 }], background: "#eeeeee", environment: "studio", "env-intensity": 1, shadows: false, "look-x": .05, "look-y": .03, breathe: quiet ? 0 : .012, "portrait-pull": 1.6, exposure: 1.15 });
  let api = null;
  if (!rig.ok) $(".nogl").hidden = false;
  else {
    api = await machine(stage, { rig, projects: PROJECTS, "plate-text": "PELLET", scale: 1.06, "scroll-yaw": .55 });
    const strip = await diodes(null, { text: ticker(PROJECTS[0]), width: 1160, height: 110, rows: 7, "cells-per-second": 11, "dot-size": .78 });
    const tex = api.attach("marquee", strip.canvas); strip.onDraw(() => { if (tex) tex.needsUpdate = true; });
    api.on((d) => { if (d.type === "show") { strip.setText(ticker(d.project)); head.swap(d.project.line); } if (d.type === "press") snd.play(d.key); if (d.type === "select") document.getElementById("work").scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" }); });
    snd.on((b) => { api.setBands(b); if (b[4] > .2) strip.pulse(b[4]); });
    // scroll: the hero's own progress walks the projects
    const hero = $(".hero"), prog = () => { const r = hero.getBoundingClientRect(); return Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - innerHeight))); };
    let last = -1; const onScroll = () => { const p = prog(); if (Math.abs(p - last) > .001) { last = p; api.setProgress(p); } }; addEventListener("scroll", onScroll, { passive: true }); onScroll();
  }
  document.addEventListener("click", (e) => { const a = e.target.closest("[data-go]"); if (!a || !api) return; e.preventDefault(); const i = +a.dataset.go, h = $(".hero"), top = h.offsetTop + (h.offsetHeight - innerHeight) * ((i + .5) / PROJECTS.length); scrollTo({ top, behavior: reducedMotion ? "auto" : "smooth" }); });

  // printed bands
  if (!quiet) await rise(document, { targets: "[data-line-rise]", "start-margin": 8 });
  if (!quiet) await bloom(document.body, { ink: "#ffffff", blend: "exclusion", quench: "a, button, summary, label, input, select, textarea, [role=link], [role=button], [data-quench], #bar" });
  await legend($("#legend"), { lines: "← / → - change the project on the console | Enter - see the work | Click a key - press it", corner: "bottom-left", alignment: "left", colour: "#6b6b6b", "keycap-background": "#ffffff", "keycap-ring": "#cfcfcf", "font-size": 13, "touch-variant": "Tap a key on the console - press it" });

  // the reel
  const dlg = $("#reel-dlg"), vid = $("#reel-vid"), openReel = () => { vid.src = asset("clips/screen_tide.mp4"); dlg.showModal(); vid.play().catch(() => {}); snd.play("select"); };
  $("#reel-btn").onclick = openReel; $("#reel-play").onclick = openReel; $("#reel-close").onclick = () => { vid.pause(); dlg.close(); }; dlg.addEventListener("close", () => vid.pause());

  // the stepped ask, narrated by the cues
  const form = $("#hello"), said = $("#said"), stepNo = $("#step-no"), picks = []; let step = 1;
  const go = (n) => { form.querySelectorAll("fieldset").forEach((f) => (f.hidden = +f.dataset.step !== n)); step = n; stepNo.textContent = `Step ${n} of 3`; };
  form.addEventListener("click", (e) => { const b = e.target.closest(".opts button"); if (!b) return; picks[step - 1] = b.textContent; snd.play("step"); said.textContent = `Noted: ${b.textContent.toLowerCase()}.`; go(step + 1); if (step === 3) $("#mail").focus(); });
  form.addEventListener("submit", (e) => { e.preventDefault(); const m = $("#mail").value.trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) { snd.play("error"); said.textContent = "That address looks short of something. Try again?"; return; } snd.play("send"); said.textContent = "Sending..."; setTimeout(() => { snd.play("success"); said.textContent = `Thanks. We'll write to ${m} about ${(picks[0] || "your project").toLowerCase()} within two days. (This remake sends nothing.)`; form.reset(); go(1); }, 700); });

  if (!quiet && !reducedMotion) await smooth(null, { multiplier: .1 });
  window.__demoReady = true;
}
main();
