// library/features/grid-stacked-sticky-clip/feature.js
// Our own build of the hero composition recorded in library/sources/sites/wixtransparent.yaml (study only - none of
// that site's code, copy, clips or fonts are used): headline and object share one grid cell, and the object is
// position:sticky with a negative top offset, so it holds a little above centre while the copy travels under it.
// No third-party code, matching the YAML's empty `needs:`: the whole effect is grid-area, sticky and z-order.
export const defaults = {
  "cell-mode": "grid-stacked",           // | absolute-overlay | flex-stacked
  "clip-width": 102.6,                   // percent of the cell the object box is allowed to be
  "clip-aspect": "1 / 0.58",             // the studied hero object; a square tile is 1 / 1
  "sticky-top": -4.8,                    // percent of the section: the pin sits above the section's top edge
  "sticky-offset-extra": 0,              // px, added to the same calc()
  "pin-hold-until": 100,                 // percent scrolled the pin holds before the object rejoins flow
  "min-section-height": 130,             // percent of the object's height: the room the copy travels through
  "z-order": "mixed",                    // | clip-on-top | copy-on-top - mixed alternates per element
  "accent-cue-above": true,              // the bracketed instruction rides on top of the object
  "copy-behind": true,                   // headline tail and paragraph are deliberately cut by the object
  "clear-band-height": 0,                // percent of the cell kept clear under the object, 0 = no gap
  "lettered-clip": false,                // a second, wide clip whose frames carry lettering
  "lettered-clip-aspect": "1260 / 500",  // the studied wide clip, about 2.5 to 1
  "mobile-breakpoint": 750,              // px: below it the same comp goes wide with a negative margin
  "mobile-clip-width": 177.4,
  "mobile-bleed-margin": -38.7,
  "headline-fit": "wrap",                // | shrink | bleed
  "object-fallback": [],                 // one RGBA still per pinned object, used when no clip ships
  "overlap-side": "left-of-object",      // | right-of-object | centred-over
  "debug-outline": false,
};

