// library/features/live-radio-player-card/feature.js
// A glass music-player card sitting inside the composition: a breathing LIVE dot, the station name, a
// flowing track bar and a transport row. It streams a real internet radio endpoint, and the stream is only
// requested when the visitor presses play, so a page that is never listened to costs nothing. Our own build
// of the technique in library/sources/sites/found.yaml (study only); the stations are ours, not the studied
// page's. No libraries: DOM, CSS animations and one Audio element.
//
// A station is { name, url, art? } for a stream, or { name, source, art? } where source() returns
// { stream: MediaStream, stop() } - a generated channel (see ./stations-synth.js) for pages that have no
// stream of their own to point at. Both play through the same Audio element.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  "stations": [],                    // [{name, url | source, art?}] - your own or your client's
  "default-station": 0,
  "title": "Support the makers",
  "subtitle": "one short line under it, lighter",
  "art-images": [],                  // one square artwork per station (a station's own art wins)
  "card-fill": "rgba(255,255,255,0.1)",
  "card-blur": 12,
  "card-ring": "rgba(255,255,255,0.25)",
  "bar-height": 4,
  "idle-bar-fill": 46,
  "live-dot-colour": "#ff5a5a",
  "pulse-time": 1.6,
  "flow-time": 2.4,
  "flow-stops": "rgba(255,255,255,0.35), #ffffff 40%, rgba(255,255,255,0.35)",
  "transport-glyphs": "full",        // full | play-only | none
  "like-control": true,
  "start": "paused-until-tap",       // paused-until-tap | on-first-gesture | immediately
  "announce": true,
  "autoplay": false,                 // the older name for start: immediately
  "station-picker": "none",          // none | chips | select (select is used on touch when chips are asked for)
  "volume": 0.9,
  "placement-mode": "absolute",      // absolute (x / y in the stage) | in-flow (appended to the root, sized by it)
  "off-limit-attribute": "data-no-spider",
  "width": 291, "height": 172,       // design units (--u); height is a minimum, the rows decide the rest
  "x": 7, "y": 45.2,                 // vw / % placement inside the stage
  "onChange": null,                  // (state) => {} after play, pause, station or like changes
};

