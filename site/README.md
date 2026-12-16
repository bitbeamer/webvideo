# `webvideo.dev` Site (`site/`)

VitePress documentation and interactive showcase site published at **[https://webvideo.dev/](https://webvideo.dev/)**.

## What the Build Produces

Running `npm run site:build` from the repository root executes [`build.mjs`](build.mjs), which:

1. **Generates & copies static distribution assets** via [`generate.mjs`](generate.mjs) into `site/public/` (gitignored):
   - `/player/v1/player.js` and `/player/v1/embed.js` from [`../packages/player/`](../packages/player/)
   - `/schemas/webvideo.v1.json` from [`../schemas/`](../schemas/)
   - `site/spec.md` (gitignored) from [`../SPEC.md`](../SPEC.md) with rewritten `/schemas/` and `/examples/` links
   - `/play/` standalone web launcher shell (`launch.js`, `shell.css`)
   - `/examples/*` — copies [`../examples/basic/`](../examples/basic/) and [`../examples/totality/`](../examples/totality/), builds the programmatic showcase bundles from [`example/`](example/) (`dive`, `after-hours`, `above-the-ridge`, `interactive-tour`, `localization`), and validates **every** generated manifest and referenced asset file against `schemas/webvideo.v1.json` using Ajv.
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

- [`index.md`](index.md) — Landing page featuring *Beneath the Surface* (`examples/dive`).
- [`examples.md`](examples.md) — Curated live reference examples embedded with `<webvideo-player>` alongside live manifest JSON inspection ([`.vitepress/theme/Example.vue`](.vitepress/theme/Example.vue)).
- [`player.md`](player.md) — `<webvideo-player>` Custom Element API reference.
- [`embed.md`](embed.md) — Self-hosting, CSP, and framework integration guides (VitePress, Mintlify, Docusaurus, Fumadocs, Astro/Starlight, GitHub Pages).
- [`cli.md`](cli.md) — `@webvideo/play` command-line launcher guide.