const num = (v, d = 0) => (typeof v === "number" && isFinite(v) ? v : (parseFloat(v) || d));
const aspect = (s, d = [1, 0.58]) => {
  const m = /([0-9.]+)\s*[x\/]\s*([0-9.]+)/.exec(String(s || ""));
  return m ? [+m[1], +m[2]] : d;
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const section = (root && root.nodeType === 1) ? root : document.body;
  const q = (sel) => Array.from(section.querySelectorAll(sel));
  const clips = q('[data-gssc="clip"]');
  const copy = q('[data-gssc="copy"]');
  const cue = q('[data-gssc="cue"]');
  const lettered = q('[data-gssc="lettered"]');
  if (!clips.length) return { update() {}, destroy() {} };

  const hostClass = "grid-stacked-sticky-clip";
  section.classList.add(hostClass);
  if (k["debug-outline"]) section.classList.add(hostClass + "-debug");

  function apply() {
    const narrow = innerWidth < k["mobile-breakpoint"];
    const cell = section.querySelector('[data-gssc="cell"]') || section;
    if (k["cell-mode"] === "grid-stacked") section.classList.add(hostClass + "-grid");
    else if (k["cell-mode"] === "flex-stacked") section.classList.add(hostClass + "-flex");
    else section.classList.add(hostClass + "-absolute");
    for (const el of [...clips, ...copy, ...cue, ...lettered]) el.classList.add(hostClass + "-stacked");

    // how tall the section must be for the copy to travel under a pinned object
    const clip = clips[0];
    const [aw, ah] = aspect(k["clip-aspect"]);
    const cellW = cell.clientWidth || innerWidth;
    const objW = cellW * num(k["clip-width"], 102.6) / 100;
    const objH = objW * (ah / aw);
    if (k["min-section-height"] > 0)
      section.style.minHeight = Math.round(objH * num(k["min-section-height"], 130) / 100) + "px";
    const band = num(k["clear-band-height"]) / 100 * cellW;

    for (const c of clips) {
      c.style.width = num(k["clip-width"], 102.6) + "%";
      c.style.aspectRatio = `${aw} / ${ah}`;
      c.style.position = "sticky";
      c.style.top = `calc(${num(k["sticky-top"], -4.8)}% + ${num(k["sticky-offset-extra"]) + band}px)`;
      c.style.zIndex = (k["z-order"] === "copy-on-top") ? "1" : "2";
      c.style.justifySelf = k["overlap-side"] === "left-of-object" ? "end"
        : k["overlap-side"] === "right-of-object" ? "start" : "center";
      if (narrow) {                                   // one width and one negative margin, not a second layout
        c.style.width = num(k["mobile-clip-width"], 177.4) + "%";
        c.style.marginLeft = num(k["mobile-bleed-margin"], -38.7) + "%";
        c.style.justifySelf = "start";
      } else c.style.marginLeft = "";
    }
    for (const l of lettered) {                          // the wide lettered comp: its own ratio, behind the copy
      const [lw, lh] = aspect(k["lettered-clip-aspect"], [1260, 500]);
      l.style.width = "100%";
      l.style.aspectRatio = `${lw} / ${lh}`;
      l.style.position = "sticky";
      l.style.top = `calc(${num(k["sticky-top"], -4.8)}% + 26%)`;
      l.style.zIndex = k["z-order"] === "clip-on-top" ? "3" : "1";
      l.style.justifySelf = "center";
    }
    copy.forEach((el, i) => {
      el.style.zIndex = (k["z-order"] === "clip-on-top") ? "1" : (k["copy-behind"] ? "1" : "3");
      // only the primary copy line is placed by the comp: a page's own labels and lead keep their own justify-self, which lets a side label sit at the other edge of the cell
      if (i === 0) el.style.justifySelf = k["overlap-side"] === "left-of-object" ? "start" : "center";
      // no alignSelf: the page places its copy inside the shared cell (headline at the top, lead at the bottom)
      if (k["headline-fit"] === "shrink") el.style.fontSize = "clamp(1.6rem, 12vw, 8rem)";
      if (k["headline-fit"] === "bleed") el.style.whiteSpace = "nowrap";
    });
    for (const el of cue) {                                // the smallest thing allowed on top of the object
      el.style.zIndex = k["accent-cue-above"] ? "4" : "0";
      el.style.position = "relative";
    }
    if (k["object-fallback"].length) {
      clips.forEach((c, i) => {
        if (c.querySelector("canvas") || c.dataset.keyedSrc) return;
        if (!c.querySelector("img")) {
          const im = Object.assign(document.createElement("img"), { src: k["object-fallback"][i] || "", alt: "" });
          im.className = hostClass + "-fallback";
          c.appendChild(im);
        }
      });
    }
    if (k["clear-band-height"] > 0) section.classList.add(hostClass + "-clear-band");
    return { narrow, objH };
  }
  apply();

  // the pin releases after `pin-hold-until` of the section has scrolled past
  let io = null, released = false;
  const hold = () => {
    const r = section.getBoundingClientRect();
    const scrolled = Math.min(1, Math.max(0, (scrollY - (section.offsetTop || 0)) / Math.max(1, section.offsetHeight)));
    const want = scrolled * 100 > num(k["pin-hold-until"], 100);
    if (want === released) return;
    released = want;
    for (const c of clips) {
      if (want) { c.style.position = "relative"; c.style.top = "0"; }
      else { c.style.position = "sticky"; c.style.top = `calc(${num(k["sticky-top"], -4.8)}% + 0px)`; }
    }
  };
  window.addEventListener("scroll", hold, { passive: true });
  const rz = () => { apply(); hold(); };
  window.addEventListener("resize", rz);

  const handle = {
    update(next = {}) { Object.assign(k, next); apply(); hold(); return { ...k }; },
    destroy() {
      window.removeEventListener("scroll", hold); window.removeEventListener("resize", rz);
      section.classList.remove(hostClass, hostClass + "-grid", hostClass + "-flex",
                              hostClass + "-absolute", hostClass + "-clear-band", hostClass + "-debug");
      for (const el of [...clips, ...copy, ...cue, ...lettered]) {
        el.classList.remove(hostClass + "-stacked");
        el.style.cssText = "";
      }
      section.style.minHeight = "";
    },
    state: () => ({ clips: clips.length, copy: copy.length, cue: cue.length, released }),
  };
  return handle;
}
