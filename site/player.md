---
title: Player API
description: Embed and control interactive WebVideo playback with the zero-dependency webvideo-player custom element, attributes, methods, and events.
---

# Player API

Use `embed.js` to register the `<webvideo-player>` custom element in a host page. The element displays a separate player page in an iframe.

```html
<script type="module" src="https://webvideo.dev/player/v1/embed.js"></script>
<webvideo-player
  src="https://webvideo.dev/examples/dive/webvideo.json"
  title="Beneath the Surface"
  aspect-ratio="16 / 9"
  chapter="layers" panel="open" tab="code">
</webvideo-player>
```

For a browser bundle, install `@webvideo/player` and use `import '@webvideo/player'` once in the client entry point.

## Attributes

| Attribute | Purpose |
| --- | --- |
| `src` | Video directory, `index.html`, `webvideo.json`, or a localized `webvideo.<lang>.json`. Defaults to `./webvideo.json`. |
| `player-src` | Trusted player page for a manifest without a sibling page. The element passes the manifest URL as `url`. |
| `title`, `aspect-ratio` | Accessible frame title and initial width-to-height ratio, such as `4 / 3`. |
| `chapter`, `start` | Chapter ID and starting time in seconds. See [playback URLs](/spec#playback-urls). |
| `lang`, `cut` | Initial locale BCP-47 tag (matching `locales[].lang`) and named cut ID (matching `cuts[].id`). |
| `autoplay`, `muted`, `loop` | Boolean options. Use `muted` with `autoplay` where browsers restrict sound. |
| `rate`, `volume` | Playback multiplier from 0.25 to 4 and volume from 0 to 1. |
| `captions` | `on` or `off`. |
| `panel`, `tab` | `open` or `closed` and the initial tab (`all`, `chapters`, `code`, `links`). `transcript="open"` opens the transcript. |
| `theme`, `accent` | `light` or `dark` and a hexadecimal accent color. |
| `background`, `controls` | Use `transparent` for the frame background or `hidden` to hide the controls. |

## Methods and state

Use methods for live changes. Changing `theme` or `accent` updates the player live via `postMessage` without reloading; changing other attributes can reload the frame. The embedded iframe is sandboxed (`allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox`) and enforces strict `event.origin` matching. Wait for `webvideo:ready` before sending commands. Unlike `start`, `seek` takes **milliseconds**.

```js
const video = document.querySelector('webvideo-player')
video.addEventListener('webvideo:ready', () => video.seek(3000))
video.addEventListener('webvideo:chapter', event => {
  console.log(event.detail.chapterId, event.detail.title)
})
```

Call `play()`, `pause()`, or `restart()` to control playback. Use `setRate(1.5)`, `setMuted(true)`, `setVolume(0.8)`, `setChapter('triangle')`, `setCut('overview')`, or `setLang('de')` for live adjustments. Read `state` for the latest playback state.

## Events

The element dispatches bubbling, composed `CustomEvent` objects. Read the payload from `event.detail`.

| Event | When it fires |
| --- | --- |
| `webvideo:ready` | The first playable state is available. |
| `webvideo:state` | Playback changes. Fields include `status`, `elapsedMs`, `durationMs`, `chapterId`, `cutId`, `lang`, `playbackRate`, and `muted`. |
| `webvideo:chapter` | A chapter becomes active. Fields include `chapterId`, `index`, `title`, and `startMs`. |
| `webvideo:copy` | A viewer copies a snippet. |
| `webvideo:link` | A viewer follows a companion link. |
| `webvideo:interaction` | A viewer activates a stage CTA, hotspot, or choice. |
| `webvideo:ended` | Playback reaches the end. |
| `webvideo:error` | Loading or playback fails. |

## Standalone player

<a href="/play/" target="_blank">Open a public video</a> or construct a link with `new URL('/play/', 'https://webvideo.dev')` and set `url.searchParams.set('url', manifestUrl)`. The browser fetches the files from the video host. The address appears in access logs. Use a public URL without credentials or private tokens.

The standalone module [player.js](/player/v1/player.js) mounts the full player in its own document. See [self-hosting](/embed#self-hosting) to run it beside the assets.

The built-in **Share** popover builds playback URLs with an explicit **Chapter** selector, a **Start at** timestamp toggle (untoggled automatically when switching chapters or cuts so `t` does not override the chosen target), enable-only **Open companion** (`panel=1`) and **Enable captions** (`captions=1`) toggles initialized from the current player state, and a **Cut** selector that filters available chapters to the selected cut.
