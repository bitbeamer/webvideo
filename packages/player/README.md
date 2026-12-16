# `@webvideo/player` — Reference Player Implementation

`@webvideo/player` is the reference browser runtime and `<webvideo-player>` Web Component implementation for the [WebVideo 1.0 specification](../../SPEC.md).

## Package Contents

| File | Purpose |
| --- | --- |
| `embed.js` | Registers the `<webvideo-player>` Custom Element (`import '@webvideo/player'`). |
| `player.js` | Standalone browser runtime that mounts a WebVideo inside a player document (`#webvideo-root`). |
| `index.html` | Minimal dark/light-aware HTML shell that loads `./player.js` against `./webvideo.json` (or `?url=`). |
| `schema.json` | Bundled copy of [`schemas/webvideo.v1.json`](../../schemas/webvideo.v1.json). |
| `lib/*` | TypeScript declarations and helpers (`@webvideo/player/contracts`, `@webvideo/player/urls`, `@webvideo/player/html`). |

## Embedding with `<webvideo-player>`

Import the package once in your application bundle, or load `embed.js` directly as an ES module:

```js
import '@webvideo/player';
```

```html
<script type="module" src="https://webvideo.dev/player/v1/embed.js"></script>

<webvideo-player
  src="https://webvideo.dev/examples/dive/webvideo.json"
  title="Beneath the Surface"
  aspect-ratio="16 / 9"
  chapter="layers"
  panel="open"
  theme="dark"
></webvideo-player>
```

`<webvideo-player>` isolates playback inside a sandboxed `<iframe>` (`allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox`) and enforces strict `event.origin` validation on all `postMessage` traffic.

### Attributes

| Attribute | Purpose |
| --- | --- |
| `src` | Video directory, `index.html`, `webvideo.json`, or localized `webvideo.<lang>.json` (default `./webvideo.json`). |
| `player-src` | Player HTML page to host manifests that do not have a sibling `index.html` (passes manifest as `?url=`). |
| `title`, `aspect-ratio` | Accessible iframe title and CSS aspect ratio (default `16 / 9`). |
| `chapter`, `start` | Initial chapter ID and start timestamp in **seconds**. |
| `lang`, `cut` | Initial locale tag (`locales[].lang`) and named cut ID (`cuts[].id`). |
| `autoplay`, `muted`, `loop` | Boolean playback flags (`autoplay` typically requires `muted` under browser policies). |
| `rate`, `volume` | Initial playback speed multiplier (`0.25..4`) and master volume (`0..1`). |
| `captions` | `on` (`1`) or `off` (`0`). Defaults to `off`. |
| `panel`, `tab` | `open` or `closed`, and initial Companion tab (`all`, `chapters`, `code`, `links`). |
| `theme`, `accent` | `dark` or `light` theme and hex accent color (updates live via `postMessage` without reloading). |
| `background`, `controls` | `transparent` frame background, or `controls="hidden"` to hide the transport footer. |

### Methods & State

Wait for `webvideo:ready` before issuing imperative commands. Note that `seek(ms)` takes **milliseconds**:

```js
const player = document.querySelector('webvideo-player');

player.addEventListener('webvideo:ready', () => {
  player.seek(3000);
  player.setRate(1.25);
});

player.addEventListener('webvideo:chapter', event => {
  console.log(event.detail.chapterId, event.detail.title);
});
```

Available methods: `play()`, `pause()`, `restart()`, `seek(ms)`, `setRate(rate)`, `setMuted(boolean)`, `setVolume(0..1)`, `setChapter(id)`, `setCut(id)`, and `setLang(lang)`. Read `player.state` for the latest snapshot (`status`, `elapsedMs`, `durationMs`, `chapterId`, `cutId`, `lang`, `playbackRate`, `muted`).

### Events

Bubbling, composed `CustomEvent`s dispatched on `<webvideo-player>` (payload in `event.detail`):

