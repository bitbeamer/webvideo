# WebVideo

WebVideo is an open, browser-native format for interactive video. A [webvideo.json manifest](examples/basic/webvideo.json) places native browser visuals (`html`, `svg`, `image`, `video`), Web Audio, multi-track captions, vector camera moves, vector attention effects, cuts, and stage interactions on one timeline.

## Play a video

With Node.js 22 or later, run the launcher against a local directory or a hosted manifest:

```sh
npx @webvideo/play ./examples/basic
npx @webvideo/play https://webvideo.dev/examples/minimal/webvideo.json
```

## Embed a video

Import `@webvideo/player` in your browser application, or load `embed.js` directly:

```html
<webvideo-player src="/video/webvideo.json" panel="open"></webvideo-player>
```

To try the included static example, serve the repository root over HTTP and open [examples/basic/index.html](examples/basic/index.html) or [examples/basic/embed.html](examples/basic/embed.html).

## Development

```sh
npm ci
npm run build
npm test
npm run site:build
```

## Reference

- [WebVideo 1.0 specification](SPEC.md)
- [Manifest JSON Schema](schemas/webvideo.v1.json)
- [Player package](packages/player/README.md) and [launcher package](packages/play/README.md)
- [Documentation site](https://webvideo.dev/) (`site/`)

WebVideo is licensed under the [Apache License 2.0](LICENSE).
