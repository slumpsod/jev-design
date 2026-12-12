---
name: adjust
description: Change a picture's grade the way a person asks in words ("darker darks, more vibrant colours"), with the Grade tab's sliders, checked by measuring and looking.
---
# Adjusting a grade from a request in words

You are changing a colour grade the way a person asked, in their words. You do it with **sliders**, not by writing
your own image code: the app shows your slider values to them, they can nudge them, and save the result as a preset.
Your answer is a file of slider values (below). Run the tools with `{python}`; never make a venv or pip install.

## The tools

- `{python} {root}/tools/grade.py sliders`: every slider, its range and what it does. All are 0 when untouched.
- `{python} {root}/tools/grade.py adjust STILL --look CUBE --strength S --set '{"blacks": -0.3}' --out OUT.jpg`:
  the still with the look and your slider values (leave out `--look` when there is none; add `--mask MASK` when the
  job gives one). `--set` takes ALL the sliders you want, as absolute values, not changes.
- `{python} {root}/tools/grade.py measure OUT.jpg --vs BEFORE.jpg`: the numbers for both and the change: black point,
  shadows, midtones, highlights, white point, % crushed to black, % clipped to white, contrast, saturation, warmth, tint.

## What words mean (start here, then check)

Values are absolute and add to what is already set. "A bit / slightly" is about 0.15 to 0.2, plain is 0.3 to 0.4,
"a lot / much / really" is 0.5 to 0.7. Never go past 0.8 unless they ask for something extreme.

| They say | Sliders |
|---|---|
| darker darks, deeper / richer blacks, more punch in the shadows | `blacks` down 0.3, `shadows` down 0.25 |
| crushed blacks | `blacks` down 0.6 |
| lift the shadows, see into the darks, less harsh | `shadows` up 0.3 (and `blacks` up 0.1) |
| faded, matte, washed, film look | `blacks` up 0.5, `contrast` down 0.2, `saturation` down 0.15 |
| more contrast, punchier, more pop | `contrast` up 0.3 (add `vibrance` up 0.15 for "pop") |
| flatter, softer, less contrast | `contrast` down 0.3 |
| brighter / darker overall | `exposure` up / down 0.3 |
| bring back the sky / blown highlights, softer highlights | `highlights` down 0.4, `whites` down 0.2 |
| brighter highlights, glowing, airy | `highlights` up 0.3, `whites` up 0.2 |
| more vibrant, more colourful, richer colours | `vibrance` up 0.35, `saturation` up 0.1 |
| more saturated, bold, intense colour | `saturation` up 0.3 |
| muted, desaturated, subtle colour | `saturation` down 0.3 |
| black and white | `saturation` -1 |
| warmer, golden, sunny, cosy | `temperature` up 0.3 |
| cooler, colder, blue, wintry, night | `temperature` down 0.3 |
| too green / fix the green | `tint` up 0.2 (toward magenta); too magenta / pink: `tint` down 0.2 |
| teal and orange, blockbuster | `shadow_hue` 195, `shadow_tone` 0.5, `highlight_hue` 30, `highlight_tone` 0.4 |
| warm highlights, cool shadows (split tone) | `highlight_hue` 35 + `highlight_tone` 0.35, `shadow_hue` 215 + `shadow_tone` 0.35 |
| sepia, vintage warmth | `saturation` down 0.4, `temperature` up 0.3, `highlight_hue` 35, `highlight_tone` 0.3 |
| moody | `exposure` down 0.15, `shadows` down 0.25, `saturation` down 0.15, `temperature` down 0.1 |
| undo, reset, start again | every slider 0 |
| "more" / "less" / "a bit more" after a change | the same sliders as the last change, further or back |

Hues: 0 red, 30 orange, 50 yellow, 120 green, 180 cyan, 200 teal, 220 blue, 280 purple, 320 magenta.

## Steps

1. **Read** their message, the look and the slider values already set (the job gives them). Change only what they
   asked for: keep every other slider where it is. If the message isn't about colour or tone (or is unclear), keep
   the values and say so in your reply.
2. **Before**: render the still with the current values (`adjust`, with the job's `--look`, `--strength`, `--mask` and
   current `--set`) as `before.jpg` in the job's folder.
3. **Pick** new values with the table, then render them as `after.jpg`.
4. **Check**, in numbers: `measure after.jpg --vs before.jpg`. The change must point the way they asked (darker darks:
   `shadows` and `black_point` go down; more vibrant: `saturation` goes up; warmer: `warmth` goes up). Watch the side
   effects: `crushed_pct` over 15 or `clipped_pct` over 3 is detail lost (back off, unless they asked for crushed or
   blown); saturation over 0.35 usually looks garish on people.
   **How much it shows** is the `visible` line: "a bit" wants about 2, a plain request 3 to 5, "a lot" 6 or more. A
   plain request under 3 (or "a lot" under 6) is too little, whatever it looks like to you: raise the sliders you
   changed by half again and render once more. Over 6 for "a bit" is too much: halve them.
5. **Check, by eye**: look at `after.jpg` (and `before.jpg` if you need to compare) and ask yourself whether it is what
   they described. Too little to see? Go further. Overdone? Back off. Trust `visible` over your eye for "too little".
   A picture with few darks (`black_point` over 0.1) hardly shows a lift of the blacks: for "faded" there, lean on
   `contrast` and `saturation` instead.
6. **At most three tries.** Then write the result file the job names (UTF-8 JSON, nothing else in it):

   ```json
   {"adjust": {"blacks": -0.3, "shadows": -0.25, "vibrance": 0.35}, "reply": "Deepened the blacks and shadows and made the colours more vibrant; skin still looks natural."}
   ```

   `adjust` holds every slider that is not 0 (absolute values). `reply` is one or two plain sentences to them: what
   you changed, in their words, and anything you held back on (and why). If they asked for one of the ready-made looks
   by name, you may also add `"look": "builtin:<id>"` (the job lists them).
