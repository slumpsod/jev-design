// library/features/fixed-stage-scrub-playhead/feature.js
//
// A page that never appears to scroll. The first screen is pinned to the viewport and the document under it
// is only a scrub track: its height is a timeline, and the wheel writes ONE number that everything on the stage
// reads - the playhead of a clip (written by hand, so scrolling up rewinds the same film), the act's colour
// stops, the slide of the 3D headline, which object is allowed to exist at all. GSAP ScrollTrigger owns that
// number: scrub true is 1:1 with the wheel, a number adds that much catch-up on purpose.
// Ours after the study in library/sources/sites/noomo.yaml; none of that site's code, copy, type or assets
// appear here. GSAP (with ScrollTrigger) is the kit's pinned CDN build - gsap.com licence, free of charge.
import { CDN, reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "track-length": 10450,                  // px of invisible document the scrub runs over
  "acts": 5, "px-per-act": 2000,          // head + acts * px-per-act + tail is the studied shape
  "scrub-lag": 0,                         // seconds of catch-up; 0 = the playhead IS the scroll position
  "act-easing": "power2.inOut",
  "colour-stops": "#baf6fc", "colour-stops-to": "#fffc41",
  "heading-slide": -15,                   // world units the 3D headline mesh travels across an act
  "clips": [], "clip-duration": 25, "live-clip": 0, "ambient-clip": "",
  "reverse-on-up-scroll": true,
  "fixed-layers": ["#stage", ".scene-labels", "header", ".pills", ".caption"],
  "cull-out-of-act": true, "cull-pad": 0,
  "snap-to-acts": false, "keyboard-stepping": true, "step-size": 0.05,
  "poster-progress": 0.02, "shared-frame-loop": true, "announce-acts": true,
  "act-names": [],                        // for the live region; else "act 02 / 05"
  "rig": null,                            // the scene-timeline-scroll-rig whose rAF this joins
};

const clamp01 = (t) => Math.max(0, Math.min(1, t));
const EASE = { "linear": (t) => t,
  "power2.inOut": (t) => t < .5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t),
  "sine.inOut": (t) => .5 - .5 * Math.cos(Math.PI * clamp01(t)),
  "expo.out": (t) => 1 - Math.pow(1 - clamp01(t), 4) };
