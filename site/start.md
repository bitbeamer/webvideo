---
title: Quick Start
description: Create your first browser-native WebVideo 1.0 bundle with a webvideo.json manifest, preview it locally with @webvideo/play, and publish anywhere over HTTP.
---

# Quick start

A WebVideo is a plain folder containing a `webvideo.json` manifest and the browser-native assets it references—no proprietary binary container or build step is required.

## 1. Create a bundle folder

```text
my-video/
  webvideo.json
  assets/
    title.svg
    voice.wav
```

Create `my-video/webvideo.json`:

```json
{
  "version": 1,
  "title": "Hello WebVideo",
  "viewport": { "width": 1280, "height": 720 },
  "duration_ms": 6000,
  "visuals": [
    {
      "id": "intro",
      "kind": "svg",
      "src": "assets/title.svg",
      "start_ms": 0,
      "end_ms": 6000,
      "enter": { "type": "fade", "duration_ms": 400 }
    }
  ],
  "audio": [
    {
      "id": "line-1",
      "kind": "speech",
      "src": "assets/voice.wav",
      "start_ms": 400,
      "end_ms": 5400,
      "duration_ms": 5000
    }
  ],
  "chapters": [
    {
      "id": "intro",
      "index": 1,
      "title": "Introduction",
      "start_ms": 0,
      "end_ms": 6000,
      "transcript": [],
      "snippets": [],
      "links": []
    }
  ]
}
```

Every timestamp (`start_ms`, `end_ms`, `at_ms`) shares one master clock in milliseconds starting at `0`, using half-open `[start_ms, end_ms)` intervals.

## 2. Preview locally

With Node.js 22 or later, run the CLI launcher to start a lightweight local HTTP server with the reference player built in:

```sh
npx @webvideo/play ./my-video
```

Open the printed URL in your browser to play, scrub, inspect chapters, and test playback URL parameters. Press `Ctrl+C` to stop the server. See [CLI launcher](/cli) for remote URLs and server flags.

## 3. Validate against the schema

Validate any `webvideo.json` against the canonical [WebVideo 1.0 JSON Schema](/schemas/webvideo.v1.json) (also exported from `@webvideo/player/schema.json`) using any Draft-07 JSON Schema validator such as Ajv.

## 4. Next steps

- Learn how to stack, animate, mask, and nest layers in [Visual layers & compositing](/layers).
- Mix narration, sound effects, stereo pan, and ducked music in [Audio, ducking & captions](/audio).
- Add smooth camera pans, vector annotations, and clickable CTAs in [Camera, effects & interactions](/effects).
- Embed on any webpage or docs site in [Embedding & self-hosting](/embed).
