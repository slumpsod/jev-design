// library/features/numbered-quote-rows/feature.js
// Endorsements set as a printed index: an ordered list, one row per quote, the two-digit numeral outside the text
// column at the page inset, a small square photo left of centre, the quote in the right half at a set measure, the
// name and company in the muted ink, one hairline closing each row. The numerals are list counters, so they are real
// content and cannot drift from the order. Rows settle in as they arrive. DOM and CSS; code ours (studied: odama).
import { reducedMotion } from "../../demo-kit/kit.js";

export const defaults = {
  quotes: [],                         // [{ text, name, org, photo, alt }]; empty = enhance the host's own <ol>
  "photo-size": 110, "photo-column": 25.7, "text-column": 50.3, measure: 36,   // px, % of the row, % of the row, ch
  "row-pad": 86, "numeral-size": 15, "quote-size": 23, "name-size": 16,
  rule: "#dcdad5", ink: "#161617", muted: "#6b6b6b", "photo-radius": 4,
  "photo-tone": "grey-until-hover",   // colour | grey | grey-until-hover
  reveal: true, "reveal-distance": 18,
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs }, host = root?.nodeType === 1 ? root : document.body;
  let ol = host.tagName === "OL" ? host : host.querySelector("ol");
  if (k.quotes.length) { ol?.remove(); ol = document.createElement("ol"); host.append(ol); ol.innerHTML = k.quotes.map((q) => `<li><figure><img src="${q.photo}" alt="${q.alt || ""}" loading="lazy" decoding="async"><blockquote><p>${q.text}</p></blockquote><figcaption>${q.name}${q.org ? ", " + q.org : ""}</figcaption></figure></li>`).join(""); }
  ol.classList.add("nqr");
  const css = document.createElement("style"); document.head.append(css);
  function style() {
    const g = k["photo-tone"];
    css.textContent = `.nqr{list-style:none;margin:0;padding:0;counter-reset:nqr}
.nqr>li{counter-increment:nqr;position:relative;padding:${k["row-pad"]}px 0 ${k["row-pad"]}px;border-bottom:1px solid ${k.rule}}
.nqr>li::before{content:counter(nqr,decimal-leading-zero);position:absolute;left:0;top:${k["row-pad"] + 4}px;font-size:${k["numeral-size"]}px;color:${k.muted}}
.nqr figure{margin:0;position:relative;min-height:${k["photo-size"]}px;padding-left:${k["text-column"]}%}
.nqr img{position:absolute;left:${k["photo-column"]}%;top:0;width:${k["photo-size"]}px;aspect-ratio:1;object-fit:cover;border-radius:${k["photo-radius"]}px;background:${k.rule};filter:${g === "colour" ? "none" : "grayscale(1)"};transition:filter .5s,opacity .7s,transform .9s cubic-bezier(.16,1,.3,1)}
${g === "grey-until-hover" ? `.nqr li:hover img{filter:none}` : ""}
.nqr blockquote{margin:0}
.nqr blockquote p{margin:0;max-width:${k.measure}ch;font-size:${k["quote-size"]}px;line-height:1.05;color:${k.ink}}
.nqr figcaption{margin-top:${k["quote-size"] * 1.4}px;font-size:${k["name-size"]}px;color:${k.muted}}
.nqr .nqr-wait{opacity:0;transform:translateY(${k["reveal-distance"]}px)}.nqr .nqr-go{transition:opacity .7s,transform .9s cubic-bezier(.16,1,.3,1)}
@media (max-width:760px){.nqr figure{padding-left:48px}.nqr img{position:static;display:block;width:${Math.round(k["photo-size"] * .8)}px;margin:0 0 18px}.nqr blockquote p{font-size:${Math.max(17, k["quote-size"] - 4)}px}}`;
  }
  style(); const rows = [...ol.children]; let io = null;
  if (k.reveal && !reducedMotion) { rows.forEach((r) => r.querySelectorAll("img, blockquote, figcaption").forEach((x) => x.classList.add("nqr-wait"))); io = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; [...e.target.querySelectorAll(".nqr-wait")].forEach((x, i) => { x.classList.add("nqr-go"); x.style.transitionDelay = i * .08 + "s"; x.classList.remove("nqr-wait"); }); io.unobserve(e.target); }), { rootMargin: "0px 0px -12% 0px" }); rows.forEach((r) => io.observe(r)); }
  return { ok: true, list: ol, rows, update(n) { Object.assign(k, n); style(); }, destroy() { io?.disconnect(); css.remove(); } };
}
