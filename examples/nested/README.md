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
