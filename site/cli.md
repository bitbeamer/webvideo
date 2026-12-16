---
title: Command Line
description: Preview local or remote WebVideo directories from the terminal using npx @webvideo/play with Node.js 22+.
---

# Command line

With Node.js 22 or later, run the launcher through `npx`. Choose a local video directory or a remote URL.

```sh
npx @webvideo/play ./video
npx @webvideo/play https://webvideo.dev/examples/dive/webvideo.json
```

Open the address printed in the terminal. The launcher supplies the player page. Press Ctrl+C to stop the server. For remote playback the local server retrieves the manifest and assets from the video host.

## Server options

The server listens on `127.0.0.1` and chooses an available port by default. Set `--port 8080` for a fixed address or `--port 0` for automatic selection.

```sh
npx @webvideo/play ./video --host 0.0.0.0 --port 8080
```

This example listens on all IPv4 interfaces. Use a dedicated directory and a trusted network. Anyone who can reach the server can read the files.

## Tooling and reference compilers

[SlideVideo](https://slidevideo.dev/) compiles presentations and storyboards into WebVideo. Other tools can produce the same directory by following the [specification](/spec).