- `webvideo:ready` — First playable frame and manifest state are ready.
- `webvideo:state` — Playback state changed (`playing`, `paused`, rate, mute, locale, or cut).
- `webvideo:chapter` — Active chapter changed (`chapterId`, `index`, `title`, `startMs`).
- `webvideo:copy` / `webvideo:link` — Viewer copied a Companion snippet or clicked a Companion link.
- `webvideo:interaction` — Viewer activated a stage `cta`, `hotspot`, or `choice`.
- `webvideo:ended` / `webvideo:error` — Playback reached the end or failed to load.

## Self-Hosting the Standalone Player

Place `player.js` and `index.html` beside `webvideo.json` and serve the folder over HTTP/HTTPS:

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>My WebVideo</title>
<div id="webvideo-root" data-aspect="16 / 9"></div>
<script type="module" src="./player.js"></script>
</html>
```

When hosting a single shared player page separately from your video directories (`player-src="/player/index.html"`), enable CORS (`Access-Control-Allow-Origin`) on the manifest and all referenced media/SVG/font files.

## Reference Player UI & Controls

The reference player (`player.js`) implements a complete interactive viewing interface around the WebVideo 1.0 timeline:

- **Stage & Hero Overlay** — Preserves the manifest `viewport` aspect ratio, displays the video title and capability summary before playback, toggles play/pause on click (while passing pointer interaction into `interactive_on_pause` HTML views when paused), and holds the final visual frame when playback finishes.
- **Segmented Chapter Scrubber** — Proportional chapter segments with hover/drag timestamp tooltips and static chapter thumbnail previews (`chapters[].thumbnail` or automatic `image`/`svg` fallback).
- **Resizable Companion Panel** — Draggable and keyboard-resizable side panel (responsive portrait drawer on narrow screens) with four tabs:
  - **Transcript** — Word-timed follow-along highlighting with auto-scroll, manual-scroll pause + `↓ Follow narrator` button, click-any-word seeking, and cross-resource search (`/`).
  - **Chapters** — Chapter list with thumbnails, live per-chapter progress bars, and pill selector for named `cuts[]`.
  - **Code** — Copyable `code` and `>_` `terminal` snippets (supporting `copy_text`).
  - **Links** — Sanitized external reference links with auto-pause on click.
- **Audio, Captions & Locale Controls** — Master volume/mute, independent background music mixer (`♫`) when `soundtrack` is present, multi-track `captions[]` selector, and live `locales[]` language switcher. In embedded or narrow (`<=720px`) layouts, secondary dropdowns compact automatically into Settings (`⚙`).
- **Share & Settings Popovers** — Deep-link builder with an explicit **Chapter** selector (`Beginning` or any chapter in the active cut), **Start at `M:SS`** timestamp toggle (automatically untoggled when switching to a different chapter or cut so `t` never overrides the selected target), enable-only **Open companion** (`panel=1`) and **Enable captions** (`captions=1`) toggles pre-populated from current player state, and **Cut** selector (which filters available chapters and untoggles out-of-cut timestamps); plus the Settings menu (Cinema mode with auto-hiding controls, Dark/Light theme, custom Accent color picker, keyboard shortcuts modal, and `localStorage` preference persistence).

### Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / pause |
| `←` / `→` | Seek ±5 seconds (when scrubber is focused: ±1s, or `Shift` + arrow for ±5s) |
| `Home` / `End` | Jump to start / end (when scrubber is focused) |
| `[` / `]` | Previous / next chapter |
| `M` | Mute / unmute audio |
| `C` | Toggle captions |
| `T` | Toggle Companion panel |
| `/` | Open Companion panel and focus search |
| `F` | Toggle full-player fullscreen (stage + Companion) |
| `S` | Toggle stage-only fullscreen |
| `?` | Open keyboard shortcuts dialog |
| `Escape` | Close open popovers or shortcuts dialog |
