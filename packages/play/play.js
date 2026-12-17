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
function isFiniteNumber(value) {
	return typeof value === "number" && Number.isFinite(value);
}
function isNonEmptyString(value) {
	return typeof value === "string" && value.length > 0;
}
function isNormalizedBox(value) {
	if (!value || typeof value !== "object") return false;
	const b = value;
	return isFiniteNumber(b.x) && isFiniteNumber(b.y) && isFiniteNumber(b.width) && b.width > 0 && isFiniteNumber(b.height) && b.height > 0;
}
function isValidEffectTarget(value) {
	if (!value || typeof value !== "object") return false;
	const t = value;
	const hasSelector = isNonEmptyString(t.selector);
	const hasText = isNonEmptyString(t.text);
	const hasBox = t.box !== void 0;
	const hasBoxes = t.boxes !== void 0;
	if (hasBox && !isNormalizedBox(t.box)) return false;
	if (hasBoxes && (!Array.isArray(t.boxes) || t.boxes.length === 0 || !t.boxes.every(isNormalizedBox))) return false;
	if (t.selector !== void 0 && !hasSelector) return false;
	if (t.text !== void 0 && !hasText) return false;
	if (t.occurrence !== void 0 && (!isFiniteNumber(t.occurrence) || t.occurrence < 0)) return false;
	return hasSelector || hasText || hasBox || hasBoxes;
}
function isValidEffectEndpoint(value) {
	if (!value || typeof value !== "object") return false;
	const ep = value;
	if ("x" in ep || "y" in ep) return isFiniteNumber(ep.x) && isFiniteNumber(ep.y);
	return "target" in ep && isValidEffectTarget(ep.target);
}
function isValidEffectPoint(value) {
	if (!isValidEffectEndpoint(value)) return false;
	const pt = value;
	if (pt.dwell_ms !== void 0 && (!isFiniteNumber(pt.dwell_ms) || pt.dwell_ms < 0)) return false;
	return true;
}
function validateInterval(label, start, end) {
	if (!isFiniteNumber(start) || start < 0) return `${label} has an invalid start_ms`;
	if (!isFiniteNumber(end) || end <= start) return `${label} must have end_ms > start_ms`;
	return null;
}
function validateSegments(label, segments) {
	if (segments === void 0) return null;
	if (!Array.isArray(segments)) return `${label} segments must be an array`;
	for (let i = 0; i < segments.length; i++) {
		const seg = segments[i];
		if (!seg || typeof seg !== "object") return `${label} segment[${i}] must be an object`;
		const s = seg;
		const err = validateInterval(`${label} segment[${i}]`, s.start_ms, s.end_ms);
		if (err) return err;
	}
	return null;
}
function validateEffect(eff, index, visualIds, effectIds) {
	if (!eff || typeof eff !== "object") return `Effect[${index}] must be an object`;
	const e = eff;
	if (!isNonEmptyString(e.id)) return `Effect[${index}] requires a non-empty string id`;
	if (effectIds.has(e.id)) return `Duplicate effect id "${e.id}"`;
	effectIds.add(e.id);
	const label = `Effect "${e.id}"`;
	const intervalErr = validateInterval(label, e.start_ms, e.end_ms);
	if (intervalErr) return intervalErr;
	if (e.visual !== void 0) {
		if (!isNonEmptyString(e.visual) || !visualIds.has(e.visual)) return `${label} references missing visual "${String(e.visual)}"`;
	}
	switch (e.kind) {
		case "highlight":
			if (!isValidEffectTarget(e.target)) return `${label} (highlight) requires a valid target`;
			if (!isNonEmptyString(e.color)) return `${label} (highlight) requires a color`;
			if (!isFiniteNumber(e.opacity) || e.opacity < 0 || e.opacity > 1) return `${label} (highlight) requires opacity in [0, 1]`;
			return null;
		case "underline":
			if (!isValidEffectTarget(e.target)) return `${label} (underline) requires a valid target`;
			if (!isNonEmptyString(e.color)) return `${label} (underline) requires a color`;
			if (!isFiniteNumber(e.opacity) || e.opacity < 0 || e.opacity > 1) return `${label} (underline) requires opacity in [0, 1]`;
			if (!isFiniteNumber(e.width) || e.width <= 0) return `${label} (underline) requires width > 0`;
			return null;
		case "spotlight":
			if (!Array.isArray(e.targets) || e.targets.length === 0 || !e.targets.every(isValidEffectTarget)) return `${label} (spotlight) requires a non-empty targets array`;
			if (!isFiniteNumber(e.opacity) || e.opacity < 0 || e.opacity > 1) return `${label} (spotlight) requires opacity in [0, 1]`;
			return null;
		case "laser":
			if (!Array.isArray(e.points) || e.points.length === 0 || !e.points.every(isValidEffectPoint)) return `${label} (laser) requires a non-empty points array`;
			if (!isNonEmptyString(e.color)) return `${label} (laser) requires a color`;
			if (!isFiniteNumber(e.opacity) || e.opacity < 0 || e.opacity > 1) return `${label} (laser) requires opacity in [0, 1]`;
			if (!isFiniteNumber(e.radius) || e.radius <= 0) return `${label} (laser) requires radius > 0`;
			return null;
		case "arrow":
			if (!isValidEffectEndpoint(e.from)) return `${label} (arrow) requires a valid from endpoint`;
			if (!isValidEffectEndpoint(e.to)) return `${label} (arrow) requires a valid to endpoint`;
			if (!isNonEmptyString(e.color)) return `${label} (arrow) requires a color`;
			if (!isFiniteNumber(e.opacity) || e.opacity < 0 || e.opacity > 1) return `${label} (arrow) requires opacity in [0, 1]`;
			if (!isFiniteNumber(e.width) || e.width <= 0) return `${label} (arrow) requires width > 0`;
			return null;
		case "stamp":
			if (!isValidEffectTarget(e.target)) return `${label} (stamp) requires a valid target`;
			if (!isNonEmptyString(e.color)) return `${label} (stamp) requires a color`;
			return null;
		case "cursor":
			if (!Array.isArray(e.samples) || e.samples.length === 0) return `${label} (cursor) requires a non-empty samples array`;
			for (let i = 0; i < e.samples.length; i++) {
				const s = e.samples[i];
				if (!s || typeof s !== "object" || !isFiniteNumber(s.at_ms) || !isFiniteNumber(s.x) || !isFiniteNumber(s.y)) return `${label} (cursor) sample[${i}] requires numeric at_ms, x, y`;
			}
			if (e.clicks !== void 0) {
				if (!Array.isArray(e.clicks)) return `${label} (cursor) clicks must be an array`;
				for (let i = 0; i < e.clicks.length; i++) {
					const c = e.clicks[i];
					if (!c || typeof c !== "object" || !isFiniteNumber(c.at_ms) || !isFiniteNumber(c.x) || !isFiniteNumber(c.y)) return `${label} (cursor) click[${i}] requires numeric at_ms, x, y`;
				}
			}
			return null;
		default: return `${label} has unsupported kind "${String(e.kind)}"`;
	}
}
const VALID_VISUAL_KINDS = /* @__PURE__ */ new Set([
	"html",
	"svg",
	"image",
	"video",
	"webvideo"
]);
const VALID_INTERACTION_KINDS = /* @__PURE__ */ new Set([
	"cta",
	"hotspot",
	"choice"
]);
function validateWebVideoManifest(value) {
	if (!value || typeof value !== "object") return "Manifest must be a JSON object";
	const candidate = value;
	if (candidate.version !== 1) return "Manifest version must be 1";
	if (!Array.isArray(candidate.visuals)) return "Manifest visuals must be an array";
	if (!isFiniteNumber(candidate.duration_ms) || candidate.duration_ms <= 0) return "Manifest duration_ms must be a positive number";
	const vp = candidate.viewport;
	if (!vp || typeof vp !== "object" || !isFiniteNumber(vp.width) || !isFiniteNumber(vp.height) || vp.width <= 0 || vp.height <= 0) return "Manifest viewport requires positive width and height";
	const byId = /* @__PURE__ */ new Map();
	for (let i = 0; i < candidate.visuals.length; i++) {
		const item = candidate.visuals[i];
		if (!item || typeof item !== "object") return `Visual[${i}] must be an object`;
		const v = item;
		if (!isNonEmptyString(v.id)) return `Visual[${i}] requires a non-empty string id`;
		if (byId.has(v.id)) return `Duplicate visual id "${v.id}"`;
		if (!isNonEmptyString(v.kind) || !VALID_VISUAL_KINDS.has(v.kind)) return `Visual "${v.id}" has unsupported kind "${String(v.kind)}"`;
		const intervalErr = validateInterval(`Visual "${v.id}"`, v.start_ms, v.end_ms);
		if (intervalErr) return intervalErr;
		if (v.kind === "video" || v.kind === "webvideo") {
			const segErr = validateSegments(`Visual "${v.id}"`, v.segments);
			if (segErr) return segErr;
		}
		if (v.kind === "html" && v.media !== void 0) {
			if (!Array.isArray(v.media)) return `Visual "${v.id}" media must be an array`;
			for (let m = 0; m < v.media.length; m++) {
				const track = v.media[m];
				if (!track || typeof track !== "object") return `Visual "${v.id}" media[${m}] must be an object`;
				const segErr = validateSegments(`Visual "${v.id}" media[${m}]`, track.segments);
				if (segErr) return segErr;
			}
		}
		byId.set(v.id, {
			space: typeof v.space === "string" ? v.space : "stage",
			parent: typeof v.parent === "string" ? v.parent : void 0
		});
	}
	const visualIds = new Set(byId.keys());
	for (const [id, info] of byId) {
		if (!info.parent) continue;
		const visited = /* @__PURE__ */ new Set([id]);
		let curId = info.parent;
		while (curId) {
			if (visited.has(curId)) return `Visual parent cycle detected involving "${id}"`;
			visited.add(curId);
			const parentInfo = byId.get(curId);
			if (!parentInfo) return `Visual "${id}" references missing parent "${curId}"`;
			if (parentInfo.space !== info.space) return `Visual "${id}" cannot parent to "${curId}" across different coordinate spaces`;
			curId = parentInfo.parent;
		}
	}
	if (candidate.audio !== void 0) {
		if (!Array.isArray(candidate.audio)) return "Manifest audio must be an array";
		const audioIds = /* @__PURE__ */ new Set();
		for (let i = 0; i < candidate.audio.length; i++) {
			const item = candidate.audio[i];
			if (!item || typeof item !== "object") return `Audio[${i}] must be an object`;
			const a = item;
			if (!isNonEmptyString(a.id)) return `Audio[${i}] requires a non-empty string id`;
			if (audioIds.has(a.id)) return `Duplicate audio id "${a.id}"`;
			audioIds.add(a.id);
			if (!isNonEmptyString(a.src)) return `Audio "${a.id}" requires a non-empty src`;
			const intervalErr = validateInterval(`Audio "${a.id}"`, a.start_ms, a.end_ms);
			if (intervalErr) return intervalErr;
			if (!isFiniteNumber(a.duration_ms) || a.duration_ms <= 0) return `Audio "${a.id}" requires duration_ms > 0`;
		}
	}
	const chapterIds = /* @__PURE__ */ new Set();
	if (candidate.chapters !== void 0) {
		if (!Array.isArray(candidate.chapters)) return "Manifest chapters must be an array";
		for (let i = 0; i < candidate.chapters.length; i++) {
			const item = candidate.chapters[i];
			if (!item || typeof item !== "object") return `Chapter[${i}] must be an object`;
			const ch = item;
			if (!isNonEmptyString(ch.id)) return `Chapter[${i}] requires a non-empty string id`;
			if (chapterIds.has(ch.id)) return `Duplicate chapter id "${ch.id}"`;
			chapterIds.add(ch.id);
			const intervalErr = validateInterval(`Chapter "${ch.id}"`, ch.start_ms, ch.end_ms);
			if (intervalErr) return intervalErr;
		}
	}
	if (candidate.cuts !== void 0) {
		if (!Array.isArray(candidate.cuts)) return "Manifest cuts must be an array";
		const cutIds = /* @__PURE__ */ new Set();
		for (let i = 0; i < candidate.cuts.length; i++) {
			const item = candidate.cuts[i];
			if (!item || typeof item !== "object") return `Cut[${i}] must be an object`;
			const cut = item;
			if (!isNonEmptyString(cut.id)) return `Cut[${i}] requires a non-empty string id`;
			if (cutIds.has(cut.id)) return `Duplicate cut id "${cut.id}"`;
			cutIds.add(cut.id);
			if (!Array.isArray(cut.chapters) || cut.chapters.length === 0) return `Cut "${cut.id}" requires a non-empty chapters array`;
			for (const chId of cut.chapters) if (!isNonEmptyString(chId) || !chapterIds.has(chId)) return `Cut "${cut.id}" references missing chapter "${String(chId)}"`;
		}
	}
	if (candidate.camera !== void 0) {
		if (!Array.isArray(candidate.camera)) return "Manifest camera must be an array";
		const cameraIds = /* @__PURE__ */ new Set();
		for (let i = 0; i < candidate.camera.length; i++) {
			const item = candidate.camera[i];
			if (!item || typeof item !== "object") return `Camera[${i}] must be an object`;
			const cam = item;
			if (!isNonEmptyString(cam.id)) return `Camera[${i}] requires a non-empty string id`;
			if (cameraIds.has(cam.id)) return `Duplicate camera id "${cam.id}"`;
			cameraIds.add(cam.id);
			const intervalErr = validateInterval(`Camera "${cam.id}"`, cam.start_ms, cam.end_ms);
			if (intervalErr) return intervalErr;
			if (cam.visual !== void 0 && (!isNonEmptyString(cam.visual) || !visualIds.has(cam.visual))) return `Camera "${cam.id}" references missing visual "${String(cam.visual)}"`;
		}
	}
	if (candidate.effects !== void 0) {
		if (!Array.isArray(candidate.effects)) return "Manifest effects must be an array";
		const effectIds = /* @__PURE__ */ new Set();
		for (let i = 0; i < candidate.effects.length; i++) {
			const err = validateEffect(candidate.effects[i], i, visualIds, effectIds);
			if (err) return err;
		}
	}
	if (candidate.interactions !== void 0) {
		if (!Array.isArray(candidate.interactions)) return "Manifest interactions must be an array";
		const interIds = /* @__PURE__ */ new Set();
		for (let i = 0; i < candidate.interactions.length; i++) {
			const item = candidate.interactions[i];
			if (!item || typeof item !== "object") return `Interaction[${i}] must be an object`;
			const inter = item;
			if (!isNonEmptyString(inter.id)) return `Interaction[${i}] requires a non-empty string id`;
			if (interIds.has(inter.id)) return `Duplicate interaction id "${inter.id}"`;
			interIds.add(inter.id);
			if (!isNonEmptyString(inter.kind) || !VALID_INTERACTION_KINDS.has(inter.kind)) return `Interaction "${inter.id}" has unsupported kind "${String(inter.kind)}"`;
			const intervalErr = validateInterval(`Interaction "${inter.id}"`, inter.start_ms, inter.end_ms);
			if (intervalErr) return intervalErr;
			if (inter.visual !== void 0 && (!isNonEmptyString(inter.visual) || !visualIds.has(inter.visual))) return `Interaction "${inter.id}" references missing visual "${String(inter.visual)}"`;
		}
	}
	return null;
}
function isWebVideoManifest(value) {
	return validateWebVideoManifest(value) === null;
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
	const proxyOriginAttr = options?.proxyOrigin?.trim() ? ` data-proxy-origin="${escapeHtml(options.proxyOrigin.trim())}"` : "";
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
<div id="webvideo-root" data-aspect="${ratio}"${bundleAttr}${proxyOriginAttr}></div>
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
const REDIRECT_STATUSES = /* @__PURE__ */ new Set([
	301,
	302,
	303,
	307,
	308
]);
const RESERVED_ROOT_ROUTES = /* @__PURE__ */ new Set([
	"",
	"index.html",
	"404.html",
	"player.js",
	"embed.js"
]);
function isScopedRemoteUrl(url, baseUrl) {
	return (url.protocol === "http:" || url.protocol === "https:") && url.origin === baseUrl.origin && url.pathname.startsWith(baseUrl.pathname);
}
function toLocalProxyPath(url, proxyRootUrl) {
	if (!isScopedRemoteUrl(url, proxyRootUrl)) return void 0;
	const relPath = url.pathname.slice(proxyRootUrl.pathname.length);
	if (RESERVED_ROOT_ROUTES.has(relPath)) return url.href;
	return `/${relPath}${url.search}${url.hash}`;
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
	const validationError = validateWebVideoManifest(parsed);
	if (validationError || !isWebVideoManifest(parsed)) throw new Error(`Invalid WebVideo 1.0 manifest: ${validationError ?? "failed validation"}`);
	const viewport = {
		width: Number(parsed.viewport.width) || defaultViewport.width,
		height: Number(parsed.viewport.height) || defaultViewport.height
	};
	const playerHtml = buildWebVideoPlayerHtml(parsed.title?.trim() || "WebVideo", viewport, {
		bundleUrl: `./${manifestName}`,
		proxyOrigin: effectiveBaseUrl?.origin,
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
			const rawReqUrl = req.url ?? "/";
			const qIdx = rawReqUrl.indexOf("?");
			const hashIdx = rawReqUrl.indexOf("#");
			const wirePathname = rawReqUrl.split(/[?#]/)[0] || "/";
			const wireSearch = qIdx >= 0 && (hashIdx < 0 || qIdx < hashIdx) ? rawReqUrl.slice(qIdx, hashIdx >= 0 ? hashIdx : void 0) : "";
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
				if (wireSearch) upstreamUrl.search = wireSearch;
				if (!isScopedRemoteUrl(upstreamUrl, effectiveBaseUrl)) {
					res.writeHead(403);
					res.end("Forbidden");
					return;
				}
				const headers = {};
				if (typeof req.headers.range === "string") headers.Range = req.headers.range;
				const upRes = await fetch(upstreamUrl, {
					method: isHead ? "HEAD" : "GET",
					headers,
					redirect: "manual"
				});
				if (REDIRECT_STATUSES.has(upRes.status)) {
					const location = upRes.headers.get("location");
					upRes.body?.cancel().catch(() => {});
					if (location) {
						let nextUrl;
						try {
							nextUrl = new URL(location, upstreamUrl);
						} catch {
							nextUrl = void 0;
						}
						const localLocation = nextUrl ? toLocalProxyPath(nextUrl, effectiveBaseUrl) : void 0;
						if (!localLocation) {
							res.writeHead(403);
							res.end("Forbidden");
							return;
						}
						res.writeHead(upRes.status, {
							Location: localLocation,
							"Cache-Control": "no-cache"
						});
						res.end();
						return;
					}
				}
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
