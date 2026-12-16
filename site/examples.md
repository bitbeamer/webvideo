---
title: Reference Examples
description: Live, schema-validated WebVideo 1.0 bundles demonstrating multi-layer compositing, HTML views, SVG graphics, camera moves, spatial audio, and interactive chapters.
---
<script setup>
import Example from './.vitepress/theme/Example.vue'
</script>

# Reference Examples

Every example below is a live, schema-validated WebVideo 1.0 bundle running directly in `<webvideo-player>` with its own `webvideo.json` manifest.

## 2,400 Drone Show

A single-scene Three.js WebGL HTML view synchronized deterministically to `webvideo:step`'s `elapsedMs`. 2,400 luminous drones lift off from a ground grid, converge in a counter-rotating vortex to a suspenseful soundtrack, and lock into the `webvideo.dev` emblem and wordmark—then auto-pause at 20 seconds with a branching `choice` interaction so you decide their 5-second shutdown: **Supernova Detonation** or **Aurora Sky Ascent**.

<Example src="/examples/drones/webvideo.json" title="2,400 Drone Show" featured />

[Open the full player](/examples/drones/) · [Jump to the formation lock](/examples/drones/?t=14) · [Inspect the manifest](/examples/drones/webvideo.json)

## Beneath the Surface

Explore WebVideo through an underwater field guide combining MP4 video, photography, SVG overlays, live selectable HTML, camera zoom, macro PiP, Web Audio ducking, cuts, and stage interactions.

<Example src="/examples/dive/webvideo.json" title="Beneath the Surface" featured />

[Open the full player](/examples/dive/) · [Watch the highlights](/examples/dive/?cut=short) · [Inspect the manifest](/examples/dive/webvideo.json)

## Totality

Follow the Moon’s shadow across Earth. Procedural solar plasma and corona streamers run in a deterministic HTML view paired with a smooth Catmull-Rom SVG umbra marker, word-timed highlights, laser trace, spotlight, underline wipe, static chapter thumbnails, and cuts.

<Example src="/examples/totality/webvideo.json" title="Totality" featured />

[Open the full player](/examples/totality/) · [Jump to the eclipse](/examples/totality/?chapter=totality) · [Inspect the manifest](/examples/totality/webvideo.json)

## After Hours

A transparent PNG vinyl record spins over a looping MP4 of moving waves while an SVG starburst travels independently across the frame. Jump to the next chapter to see the lettering and colors shift.

<Example src="/examples/after-hours/webvideo.json" title="After Hours" />

## Above the Ridge

Follow the PNG balloon and SVG birds along separate Catmull-Rom curves above a moving landscape while the title stays pinned in `space: "frame"`.

<Example src="/examples/above-the-ridge/webvideo.json" title="Above the Ridge" />

## Interactive Dashboard Tour

Demonstrates timed `image` `frames[]` sequences paired with a bound `cursor` effect (smooth glides and click ripples), named `cuts[]`, and auto-pausing `hotspot`, `choice`, and `cta` stage interactions.

<Example src="/examples/interactive-tour/webvideo.json" title="Interactive Dashboard Tour" />

## Nested Composition

Composes **Beneath the Surface** (`cut: "short"`), **Totality** (variable-rate `segments[]`), and **Above the Ridge** simultaneously as synchronized `kind: "webvideo"` layers driven by one master clock.

<Example src="/examples/nested/webvideo.json" title="Nested Composition" />
