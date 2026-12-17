---
title: Audio, Ducking & Captions
description: Place speech and sound effects on the WebVideo master clock with fade envelopes, keyframed gain automation, stereo pan, automatic soundtrack ducking, and multi-track captions.
---

# Audio, ducking & captions

WebVideo mixes discrete audio clips and background music through one shared Web Audio bus synchronized to the master clock.

## Discrete audio clips (`audio[]`)

Each entry in `audio[]` places a `kind: "speech"` (default) or `kind: "sfx"` clip on the timeline:

```json
{
  "id": "sonar-right",
  "kind": "sfx",
  "src": "assets/ping.wav",
  "start_ms": 47670,
  "end_ms": 48920,
  "duration_ms": 1250,
  "volume": 0.54,
  "fade_in_ms": 20,
  "fade_out_ms": 120,
  "pan": 0.65,
  "gain": [
    { "at_ms": 47670, "value": 1.0 },
    { "at_ms": 48920, "value": 0.4 }
  ]
}
```

- **`trim_start_ms`**: Offset into the source audio file when playback starts.
- **`fade_in_ms` / `fade_out_ms`**: Linear click-free fade envelopes at clip boundaries.
- **`gain[]`**: Keyframed volume automation on the master clock (`{ at_ms, value }`, multiplied with `volume`).
- **`pan`**: Stereo placement from `-1` (hard left) to `1` (hard right) via `StereoPannerNode`.

## Background music & automatic ducking (`soundtrack`)

Configure a looping background bed with optional speech-triggered ducking:

```json
"soundtrack": {
  "src": "assets/bed.m4a",
  "duration_ms": 64000,
  "volume": 0.32,
  "fade_in_ms": 600,
  "fade_out_ms": 1800,
  "ducking": {
    "gain": 0.28,
    "attack_ms": 180,
    "release_ms": 420
  }
}
```

The music begins to fade `attack_ms` before speech starts and returns to its regular level over `release_ms` after speech ends. The reference player includes local speech even at zero volume. It excludes muted child segments and zero-volume child speech. Viewers also get an independent music mixer (`♫`) in the player bar.

## Multi-track captions (`captions[]`)

Use inline `cues[]` for each language in the reference player. The format also accepts a `vtt` file path, but the reference player reads only the inline cues. A [chapter transcript](/navigation) supplies searchable text in the Companion independently of captions.

```json
"captions": [
  {
    "lang": "en",
    "label": "English",
    "default": true,
    "cues": [
      { "index": 1, "start_ms": 470, "end_ms": 3200, "text": "This is WebVideo." }
    ]
  }
]
```

Toggle captions with the `CC` button, keyboard shortcut `C`, or `?captions=1`.
