# Looks (colour grades)

Written by `tools/make_grades.py`: don't edit by hand. Each look is a 33-point 3D LUT (.cube). On a film: `Film.create({ scheme, grade: "warm-film" })` (the renderer grades the video as it encodes; the browser preview stays ungraded). A video: `python tools/grade.py video library/grades/<id>.cube in.mp4 --out out.mp4`. A picture: `python tools/grade.py apply ...`. A client's own look from their before/after stills: `python tools/grade.py fit before.jpg after.jpg --out workspace/<project>/look.cube`.

## teal-orange

The blockbuster look: skin and warm colours pushed orange, sky, water and shadows pushed teal.

**Use for:** Action, travel, sport, bold brand films.  
**In numbers:** more contrast, teal shadows, teal midtones, more saturated  
**Preview:** `teal-orange.jpg` (left as shot, right graded)

## warm-film

Warm, soft film: lifted blacks, rolled-off highlights, a little less colour.

**Use for:** Food, craft, hospitality, lifestyle.  
**In numbers:** darker, lifted, faded blacks, softened highlights, warm shadows, warm midtones, warm highlights  
**Preview:** `warm-film.jpg` (left as shot, right graded)

## golden-hour

Late-afternoon sun: warm, glowing highlights and midtones.

**Use for:** Outdoor, property, travel, anything sunny.  
**In numbers:** brighter, warm shadows, warm midtones, warm highlights, more saturated  
**Preview:** `golden-hour.jpg` (left as shot, right graded)

## cool-night

Blue, darker and quieter.

**Use for:** Night scenes, tech, calm or moody films.  
**In numbers:** darker, softened highlights, teal midtones, teal highlights, less saturated  
**Preview:** `cool-night.jpg` (left as shot, right graded)

## bleach-bypass

Silvery and harsh: little colour, hard contrast.

**Use for:** War, industry, gritty drama, sport grit.  
**In numbers:** darker, more contrast, less saturated  
**Preview:** `bleach-bypass.jpg` (left as shot, right graded)

## faded-matte

Matte and faded: grey blacks with a cool cast, soft whites.

**Use for:** Fashion, editorial, indie, nostalgia.  
**In numbers:** less contrast, lifted, faded blacks, softened highlights, cool shadows, warm highlights, less saturated  
**Preview:** `faded-matte.jpg` (left as shot, right graded)

## vintage

Old print: faded, magenta-warm, low contrast.

**Use for:** Retro, archive, heritage brands.  
**In numbers:** less contrast, lifted, faded blacks, magenta shadows, magenta midtones, warm highlights, less saturated  
**Preview:** `vintage.jpg` (left as shot, right graded)

## cross-process

Cross-processed film: yellow-green highlights, blue shadows, punchy.

**Use for:** Music, youth culture, experimental.  
**In numbers:** brighter, more contrast, softened highlights, warm shadows, green midtones, cool highlights, more saturated  
**Preview:** `cross-process.jpg` (left as shot, right graded)

## punchy

Vivid and contrasty, made for phones.

**Use for:** Social clips, product colour, kids.  
**In numbers:** darker, more contrast, more saturated  
**Preview:** `punchy.jpg` (left as shot, right graded)

## clean-commercial

Neutral and crisp: a touch more contrast and colour, slightly cool whites.

**Use for:** Corporate, SaaS, product demos.  
**In numbers:** darker  
**Preview:** `clean-commercial.jpg` (left as shot, right graded)

## mono-contrast

Black and white with firm contrast.

**Use for:** Portraits, architecture, documentary.  
**In numbers:** darker, more contrast, black and white  
**Preview:** `mono-contrast.jpg` (left as shot, right graded)

## sepia

Brown-toned old photograph.

**Use for:** History, archive moments (sparingly).  
**In numbers:** brighter, more contrast, warm shadows, warm midtones, warm highlights, less saturated  
**Preview:** `sepia.jpg` (left as shot, right graded)
