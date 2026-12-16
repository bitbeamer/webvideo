---
title: Embedding Guide
description: Embed WebVideo presentations with a zero-script iframe or the webvideo-player custom element, and self-host the standalone player beside your assets.
---

# Embed a WebVideo

Use a frame for playback with no host script. Use the [custom element](/player) when the host needs playback controls or events.

```html
<iframe src="https://webvideo.dev/examples/dive/?embed=1"
  title="Beneath the Surface"
  style="width:100%;aspect-ratio:16/9;border:0"
  loading="lazy" allow="autoplay; fullscreen; clipboard-write"
  allowfullscreen></iframe>
```

## Self-hosting

Place [player.js](/player/v1/player.js) beside `webvideo.json` and save the following as `index.html` in the same directory. Serve modules with a JavaScript MIME type. Keep every asset on the server for disconnected use. A compiler with an `--offline` export option can package the player with the video.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>From point to triangle</title>
<div id="webvideo-root" data-aspect="16 / 9"></div>
<script type="module" src="./player.js"></script>
</html>
```

Serve the directory over HTTP, including on localhost. To register the custom element locally, also serve [embed.js](/player/v1/embed.js) from the embedding site.

### Origins and content security policy

- Allow the player origin in the host's `frame-src`. If using the element, allow the module origin in `script-src`. A self-hosted module works with `script-src 'self'`.
- The player page must permit the host in `frame-ancestors`. Allow its inline styles and the necessary image, font, media, frame and fetch origins. Include `blob:` for resources loaded through object URLs.
- The default frame loads the video’s own page. With `player-src="https://webvideo.dev/play/"` the video host must allow cross-origin reads by that page. Allow the manifest and all referenced files. Remote SVGs lose embedded HTML, so use SVG text for portable labels. Serve the player beside the video to retain HTML labels.

## VitePress

In the [VitePress configuration](https://vitepress.dev/guide/using-vue), register the browser module and tell Vue to preserve the tag. Then insert the element from the [player example](/player) in Markdown.

```ts
export default {
  head: [['script', { type: 'module', src: 'https://webvideo.dev/player/v1/embed.js' }]],
  vue: {
    template: {
      compilerOptions: { isCustomElement: tag => tag === 'webvideo-player' }
    }
  }
}
```

## Mintlify

Place the following JSX in an MDX page. In [Mintlify](https://www.mintlify.com/docs/components/frames), wrap it in `<Frame>` to include a caption.

```jsx
<iframe
  src="https://webvideo.dev/examples/dive/?embed=1"
  title="Beneath the Surface"
  style={{ width: '100%', aspectRatio: '16 / 9', border: 0 }}
  allow="autoplay; fullscreen; clipboard-write"
  allowFullScreen
/>
```

## Docusaurus and Fumadocs

In [Docusaurus](https://docusaurus.io/docs/markdown-features/react) or [Fumadocs](https://fumadocs.dev/docs/mdx), paste the JSX above into an MDX page. To reuse it, export a React component from `Video.jsx` that returns the frame, then import it in MDX.

```mdx
import Video from './Video.jsx'

<Video />
```

## Astro and Starlight

Use an [Astro component](https://docs.astro.build/en/guides/client-side-scripts/) to load the remote script unchanged. Import the component in a Starlight MDX page.

```astro
<script is:inline type="module" src="https://webvideo.dev/player/v1/embed.js"></script>
<webvideo-player src="https://webvideo.dev/examples/dive/" title="Beneath the Surface"></webvideo-player>
```

## GitHub Pages

Copy the video directory into the [published site](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) under `video/`. In the project’s root HTML file use the first frame with `src="./video/index.html?embed=1"`. The relative path preserves the repository prefix.

## Nest a WebVideo inside another WebVideo

To compose one WebVideo inside another on a single synchronized master clock (with shared scrubbing, pause, playback rate, and Web Audio ducking), add a `kind: "webvideo"` layer directly in `webvideo.json` instead of embedding an independent `<webvideo-player>` iframe:

```json
{
  "id": "inset",
  "kind": "webvideo",
  "src": "../totality/webvideo.json",
  "muted": true,
  "soundtrack": false,
  "start_ms": 1200,
  "end_ms": 16000,
  "box": { "x": 0.67, "y": 0.16, "width": 0.29, "height": 0.29 },
  "segments": [
    { "start_ms": 1200, "end_ms": 9000, "trim_start_ms": 12600, "rate": 1.25 }
  ]
}
```

See the [Nested Composition example](/examples#nested-composition) and [Format specification](/spec#visual-primitives) for `cut`, `lang`, audio mixing, and nesting rules.
