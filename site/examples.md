---
title: Reference Examples
---
<script setup>
import Example from './.vitepress/theme/Example.vue'
</script>

# Reference Examples

Every example below is a live, schema-validated WebVideo 1.0 bundle running directly in `<webvideo-player>` beside its `webvideo.json` visual definition.

## 1. Minimal SVG, Audio & Chapters

Demonstrates `kind: "svg"` visuals, `audio[]` (`speech` and `sfx`), captions, and `chapters[]` with word-timed transcripts, copyable snippets, and links.

<Example src="/examples/minimal/webvideo.json" title="From point to triangle" />

## 2. HTML Views & Live DOM Effects

Demonstrates multi-folder `kind: "html"` views (`views/architecture/index.html` and `views/metrics/index.html`) speaking the `webvideo:step` / `webvideo:applied` / `webvideo:measure` / `webvideo:geometry` / `webvideo:navigate` protocol, `interactive_on_pause` text selection, embedded `<video>` sync (`media[]`), and `effects[]` (`highlight` with `words[]`, `underline`, `spotlight`, `laser`, `arrow`, `stamp`) using combined `{ selector, box }` targets.

<Example src="/examples/html-views/webvideo.json" title="HTML Views & Live DOM Effects" />

## 3. Overlapping Layers, PiP & Path Motion

Demonstrates concurrent `video`, `image`, `svg`, and `html` layers using `box`, `z`, `space: "stage" | "frame"`, circular `radius: 0.5` PiP, animated `crop`, `enter`/`exit` transitions, Catmull-Rom `smooth` waypoint path motion, fullscreen-to-PiP morphing, stage `camera[]` pan/zoom, and `soundtrack` with automatic `ducking`.

<Example src="/examples/layers-and-motion/webvideo.json" title="Overlapping Layers, PiP & Path Motion" />

## 4. Image Frame Sequences, Cursor, Cuts & Interactions

Demonstrates `kind: "image"` `frames[]` with a bound `cursor` effect (glides and click ripples), named `cuts[]` (`Overview (6s)` and `Metrics Only`), and stage `interactions[]` (`hotspot`, `choice`, and `cta` with auto-pause).

<Example src="/examples/interactive-tour/webvideo.json" title="Interactive Dashboard Tour" />

## 5. Multi-Language & Multi-Track Captions

Demonstrates sibling `webvideo.json` and [`webvideo.de.json`](/examples/localization/webvideo.de.json) linked via `locales[]` (switch language in the player bar or via `?lang=de` while sharing neutral `assets/`), paired with multi-track `captions[]` (`en` and `de`).

<Example src="/examples/localization/webvideo.json" title="Multi-Language Geometry" />
