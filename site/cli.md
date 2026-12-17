---
title: CLI Launcher
description: Preview local WebVideo folders, localized manifests, or remote URLs from the terminal using the WebVideo launcher with Node.js 22+.
---

# CLI launcher (`@webvideo/play`)

`@webvideo/play` is a zero-dependency Node.js 22+ launcher that starts a local HTTP server with `@webvideo/player` built in—ideal for authoring previews or inspecting remote manifests without CORS setup.

## Run with npm

Check whether your registry has the launcher. Run this from the parent of your bundle. If the registry returns a version, the launcher starts.

```sh
npm view @webvideo/play version && npx @webvideo/play ./my-video
```

If you see `404` or `ENOVERSIONS`, use the checkout below. The package name is `@webvideo/play` and its executable is `webvideo-play`.

## Run from the repository

The repository includes the built launcher. With Git and Node.js 22 or later, run the following commands.

```sh
git clone https://github.com/bitbeamer/webvideo.git
cd webvideo
node packages/play/play.js ./examples/dive
```

Open the address printed by the launcher. Press `Ctrl+C` before trying another command. The target defaults to the current directory and must contain a manifest. Replace `../my-video` with your own folder. The localized example assumes you created `webvideo.de.json`.

```sh
node packages/play/play.js ../my-video
node packages/play/play.js ../my-video/webvideo.de.json
node packages/play/play.js "https://webvideo.dev/examples/drones/webvideo.json?t=7"
```

Remote playback parameters such as `?t=7` appear on the local player URL. To use the launcher in an app beside the checkout, run `npm install --save-dev ../webvideo/packages/play` from the app and then `npx webvideo-play ./my-video`.

## Preview nested bundles

The launcher serves the selected directory or proxies the remote manifest directory. Sibling paths such as `../dive/webvideo.json` fall outside that directory. Open [Nested Composition](/examples/nested/) directly or serve the entire examples tree. From the repository root, run the following commands and open `/examples/nested/` on the preview server.

```sh
npm ci --ignore-scripts
npm --prefix site ci --ignore-scripts
npm run build
npm run site:build
npm --prefix site run preview -- --host 0.0.0.0 --port 4173
```

## Server options & behavior

| Flag | Default | Description |
| --- | --- | --- |
| `--host <address>` | `127.0.0.1` | Bind address. Set `--host 0.0.0.0` on remote machines or containers within a trusted network. |
| `--port <0..65535>` | `0` | Listening port (`0` automatically picks an available port; set `--port 8080` for a fixed port). |
| `-h`, `--help` | — | Print usage and exit. |

```sh
node packages/play/play.js ../my-video --host 0.0.0.0 --port 8080
```

- **Directory scoping**: Always point `--host 0.0.0.0` at a dedicated video directory—anyone who can reach the server can read files inside that folder.
- **HTTP Range streaming & remote proxy**: Local video and audio files support `206 Partial Content` byte-range requests for instant timeline scrubbing. For remote URLs, the local server fetches and proxies the manifest and relative assets from the remote host.
