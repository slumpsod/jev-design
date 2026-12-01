# Jev Design

A companion app for [jev-harness](https://github.com/slumpsod/jev-harness): a design worker that makes
**motion graphics and websites** (video editing and colour grading come later). It runs on the harness's
strong model (Strata) and leans on a large library of **sources, assets and recipes** instead of
inventing designs from nothing.

## Status

Early, and unverified. The first job is the library: studying the sites, templates and tools worth learning
from, and turning them into our own templates and features.

## Layout

| Path | What it holds |
|---|---|
| `library/templates/` | Whole-page compositions (layout, sections, type, palette, motion) with named **slots** for features. |
| `library/features/` | Single effects and components (cursor trail, glass lens, fluid reveal, smooth scroll…), each with the **knobs** a design can turn and the slots it fits. |
| `library/sources/` | The research the two come from: one YAML entry per website studied, plus `tools.yaml` for libraries, each with its licence and how we may use it. |
| `tools/` | The probe (headless browser pass over each site) and the runner that has the harness worker write the entries and split them into templates and features. |
| `docs/` | [The library format](docs/library-format.md) and notes. |

A design is **one template + its slots filled with features + knob values**, so any part can be swapped or
tuned. Each template and feature moves from `described` to `demo` (a working demo file) to `verified`
(rendered and checked).

## How the library is built

The harness worker (Jed's strong model, Strata, through `jevh`) does the research and writing; Claude sets
the jobs and checks the results.

```powershell
python tools/probe_sites.py workspace/probe library/sources/sites.txt   # screenshots + stack facts per site
python tools/catalog_sites.py --until 15:30                             # worker: entry, then template + features
python tools/library_index.py                                           # rebuild the INDEX.md files
```

The runner sends nothing while Strata is busy with another task, and `--until` stops it starting new work
after a given time. Run it again to carry on where it stopped.

## Licence rules for the library

The worker builds things for real use, so the library only holds what we are allowed to hold.
Every source entry carries a `use:` value:

- **`vendor`** – permissive licence (MIT, Apache, OFL, CC0): code or assets can be copied into the library.
- **`install`** – free to use in a site but not to redistribute (e.g. MIT + Commons Clause, GPL for CSS we
  don't want to inherit): the recipe says how to install it into a project; the code never lives in this repo.
- **`study`** – someone's live site or a marketplace template: we record the techniques and write our own
  recipe; we never copy its code, images, copy or fonts.
- **`fetch`** – free stock (Unsplash, Pexels…): fetched per project, never bulk-stored.

See [docs/sources.md](docs/sources.md) for the current catalog.
