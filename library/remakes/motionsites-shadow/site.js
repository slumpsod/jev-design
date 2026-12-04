// Loopyard: our remake of a dark template catalogue with a pinned preview (studied: motionsites, ?prompt=shadow-3d -
// study only; none of its code, copy, posters, prompts or marks). Built from library parts. The pinned item here is
// our own rain-gear page: its rain is a canvas we draw, and the panel's sliders really drive it.
import { asset, cutouts, photos, reducedMotion } from "../../demo-kit/kit.js";
import { mount as featured } from "../../features/url-pinned-featured-card/feature.js";
import { mount as shelf } from "../../features/measured-ratio-card-shelf/feature.js";
import { mount as warmCache } from "../../features/hover-asset-warm-cache/feature.js";
import { mount as pager } from "../../features/sentinel-scroll-pager/feature.js";
import { mount as readout } from "../../features/parameter-readout-panel/feature.js";

const $ = (s) => document.querySelector(s);
const ICON = { code: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M10 3v9m-4-4 4 4 4-4M4 16h12"/></svg>', copy: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/></svg>', remix: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 7h9l-3-3m3 9H4l3 3"/></svg>', share: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M10 13V3m-4 4 4-4 4 4M4 11v5h12v-5"/></svg>', crown: '<svg viewBox="0 0 20 20" fill="currentColor"><path d="M3 15h14l1-9-4.5 3.5L10 4 6.5 9.5 2 6z"/></svg>', brush: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 3l5 5-7 7-3-1-1-3z M5 14l-2 3"/></svg>' };
// made-up templates; posters are picsum placeholders, a few carry a CC0 clip for the hover
const T = [["Orbit Agency", "Agency", 1015, 1.5], ["Lumen Desk", "AI", 1043, 1.25], ["Quiet Rituals", "Beauty", 1027, .85], ["Ridge Line", "Outdoor", 1018, 1.6, "camera_keyed"], ["Night Market", "Events", 1025, 1.35], ["Halftone Studio", "Portfolio", 1062, .9], ["Field Notes", "Blog", 1033, 1.45, "screen_roll"], ["Ledger", "Finance App", 1048, 1.3], ["Kiln & Co", "E-commerce", 1060, 1.1, "pouch_keyed"], ["Marble Room", "Gallery", 1074, .8, "bust_turn"], ["Signal Desk", "Dashboard", 1076, 1.55, "screen_scope"], ["Tidewater", "Travel", 1036, 1.25, "screen_tide"], ["Paper Duck", "Kids", 1084, 1.2, "duck_keyed"], ["Crisp", "Food", 1080, 1.4, "apple_chroma"], ["Visor", "3D", 1039, 1, "helmet_alpha"], ["Postbox", "Newsletter", 1069, 1.5, "letter_keyed"], ["Northwind", "SaaS Website", 1044, 1.3], ["Slow Coffee", "Cafe", 1060, .95], ["Bracket", "Developer", 1068, 1.6], ["Fern House", "Interior", 1067, 1.15]];
const LINES = ["Rooms that think ahead", "Notes for slow mornings", "Quiet rituals, made well", "Go further than the map", "After dark, every Friday", "Prints in two colours", "Field notes, weekly", "Money, plainly put", "Fired by hand", "Old stone, new light", "Every signal, one desk", "Where the tide goes", "Small books, big ducks", "Fresh, crisp, local", "Built for orbit", "Letters worth opening", "Ship the boring parts", "Brewed slow", "Code with the lights on", "Rooms full of green"];
// each poster wears a small page mock: a nav row and one headline, set differently per card (ours)
const mock = (it) => { const i = it.n, light = i % 4 === 2 || i % 5 === 3, pos = ["l", "c", "b", "r"][i % 4]; return `<div class="mock m-${pos}${light ? " m-light" : ""}"><div class="m-nav"><i></i><b>${it.title}</b><span></span><span></span><span></span><em></em></div><p class="m-h">${LINES[i % LINES.length]}</p><div class="m-cta"></div></div>`; };
const make = (list, off = 0) => list.map(([title, category, id, ratio, clip], i) => ({ id: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), title, category, ratio, poster: `https://picsum.photos/id/${id}/800/${Math.round(800 / ratio)}`, clip: clip ? asset(`clips/${clip}.${clip === "helmet_alpha" ? "webm" : "mp4"}`) : "", badge: (i + off) % 3 ? "crown" : "copy", n: i + off }));

