---
title: Reference Examples
---
<script setup>
import Example from './.vitepress/theme/Example.vue'
</script>

# Reference Examples

Every example below is a live, schema-validated WebVideo 1.0 bundle running directly in `<webvideo-player>` with its own `webvideo.json` manifest.

## Beneath the Surface

Explore WebVideo through an underwater field guide. Watch the words light up as the narrator speaks, then pause to select the text or zoom in on the jellyfish. Open Chapters for the code behind each scene.

<Example src="/examples/dive/webvideo.json" title="Beneath the Surface" featured />

[Open the full player](/examples/dive/) · [Watch the highlights](/examples/dive/?cut=short) · [Inspect the manifest](/examples/dive/webvideo.json)

The underwater images and narration are AI-generated.

## Totality

Follow the Moon’s shadow across Earth. The narration highlights each label as you hear it. Scrub through the eclipse to move the Moon across the Sun and reveal the corona.

<Example src="/examples/totality/webvideo.json" title="Totality" featured />

[Open the full player](/examples/totality/) · [Jump to the eclipse](/examples/totality/?chapter=totality) · [Inspect the manifest](/examples/totality/webvideo.json)

Adapted from [SlideVideo’s Totality](https://github.com/bitbeamer/slidevideo/tree/main/examples/totality). The path and distances are illustrative.

## After Hours

A vinyl record spins over an MP4 of moving waves. The record is a transparent PNG. The yellow starburst is an SVG that moves independently across the frame. Jump to the next act to see the lettering and colors change.

<Example src="/examples/after-hours/webvideo.json" title="After Hours" />

## Above the Ridge

Follow the balloon as it rises, turns and recedes. The PNG balloon and SVG birds follow separate curves above a moving landscape. The title stays in place as the scenery moves.

<Example src="/examples/above-the-ridge/webvideo.json" title="Above the Ridge" />

## Sound Check

Press play with sound on. Each orange cue plays a chime. At each green cue, listen for the music to dip under the spoken count and return. Open a chapter to inspect the audio settings.

<Example src="/examples/sound-check/webvideo.json" title="Sound Check" />

## Minimal SVG, Audio & Chapters

Demonstrates `kind: "svg"` visuals, `audio[]` (`speech` and `sfx`), captions, and `chapters[]` with word-timed transcripts, copyable snippets, and links.

<Example src="/examples/minimal/webvideo.json" title="From point to triangle" />

## HTML Views & Live DOM Effects

Demonstrates multi-folder `kind: "html"` views (`views/architecture/index.html` and `views/metrics/index.html`) speaking the `webvideo:step` / `webvideo:applied` / `webvideo:measure` / `webvideo:geometry` / `webvideo:navigate` protocol, `interactive_on_pause` text selection, embedded `<video>` sync (`media[]`), and `effects[]` (`highlight` with `words[]`, `underline`, `spotlight`, `laser`, `arrow`, `stamp`) using combined `{ selector, box }` targets.

<Example src="/examples/html-views/webvideo.json" title="HTML Views & Live DOM Effects" />

## Overlapping Layers, PiP & Path Motion

Demonstrates concurrent `video`, `image`, `svg`, and `html` layers using `box`, `z`, `space: "stage" | "frame"`, circular `radius: 0.5` PiP, animated `crop`, `enter`/`exit` transitions, Catmull-Rom `smooth` waypoint path motion, fullscreen-to-PiP morphing, stage `camera[]` pan/zoom, and `soundtrack` with automatic `ducking`.

<Example src="/examples/layers-and-motion/webvideo.json" title="Overlapping Layers, PiP & Path Motion" />

## Image Frame Sequences, Cursor, Cuts & Interactions

Demonstrates `kind: "image"` `frames[]` with a bound `cursor` effect (glides and click ripples), named `cuts[]` (`Overview (6s)` and `Metrics Only`), and stage `interactions[]` (`hotspot`, `choice`, and `cta` with auto-pause).

<Example src="/examples/interactive-tour/webvideo.json" title="Interactive Dashboard Tour" />

## Multi-Language & Multi-Track Captions

Demonstrates sibling `webvideo.json` and [`webvideo.de.json`](/examples/localization/webvideo.de.json) linked via `locales[]` (switch language in the player bar or via `?lang=de` while sharing neutral `assets/`), paired with multi-track `captions[]` (`en` and `de`).

<Example src="/examples/localization/webvideo.json" title="Multi-Language Geometry" />
