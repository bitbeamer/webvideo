# WebVideo changelog

## Unreleased

- Fill the browser viewport when native fullscreen is unavailable, such as in Brave on iPad, including inside embedded `<webvideo-player>` frames.
- Add `--watch` to `@webvideo/play` for local hot reload at the current playback position with safe invalid-save recovery.
- Open the default browser automatically when `@webvideo/play` starts on interactive desktops, with `--open` and `--no-open` overrides.
- Separate immutable timeline preparation from incremental frame rendering, reuse spotlight mask canvases, skip idle effect clears, index Companion transcripts and chapters, and eliminate redundant DOM writes and frozen-frame video seeks.
- Preserve browser origin boundaries across CLI local serving, remote proxying, nested `kind: "webvideo"` compositions, and localized manifests.
- Harden host, player, and HTML view `postMessage` bridges with strict source, origin, and payload validation.
- Keep third-party HTML views isolated on their own origin and allow form submissions inside embedded `<webvideo-player>` frames.
- Defer `AudioContext` creation until playback starts while pre-fetching audio bytes during load.

## 1.4.2

- Fix runtime and specification conformance issues across suffixed effect geometry measurements, manifest validation, WebVTT cue parsing, laser point dwell timing, interaction pause clamping, crossed Companion cues, fractional layer stacking order, zero-gain speech ducking, and video segment gap holds.

## 1.4.1

- Normalize the `webvideo-play` binary path in `@webvideo/play` package manifests.

## 1.4.0

- Ship the WebVideo 1.0 specification, strict JSON Schema (`schemas/webvideo.v1.json`), reference player (`@webvideo/player`), `<webvideo-player>` custom element, and zero-config CLI launcher (`@webvideo/play`).
- Support composable `html`, `svg`, `image`, `video`, and nested `webvideo` layers on one deterministic master clock with Catmull-Rom path motion, transitions, cubic-bezier and spring easing, camera-to-camera handoffs, masks, parenting, and spatial Web Audio with soundtrack ducking.
- Add the interactive Companion panel (word-synced transcript, chapters, code snippets, links, and timed `companion.cues`), segmented chapter scrubber, named cuts, localized manifests (`locales[]`), poster frames, and stage interactions (`cta`, `hotspot`, `choice`).
- Add eight reference examples including *2,400 Drone Show*, *Beneath the Surface*, *Totality*, and *Nested Composition*.
