# `webvideo.dev` Site (`site/`)

VitePress documentation and interactive showcase site published at **[https://webvideo.dev/](https://webvideo.dev/)**.

## What the Build Produces

Running `npm run site:build` from the repository root executes [`build.mjs`](build.mjs), which:

1. **Generates & copies static distribution assets** via [`generate.mjs`](generate.mjs) into `site/public/` (gitignored):
   - `/player/v1/player.js` and `/player/v1/embed.js` from [`../packages/player/`](../packages/player/)
   - `/schemas/webvideo.v1.json` from [`../schemas/`](../schemas/)
   - `site/spec.md` (gitignored) from [`../SPEC.md`](../SPEC.md) with rewritten `/schemas/` and `/examples/` links
   - `/play/` standalone web launcher shell (`launch.js`, `shell.css`)
   - `/howto/*` copies the playable guides from [`../howto/`](../howto/), generates a player page for each guide and checks all manifests, local assets and the 2.5 MB size limit.
   - `/examples/*` — copies every bundle from [`../examples/`](../examples/) (`drones`, `dive`, `totality`, `molecular-ramen`, `after-hours`, `above-the-ridge`, `interactive-tour`, `nested`, `basic`), writes its hosted `index.html` player shell with Open Graph/Twitter meta tags, and validates **every** `webvideo*.json` manifest and referenced asset file against `schemas/webvideo.v1.json` using Ajv.
2. **Builds the VitePress site** into `site/.vitepress/dist/`.
3. **Verifies content hygiene** across all emitted `.html` files so `webvideo.dev` remains cleanly categorized under standard `Information Technology` enterprise web filters.

## Commands

From the repository root (requires Node.js 22+ and a built player package):

```sh
npm ci
npm --prefix site ci
npm run build
npm run site:build
```

Preview the built site locally:

```sh
npm --prefix site run preview -- --host 0.0.0.0 --port 4173
```

## Key Source Files

- [`index.md`](index.md) — Landing page featuring *2,400 Drone Show* (`examples/drones`).
- [`start.md`](start.md) — **Quick start** for creating, previewing, validating and publishing an interactive video.
- [`examples.md`](examples.md) — Curated live reference examples embedded with `<webvideo-player>` alongside live manifest JSON inspection ([`.vitepress/theme/Example.vue`](.vitepress/theme/Example.vue)).
- [`format.md`](format.md), [`layers.md`](layers.md), [`audio.md`](audio.md), [`navigation.md`](navigation.md), [`effects.md`](effects.md), [`html-views.md`](html-views.md) — **Author** guides covering bundle structure, `webvideo.json`, layers, audio, chapters, cuts, localization, effects, interactions, Companion cues, and the HTML `postMessage` bridge.
- [`publishing.md`](publishing.md), [`embed.md`](embed.md) — **Publish** guides covering static hosting, CORS, `poster` & social preview cards, CSP, and docs framework integrations.
- [`player.md`](player.md), [`player-api.md`](player-api.md), [`cli.md`](cli.md) — **Play** guides covering all playback options, the reference player UI & keyboard shortcuts, playback URL parameters, `<webvideo-player>` API, and `@webvideo/play` CLI launcher.
