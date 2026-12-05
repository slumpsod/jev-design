# Library format: templates and features

The library is split in two so a design can be put together from parts and customised as far as anyone wants:

- **Templates** (`library/templates/<id>.yaml`): whole-page compositions. A template says how the page is laid
  out, section by section, plus its type, palette and motion style. Where an effect goes it names a **slot**
  and the feature that fills it by default. A template holds no effect code.
- **Features** (`library/features/<id>.yaml`): one effect or component each: a cursor image trail, a glass
  lens, a fluid reveal, smooth scroll. A feature lists its **knobs** (what a design can change) and the slots
  it fits. Any feature can go into any template's slot that it fits.

So a design is: **one template + its slots filled with features + knob values.** Swap the features, turn the
knobs, reorder the sections, change the palette.

The library holds four things for every effect, so any model can reproduce a result instead of reinventing it:

| What | Where | For |
|---|---|---|
| instructions | `library/features/<id>.yaml` (`how`, knobs, fallbacks), `library/templates/<id>.yaml` | knowing what to build and what can change |
| code | `library/features/<id>/feature.js` (+ `feature.css`), adapted from licensed sources | mounting the effect on any page, with knob values |
| assets | `library/assets/` (photos catalogue, HDRIs, models), fonts and libraries in the kit | the pictures, type and 3D the effect is shown with |
| proof | `library/features/<id>/demo.html`, `library/remakes/<site>/` | seeing it work, and seeing that the parts remake the original |

**The test of the library is the remake.** For every site we study, `library/remakes/<site>/` rebuilds the
original's look and interactions from library parts only (its template + feature modules + knob values + our
assets) and records how close it got. If something can't be remade, the missing piece goes back into the library
as a feature or knob, not into the remake. Then a new design is the same recipe with different content and knobs.

Research lives apart from both: `library/sources/sites/<id>.yaml` (one per website studied) and
`library/sources/tools.yaml` (libraries). Templates and features name the sources they came from.

## Slots

A fixed list, so features and templates match up:

| Slot | What goes there |
|---|---|
| `background` | full-page or section background (gradient, shader, contour field, video) |
| `hero-visual` | the main visual of the first screen (3D object, point-cloud word, image stack) |
| `headline` | big type treatment (split-letter reveal, weave, kinetic type) |
| `cursor` | custom cursor and cursor-following effects (trail, spider, lens) |
| `hover` | hover effects on links, buttons, cards, images |
| `section-reveal` | how sections and elements come in on scroll |
| `scroll` | scrolling itself (smooth scroll, snapping, chapters, horizontal) |
| `gallery` | project/image grids and lists |
| `card` | single interactive cards (holographic, tilt, glass) |
| `nav` | header, menu, menu open/close |
| `page-transition` | moving between pages |
| `loader` | intro / loading screen |
| `footer` | the end of the page |
| `media` | video and audio elements (player cards, transparent video) |
| `system` | page-wide systems that aren't one element: a scale frame, a grid system, a theme switcher; a template lists them under `motion` or a top-level `system:` list |

## Template

```yaml
id: dark-studio-sticky-stage        # describes the composition, not the site
name: Dark studio, sticky stage
kind: portfolio | agency | studio | brand | product | campaign | landing | one-screen | editorial
based_on: [heatbureau]              # source site ids
licence_note: our own composition after studying the sources; no copied code, copy, images or fonts
summary: one or two sentences: what it looks like and who it suits
page: scroll | one-screen | chapters | horizontal
structure:                          # top to bottom
  - section: hero
    layout: what is where (grid, alignment, sizes in vw/rem)
    content: what goes in it (wordmark, one-line pitch, CTA)
    slots: {background: blob-reveal, cursor: cursor-image-trail}
  - section: work
    layout: ...
    content: ...
    slots: {gallery: scroll-scale-photo-groups, section-reveal: spring-fade-up}
type:
  display: {style: e.g. "condensed grotesque, tight tracking", size: e.g. "clamp(4rem, 12vw, 14rem)", free_fonts: [Google Fonts suggestions]}
  body: {style: ..., size: ..., free_fonts: [...]}
  details: e.g. "uppercase 12px labels, -0.02em tracking"
palette:                            # roles, with the source's values as the default
  bg: "#202020"
  ink: "#eeede4"
  accent: "#..."
  muted: "#..."
grid: e.g. "12 columns, 24px gutters, 5vw margins"
motion:
  scroll: smooth-scroll-lerp        # a feature id (or none)
  easing: e.g. "spring stiffness 200 damping 30"
  page-transition: none
knobs:                              # template-level customisation
  - {name: palette, effect: swap the roles above}
  - {name: section-order, effect: ...}
  - {name: density, options: [airy, normal, tight], effect: ...}
responsive: what changes on tablet and phone
status: described                   # described -> built -> verified
```

## Feature

