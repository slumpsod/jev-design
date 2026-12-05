# Building a starter

A starter is a **rough shape for a whole website**: a greybox page that already has the layout, the type scale,
the sections in order and the feature slots marked, and that takes any colour scheme. A person browses it to
pick a direction; the site worker copies it as the base of a build and fills it in.

Read first:
- `library/starters/product-landing/` (index.html + starter.yaml): **the reference. Match its structure, quality
  and conventions exactly.**
- `library/starters/base.css` and `base.js`: shared tokens, grid, greybox pieces (`.ph`, `.ph.x`, `.lines`,
  `.label`, `.btn`, `.chip`, `.head`), the scheme loader and slot labels. Use them; add page CSS in a `<style>`.
- `library/schemes.yaml`: the colour schemes (roles bg, surface, ink, muted, line, accent, on-accent).
- `library/taxonomy.yaml` and `library/features/INDEX.md`: the features you can name in slots.
- The `examples` templates in `library/templates/<id>.yaml`: the studied sites this shape comes from. Take the
  composition ideas (what's where, proportions, rhythm), not their specifics.

Rules:
1. Colours ONLY through the role variables (`var(--bg)` etc., `color-mix()` of them is fine). No hex values in the
   page. It must look right in a light AND a dark scheme.
2. Type only through `var(--font-display)` / `var(--font-body)` and the `--step-*` scale; space through `--s*`,
   `--margin`, `--gutter`.
3. Greybox, not a finished site: `.ph` blocks with a `data-ph` saying what goes there ("hero photo", "3D object",
   "project video"), `.lines` for running text, short honest placeholder copy that says what the line is for
   ("One line that says what it does."). No images, no real brand.
4. Mark feature slots with `data-slot="feature-a|feature-b|feature-c"`: 2-3 real feature ids from the library that
   fit that spot (check they exist in `library/features/`). 4-8 slots on a page.
5. Responsive: works at 390 px wide (stack, hide secondary nav), and at 1280.
6. The page works with `?scheme=<id>` and `?clean=1` (base.js handles both); `<html data-scheme="...">` sets the
   default scheme; include `<script type="module" src="../base.js"></script>` last.
7. Write `starter.yaml` beside it in the reference's format: id, name, for, page, scheme, also_good_with (3-5
   schemes), fonts, examples, summary, sections (id, layout, content, slots), responsive, worker_notes.

Check it: screenshot it with Playwright at 1280x800 (full page) and 390x844, in its default scheme and in one
scheme of the opposite mode, from `http://127.0.0.1:8770/starters/<id>/index.html?scheme=<id>`. Wait for
`window.__demoReady === true`. Check the console for errors and open the screenshots with Read. Fix anything that
overlaps, overflows, is unreadable, or doesn't read as the shape it's meant to be. Do at least one improvement round.
Write only inside `library/starters/<id>/`. No git, no servers, leave port 8086 alone.
