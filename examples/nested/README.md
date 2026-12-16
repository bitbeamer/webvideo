# Nested Composition Example (`examples/nested`)

Demonstrates the `kind: "webvideo"` nested composition primitive by composing three existing reference bundles (`../dive/webvideo.json`, `../totality/webvideo.json`, and `../above-the-ridge/webvideo.json`) on one synchronized master clock:

- **`dive-main`**: Nested with `cut: "short"`, `trim_start_ms: 9000`, `soundtrack: false`, and a `wipe-right` enter transition.
- **`totality-pip`**: Nested PiP with `segments[]` (`rate: 1.25` from `1.2s–6.5s`, freeze-hold pause from `6.5s–9.0s`, then `rate: 1` from `9.0s–16.0s`), `muted: true`, and `spring` scale-in.
- **`ridge-pip`**: Third nested WebVideo entering with a `blur` dissolve.

Scrubbing, pausing, or changing playback rate in the outer player keeps all three child stages frame-locked.

## Playing Locally

Because `examples/nested/webvideo.json` references sibling bundles (`../dive`, `../totality`, `../above-the-ridge`) without duplicating their media, serve the shared `examples/` tree via the site preview or play the hosted bundle with `@webvideo/play`:

```sh
npm run site:build && npm --prefix site run preview -- --host 0.0.0.0 --port 4173
# Open http://localhost:4173/examples/nested/

# Or stream from webvideo.dev:
npx @webvideo/play https://webvideo.dev/examples/nested/webvideo.json
```
