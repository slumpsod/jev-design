// library/features/keycap-link-bank/feature.js
// Our own contact band: links painted onto a device render. Written from the anchor-over-keycap geometry the probe
// read in workspace/probe/thibaut/ (study only: legends, artwork, hrefs and code here are ours). The anchor's own
// text IS the legend, which is what keeps every link named by real words.
import { reducedMotion, coarsePointer } from "../../demo-kit/kit.js";

export const defaults = {
  render: [],                          // [{src, srcPhone}] one wide device render, full-bleed
  legends: ["home", "works", "cv", "ig", "@", "hire me", "call me", "x", "db"],
  "key-grid": "3x3",                   // columns x rows of the drawn bank
  "key-anchors": [[12, 26], [20, 26], [28, 26], [12, 42], [20, 42], [28, 42], [12, 58], [20, 58], [28, 58]],
  "key-anchors-phone": [[14, 22], [26, 22], [38, 22], [14, 36], [26, 36], [38, 36], [14, 50], [26, 50], [38, 50]],
  "key-size": 11,                      // % of the render width the cap is drawn at
  targets: [],                         // one href per legend, index-aligned
  "key-colours": ["#ffffff", "#63e3ff", "#d17d00", "#e369a8", "#63a0e3"],
  "tinted-keys": [1],                  // which legends get a coloured cap, as the studied page tints two
  "legend-face": "Silkscreen",
  "legend-size": 0.65,                 // the legend's own width as a fraction of the cap
  "press-feedback": "colour-step",     // | inset-shadow | cap-down | glow | none
  "status-line": "Available for work",
  "status-face": "Silkscreen",
  "status-at": [12, 10],               // % of the render where the readout sits
  "indicator-lamp": true, "lamp-blink-period": 2,
  "led-strip": [], "strip-poster": [], // one wide short loop for the device's LED slot
  "strip-at": [12, 3, 26, 3.4],        // x, y, w, h in %
  "closing-copy": [], "closing-at": [66, 6],
  "min-hit-area": 42,
  "focus-ring-colour": "#0be369",
  "bloom-below": true,
  "per-breakpoint-keys": true,
  "container-selector": "[data-keybank]",
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const banks = Array.from(root.matches(k["container-selector"])
    ? [root, ...root.querySelectorAll(k["container-selector"])]
    : root.querySelectorAll(k["container-selector"]));
  const mq = matchMedia("(max-width: 899px)");
  const made = [];
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      const b = made.find(m => m.bank === en.target);
      if (!b?.strip) continue;
      if (en.isIntersecting) {
        if (!b.stripRequested && (k["led-strip"] || [])[b.index]) {
          b.stripRequested = true;
          const spec = (k["led-strip"] || [])[b.index];
          for (const [ext, type] of [["webm", "video/webm"], ["mp4", "video/mp4"]]) {
            if (spec?.[ext]) { const s = document.createElement("source"); s.type = type; s.src = spec[ext]; b.strip.appendChild(s); }
          }
          b.strip.load();
          if (!reducedMotion) { b.strip.muted = true; void b.strip.play(); }
        } else if (b.stripRequested) void b.strip.play().catch(() => {});
      } else b.strip?.pause();
    }
  }, { threshold: 0.02, rootMargin: "240px" });

  banks.forEach((bank, bi) => {
    bank.classList.add("keycap-link-bank");
    bank.classList.add("keycap-link-bank-press-" + k["press-feedback"]);
    const img = bank.querySelector("img");
    const shot = (k.render || [])[bi];
    if (img && shot?.src) {
      img.src = mq.matches && shot.srcPhone ? shot.srcPhone : shot.src;
      if (shot.alt) img.alt = shot.alt;
    }
    if (k["bloom-below"]) {
      const bloom = document.createElement("div");
      bloom.className = "keycap-link-bank-bloom";
      bank.append(bloom);
    }
    const anchors = (k["key-anchors-phone"] && mq.matches && k["per-breakpoint-keys"])
      ? k["key-anchors-phone"] : k["key-anchors"];
    const keys = [];
    k.legends.forEach((legend, i) => {
      const [x, y] = anchors[i % anchors.length] || [50, 50];
      const a = document.createElement("a");
      a.className = "keycap-link-bank-key";
      a.textContent = legend;                       // the anchor's text is the legend: named, and no alt text needed
      const href = (k.targets || [])[i];
      if (href) a.href = href; else a.href = "#";
      a.dataset.i = String(i);
      a.style.left = `${x}%`; a.style.top = `${y}%`;
      a.style.width = `${k["key-size"]}%`;
      a.style.aspectRatio = "1 / 1";
      a.style.minWidth = `${k["min-hit-area"]}px`;
      a.style.setProperty("--key-colour",
        (k["tinted-keys"] || []).includes(i) ? (k["key-colours"] || [])[1 + (i % ((k["key-colours"] || []).length - 1))] : "var(--ink, #fff)");
      a.style.setProperty("--press-feedback", k["press-feedback"]);
      bank.append(a);
      keys.push(a);
    });
    // measure once so the legend is set at a fraction of a cap that actually fits inside it
    const capPx = () => bank.clientWidth * (k["key-size"] / 100);
    const longest = Math.max(1, ...k.legends.map(l => l.length));
    const apply = () => {
      const px = capPx();
      bank.style.setProperty("--cap-px", `${px}px`);
      bank.style.setProperty("--legend-chars", String(longest));
      bank.style.setProperty("--legend-size", String(k["legend-size"]));
      bank.style.setProperty("--focus-ring", k["focus-ring-colour"]);
    };
    apply();

    if (k["status-line"]) {
      const read = document.createElement("p");
      read.className = "keycap-link-bank-status";
      read.style.left = `${k["status-at"][0]}%`; read.style.top = `${k["status-at"][1]}%`;
      read.style.fontFamily = `"${k["status-face"]}", "IBM Plex Mono", ui-monospace, monospace`;
      read.textContent = k["status-line"];
      if (k["indicator-lamp"]) {
        const lamp = document.createElement("span");
        lamp.className = "keycap-link-bank-lamp";
        lamp.setAttribute("aria-hidden", "true");
        lamp.style.setProperty("--blink", `${k["lamp-blink-period"]}s`);
        read.append(lamp);
      }
      bank.append(read);
    }
    if ((k["led-strip"] || [])[bi] || (k["strip-poster"] || [])[bi]) {
      const strip = document.createElement("video");
      strip.className = "keycap-link-bank-strip";
      strip.loop = true; strip.muted = true; strip.playsInline = true; strip.preload = "none";
      strip.setAttribute("aria-hidden", "true");
      const [x, y, w, h] = k["strip-at"];
      strip.style.left = `${x}%`; strip.style.top = `${y}%`; strip.style.width = `${w}%`; strip.style.height = `${h}%`;
      const poster = (k["strip-poster"] || [])[bi];
      if (poster) strip.poster = poster;
      bank.append(strip);
      io.observe(bank);
      made.push({ bank, keys, strip, index: bi, capPx: apply });
      return;
    }
    made.push({ bank, keys, strip: null, index: bi, capPx: apply });
  });

  const onResize = () => made.forEach(m => m.capPx());
  mq.addEventListener("change", () => {                 // re-seat the caps on the phone geometry
    made.forEach((m) => {
      const anchors = (m.bank && mq.matches && k["per-breakpoint-keys"]) ? k["key-anchors-phone"] : k["key-anchors"];
      m.keys.forEach((a, i) => {
        const [x, y] = anchors[i % anchors.length] || [50, 50];
        a.style.left = `${x}%`; a.style.top = `${y}%`;
      });
      m.capPx();
    });
  });
  addEventListener("resize", onResize, { passive: true });

  return {
    banks: made,
    update(next) {
      Object.assign(k, next);
      made.forEach((m) => {
        m.keys.forEach((a, i) => {
          a.textContent = k.legends[i] ?? a.textContent;
          a.style.width = `${k["key-size"]}%`;
          a.style.minWidth = `${k["min-hit-area"]}px`;
          a.style.setProperty("--press-feedback", k["press-feedback"]);
          const href = (k.targets || [])[i];
          if (href) a.href = href;
        });
        const read = m.bank.querySelector(".keycap-link-bank-status");
        if (read) {
          read.textContent = k["status-line"];
          read.style.left = `${k["status-at"][0]}%`; read.style.top = `${k["status-at"][1]}%`;
          read.style.fontFamily = `"${k["status-face"]}", ui-monospace, monospace`;
        }
        m.capPx();
      });
    },
    destroy() {
      removeEventListener("resize", onResize); io.disconnect();
      made.forEach(m => { m.keys.forEach(a => a.remove());
        m.bank.querySelector(".keycap-link-bank-status")?.remove();
        m.bank.querySelector(".keycap-link-bank-bloom")?.remove(); m.strip?.remove();
        m.bank.classList.remove("keycap-link-bank");
        m.bank.classList.remove("keycap-link-bank-press-" + k["press-feedback"]); });
    },
  };
}
