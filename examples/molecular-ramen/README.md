# Impossible Kitchen: Molecular Ramen

A branching, playable food film. Pick a broth, watch the bowl assemble itself from separate layers, then play with your food.

```sh
node packages/play/play.js ./examples/molecular-ramen
```

Deep links: `?cut=tonkotsu`, `?cut=shio`, `?cut=miso` play a single bowl straight through (no broth question, no "another bowl?" detour); `?chapter=finale-shio` jumps to an ending.

## What it demonstrates

- **Layered compositing.** Every element is its own transparent `image` layer: slate counter, bowl, three broth discs, the noodle nest and 13 toppings. Nothing is pre-composited, so each bowl is assembled live in the browser.
- **Word-locked timing.** Each topping lands on the exact spoken word, and the editorial typography, ingredient call-outs, captions and Companion transcript are all driven by word timestamps.
- **Baked physics.** Toppings are dropped through an offline 2D physics simulation (landing, sliding, colliding with each other and the bowl wall). The result ships as ordinary `motion.keyframes[]`, so scrubbing is deterministic.
- **Live physics on pause.** At the end of each bowl, `views/playground/` takes over with the identical layout and a real-time physics engine: drag and flick toppings, watch ripples, hear them plop.
- **Branching that respects cuts.** The broth question and each "Another bowl?" prompt live in their own short chapters, so the single-bowl `cuts[]` skip them; inside a bowl the pause only offers `Done playing →` (`resume`), which continues to the next chapter of whichever cut is playing.
- **Recipe card ending.** Each bowl has its own finale whose selectable HTML recipe card (`views/recipe/`) reveals on the master clock and stays on screen through the closing pause.
- **Audio.** Narration clips (one trimmed at a sentence boundary with `trim_start_ms` to fit a noodle line in between), a looping score with speech `ducking`, and panned foley `sfx` placed per drop.
- **Stage camera, blend modes, masks.** Camera push and release over the bowl, `screen`-blended steam with radial masks, `wipe-down` oil drizzle, spring and cubic-bezier easing.

## Layout

| Path | Contents |
| --- | --- |
| `webvideo.json` | The manifest. |
| `views/type/` | Word-timed typography and leader-line call-outs (frame overlay, pointer-transparent). |
| `views/playground/` | Live physics playground (Matter.js, MIT) shown at each bowl's pause. |
| `views/recipe/` | Recipe card for the chosen bowl, held on screen at the end. |
| `assets/layers/` | Transparent WebP cutouts with baked contact shadows. |
| `assets/data/` | `scene.js` (shared bowl layout and settled topping positions), `type.js` (phrases and word timings) and `recipes.js`. |
| `assets/audio/` | Narration, score and foley. |
| `assets/fonts/` | Instrument Serif and Inter (SIL Open Font License). |