const MARKS = {                       // transport marks drawn as inline SVG so they render the same everywhere
  shuffle: '<path d="M2 5h3l7 8h4" /><path d="M2 13h3l7-8h4" /><path d="M14 2l3 3-3 3z" fill="currentColor" stroke="none"/><path d="M14 10l3 3-3 3z" fill="currentColor" stroke="none"/>',
  prev: '<path d="M3 2v14" /><path d="M16 2 6 9l10 7z" fill="currentColor" stroke="none"/>',
  play: '<path d="M4.5 2.2l11.5 6.8-11.5 6.8z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="4" y="2.5" width="3.4" height="13" rx="1" fill="currentColor" stroke="none"/><rect x="10.6" y="2.5" width="3.4" height="13" rx="1" fill="currentColor" stroke="none"/>',
  next: '<path d="M15 2v14" /><path d="M2 2l10 7-10 7z" fill="currentColor" stroke="none"/>',
  repeat: '<path d="M3 8V7a3 3 0 0 1 3-3h9" /><path d="M12.5 1.5 15 4l-2.5 2.5" /><path d="M15 10v1a3 3 0 0 1-3 3H3" /><path d="M5.5 16.5 3 14l2.5-2.5" />',
};
const HEART = '<path d="M9 15.6s-6.2-3.7-6.2-8.2A3.4 3.4 0 0 1 9 5.4a3.4 3.4 0 0 1 6.2 2c0 4.5-6.2 8.2-6.2 8.2z"/>';
const LABEL = { shuffle: "Random station", prev: "Previous station", play: "Play", pause: "Pause", next: "Next station",
  repeat: "Keep reconnecting" };

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  if (knobs.autoplay && !knobs.start) k.start = "immediately";
  const inFlow = k["placement-mode"] === "in-flow";
  const stage = inFlow ? root : (root.matches && root.matches(".viewport-scale-frame-stage")) ? root
    : (root.querySelector(".viewport-scale-frame-stage") || document.body);
  const state = { playing: false, buffering: false, index: -1, station: "", liked: false, repeat: false,
    error: "", since: 0 };
  const audio = new Audio();
  audio.preload = "none";
  let gen = null;                                   // the generated channel playing now, if any
  let retry = 0, tickT = 0, off = [];
  const listen = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); off.push(() => el.removeEventListener(ev, fn, o)); };

  const card = document.createElement("div");
  card.className = "radio-card" + (inFlow ? " radio-in-flow" : "");
  card.setAttribute("role", "group");
  card.setAttribute("aria-label", "Radio player");
  card.setAttribute(k["off-limit-attribute"], "");
  stage.appendChild(card);
  let el = {};

  const stations = () => k.stations || [];
  const artFor = (i) => { const st = stations()[i]; if (st && st.art) return st.art;
    const a = k["art-images"] || []; return a.length ? a[i % a.length] : ""; };
  const likeKey = (i) => "jevd-radio-like:" + ((stations()[i] || {}).name || i);
  const store = { get: (key) => { try { return localStorage.getItem(key) === "1"; } catch { return false; } },
    set: (key, v) => { try { v ? localStorage.setItem(key, "1") : localStorage.removeItem(key); } catch {} } };

  function render() {
    const glyphs = k["transport-glyphs"] === "full" ? ["shuffle", "prev", "play", "next", "repeat"]
      : k["transport-glyphs"] === "play-only" ? ["play"] : [];
    const picker = k["station-picker"] === "none" || stations().length < 2 ? "none"
      : (k["station-picker"] === "select" || coarsePointer) ? "select" : "chips";
    card.innerHTML = `
      <div class="radio-head">
        <div class="radio-art" aria-hidden="true"></div>
        <div class="radio-text"><p class="radio-title"></p><p class="radio-subtitle"></p></div>
        ${k["like-control"] ? `<button type="button" class="radio-like" aria-pressed="false" aria-label="Keep this station"><svg viewBox="0 0 18 18" aria-hidden="true">${HEART}</svg></button>` : ""}
      </div>
      <hr class="radio-rule">
      <div class="radio-status"><span class="radio-live"><span class="live-dot" aria-hidden="true"></span><span class="live-tag">Live</span></span><span class="radio-station"></span></div>
      <div class="radio-bar" aria-hidden="true"><i class="radio-fill"></i></div>
      <div class="radio-times" aria-hidden="true"><span class="radio-elapsed">00:00</span><span class="radio-air">on air</span></div>
      ${picker === "chips" ? `<div class="radio-picker" role="radiogroup" aria-label="Station">${stations().map((s, i) =>
        `<button type="button" role="radio" aria-checked="false" data-i="${i}">${esc(s.name)}</button>`).join("")}</div>` : ""}
      ${picker === "select" ? `<label class="radio-select"><span class="radio-sr">Station</span><select>${stations().map((s, i) =>
        `<option value="${i}">${esc(s.name)}</option>`).join("")}</select></label>` : ""}
      ${glyphs.length ? `<div class="radio-transport">${glyphs.map(g =>
        `<button type="button" class="transport ${g}" data-g="${g}" aria-label="${LABEL[g]}"${g === "repeat" ? ' aria-pressed="false"' : ""}><svg viewBox="0 0 18 18" aria-hidden="true">${MARKS[g]}</svg></button>`).join("")}</div>` : ""}
      ${k.announce ? '<p class="radio-sr" aria-live="polite"></p>' : ""}`;
    const q = (s) => card.querySelector(s);
    el = { art: q(".radio-art"), title: q(".radio-title"), sub: q(".radio-subtitle"), like: q(".radio-like"),
      station: q(".radio-station"), elapsed: q(".radio-elapsed"), air: q(".radio-air"), live: q(".radio-live"),
      play: q(".transport.play"), repeat: q(".transport.repeat"), say: q("[aria-live]"),
      chips: [...card.querySelectorAll(".radio-picker button")], select: q(".radio-select select") };
    el.title.textContent = k.title; el.sub.textContent = k.subtitle;
    card.querySelectorAll(".transport").forEach(b => b.addEventListener("click", (e) => { e.stopPropagation(); press(b.dataset.g); }));
    el.like?.addEventListener("click", (e) => { e.stopPropagation(); like(); });
    el.chips.forEach(b => b.addEventListener("click", (e) => { e.stopPropagation(); playAt(+b.dataset.i); }));
    el.select?.addEventListener("change", () => playAt(+el.select.value));
    el.select?.addEventListener("click", (e) => e.stopPropagation());
    paint();
  }

  function style() {
    const p = (n, v) => card.style.setProperty(n, v);
    p("--rc-fill", k["card-fill"]); p("--rc-blur", k["card-blur"] + "px"); p("--rc-ring", k["card-ring"]);
    p("--rc-bar", k["bar-height"]); p("--rc-flow", k["flow-time"] + "s"); p("--rc-pulse", k["pulse-time"] + "s");
    p("--rc-dot", k["live-dot-colour"]); p("--rc-idle", k["idle-bar-fill"] + "%"); p("--rc-stops", k["flow-stops"]);
    p("--rc-w", k.width); p("--rc-h", k.height);
    if (!inFlow) { card.style.left = k.x + "vw"; card.style.top = k.y + "%"; }
    audio.volume = Math.max(0, Math.min(1, k.volume));
  }

  function paint() {
    const i = state.index >= 0 ? state.index : (k["default-station"] | 0);
    const st = stations()[i];
    state.station = st ? st.name : "";
    el.station.textContent = state.error || state.station;
    const a = artFor(i);
    el.art.style.backgroundImage = a ? `url("${a}")` : "";
    state.liked = store.get(likeKey(i));
    el.like?.setAttribute("aria-pressed", String(state.liked));
    card.classList.toggle("radio-idle", !state.playing);
    card.classList.toggle("radio-buffering", state.playing && state.buffering);
    card.classList.toggle("radio-error", !!state.error);
    if (el.play) { const g = state.playing ? "pause" : "play";
      el.play.innerHTML = `<svg viewBox="0 0 18 18" aria-hidden="true">${MARKS[g]}</svg>`;
      el.play.setAttribute("aria-label", LABEL[g]); }
    el.repeat?.setAttribute("aria-pressed", String(state.repeat));
    el.chips.forEach((b, n) => b.setAttribute("aria-checked", String(n === i)));
    if (el.select) el.select.value = String(i);
    el.air.textContent = state.error ? "off air" : state.buffering && state.playing ? "tuning" : state.playing ? "on air" : "paused";
  }

  const say = (t) => { if (el.say) { el.say.textContent = ""; requestAnimationFrame(() => { el.say.textContent = t; }); } };
  const changed = () => { if (typeof k.onChange === "function") k.onChange({ ...state }); };

  function release() {
    audio.pause();
    if (gen) { try { gen.stop(); } catch {} gen = null; }
    audio.srcObject = null; audio.removeAttribute("src");
  }
  function playAt(i) {
    const n = stations().length; if (!n) return;
    i = ((i % n) + n) % n;
    const st = stations()[i];
    release();
    state.index = i; state.playing = true; state.buffering = true; state.error = ""; state.since = performance.now();
    retry = 0;
    try {
      if (typeof st.source === "function") { gen = st.source(); audio.srcObject = gen.stream; }
      else audio.src = st.url;
    } catch (e) { fail(); return; }
    const p = audio.play();
    if (p) p.catch((e) => {
      if (e && e.name === "NotAllowedError") { state.playing = false; state.buffering = false; paint(); changed(); armGesture(); }
      else fail();
    });
    paint(); say("Playing " + st.name); changed();
  }
  function pause() {
    release();
    state.playing = false; state.buffering = false;
    paint(); say("Paused"); changed();
  }
  function fail() {
    if (state.repeat && retry < 3 && state.playing) {        // keep reconnecting: a dropped stream is tried again
      retry++; const i = state.index; setTimeout(() => { if (state.playing && state.index === i) { audio.load(); audio.play().catch(() => fail()); } }, 1500 * retry);
      state.buffering = true; paint(); return;
    }
    release(); state.playing = false; state.buffering = false;
    state.error = "off air - try another station";
    paint(); say("This station is off air"); changed();
  }
  function press(g) {
    const n = stations().length || 1, i = state.index >= 0 ? state.index : (k["default-station"] | 0);
    if (g === "play") state.playing ? pause() : playAt(i);
    else if (g === "prev") playAt(i - 1);
    else if (g === "next") playAt(i + 1);
    else if (g === "shuffle") playAt(n < 2 ? i : (i + 1 + Math.floor(Math.random() * (n - 1))) % n);   // never the same one
    else if (g === "repeat") { state.repeat = !state.repeat; paint(); say(state.repeat ? "Will reconnect if the stream drops" : "Will not reconnect"); }
  }
  function like() {
    const i = state.index >= 0 ? state.index : (k["default-station"] | 0);
    state.liked = !state.liked; store.set(likeKey(i), state.liked);
    el.like?.setAttribute("aria-pressed", String(state.liked));
    card.classList.remove("radio-liked-pop"); void card.offsetWidth; card.classList.add("radio-liked-pop");
    say(state.liked ? "Kept " + state.station : "Removed " + state.station); changed();
  }

  // audio element events drive the status: buffering, playing, dropped
  listen(audio, "playing", () => { state.buffering = false; retry = 0; paint(); });
  listen(audio, "waiting", () => { if (state.playing) { state.buffering = true; paint(); } });
  listen(audio, "stalled", () => { if (state.playing && audio.paused) { state.buffering = true; paint(); } });
  listen(audio, "error", () => { if (state.playing && (audio.src || audio.srcObject)) fail(); });
  listen(audio, "ended", () => { if (state.playing) fail(); });

  // the card itself is a play control: a tap anywhere on it (not on a button) starts or stops the stream
  listen(card, "click", (e) => { if (e.target.closest("button, select, a")) return; press("play"); });

  // on-first-gesture: the first press anywhere on the page starts it; immediately: try now, then fall back to that
  let armed = false;
  function armGesture() {
    if (armed) return; armed = true;
    const go = (e) => { if (e.type === "keydown" && ["Shift", "Control", "Alt", "Meta", "Tab"].includes(e.key)) return;
      disarm(); if (!state.playing && !e.target.closest?.(".radio-card")) playAt(state.index >= 0 ? state.index : (k["default-station"] | 0)); };
    const disarm = () => { armed = false; removeEventListener("pointerdown", go, true); removeEventListener("keydown", go, true); };
    addEventListener("pointerdown", go, true); addEventListener("keydown", go, true);
    off.push(disarm);
  }

  // the elapsed label counts the time you have been tuned in (a stream has no timeline to measure)
  const tick = () => {
    if (state.playing && !state.buffering) {
      const s = Math.floor((performance.now() - state.since) / 1000);
      el.elapsed.textContent = String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
    } else if (!state.playing) el.elapsed.textContent = "00:00";
    tickT = setTimeout(tick, 500);
  };

  style(); render(); tick();
  if (k.start === "on-first-gesture") armGesture();
  if (k.start === "immediately" && !reducedMotion) playAt(k["default-station"] | 0);

  const REBUILD = ["transport-glyphs", "like-control", "station-picker", "announce", "stations"];
  return {
    update(next) {
      const re = Object.keys(next).some(key => REBUILD.includes(key) || key === "*");
      Object.assign(k, next);
      style();
      if (re) render();
      else { el.title.textContent = k.title; el.sub.textContent = k.subtitle; paint(); }
      if ("start" in next && k.start === "on-first-gesture" && !state.playing) armGesture();
    },
    play: playAt,
    pause,
    stop: () => (state.playing ? pause() : playAt(state.index >= 0 ? state.index : (k["default-station"] | 0))),   // kept: toggles
    destroy() {
      release(); clearTimeout(tickT); off.forEach(f => f()); off = [];
      card.remove();
    },
    card, state, values: k,
  };
}

function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
