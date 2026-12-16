# WebVideo Examples

Every subfolder in `examples/` is a self-contained, schema-validated [WebVideo 1.0](../SPEC.md) bundle containing its `webvideo.json` manifest (and optional localized `webvideo.<lang>.json`) alongside its browser-native assets.

## All Examples

| Directory | Title | Features Exercised |
| --- | --- | --- |
| [`drones/`](drones/) | **[2,400 Drone Show](https://webvideo.dev/examples/drones/)** | Interactive Three.js WebGL `html` view (`webvideo:step` `elapsedMs`, 2,400 custom-shader LED drones): pauses at `0:07` to draw user-entered 8-character text or the `webvideo.dev` logo live in 3D, branches at `0:20` into two 5-second endings (`Yes` 3D rotating Thumbs-Up + fireworks vs. `Nope` meltdown), uses `audio[].gain[]` breath envelopes, and auto-opens Companion Links via `companion.cues` (~1.5 MB). |
| [`dive/`](dive/) | **Beneath the Surface** | Flagship underwater field guide: `video` + `image` + `svg` + selectable `html` view, stage `camera[]` zoom, circular `radius: 0.5` macro PiP with Catmull-Rom `smooth` motion, Web Audio `soundtrack` with speech `ducking` & `sfx` chimes, named `cuts[]`, `hotspot` / `choice` / `cta` `interactions[]`, and multi-track `captions[]`. |
| [`totality/`](totality/) | **Totality** | Narrated solar eclipse film (~2.2 MB, WebP + AAC `.m4a`): deterministic `html` view (`webvideo:step` `elapsedMs` procedural solar plasma & corona canvases, `webvideo:measure` / `webvideo:geometry`, `interactive_on_pause`), overlaid Catmull-Rom `smooth` `svg` motion (`umbra-marker.svg`), `camera[]` glides, `highlight` (with `words[]` & `bottom_border`), `laser`, feathered `spotlight`, `underline` wipe, static WebP `chapters[].thumbnail` previews, `cuts[]`, and `interactions[]`. |
| [`after-hours/`](after-hours/) | **After Hours** | Motion poster: rotating transparent PNG vinyl + independently moving `svg` starburst composited over a looping MP4 wave backdrop across multi-act color shifts. |
| [`above-the-ridge/`](above-the-ridge/) | **Above the Ridge** | Multi-object Catmull-Rom `smooth` curves (PNG balloon + `svg` birds) over a moving landscape while typography stays pinned in `space: "frame"`. |
| [`interactive-tour/`](interactive-tour/) | **Interactive Dashboard Tour** | Timed `image` `frames[]` sequence paired with a bound `cursor` effect (glides & click ripples), named `cuts[]`, and auto-pausing (`pause: "start" \| "end"`) `hotspot`, `choice`, and `cta` stage interactions. |
| [`nested/`](nested/) | **Nested Composition** | Composes `dive` (`cut: "short"`), `totality` (variable-rate `segments[]`), and `above-the-ridge` as synchronized `kind: "webvideo"` layers on one master clock with wipes, spring scale, and blur dissolve. |
| [`basic/`](basic/) | **Explore WebVideo** | Minimal two-chapter `svg` + `audio[]` + copyable `code` snippet bundle referenced by [`SPEC.md`](../SPEC.md) and unit tests. |

All examples above are also hosted live at **[webvideo.dev/examples.html](https://webvideo.dev/examples.html)**.

## Playing Any Example Locally

From the repository root (after `npm ci && npm run build`):

```sh
node packages/play/play.js ./examples/dive
node packages/play/play.js ./examples/totality
```

For `examples/nested` (which composes sibling bundles via `../dive`, `../totality`, and `../above-the-ridge`), serve the shared examples tree via `npm run site:build && npm --prefix site run preview` (at `/examples/nested/`) or run `npx @webvideo/play https://webvideo.dev/examples/nested/webvideo.json`.

Or using the published CLI launcher directly with Node.js 22+:

```sh
npx @webvideo/play ./examples/dive
```

To bind on all network interfaces (for example on a remote host or container):

```sh
node packages/play/play.js ./examples/dive --host 0.0.0.0 --port 8080
```
