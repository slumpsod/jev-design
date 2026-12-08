---
kind: print
title: Print pieces (business cards, flyers, posters, roll-ups, banners) as print-ready PDFs
---
# Skill: making a print piece

A print piece is one web page, `design.html`, of sides (`<section class="side">`) sized in millimetres with bleed,
turned into print files by `{root}/tools/render_print.py`. Read `{root}/docs/print.md` (the rules and the core's
API) once. The design was copied from a template in `{root}/library/print/templates/`; the other templates there show
other patterns (guilloche, contours, halftone, foil, QR codes) you can borrow. Use full paths: your working directory
is not the design's folder.

## The rules a printer cares about

- **Text and logos inside the safe area** (`.safe`, or positioned with `calc(var(--bleed) + var(--safe))`). Nothing
  that matters within the safe margin of the cut.
- **Backgrounds, photos and patterns run into the bleed** (to the side's outer edge: `inset: 0`), or a white
  hairline shows when the cut drifts.
- **Sizes in mm times `--k`**: `calc(var(--k) * 3mm)`. Body text at least 6 pt (about 2.2 mm on a card).
- **Pictures at 300 dpi** at their printed size. A logo as SVG if they have one.
- **Foil or spot UV**: put `class="spot"` on those parts; render_print.py makes `spot.pdf`, their black mask.
- **Decoration text** (a huge letter cropped by the edge): `class="art"`, and the check leaves it alone.
- Words come from CONFIG (`data-k="name"` fills from `CONFIG.name`; an empty value removes the element, or its
  `data-row`). Never invent a phone number, email, address or name: leave it empty and ask.

## Work in this order

1. **Change CONFIG first** (words, colours, fonts, format). Only then CSS and markup, for what CONFIG can't do.
2. **Render**: `{python} {root}/tools/render_print.py <design folder>`. It prints each problem: text outside the safe
   area or crossing the trim, text under 6 pt, overlapping text, low-dpi or missing pictures, fonts that failed.
   Fix every one.
3. **Look**: look_at `<design folder>/out/<side>.png` (each side as cut) and `out/sheet.png` (with the bleed, trim and
   safe lines). Fix what looks wrong: crowding, weak contrast, a pattern fighting the text, empty space.
4. **Render again** until it prints `0 problems`.
5. **Reply** in two or three sentences: what changed, anything you guessed or need (a logo file, a phone number).

The files they get: `out/print.pdf` (send to the printer: trim + bleed, vector, text still text, opens for editing
in Illustrator, Affinity, Inkscape or Acrobat), `out/print-marks.pdf` (with crop marks), `out/spot.pdf` (foil),
and the PNG proofs. The PDFs are RGB; most online printers convert them.
