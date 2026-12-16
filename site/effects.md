---
title: Camera, Effects & Interactions
description: Direct viewer focus with smooth camera-to-camera handoffs, seven vector attention effects, chapters, named cuts, stage interactions, and localized manifests.
---

# Camera, effects & interactions

WebVideo separates vector camera moves, vector attention overlays, and interactive navigation from visual assets so they stay crisp at any display DPI.

## Stage camera (`camera[]`)

Camera moves pan and zoom all `space: "stage"` layers (leaving `space: "frame"` layers pinned):

```json
"camera": [
  {
    "id": "push",
    "start_ms": 32500,
    "end_ms": 36800,
    "transition_ms": 2650,
    "target": { "box": { "x": 0.52, "y": 0.12, "width": 0.43, "height": 0.46 } },
    "easing": [0.33, 0, 0.2, 1]
  },
  {
    "id": "drift",
    "start_ms": 36800,
    "end_ms": 40500,
    "transition_ms": 2200,
    "target": { "box": { "x": 0.44, "y": 0.22, "width": 0.5, "height": 0.5 } },
    "easing": [0.37, 0, 0.63, 1]
  }
]
```

Each move eases in over `transition_ms` and holds until `end_ms`. When a camera move starts immediately at (or overlaps) the preceding move's `end_ms`, the player smoothly interpolates from the outgoing camera's `{ scale, tx, ty }` instead of snapping back to `1x`.

## Vector attention effects (`effects[]`)

Seven built-in vector effects render on a DPR-scaled canvas without baking overlays into media:

- **`highlight`** — Rounded translucent highlight box with optional `words[]` reveal schedule and `bottom_border`.
- **`underline`** — Solid or dashed animated underline wipe with optional `words[]` schedule.
- **`spotlight`** — Dimmed stage backdrop with one or more feathered `rounded-rect` or `ellipse` cutouts.
- **`laser`** — Glowing pointer with comet trail along linear or Catmull-Rom `smooth` waypoints.
- **`arrow`** — Curved or straight directional arrow between normalized points or measured target anchors.
- **`stamp`** — Animated callout badge (`fade` or `pop`) with optional icon (`check`, `cross`, `warning`, `star`, `info`, `arrow-right`) and label.
- **`cursor`** — Timed pointer path (`samples[]`) with click ripple rings (`clicks[]`).

Set `visual` on an effect to bind it to a specific layer's local `0..1` coordinates, `z`, `space`, and motion transform; omit `visual` for stage-wide coordinates.

## Chapters, cuts & localization

- **`chapters[]`**: Define navigable segments with optional `thumbnail`, word-timed `transcript[]`, copyable `snippets[]` (`code` or `terminal`), and reference `links[]` rendered in the Companion panel.
- **`cuts[]`**: Define named subsets of `chapters[]` (e.g. a 30-second highlights cut) on the same manifest without duplicating assets.
- **`locales[]`**: Link sibling localized manifests (`webvideo.de.json`, etc.) sharing neutral `assets/` while preserving active chapter position when switching languages.

## Stage interactions (`interactions[]`)

Add clickable overlays timed to `[start_ms, end_ms]` with optional auto-pause (`pause: "start" | "end"`):

- **`cta`** — Action button (`resume`, `seek` to chapter or `at_ms`, or external `link`).
- **`hotspot`** — Pulsing target marker positioned on stage or bound to a `visual`.
- **`choice`** — Multi-branch prompt card letting viewers jump to different chapters, timestamps, or URLs.
