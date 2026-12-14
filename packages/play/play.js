#!/usr/bin/env node
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { parseArgs } from "node:util";
import { readFile, realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
// dist/contracts.js
const defaultViewport = {
	width: 1920,
	height: 1080
};
// dist/playback.js
function presentationTitles(presentation) {
	const opening = presentation.scenes?.[0];
	const chapter = presentation.chapters?.[0];
	const name = [
		opening?.card?.layout === "title" ? opening.card.title : void 0,
		presentation.branding?.title,
		opening?.title,
		chapter?.title !== chapter?.id ? chapter?.title : void 0,
		opening?.card?.title
	].find((value) => typeof value === "string" && value.trim())?.trim();
	return {
		label: name || "WebVideo",
		page: name && name.toLowerCase() !== "webvideo" ? name + " · WebVideo" : "WebVideo"
	};
}
// dist/errors.js
var ProductionError = class extends Error {
	code;
	exitCode;
	context;
	constructor(code, message, exitCode = 2, context = {}) {
		super(message);
		this.code = code;
		this.exitCode = exitCode;
		this.context = context;
	}
};
function requireCondition(condition, code, message, exitCode = 2, context = {}) {
	if (!condition) throw new ProductionError(code, message, exitCode, context);
}
fileURLToPath(new URL("../", import.meta.url));
// dist/viewer.js
const paths = {
	play: "M6 4l13 8-13 8z",
	pause: "M8 5v14M16 5v14",
	previous: "M5 5v14M19 5L8 12l11 7z",
	next: "M19 5v14M5 5l11 7-11 7z",
	sound: "M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14",
	silent: "M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6",
	panel: "M3 4h18v16H3zM14 4v16M17 8h1m-1 4h1",
	captions: "M2 5h20v14H2zM10 10H7v4h3m7-4h-3v4h3",
	full: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
	fullPanel: "M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M14 4v16M17.5 9v6",
	exitFull: "M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5",
	share: "M4 13v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6M16 6l-4-4-4 4M12 2v13",
	settings: "M4 7h6m4 0h6M4 17h10m4 0h2M10 5h4v4h-4zM14 15h4v4h-4z"
};
function icon(name) {
	return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`;
}
icon("play");
// dist/web-export-assets.js
const playerRuntimeFiles = [
	"annotation-paint.js",
	"branding-paint.js",
	"browser-stage.js",
	"companion-ui.js"
];
function webVideoUrls(target) {
	if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) throw new Error("Expected an HTTP or HTTPS video URL without credentials");
	const page = new URL(target.href);
	const isManifest = page.pathname.endsWith("/webvideo.json");
	if (page.pathname.endsWith(".json") && !isManifest) throw new Error("Expected webvideo.json");
	if (isManifest) page.pathname = page.pathname.slice(0, -13) + "index.html";
	else if (!/\/index\.html?$/i.test(page.pathname)) {
		if (!page.pathname.endsWith("/")) page.pathname += "/";
		page.pathname += "index.html";
	}
	const manifest = isManifest ? new URL(target.href) : new URL("webvideo.json", page);
	manifest.hash = "";
	return {
		page,
		manifest
	};
}
function escapeHtmlAttr(value) {
	return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
}
function buildFlowWebPlayerHtml(title, viewport, options) {
	const escapedTitle = escapeHtmlAttr(title);
	const ogTitle = escapeHtmlAttr(options?.ogTitle?.trim() || title);
	const description = options?.description?.trim() ? escapeHtmlAttr(options.description.trim()) : "";
	const canonicalUrl = options?.canonicalUrl?.trim() ? escapeHtmlAttr(options.canonicalUrl.trim()) : "";
	const posterUrl = options?.posterUrl?.trim() ? escapeHtmlAttr(options.posterUrl.trim()) : "";
	const posterWidth = options?.posterWidth ?? viewport.width;
	const posterHeight = options?.posterHeight ?? viewport.height;
	const ratio = `${viewport.width} / ${viewport.height}`;
	const bundleAttr = options?.bundleUrl?.trim() ? ` data-bundle="${escapeHtmlAttr(options.bundleUrl.trim())}"` : "";
	const initScript = options?.initScriptUrl?.trim() ? `<script src="${escapeHtmlAttr(options.initScriptUrl.trim())}"><\/script>` : `<script>if (new URLSearchParams(location.search).get('background') === 'transparent') document.documentElement.classList.add('sv-transparent');<\/script>`;
	const loaderScript = options?.playerScriptUrl?.trim() ? `<script type="module" src="${escapeHtmlAttr(options.playerScriptUrl.trim())}"><\/script>` : options?.offline ? `<script type="module" src="./player.js"><\/script>` : `<script type="module">
const mode = new URLSearchParams(location.search).get('player');
const isLocalHost = location.hostname === '127.0.0.1' || location.hostname === 'localhost' || location.hostname === '[::1]';
if (mode === 'local' || (isLocalHost && mode !== 'live')) {
  await import('./player.js');
} else {
  await import('https://webvideo.dev/player/v1/player.js').catch(() => import('./player.js'));
}
<\/script>`;
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapedTitle}</title>
${[
		description ? `<meta name="description" content="${description}">` : "",
		canonicalUrl ? `<link rel="canonical" href="${canonicalUrl}">` : "",
		`<meta property="og:type" content="website">`,
		`<meta property="og:site_name" content="WebVideo">`,
		`<meta property="og:title" content="${ogTitle}">`,
		description ? `<meta property="og:description" content="${description}">` : "",
		canonicalUrl ? `<meta property="og:url" content="${canonicalUrl}">` : "",
		posterUrl ? `<meta property="og:image" content="${posterUrl}">` : "",
		posterUrl ? `<meta property="og:image:type" content="image/jpeg">` : "",
		posterUrl ? `<meta property="og:image:width" content="${posterWidth}">` : "",
		posterUrl ? `<meta property="og:image:height" content="${posterHeight}">` : "",
		posterUrl ? `<meta property="og:image:alt" content="${ogTitle}">` : "",
		`<meta name="twitter:card" content="${posterUrl ? "summary_large_image" : "summary"}">`,
		`<meta name="twitter:title" content="${ogTitle}">`,
		description ? `<meta name="twitter:description" content="${description}">` : "",
		posterUrl ? `<meta name="twitter:image" content="${posterUrl}">` : ""
	].filter(Boolean).join("\n")}
${initScript}
<style>
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: #0b0f19; color: #f8fafc; color-scheme: dark; }
html.sv-transparent, .sv-transparent body { background: transparent; color-scheme: normal; }
#webvideo-root { width: 100%; height: 100%; display: grid; grid-template-rows: minmax(0, 1fr) auto; }
</style>
</head>
<body>
<div id="webvideo-root" data-aspect="${ratio}"${bundleAttr}></div>
${loaderScript}
</body>
</html>
`;
}
// dist/play-target.js
function localWebVideo(path) {
	const resolved = resolve(path);
	const rootDir = basename(resolved) === "webvideo.json" ? dirname(resolved) : resolved;
	const bundlePath = join(rootDir, "webvideo.json");
	if (existsSync(bundlePath) && statSync(bundlePath).isFile()) return {
		rootDir,
		bundlePath
	};
}
function normalizeRemoteBundleUrl(rawUrl) {
	try {
		const { manifest } = webVideoUrls(new URL(rawUrl.trim()));
		return {
			baseUrl: new URL("./", manifest).href,
			bundleUrl: manifest.href
		};
	} catch (error) {
		throw new ProductionError("PLAY_TARGET", error instanceof Error ? error.message : "Invalid WebVideo URL");
	}
}
function staticMime(filePath) {
	switch (extname(filePath).toLowerCase()) {
		case ".html":
		case ".htm": return "text/html; charset=utf-8";
		case ".js":
		case ".mjs": return "text/javascript; charset=utf-8";
		case ".css": return "text/css; charset=utf-8";
		case ".json": return "application/json; charset=utf-8";
		case ".svg": return "image/svg+xml";
		case ".png": return "image/png";
		case ".jpg":
		case ".jpeg": return "image/jpeg";
		case ".webp": return "image/webp";
		case ".woff2": return "font/woff2";
		case ".m4a": return "audio/mp4";
		case ".wav": return "audio/wav";
		case ".mp3": return "audio/mpeg";
		case ".mp4": return "video/mp4";
		case ".vtt": return "text/vtt; charset=utf-8";
		case ".srt": return "text/plain; charset=utf-8";
		default: return "application/octet-stream";
	}
}
async function sendLocalFileWithRange(req, res, filePath) {
	const { size } = await stat(filePath);
	const contentType = staticMime(filePath);
	const range = req.headers.range;
	const isHead = req.method === "HEAD";
	if (range) {
		const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
		if (!match || !match[1] && !match[2] || size === 0) {
			res.writeHead(416, { "Content-Range": `bytes */${size}` });
			res.end();
			return;
		}
		const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
		const end = match[1] ? match[2] ? Math.min(size - 1, Number(match[2])) : size - 1 : size - 1;
		if (start >= size || start > end || !match[1] && Number(match[2]) === 0) {
			res.writeHead(416, { "Content-Range": `bytes */${size}` });
			res.end();
			return;
		}
		res.writeHead(206, {
			"Content-Type": contentType,
			"Content-Length": end - start + 1,
			"Content-Range": `bytes ${start}-${end}/${size}`,
			"Accept-Ranges": "bytes",
			"Cache-Control": "no-cache"
		});
		if (isHead) {
			res.end();
			return;
		}
		const stream = createReadStream(filePath, {
			start,
			end
		});
		res.once("close", () => stream.destroy());
		try {
			await pipeline(stream, res);
		} catch {
			if (!res.destroyed) res.destroy();
		}
		return;
	}
	res.writeHead(200, {
		"Content-Type": contentType,
		"Content-Length": size,
		"Accept-Ranges": "bytes",
		"Cache-Control": "no-cache"
	});
	if (isHead || size === 0) {
		res.end();
		return;
	}
	const stream = createReadStream(filePath);
	res.once("close", () => stream.destroy());
	try {
		await pipeline(stream, res);
	} catch {
		if (!res.destroyed) res.destroy();
	}
}
async function serveWebVideo(source, port, bindHost, ready, scripts) {
	let canonicalRoot;
	let effectiveBaseUrl;
	let cachedRemoteBundleJson;
	let text;
	if (source.kind === "local") {
		canonicalRoot = await realpath(source.rootDir);
		text = await readFile(source.bundlePath, "utf8");
	} else {
		let res;
		try {
			res = await fetch(source.bundleUrl);
		} catch (error) {
			throw new ProductionError("PLAY_TARGET", `Could not reach ${source.bundleUrl}: ${error}`);
		}
		requireCondition(res.ok, "PLAY_TARGET", `Could not load ${source.bundleUrl} (HTTP ${res.status})`);
		text = await res.text();
		cachedRemoteBundleJson = text;
		effectiveBaseUrl = new URL("./", res.url || source.bundleUrl);
	}
	let parsed;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new ProductionError("PLAY_TARGET", "Invalid JSON in webvideo.json");
	}
	requireCondition(parsed?.version === 1 && parsed.format === "web" && Array.isArray(parsed.scenes), "PLAY_TARGET", "Expected a WebVideo v1 manifest");
	const viewport = parsed.viewport?.width > 0 && parsed.viewport?.height > 0 ? {
		width: Number(parsed.viewport.width),
		height: Number(parsed.viewport.height)
	} : defaultViewport;
	const title = presentationTitles(parsed).page;
	const playerHtml = buildFlowWebPlayerHtml(title, viewport, { offline: true });
	const { player: playerJs, embed: embedJs, runtime } = scripts(viewport);
	const controller = new AbortController();
	const stop = () => controller.abort();
	process.once("SIGINT", stop);
	process.once("SIGTERM", stop);
	const server = createServer(async (req, res) => {
		try {
			if (req.method !== "GET" && req.method !== "HEAD") {
				res.writeHead(405);
				res.end("Method not allowed");
				return;
			}
			const isHead = req.method === "HEAD";
			const wirePathname = (req.url ?? "/").split(/[?#]/)[0] || "/";
			const rawRelPath = wirePathname === "/" ? "index.html" : wirePathname.replace(/^\/+/, "");
			const decodedSegments = [];
			const encodedSegments = [];
			for (const seg of rawRelPath.split("/")) {
				if (seg === "") {
					decodedSegments.push("");
					encodedSegments.push("");
					continue;
				}
				let decSeg;
				try {
					decSeg = decodeURIComponent(seg);
				} catch {
					res.writeHead(400);
					res.end("Bad request");
					return;
				}
				if (decSeg === ".." || decSeg === "." || decSeg.includes("/") || decSeg.includes("\\") || decSeg.includes("\0")) {
					res.writeHead(403);
					res.end("Forbidden");
					return;
				}
				decodedSegments.push(decSeg);
				encodedSegments.push(encodeURIComponent(decSeg));
			}
			const relPath = decodedSegments.join("/") || "index.html";
			if (relPath === "index.html" || relPath === "404.html") {
				const buf = Buffer.from(playerHtml, "utf8");
				res.writeHead(200, {
					"Content-Type": "text/html; charset=utf-8",
					"Content-Length": buf.length,
					"Cache-Control": "no-cache"
				});
				res.end(isHead ? void 0 : buf);
				return;
			}
			if (relPath === "player.js") {
				const buf = Buffer.from(playerJs, "utf8");
				res.writeHead(200, {
					"Content-Type": "text/javascript; charset=utf-8",
					"Content-Length": buf.length,
					"Cache-Control": "no-cache"
				});
				res.end(isHead ? void 0 : buf);
				return;
			}
			if (relPath === "embed.js") {
				const buf = Buffer.from(embedJs, "utf8");
				res.writeHead(200, {
					"Content-Type": "text/javascript; charset=utf-8",
					"Content-Length": buf.length,
					"Cache-Control": "no-cache"
				});
				res.end(isHead ? void 0 : buf);
				return;
			}
			if (runtime && relPath.startsWith("runtime/") && !relPath.slice(8).includes("/")) {
				const runtimeName = relPath.slice(8);
				if (playerRuntimeFiles.includes(runtimeName) || runtimeName === "diagram-element.js") {
					const distFile = join(runtime, runtimeName);
					if (existsSync(distFile)) {
						await sendLocalFileWithRange(req, res, distFile);
						return;
					}
				}
			}
			if (source.kind === "local" && canonicalRoot) {
				const candidate = resolve(canonicalRoot, relPath);
				const rel = relative(canonicalRoot, candidate);
				if (rel.startsWith("..") || isAbsolute(rel) || !existsSync(candidate)) {
					res.writeHead(404);
					res.end("Not found");
					return;
				}
				let target = candidate;
				if (statSync(target).isDirectory()) target = join(target, "index.html");
				if (!existsSync(target) || !statSync(target).isFile()) {
					res.writeHead(404);
					res.end("Not found");
					return;
				}
				const canonicalTarget = await realpath(target);
				const canonicalRel = relative(canonicalRoot, canonicalTarget);
				if (canonicalRel.startsWith("..") || isAbsolute(canonicalRel)) {
					res.writeHead(403);
					res.end("Forbidden");
					return;
				}
				await sendLocalFileWithRange(req, res, canonicalTarget);
				return;
			}
			if (source.kind === "remote" && effectiveBaseUrl) {
				if (relPath === "webvideo.json" && cachedRemoteBundleJson !== void 0) {
					const buf = Buffer.from(cachedRemoteBundleJson, "utf8");
					res.writeHead(200, {
						"Content-Type": "application/json; charset=utf-8",
						"Content-Length": buf.length,
						"Cache-Control": "no-cache"
					});
					res.end(isHead ? void 0 : buf);
					return;
				}
				let upstreamTarget = encodedSegments.join("/");
				if (upstreamTarget.endsWith("/")) upstreamTarget += "index.html";
				else if (upstreamTarget === "deck") upstreamTarget = "deck/index.html";
				const upstreamUrl = new URL(upstreamTarget, effectiveBaseUrl);
				if (upstreamUrl.origin !== effectiveBaseUrl.origin || !upstreamUrl.pathname.startsWith(effectiveBaseUrl.pathname)) {
					res.writeHead(403);
					res.end("Forbidden");
					return;
				}
				const headers = {};
				if (typeof req.headers.range === "string") headers.Range = req.headers.range;
				const upRes = await fetch(upstreamUrl, {
					method: isHead ? "HEAD" : "GET",
					headers,
					redirect: "follow"
				});
				const upType = upRes.headers.get("content-type");
				const inferredMime = staticMime(decodeURIComponent(upstreamUrl.pathname));
				const outHeaders = {
					"Content-Type": (!upType || upType.startsWith("application/octet-stream")) && inferredMime !== "application/octet-stream" ? inferredMime : upType ?? inferredMime,
					"Cache-Control": "no-cache"
				};
				const acceptRanges = upRes.headers.get("accept-ranges");
				if (acceptRanges) outHeaders["Accept-Ranges"] = acceptRanges;
				const contentRange = upRes.headers.get("content-range");
				if (contentRange) outHeaders["Content-Range"] = contentRange;
				if (upRes.status === 206) {
					const contentLen = upRes.headers.get("content-length");
					if (contentLen) outHeaders["Content-Length"] = contentLen;
				}
				res.writeHead(upRes.status, outHeaders);
				if (isHead || !upRes.body) {
					res.end();
					return;
				}
				const nodeStream = Readable.fromWeb(upRes.body);
				res.once("close", () => nodeStream.destroy());
				try {
					await pipeline(nodeStream, res);
				} catch {
					if (!res.destroyed) res.destroy();
				}
				return;
			}
			res.writeHead(404);
			res.end("Not found");
		} catch (error) {
			if (!res.headersSent) {
				res.writeHead(500);
				res.end(error instanceof Error ? error.message : String(error));
			} else res.destroy();
		}
	});
	const rawBindHost = bindHost.startsWith("[") && bindHost.endsWith("]") ? bindHost.slice(1, -1) : bindHost;
	await new Promise((resolveListen, rejectListen) => {
		server.once("error", rejectListen);
		server.listen(port, rawBindHost, () => {
			server.off("error", rejectListen);
			resolveListen();
		});
	});
	const address = server.address();
	const actualPort = typeof address === "object" && address ? address.port : port;
	ready(`http://${rawBindHost.includes(":") ? `[${rawBindHost}]` : rawBindHost}:${actualPort}/`);
	await new Promise((resolveDone) => {
		controller.signal.addEventListener("abort", () => {
			server.close(() => resolveDone());
		}, { once: true });
	});
	process.off("SIGINT", stop);
	process.off("SIGTERM", stop);
}
// scripts/pack-webvideo/play.mjs
const usage = "Usage: webvideo-play [directory | webvideo.json | https://host/video/webvideo.json] [--host address] [--port number]";
async function main() {
	const { values, positionals } = parseArgs({
		options: {
			host: {
				type: "string",
				default: "127.0.0.1"
			},
			port: {
				type: "string",
				default: "0"
			},
			help: {
				type: "boolean",
				short: "h"
			}
		},
		allowPositionals: true
	});
	if (values.help) return console.log(usage);
	if (positionals.length > 1) throw new Error(usage);
	const host = values.host.trim();
	if (!host) throw new Error("--host requires an address");
	const port = Number(values.port);
	if (!/^\d+$/.test(values.port) || port > 65535) throw new Error("--port must be between 0 and 65535");
	const [target = "."] = positionals;
	const remote = /^https?:\/\//i.test(target);
	const source = remote ? normalizeRemoteBundleUrl(target) : localWebVideo(target);
	if (!source) throw new Error(`No webvideo.json found at ${target}`);
	const query = remote ? new URL(target).search : "";
	await serveWebVideo({
		kind: remote ? "remote" : "local",
		...source
	}, port, host, (url) => console.log(`Open ${url}${query} to play. Press Ctrl+C to stop.`), () => ({
		player: readFileSync(new URL("./player.js", import.meta.url), "utf8"),
		embed: readFileSync(new URL("./embed.js", import.meta.url), "utf8")
	}));
}
main().catch((error) => {
	console.error(error.message);
	process.exitCode = 1;
});
export {};
