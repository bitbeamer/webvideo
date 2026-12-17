# `@webvideo/play` — CLI Launcher

Zero-config Node.js 22+ command-line launcher that serves a local WebVideo directory (or proxies a remote WebVideo URL) in the bundled `@webvideo/player` reference UI.

## Usage

If `npm view @webvideo/play version` returns a version, use `npx @webvideo/play ./my-video`. Otherwise use the checkout below.

Run the checked-in launcher from the repository root with Node.js 22 or later.

```sh
node packages/play/play.js [directory | webvideo.json | https://host/video/webvideo.json] [--host address] [--port number] [-h|--help]
```

From an app beside the checkout, use `npm install --save-dev ../webvideo/packages/play` and `npx webvideo-play ./my-video`. If no target argument is passed, `@webvideo/play` defaults to the current directory (`.`).

```sh
node packages/play/play.js ./examples/drones
node packages/play/play.js ./examples/totality/webvideo.json
node packages/play/play.js "https://webvideo.dev/examples/drones/webvideo.json?t=7"
```

Open the address printed in the terminal (query parameters such as `?chapter=...` or `?t=...` on remote URLs are preserved automatically). Press `Ctrl+C` to stop the server.

## Options & Server Behavior

- **`--host <address>`** — Interface to bind (default `127.0.0.1`). Pass `--host 0.0.0.0` in containers or remote hosts on a trusted network (anyone who can reach the server can read files inside the target video directory).
- **`--port <0..65535>`** — TCP port to listen on (default `0`, selecting an available ephemeral port automatically; pass `--port 8080` for a fixed port).
- **`-h`, `--help`** — Print usage summary and exit.
- **Byte-range streaming & remote proxy** — Local media files support HTTP `Range` (`206 Partial Content`) requests for instant MP4/WebM and audio scrubbing; remote URLs proxy manifest and relative asset requests through the local server so CORS restrictions do not block terminal previews.

The proxy and local server are scoped to one directory. Serve a shared tree for [compositions that reference siblings](../../examples/nested/README.md).
