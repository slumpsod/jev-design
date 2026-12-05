# Building a site from the library

The library does the heavy lifting, so any model can build a premium site: you compose, you don't invent.

## What you have

| Need | Where |
|---|---|
| A rough shape for the whole site | `library/starters/<id>/` (`index.html` greybox page + `starter.yaml`: sections, layout, slots with 2-3 fitting features each); 9 starters from one-screen portfolio to local business |
| A person's own templates and schemes | `workspace/profiles/<name>/templates/<id>.json` and `.../schemes/<id>.json`, made in the gallery's makers (`library/make/`). A saved template is a list of `sections`, each `{starter, index, label, picks}`: copy section `index` (0-based, top-level blocks of `<body>`) of `library/starters/<starter>/index.html`, in that order, with that starter's page CSS; `picks` maps "slot N" (the Nth `data-slot` in that section) to the feature the person chose ("none" = leave it empty; missing = your call). Its `scheme` is a built-in id or `mine:<id>` (their own; `roles` holds its colours). When a brief names one of these, it wins over your own pick. |
| Colour schemes | `library/schemes.yaml` (+ `schemes.json`): 35 named, contrast-checked schemes with the roles `--bg --surface --ink --muted --line --accent --on-accent` and a font set |
| Page compositions with slots | `library/templates/` (+ `INDEX.md`): detailed studies of one site each, for when a starter's shape needs a real precedent |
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
2. **Pick a starter and a scheme.** Read `library/starters/*/starter.yaml` (`for`, `page`, `summary`) and pick the
   shape that fits the brief; pick a scheme from `library/schemes.yaml` by `mood` (the starter's `scheme` and
   `also_good_with` are good first tries). Copy the starter's `index.html` into `library/builds/<id>/` as the base:
   keep its grid, type scale and section order, set `<html data-scheme="...">`, and replace greybox blocks (`.ph`,
   `.lines`) with real content as you go. Colours stay role variables (`var(--accent)`), never hex in the page, so
   the scheme can still be swapped. For more precedent, the starter's `examples` are full templates in
   `library/templates/`.
3. **Fill the slots with features.** Each `data-slot` in the starter names 2-3 features that fit that spot; pick
   one (or none: a slot is a suggestion, and few strong features beat many). Prefer features with a `feature.js`: import it and `mount(root, knobs)` it,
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
starter: <starter id or "custom">
scheme: <scheme id>
template: <template id used as precedent, or none>
features:                      # slot -> feature, with the knob values used
  - {slot: cursor, feature: cursor-image-trail, knobs: {spacing: 90}}
built_from: [<snippet ids adapted directly>]
assets: {photos: [...], fonts: studio, models: [...]}
model: <the model that built it>
notes: <what didn't fit, what was improvised>
```
