# WebVideo changelog

## Unreleased

- Preserve native fullscreen on iPadOS by waiting for Promise-based fullscreen transitions instead of tripping the viewport-filling fallback after 300 ms, and honoring `webkitFullscreenEnabled` and legacy WebKit fullscreen properties.
- Replace `target` on `interactions[]` with `point` for positioned `cta`, `choice`, and pulsing point `hotspot` markers (restoring unclipped floating hotspot labels) and `visual` attachment (with optional `selector` / `text` / `occurrence`) for transparent pointer-cursor hit surfaces that follow rendered elements.

## 1.5.3

- Make boxed `hotspot` interactions clickable across their full `target.box` during playback (aligned through motion, camera moves, resizing, and fullscreen), preserve playback by default on `reveal` (with optional `playback: "pause"`), and keep plain `Space` mapped to play/pause across focused player controls while `Enter` activates the focused control.
- Reduce playback work for long cuts and nested videos by reusing chapter and speech timing data, skipping unchanged Web Audio settings and updating interactive controls only at their time boundaries.

## 1.5.2

- **Breaking spec cleanup (WebVideo 1.0):**
  - Unify `action` across `cta`, `hotspot`, and `choices[]` with mutually exclusive `kind`-discriminated branches (`resume`, `seek`, `reveal`, `link`), add optional unique `id` on `choices[]`, `snippets[]`, and `links[]`, and emit `choiceId` on `webvideo:interaction` events.
  - Add Companion `reveal` support (pausing playback, clearing search filters, scrolling/highlighting target cards, rendering stateful `↩ Return` controls and derived scene-jump chips) and suppress child `reveal` actions inside nested `kind: "webvideo"` stages.
  - Replace top-level `soundtrack` with unified `audio[]` clips supporting `kind: "music"` (optional `start_ms`/`end_ms`, `loop`, `ducking`, `continue_on_pause` with deterministic master-clock recovery and ~150 ms crossfade on resume) and rename nested `webvideo` `soundtrack` to `music`.
  - Standardize `kind` on `enter` / `exit` transitions and `action` across `webvideo.json` (keeping `type` for `postMessage` frames).
  - Make `chapters[].index` optional (derived 1-based when omitted) and add optional `meta` extension objects ignored by conforming players.
  - Replace `cuts[].chapters[]` with mutually exclusive chronological `cuts[].segments[]` (`{ chapter }` or `{ start_ms, end_ms }`), cut-projected scrubber and time readouts, sub-second `?t=` sharing, gap-seek snapping, and last-included-millisecond pause and Companion cue flushing.

## 1.5.1

- Fill the browser viewport when native fullscreen is unavailable, such as in Brave on iPad, including inside embedded `<webvideo-player>` frames.

## 1.5.0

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
