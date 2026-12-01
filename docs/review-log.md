# Review log

Claude's checks of the worker's output: what passed, and what goes back for a polish pass. Newest first.

## 2026-12-01

**Jed, after testing the demos: quality is lacking; demos must be premium, built from actual code and assets.**
Cause found: all five first demos were hand-written vanilla JS, no GSAP/Lenis/WebGL library, gradient placeholder
images, Inter everywhere. Changes: vetted MIT/CC0 sources (library/sources/snippets.yaml, 21 Codrops demo repos +
three.js/OGL examples + Lenis + postprocessing, cloned by tools/fetch_sources.py), CC0 HDRIs and models in
library/assets/, real photos by tag via the kit (SenseNova tags the picsum catalog), font pairings, pinned CDN
libraries, and a new demo job (start from real code, record `built_from`, compare against the source screenshot).
The v1 demos (spider, row wipe, crosshair, footer drawer, strike-through) are below the bar: rebuild them.

| Item | Worker | Verdict | Notes for the polish pass |
|---|---|---|---|
| original site `halden` (library/builds/halden, from brief.md) | Strata | pass, with a photo gap | 60 min, finished inside its limit. Composed well: warm paper/clay palette, Cormorant + Manrope, intro veil, masked letter-rise headline with a noun swap, cursor trail scoped to the hero, scroll-tipped work grid (codrops ScrollAnimationsGrid demo7), row-wipe collection index, credits footer. Checker clean on default, reduced-motion and phone; build.yaml records every feature, knob, source and photo. Gap: picsum has no ceramics, so the "pieces" are a skateboard, planks, a fence post; the worker framed them honestly as "reference studies", but a real studio page needs on-subject photos (searchable photo API, or a pottery set). It also found a real bug in `cursor-image-trail`: the default spring (239/49, ~1.44 s) outlasts visible-for (900 ms), so tiles can stay on the page; Halden uses 380/32. Fix the demo's defaults. |
| feature `cursor-image-trail` demo (first at the premium bar) | Strata | pass | Big step up: real B&W Unsplash photos with credits, Instrument Serif + Inter Tight, GSAP springs + Lenis, trail adapted from codrops/MotionTrailAnimations (MIT, licence lines kept), composed dark gallery page, 16 knobs, all checker runs clean. Timed out before updating its YAML (Claude added built_from/status). Polish: the trail paints over the second section's photos when the pointer sweeps there - scope it to the hero, or fade it over content. |
| site entry `rolfjensen` | SenseNova | fail | Fetched the scripts fine, then re-read the same files for 160 steps and never wrote the entry (30-min limit). Open-ended research doesn't suit the 9B: it gets narrow jobs (simple demos) instead. |
| feature `blend-difference-row-wipe` demo | Strata | pass | Effect works (row inverts under a white plate, 15 knobs, all checker runs clean). Fix: the headline's 2nd line overlaps the paragraph under it; the stats readout top right is missing spaces ("0.30sfrom", "left-to-rightlast"). Hit the 40-min limit after writing. |
| feature `spider-silk-weaver` demo | Strata | pass | Spider drawn in code, multi-stroke silk ties to words and cards, 24 knobs all visibly change it, all checker runs clean. Its bottom caption overlapped the kit label (kit label moved to the top). Hit the 40-min limit after writing. |
| split of `found` (template + 11 features) | Strata | pass | Thorough; knobs concrete with ranges; honest about guesses. `viewport-scale-frame` had no slot: added a `system` slot to the format. html2canvas added to tools.yaml. |
| site entry `found` | Strata | pass | Every claim checked against the page (iframe to /found.html, three r160, base64+gzip libs, --u scale, anchors, #1129e2). |
| site entry `laxspace` (comparison) | SenseNova | no result | First run had no vision (mmproj missing; now added). Second run read the screenshots well, then hung 20+ min in a harness browser call on the live WebGL page. SenseNova jobs now skip the live browser. |
