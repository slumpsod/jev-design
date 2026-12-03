# Marks: licences

All 74 marks in this folder are **authored for Jev Design** (circles, arcs, polygons, stroked letterforms and
noise blobs built by `tools/make_marks.py`). They are dedicated to the public domain under **CC0 1.0**; use,
change and redistribute them freely, no credit needed.

- No third-party icon set is vendored here. Icon sets were considered and passed over: the permissive ones
  (Lucide ISC, Tabler/Phosphor/Feather/Heroicons MIT) are UI icons, not marks, and the brand sets (Simple Icons
  and similar) are trademarks.
- None is, or is meant to resemble, a real company's logo. The `mono-*` letters are plain geometric letterforms
  with no typeface behind them. If one ever looks too close to a real mark in a project, change it.
- Do not add marks from a set unless its licence is CC0, MIT, Apache-2.0 or OFL, and record it in
  `library/sources/tools.yaml` and in `catalog.json` (`source`, `licence`).
- Regenerate with `python tools/make_marks.py` (this overwrites the SVGs and `catalog.json`).

Format: `viewBox="0 0 64 64"`, one `<path fill-rule="evenodd">`, `fill="currentColor"`, no metadata. `catalog.json`
also carries the path data (`d`) of each mark, so a feature can sample it without fetching the SVG.
