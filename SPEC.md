# WebVideo 1.0 Specification

A WebVideo is a UTF-8 JSON document named `webvideo.json` (or `webvideo.<lang>.json` for localized variants) paired with the browser-native assets it references. A conforming manifest must satisfy the [WebVideo 1.0 JSON Schema](schemas/webvideo.v1.json) and the timing, compositing, and protocol rules below.

WebVideo defines presentations strictly in terms of browser-native visual primitives—**`html`**, **`svg`**, **`image`**, **`video`**, and nested **`webvideo`** compositions—alongside Web Audio, multi-track captions, vector camera moves, vector attention effects, chapters, cuts, and stage interactions.

## Directory layout and references

Serve the video directory over HTTP or HTTPS. Resolve every relative path in `webvideo.json` (visual `src`, `frames[].src`, `mask.src` when `kind: "svg"`, `audio[].src`, `soundtrack.src`, `captions[].vtt`, `chapters[].thumbnail`, `poster`, `fonts`, `locales[].src`, and `files[].path`) against the directory containing the active manifest. Asset paths stay inside the video directory; companion links, interaction links, and `kind: "webvideo"` `src` URLs may reference sibling or cross-origin manifests (with CORS enabled).

```text
webvideo.json
webvideo.de.json        # optional localized manifest
index.html              # optional sibling player shell
assets/
  diagram.svg
  narration-01.wav
  clip.mp4
views/
  main/index.html       # isolated HTML view subfolder
```

The player page (`index.html`) is optional. A separate player page (such as `/play/?url=...`) or `@webvideo/play` can load the manifest directly. When the player and assets use different origins, the asset host must permit cross-origin reads (CORS).

The [basic example](examples/basic/webvideo.json) demonstrates a minimal two-chapter manifest with SVG visuals and a deep-link snippet.

## Document metadata and master clock

Set `version` to `1`, define the logical stage in `viewport` (even integers: `width` 640–3840, `height` 360–2160), and specify total length in `duration_ms` (`> 0`). Optional top-level metadata includes `title`, `description`, `lang` (BCP-47), `poster`, `background` (CSS hex color, default `#0b0f19`), `accent` (CSS hex color), `generated_at` (ISO-8601), `fonts` (relative path to a font manifest), and `files[]` (complete relative file inventory with optional `bytes` and `sha256` for deterministic offline/PWA precaching).

All `start_ms`, `end_ms`, and `at_ms` values share one master clock measured in milliseconds from `0`. Intervals are half-open `[start_ms, end_ms)`: an item is active when `start_ms <= t < end_ms`. Seeking to any timestamp `t` must deterministically reconstruct the visible, audio, and effect state at `t`.

## Geometry and coordinate spaces

Normalized coordinates range from `0` to `1` along each axis, measured from the top-left corner (`x: 0, y: 0`) to the bottom-right corner (`x: 1, y: 1`). Multiply `x` and `width` by `viewport.width` and `y` and `height` by `viewport.height`. Preserve the viewport aspect ratio when scaling to display size.

Every visual layer belongs to one of two coordinate spaces:

- **`space: "stage"`** *(default)*: Transforms with scheduled `camera[]` pans and zooms.
- **`space: "frame"`**: Stays pinned to the player viewport frame (used for picture-in-picture video, corner logos, and HUD overlays).

## Visual layers (`visuals[]`)

Order `visuals[]` by `start_ms`, then ascending `z`. Intervals **may overlap** across layers to compose crossfades, vector callouts over HTML views, watermarks, split screens, and circular picture-in-picture video.

```json
{
  "id": "intro",
  "kind": "svg",
  "src": "assets/intro.svg",
  "title": "Explore WebVideo",
  "start_ms": 0,
  "end_ms": 5000
}
```

### Shared layer properties

Every visual supports the same spatial, framing, and animation envelope:

