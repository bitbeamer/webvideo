#!/usr/bin/env node
import { createReadStream, existsSync, readFileSync, statSync, watch } from "node:fs";
import { parseArgs } from "node:util";
import { spawn } from "node:child_process";
import { readFile, realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
// dist/opener.js
const CI_ENV_VARS = [
	"CI",
	"GITHUB_ACTIONS",
	"BUILDKITE",
	"CIRCLECI",
	"GITLAB_CI",
	"JENKINS_URL",
	"TF_BUILD"
];
const SSH_ENV_VARS = [
	"SSH_CONNECTION",
	"SSH_CLIENT",
	"SSH_TTY"
];
function isTruthyEnv(value) {
	if (!value) return false;
	const norm = value.trim().toLowerCase();
	return norm !== "" && norm !== "0" && norm !== "false";
}
function shouldAutoOpen(options) {
	if (options.open && options.noOpen) throw new Error("Cannot combine --open and --no-open");
	if (options.noOpen) return false;
	if (options.open) return true;
	const env = options.env ?? process.env;
	const isTTY = options.stdoutIsTTY ?? Boolean(process.stdout.isTTY);
	const plat = options.platform ?? process.platform;
	if (!isTTY) return false;
	for (const key of CI_ENV_VARS) if (isTruthyEnv(env[key])) return false;
	for (const key of SSH_ENV_VARS) if (env[key] && env[key].trim() !== "") return false;
	if (plat === "linux") {
		if (!Boolean(env.DISPLAY?.trim() || env.WAYLAND_DISPLAY?.trim())) return false;
	}
	return plat === "darwin" || plat === "win32" || plat === "linux";
}
function resolveBrowserOpenUrl(boundUrl) {
	const parsed = new URL(boundUrl);
	if (parsed.hostname === "0.0.0.0") {
		parsed.hostname = "127.0.0.1";
		return {
			openUrl: parsed.href,
			isWildcard: true
		};
	}
	if (parsed.hostname === "::" || parsed.hostname === "[::]") {
		parsed.hostname = "[::1]";
		return {
			openUrl: parsed.href,
			isWildcard: true
		};
	}
	return {
		openUrl: parsed.href,
		isWildcard: false
	};
}
function buildBrowserOpenCommand(rawUrl, plat = process.platform) {
	const parsed = new URL(rawUrl);
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error(`Refusing to open non-HTTP(S) URL: ${rawUrl}`);
	const url = parsed.href;
	if (plat === "darwin") return {
		command: "open",
		args: [url]
	};
	if (plat === "win32") return {
		command: "rundll32.exe",
		args: ["url.dll,FileProtocolHandler", url]
	};
	return {
		command: "xdg-open",
		args: [url]
	};
}
function openBrowserUrl(rawUrl, plat = process.platform) {
	let cmd;
	try {
		cmd = buildBrowserOpenCommand(rawUrl, plat);
	} catch (err) {
		return Promise.resolve({
			opened: false,
			reason: err instanceof Error ? err.message : String(err)
		});
	}
	return new Promise((resolveResult) => {
		let settled = false;
		const finish = (res) => {
			if (settled) return;
			settled = true;
			resolveResult(res);
		};
		try {
			const child = spawn(cmd.command, cmd.args, {
				stdio: "ignore",
				detached: true,
				shell: false
			});
			child.once("error", (err) => {
				finish({
					opened: false,
					reason: err.message
				});
			});
			child.once("exit", (code) => {
				if (code && code !== 0) finish({
					opened: false,
					reason: `${cmd.command} exited with code ${code}`
				});
				else finish({ opened: true });
			});
			child.unref();
			setTimeout(() => finish({ opened: true }), 250).unref();
		} catch (err) {
			finish({
				opened: false,
				reason: err instanceof Error ? err.message : String(err)
			});
		}
	});
}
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
const VALID_AUDIO_KINDS = /* @__PURE__ */ new Set([
	"speech",
	"sfx",
	"music"
]);
const VALID_COMPANION_TABS = /* @__PURE__ */ new Set([
	"all",
	"chapters",
	"code",
	"links"
]);
const VALID_TRANSITION_KINDS = /* @__PURE__ */ new Set([
	"fade",
	"scale",
	"slide-up",
	"slide-down",
	"slide-left",
	"slide-right",
	"wipe-right",
	"wipe-left",
	"wipe-down",
	"wipe-up",
	"blur"
]);
function isPlainObject(value) {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function validateMeta(label, value) {
	if (value === void 0) return null;
	if (!isPlainObject(value)) return `${label} meta must be an object`;
	return null;
}
function validateTransition(label, value) {
	if (value === void 0) return null;
	if (!isPlainObject(value)) return `${label} must be an object`;
	if ("type" in value && value.type !== void 0) return `${label} must use "kind" instead of "type"`;
	if (!isNonEmptyString(value.kind) || !VALID_TRANSITION_KINDS.has(value.kind)) return `${label} has unsupported kind "${String(value.kind)}"`;
	if (!isFiniteNumber(value.duration_ms) || value.duration_ms < 0) return `${label} requires duration_ms >= 0`;
	return null;
}
function validateAction(label, value, chapterIds, snippetIds, linkIds) {
	if (!isPlainObject(value)) return `${label} action must be an object`;
	if ("type" in value && value.type !== void 0) return `${label} action must use "kind" instead of "type"`;
	const kind = value.kind;
	const hasChapter = value.chapter !== void 0;
	const hasAtMs = value.at_ms !== void 0;
	const hasSnippet = value.snippet !== void 0;
	const hasLink = value.link !== void 0;
	const hasTab = value.tab !== void 0;
	const hasPlayback = value.playback !== void 0;
	const hasUrl = value.url !== void 0;
	switch (kind) {
		case "resume":
			if (hasChapter || hasAtMs || hasSnippet || hasLink || hasTab || hasPlayback || hasUrl) return `${label} resume action must not specify any target fields`;
			return null;
		case "link":
			if (hasChapter || hasAtMs || hasSnippet || hasLink || hasTab || hasPlayback) return `${label} link action must only specify url`;
			if (!isNonEmptyString(value.url)) return `${label} link action requires a non-empty url`;
			return null;
		case "seek":
			if (hasSnippet || hasLink || hasTab || hasPlayback || hasUrl) return `${label} seek action may only specify chapter or at_ms`;
			if ((hasChapter ? 1 : 0) + (hasAtMs ? 1 : 0) !== 1) return `${label} seek action must specify exactly one of chapter or at_ms`;
			if (hasChapter) {
				if (!isNonEmptyString(value.chapter) || !chapterIds.has(value.chapter)) return `${label} seek action references missing chapter "${String(value.chapter)}"`;
			} else if (!isFiniteNumber(value.at_ms) || value.at_ms < 0) return `${label} seek action requires at_ms >= 0`;
			return null;
		case "reveal":
			if (hasChapter || hasAtMs || hasUrl) return `${label} reveal action may only specify snippet, link, or tab`;
			if ((hasSnippet ? 1 : 0) + (hasLink ? 1 : 0) + (hasTab ? 1 : 0) !== 1) return `${label} reveal action must specify exactly one of snippet, link, or tab`;
			if (hasSnippet) {
				if (!isNonEmptyString(value.snippet) || !snippetIds.has(value.snippet)) return `${label} reveal action references missing snippet "${String(value.snippet)}"`;
			} else if (hasLink) {
				if (!isNonEmptyString(value.link) || !linkIds.has(value.link)) return `${label} reveal action references missing link "${String(value.link)}"`;
			} else if (!isNonEmptyString(value.tab) || !VALID_COMPANION_TABS.has(value.tab)) return `${label} reveal action has invalid tab "${String(value.tab)}"`;
			if (hasPlayback && value.playback !== "pause") return `${label} reveal action playback must be "pause"`;
			return null;
		default: return `${label} action has unsupported kind "${String(kind)}"`;
	}
}
function validateWebVideoManifest(value) {
	if (!isPlainObject(value)) return "Manifest must be a JSON object";
	const candidate = value;
	if (candidate.version !== 1) return "Manifest version must be 1";
	if ("soundtrack" in candidate && candidate.soundtrack !== void 0) return "Manifest soundtrack is not supported; use audio[] with kind \"music\"";
	const rootMetaErr = validateMeta("Manifest", candidate.meta);
	if (rootMetaErr) return rootMetaErr;
	if (!Array.isArray(candidate.visuals)) return "Manifest visuals must be an array";
	if (!isFiniteNumber(candidate.duration_ms) || candidate.duration_ms <= 0) return "Manifest duration_ms must be a positive number";
	const durationMs = candidate.duration_ms;
	const vp = candidate.viewport;
	if (!vp || typeof vp !== "object" || !isFiniteNumber(vp.width) || !isFiniteNumber(vp.height) || vp.width <= 0 || vp.height <= 0) return "Manifest viewport requires positive width and height";
	const byId = /* @__PURE__ */ new Map();
	for (let i = 0; i < candidate.visuals.length; i++) {
		const item = candidate.visuals[i];
		if (!isPlainObject(item)) return `Visual[${i}] must be an object`;
		const v = item;
		if (!isNonEmptyString(v.id)) return `Visual[${i}] requires a non-empty string id`;
		if (byId.has(v.id)) return `Duplicate visual id "${v.id}"`;
		if (!isNonEmptyString(v.kind) || !VALID_VISUAL_KINDS.has(v.kind)) return `Visual "${v.id}" has unsupported kind "${String(v.kind)}"`;
		const intervalErr = validateInterval(`Visual "${v.id}"`, v.start_ms, v.end_ms);
		if (intervalErr) return intervalErr;
		const enterErr = validateTransition(`Visual "${v.id}" enter`, v.enter);
		if (enterErr) return enterErr;
		const exitErr = validateTransition(`Visual "${v.id}" exit`, v.exit);
		if (exitErr) return exitErr;
		const metaErr = validateMeta(`Visual "${v.id}"`, v.meta);
		if (metaErr) return metaErr;
		if (v.kind === "webvideo" && "soundtrack" in v && v.soundtrack !== void 0) return `Visual "${v.id}" must use "music" instead of "soundtrack"`;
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
			if (!isPlainObject(item)) return `Audio[${i}] must be an object`;
			const a = item;
			if (!isNonEmptyString(a.id)) return `Audio[${i}] requires a non-empty string id`;
			if (audioIds.has(a.id)) return `Duplicate audio id "${a.id}"`;
			audioIds.add(a.id);
			if (!isNonEmptyString(a.src)) return `Audio "${a.id}" requires a non-empty src`;
			const kind = a.kind === void 0 ? "speech" : a.kind;
			if (!isNonEmptyString(kind) || !VALID_AUDIO_KINDS.has(kind)) return `Audio "${a.id}" has unsupported kind "${String(a.kind)}"`;
			if (!isFiniteNumber(a.duration_ms) || a.duration_ms <= 0) return `Audio "${a.id}" requires duration_ms > 0`;
			if (a.loop !== void 0 && typeof a.loop !== "boolean") return `Audio "${a.id}" loop must be a boolean`;
			if (a.trim_start_ms !== void 0 && (!isFiniteNumber(a.trim_start_ms) || a.trim_start_ms < 0)) return `Audio "${a.id}" trim_start_ms must be >= 0`;
			if (a.volume !== void 0 && (!isFiniteNumber(a.volume) || a.volume < 0 || a.volume > 2)) return `Audio "${a.id}" volume must be in [0, 2]`;
			if (a.fade_in_ms !== void 0 && (!isFiniteNumber(a.fade_in_ms) || a.fade_in_ms < 0)) return `Audio "${a.id}" fade_in_ms must be >= 0`;
			if (a.fade_out_ms !== void 0 && (!isFiniteNumber(a.fade_out_ms) || a.fade_out_ms < 0)) return `Audio "${a.id}" fade_out_ms must be >= 0`;
			if (a.pan !== void 0 && (!isFiniteNumber(a.pan) || a.pan < -1 || a.pan > 1)) return `Audio "${a.id}" pan must be in [-1, 1]`;
			if (a.gain !== void 0) {
				if (!Array.isArray(a.gain) || a.gain.length === 0) return `Audio "${a.id}" gain must be a non-empty array`;
				for (let g = 0; g < a.gain.length; g++) {
					const kf = a.gain[g];
					if (!isPlainObject(kf) || !isFiniteNumber(kf.at_ms) || kf.at_ms < 0 || !isFiniteNumber(kf.value) || kf.value < 0 || kf.value > 2) return `Audio "${a.id}" gain[${g}] requires at_ms >= 0 and value in [0, 2]`;
				}
			}
			if (kind === "music") {
				const startMs = a.start_ms === void 0 ? 0 : a.start_ms;
				const endMs = a.end_ms === void 0 ? durationMs : a.end_ms;
				const intervalErr = validateInterval(`Audio "${a.id}"`, startMs, endMs);
				if (intervalErr) return intervalErr;
				if (endMs > durationMs) return `Audio "${a.id}" end_ms cannot exceed manifest duration_ms`;
				if (a.speaker !== void 0) return `Audio "${a.id}" speaker is not valid on kind "music"`;
				if (a.text !== void 0) return `Audio "${a.id}" text is not valid on kind "music"`;
				if (a.continue_on_pause !== void 0 && typeof a.continue_on_pause !== "boolean") return `Audio "${a.id}" continue_on_pause must be a boolean`;
				if (a.ducking !== void 0) {
					if (!isPlainObject(a.ducking)) return `Audio "${a.id}" ducking must be an object`;
					if (!isFiniteNumber(a.ducking.gain) || a.ducking.gain < 0 || a.ducking.gain > 1) return `Audio "${a.id}" ducking.gain must be in [0, 1]`;
					if (a.ducking.attack_ms !== void 0 && (!isFiniteNumber(a.ducking.attack_ms) || a.ducking.attack_ms < 0)) return `Audio "${a.id}" ducking.attack_ms must be >= 0`;
					if (a.ducking.release_ms !== void 0 && (!isFiniteNumber(a.ducking.release_ms) || a.ducking.release_ms < 0)) return `Audio "${a.id}" ducking.release_ms must be >= 0`;
				}
			} else {
				const intervalErr = validateInterval(`Audio "${a.id}"`, a.start_ms, a.end_ms);
				if (intervalErr) return intervalErr;
				if (a.ducking !== void 0) return `Audio "${a.id}" ducking is only valid on kind "music"`;
				if (a.continue_on_pause !== void 0) return `Audio "${a.id}" continue_on_pause is only valid on kind "music"`;
			}
		}
	}
	const chapterMap = /* @__PURE__ */ new Map();
	const snippetIds = /* @__PURE__ */ new Set();
	const linkIds = /* @__PURE__ */ new Set();
	if (candidate.chapters !== void 0) {
		if (!Array.isArray(candidate.chapters)) return "Manifest chapters must be an array";
		for (let i = 0; i < candidate.chapters.length; i++) {
			const item = candidate.chapters[i];
			if (!isPlainObject(item)) return `Chapter[${i}] must be an object`;
			const ch = item;
			if (!isNonEmptyString(ch.id)) return `Chapter[${i}] requires a non-empty string id`;
			if (chapterMap.has(ch.id)) return `Duplicate chapter id "${ch.id}"`;
			if (ch.index !== void 0 && (!Number.isInteger(ch.index) || ch.index < 0)) return `Chapter "${ch.id}" index must be an integer >= 0`;
			const intervalErr = validateInterval(`Chapter "${ch.id}"`, ch.start_ms, ch.end_ms);
			if (intervalErr) return intervalErr;
			if (ch.end_ms > durationMs) return `Chapter "${ch.id}" end_ms cannot exceed manifest duration_ms`;
			const metaErr = validateMeta(`Chapter "${ch.id}"`, ch.meta);
			if (metaErr) return metaErr;
			chapterMap.set(ch.id, {
				startMs: ch.start_ms,
				endMs: ch.end_ms
			});
			if (ch.snippets !== void 0) {
				if (!Array.isArray(ch.snippets)) return `Chapter "${ch.id}" snippets must be an array`;
				for (let s = 0; s < ch.snippets.length; s++) {
					const snip = ch.snippets[s];
					if (!isPlainObject(snip)) return `Chapter "${ch.id}" snippet[${s}] must be an object`;
					if (snip.id !== void 0) {
						if (!isNonEmptyString(snip.id)) return `Chapter "${ch.id}" snippet[${s}] id must be a non-empty string`;
						if (snippetIds.has(snip.id)) return `Duplicate snippet id "${snip.id}"`;
						snippetIds.add(snip.id);
					}
				}
			}
			if (ch.links !== void 0) {
				if (!Array.isArray(ch.links)) return `Chapter "${ch.id}" links must be an array`;
				for (let l = 0; l < ch.links.length; l++) {
					const link = ch.links[l];
					if (!isPlainObject(link)) return `Chapter "${ch.id}" link[${l}] must be an object`;
					if (link.id !== void 0) {
						if (!isNonEmptyString(link.id)) return `Chapter "${ch.id}" link[${l}] id must be a non-empty string`;
						if (linkIds.has(link.id)) return `Duplicate link id "${link.id}"`;
						linkIds.add(link.id);
					}
				}
			}
		}
	}
	const chapterIds = new Set(chapterMap.keys());
	if (candidate.cuts !== void 0) {
		if (!Array.isArray(candidate.cuts)) return "Manifest cuts must be an array";
		const cutIds = /* @__PURE__ */ new Set();
		for (let i = 0; i < candidate.cuts.length; i++) {
			const item = candidate.cuts[i];
			if (!isPlainObject(item)) return `Cut[${i}] must be an object`;
			const cut = item;
			if (!isNonEmptyString(cut.id)) return `Cut[${i}] requires a non-empty string id`;
			if (cutIds.has(cut.id)) return `Duplicate cut id "${cut.id}"`;
			cutIds.add(cut.id);
			if ("chapters" in cut && cut.chapters !== void 0) return `Cut "${cut.id}" must use "segments" instead of "chapters"`;
			if (!Array.isArray(cut.segments) || cut.segments.length === 0) return `Cut "${cut.id}" requires a non-empty segments array`;
			let prevEndMs;
			for (let s = 0; s < cut.segments.length; s++) {
				const seg = cut.segments[s];
				if (!isPlainObject(seg)) return `Cut "${cut.id}" segment[${s}] must be an object`;
				const hasChapter = seg.chapter !== void 0;
				const hasStart = seg.start_ms !== void 0;
				const hasEnd = seg.end_ms !== void 0;
				let startMs;
				let endMs;
				if (hasChapter && !hasStart && !hasEnd) {
					if (!isNonEmptyString(seg.chapter) || !chapterMap.has(seg.chapter)) return `Cut "${cut.id}" segment[${s}] references missing chapter "${String(seg.chapter)}"`;
					const ch = chapterMap.get(seg.chapter);
					startMs = ch.startMs;
					endMs = ch.endMs;
					if (endMs > durationMs) return `Cut "${cut.id}" segment[${s}] end_ms cannot exceed manifest duration_ms`;
				} else if (!hasChapter && hasStart && hasEnd) {
					const segErr = validateInterval(`Cut "${cut.id}" segment[${s}]`, seg.start_ms, seg.end_ms);
					if (segErr) return segErr;
					startMs = seg.start_ms;
					endMs = seg.end_ms;
					if (endMs > durationMs) return `Cut "${cut.id}" segment[${s}] end_ms cannot exceed manifest duration_ms`;
				} else return `Cut "${cut.id}" segment[${s}] must specify either chapter or both start_ms and end_ms`;
				if (prevEndMs !== void 0 && startMs < prevEndMs) return `Cut "${cut.id}" segment[${s}] must be strictly chronological and non-overlapping`;
				prevEndMs = endMs;
			}
		}
	}
	if (candidate.camera !== void 0) {
		if (!Array.isArray(candidate.camera)) return "Manifest camera must be an array";
		const cameraIds = /* @__PURE__ */ new Set();
		for (let i = 0; i < candidate.camera.length; i++) {
			const item = candidate.camera[i];
			if (!isPlainObject(item)) return `Camera[${i}] must be an object`;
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
			if (!isPlainObject(item)) return `Interaction[${i}] must be an object`;
			const inter = item;
			if (!isNonEmptyString(inter.id)) return `Interaction[${i}] requires a non-empty string id`;
			if (interIds.has(inter.id)) return `Duplicate interaction id "${inter.id}"`;
			interIds.add(inter.id);
			if (!isNonEmptyString(inter.kind) || !VALID_INTERACTION_KINDS.has(inter.kind)) return `Interaction "${inter.id}" has unsupported kind "${String(inter.kind)}"`;
			const intervalErr = validateInterval(`Interaction "${inter.id}"`, inter.start_ms, inter.end_ms);
			if (intervalErr) return intervalErr;
			const metaErr = validateMeta(`Interaction "${inter.id}"`, inter.meta);
			if (metaErr) return metaErr;
			if (inter.visual !== void 0 && (!isNonEmptyString(inter.visual) || !visualIds.has(inter.visual))) return `Interaction "${inter.id}" references missing visual "${String(inter.visual)}"`;
			if ("target" in inter && inter.target !== void 0) return `Interaction "${inter.id}" must use point or visual instead of target`;
			if (inter.point !== void 0) {
				if (!isPlainObject(inter.point) || !isFiniteNumber(inter.point.x) || !isFiniteNumber(inter.point.y) || inter.point.x < -1 || inter.point.x > 2 || inter.point.y < -1 || inter.point.y > 2) return `Interaction "${inter.id}" has invalid point coordinates`;
			}
			const hasSelector = inter.selector !== void 0;
			const hasText = inter.text !== void 0;
			const hasOccurrence = inter.occurrence !== void 0;
			if (inter.kind !== "hotspot") {
				if (hasSelector || hasText || hasOccurrence) return `Interaction "${inter.id}" (${inter.kind}) must not specify selector, text, or occurrence`;
			} else {
				if (hasSelector && !isNonEmptyString(inter.selector)) return `Interaction "${inter.id}" selector must be a non-empty string`;
				if (hasText && !isNonEmptyString(inter.text)) return `Interaction "${inter.id}" text must be a non-empty string`;
				if (hasOccurrence && (!isFiniteNumber(inter.occurrence) || !Number.isInteger(inter.occurrence) || inter.occurrence < 0)) return `Interaction "${inter.id}" occurrence must be a non-negative integer`;
				if (hasOccurrence && !hasSelector && !hasText) return `Interaction "${inter.id}" occurrence requires selector or text`;
				if (hasSelector || hasText) {
					if (inter.visual === void 0) return `Interaction "${inter.id}" selector/text requires visual`;
					if (inter.point !== void 0) return `Interaction "${inter.id}" must not combine point with selector/text`;
				}
			}
			if (inter.kind === "choice") {
				if (inter.action !== void 0) return `Interaction "${inter.id}" (choice) must not specify a top-level action`;
				if (!Array.isArray(inter.choices) || inter.choices.length === 0) return `Interaction "${inter.id}" (choice) requires a non-empty choices array`;
				const choiceIds = /* @__PURE__ */ new Set();
				for (let c = 0; c < inter.choices.length; c++) {
					const choice = inter.choices[c];
					if (!isPlainObject(choice)) return `Interaction "${inter.id}" choice[${c}] must be an object`;
					if (!isNonEmptyString(choice.label)) return `Interaction "${inter.id}" choice[${c}] requires a non-empty label`;
					if (choice.id !== void 0) {
						if (!isNonEmptyString(choice.id)) return `Interaction "${inter.id}" choice[${c}] id must be a non-empty string`;
						if (choiceIds.has(choice.id)) return `Interaction "${inter.id}" has duplicate choice id "${choice.id}"`;
						choiceIds.add(choice.id);
					}
					if (choice.chapter !== void 0 || choice.at_ms !== void 0 || choice.url !== void 0) return `Interaction "${inter.id}" choice[${c}] must use action instead of flat chapter/at_ms/url`;
					const actionErr = validateAction(`Interaction "${inter.id}" choice[${c}]`, choice.action, chapterIds, snippetIds, linkIds);
					if (actionErr) return actionErr;
				}
			} else {
				if (inter.choices !== void 0) return `Interaction "${inter.id}" (${inter.kind}) must not specify choices`;
				if (inter.action === void 0) return `Interaction "${inter.id}" (${inter.kind}) requires an action`;
				const actionErr = validateAction(`Interaction "${inter.id}"`, inter.action, chapterIds, snippetIds, linkIds);
				if (actionErr) return actionErr;
			}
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
	const watchUrl = options?.watchUrl?.trim() || void 0;
	const initialWatchRev = typeof options?.watchRevision === "number" ? options.watchRevision : 1;
	const manualMountAttr = watchUrl ? " data-manual-mount=\"true\"" : "";
	const scriptSrc = escapeHtml(options?.playerScriptUrl?.trim() || "./player.js");
	const scriptTag = watchUrl ? `<script type="module">
import { mountWebVideoPlayer } from ${JSON.stringify(options?.playerScriptUrl?.trim() || "./player.js")};
const root = document.getElementById('webvideo-root');
let ctrl = root ? await mountWebVideoPlayer(root) : undefined;
let banner;
function showError(msg) {
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'wv-watch-error';
    banner.setAttribute('role', 'alert');
    banner.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:9999;max-width:min(680px,calc(100vw - 24px));padding:10px 14px;border-radius:10px;background:#450a0a;color:#fecaca;border:1px solid #ef4444;box-shadow:0 12px 32px rgba(0,0,0,0.5);font:500 13px/1.45 system-ui,-apple-system,sans-serif;display:flex;align-items:flex-start;gap:10px';
    const text = document.createElement('span');
    text.className = 'wv-watch-error-text';
    text.style.cssText = 'flex:1;word-break:break-word';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Dismiss reload error');
    close.style.cssText = 'border:0;background:transparent;color:inherit;font-size:18px;line-height:1;cursor:pointer;padding:0 2px';
    close.addEventListener('click', () => { banner.hidden = true; banner.style.display = 'none'; });
    banner.append(text, close);
    document.body.appendChild(banner);
  }
  banner.querySelector('.wv-watch-error-text').textContent = 'Watch reload failed (keeping last working preview): ' + msg;
  banner.hidden = false;
  banner.style.display = 'flex';
}
function clearError() {
  if (banner) {
    banner.hidden = true;
    banner.style.display = 'none';
  }
}
let appliedRev = ${initialWatchRev};
let latestErrorRev = 0;
let reloading = false;
let queuedRev = null;
async function applyReload(rev) {
  if (reloading) { queuedRev = rev; return; }
  reloading = true;
  const revNum = Number(rev) || 0;
  try {
    if (!ctrl && root) {
      ctrl = await mountWebVideoPlayer(root);
    } else if (ctrl) {
      await ctrl.reload({ cacheBust: String(rev), preserveTime: true });
    }
    appliedRev = Math.max(appliedRev, revNum);
    if (revNum >= latestErrorRev) {
      latestErrorRev = 0;
      clearError();
    }
  } catch (err) {
    latestErrorRev = Math.max(latestErrorRev, revNum);
    showError(err instanceof Error ? err.message : String(err));
  } finally {
    reloading = false;
    if (queuedRev !== null) {
      const next = queuedRev;
      queuedRev = null;
      void applyReload(next);
    }
  }
}
let es = null;
function connectWatch() {
  if (es) { try { es.close(); } catch {} }
  es = new EventSource(${JSON.stringify(watchUrl)});
  es.addEventListener('state', ev => {
    try {
      const data = JSON.parse(ev.data);
      const rev = typeof data.revision === 'number' ? data.revision : 0;
      if (data.error) {
        latestErrorRev = Math.max(latestErrorRev, rev + 1);
        showError(data.error);
      } else {
        if (rev >= latestErrorRev) {
          latestErrorRev = 0;
          clearError();
        }
        if (rev > appliedRev) {
          void applyReload(rev);
        }
      }
    } catch { /* ignore */ }
  });
  es.addEventListener('reload', ev => {
    try {
      const data = JSON.parse(ev.data);
      void applyReload(data.revision ?? Date.now());
    } catch {
      void applyReload(Date.now());
    }
  });
  es.addEventListener('watch-error', ev => {
    try {
      const data = JSON.parse(ev.data);
      latestErrorRev = Math.max(latestErrorRev, Number(data.revision) || Date.now());
      showError(data.message || 'Invalid manifest');
    } catch {
      latestErrorRev = Date.now();
      showError('Invalid manifest');
    }
  });
}
connectWatch();
window.addEventListener('pagehide', () => {
  if (es) { es.close(); es = null; }
});
window.addEventListener('pageshow', ev => {
  if (ev.persisted || !es) connectWatch();
});
<\/script>` : `<script type="module" src="${scriptSrc}"><\/script>`;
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
<div id="webvideo-root" data-aspect="${ratio}"${bundleAttr}${proxyOriginAttr}${manualMountAttr}></div>
${scriptTag}
</body>
</html>
`;
}
// dist/motion.js
const SPRING_ZETA = .65;
const SPRING_OMEGA = 10;
const SPRING_OMEGA_D = SPRING_OMEGA * Math.sqrt(1 - SPRING_ZETA * SPRING_ZETA);
1 - Math.exp(-.65 * SPRING_OMEGA) * (Math.cos(SPRING_OMEGA_D) + SPRING_ZETA * SPRING_OMEGA / SPRING_OMEGA_D * Math.sin(SPRING_OMEGA_D));
function validateVisualParentGraph(visuals) {
	const byId = /* @__PURE__ */ new Map();
	for (const v of visuals) byId.set(v.id, v);
	for (const v of visuals) {
		if (!v.parent) continue;
		const childSpace = v.space ?? "stage";
		const visited = /* @__PURE__ */ new Set([v.id]);
		let curParentId = v.parent;
		while (curParentId) {
			if (visited.has(curParentId)) throw new Error(`Visual parent cycle detected involving "${v.id}"`);
			visited.add(curParentId);
			const parent = byId.get(curParentId);
			if (!parent) break;
			if ((parent.space ?? "stage") !== childSpace) throw new Error(`Visual "${v.id}" cannot parent to "${parent.id}" across different coordinate spaces`);
			curParentId = parent.parent;
		}
	}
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
async function sendLocalFileWithRange(req, res, filePath, cacheControl = "no-cache") {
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
		"Cache-Control": cacheControl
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
const WATCH_ENDPOINT = "/__webvideo_watch";
const WATCH_DEBOUNCE_MS = 120;
async function serveWebVideo(source, port, bindHost, ready, scripts, options) {
	const watchMode = Boolean(options?.watch);
	if (watchMode && source.kind === "remote") throw new Error("--watch only supports local WebVideo directories and manifests; remote HTTP(S) URLs cannot be watched for file changes");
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
	const validateLocalManifestTree = async (manifestPath, logicalRelPath, parsedManifest, rootDir, depth = 0, ancestors = /* @__PURE__ */ new Set(), visitedLocales = /* @__PURE__ */ new Set()) => {
		const canonicalPath = await realpath(manifestPath);
		const relFromRoot = relative(rootDir, canonicalPath);
		if (relFromRoot.startsWith("..") || isAbsolute(relFromRoot)) throw new Error(`Nested manifest "${manifestPath}" escapes the served directory`);
		if (ancestors.has(canonicalPath)) throw new Error(`Circular webvideo nesting detected: "${relFromRoot}"`);
		if (depth > 2) throw new Error(`Maximum webvideo nesting depth (2) exceeded`);
		const nextAncestors = new Set(ancestors);
		nextAncestors.add(canonicalPath);
		const parentUrl = new URL(logicalRelPath.split(/[/\\]/).map((seg) => encodeURIComponent(seg)).join("/"), "http://webvideo.local/");
		const resolveLocalRef = (ref, baseUrl) => {
			if (/^https?:\/\//i.test(ref)) return void 0;
			let resolvedUrl;
			try {
				resolvedUrl = new URL(ref, baseUrl);
			} catch {
				throw new Error(`Invalid nested manifest URL "${ref}"`);
			}
			if (resolvedUrl.origin !== "http://webvideo.local") return void 0;
			let decodedRel;
			try {
				decodedRel = resolvedUrl.pathname.replace(/^\/+/, "").split("/").map((seg) => decodeURIComponent(seg)).join("/");
			} catch {
				throw new Error(`Invalid percent-encoding in nested manifest URL "${ref}"`);
			}
			const filePath = resolve(rootDir, decodedRel);
			const relPath = relative(rootDir, filePath);
			if (relPath.startsWith("..") || isAbsolute(relPath)) return void 0;
			return {
				filePath,
				relPath: decodedRel
			};
		};
		const readAndValidateChild = async (filePath, relPath) => {
			const realTarget = await realpath(filePath);
			const relReal = relative(rootDir, realTarget);
			if (relReal.startsWith("..") || isAbsolute(relReal)) throw new Error(`Nested manifest "${relPath}" escapes the served directory`);
			const childText = await readFile(realTarget, "utf8");
			let childParsed;
			try {
				childParsed = JSON.parse(childText);
			} catch {
				throw new Error(`Invalid JSON in nested manifest ${relPath}`);
			}
			const childErr = validateWebVideoManifest(childParsed);
			if (childErr || !isWebVideoManifest(childParsed)) throw new Error(`Invalid nested manifest ${relPath}: ${childErr ?? "failed validation"}`);
			validateVisualParentGraph(childParsed.visuals);
			return childParsed;
		};
		for (const v of parsedManifest.visuals) {
			if (v.kind !== "webvideo") continue;
			const childRef = resolveLocalRef(v.src, parentUrl);
			if (!childRef) continue;
			let targetPath = childRef.filePath;
			let targetRel = childRef.relPath;
			let childManifest = await readAndValidateChild(targetPath, targetRel);
			if (v.lang && childManifest.locales && v.lang.toLowerCase() !== (childManifest.lang ?? "").toLowerCase()) {
				const loc = childManifest.locales.find((l) => l.lang.toLowerCase() === v.lang.toLowerCase());
				if (loc) {
					const childBaseUrl = new URL(targetRel.split(/[/\\]/).map((seg) => encodeURIComponent(seg)).join("/"), "http://webvideo.local/");
					const locRef = resolveLocalRef(loc.src, childBaseUrl);
					if (locRef) {
						targetPath = locRef.filePath;
						targetRel = locRef.relPath;
						childManifest = await readAndValidateChild(targetPath, targetRel);
					}
				}
			}
			await validateLocalManifestTree(targetPath, targetRel, childManifest, rootDir, depth + 1, nextAncestors, null);
		}
		if (visitedLocales && parsedManifest.locales) {
			visitedLocales.add(canonicalPath);
			for (const loc of parsedManifest.locales) {
				const locRef = resolveLocalRef(loc.src, parentUrl);
				if (!locRef) continue;
				const locCanonical = await realpath(locRef.filePath);
				if (visitedLocales.has(locCanonical)) continue;
				visitedLocales.add(locCanonical);
				const locManifest = await readAndValidateChild(locRef.filePath, locRef.relPath);
				await validateLocalManifestTree(locRef.filePath, locRef.relPath, locManifest, rootDir, 0, /* @__PURE__ */ new Set(), visitedLocales);
			}
		}
	};
	let watchRevision = 1;
	let lastWatchError;
	const parseAndBuildHtml = (rawText, rev) => {
		let parsed;
		try {
			parsed = JSON.parse(rawText);
		} catch {
			throw new Error(`Invalid JSON in ${manifestName}`);
		}
		const validationError = validateWebVideoManifest(parsed);
		if (validationError || !isWebVideoManifest(parsed)) throw new Error(`Invalid WebVideo 1.0 manifest: ${validationError ?? "failed validation"}`);
		validateVisualParentGraph(parsed.visuals);
		const viewport = {
			width: Number(parsed.viewport.width) || defaultViewport.width,
			height: Number(parsed.viewport.height) || defaultViewport.height
		};
		return {
			html: buildWebVideoPlayerHtml(parsed.title?.trim() || "WebVideo", viewport, {
				bundleUrl: `./${manifestName}`,
				proxyOrigin: effectiveBaseUrl?.origin,
				watchUrl: watchMode ? WATCH_ENDPOINT : void 0,
				watchRevision: watchMode ? rev : void 0,
				lang: parsed.lang,
				offline: true
			}),
			viewport,
			manifest: parsed
		};
	};
	const initial = parseAndBuildHtml(text, watchRevision);
	let playerHtml = initial.html;
	const { player: playerJs, embed: embedJs } = scripts(initial.viewport);
	const controller = new AbortController();
	const stop = () => controller.abort();
	const sseClients = /* @__PURE__ */ new Set();
	let watcher;
	let watchDebounceTimer;
	let sseKeepaliveTimer;
	const broadcastSse = (event, payload) => {
		const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
		for (const client of sseClients) if (!client.writableEnded && !client.destroyed) try {
			client.write(frame);
		} catch {
			sseClients.delete(client);
		}
		else sseClients.delete(client);
	};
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
			if (watchMode && wirePathname === WATCH_ENDPOINT) {
				if (isHead) {
					res.writeHead(200, {
						"Content-Type": "text/event-stream; charset=utf-8",
						"Cache-Control": "no-store"
					});
					res.end();
					return;
				}
				res.writeHead(200, {
					"Content-Type": "text/event-stream; charset=utf-8",
					"Cache-Control": "no-store",
					Connection: "keep-alive"
				});
				res.write(`event: state\ndata: ${JSON.stringify({
					revision: watchRevision,
					error: lastWatchError ?? null
				})}\n\n`);
				sseClients.add(res);
				req.once("close", () => sseClients.delete(res));
				return;
			}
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
				await sendLocalFileWithRange(req, res, canonicalTarget, watchMode ? "no-store" : "no-cache");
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
	const cleanupWatchResources = () => {
		if (watchDebounceTimer !== void 0) {
			clearTimeout(watchDebounceTimer);
			watchDebounceTimer = void 0;
		}
		if (sseKeepaliveTimer !== void 0) {
			clearInterval(sseKeepaliveTimer);
			sseKeepaliveTimer = void 0;
		}
		if (watcher) {
			try {
				watcher.close();
			} catch {}
			watcher = void 0;
		}
		for (const client of sseClients) try {
			client.end();
		} catch {}
		sseClients.clear();
	};
	process.once("SIGINT", stop);
	process.once("SIGTERM", stop);
	if (options?.signal) {
		if (options.signal.aborted) controller.abort();
		else options.signal.addEventListener("abort", stop, { once: true });
	}
	try {
		const rawBindHost = bindHost.startsWith("[") && bindHost.endsWith("]") ? bindHost.slice(1, -1) : bindHost;
		await new Promise((resolveListen, rejectListen) => {
			server.once("error", rejectListen);
			server.listen(port, rawBindHost, () => {
				server.off("error", rejectListen);
				resolveListen();
			});
		});
		if (watchMode && source.kind === "local" && canonicalRoot) {
			let watchCheckSeq = 0;
			const triggerReloadCheck = async () => {
				if (controller.signal.aborted) return;
				const mySeq = ++watchCheckSeq;
				const nextRev = watchRevision + 1;
				try {
					const nextText = await readFile(source.bundlePath, "utf8");
					if (controller.signal.aborted || mySeq !== watchCheckSeq) return;
					const next = parseAndBuildHtml(nextText, nextRev);
					await validateLocalManifestTree(source.bundlePath, manifestName, next.manifest, canonicalRoot);
					if (controller.signal.aborted || mySeq !== watchCheckSeq) return;
					watchRevision = nextRev;
					lastWatchError = void 0;
					playerHtml = next.html;
					broadcastSse("reload", { revision: watchRevision });
				} catch (err) {
					if (controller.signal.aborted || mySeq !== watchCheckSeq) return;
					const message = err instanceof Error ? err.message : String(err);
					lastWatchError = message;
					options?.onWatchError?.(message);
					broadcastSse("watch-error", {
						revision: nextRev,
						message
					});
				}
			};
			const scheduleReload = (filename) => {
				if (controller.signal.aborted) return;
				if (filename) {
					const relStr = typeof filename === "string" ? filename : filename.toString("utf8");
					const candidate = resolve(canonicalRoot, relStr);
					const rel = relative(canonicalRoot, candidate);
					if (rel.startsWith("..") || isAbsolute(rel)) return;
				}
				watchCheckSeq++;
				if (watchDebounceTimer !== void 0) clearTimeout(watchDebounceTimer);
				watchDebounceTimer = setTimeout(() => {
					watchDebounceTimer = void 0;
					triggerReloadCheck();
				}, WATCH_DEBOUNCE_MS);
				watchDebounceTimer.unref();
			};
			watcher = watch(canonicalRoot, { recursive: true }, (_eventType, filename) => {
				scheduleReload(filename);
			});
			watcher.on("error", (err) => {
				options?.onWatchError?.(`File watcher error: ${err.message}`);
			});
			sseKeepaliveTimer = setInterval(() => {
				for (const client of sseClients) if (!client.writableEnded && !client.destroyed) try {
					client.write(": ping\n\n");
				} catch {
					sseClients.delete(client);
				}
				else sseClients.delete(client);
			}, 25e3);
			sseKeepaliveTimer.unref();
		}
		const address = server.address();
		const actualPort = typeof address === "object" && address ? address.port : port;
		ready(`http://${rawBindHost.includes(":") ? `[${rawBindHost}]` : rawBindHost}:${actualPort}/`);
		await new Promise((resolveDone) => {
			const shutdown = () => {
				cleanupWatchResources();
				server.closeAllConnections?.();
				server.close(() => resolveDone());
			};
			if (controller.signal.aborted) shutdown();
			else controller.signal.addEventListener("abort", shutdown, { once: true });
		});
	} finally {
		cleanupWatchResources();
		process.off("SIGINT", stop);
		process.off("SIGTERM", stop);
		options?.signal?.removeEventListener("abort", stop);
		if (server.listening) {
			server.closeAllConnections?.();
			await new Promise((resolveClose) => server.close(() => resolveClose()));
		}
	}
}
// dist/play.js
const PLAY_CLI_USAGE = [
	"Usage: webvideo-play [directory | webvideo.json | https://host/video/webvideo.json] [options]",
	"",
	"Options:",
	"  --host <address>   Bind address (default: 127.0.0.1; use 0.0.0.0 for LAN)",
	"  --port <number>    Port to listen on (0 for an available port, default: 0)",
	"  --watch            Watch local files and hot-reload at the current playback position",
	"  --open             Open the preview in the default browser",
	"  --no-open          Print the preview URL without opening a browser",
	"  -h, --help         Show this help message"
].join("\n");
async function runPlayCli(argv, deps = {}) {
	const log = deps.log ?? ((line) => console.log(line));
	const warn = deps.warn ?? ((line) => console.error(line));
	const serve = deps.serve ?? serveWebVideo;
	const openBrowser = deps.openBrowser ?? ((url) => openBrowserUrl(url, deps.platform ?? process.platform));
	const loadScripts = deps.loadScripts ?? (() => ({
		player: readFileSync(new URL("./player.js", import.meta.url), "utf8"),
		embed: readFileSync(new URL("./embed.js", import.meta.url), "utf8")
	}));
	const { values, positionals } = parseArgs({
		args: argv,
		options: {
			host: {
				type: "string",
				default: "127.0.0.1"
			},
			port: {
				type: "string",
				default: "0"
			},
			watch: {
				type: "boolean",
				default: false
			},
			open: {
				type: "boolean",
				default: false
			},
			"no-open": {
				type: "boolean",
				default: false
			},
			help: {
				type: "boolean",
				short: "h",
				default: false
			}
		},
		allowPositionals: true
	});
	if (values.help) {
		log(PLAY_CLI_USAGE);
		return;
	}
	if (positionals.length > 1) throw new Error(PLAY_CLI_USAGE);
	const willOpen = shouldAutoOpen({
		open: values.open,
		noOpen: values["no-open"],
		env: deps.env,
		stdoutIsTTY: deps.stdoutIsTTY,
		platform: deps.platform
	});
	const host = values.host.trim();
	if (!host) throw new Error("--host requires an address");
	const port = Number(values.port);
	if (!/^\d+$/.test(values.port) || port > 65535) throw new Error("--port must be between 0 and 65535");
	const [target = "."] = positionals;
	const remote = /^https?:\/\//i.test(target);
	if (values.watch && remote) throw new Error("--watch only supports local WebVideo directories and manifests; remote HTTP(S) URLs cannot be watched for file changes");
	const source = remote ? normalizeRemoteWebVideoUrl(target) : localWebVideo(target);
	if (!source) throw new Error(`No webvideo.json found at ${target}`);
	const query = remote ? new URL(target).search : "";
	await serve(remote ? {
		kind: "remote",
		...source
	} : {
		kind: "local",
		...source
	}, port, host, (boundUrl) => {
		const fullBoundUrl = `${boundUrl}${query}`;
		const { openUrl, isWildcard } = resolveBrowserOpenUrl(fullBoundUrl);
		const watchNote = values.watch ? " Watching local files for changes." : "";
		if (isWildcard) log(`Open ${openUrl} (bound to ${fullBoundUrl} for LAN access) to play.${watchNote} Press Ctrl+C to stop.`);
		else log(`Open ${fullBoundUrl} to play.${watchNote} Press Ctrl+C to stop.`);
		if (willOpen) openBrowser(openUrl).then((res) => {
			if (!res.opened) {
				const detail = res.reason ? ` (${res.reason})` : "";
				warn(`Could not open browser automatically${detail}. Open ${openUrl} manually.`);
			}
		});
	}, () => loadScripts(), {
		watch: values.watch,
		signal: deps.signal,
		onWatchError: (message) => warn(`Watch reload error: ${message}`)
	});
}
// dist/cli.js
runPlayCli(process.argv.slice(2)).catch((error) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
});
export {};
