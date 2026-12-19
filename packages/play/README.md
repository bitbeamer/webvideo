# `@webvideo/play` — CLI Launcher

Zero-config Node.js 22+ command-line launcher that serves a local WebVideo directory (or proxies a remote WebVideo URL) in the bundled `@webvideo/player` reference UI.

## Usage

Run the launcher from the directory containing `my-video` with Node.js 22 or later.

```sh
npx @webvideo/play ./my-video
```

The target can be a directory, a manifest file or a remote URL. It defaults to the current directory.

```sh
npx @webvideo/play ./my-video/webvideo.json
npx @webvideo/play "https://webvideo.dev/examples/drones/webvideo.json?t=7"
```

To install the launcher in a project, run `npm install --save-dev @webvideo/play` and use `npx webvideo-play ./my-video`. To test a local checkout, run `npm ci --ignore-scripts && npm run build` once, then `node packages/play/play.js ./examples/drones` from the repository root.

On interactive desktops, the launcher automatically opens the preview in your default browser and always prints the URL in the terminal (query parameters such as `?chapter=...` or `?t=...` on remote URLs are preserved). In CI, SSH, headless, or non-interactive sessions it prints the URL only. Press `Ctrl+C` to stop the server.

## Live Hot Reload (`--watch`)

Pass `--watch` for local authoring to reload changes in the same browser tab without losing your playback position:

```sh
npx @webvideo/play ./my-video --watch
```

- **Scope:** Watches the served local directory recursively for saves, renames, and replacements across manifests (including localized and nested manifests), captions, audio, images, video, HTML views, scripts, and styles—while preserving directory and symlink containment. Remote HTTP(S) URLs cannot use `--watch` because remote servers cannot be watched for filesystem changes.
- **Recovery:** Each change is validated before switching. On an invalid or incomplete save, the last working preview stays active and an actionable error banner appears until the next valid save.
- **State retention:** Preserves master time (clamped to the new duration), play/pause state, playback rate, volume, mute, and valid cut, locale, and caption selections. HTML views restart their internal private state on reload.

## Options & Server Behavior

- **`--host <address>`** — Interface to bind (default `127.0.0.1`). Pass `--host 0.0.0.0` in containers or remote hosts on a trusted network (anyone who can reach the server can read files inside the target video directory). For wildcard binds (`0.0.0.0` / `::`), auto-open uses a local loopback URL (`127.0.0.1` / `[::1]`) while printing the LAN bind address.
- **`--port <0..65535>`** — TCP port to listen on (default `0`, selecting an available ephemeral port automatically; pass `--port 8080` for a fixed port).
- **`--watch`** — Watch local files and hot-reload the preview in place at the current timestamp (local directories and manifests only; ordinary playback without `--watch` sends zero watch traffic).
- **`--open` / `--no-open`** — Explicitly force opening the default browser (`--open`) or suppress it (`--no-open`). Combining both flags fails with an error. If opening fails, the server stays running and explains how to open the printed URL manually.
- **`-h`, `--help`** — Print usage summary and exit.
- **Byte-range streaming & remote proxy** — Local media files support HTTP `Range` (`206 Partial Content`) requests for instant MP4/WebM and audio scrubbing; remote URLs proxy manifest and relative asset requests through the local server so CORS restrictions do not block terminal previews.

The proxy and local server are scoped to one directory. Serve a shared tree for [compositions that reference siblings](../../examples/nested/README.md).

## Playback Defaults & Trust Model

`@webvideo/play` follows WebVideo’s normal browser-permissions baseline, with one proxy-specific caveat for remote URLs:

- Local and remote bundles—including `kind: "html"` views, JavaScript, nested `kind: "webvideo"` layers, and localized manifests—play under ordinary browser policies with native permission prompts and user-gesture requirements preserved, and no WebVideo-specific confirmation dialog, publisher allowlist, or signature.
- **Resource scoping**: Local serving rejects `..` path traversal and symlinks resolving outside the target video directory (`403 Forbidden`), preventing access to unrelated local files. Remote proxying stays confined to the remote manifest’s origin and directory prefix and rejects redirects that leave that origin or directory (including redirects to unrelated remote paths, other origins, or local/host addresses).
- **Remote proxy origin caveat**: When launching a remote URL, `@webvideo/play` serves the player and proxied assets from the same local preview origin (`http://127.0.0.1:<port>`) and forwards only content and byte-range headers (not upstream CSP or other security headers). Proxying therefore changes the browser-visible origin of proxied remote `kind: "html"` views from the publisher’s origin to the local preview origin. Only proxy remote bundles whose HTML you trust for local preview; open them directly on the publisher’s origin or through a hosted/embedded player to preserve upstream origin and policy boundaries. See [`README.md`](../../README.md#security--trust-model) for the full trust model.
