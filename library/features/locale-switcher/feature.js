// library/features/locale-switcher/feature.js
// Our own module (no third-party code). A language switcher that swaps a page's copy AND its font stack together,
// with an eased transition. Copy comes from a dictionary the page passes in (data-i18n keys); the module holds none.
// Fonts for CJK/Arabic come from Google Fonts (Noto families, OFL) via the `font-links` knob, loaded on demand.
import { reducedMotion } from "../../demo-kit/kit.js";

const GF = f => `https://fonts.googleapis.com/css2?family=${f}&display=swap`;

export const defaults = {
  // one entry per language: code (what the dictionary is keyed by), label (the short text in the switcher),
  // name (spoken/long name), lang (html lang), dir ("ltr" | "rtl"), match (navigator.language prefixes for `auto`)
  locales: [
    { code: "en", label: "EN", name: "English", lang: "en", dir: "ltr", match: ["en"] },
    { code: "ko", label: "KOR", name: "한국어", lang: "ko", dir: "ltr", match: ["ko"] },
    { code: "ja", label: "JPN", name: "日本語", lang: "ja", dir: "ltr", match: ["ja"] },
    { code: "zh-Hans", label: "CHN", name: "简体中文", lang: "zh-Hans", dir: "ltr", match: ["zh-cn", "zh-sg", "zh-hans", "zh"] },
    { code: "zh-Hant", label: "TWN", name: "繁體中文", lang: "zh-Hant", dir: "ltr", match: ["zh-tw", "zh-hk", "zh-hant"] },
    { code: "ar", label: "ARA", name: "العربية", lang: "ar", dir: "rtl", match: ["ar"] },
  ],
  "default-locale": "en",
  dictionary: {},                     // { en: { "hero.title": "..." }, ko: {...} }  missing keys fall back to default-locale
  layout: "row",                      // | dropdown
  "label-style": "code",              // | name   (what the buttons show)
  transition: "fade",                 // | slide | scramble | none
  duration: 700,                      // ms for the whole swap (out + in); 0 = instant
  easing: "cubic-bezier(.22,1,.36,1)",
  stagger: 28,                        // ms between elements, in document order (capped to a third of `duration`)
  "font-stacks": {                    // per code: display / body font-family, optional scale, tracking, lh (line-height)
    en: { display: "'Instrument Serif', Georgia, serif", body: "'Inter Tight', system-ui, sans-serif", tracking: "-0.02em", lh: 0.96 },
    ko: { display: "'Noto Serif KR', serif", body: "'Noto Sans KR', 'Pretendard', sans-serif", scale: 0.64, tracking: "-0.02em", lh: 1.14 },
    ja: { display: "'Noto Serif JP', serif", body: "'Noto Sans JP', sans-serif", scale: 0.58, tracking: "0", lh: 1.16 },
    "zh-Hans": { display: "'Noto Serif SC', serif", body: "'Noto Sans SC', sans-serif", scale: 0.62, tracking: "0", lh: 1.14 },
    "zh-Hant": { display: "'Noto Serif TC', serif", body: "'Noto Sans TC', sans-serif", scale: 0.62, tracking: "0", lh: 1.14 },
    ar: { display: "'Noto Naskh Arabic', serif", body: "'Noto Sans Arabic', sans-serif", scale: 0.95, tracking: "0", lh: 1.3 },
  },
  "font-links": {                     // stylesheet loaded the first time a locale is used (Google Fonts serves unicode-range slices)
    en: GF("Instrument+Serif:ital@0;1&family=Inter+Tight:wght@400;500;600"),
    ko: GF("Noto+Serif+KR:wght@400;600&family=Noto+Sans+KR:wght@400;500;700"),
    ja: GF("Noto+Serif+JP:wght@400;600&family=Noto+Sans+JP:wght@400;500;700"),
    "zh-Hans": GF("Noto+Serif+SC:wght@400;600&family=Noto+Sans+SC:wght@400;500;700"),
    "zh-Hant": GF("Noto+Serif+TC:wght@400;600&family=Noto+Sans+TC:wght@400;500;700"),
    ar: GF("Noto+Naskh+Arabic:wght@400;600&family=Noto+Sans+Arabic:wght@400;500;700"),
  },
  "font-wait": 1500,                  // ms to wait for a locale's fonts before swapping anyway
  persist: true,
  "storage-key": "jevd.locale",
  auto: true,                         // choose from navigator.languages when nothing is stored
  "query-param": "lang",              // ?lang=ja wins over everything; "" turns it off
  "set-html": true,                   // write <html lang> and <html dir>
  scope: "",                          // CSS selector for where data-i18n elements are looked up ("" = whole document)
  "mount-into": "",                   // selector inside root for the control; "" = a new element appended to root
  "aria-label": "Language",
  announce: { en: "Language changed to {name}" },   // per code, or just "en" as the fallback; {name} {code}
};

