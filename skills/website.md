---
kind: website
title: Building or changing a website from the library (starters, schemes, features)
---
# Skill: building a website

You compose from the library; you don't invent effects. Starters give the page's shape (`{root}/library/starters/`),
schemes the colours and fonts (`{root}/library/schemes.yaml`), features the effects (`{root}/library/features/<id>/feature.js`,
`mount(root, knobs)`). The full map of what is there is `{root}/docs/building-a-site.md`: read it only for what the
job doesn't already tell you. Use full paths: your working directory is not the project folder.

## Rules

- Load library code by absolute path from the server (`/demo-kit/kit.js`, `/demo-kit/kit.css`,
  `/features/<id>/feature.js` + its `feature.css`, `/starters/base.css`). Import a feature and mount it: never copy
  its code into the site, and don't read its code unless its mount fails.
- Colours are the scheme's role variables (`var(--accent)`), never hex in the page. Knob values go in one `CONFIG`
  object at the top of the site's script.
- Write the site's own copy (a brand name, real sentences): never a demo's placeholder words, never Lorem ipsum.
- One smooth-scroll and one animation system for the whole page.
- Photos from `photos()` are placeholders; the person's uploads win. Ask by what is in the picture (`tags`,
  `strict: true`) and check each one's `subject`. Generic subjects are fine and expected: a cup, a pastry, hands at
  work, a desk, a boat, the sea, a plant. `strict` already leaves out photos of a particular place (skylines,
  streets, landmarks, signs) unless their subject is what you asked for. Leave a photo out only when the one you got
  shows the wrong place or thing (a Lisbon harbour must not get a brick street). A hero, gallery or card that the
  starter plans with a picture still gets one: pick the nearest generic subject rather than leave it bare.

## Work in this order

1. **Write the whole site in your first few steps**: index.html, site.css, site.js, every section with real copy,
   every chosen feature mounted (from the starter's greybox page if there is one). A working whole page first,
   polish after.
2. **Check it** with the checker the job names ({check}). It prints errors, failed requests, `layout:` warnings and the
   paths of desktop and phone screenshots. look_at the screenshots. `contrast:` names words too faint to read on
   what is behind them (white on a frosted card, grey on grey): always a fault. The `pictures from the catalogue`
   line says what each stock photo shows: one that isn't this business's world (a laptop on a café's hero, a
   waterfall for a jazz night) is a fault too; swap it or leave it out.
3. **Fix** every error and every warning; a warning is a fault until the screenshot shows it isn't (look at that
   spot before you explain one away). Check again. Decide and write rather than deliberating:
   the check shows you what is wrong.
4. **Stop** when the job is done and the check is clean, and reply in two or three plain sentences: what you built
   and anything you need from the person. Don't start the server or another one, and don't call /api/.
