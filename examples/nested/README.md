# Nested Composition Example (`examples/nested`)

Demonstrates the `kind: "webvideo"` nested composition primitive by composing three existing reference bundles (`../dive/webvideo.json`, `../totality/webvideo.json`, and `../above-the-ridge/webvideo.json`) on one synchronized master clock:

- **`dive-main`**: Nested with `cut: "short"`, `segments: [{ start_ms: 0, end_ms: 16000, trim_start_ms: 9000, rate: 1 }]`, `soundtrack: false`, and a `wipe-right` enter transition.
- **`totality-pip`**: Nested PiP with `segments[]` (`rate: 1.25` from `1.2s–6.5s`, freeze-hold pause from `6.5s–9.0s`, then `rate: 1` from `9.0s–16.0s`), `muted: true`, and `spring` scale-in.
- **`ridge-pip`**: Third nested WebVideo entering with a `blur` dissolve.

Scrubbing, pausing, or changing playback rate in the outer player keeps all three child stages frame-locked.

## Playing Locally

The local launcher and remote proxy serve one directory. The child manifests live in sibling directories. Open the [hosted example](https://webvideo.dev/examples/nested/) or serve the shared tree from the repository root with Node.js 22 or later.

```sh
npm ci --ignore-scripts
npm --prefix site ci --ignore-scripts
npm run build
npm run site:build
npm --prefix site run preview -- --host 0.0.0.0 --port 4173
```

Open [the local example](http://localhost:4173/examples/nested/).

## Cross-Origin Nested Composition & Failure Isolation

A `kind: "webvideo"` layer can also reference a child manifest hosted on another HTTPS origin (with CORS enabled on the child manifest and any fetched assets):

```json
{
  "id": "partner-demo",
  "kind": "webvideo",
  "src": "https://partner.example/demos/card/webvideo.json",
  "lang": "de",
  "muted": true,
  "start_ms": 0,
  "end_ms": 12000,
  "box": { "x": 0.62, "y": 0.14, "width": 0.34, "height": 0.34 }
}
```

- **Own origin context**: Relative assets and `kind: "html"` views declared by `partner.example` resolve against `https://partner.example/demos/card/webvideo.json` and stay on `partner.example` in a sandboxed iframe—preserving embedding restrictions without transferring the parent or host page’s origin permissions to the child publisher.
- **Graceful child failure**: If `partner.example` is unreachable, blocked by CORS, or serves an invalid manifest, only that nested layer stays empty; the outer video’s audio, captions, seeking, and remaining layers continue working normally.
