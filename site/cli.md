---
title: CLI Launcher
description: Preview local WebVideo folders, localized manifests, or remote URLs from the terminal using the WebVideo launcher with Node.js 22+.
---

# CLI launcher (`@webvideo/play`)

`@webvideo/play` is a zero-dependency Node.js 22+ launcher that starts a local HTTP server with `@webvideo/player` built in—ideal for authoring previews or inspecting remote manifests without CORS setup.

## Run with npm

Run the launcher from the directory containing `my-video`.

```sh
npx @webvideo/play ./my-video
```

Open the address printed in the terminal. Press `Ctrl+C` to stop the server. If you omit the target, the launcher looks for `webvideo.json` in the current directory.

You can also open a localized manifest or a remote URL. The launcher preserves playback parameters such as `?t=7` on the local player URL.

```sh
npx @webvideo/play ./my-video/webvideo.de.json
npx @webvideo/play "https://webvideo.dev/examples/drones/webvideo.json?t=7"
```

To install the launcher in a project, run `npm install --save-dev @webvideo/play`. Then use `npx webvideo-play ./my-video`.

## Run from the repository

The repository includes the built launcher. With Git and Node.js 22 or later, run the following commands.

```sh
git clone https://github.com/bitbeamer/webvideo.git
cd webvideo
node packages/play/play.js ./examples/dive
```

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
npx @webvideo/play ./my-video --host 0.0.0.0 --port 8080
```

- **Directory scoping**: Always point `--host 0.0.0.0` at a dedicated video directory—anyone who can reach the server can read files inside that folder. Path traversal segments (`..`) and symlinks resolving outside the target directory are rejected with HTTP `403`, preventing access to unrelated local files.
- **HTTP Range streaming & remote proxy**: Local video and audio files support `206 Partial Content` byte-range requests for instant timeline scrubbing. For remote URLs, the local server proxies the manifest and relative assets under the remote manifest’s origin and directory prefix, rejecting path escapes and redirects that leave that origin or directory (preventing a remote host from redirecting the proxy to unrelated remote paths, other origins, or local/host services).
- **Origin boundary caveat for remote URLs**: When proxying a remote URL, `@webvideo/play` serves the player and proxied assets from the same local preview origin (`http://127.0.0.1:<port>`) and forwards only content and byte-range headers (not upstream CSP or other security headers). Proxied `kind: "html"` views therefore share the local preview origin instead of running on the publisher’s origin. Only proxy remote bundles whose HTML you trust for local preview; open them on the publisher’s origin or through a hosted/embedded player to preserve browser origin separation (see [Playback environments & origin boundaries](/publishing#separating-third-party-content)).
