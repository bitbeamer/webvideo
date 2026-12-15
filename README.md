<p align="center">
  <img src="assets/logo.svg" alt="WebVideo" width="72" height="72" />
</p>

<h1 align="center">WebVideo</h1>

<p align="center">
  <strong>An open, browser-native format for interactive video.</strong><br />
  Compose native <code>html</code>, <code>svg</code>, <code>image</code>, and <code>video</code> layers with Web Audio, captions, vector effects, chapters, cuts, and stage interactions on one JSON timeline.
</p>

<p align="center">
  <a href="https://webvideo.dev/">Live Demo</a> ·
  <a href="https://webvideo.dev/examples.html">Examples</a> ·
  <a href="SPEC.md">Specification (v1.0)</a> ·
  <a href="schemas/webvideo.v1.json">JSON Schema</a> ·
  <a href="LICENSE">Apache-2.0</a>
</p>

---

## Why WebVideo?

Traditional MP4s flatten diagrams, typography, and live UI into compressed pixels. **WebVideo** keeps your original browser-native assets and composites them live at display resolution:

- **Sharp at any DPI** — `html` and `svg` layers render natively at the viewer's screen resolution alongside `image` and `video` layers.
- **Interactive, not passive** — Pause to select text or follow links inside HTML views, trigger stage CTAs/hotspots/choices, copy code snippets, or jump by spoken word in the searchable transcript.
- **Composable on one master clock** — Overlap layers across `stage` (camera-tracked) and `frame` (pinned HUD/PiP) spaces, animate along smooth Catmull-Rom paths, duck background music under speech, and switch named cuts or localized manifests (`webvideo.<lang>.json`).
- **Static hosting** — A WebVideo is just a `webvideo.json` manifest and its assets in a folder. Serve it from any static host, CDN, or local directory.

## Quick Start

### Play any local folder or hosted manifest

Requires Node.js 22+:

```sh
npx @webvideo/play ./examples/totality
npx @webvideo/play https://webvideo.dev/examples/dive/webvideo.json
```

### Embed in any web page

Import `@webvideo/player` or load `embed.js` as an ES module and use `<webvideo-player>`:

```html
<script type="module" src="https://webvideo.dev/player/v1/embed.js"></script>

<webvideo-player
  src="https://webvideo.dev/examples/dive/webvideo.json"
  chapter="layers"
  panel="open"
  theme="dark"
></webvideo-player>
```

Programmatic control and bubbling `CustomEvent`s:

```js
const player = document.querySelector('webvideo-player');
player.addEventListener('webvideo:chapter', e => console.log(e.detail.chapterId));
player.addEventListener('webvideo:interaction', e => console.log(e.detail));

player.seek(12500);
player.setCut('short');
player.setLang('de');
```

## Anatomy of a WebVideo

A WebVideo bundle is a directory containing `webvideo.json` (or localized `webvideo.<lang>.json`) and its referenced assets:

```text
my-video/
  webvideo.json           # Timeline manifest (WebVideo 1.0 schema)
  webvideo.de.json        # Optional localized variant sharing assets/
  assets/
    diagram.svg
    narration-01.m4a
    clip.mp4
    thumbs/01.webp
  views/
    app/index.html        # Isolated HTML view communicating via postMessage
```

A minimal manifest:

```json
{
  "version": 1,
  "title": "Hello WebVideo",
  "viewport": { "width": 1280, "height": 720 },
  "duration_ms": 8000,
  "visuals": [
    {
      "id": "intro",
      "kind": "svg",
      "src": "assets/intro.svg",
      "start_ms": 0,
      "end_ms": 8000
    }
  ]
}
```

## Capabilities

| Area | Built-in Support |
| --- | --- |
| **Visual primitives** | `html` (pooled iframes + `postMessage` bridge), `svg`, `image` (single or timed `frames[]`), `video` (trimmed `segments[]`, freeze holds, ≥3 concurrent layers) |
| **Layout & motion** | `box`, `z`, `space: "stage" \| "frame"`, `crop`, `radius` (`0.5` circle PiP), `shadow`, `enter`/`exit` transitions, `linear` & Catmull-Rom `smooth` keyframe paths |
| **Camera & effects** | Stage `camera[]` pan/zoom + 7 vector effects: `highlight` (with `words[]` & `bottom_border`), `underline`, feathered `spotlight`, `laser`, `arrow`, `stamp`, `cursor` |
| **Audio & captions** | Web Audio `speech` & `sfx` clips, looping `soundtrack` with automatic speech `ducking` + independent music mixer, multi-track `captions[]` |
| **Navigation & UX** | Segmented chapter scrubber with static thumbnail previews, resizable Companion panel (auto-scrolling transcript, search, chapters + cuts, copyable code/terminal snippets, links), Cinema mode, deep links (`?chapter=`, `?t=`, `?cut=`, `?lang=`) |
| **Interactivity** | `interactive_on_pause` HTML views, timed `cta` / `hotspot` / `choice` stage overlays, sibling `locales[]` switcher |

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / pause |
| `←` / `→` | Seek ±5 seconds (on scrubber: ±1s, `Shift` ±5s) |
| `[` / `]` | Previous / next chapter |
| `M` | Mute / unmute |
| `C` | Toggle captions |
| `T` | Toggle companion panel |
| `/` | Search transcript, code & links |
| `F` / `S` | Fullscreen / stage-only fullscreen |
| `?` | Open keyboard shortcuts dialog |

## Packages & Repository Layout

| Path | Description |
| --- | --- |
| [`SPEC.md`](SPEC.md) | Canonical WebVideo 1.0 specification and `postMessage` protocol |
| [`schemas/webvideo.v1.json`](schemas/webvideo.v1.json) | Strict JSON Schema for `webvideo.json` manifests |
| [`src/`](src/) | TypeScript runtime: player, companion, effects, motion, embed element, local server |
| [`packages/player/`](packages/player/README.md) | `@webvideo/player` — standalone player runtime, `<webvideo-player>`, schema & TS types |
| [`packages/play/`](packages/play/README.md) | `@webvideo/play` — zero-config local & remote WebVideo launcher CLI |
| [`examples/`](examples/) | Self-contained examples (`basic`, `totality`) |
| [`site/`](site/) | Documentation & live showcase site deployed to [webvideo.dev](https://webvideo.dev/) |

## Development

Requires Node.js 22+:

```sh
npm ci
npm run build        # Compile TypeScript & pack @webvideo/player and @webvideo/play
npm test             # Run unit, schema, motion, URL & boundary tests
npm run site:build   # Generate showcase examples, validate manifests & build webvideo.dev
```

To preview the documentation site locally:

```sh
npm --prefix site run preview -- --host 0.0.0.0 --port 4173
```

## License

WebVideo is open source under the [Apache License 2.0](LICENSE).
