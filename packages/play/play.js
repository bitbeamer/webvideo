#!/usr/bin/env node
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { parseArgs } from "node:util";
import { readFile, realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
// dist/contracts.js
const defaultViewport = {
	width: 1280,
	height: 720
};
function isWebVideoManifest(value) {
	if (!value || typeof value !== "object") return false;
	const candidate = value;
	if (candidate.version !== 1) return false;
	if (!Array.isArray(candidate.visuals)) return false;
	if (typeof candidate.duration_ms !== "number" || !(candidate.duration_ms > 0)) return false;
	const vp = candidate.viewport;
	if (!vp || typeof vp.width !== "number" || typeof vp.height !== "number" || vp.width <= 0 || vp.height <= 0) return false;
	const byId = /* @__PURE__ */ new Map();
	for (const item of candidate.visuals) {
		if (!item || typeof item !== "object") return false;
		const v = item;
		if (typeof v.id === "string") byId.set(v.id, {
			space: typeof v.space === "string" ? v.space : "stage",
			parent: typeof v.parent === "string" ? v.parent : void 0
		});
	}
	for (const [id, info] of byId) {
		if (!info.parent) continue;
		const visited = /* @__PURE__ */ new Set([id]);
		let curId = info.parent;
		while (curId) {
			if (visited.has(curId)) return false;
			visited.add(curId);
			const parentInfo = byId.get(curId);
			if (!parentInfo) break;
			if (parentInfo.space !== info.space) return false;
			curId = parentInfo.parent;
		}
	}
	return true;
}
// dist/html.js
function escapeHtml(text) {
	return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function buildWebVideoPlayerHtml(title, viewport, options) {
	const safeTitle = escapeHtml(title || "WebVideo");
	const lang = escapeHtml(options?.lang || "en");
	const ratio = `${viewport.width} / ${viewport.height}`;
	const bundleAttr = options?.bundleUrl?.trim() ? ` data-bundle="${escapeHtml(options.bundleUrl.trim())}"` : "";
	const scriptSrc = escapeHtml(options?.playerScriptUrl?.trim() || "./player.js");
	const meta = [];
	if (options?.description) {
		const desc = escapeHtml(options.description);
		meta.push(`<meta name="description" content="${desc}">`);
		meta.push(`<meta property="og:description" content="${desc}">`);
	}
	if (options?.canonicalUrl) {
		const canon = escapeHtml(options.canonicalUrl);
		meta.push(`<link rel="canonical" href="${canon}">`);
		meta.push(`<meta property="og:url" content="${canon}">`);
	}
	if (options?.posterUrl) {
		const poster = escapeHtml(options.posterUrl);
		meta.push(`<meta property="og:image" content="${poster}">`);
	}
	return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safeTitle}</title>
<link rel="icon" href="data:,">
${meta.join("\n")}
<script>const p=new URLSearchParams(location.search);if(p.get('theme')==='light')document.documentElement.dataset.theme='light';if(p.get('background')==='transparent')document.documentElement.classList.add('wv-transparent');<\/script>
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0b0f19;color:#f8fafc;color-scheme:dark}
html[data-theme=light],html[data-theme=light] body{background:#e6ecf2;color:#152234;color-scheme:light}
html.wv-transparent,.wv-transparent body{background:transparent;color-scheme:normal}
#webvideo-root{width:100%;height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto}
</style>
</head>
<body>
<div id="webvideo-root" data-aspect="${ratio}"${bundleAttr}></div>
<script type="module" src="${scriptSrc}"><\/script>
</body>
</html>
`;
}
// dist/urls.js
const MANIFEST_FILENAME_RE = /^webvideo(?:\.[A-Za-z0-9-]+)?\.json$/i;
function isWebVideoManifestFilename(name) {
	return MANIFEST_FILENAME_RE.test(name);
}
/**
* Normalizes any WebVideo target URL (directory, index.html, webvideo.json,
* or localized webvideo.<lang>.json) into its canonical sibling page URL and
* manifest URL.
*/
function webVideoUrls(target) {
	if (target.protocol !== "http:" && target.protocol !== "https:") throw new Error("WebVideo URL must use http:// or https://");
	const clean = new URL(target.href);
	clean.search = "";
	clean.hash = "";
	const segments = clean.pathname.split("/");
	const last = segments[segments.length - 1] ?? "";
	if (isWebVideoManifestFilename(last)) {
		const manifest = new URL(clean.href);
		return {
			page: new URL("./index.html", manifest),
			manifest
		};
	}
	if (last.toLowerCase() === "index.html") {
		const page = new URL(clean.href);
		return {
			page,
			manifest: new URL("./webvideo.json", page)
		};
	}
	if (last.includes(".")) throw new Error(`Unsupported WebVideo URL target: ${last}`);
	const dirHref = clean.pathname.endsWith("/") ? clean.href : `${clean.href}/`;
	const base = new URL(dirHref);
	return {
		page: new URL("index.html", base),
		manifest: new URL("webvideo.json", base)
	};
}
// dist/server.js
function localWebVideo(path) {
	const resolved = resolve(path);
	const isManifest = isWebVideoManifestFilename(basename(resolved));
	const rootDir = isManifest ? dirname(resolved) : resolved;
	const bundlePath = isManifest ? resolved : join(rootDir, "webvideo.json");
	if (existsSync(bundlePath) && statSync(bundlePath).isFile()) return {
		rootDir,
		bundlePath
	};
}
function normalizeRemoteWebVideoUrl(rawUrl) {
	const { manifest } = webVideoUrls(new URL(rawUrl.trim()));
	return {
		baseUrl: new URL("./", manifest).href,
		bundleUrl: manifest.href
	};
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
		case ".avif": return "image/avif";
		case ".gif": return "image/gif";
		case ".woff2": return "font/woff2";
		case ".m4a": return "audio/mp4";
		case ".wav": return "audio/wav";
		case ".mp3": return "audio/mpeg";
		case ".ogg": return "audio/ogg";
		case ".mp4": return "video/mp4";
		case ".webm": return "video/webm";
		case ".vtt": return "text/vtt; charset=utf-8";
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
			"Cache-Control": "no-store"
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
	let cachedRemoteManifest;
	let manifestName = "webvideo.json";
	let text;
	if (source.kind === "local") {
		canonicalRoot = await realpath(source.rootDir);
		manifestName = basename(source.bundlePath);
		text = await readFile(source.bundlePath, "utf8");
	} else {
		const res = await fetch(source.bundleUrl);
		if (!res.ok) throw new Error(`Could not load ${source.bundleUrl} (HTTP ${res.status})`);
		text = await res.text();
		cachedRemoteManifest = text;
		const finalUrl = new URL(res.url || source.bundleUrl);
		manifestName = basename(finalUrl.pathname) || "webvideo.json";
		effectiveBaseUrl = new URL("./", finalUrl);
	}
	let parsed;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new Error(`Invalid JSON in ${manifestName}`);
	}
	if (!isWebVideoManifest(parsed)) throw new Error("Expected a WebVideo 1.0 manifest (version: 1, viewport, duration_ms, visuals[])");
	const viewport = {
		width: Number(parsed.viewport.width) || defaultViewport.width,
		height: Number(parsed.viewport.height) || defaultViewport.height
	};
	const playerHtml = buildWebVideoPlayerHtml(parsed.title?.trim() || "WebVideo", viewport, {
		bundleUrl: `./${manifestName}`,
		lang: parsed.lang,
		offline: true
	});
	const { player: playerJs, embed: embedJs } = scripts(viewport);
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
					"Cache-Control": "no-store"
				});
				res.end(isHead ? void 0 : buf);
				return;
			}
			if (relPath === "player.js") {
				const buf = Buffer.from(playerJs, "utf8");
				res.writeHead(200, {
					"Content-Type": "text/javascript; charset=utf-8",
					"Content-Length": buf.length,
					"Cache-Control": "no-store"
				});
				res.end(isHead ? void 0 : buf);
				return;
			}
			if (relPath === "embed.js") {
				const buf = Buffer.from(embedJs, "utf8");
				res.writeHead(200, {
					"Content-Type": "text/javascript; charset=utf-8",
					"Content-Length": buf.length,
					"Cache-Control": "no-store"
				});
				res.end(isHead ? void 0 : buf);
				return;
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
				if (relPath === manifestName && cachedRemoteManifest !== void 0) {
					const buf = Buffer.from(cachedRemoteManifest, "utf8");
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
				for (const h of ["accept-ranges", "content-range"]) {
					const v = upRes.headers.get(h);
					if (v) outHeaders[h] = v;
				}
				if (upRes.status === 206) {
					const len = upRes.headers.get("content-length");
					if (len) outHeaders["content-length"] = len;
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
		controller.signal.addEventListener("abort", () => server.close(() => resolveDone()), { once: true });
	});
	process.off("SIGINT", stop);
	process.off("SIGTERM", stop);
}
// dist/cli.js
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
	if (values.help) {
		console.log(usage);
		return;
	}
	if (positionals.length > 1) throw new Error(usage);
	const host = values.host.trim();
	if (!host) throw new Error("--host requires an address");
	const port = Number(values.port);
	if (!/^\d+$/.test(values.port) || port > 65535) throw new Error("--port must be between 0 and 65535");
	const [target = "."] = positionals;
	const remote = /^https?:\/\//i.test(target);
	const source = remote ? normalizeRemoteWebVideoUrl(target) : localWebVideo(target);
	if (!source) throw new Error(`No webvideo.json found at ${target}`);
	const query = remote ? new URL(target).search : "";
	await serveWebVideo(remote ? {
		kind: "remote",
		...source
	} : {
		kind: "local",
		...source
	}, port, host, (url) => console.log(`Open ${url}${query} to play. Press Ctrl+C to stop.`), () => ({
		player: readFileSync(new URL("./player.js", import.meta.url), "utf8"),
		embed: readFileSync(new URL("./embed.js", import.meta.url), "utf8")
	}));
}
main().catch((error) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
});
export {};
