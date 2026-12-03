# Building a site from the library

The library does the heavy lifting, so any model can build a premium site: you compose, you don't invent.

## What you have

| Need | Where |
|---|---|
| Page compositions with slots | `library/templates/` (+ `INDEX.md`) |
| Effects with knobs, code and a demo | `library/features/` (+ `INDEX.md`); code is `library/features/<id>/feature.js` (`mount(root, knobs)`), a demo is `<id>/demo.html` |
| Remakes of the studied sites | `library/remakes/<site>/` (`recipe.yaml`: template + features + knob values that reproduce the original) |
| Real, licensed code to adapt | `library/sources/snippets.yaml`, clones in `workspace/vendor/<id>/` (Codrops MIT demos, three.js, OGL, Lenis, postprocessing) |
| Marks | `marks({ n, tags, ids })` in the kit; 74 abstract CC0 SVG marks in `library/assets/marks/` (`catalog.json` has path data) |
| Photos (placeholders) | `photos({ n, category, tags, tone, orientation, w, h })` in `library/demo-kit/kit.js` (Unsplash via picsum, tagged catalog in `library/assets/photos/catalog.json`) |
| 3D and lighting | `library/assets/models/` and `library/assets/hdri/` (CC0, Poly Haven), via `asset(MODELS.x)` / `asset(HDRI.x)` |
| Objects | `cutouts({ ids, n, tags })` transparent renders, `inked({ ids, n, tags })` the same kind of objects as ink drawings, `clips({ ids, tags })` silent loops (mp4, keyed, alpha), `library/assets/stills/`; licences and sources in `library/assets/README.md` |
| A 3D world | `scene-timeline-scroll-rig` owns the canvas; pass its api as `rig` to `block-assembly`, `noise-terrain-horizon`, `ice-transmission-material`, `pointer-proximity-surface-glow`, `geometry-readout-callouts`, `msdf-scene-type` and `bloom-dof-post-chain` (see `library/remakes/igloo`) |
| Type | `fonts("studio" \| "grotesk" \| "editorial" \| "brutal" \| "luxe" \| "tech")` in the kit |
| Libraries | `CDN` in the kit: GSAP 3.15 (+ ScrollTrigger, SplitText, Flip...), Lenis, three r181, OGL, postprocessing |

## Steps

1. **Brief.** Who the site is for, what it must say, the mood. Name the brand and write the copy yourself: the site
   is original - never a source site's name, logo, copy or photos.
2. **Pick a template** whose `page` and `structure` fit the brief, or lay out sections yourself with the slot names
   from `docs/library-format.md`.
3. **Fill the slots with features.** Prefer features with a `feature.js`: import it and `mount(root, knobs)` it,
   don't copy it. To reproduce a studied site, start from its `library/remakes/<site>/recipe.yaml`. Without a
   module, open the feature's `demo.html` and lift the effect code (it is ours or licensed; keep any licence comment). For a slot no feature covers, adapt the closest code
   from `workspace/vendor/` and say so.
4. **Set the knobs** for the brand (colours, sizes, speeds, counts, easing): the demo panels' "Copy values" gives
   the JSON. Keep them in one `CONFIG` object at the top of the site's script so the site stays easy to change.
5. **Assets:** photos by tag (**placeholders only**: a real site uses photos the user brings or images generated in ComfyUI, never a picsum URL), a font pairing, models/HDRIs if there's 3D. Credit photographers in the footer.
6. **One smooth-scroll and one animation system** for the whole page (Lenis + GSAP ScrollTrigger), not one per
   feature; one `requestAnimationFrame` loop where features share it.
7. **Check it** with `python tools/check_demo.py --page builds/<id>/index.html`, look at the screenshots, fix,
   repeat. Check phone size and reduced motion too.

## Output

`library/builds/<id>/index.html` (+ `site.js`, `site.css` if it grows), and `library/builds/<id>/build.yaml`:

```yaml
id: <id>
brief: <one paragraph>
template: <template id or "custom">
features:                      # slot -> feature, with the knob values used
  - {slot: cursor, feature: cursor-image-trail, knobs: {spacing: 90}}
built_from: [<snippet ids adapted directly>]
assets: {photos: [...], fonts: studio, models: [...]}
model: <the model that built it>
notes: <what didn't fit, what was improvised>
```
