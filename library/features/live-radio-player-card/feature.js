// library/features/live-radio-player-card/feature.js
// A glass music-player card sitting inside the composition: a breathing LIVE dot, the station name, a
// flowing track bar and a transport row. It streams a real internet radio endpoint, and the stream is only
// requested when the visitor presses play, so a page that is never listened to costs nothing. Our own build
// of the technique in library/sources/sites/found.yaml (study only); the stations are ours, not the studied
// page's. No libraries: DOM, CSS animations and one Audio element.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "stations": [],                    // [{name, url, art}] - your own or your client's
  "default-station": 0,
  "title": "Support the makers",
  "subtitle": "one short line under it, lighter",
  "art-images": [],
  "card-fill": "rgba(255,255,255,0.1)",
  "card-blur": 12,
  "card-ring": "rgba(255,255,255,0.25)",
  "bar-height": 4,
  "idle-bar-fill": 46,
  "live-dot-colour": "#ff5a5a",
  "pulse-time": 1.6,
  "flow-time": 2.4,
  "flow-stops": "rgba(255,255,255,0.35), #ffffff 40%",
  "transport-glyphs": "full",        // full | play-only | none
  "autoplay": false,
  "off-limit-attribute": "data-no-spider",
  "width": 291, "height": 172,      // design units
  "x": 7, "y": 45.2,                // vw / % placement inside the stage
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const stage = (root.matches && root.matches(".viewport-scale-frame-stage")) ? root
    : (root.querySelector(".viewport-scale-frame-stage") || document.body);
  const card = document.createElement("div");
  card.className = "radio-card";
  card.setAttribute("aria-label", "Radio player");
  const state = { playing: false, index: -1, station: "", level: 0 };
  const audio = new Audio();
  audio.preload = "none";
  audio.crossOrigin = "anonymous";

  const art = document.createElement("div"); art.className = "radio-art";
  const text = document.createElement("div"); text.className = "radio-text";
  const h = document.createElement("p"); h.className = "radio-title"; h.textContent = k.title;
  const s = document.createElement("p"); s.className = "radio-subtitle"; s.textContent = k.subtitle;
  text.append(h, s);
  const live = document.createElement("div"); live.className = "radio-live";
  const dot = document.createElement("span"); dot.className = "live-dot"; dot.setAttribute("aria-hidden", "true");
  const tag = document.createElement("span"); tag.className = "live-tag"; tag.textContent = "LIVE";
  live.append(dot, tag);
  const station = document.createElement("span"); station.className = "radio-station"; station.textContent = "";
  const bar = document.createElement("div"); bar.className = "radio-bar";
  const fill = document.createElement("i"); fill.className = "radio-fill"; bar.append(fill);
  card.append(art, text, live, station, bar);

  const row = document.createElement("div"); row.className = "radio-transport";
  // transport marks are drawn as inline SVG so they render identically everywhere, instead of
  // relying on keyboard glyphs the operating system may not have
  const MARKS = [                       // transport marks drawn as inline SVG: label, then the path data
    ["shuffle", '<path d="M2 5h3l7 8h4" /><path d="M2 13h3l7-8h4" /><path d="M14 2l3 3-3 3z" fill="currentColor" stroke="none"/><path d="M14 10l3 3-3 3z" fill="currentColor" stroke="none"/>'],
    ["prev", '<path d="M3 2v14" /><path d="M16 2 6 9l10 7z" fill="currentColor" stroke="none"/>'],
    ["play", '<path d="M4 2l12 7-12 7z" fill="currentColor" stroke="none"/>'],
    ["next", '<path d="M16 2v14" /><path d="M2 2l10 7-10 7z" fill="currentColor" stroke="none"/>'],
    ["repeat", '<path d="M6 3h9l-2.4-2.6M13 16H4l2.4 2.6" /><path d="M15 4a7.4 7.4 0 0 1-11 4M3 13a7.4 7.4 0 0 1 11-4"/>'],
  ];
  const want = k["transport-glyphs"] === "full" ? MARKS
    : k["transport-glyphs"] === "play-only" ? MARKS.slice(2, 3) : [];   // one row, or just the play mark
  let playBtn = null;
  want.forEach(mark => {
    const b = document.createElement("button");
    b.className = "transport " + mark[0];
    b.type = "button";
    b.setAttribute("aria-label", mark[0]);
    b.innerHTML = `<svg viewBox="0 0 18 18" aria-hidden="true">${mark[1]}</svg>`;
    b.addEventListener("click", () => {
      const glyph = mark[0], n = k.stations.length || 1;
      if (glyph === "play") toggle();
      else if (glyph === "prev") playAt((state.index - 1 + n) % n);
      else if (glyph === "next") playAt((state.index + 1) % n);
      else if (glyph === "shuffle") playAt(Math.floor(Math.random() * n));
    });
    row.append(b);
    if (mark[0] === "play") playBtn = b;
  });
  if (want.length) card.append(row);
  card.setAttribute(k["off-limit-attribute"], "");
  stage.appendChild(card);

  function style() {
    card.style.setProperty("--rc-fill", k["card-fill"]);
    card.style.setProperty("--rc-blur", k["card-blur"] + "px");
    card.style.setProperty("--rc-ring", k["card-ring"]);
    card.style.setProperty("--rc-bar", k["bar-height"] + "u");
    card.style.setProperty("--rc-flow", k["flow-time"] + "s");
    card.style.setProperty("--rc-pulse", k["pulse-time"] + "s");
    card.style.setProperty("--rc-dot", k["live-dot-colour"]);
    card.style.setProperty("--rc-idle", k["idle-bar-fill"] + "%");
    card.style.setProperty("--rc-w", k["width"] + "u");
    card.style.setProperty("--rc-h", k["height"] + "u");
    card.style.left = k["x"] + "vw";
    card.style.top = k["y"] + "%";
    card.style.setProperty("--rc-stops", k["flow-stops"]);
  }

  function paint(i) {
    const st = (k.stations || [])[i];
    state.index = i;
    state.station = st ? st.name : "";
    station.textContent = state.station;
    const a = (k["art-images"] || [])[i % Math.max(1, (k["art-images"] || []).length)];
    if (a) art.style.backgroundImage = `url("${a}")`;
    card.classList.toggle("radio-idle", !state.playing);
  }

  function playAt(i) {
    const st = (k.stations || [])[i];
    if (!st) return;
    paint(i);
    state.playing = true;
    audio.src = st.url;
    audio.volume = 0.9;
    const p = audio.play();
    if (p) p.then(() => { state.level = 1; }).catch(() => { state.level = 0; state.playing = !!audio.currentTime; });
    card.classList.remove("radio-idle");
    if (playBtn) playBtn.setAttribute("aria-pressed", "true");
  }
  function toggle() {
    if (state.playing) {
      audio.pause();
      state.playing = false;
      card.classList.add("radio-idle");
      fill.style.setProperty("--w", k["idle-bar-fill"] + "%");
      if (playBtn) playBtn.setAttribute("aria-pressed", "false");
    } else playAt(state.index >= 0 ? state.index : (k["default-station"] | 0));
  }

  style();
  paint(k["default-station"] | 0);
  fill.style.setProperty("--w", k["idle-bar-fill"] + "%");
  if (k["autoplay"] && !reducedMotion) playAt(k["default-station"] | 0);

  return {
    update(next) {
      Object.assign(k, next);
      style();
      paint(k["default-station"] | 0);
    },
    play: playAt,
    stop: toggle,
    destroy() {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      card.remove();
    },
    state, values: k,
  };
}
