# Music beds

Six short beds for films, made from scratch by `tools/music.py` (synthesised in numpy, no samples), so they are ours
and free to use anywhere (CC0). Each folder holds `track.ogg` (levelled to -16 LUFS) and `grid.json`: the tempo, the
bars, the sections, the drop and the hits, exact because the track was written from them.

| id | BPM | bars | drop | mood | for |
|---|---|---|---|---|---|
| `bright-118` | 118 | 16 | bar 9 (16.27 s) | bright, optimistic | product demos, hardware, feature tours |
| `calm-84` | 84 | 12 | none | calm, cinematic, spacious | model launches, thoughtful announcements |
| `playful-108` | 108 | 16 | none | friendly, playful, light | consumer features, friendly assistants |
| `tech-124` | 124 | 18 | bar 11 (19.35 s) | technical, precise, cool | developer tools, 3D, glassy UI |
| `teaser-96` | 96 | 12 | bar 9 (20.00 s) | dark, tense, minimal | teasers, countdowns, monochrome reveals |
| `drive-128` | 128 | 20 | bar 9 (15.00 s) | energetic | roundups, many announcements, fast cuts |

They are made, not played: nobody had listened to them when they were added (2026-12-11). Listen before a client
hears one, and change `BEDS` in `tools/music.py` if one sounds off (`python tools/music.py build <id>` remakes it).

## In a film

```js
await film.music("tech-124", { drop: 9.5 });     // the drop lands on the film's big moment at 9.5 s
film.tl.to(logo, { scale: [0.8, 1] }, { at: film.bar(9), dur: 0.6 });   // on the downbeat of bar 9
film.sound("impact-heavy-hard", film.beat(32));
```

The renderer mixes the bed at -22 LUFS (`MUSIC_LUFS` in `tools/sound.py`, `gain_db` to change it), dips it under the
sound effects, and fades it out over the film's last 1.5 s. With `sync` on (the default) the film's cuts and sound hits
move onto the beat: see docs/making-a-film.md, "Music".

## A client's track

`python tools/beats.py song.mp3` writes `song.grid.json` beside it (tempo, beats, bars, drops, sections; a numpy port
of editast's beat tracker, tools/LICENSES/). If the tempo it hears is half or double the one you feel, run it again
with `--tempo 90` (or whatever you feel). Put both files in the film's folder and `await film.music("song.mp3")`.
Use only music the client has the rights to.
