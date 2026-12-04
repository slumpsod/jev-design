// Loopyard, second deep link: our remake of the same template catalogue pinned on a landing-page item (studied:
// motionsites, ?prompt=prompt-hero - study only; none of its code, copy, posters, prompts or marks). The pinned item
// is our own white landing page; its two films switch with the side of the frame the pointer is on.
import { asset, photos } from "../../demo-kit/kit.js";
import { mount as featured } from "../../features/url-pinned-featured-card/feature.js";
import { mount as shelf } from "../../features/measured-ratio-card-shelf/feature.js";
import { mount as warmCache } from "../../features/hover-asset-warm-cache/feature.js";
import { mount as pager } from "../../features/sentinel-scroll-pager/feature.js";
import { mount as sideSwitch } from "../../features/cursor-side-clip-switch/feature.js";

const $ = (s) => document.querySelector(s);
const ICON = { code: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M10 3v9m-4-4 4 4 4-4M4 16h12"/></svg>', copy: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/></svg>', remix: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 7h9l-3-3m3 9H4l3 3"/></svg>', share: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M10 13V3m-4 4 4-4 4 4M4 11v5h12v-5"/></svg>', brush: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 3l5 5-7 7-3-1-1-3z M5 14l-2 3"/></svg>' };
const T = [["Downpour 3D", "Interactive 3D", 0, 1.55, "helmet_alpha"], ["Night Director", "Portfolio", 1025, 1.9], ["Frame Blox", "Hero Section", 1041, 2.6], ["Loud Studio", "Landing Page", 1062, 1.35, "camera_keyed"], ["Mall Walk", "3D Store", 1048, 1.3], ["Wool & Sky", "Fashion", 1027, 1.35], ["Contact Chrome", "Hero", 1074, 1.25, "bust_turn"], ["Hi, I'm Rosa", "Interactive", 1012, 1.3, "duck_keyed"], ["Night Desk", "Portfolio", 1005, 1.6, "screen_scope"], ["Mind Lab", "3D", 1084, 1.2, "screen_tide"], ["Bag Slots", "Fashion", 1011, 1.15, "pouch_keyed"], ["Atelier Edit", "E-commerce", 1060, 1.45], ["Tide Room", "Travel", 1036, 1.3], ["Letterbox", "Newsletter", 1069, 1.5, "letter_keyed"], ["Crisp Co", "Food", 1080, 1.2, "apple_chroma"], ["Roll Call", "Media", 1033, 1.45, "screen_roll"]];
const LINES = ["keep go<em>ing</em>", "I bring the unexpected", "Blocks for every hero", "Loud studio", "Walk the mall", "Timeless, softly", "We'd love to hear from you", "Hi, I'm Rosa", "Product & UI", "Mind, made visible", "Slots for every bag", "The edit, weekly", "Where the tide goes", "Letters worth opening", "Fresh, crisp, local", "On the roll"];
const mock = (it) => { const i = it.n; if (i === 0) return `<div class="mock m-orange"><p class="m-h" style="left:46%;top:30%">${LINES[0]}</p></div>`; const light = i % 4 === 2 || i % 5 === 3, pos = ["l", "c", "b", "r"][i % 4]; return `<div class="mock m-${pos}${light ? " m-light" : ""}">${i % 6 === 2 ? `<span class="m-heart">${120 + i * 7} &#9825;</span>` : ""}<div class="m-nav"><i></i><b>${it.title}</b><span></span><span></span><span></span><em></em></div><p class="m-h">${LINES[1 + (i - 1) % (LINES.length - 1)]}</p><div class="m-cta"></div></div>`; };
const make = (list, off = 0) => list.map(([title, category, id, ratio, clip], i) => ({ id: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), title, category, ratio, poster: id ? `https://picsum.photos/id/${id}/800/${Math.round(800 / ratio)}` : asset(`clips/${clip}_poster.webp`), clip: clip ? asset(`clips/${clip}.${clip === "helmet_alpha" ? "webm" : "mp4"}`) : "", badge: (i + off) % 3 ? "crown" : "copy", n: i + off }));

// the pinned item: our own white landing page; the two films switch with the pointer's side
async function hushArt(el) {
  el.innerHTML = `<div class="hush"><div class="stage"></div><p class="word">hush<sup>&reg;</sup></p><p class="note">Move to the left or right of the middle and the bust turns to that side. Rest in the middle and both films wait at their first frame, so nothing snaps.</p><nav aria-hidden="true"><span>ABOUT</span><i></i><span>[ CART ]</span></nav><p class="drop"><b>$</b>ARCHIVE COLLECTION<br>"HUSH"</p><p class="price">$97,33</p><p class="side" aria-live="polite"></p></div>`;
  const clip = asset("clips/bust_turn.mp4"), poster = asset("clips/bust_turn_poster.webp");
  const sw = await sideSwitch(el.querySelector(".stage"), { left: { src: clip, poster }, right: { src: clip, poster, mirror: true }, "dead-zone": 70, "idle-alternate": 4 });
  const side = el.querySelector(".side"); sw.on((s) => (side.textContent = `looking ${s}`));
}

async function main() {
  const first = make(T), feat = [{ id: "hush-landing", title: "HUSH", category: "Landing Page", render: (el) => hushArt(el) }, ...first];
  const f = await featured($("#feature"), { items: feat, "param-name": "item", "pill-label": `${ICON.copy} Copy recipe`, "bottom-pill": `${ICON.brush}&nbsp; Customise with AI`,
    "icon-buttons": [{ label: "Code", icon: ICON.code }, { label: "Copy", icon: ICON.copy }, { label: "Remix", icon: ICON.remix, badge: "Ad" }, { label: "Share", icon: ICON.share, badge: "Ad" }] });
  const sh = await shelf($("#shelf"), { items: first, "cache-key": "loopyard:card-ratios", overlay: mock });
  // here the clips start as their card scrolls half into view (the studied hero URL's poster -> video crossfade)
  const warm = await warmCache($("#shelf"), { targets: "[data-clip]", "attach-on": "both", "view-threshold": .5 });
  sh.onPick((it) => { warm.warm(it.clip || it.poster); f.pick(it.id); });
  f.on((e) => { if (e.from === "back") $("#shelf").scrollIntoView({ behavior: "smooth" }); });
  const more = [["Copper Pot", "Restaurant", 1080, 1.2], ["Hinterland", "Travel", 1003, 1.5], ["Glasshouse", "Architecture", 1031, .85], ["Mono Radio", "Podcast", 1082, 1.3], ["Trellis", "Garden", 1059, 1.1], ["Slate", "Docs", 1073, 1.55], ["Kite Day", "Events", 1023, 1.35], ["Woolpack", "Fashion", 1011, .9]];
  await pager($("#shelf"), { "batch-size": 8, "pages-max": 3, load: async (page) => { const ph = await photos({ n: 8, seed: 60 + page, w: 800, h: 600 }).catch(() => []); const got = more.map(([a, b, id, r], i) => [`${a} ${["", "II", "III"][page]}`.trim(), b, ph[i]?.id ?? id, r]); sh.add(make(got, 16 + page * 8)); return got; }, skeleton: (k) => sh.skeleton(k) });
  const clock = $("#clock"), tick = () => { const now = new Date(), end = new Date(now); end.setHours(24, 0, 0, 0); const s = Math.max(0, (end - now) / 1000 | 0); clock.textContent = `${s / 3600 | 0}h ${String((s / 60 | 0) % 60).padStart(2, "0")}m ${String(s % 60).padStart(2, "0")}s`; }; tick(); setInterval(tick, 1000);
  $("#promo-x").onclick = () => { $("#promo").hidden = true; document.body.style.setProperty("--promo-h", "0px"); };
  window.__demoReady = true;
}
main();
