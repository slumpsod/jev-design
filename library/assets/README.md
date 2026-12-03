# Assets and their licences

Every pack has a `manifest.json` with a source and a licence per file. Only add what is CC0, our own, or as permissive.

| Pack | What | Licence | Made or fetched by | In code |
|---|---|---|---|---|
| `models/` | glTF objects | CC0: Poly Haven; `scifi_helmet` is Khronos glTF-Sample-Assets SciFiHelmet | `tools/fetch_polyhaven.py` | `asset(MODELS.x)` |
| `hdri/` | lighting | CC0: Poly Haven | `tools/fetch_polyhaven.py` | `asset(HDRI.x)` |
| `cutouts/` | transparent renders of CC0 models | CC0 | `tools/render_cutouts.py` | `cutouts()` |
| `inked/` | ink drawings of CC0 models, and drawn scene pieces | CC0 | `tools/ink_cutouts.py`, `tools/ink_scene.py` | `inked()` |
| `clips/` | silent loops rendered from the CC0 models | CC0 | `tools/render_clips.py`; the keyed pair (colour over matte) and the path-traced stills by `tools/render_sets.py` | `clips()` |
| `stills/` | single renders | CC0 | `tools/render_clips.py`, `tools/render_sets.py`; see its manifest | `asset("stills/...")` |
| `photos/` | a catalogue only, no image files | Unsplash License, author kept per photo, loaded through picsum.photos | `tools/tag_photos.py` | `photos()` |

`photos()` is a placeholder: a real project uses the client's photos or generated ones. Fonts are linked, not stored:
Google Fonts and Fontshare; keep each one's own licence. Libraries load from the pinned CDN links in the kit.