| Field | Default | Meaning |
| --- | --- | --- |
| `id`, `start_ms`, `end_ms` | *(required)* | Unique layer ID and active half-open interval `[start_ms, end_ms)`. |
| `box` | `{ x: 0, y: 0, width: 1, height: 1 }` | Normalized placement box inside the viewport. |
| `z` | `0` | Stacking order within the layer's `space`. |
| `space` | `"stage"` | `"stage"` (follows camera) or `"frame"` (pinned to frame). |
| `opacity` | `1` | Layer opacity (`0..1`). |
| `fit` | `"contain"` | Media fitting mode (`"contain"` or `"cover"`). |
| `crop` | — | Normalized source crop `{ x, y, width, height }` applied before fitting. |
| `radius` | `0` | Corner radius normalized to `min(boxPxWidth, boxPxHeight)`; `0.5` produces a circle. |
| `shadow` | `false` | Drop shadow for inset or picture-in-picture boxes. |
| `background` | — | CSS hex backdrop fill behind transparent content. |
| `blend` | `"normal"` | CSS compositing blend mode (`"normal"`, `"multiply"`, `"screen"`, `"overlay"`, `"darken"`, `"lighten"`, `"plus-lighter"`). |
| `filter` | — | CSS visual filter object (`{ blur, brightness, contrast, saturate, grayscale }`; `blur` in px, multipliers default to `1`, `grayscale` in `0..1`). |
| `backdrop_blur` | — | Backdrop blur radius in pixels (`backdrop-filter: blur(...)`) for frosted-glass callout and HUD layers. |
| `mask` | — | Layer alpha mask mapped to CSS `mask-image`: `{ kind: "radial", cx, cy, inner, outer, invert }`, `{ kind: "linear", angle_deg, start, end, invert }`, or `{ kind: "svg", src }`. |
| `parent` | — | ID of another visual in the same `space`; inherits the parent's evaluated translation, scale, and rotation offset without duplicating keyframes. Parent cycles and cross-space parents are invalid. |
| `enter`, `exit` | — | Layer transitions (`type`: `"fade"`, `"scale"`, `"slide-up"`, `"slide-down"`, `"slide-left"`, `"slide-right"`, `"wipe-right"`, `"wipe-left"`, `"wipe-down"`, `"wipe-up"`, `"blur"`; `duration_ms`; optional `easing` defaulting to `"ease-out"` on `enter` and `"ease-in"` on `exit`). |
| `motion` | — | Keyframed layout and path animation (`interpolation`: `"linear"` or Catmull-Rom `"smooth"`, `keyframes[]` with `at_ms`, `box`, `x`, `y`, `crop`, `radius`, `opacity`, `scale`, `rotation_deg`, `blur`, `easing`). |

`easing` across `motion.keyframes[]`, `camera[]`, and `enter` / `exit` accepts `"linear"`, `"ease-in"`, `"ease-out"`, `"ease-in-out"`, `"spring"` (normalized under-damped spring curve), or a 4-number CSS cubic-bezier tuple `[x1, y1, x2, y2]` (`0 <= x1, x2 <= 1`).

### Visual primitives

| `kind` | Payload | Behavior |
| --- | --- | --- |
| **`html`** | `src`, optional `view`, `steps: [{ at_ms, step }]`, `media: [{ target, segments }]`, `interactive_on_pause` (default `true`) | Renders an external HTML document in a pooled `<iframe>`. Give each distinct HTML app its own subfolder (e.g. `views/main/index.html`) so relative assets stay isolated. Consecutive non-overlapping layers sharing `src` reuse one kept-alive iframe; overlapping layers allocate separate pooled iframes. When paused and `interactive_on_pause` is not `false`, pointer events pass into the iframe for text selection and inspection. |
| **`svg`** | `src` | Renders a vector `.svg` graphic at display resolution. |
| **`image`** | `src` **or** `frames: [{ at_ms, src }]` | Renders a single raster image (`PNG`, `JPEG`, `WebP`, `AVIF`, `GIF`) or a timed frame sequence where seeking picks the latest frame with `at_ms <= t`. |
| **`video`** | `src`, optional `segments[]`, `muted`, `volume` | Renders an `MP4` or `WebM` video layer. Conforming players support at least 3 simultaneously active video layers. If `segments[]` is provided, each segment specifies `{ start_ms, end_ms, trim_start_ms, rate, muted, volume }`; gaps before, between, or after segments freeze-hold on the nearest video frame. |
| **`webvideo`** | `src`, optional `cut`, `lang`, `segments[]`, `muted`, `volume`, `soundtrack` (default `false`) | Composes another WebVideo manifest stage-only (no nested transport chrome, Companion panel, or captions) clipped inside the layer's `box` on the shared master clock. Relative paths in the child resolve against the child manifest URL, child `camera[]` transforms only the child's `space: "stage"` group, and child `space: "frame"` pins to `box`. Timing follows `segments[]` (or plays from `0` at `1x` when omitted) and maps across resolved `cut` intervals when `cut` is set. Child audio routes into the shared Web Audio bus scaled by `volume` (or `0` when `muted`), active unmuted child `speech` clips duck the parent `soundtrack`, and child `soundtrack` playback defaults to `false`. Players reject circular manifest graphs (`A -> B -> A`) and enforce a maximum nesting depth of `2`. |

