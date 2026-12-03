// library/features/image-fallback-label/feature.js
//
// A missing image does not become a grey hole: the failed element is replaced by a node in the page's own monospace
// register naming what should have been there, on a box that reserves the same aspect and never smaller than the
// minimum hit box. Every failure is collected, so during production the page doubles as a checklist of its own
// gaps - which is how the studied practice page worked (it admitted its own placeholders).
//
// Our own build of the technique recorded in library/sources/sites/petrillo.yaml (study only - none of that
// site's markup, media, copy, code or assets are used). No third-party code (the YAML's `needs:` is empty).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  "label-text": "alt-plus-code",                // | file-name | asset-id | alt-text | short-code
  "label-register": "mono",                    // the page's small monospace, uppercase, lightly tracked
  "label-size": 14,                            // px
  "box-fill": "tonal-flat",                    // | none-hairline | hatched | dashed-outline
  "reserve-aspect": true,
  "scope": "img, video[poster]",
  "retry-sources": [],                        // ordered fallback paths/derivatives to try before giving up
  "collect-failures": true,
  "show-in-production": "label-visible",        // | silent-block | hidden-completely
  "min-hit-box": 48,                          // px
  "alt-kept": true,
  "announce": false,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const host = (root && root.nodeType === 1) ? root : document.body;
  const failures = [];
  let live = null;
  const tried = new WeakMap();

  function code(el) {
    const url = el.currentSrc || el.src || "", name = el.dataset.id || /^(data|blob):/.test(url) ? el.dataset.id || "" : url.split("/").pop().replace(/\.[a-z0-9]+$/i, "");
    const alt = el.getAttribute("alt") || "";
    const kind = { "file-name": name, "asset-id": el.dataset.id || name, "alt-text": alt, "short-code": (el.dataset.code || name.slice(0, 3)) }[k["label-text"]]
      ?? (alt && name ? `${alt} - ${name}` : alt || name);
    return String(kind || name || "image").toUpperCase();
  }

  function replace(el) {
    if (el.dataset.fallback) return;
    const src = el.currentSrc || el.src || "";
    const list = (k["retry-sources"] || []).map((p) => (typeof p === "function" ? p(el) : String(src).replace(/\.[a-z0-9]+$/i, p)));
    const step = tried.get(el) || 0;
    if (step < list.length) { tried.set(el, step + 1); el.src = list[step]; return; }   // try a derivative first
    const r = el.getBoundingClientRect();
    const box = Math.max(r.width, k["min-hit-box"]);
    const node = document.createElement("span");
    node.className = "image-fallback-label";
    node.dataset.fill = k["box-fill"]; node.dataset.register = k["label-register"];
    node.style.setProperty("--label-size", `${k["label-size"]}px`);
    node.textContent = code(el);
    node.setAttribute("role", "img");
    node.setAttribute("aria-label", (k["alt-kept"] && el.getAttribute("alt")) || code(el));
    node.style.minWidth = `${Math.min(box, r.width || box)}px`;
    node.style.minHeight = `${k["min-hit-box"]}px`;
    if (k["reserve-aspect"] && el.getAttribute("width") && el.getAttribute("height"))
      node.style.aspectRatio = `${el.getAttribute("width")} / ${el.getAttribute("height")}`;
    else if (k["reserve-aspect"] && r.width > 0 && r.height > 0)
      node.style.aspectRatio = `${r.width.toFixed(0)} / ${r.height.toFixed(0)}`;
    if (k["show-in-production"] === "hidden-completely") node.hidden = true;
    if (k["show-in-production"] === "silent-block") node.textContent = "";
    el.replaceWith(node);
    if (k["collect-failures"]) failures.push({ src, label: node.textContent, at: Math.round(performance.now()) });
    if (k["announce"] && !live) {
      live = document.createElement("div"); live.setAttribute("aria-live", "polite");
      live.className = "image-fallback-label-live"; host.appendChild(live);
    }
    if (k["announce"] && live) live.textContent = `${failures.length} image${failures.length === 1 ? "" : "s"} are placeholders`;
  }

  // capture-phase error: works for images already failed, lazily loaded ones, and video posters
  const onErr = (e) => { const t = e.target; if (t && t.matches && t.matches(k["scope"])) replace(t); };
  host.addEventListener("error", onErr, true);

  // sweep anything that failed before this mounted
  const existing = [...host.querySelectorAll(k["scope"])].filter((el) => el.complete && el.naturalWidth === 0);
  existing.forEach((el) => replace(el));

  return {
    update(next) { Object.assign(k, next); },
    state: () => ({ failures: failures.length, list: failures.map((f) => f.src.split("/").pop()) }),
    destroy() { host.removeEventListener("error", onErr, true); live?.remove(); },
  };
}