const hex = (c) => { const n = parseInt(String(c).replace("#", ""), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const mix = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
const rgb = (c) => `rgb(${c.map((x) => Math.round(x * 255)).join(", ")})`;

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = root && root.nodeType === 1 ? root : document.body;
  const html = document.documentElement;
  const G = await import(CDN.gsap), gsap = G.gsap || G.default || G;
  const M = await import(CDN.gsapPlugin("ScrollTrigger"));
  gsap.registerPlugin(M.ScrollTrigger);
  if (!k["act-easing"]) k["act-easing"] = "power2.inOut";
  const ease = EASE[k["act-easing"]] || EASE["power2.inOut"];
  const kill = [];                                        // tear-downs, run in reverse by destroy()
  const pinned = new Map();                               // element -> the placement we took it out of

  // -- the pinned layers: read once, then out of the flow, then re-derived on every resize --------------
  function release(el) {
    const s = pinned.get(el); if (!s) return;
    Object.entries(s.style).forEach(([prop, val]) => { el.style[prop] = val; });
    el.style.zIndex = s.z; el.classList.remove("fixed-stage-scrub-playhead-pinned");
  }
  function pin(el) {
    if (pinned.has(el)) { const s = pinned.get(el); el.style.left = s.rect.left + "px"; el.style.top = s.rect.top + "px"; return; }
    if (getComputedStyle(el).position === "fixed") return;          // the page already pinned it honestly
    const s = { style: { position: el.style.position || "", left: el.style.left || "", top: el.style.top || "",
      right: el.style.right || "", bottom: el.style.bottom || "", width: el.style.width || "",
      height: el.style.height || "", margin: el.style.margin || "" }, z: el.style.zIndex || "", rect: null };
    pinned.set(el, s);
    const r = el.getBoundingClientRect(); s.rect = r;
    el.classList.add("fixed-stage-scrub-playhead-pinned");
    Object.assign(el.style, { position: "fixed", left: r.left + "px", top: r.top + "px", right: "auto",
      bottom: "auto", width: r.width + "px", height: r.height + "px", margin: "0" });
  }
  function pinAll() {
    const sel = [].concat(k["fixed-layers"] || []).filter((s) => s && typeof s === "string").join(", ");
    if (!sel) return;
    let list = []; try { list = [...document.querySelectorAll(sel)]; } catch { list = []; }
    list.forEach((el) => { if (el.classList.contains("fixed-stage-scrub-playhead-pinned")) { release(el); } pin(el); });
  }

  // -- the track: whatever the page does not carry as copy becomes invisible document ------------------
  const track = document.createElement("div");
  track.className = "fixed-stage-scrub-playhead-track";
  track.setAttribute("aria-hidden", "true");
  host.appendChild(track);
  let trackLen = 1;
  function measure() {
    track.style.height = "0px";
    const own = host !== document.body;                   // a box of its own: the track ends with it, and the page carries on below
    const natural = own ? host.offsetHeight : document.documentElement.scrollHeight;
    track.style.height = Math.max(120, (k["track-length"] | 0) - natural + innerHeight) + "px";
    trackLen = Math.max(200, (own ? host.offsetHeight : document.documentElement.scrollHeight) - innerHeight);
  }

  // -- one number, owned by ScrollTrigger, handed to everyone on the stage -----------------------------
  const S = { p: 0, act: 0, local: 0, heading: 0, playhead: 0, colour: hex(k["colour-stops"]), scene: 0 };
  const L = { actors: [], mixer: null, actions: [], announced: -1, region: null };
  const N = () => Math.max(1, k["acts"] | 0);
  const band = (i) => [(i / N()), ((i + 1) / N())];

  function write(p) {
    S.p = clamp01(p);
    S.act = Math.min(N() - 1, Math.floor(S.p * N()));
    const [s, e] = band(S.act);
    S.local = clamp01((S.p - s) / (e - s));
    S.heading = k["heading-slide"] * ease(S.local);
    S.colour = mix(hex(k["colour-stops"]), hex(k["colour-stops-to"]), S.p);
    S.scene = rgb(S.colour);
    S.playhead = (k["clip-duration"] || 25) * S.p;
    html.style.setProperty("--fs-progress", S.p.toFixed(4));
    html.style.setProperty("--fs-scene-colour", S.scene);
    runClips();
    L.actors.forEach((a) => { try { a.onState && a.onState(S); } catch (err) { console.warn("playhead actor:", err); } });
    cull();
    announce();
  }
  function runClips() {                                     // never play(): set the time, so it can rewind
    if (!L.mixer || !L.actions.length) return;
    const dur = k["clip-duration"] || 25;
    L.actions.forEach((a) => {
      if (a.name === k["ambient-clip"]) { a.action.paused = false; return; }     // ambient runs on its own clock
      a.action.paused = true; a.action.enabled = true; a.action.time = (dur * S.p) % (a.action.duration || dur);
    });
    L.mixer.update(0.016);
  }
  function cull() {
    if (!k["cull-out-of-act"]) return;
    const pad = (k["cull-pad"] | 0) / (trackLen || 1);
    L.actors.forEach((a) => {
      if (a.act == null) return;
      const [s, e] = band(a.act), vis = S.p >= s - pad && S.p <= e + pad;
      if (a.visible !== vis) { a.visible = vis; try { a.onVis && a.onVis(vis, S); } catch (err) { console.warn("cull:", err); } }
    });
  }
  function announce() {
    if (!k["announce-acts"] || !L.region) return;
    if (L.announced === S.act) return;
    L.announced = S.act;
    const name = (k["act-names"] || [])[S.act];
    L.region.textContent = name ? `${name}, act ${S.act + 1} of ${N()}` : `act ${String(S.act + 1).padStart(2, "0")} of ${N()}`;
  }

  measure(); pinAll();
  const proxy = { p: 0 };
  const master = gsap.to(proxy, { p: 1, ease: "none", duration: 1,
    scrollTrigger: { trigger: host, start: "top top", end: `+=${trackLen || 1}`,
      scrub: k["scrub-lag"] > 0 ? k["scrub-lag"] : true, invalidateOnRefresh: true,
      onUpdate: (st) => write(st.progress), onToggle: () => announce(), anticipateChange: 100 } });

  // -- the ways in: wheel (native or the page's one Lenis), keys, an optional rest at act boundaries ----
  if (window.lenis) window.lenis.on("scroll", () => M.ScrollTrigger.update());
  if (k["keyboard-stepping"]) {
    const key = (e) => {
      if (/INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target?.tagName || "")) return;
      const d = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      window.scrollTo({ top: Math.max(0, Math.min(trackLen, scrollY + d * Math.round(k["step-size"] * trackLen))),
        behavior: k["scrub-lag"] > 0 ? "smooth" : "auto" });
    };
    addEventListener("keydown", key, false);
    kill.push(() => removeEventListener("keydown", key, false));
  }
  let snapTimer = 0;
  if (k["snap-to-acts"]) {
    const onSnap = () => { clearTimeout(snapTimer); snapTimer = setTimeout(() => {
      const per = trackLen / N(), to = Math.round(scrollY / per) * per;
      if (Math.abs(to - scrollY) > 2) window.scrollTo({ top: to, behavior: "smooth" });
    }, 420); };
    addEventListener("scroll", onSnap, { passive: true });
    kill.push(() => removeEventListener("scroll", onSnap));
  }
  const onResize = () => { measure(); M.ScrollTrigger.refresh(); pinAll(); write(proxy.p); };
  addEventListener("resize", onResize, false);
  kill.push(() => removeEventListener("resize", onResize));

  // -- one shared frame loop, so the stage draws once a frame -------------------------------------------
  write(0);
  if (k["rig"]?.ok && k["shared-frame-loop"]) {
    const un = k.rig.onFrame(() => { if (L.mixer) runClips(); });
    kill.push(un);
  }
  L.region = document.createElement("div");
  L.region.className = "fixed-stage-scrub-playhead-live";
  L.region.setAttribute("aria-live", "polite");
  document.body.appendChild(L.region);
  kill.push(() => L.region.remove());
  if (k["clips"]?.length && !L.actions.length) console.info("playhead: clips named", k["clips"].map((c) => c.clip).join(","), "- mount them with api.mixer(mixer, [...])");
  if (!k["rig"] || k["rig"].ok === false) write(k["poster-progress"]);   // no WebGL: the poster still reads as a state

  const api = {
    ok: true, gsap, ScrollTrigger: M.ScrollTrigger, knobs: k,
    state: () => S,
    get progress() { return S.p; }, get act() { return S.act; }, get track() { return trackLen; },
    scrubTo(p, smooth = false) { window.scrollTo({ top: clamp01(p) * trackLen, behavior: smooth ? "smooth" : "auto" }); },
    actor(spec) { const a = { visible: true, ...spec }; L.actors.push(a); cull();
      return () => { L.actors = L.actors.filter((x) => x !== a); }; },
    mixer(mixer, named = []) {                     // [{name, action, live}] - the playhead writes their time
      L.mixer = mixer; L.actions = named.map((n) => ({ ...n })); runClips(); return api; },
    bandOf(i) { return band(i); },
    update(next) { Object.assign(k, next); measure(); pinAll(); M.ScrollTrigger.refresh(); write(proxy.p); return api; },
    destroy() { while (kill.length) { try { kill.pop()(); } catch {} }
      M.ScrollTrigger.getAll().forEach((t) => t.kill(true));
      [...pinned.keys()].forEach(release); track.remove(); },
  };
  return api;
}