## HTML view bridge protocol (`postMessage`)

Players communicate with `kind: "html"` iframes using framework-neutral `postMessage` events. Players **must** match `event.source === iframe.contentWindow` so concurrent HTML layers never cross-talk.

| Direction | `data.type` | Payload | Purpose |
| --- | --- | --- | --- |
| Player → HTML | `webvideo:step` | `{ view, step, seek, elapsedMs, playing, rate, muted, media }` | Sent on view/step changes and every rendered frame while active to drive deterministic `elapsedMs` animations and sync embedded `<video>` segments. |
| HTML → Player | `webvideo:applied` | `{ view, step }` | Confirms async view/step mount completed. |
| Player → HTML | `webvideo:measure` | `{ requestId, view, step, targets }` | Requests normalized bounding boxes for semantic selectors inside the view. |
| HTML → Player | `webvideo:geometry` | `{ requestId, geometry }` | Returns measured boxes (`{ box, boxes, words }`) for same- and cross-origin views after `document.fonts.ready`. |
| HTML → Player | `webvideo:navigate` | `{ view, step }` | Aligns the player timeline when a viewer navigates a paused HTML view. |
| HTML → Player | `webvideo:key` | `{ key, code }` | Forwards player keyboard shortcuts (`Space`, `[`, `]`, `T`, `F`, `/`). |

Static HTML pages without JavaScript work automatically: the player reveals the iframe after `load` and a short fallback timeout if no `webvideo:applied` message arrives. Animated HTML views should drive motion deterministically from `elapsedMs` (rather than wall-clock CSS transitions) so pause, scrubbing, and playback-rate changes remain synchronized, and should await `document.fonts.ready` before replying to `webvideo:measure`. Players re-request measurements when the active view/step changes, when the stage resizes, or when same-origin iframe fonts finish loading.

## Audio, soundtrack ducking, and captions

- **`audio[]`**: Discrete clips placed on the master clock (`id`, `kind: "speech" | "sfx"` defaulting to `"speech"`, `src`, `start_ms`, `end_ms`, `duration_ms`, optional `trim_start_ms`, `volume`, `fade_in_ms`, `fade_out_ms`, `pan` in `-1..1` for left-to-right stereo placement, `gain: [{ at_ms, value }]` keyframed automation envelope on the master clock, `speaker`, `text`).
- **`soundtrack`**: Background music track (`src`, `duration_ms`, `volume`, `fade_in_ms`, `fade_out_ms`) with optional automatic **`ducking`** (`{ gain, attack_ms, release_ms }`) that attenuates the soundtrack during active `kind: "speech"` clips.
- **`captions[]`**: Multi-language subtitle tracks (`lang`, `label`, optional `default`, `vtt`, `cues: [{ index, start_ms, end_ms, text, speaker }]`) sharing the master clock.

## Stage camera and vector effects

- **`camera[]`**: Scheduled pans and zooms (`id`, `start_ms`, `end_ms`, optional `visual`, `target`, `padding`, `transition_ms`, `easing`) applied to all `space: "stage"` layers. Each move eases in over `transition_ms` from `start_ms` and holds its target framing until `end_ms` (without easing back out before a cut; add a full-stage camera move to explicitly ease back out). When a camera move starts immediately at or overlaps the preceding move's `end_ms`, it interpolates smoothly from the outgoing camera's resolved `{ scale, tx, ty }` over `transition_ms` instead of snapping back to full stage.
- **`effects[]`**: Time-resolved vector attention overlays supporting seven kinds: `highlight` (with optional `words[]` timed to `[start_ms, end_ms)` and optional `bottom_border`), `underline` (with optional `words[]` + wipe), `spotlight`, `laser`, `arrow`, `stamp`, and `cursor` (`samples[]` + `clicks[]`).
  - When `visual` is set, coordinates and selectors are local (`0..1`) to that visual's `box`, and the effect composites directly above that visual, inheriting its `z`, `space`, and motion transform.
  - When `visual` is omitted, coordinates are stage-wide (`0..1`) in `space: "stage"`, above stage visuals and below `space: "frame"` layers.
  - `EffectTarget` accepts semantic `selector` / `text` alongside fallback `box` / `boxes` so live HTML views can re-measure dynamically while static/cross-origin layers fall back cleanly.

