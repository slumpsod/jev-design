# Your library

Each person keeps their own look in one place and uses it on every project: their brand kit, their own media, and
styles. A style can come from a reference they like (a video or a website) or from one of their own finished projects.
The shared library (`library/`) belongs to everyone; this one belongs to them. In the app it's the **Your library** tab
(`library/app/mine.html`); the code is `tools/mylibrary.py`.

**Status:** one Haiku round so far (`testing/haiku-report-library1.md`): the brand kit is followed well; a style's pace was not, so films now get a `pace:` warning from the check (its thresholds are untuned guesses). Offline tests: `python -m unittest tools.tests.test_mylibrary`.

## What's in it

| Part | What it is | Where it lives |
|---|---|---|
| Brand kit | Name, tagline, colours by role (bg, surface, ink, muted, accent, on-accent), display and body fonts, logos, and how they write and speak. **Fill from my site** reads their site's colours, fonts (as family names), name, tagline and own logo with `tools/site_import.py`. Only a logo that links home or tops the header counts; sponsors', partners' and footer logos are skipped. The first image uploaded with "logo" in its name goes into an empty kit. | `workspace/profiles/<owner>/library/brand.json` |
| Media | Their photos, footage, music, sounds, logos, fonts and `.cube` looks, each with tags and a note. Upload them, or keep an upload from one of their projects. | `…/library/media/` + `media.json` |
| Styles from a reference | Paste a link. A video (anything yt-dlp can fetch, using the first 3 minutes) is measured by `tools/analyse_ref.py`: pace, cuts, camera, on-screen text, beat and colours. That gives a card, a shot list (`Motion.md`) and a contact sheet. A website gives its colours and fonts. A style is **measured, not copied**: the card tells the worker never to use the reference's footage, words, logos or music. | `…/library/styles/<id>/` |
| Styles from their own work | **Save its style** on a project keeps its picks: scheme, fonts, look, captions, pieces, format, length, sound and music. For a film it also copies `film.html`, so the next film can follow its rhythm. | `…/library/styles/<id>/` |
| Sharing | Share one style, or the whole library (brand kit, media and every style), with another account on the same Pantheon. Shared styles stay in the owner's folder; the other account can pick and read them, but not change them. | `…/library/shares.json` |

Each style has a **card** (`card.md`): the rules the worker follows. The owner can edit the card, add notes, choose what
the style is for (anything, films and videos, film, video edit, site, print; a style from a video starts as "films and videos", one from a site as "sites") and make it the **default** for that kind. There is one default per
kind, and it is pre-picked on new projects.

## Using it on a project

Each new-project page (Library, Motion, Video, Print) has a **From your library** box with:
- a style, from their own styles or ones shared with them;
- the brand kit (on);
- their media (on).

These are stored as the project's `mylib` pick (`{"style": "<owner>/<id>", "brand": true, "media": true}`).
`projects.update` checks it, and a style that isn't theirs and isn't shared with them is refused.

On each chat turn, the runner adds a **From their own library** section to the job, just before their new message. The
section holds:
- the brand kit, with the logos copied into the project's `assets/` as `brand-<file>`;
- the style's card and where its folder is (`film.html`, `sheet.jpg`);
- their media, with paths and tags, to copy into `assets/` when one fits.

The job also lists the style's measured targets (scene length within ±20%, the mix of changes, the tempo). A film's check (`render_motion.py check`) counts its scenes and prints `pace:` when they are off the style's length. When the brand kit and a style are both on, the brand's colours, fonts and logo win, and the style gives pace, moves, layout and type sizes. The job gives each logo's shape (a wide wordmark is sized by its height, never squeezed into a square).

The library beats the shared library's defaults, but it never beats what their message asks for. If a style is deleted
or unshared later, the turn still runs and is told the style is gone.

## API

All of these need a signed-in user, and changes need `X-Jevd: 1` from the app's own pages.

```
GET    /api/library                         everything: brand, media, styles, shares, shared_with_me, job
GET    /api/library/picker?kind=site|film|video|print
GET    /api/library/job                     the link job (a reference being measured, or the brand being read)
GET    /api/library/raw/<owner>/media/<file>, /raw/<owner>/styles/<id>/<file>   (theirs, or shared with them)
PATCH  /api/library/brand                   {name, tagline, colours, fonts, voice, logos}
POST   /api/library/brand/from-site         {url}
PUT    /api/library/media/<file>            raw body (images and sound up to 80 MB, video up to 4 GB)
PATCH  /api/library/media/<file>            {tags, note}
DELETE /api/library/media/<file>
POST   /api/library/keep                    {pid, name}: keep a project's upload
POST   /api/library/styles/from-link        {url, name, source: ""|video|site}
POST   /api/library/styles/from-project     {pid, name}
PATCH  /api/library/styles/<id>             {name, notes, kind, card, default}
DELETE /api/library/styles/<id>
POST   /api/library/share                   {to, what: "*"|<style id>, on}
```

Only one link job runs at a time on a machine, because each runs ffmpeg or a browser.
