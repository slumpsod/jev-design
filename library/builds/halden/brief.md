# Brief: Halden

**Halden** is a small, fictional ceramics studio in Copenhagen: two makers, hand-thrown stoneware (cups, bowls,
vases) in quiet glazes, sold in small seasonal runs. The site is their home page: it should feel calm, tactile and
expensive, like a gallery more than a shop. Mood: warm off-white and clay tones, generous space, refined motion.

**Sections**

1. Intro: a short loading veil that collapses into the page (feature `intro-veil-collapse`).
2. Hero: the studio name very large, revealed character by character (adapt
   `workspace/vendor/codrops-text-character-animations`), with a one-line pitch. Moving the pointer over the hero
   leaves a trail of photographs of pots and studio life (feature `cursor-image-trail`; its demo is
   `library/features/cursor-image-trail/demo.html` if it exists by the time you start, else build it from
   `workspace/vendor/codrops-motion-trail`).
3. Work: a grid of 8-12 pieces that animates in as you scroll, with smooth scrolling for the whole page (adapt one
   of the demos in `workspace/vendor/codrops-scroll-animations-grid`, with Lenis + GSAP ScrollTrigger).
4. Collection index: this season's pieces as a list of rows (name, glaze, year, price); hovering a row inverts it
   with a sweeping plate (feature `blend-difference-row-wipe`).
5. Studio + footer: a short paragraph about the makers, visiting hours, an email link, and photo credits.

**Photos:** `photos()` from the kit; look for categories/tags like object, interior, texture, ceramic, pottery,
clay, hands, studio, craft (the catalog is still being tagged: if tags are thin, pick by tone/colour - warm, light).
**Type:** `fonts("luxe")` or `fonts("editorial")`. All copy is yours; the brand is invented.