## Chapters, cuts, interactions, and localization

- **`chapters[]`**: Navigation entries (`id`, `index`, `title`, `start_ms`, `end_ms`, optional static `thumbnail`, `transcript[]` with timed `words[]`, copyable `snippets[]` of kind `"code"` or `"terminal"` with optional `copy_text`, and `links[]`).
- **`cuts[]`**: Named chapter subsets (`id`, `label`, `chapters[]`) played on the same manifest by skipping excluded chapter intervals.
- **`interactions[]`**: Timed stage overlays (`id`, `start_ms`, `end_ms`, `kind: "cta" | "hotspot" | "choice"`, optional `visual`, `pause: "start" | "end"`, `label`, `target`, `action`, `choices[]`).
- **`companion`**: Optional Companion panel defaults and timeline cues (`open`, `tab: "all" | "chapters" | "code" | "links"`, `cues: [{ at_ms, open?, tab? }]`) that open/close the Companion or switch tabs when playback crosses `at_ms` while respecting manual viewer toggles afterward.
- **`locales[]`**: Alternate localized manifests (`lang`, `label`, `src`, such as sibling `webvideo.de.json`) sharing neutral `assets/` while keeping each language's own word-locked timing. Switching languages preserves the active `chapterId`.

## Playback URLs

Append query parameters to the player page. For example, `index.html?chapter=link&panel=1&tab=code` opens the chapter named `link` with its code tab visible.

| Parameter | Meaning |
| --- | --- |
| `chapter` | Jump to a chapter by ID (or a visual layer ID if chapters are absent). |
| `t` | Seek in **seconds**. Time takes precedence; if it falls in the same whole second as the selected chapter start, playback begins at or after the chapter start. |
| `lang` | Select a localized manifest matching `locales[].lang`. |
| `cut` | Select a named cut from `cuts[].id`. |
| `panel` | Open (`1`) or close (`0`) the companion panel. |
| `tab` | Choose `all` (transcript), `chapters`, `code`, or `links`. |
| `captions` | Show (`1`) or hide (`0`) captions. |
| `autoplay`, `muted`, `loop` | Set to `1` to request autoplay, start muted, or loop. |
| `rate`, `volume` | Initial playback multiplier and volume (`0..1`). |
| `theme`, `accent`, `background`, `controls` | `dark` or `light` theme, hex accent, `transparent` background, or `controls=hidden`. |

## Web Component (`<webvideo-player>`)

Import `@webvideo/player` or load `embed.js` as an ES module. Set `src` to a directory, `index.html`, `webvideo.json`, or a localized `webvideo.<lang>.json`. Use `player-src` for manifests hosted without a sibling player page.

```html
<webvideo-player src="./webvideo.json" panel="open" chapter="link"></webvideo-player>
```

Supported attributes include `src`, `player-src`, `title`, `aspect-ratio`, `chapter`, `start`, `lang`, `cut`, `autoplay`, `muted`, `loop`, `rate`, `volume`, `captions`, `panel`, `tab`, `transcript`, `theme`, `accent`, `background`, and `controls`.

Methods: `play()`, `pause()`, `restart()`, `seek(ms)`, `setRate(rate)`, `setMuted(boolean)`, `setVolume(n)`, `setChapter(id)`, `setCut(id)`, and `setLang(lang)`.

Bubbling, composed `CustomEvent` events dispatched on the element:

- `webvideo:ready` — First playable state is ready.
- `webvideo:state` — Playback state update (`status`, `elapsedMs`, `durationMs`, `chapterId`, `cutId`, `lang`, `playbackRate`, `muted`).
- `webvideo:chapter` — Active chapter changed (`chapterId`, `index`, `title`, `startMs`).
- `webvideo:copy` / `webvideo:link` — Companion snippet copied or link followed.
- `webvideo:interaction` — Stage CTA, hotspot, or choice activated.
- `webvideo:ended` / `webvideo:error` — Playback completed or failed.