```yaml
id: cursor-image-trail
name: Cursor image trail
category: cursor | scroll | background | text | 3d | transition | layout | media | navigation | card | audio
slots: [cursor]                     # which slots it fits
trigger: mouse | scroll | load | hover | click | drag | time | keyboard
what: one or two sentences: what the visitor sees
how: |
  The build, in our own words: elements, steps, the maths that matters. Enough for a worker to write it.
knobs:                              # every way a design can change it
  - name: images
    type: image-list                # number | color | enum | bool | string | image-list | font
    default: the template's project images
    effect: the pictures stamped along the trail
  - name: spacing
    type: number
    default: 80
    range: [20, 300]
    unit: px
    effect: distance the pointer travels between stamps
needs:                              # libraries; each with its licence (see sources/tools.yaml)
  - {lib: gsap, licence: free (Webflow), use: install}
cost: light | medium | heavy        # performance
fallbacks:
  reduced_motion: what to do when prefers-reduced-motion is set
  touch: what to do with no hover/pointer
  no_webgl: if it needs WebGL/WebGPU
seen_in: [heatbureau]               # source site ids
related: [other feature ids]        # variants and close cousins
built_from:                         # the real, licensed code the demo adapts (library/sources/snippets.yaml)
  - {source: codrops-motion-trail, files: [js/index.js], licence: MIT}
assets:                             # what the demo uses: photo ids + authors, models, HDRIs, font pairing
  photos: ["1015 (Alexey Topolyanskiy)"]
  fonts: studio
status: described                   # described -> demo -> verified
```

`status` moves to `demo` when `library/features/<id>/feature.js` and `demo.html` exist and work, and to `verified`
when it has been rendered and checked (screenshots or frames) against its knobs and its source site.

## Feature code (`feature.js`)

Every feature with code has one ES module, so a demo, a remake and a new site all mount the same thing:

```js
// library/features/<id>/feature.js
// Adapted from codrops/MotionTrailAnimations (MIT, (c) Codrops)      <- licence lines of the code it adapts
import { CDN } from "../../demo-kit/kit.js";                          // libraries come from the kit's pinned CDN

export const defaults = { spacing: 80, images: [] /* ... every knob in the YAML, same names */ };

// root: the element the effect lives in (a section, or document.body for page-wide systems)
// knobs: any subset of `defaults`; missing keys take the default
export async function mount(root, knobs = {}) {
  const k = { ...defaults, ...knobs };
  // build it; honour the YAML fallbacks (reduced motion, touch, no WebGL)
  return {
    update(next) { Object.assign(k, next); /* apply live, no remount */ },
    destroy() { /* remove listeners, rAF, DOM, WebGL contexts */ },
  };
}
```

- `feature.css` beside it if the effect needs styles; class names prefixed with the feature id.
- No page content inside the module (no headlines, no nav): content comes from the page or from knobs.
- `demo.html` is a page that imports `./feature.js`, mounts it, and wires the knob panel to `update()`.
- Page-wide motion (Lenis + GSAP ScrollTrigger) belongs to the page, not a feature: features accept a `lenis`
  knob or read `window.lenis` if they need scroll position.

## Gallery taxonomy (`library/taxonomy.yaml`)

How the gallery (`library/index.html`) is browsed. `tools/library_index.py` reads it; edit it by hand.

- `categories`: the browsing categories (id, name, blurb). They replace a feature YAML's old `category` in the
  gallery; the YAML's own field is left alone.
- `features.<id>`: `category` (a category id), `triggers` (load, pointer, hover, click, drag, scroll, key, auto)
  and `tags` (words people search for). A new feature with no entry falls back to its YAML `category`.
- `families`: near-duplicates shown as ONE card with a tab per variant: `members`, `lead` (shown first),
  `variant_labels` (2-4 words on how each differs), `why`. Group only what a designer would call the same effect
  in a different flavour; a feature is in at most one family.
- Each card also plays its `preview.mp4` (from `tools/preview_clip.py`; scripts in `workspace/previews/`).

## Remake (`library/remakes/<site>/`)

```
library/remakes/<site>/
  index.html        the page: template structure, our placeholder copy, mounts the feature modules
  site.css, site.js optional
  recipe.yaml       how to reproduce it (below)
```

```yaml
site: heatbureau                    # the site entry it remakes
template: dark-studio-sticky-stage  # the template it follows
fonts: {display: "Clash Display (Fontshare)", body: "General Sans", stands_in_for: "the site's own faces"}
palette: {bg: "#202020", ink: "#eeede4", accent: "#..."}
features:                           # every slot, the feature that fills it, and the knob values that match the original
  - {slot: cursor, feature: cursor-image-trail, knobs: {spacing: 96, tile-size: 220}}
assets: {photos: [ids], models: [], hdri: null}
fidelity:                           # each technique in the site entry, judged against the probe screenshots
  - {technique: "cursor image trail", verdict: match | close | missing, note: what differs}
gaps: [features or knobs the library still needs to remake it fully]
```

A remake uses our copy, our photos and free fonts: it reproduces the design and the motion, never the brand's
name, text, images or code.

## Photos: placeholders in the library, real images in real projects

The picsum catalogue (`photos()` in the demo kit, `library/assets/photos/catalog.json`) is for **placeholders only**:
library demos, remakes and studies. A real project gets photos the **user supplies**, or images **generated in
ComfyUI** (the integration is not built yet; until then the user brings the files). Never ship a picsum URL in a
real site, and never present a catalogue photo as the client's own. Vector marks live in `library/assets/marks/`
(CC0, `marks()` in the kit) and may be used in real projects as placeholders or starting points for a logo.

## Naming

Ids are lowercase-hyphenated and describe the thing, not where we saw it (`cursor-image-trail`, not
`heatbureau-trail`). Before adding a feature, check `library/features/INDEX.md`: if one already does this, add
the source to its `seen_in` and any new knobs to it instead of making a near-copy.
