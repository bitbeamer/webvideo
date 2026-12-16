# WebVideo Examples

This directory contains self-contained, schema-validated [WebVideo 1.0](../SPEC.md) bundles.

## Included Bundles

| Directory | Description | Features Exercised |
| --- | --- | --- |
| [`basic/`](basic/) | Minimal two-chapter vector presentation referenced by [`SPEC.md`](../SPEC.md) and unit tests. | `svg` layers, `audio[]`, `chapters[]` with transcript and copyable `code` snippet, deep-link URL parameters (`?chapter=link&panel=1&tab=code`). |
| [`totality/`](totality/) | Narrated short film on a total solar eclipse (~2.2 MB, WebP + AAC `.m4a`). | Deterministic `html` view (`webvideo:step` `elapsedMs` procedural solar plasma & corona canvases, `webvideo:measure` / `webvideo:geometry`, `interactive_on_pause`), overlaid Catmull-Rom `smooth` `svg` motion (`umbra-marker.svg`), `soundtrack` with speech `ducking`, `camera[]` glides, `highlight` (with `words[]` & `bottom_border`), `laser`, feathered `spotlight`, `underline` wipe, static WebP `chapters[].thumbnail` previews, `cuts[]`, and `hotspot` / `cta` `interactions[]`. |

Additional programmatic showcase generators (*Beneath the Surface*, *After Hours*, *Above the Ridge*, *Interactive Dashboard Tour*, and *Multi-Language Geometry*) live under [`../site/example/`](../site/example/) and are built into `site/public/examples/` during `npm run site:build` (live at [webvideo.dev/examples.html](https://webvideo.dev/examples.html)).

## Playing Examples Locally

From the repository root (after `npm ci && npm run build`):

```sh
node packages/play/play.js ./examples/basic
node packages/play/play.js ./examples/totality
```

Or using the published launcher directly with Node.js 22+:

```sh
npx @webvideo/play ./examples/totality
```

To bind on all interfaces (for example on a remote host or container):

```sh
node packages/play/play.js ./examples/totality --host 0.0.0.0 --port 8080
```
