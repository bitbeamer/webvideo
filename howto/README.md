# How-To Guides

Playable WebVideo 1.0 guides published under `https://webvideo.dev/howto/<slug>/` and indexed on [`/howto`](../site/howto.md).

## Guides

- [`author-basics/`](author-basics/) — **Build your first WebVideo** (`1:00`, 4 chapters): stack two layers, animate a curved flight path with three keyframes, and verify a minimal bundle.

## Requirements

- Every guide under `howto/<slug>/` is a self-contained WebVideo 1.0 bundle (`<= 2.5 MB`) with `poster.jpg`, static chapter thumbnails, audio, WebVTT + inline captions, word-timed transcripts, and copyable Companion snippets.
- `site/generate.mjs` copies every directory under `howto/` to `site/public/howto/<slug>/`, generates its hosted player page (`index.html`), and validates all manifests and referenced assets against `schemas/webvideo.v1.json`.
- Run `npm test` and `npm run site:build` to verify all bundles, sizes, and content checks.