const SCRAMBLE_POOL = {
  ko: "가나다라마바사아자차카타파하고노도로모보소오조코토포호구누두루무부수우주쿠투푸후",
  ja: "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん",
  "zh-Hans": "的一是不了人我在有他这中大来上国个到说们为子和你地出道也时年得就那要下以生会自着去之过家学对可",
  "zh-Hant": "的一是不了人我在有他這中大來上國個到說們為子和你地出道也時年得就那要下以生會自著去之過家學對可",
  ar: "ابتثجحخدذرزسشصضطظعغفقكلمنهوي",
  latin: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
};

export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  const doc = document, html = doc.documentElement;
  const loaded = new Map();           // code -> Promise (the fonts for that locale)
  let current = null, token = 0, ui, live, destroyed = false;

  const find = code => k.locales.find(l => l.code === code) || null;
  const scopeEl = () => (k.scope ? doc.querySelector(k.scope) : null) || doc;
  const words = code => ({ ...(k.dictionary[k["default-locale"]] || {}), ...(k.dictionary[code] || {}) });
  const reduce = () => reducedMotion || matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------------------------------------------------------------- choosing the starting locale
  function pickInitial() {
    const q = k["query-param"] && new URLSearchParams(location.search).get(k["query-param"]);
    if (q && find(q)) return q;
    if (k.persist) { try { const s = localStorage.getItem(k["storage-key"]); if (s && find(s)) return s; } catch { /* private mode */ } }
    if (k.auto) {
      for (const n of navigator.languages || [navigator.language]) {
        const low = String(n || "").toLowerCase();
        const hit = k.locales.find(l => (l.match || [l.code.toLowerCase()]).some(m => low === m.toLowerCase() || low.startsWith(m.toLowerCase() + "-")));
        if (hit) return hit.code;
      }
    }
    return find(k["default-locale"]) ? k["default-locale"] : k.locales[0].code;
  }

  // ---------------------------------------------------------------- fonts
  function loadFonts(code) {
    if (loaded.has(code)) return loaded.get(code);
    const href = k["font-links"][code];
    const stack = k["font-stacks"][code] || {};
    const p = new Promise(res => {
      const finish = () => {
        const fams = [stack.display, stack.body].filter(Boolean).map(s => s.split(",")[0].trim());
        const sample = Object.values(words(code)).slice(0, 4).join(" ").slice(0, 40) || "Aa";
        Promise.all(fams.map(f => doc.fonts.load(`400 1em ${f}`, sample).catch(() => null))).then(() => res(), () => res());
      };
      if (href && !doc.querySelector(`link[data-locale-fonts="${code}"]`)) {
        const l = doc.createElement("link");
        l.rel = "stylesheet"; l.href = href; l.dataset.localeFonts = code;
        l.onload = finish; l.onerror = () => res();
        doc.head.appendChild(l);
      } else finish();
    });
    loaded.set(code, p);
    return p;
  }
  const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);

  function applyFont(code) {
    const f = k["font-stacks"][code] || {};
    const set = (n, v) => (v != null ? html.style.setProperty(n, v) : html.style.removeProperty(n));
    set("--i18n-display", f.display);
    set("--i18n-body", f.body);
    set("--i18n-scale", f.scale != null ? String(f.scale) : "1");
    set("--i18n-tracking", f.tracking);
    set("--i18n-lh", f.lh != null ? String(f.lh) : null);
  }

  // ---------------------------------------------------------------- the elements and the swap
  const targets = () => [...scopeEl().querySelectorAll("[data-i18n], [data-i18n-attr]")];
  const textFor = (el, dict) => (el.dataset.i18n != null && el.dataset.i18n in dict ? dict[el.dataset.i18n] : null);
  function setAttrs(el, dict) {
    if (!el.dataset.i18nAttr) return;
    for (const pair of el.dataset.i18nAttr.split(";")) {
      const [attr, key] = pair.split(":").map(s => s.trim());
      if (attr && key && key in dict) el.setAttribute(attr, dict[key]);
    }
  }

  function scrambleTo(el, finalText, ms, delay, code) {
    return new Promise(res => {
      const pool = SCRAMBLE_POOL[code] || SCRAMBLE_POOL.latin;
      const chars = [...finalText];
      const t0 = performance.now() + delay;
      const tick = now => {
        if (destroyed) return res();
        if (now < t0) return requestAnimationFrame(tick);
        const p = Math.min(1, (now - t0) / ms);
        const reveal = p * 1.2 * chars.length;
        el.textContent = chars.map((c, i) => (/\s/.test(c) || i < reveal - 3 ? c : (i < reveal + 3 ? pool[(Math.random() * pool.length) | 0] : " "))).join("");
        if (p < 1) requestAnimationFrame(tick); else { el.textContent = finalText; res(); }
      };
      requestAnimationFrame(tick);
    });
  }

  async function swap(code, my) {
    const dict = words(code);
    const loc = find(code);
    const els = targets();
    const first = current == null;
    const mode = reduce() ? "none" : k.transition;
    const dur = reduce() ? 0 : Math.max(0, k.duration);
    const stagger = Math.min(k.stagger, dur / 3 / Math.max(1, els.length));
    const half = dur * 0.4, back = dur * 0.6;
    const flip = loc && loc.dir === "rtl" ? -1 : 1;

    const commit = (withText = true) => {
      if (k["set-html"] && loc) { html.lang = loc.lang || loc.code; html.dir = loc.dir || "ltr"; }
      html.dataset.locale = code;
      applyFont(code);
      for (const el of els) {
        const t = textFor(el, dict);
        if (t != null && withText) el.textContent = t;
        setAttrs(el, dict);
      }
    };

    if (first || mode === "none" || dur === 0) { commit(); return; }

    if (mode === "scramble") {
      commit(false);
      await Promise.all(els.map((el, i) => { const t = textFor(el, dict); return t == null ? null : scrambleTo(el, t, dur, i * stagger, code); }));
      return;
    }

    // fade / slide: each element goes out, takes its new text (and the page its new font) while hidden, comes back in
    const outKF = mode === "slide"
      ? [{ opacity: 1, transform: "translateY(0)", filter: "blur(0)" }, { opacity: 0, transform: "translateY(-.45em)", filter: "blur(3px)" }]
      : [{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(4px)" }];
    const inKF = mode === "slide"
      ? [{ opacity: 0, transform: `translate(${0.25 * flip}em, .45em)`, filter: "blur(3px)" }, { opacity: 1, transform: "translate(0,0)", filter: "blur(0)" }]
      : [{ opacity: 0, filter: "blur(4px)" }, { opacity: 1, filter: "blur(0)" }];
    await Promise.all(els.map((el, i) =>
      el.animate(outKF, { duration: half, delay: i * stagger, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" }).finished.catch(() => null)));
    if (my !== token || destroyed) { els.forEach(e => e.getAnimations().forEach(a => a.cancel())); return; }
    commit();
    await Promise.all(els.map((el, i) => {
      const a = el.animate(inKF, { duration: back, delay: i * stagger, easing: k.easing, fill: "both" });
      return a.finished.catch(() => null).then(() => a.cancel());
    }));
  }

  // ---------------------------------------------------------------- switching
  async function set(code, { user = false, silent = false } = {}) {
    if (!find(code) || (code === current && !user)) return;
    const my = ++token;
    const first = current == null;
    const loc = find(code);
    ui?.setBusy(true);
    await withTimeout(loadFonts(code), first ? 600 : k["font-wait"]);   // first paint never waits long
    if (my !== token || destroyed) return;
    await swap(code, my);
    if (my !== token || destroyed) return;
    current = code;
    ui?.sync();
    ui?.setBusy(false);
    if (k.persist && !first) { try { localStorage.setItem(k["storage-key"], code); } catch { /* private mode */ } }
    if (!silent && !first) announce(loc);
    doc.dispatchEvent(new CustomEvent("locale-change", { detail: { code, lang: loc.lang, dir: loc.dir, user } }));
  }

  function announce(loc) {
    const tpl = k.announce[loc.code] || k.announce[loc.lang] || k.announce.en || "{name}";
    live.textContent = "";
    requestAnimationFrame(() => { live.textContent = tpl.replace("{name}", loc.name).replace("{code}", loc.code); });
  }

  // ---------------------------------------------------------------- the control
  function build() {
    ui?.destroy();
    const host = (k["mount-into"] && root.querySelector(k["mount-into"]))
      || root.appendChild(Object.assign(doc.createElement("div"), { className: "locale-switcher-host" }));
    const wrap = doc.createElement("div");
    wrap.className = `locale-switcher locale-switcher--${k.layout}`;
    const show = l => (k["label-style"] === "name" ? l.name : l.label);
    const cleanup = [];
    const on = (el, ev, fn) => { el.addEventListener(ev, fn); cleanup.push(() => el.removeEventListener(ev, fn)); };
    let sync = () => {};
    const setBusy = b => wrap.toggleAttribute("data-busy", b);

    if (k.layout === "dropdown") {
      const btn = doc.createElement("button");
      btn.type = "button"; btn.className = "locale-switcher__button";
      btn.setAttribute("aria-haspopup", "listbox"); btn.setAttribute("aria-expanded", "false");
      btn.setAttribute("aria-label", k["aria-label"]);
      const val = doc.createElement("span"); val.className = "locale-switcher__value";
      const chev = doc.createElement("span"); chev.className = "locale-switcher__chev"; chev.setAttribute("aria-hidden", "true");
      btn.append(val, chev);
      const list = doc.createElement("ul");
      list.className = "locale-switcher__list"; list.setAttribute("role", "listbox"); list.tabIndex = -1; list.hidden = true;
      list.setAttribute("aria-label", k["aria-label"]);
      const opts = k.locales.map(l => {
        const li = doc.createElement("li");
        li.setAttribute("role", "option"); li.dataset.code = l.code; li.id = `locale-opt-${l.code}`; li.lang = l.lang;
        const a = doc.createElement("span"); a.className = "locale-switcher__code"; a.textContent = l.label;
        const b = doc.createElement("span"); b.className = "locale-switcher__name"; b.textContent = l.name;
        li.append(a, b);
        list.appendChild(li); return li;
      });
      wrap.append(btn, list);
      let active = 0;
      const mark = i => {
        active = (i + opts.length) % opts.length;
        opts.forEach((o, j) => o.classList.toggle("is-active", j === active));
        list.setAttribute("aria-activedescendant", opts[active].id);
      };
      const open = () => {
        list.hidden = false; btn.setAttribute("aria-expanded", "true"); wrap.dataset.open = "";
        mark(Math.max(0, k.locales.findIndex(l => l.code === current)));
        list.focus({ preventScroll: true });
      };
      const close = (refocus = true) => {
        list.hidden = true; btn.setAttribute("aria-expanded", "false"); delete wrap.dataset.open;
        if (refocus) btn.focus({ preventScroll: true });
      };
      const choose = i => { close(); set(k.locales[i].code, { user: true }); };
      on(btn, "click", () => (list.hidden ? open() : close()));
      on(btn, "keydown", e => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(); } });
      on(btn, "pointerenter", () => k.locales.forEach(l => loadFonts(l.code)));   // warm the fonts before a choice
      on(list, "keydown", e => {
        if (e.key === "ArrowDown") { e.preventDefault(); mark(active + 1); }
        else if (e.key === "ArrowUp") { e.preventDefault(); mark(active - 1); }
        else if (e.key === "Home") { e.preventDefault(); mark(0); }
        else if (e.key === "End") { e.preventDefault(); mark(opts.length - 1); }
        else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(active); }
        else if (e.key === "Escape") { e.preventDefault(); close(); }
        else if (e.key === "Tab") close(false);
      });
      opts.forEach((o, i) => { on(o, "click", () => choose(i)); on(o, "pointermove", () => mark(i)); });
      on(doc, "pointerdown", e => { if (!wrap.contains(e.target) && !list.hidden) close(false); });
      sync = () => {
        const l = find(current); val.textContent = l ? show(l) : "";
        opts.forEach(o => o.setAttribute("aria-selected", String(o.dataset.code === current)));
      };
    } else {
      wrap.setAttribute("role", "radiogroup"); wrap.setAttribute("aria-label", k["aria-label"]);
      const btns = k.locales.map(l => {
        const b = doc.createElement("button");
        b.type = "button"; b.setAttribute("role", "radio"); b.dataset.code = l.code; b.lang = l.lang; b.className = "locale-switcher__item";
        b.title = l.name; b.setAttribute("aria-label", l.name);
        b.textContent = show(l);
        on(b, "click", () => set(l.code, { user: true }));
        on(b, "pointerenter", () => loadFonts(l.code));
        on(b, "focus", () => loadFonts(l.code));
        wrap.appendChild(b); return b;
      });
      on(wrap, "keydown", e => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
        let n = null;
        if (e.key in step) {
          const flipKeys = html.dir === "rtl" && (e.key === "ArrowLeft" || e.key === "ArrowRight");
          const i = btns.findIndex(b => b === doc.activeElement);
          n = btns[(i + (flipKeys ? -step[e.key] : step[e.key]) + btns.length) % btns.length];
        } else if (e.key === "Home") n = btns[0];
        else if (e.key === "End") n = btns[btns.length - 1];
        if (n) { e.preventDefault(); n.focus(); set(n.dataset.code, { user: true }); }
      });
      sync = () => btns.forEach(b => {
        const sel = b.dataset.code === current;
        b.setAttribute("aria-checked", String(sel)); b.tabIndex = sel ? 0 : -1; b.classList.toggle("is-current", sel);
      });
    }
    host.appendChild(wrap);
    ui = {
      sync, setBusy,
      destroy() { cleanup.forEach(f => f()); wrap.remove(); if (host.classList.contains("locale-switcher-host") && !host.childElementCount) host.remove(); },
    };
    sync();
  }

  // ---------------------------------------------------------------- go
  html.dataset.localeFonts = "on";
  live = Object.assign(doc.createElement("div"), { className: "locale-switcher__live" });
  live.setAttribute("aria-live", "polite"); live.setAttribute("role", "status");
  doc.body.appendChild(live);
  build();
  await set(pickInitial(), { silent: true });

  return {
    set: code => set(code, { user: true }),
    get: () => current,
    update(next = {}) {
      Object.assign(k, next);
      if (["layout", "label-style", "locales", "mount-into", "aria-label"].some(n => n in next)) build();
      if ("font-stacks" in next) applyFont(current);
      if ("dictionary" in next) { const c = current; current = null; token++; set(c, { silent: true }); }
    },
    destroy() {
      destroyed = true; token++;
      ui?.destroy(); live.remove();
      scopeEl().querySelectorAll("[data-i18n]").forEach(el => el.getAnimations().forEach(a => a.cancel()));
      ["--i18n-display", "--i18n-body", "--i18n-scale", "--i18n-tracking", "--i18n-lh"].forEach(p => html.style.removeProperty(p));
      delete html.dataset.localeFonts;
    },
  };
}
