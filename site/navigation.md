---
title: Chapters, cuts & languages
description: Add chapter navigation, searchable transcripts, code, links, shorter cuts and translated timelines to a WebVideo.
---

# Chapters, cuts & languages

A chapter gives part of the timeline a name and a stable ID. A cut selects chapters to play. A locale loads a separate timeline so translated speech can run at a different pace.

## Add chapter navigation

Start from [Explore WebVideo](/examples/basic/webvideo.json). Its two visuals change at 5,000 ms. Replace the `chapters` property with the following fragment and add `cuts` alongside it.

```json
"chapters": [
  {
    "id": "intro", "index": 1, "title": "Introduction",
    "start_ms": 0, "end_ms": 5000,
    "transcript": [], "snippets": [],
    "links": [{ "label": "WebVideo", "url": "https://webvideo.dev/" }]
  },
  {
    "id": "link", "index": 2, "title": "Share a chapter",
    "start_ms": 5000, "end_ms": 10000,
    "transcript": [], "links": [],
    "snippets": [{ "kind": "code", "code": "?chapter=link&panel=1&tab=code" }]
  }
],
"cuts": [
  { "id": "short", "label": "Code only", "chapters": ["link"] }
]
```

Every chapter requires `transcript`, `snippets` and `links` arrays, even when empty. Add a relative `thumbnail` image for the scrubber. Open `?chapter=link&panel=1&tab=code` to see the snippet or `?cut=short` to skip the introduction. The cut reuses the original timestamps.

## Synchronize the Companion

For narrated content, place entries like this one inside `transcript`. Use the same clock as the speech clip. The player highlights each word and lets viewers select it to seek.

```json
{
  "id": "line-1", "start_ms": 400, "end_ms": 1200, "text": "Hello WebVideo",
  "words": [
    { "text": "Hello", "start_ms": 400, "end_ms": 700 },
    { "text": "WebVideo", "start_ms": 700, "end_ms": 1200 }
  ]
}
```

Set a snippet’s `kind` to `terminal` for shell commands. Use `copy_text` to omit prompts from the clipboard. [Companion cues](/effects#companion-panel-cues-companion) can open a tab during playback.

## Offer another language

Copy `webvideo.json` to `webvideo.de.json` beside it. Translate the content, update the audio paths and retime the affected layers, chapters, interactions and transcripts. Keep matching chapter IDs so the player can preserve the active chapter.

Add these fields to the English manifest. In the German manifest set `lang` to `de` and link back to `webvideo.json` with `lang` set to `en` and `label` set to `English` in the locale entry.

```json
"lang": "en",
"locales": [
  { "lang": "de", "label": "Deutsch", "src": "webvideo.de.json" }
]
```

Validate both files and try `?lang=de`. If only the subtitles change, add [caption tracks](/audio#multi-track-captions-captions) to one manifest.

### Origin boundaries when switching languages

Each localized manifest is evaluated in its own HTTP(S) origin context: relative assets and `kind: "html"` views resolve against the loaded locale manifest URL, and `kind: "html"` views stay restricted to that manifest’s own origin. Switching languages preserves embedding restrictions and never transfers host or parent permissions to a different publisher. If a localized manifest cannot load, the player emits an error and leaves the currently active manifest intact.
