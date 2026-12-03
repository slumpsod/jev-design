// library/features/serif-chapter-index/feature.js
//
// A standing index of the read at one edge of the stage: the chapter names set large in the display serif and
// justified against the column, the current one in a true italic with its superscript number fading in, the rest
// roman and a shade back, and a single 1 px hairline on the column's inner edge blended into the ground rather than
// drawn over it. Every name is a control: it jumps the reader with the reader's own jump ease. Under about 700 px
// the column gives up and becomes a horizontal strip with the numbers inline.
//
// The module owns no motion library: it sets classes and calls the page's `on-jump`, so the host read's own
// timeline (and its power3.inOut) does the turning. Written from our own reading of
// library/sources/sites/whitekids.yaml (study only - none of its copy or names are used).
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  chapters: "",                    // "name|name|name" - three to eight, each one to four words
  numbers: "superscript",          // | prefix | none
  "number-style": "two digits, tabular",   // "01" ... "1"
  size: "clamp(28px, 5vw, 64px)",
  tracking: -0.01,
  "line-height": 1.1,
  alignment: "justify",            // | flush-edge | centred
  "last-line": "natural",          // | justify
  hyphens: false,
  "italic-active": true,
  "italic-source": "own-italic-cut",   // | second-family | synthetic
  "inactive-dim": 0.75,
  "active-marker": "italic-and-number",  // | italic-only | dot | bracket
  rule: true,
  "rule-thickness": 1,
  "rule-colour": "#8f8f8f",
  "rule-blend": "darken",          // | lighten | multiply | normal
  placement: "right-edge",         // | left-edge | below-object | over-object
  "column-width": 20,              // percent of the stage
  inset: 24,                     // px
  "link-to-page": true,
  "jump-ease": "power3.inOut",     // recorded for the page's tween, not applied here
  "hover-state": "dim-up",         // | none | underline
  "min-hit-area": 44,
  "current-announce": true,
  "mobile-mode": "horizontal-strip",   // | stack-under-object | hide
  reveal: "fade-in",               // | none | staggered
  "on-jump": null,                 // (index) => void  - the host read's jump
  "page-read": null,               // () => current index, so the italic follows the model
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const stage = (root && root.nodeType === 1) ? root : document.body;
  const names = String(k.chapters || "").split("|").map(s => s.trim()).filter(Boolean);
  if (!names.length) return { update() {}, destroy() {} };

  const wrap = document.createElement("nav");
  wrap.className = "sc-index";
  wrap.setAttribute("aria-label", "chapters of the read");
  const list = document.createElement("ol");
  list.className = "sc-list";
  // the properties go on the nav element so the column, the rule and the rows all inherit them
  [wrap, list].forEach((el) => {
    el.style.setProperty("--sc-size", k.size);
    el.style.setProperty("--sc-tracking", String(k.tracking));
    el.style.setProperty("--sc-line-height", String(k["line-height"]));
    el.style.setProperty("--sc-dim", String(k["inactive-dim"]));
    el.style.setProperty("--sc-rule", k["rule-colour"]);
    el.style.setProperty("--sc-rule-w", k["rule-thickness"] + "px");
    el.style.setProperty("--sc-inset", k.inset + "px");
    el.style.setProperty("--sc-col", k["column-width"] + "%");
    el.style.setProperty("--sc-blend", k["rule-blend"]);
  });
  wrap.appendChild(list);

  const rows = [];
  names.forEach((name, i) => {
    const li = document.createElement("li");
    li.className = "sc-row";
    const btn = document.createElement("button");
    btn.className = "sc-btn";
    btn.type = "button";
    btn.textContent = name;
    btn.dataset.page = String(i);
    if (k["link-to-page"]) {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        if (typeof k["on-jump"] === "function") k["on-jump"](i);
      });
    }
    li.appendChild(btn);
    if (k.numbers === "superscript") {
      const sup = document.createElement("sup");
      sup.className = "sc-num";
      sup.setAttribute("aria-hidden", "true");
      sup.textContent = k["number-style"].startsWith("two") ? String(i + 1).padStart(2, "0") : String(i + 1);
      li.appendChild(sup);
    } else if (k.numbers === "prefix") {
      const pre = document.createElement("span");
      pre.className = "sc-num pre";
      pre.textContent = (k["number-style"].startsWith("two") ? String(i + 1).padStart(2, "0") : String(i + 1)) + " ";
      li.insertBefore(pre, btn);
    }
    if (k["active-marker"] === "bracket") {
      const b = document.createElement("span"); b.className = "sc-bracket"; b.setAttribute("aria-hidden", "true");
      b.textContent = "\u22E1";                       // the marker glyph, read as decoration
      li.appendChild(b);
    }
    if (k["active-marker"] === "dot") {
      const d = document.createElement("span"); d.className = "sc-dot"; d.setAttribute("aria-hidden", "true");
      li.appendChild(d);
    }
    list.appendChild(li);
    rows.push({ li, btn, sup: li.querySelector(".sc-num") });
  });
  stage.appendChild(wrap);

  const live = k["current-announce"] ? "polite" : "off";
  const status = document.createElement("p");
  status.className = "sc-status";
  status.setAttribute("aria-live", live);
  status.setAttribute("aria-atomic", "true");
  wrap.appendChild(status);

  let current = -1;
  function mark(i) {
    if (i === current) return;
    current = i;
    rows.forEach((r, j) => {
      const active = j === i;
      r.li.classList.toggle("sc-active", active);
      r.li.classList.toggle("sc-past", j < i);
      if (r.sup) r.sup.classList.toggle("sc-shown", active);
    });
    if (k["current-announce"]) status.textContent = names[i] ? "Chapter " + (i + 1) + ": " + names[i] : "";
  }

  let raf = 0;
  const follow = () => {
    raf = requestAnimationFrame(follow);
    if (typeof k["page-read"] === "function") {
      const p = k["page-read"]();
      if (p != null) mark(Math.max(0, Math.min(names.length - 1, p)));
    }
  };
  raf = requestAnimationFrame(follow);
  if (k.reveal === "fade-in") {
    requestAnimationFrame(() => wrap.classList.add("sc-shown"));
  } else wrap.classList.add("sc-shown");
  if (k.reveal === "staggered") {
    rows.forEach((r, i) => { r.li.style.transitionDelay = (i * 70) + "ms"; });
    requestAnimationFrame(() => wrap.classList.add("sc-shown"));
  }

  const place = document.createElement("style");
  place.textContent = `
.sc-index { position: absolute; z-index: 4; margin: 0; width: var(--sc-col); max-width: 34rem; }
.sc-list { list-style: none; margin: 0; padding: 0;
  font-family: var(--font-display); color: var(--jds-colour, inherit);
  font-size: var(--sc-size); letter-spacing: calc(var(--sc-tracking) * 1em); line-height: var(--sc-line-height);
  font-weight: 400; text-align: ${{ "flush-edge": k.placement === "right-edge" ? "right" : "left", centred: "center" }[k.alignment] || k.alignment};
  text-align-last: ${k["last-line"] === "justify" ? "justify" : "auto"};
  hyphens: ${k.hyphens ? "auto" : "none"};
  font-variant-numeric: tabular-nums; }
.sc-row { position: relative; padding: .1em 0; transition: opacity .5s cubic-bezier(.22,.61,.24,1); }
.sc-btn { appearance: none; background: none; border: 0; padding: 0; margin: 0; color: inherit;
  font: inherit; text-align: inherit; cursor: pointer; min-height: ${k["min-hit-area"]}px; }
.sc-btn:focus-visible { outline: 1px solid currentColor; outline-offset: 3px; }
.sc-index .sc-list .sc-row { opacity: var(--sc-dim); }
.sc-index .sc-list .sc-row.sc-active { opacity: 1; }
.sc-index.sc-shown { opacity: 1; } .sc-index:not(.sc-shown) { opacity: 0; }
.sc-index { transition: opacity .7s cubic-bezier(.22,.61,.24,1); }
${k["italic-active"] ? `.sc-row.sc-active .sc-btn { ${k["italic-source"] === "synthetic" ? "font-style: italic;" : "font-style: italic;"} }` : ""}
.sc-num { opacity: 0; transition: opacity .45s cubic-bezier(.22,.61,.24,1); font-size: max(14px, .34em); vertical-align: super;
  letter-spacing: .04em; padding-left: .3em; }
.sc-num.sc-shown, .sc-num.pre { opacity: 1; }
.sc-num.pre { font-size: max(14px, .42em); }
.sc-dot, .sc-bracket { opacity: 0; position: absolute; }
.sc-index .sc-list .sc-row.sc-active .sc-dot { opacity: 1; width: .3em; height: .3em; background: currentColor;
  border-radius: 50%; right: -.6em; top: .35em; }
.sc-index .sc-list .sc-row.sc-active .sc-bracket { opacity: .8; left: -.7em; }
.sc-index .sc-rule { position: absolute; width: var(--sc-rule-w); background: var(--sc-rule); opacity: .55;
  mix-blend-mode: var(--sc-blend); }
${k["hover-state"] === "dim-up" ? `.sc-btn { text-decoration: none; } .sc-btn:hover { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: .12em; }` : ""}
${k.placement === "right-edge" ? `.sc-index { right: var(--sc-inset); top: 50%; transform: translateY(-50%); }
  .sc-index .sc-rule { left: -0.9rem; top: 4%; bottom: 4%; }` : ""}
${k.placement === "left-edge" ? `.sc-index { left: var(--sc-inset); top: 50%; transform: translateY(-50%); }
  .sc-index .sc-rule { right: -0.9rem; top: 4%; bottom: 4%; }` : ""}
${k.placement === "below-object" ? `.sc-index { left: 50%; transform: translateX(-50%); top: calc(50% + var(--ui-offset, 0px) + 3rem); width: min(70vw, var(--sc-col)); }` : ""}
${k.placement === "over-object" ? `.sc-index { left: 50%; transform: translate(-50%,-50%); top: 50%; width: min(60vw, var(--sc-col)); }` : ""}
.sc-status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); color: transparent; }
@media (max-width: 700px) {
  .sc-index { left: 50% !important; right: auto !important; transform: translateX(-50%) !important; width: min(92vw, 40rem);
    bottom: 4.5rem; top: auto !important; }
  .sc-list { display: flex; flex-wrap: wrap; gap: .2em .9em; font-size: clamp(18px, 5.4vw, 26px); text-align: center; }
  .sc-row { display: inline-block; } .sc-num.pre { display: none; }
  .sc-index .sc-rule { width: auto; height: var(--sc-rule-w); left: 0; right: 0; top: -1.1rem; bottom: auto; }
}
@media (prefers-reduced-motion: reduce) { .sc-index, .sc-row, .sc-num { transition: none; } }
`;
  document.head.appendChild(place);
  const rule = document.createElement("span"); rule.className = "sc-rule";
  if (k.rule) wrap.appendChild(rule);

  return {
    state: () => ({ current, names }),
    update(next) {
      Object.assign(k, next);
      for (const el of [wrap, list]) { el.style.setProperty("--sc-line-height", String(k["line-height"])); el.style.setProperty("--sc-size", k.size); el.style.setProperty("--sc-rule", k["rule-colour"]); el.style.setProperty("--sc-rule-w", k["rule-thickness"] + "px"); el.style.setProperty("--sc-inset", k.inset + "px"); el.style.setProperty("--sc-col", k["column-width"] + "%"); }
      list.style.setProperty("--sc-size", k.size);
      list.style.setProperty("--sc-col", k["column-width"] + "%");
      list.style.setProperty("--sc-dim", String(k["inactive-dim"]));
      list.style.setProperty("--sc-tracking", String(k.tracking));
    },
    destroy() {
      cancelAnimationFrame(raf);
      wrap.remove(); place.remove();
    },
  };
}
