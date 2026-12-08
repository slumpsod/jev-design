# Print: business cards, flyers, posters, roll-ups and banners

A print piece is one web page, `design.html`, of **sides** sized in millimetres with **bleed**, turned into the
files a printer takes by `tools/render_print.py`. In the app it is the **Print** tab (`/app/print.html`) and the
print canvas (`/app/print-canvas.html?p=<id>`).

## The files

`python tools/render_print.py <folder with design.html>` (add `--check` for just the check and `sheet.png`) writes into
`<folder>/out/`:

| File | What it is |
|---|---|
| `print.pdf` | **The one for the printer.** Each side a page at trim + bleed. Vector (patterns stay sharp at any size), fonts embedded, the text is still text, so it opens for editing in Illustrator, Affinity, Inkscape or Acrobat. |
| `print-marks.pdf` | The same on bigger pages with crop marks and a label: to print at home and cut, or to check. |
| `spot.pdf` | Only when the design has `class="spot"` parts (hot foil, spot UV): those parts solid black, the mask a printer asks for. |
| `<side>.png` | A proof of each side as cut, at 300 dpi (at most 5000 px long for banners). |
| `sheet.png` | The sides with the bleed (pink), trim (pink line) and safe area (blue dashes). |
| `check.json` | What the check found. |

The PDFs are **RGB**. Most online printers convert them; one that demands CMYK converts with its own profile, or with
Ghostscript (`gs -sDEVICE=pdfwrite -sColorConversionStrategy=CMYK ...`). There's no Ghostscript or Inkscape here, so
the renderer doesn't do it.

**The check** (it fails nothing, it reports): text crossing the trim or outside the safe area, text under 6 pt, text
overlapping other text, text cut off by its box, pictures under 250 dpi at their printed size, pictures that didn't
load, fonts that failed (a fallback was used), and page errors. `class="art"` marks decorative text (a huge letter
cropped by the edge) that the check should leave alone.

## Writing a design

```html
<section class="side front" data-side="front">
  <svg class="full">…a pattern to the bleed edge…</svg>
  <div class="safe"><b data-k="name"></b> <a data-k="email" data-href="email"></a></div>
</section>
<section class="side back" data-side="back">…</section>
<script type="module">
const CONFIG = { format: "card-eu", scheme: "", fonts: "luxe", colours: { bg: "#f6f2e9", ink: "#1d1c1a", accent: "#1f4d3a" },
                 name: "Ada Holt", email: "ada@holtmercer.co.uk", logo: "" };
import { design } from "/print/core/print.js";
await design(CONFIG);       // always last
</script>
```

- **Formats** (`FORMATS` in `library/print/core/print.js`): `card-eu` 85 × 55, `card-us` 3.5 × 2 in, `card-square`
  65 × 65, `postcard-a6`, `flyer-a5`, `flyer-dl`, `poster-a3`, `rollup` 850 × 2000, `banner-3x1` 3000 × 1000 (mm), each
  with its bleed and safe margin. Sizes in a design are written as `calc(var(--k) * 3mm)`: `--k` scales a design
  drawn for one format to the others of its kind (cards never scale down).
- **Layout**: `.full` runs to the bleed edge (`inset: 0`), `.trim` is the finished size, `.safe` is where text goes.
  Backgrounds, photos and patterns must run into the bleed; text and logos must stay in the safe area.
- **Words**: `data-k="field"` is filled from `CONFIG.field`; an empty value removes the element (or the nearest
  `data-row`). `data-href` makes a link (email, phone, web), `<img data-src="logo">` a picture, `data-initials="name"`
  the initials, `data-qr="web"` a QR code to the site, `data-qr="vcard"` a QR code holding the whole contact card.
- **Colours**: the scheme roles (`--bg --ink --accent --on-accent --muted`), from `CONFIG.scheme` (a scheme in
  `library/schemes.json`) and/or `CONFIG.colours`. **Fonts**: one of the demo kit's sets (studio, grotesk, editorial,
  brutal, luxe, tech).
- **Patterns** (SVG, the same every time): `guilloche()` (banknote rosettes), `contours()` (survey lines),
  `halftone()` (dots on a gradient), `microBorder()` (a line of microtext round the edge).
- **Foil / spot UV**: `class="spot"`. It previews as whatever colour the design gives it (`--foil` in the foil card).

Opened in a browser, a design shows its sides scaled to fit with the guides; `?render` is the print layout.

## Templates

`library/print/templates/<id>/` holds `design.html` and `template.yaml` (name, what it is, when to use it, features,
formats). `python tools/printwork.py catalog` renders each one, saves `preview.png` and writes `library/app/print.json`
(the Print tab's catalogue, with each template's CONFIG fields).

| Template | Its feature | Formats |
|---|---|---|
| guilloche | engraved guilloche rosette watermark, microtext border | cards |
| monogram | a huge cropped initial as a tone-on-tone watermark | cards |
| topo | contour lines across both sides, a corner line of coordinates | cards |
| halftone | dots growing across the card and off its edge | cards |
| foil | hot-foil parts and their `spot.pdf` mask | cards |
| qr-split | a colour block front, a vCard QR code on the back | cards |
| flyer-bold | a photo or halftone top, huge headline, points, QR to the site | A5, DL, A3 |
| rollup-clean | roll-up banner, the bottom 200 mm left for the stand | 850 × 2000 |
| banner-wide | 3:1 outdoor banner, hem-safe margins | 3000 × 1000 |

**Where they come from.** We looked for free business card templates with watermarks or security patterns that
could be shipped and edited. Free, print-ready ones with bleed and a licence that allows redistribution are rare:
[freesvg.org](https://freesvg.org/business-card-template-12) has public-domain card SVGs, but without bleed or safe
areas; template sites ([template.net](https://www.template.net/editable/86468/undefined), packs on
[getly](https://www.getly.store/product/business-card-template-pack-10-designs-print-ready-pdf-svg-and-docx),
[4over4's guide](https://www.4over4.com/guide/free-business-card-templates-guide)) restrict redistribution. So these
templates are **our own**, written to the usual print specs (3 mm bleed, 3–5 mm safe margin, 300 dpi, text over 6 pt),
with the patterns drawn by code. Nothing in them is copied from those sources.

## In the app

**Print** (`/app/print.html`): the templates (filter by cards, flyers, banners), a tray for the details (size, the
template's fields, colours, type, a note for Jev) and **Create and open**, which makes a project of `kind: "print"`
(`workspace/projects/<id>/print/`: `design.html` with the details in its CONFIG, `assets/`, `out/`) and renders it.

**Print canvas** (`/app/print-canvas.html?p=<id>`): the design with its guides, or the **Proofs**; **Render**;
**Download** (print.pdf, print-marks.pdf, spot.pdf, the PNG proofs); the check's result above the stage. Tabs:
**Details** (the CONFIG fields as a form; Save re-renders), **Uploads** (a logo, photos, or fetch them from a website
with the site importer), **Guide**, and the chat. A chat turn is a worker turn with `PRINT_JOB` (`tools/projects.py`)
and the `print` skill (`skills/print.md`): it edits `design.html`, renders, fixes what the check reports and looks at
the proofs. The files render again after the turn.

Code: `library/print/core/` (print.js, print.css), `tools/render_print.py`, `tools/printwork.py` (CONFIG editing,
background renders, the catalogue), the routes in `tools/gallery_server.py`.
