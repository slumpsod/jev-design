# Sound effects

641 free sounds for films, videos and motion graphics. Every one is **CC0** (free for any use, commercial too, no
credit needed), so they live here in the library and go in any project. `tools/sound.py` finds them, places them on a
moment and mixes them onto a video or a film.

| Folder | Sounds | What | From |
| --- | --: | --- | --- |
| `sfx-kit/` | 320 | **Start here.** Made for videos and motion graphics: whooshes, pops, impacts, risers, logo stings, UI, typing, notifications, data, money, celebration (28 categories). Each has a description, what to use it for and avoid it for, a sync point chosen by ear, a level and the move lengths it fits. `GUIDE.md` maps on-screen moments to sounds. | [Wyzowl SFX Kit](https://github.com/wyzowl/sfx-kit) 1.0.0 |
| `kenney/interface/` | 100 | Short UI sounds: clicks, toggles, confirmations, errors, drops, scrolls | Kenney Interface Sounds |
| `kenney/ui/` | 51 | Clicks, switches, rollovers | Kenney UI Audio |
| `kenney/sci-fi/` | 73 | Lasers, engines, force fields, metal impacts, explosions, doors | Kenney Sci-fi Sounds |
| `kenney/digital/` | 62 | Retro game tones: lasers, phasers, power-ups, zaps | Kenney Digital Audio |
| `sse-swooshes/` | 35 | Recorded swishes, sci-fi swishes and firework swooshes, cut from three long recordings | USC/Sunset Editorial on the Internet Archive |

The Kenney and SSE sounds came without data: `more.json` has what `tools/sound.py index` measured for them (length,
level, loudest point). Their descriptions come from their file names only and their sync point is their loudest 10 ms,
right for clicks and hits, a guess for long sounds: prefer the kit, and listen when you use these.

## Use them

```
python tools/sound.py find "logo reveal"                 # sounds for a moment, best first
python tools/sound.py show whoosh-fast-soft              # one sound's data
python tools/sound.py mix in.mp4 cues.json --out out.mp4 # put sounds on a video (keeps its own sound)
```

In a film: `film.sound("pop-small-in", t)`, and the renderer mixes them in (`docs/making-a-film.md`).

- **Place by the moment.** A cue's `at` is when the thing happens on screen; the sound starts at `at` minus its sync
  point, so a whoosh peaks at the move's fastest point and an impact hits on the landing frame. Measured: mixed
  sounds land within 8 ms of their cue (a quarter of a frame).
- **Levels are matched.** Every sound is brought to the kit's scale (a medium effect's loudest 150 ms at about
  -20.5 LUFS), so they sit together; `gain_db` changes one from there. Soft, medium and hard variants differ on
  purpose: pick the intensity instead of turning one up. A limiter keeps stacked sounds from clipping.
- **Fit a move's length** with `rate` (0.85 to 1.2 for most; the kit's `adapt.rate` says), or the next speed.
- **Less is more.** Sound the moments that matter (the title, the reveal, the landing, the end card), keep one
  intensity across a film, and don't put a sound on every move.

## Licences

All CC0 1.0: `sfx-kit/LICENSE`, `kenney/LICENSE.txt` (Kenney's packs, checked on kenney.nl and OpenGameArt, uploaded
by Kenney), and the SSE swooshes (CC0 on archive.org/details/SSE_Library_SWOOSHES). Music is in `library/music/`
(MUSIC.md): beds we made ourselves with `tools/music.py`, because free music that may be kept in a library is rare
(Pixabay's may be used in a film but not redistributed; Kevin MacLeod's needs a credit).