// the pinned item: our own rain-gear page, live
async function rainArt(el) {
  el.className += " rain-art";
  el.innerHTML = `<div class="ring"></div><canvas class="rain"></canvas><video muted loop playsinline aria-hidden="true"></video><p class="say" aria-label="Keep going outside"><span>keep</span><span>go<em>ing</em></span><span>outsi<em>de</em></span></p>
<nav aria-hidden="true"><span>Explore</span><span>Gear</span><span>Stories</span><span>Contact</span></nav><p class="brand">Drizzle&amp;Co<small>Rainwear lab</small></p><h3>We outfit walkers<span>for every hill</span>and town</h3><p class="blurb">From moor paths to bus stops, Drizzle&amp;Co makes light shells that keep going after the forecast gives up.</p>`;
  const v = el.querySelector("video"); v.src = asset("clips/helmet_alpha.webm"); v.poster = asset("clips/helmet_alpha_poster.webp"); if (!reducedMotion) v.play().catch(() => {});
  const [spec] = await cutouts({ ids: ["round_spectacles"] }).catch(() => [null]);
  let wet = .01;
  const panel = await readout(el, { title: "Test your gear", rows: [{ key: "intensity", label: "Rain intensity", value: .35 }, { key: "speed", label: "Drop speed", value: .8 }, { key: "size", label: "Drop size", value: .24 }],
    badge: { value: () => String(Math.round(wet * 100)).padStart(2, "0"), unit: "%", label: "Visor surface\nwetness", at: [77, 24], anchor: [61, 47] },
    inset: spec ? { src: spec.src, at: [78, 52, 15], ratio: 1.25 } : null, barcode: { at: [78, 76, 15], caption: "Shells tested in the rain\nwe make on purpose" } });
  // the rain itself: streaks whose count, speed and length come from the panel's state
  const cv = el.querySelector("canvas.rain"), x = cv.getContext("2d"); let W = 0, H = 0, drops = [], last = performance.now(), live = true;
  const size = () => { const r = el.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); W = cv.width = r.width * d; H = cv.height = r.height * d; }; size(); new ResizeObserver(size).observe(el);
  new IntersectionObserver(([e]) => { live = e.isIntersecting; e.isIntersecting && !reducedMotion ? v.play().catch(() => {}) : v.pause(); }).observe(el);
  function frame(now) {
    requestAnimationFrame(frame); const dt = Math.min(.05, (now - last) / 1000); last = now; const s = panel.state; if (!live || s.paused) return;
    const want = Math.round(20 + s.intensity * 420); while (drops.length < want) drops.push({ x: Math.random() * W * 1.2, y: Math.random() * H, z: .4 + Math.random() * .6 }); drops.length = Math.min(drops.length, want);
    x.clearRect(0, 0, W, H); x.lineCap = "round"; const sp = (500 + s.speed * 2400) * (W / 1000), len = 8 + s.size * 60, lw = .6 + s.size * 2.6;
    for (const d of drops) { d.y += sp * d.z * dt; d.x -= sp * d.z * dt * .18; if (d.y > H + len) { d.y = -len; d.x = Math.random() * W * 1.2; } x.strokeStyle = `rgba(255,255,255,${.22 + d.z * .4})`; x.lineWidth = lw * d.z * (W / 1000); x.beginPath(); x.moveTo(d.x, d.y); x.lineTo(d.x + len * .18 * d.z, d.y - len * d.z); x.stroke(); }
    wet = Math.max(.01, Math.min(.99, wet + (s.intensity * (.4 + s.size) * (.5 + s.speed) * .05 - .012) * dt * (reducedMotion ? 0 : 1)));
  }
  requestAnimationFrame(frame);
}

async function main() {
  const first = make(T), feat = [{ id: "downpour-3d", title: "Downpour 3D", category: "Interactive 3D", render: rainArt }, ...first];
  const f = await featured($("#feature"), { items: feat, "param-name": "item", "pill-label": `${ICON.crown} Go unlimited`, "bottom-pill": `${ICON.brush}&nbsp; Customise with AI`,
    "icon-buttons": [{ label: "Code", icon: ICON.code }, { label: "Copy", icon: ICON.copy }, { label: "Remix", icon: ICON.remix, badge: "Ad" }, { label: "Share", icon: ICON.share, badge: "Ad" }] });
  const sh = await shelf($("#shelf"), { items: first, "cache-key": "loopyard:card-ratios", overlay: mock });
  const warm = await warmCache($("#shelf"), { targets: "[data-clip]" });
  sh.onPick((it) => { warm.warm(it.clip || it.poster); f.pick(it.id); });
  f.on((e) => { if (e.from === "back") $("#shelf").scrollIntoView({ behavior: "smooth" }); });
  let n = 0; const more = [["Copper Pot", "Restaurant", 1080, 1.2], ["Hinterland", "Travel", 1003, 1.5], ["Glasshouse", "Architecture", 1031, .85], ["Mono Radio", "Podcast", 1082, 1.3], ["Trellis", "Garden", 1059, 1.1], ["Slate", "Docs", 1073, 1.55], ["Kite Day", "Events", 1023, 1.35], ["Woolpack", "Fashion", 1011, .9]];
  await pager($("#shelf"), { "batch-size": 8, "pages-max": 3, load: async (page) => { const ph = await photos({ n: 8, seed: 40 + page, w: 800, h: 600 }).catch(() => []); const got = more.map(([a, b, id, r], i) => [`${a} ${["", "II", "III"][page]}`.trim(), b, ph[i]?.id ?? id, r]); sh.add(make(got, 20 + page * 8)); return got; }, skeleton: (k) => sh.skeleton(k) });
  // the offer clock: counts to the next midnight, honestly
  const clock = $("#clock"), tick = () => { const now = new Date(), end = new Date(now); end.setHours(24, 0, 0, 0); const s = Math.max(0, (end - now) / 1000 | 0); clock.textContent = `${s / 3600 | 0}h ${String((s / 60 | 0) % 60).padStart(2, "0")}m ${String(s % 60).padStart(2, "0")}s`; }; tick(); setInterval(tick, 1000);
  $("#promo-x").onclick = () => { $("#promo").hidden = true; document.body.style.setProperty("--promo-h", "0px"); };
  window.__demoReady = true;
}
main();
