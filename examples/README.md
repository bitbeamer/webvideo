# WebVideo Examples

Every subfolder in `examples/` is a self-contained, schema-validated [WebVideo 1.0](../SPEC.md) bundle containing its `webvideo.json` manifest (and optional localized `webvideo.<lang>.json`) alongside its browser-native assets.

## All Examples

| Directory | Title | Features Exercised |
| --- | --- | --- |
| [`dive/`](dive/) | **Beneath the Surface** | Flagship underwater field guide: `video` + `image` + `svg` + selectable `html` view, stage `camera[]` zoom, circular `radius: 0.5` macro PiP with Catmull-Rom `smooth` motion, Web Audio `soundtrack` with speech `ducking` & `sfx` chimes, named `cuts[]`, `hotspot` / `choice` / `cta` `interactions[]`, and multi-track `captions[]`. |
| [`totality/`](totality/) | **Totality** | Narrated solar eclipse film (~2.2 MB, WebP + AAC `.m4a`): deterministic `html` view (`webvideo:step` `elapsedMs` procedural solar plasma & corona canvases, `webvideo:measure` / `webvideo:geometry`, `interactive_on_pause`), overlaid Catmull-Rom `smooth` `svg` motion (`umbra-marker.svg`), `camera[]` glides, `highlight` (with `words[]` & `bottom_border`), `laser`, feathered `spotlight`, `underline` wipe, static WebP `chapters[].thumbnail` previews, `cuts[]`, and `interactions[]`. |
| [`after-hours/`](after-hours/) | **After Hours** | Motion poster: rotating transparent PNG vinyl + independently moving `svg` starburst composited over a looping MP4 wave backdrop across multi-act color shifts. |
| [`above-the-ridge/`](above-the-ridge/) | **Above the Ridge** | Multi-object Catmull-Rom `smooth` curves (PNG balloon + `svg` birds) over a moving landscape while typography stays pinned in `space: "frame"`. |
| [`interactive-tour/`](interactive-tour/) | **Interactive Dashboard Tour** | Timed `image` `frames[]` sequence paired with a bound `cursor` effect (glides & click ripples), named `cuts[]`, and auto-pausing (`pause: "start" \| "end"`) `hotspot`, `choice`, and `cta` stage interactions. |
| [`localization/`](localization/) | **Multi-Language Geometry** | Sibling `webvideo.json` (`en`) and `webvideo.de.json` (`de`) manifests linked via `locales[]` sharing neutral `assets/` while preserving each language's word-timed clock, paired with multi-track `captions[]`. |
| [`basic/`](basic/) | **Explore WebVideo** | Minimal two-chapter `svg` + `audio[]` + copyable `code` snippet bundle referenced by [`SPEC.md`](../SPEC.md) and unit tests. |

All examples above are also hosted live at **[webvideo.dev/examples.html](https://webvideo.dev/examples.html)**.

## Playing Any Example Locally

From the repository root (after `npm ci && npm run build`):

```sh
node packages/play/play.js ./examples/dive
node packages/play/play.js ./examples/totality
node packages/play/play.js ./examples/localization
```

Or using the published CLI launcher directly with Node.js 22+:

```sh
npx @webvideo/play ./examples/dive
```

To bind on all network interfaces (for example on a remote host or container):

```sh
node packages/play/play.js ./examples/dive --host 0.0.0.0 --port 8080
```
