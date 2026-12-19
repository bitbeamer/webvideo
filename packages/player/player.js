// dist/contracts.js
function isFiniteNumber(value) {
	return typeof value === "number" && Number.isFinite(value);
}
function isNonEmptyString(value) {
	return typeof value === "string" && value.length > 0;
}
function isNormalizedBox$1(value) {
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
	if (hasBox && !isNormalizedBox$1(t.box)) return false;
	if (hasBoxes && (!Array.isArray(t.boxes) || t.boxes.length === 0 || !t.boxes.every(isNormalizedBox$1))) return false;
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
function isPlainObject$1(value) {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function validateMeta(label, value) {
	if (value === void 0) return null;
	if (!isPlainObject$1(value)) return `${label} meta must be an object`;
	return null;
}
function validateTransition(label, value) {
	if (value === void 0) return null;
	if (!isPlainObject$1(value)) return `${label} must be an object`;
	if ("type" in value && value.type !== void 0) return `${label} must use "kind" instead of "type"`;
	if (!isNonEmptyString(value.kind) || !VALID_TRANSITION_KINDS.has(value.kind)) return `${label} has unsupported kind "${String(value.kind)}"`;
	if (!isFiniteNumber(value.duration_ms) || value.duration_ms < 0) return `${label} requires duration_ms >= 0`;
	return null;
}
function validateAction(label, value, chapterIds, snippetIds, linkIds) {
	if (!isPlainObject$1(value)) return `${label} action must be an object`;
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
	if (!isPlainObject$1(value)) return "Manifest must be a JSON object";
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
		if (!isPlainObject$1(item)) return `Visual[${i}] must be an object`;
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
			if (!isPlainObject$1(item)) return `Audio[${i}] must be an object`;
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
					if (!isPlainObject$1(kf) || !isFiniteNumber(kf.at_ms) || kf.at_ms < 0 || !isFiniteNumber(kf.value) || kf.value < 0 || kf.value > 2) return `Audio "${a.id}" gain[${g}] requires at_ms >= 0 and value in [0, 2]`;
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
					if (!isPlainObject$1(a.ducking)) return `Audio "${a.id}" ducking must be an object`;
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
			if (!isPlainObject$1(item)) return `Chapter[${i}] must be an object`;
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
					if (!isPlainObject$1(snip)) return `Chapter "${ch.id}" snippet[${s}] must be an object`;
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
					if (!isPlainObject$1(link)) return `Chapter "${ch.id}" link[${l}] must be an object`;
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
			if (!isPlainObject$1(item)) return `Cut[${i}] must be an object`;
			const cut = item;
			if (!isNonEmptyString(cut.id)) return `Cut[${i}] requires a non-empty string id`;
			if (cutIds.has(cut.id)) return `Duplicate cut id "${cut.id}"`;
			cutIds.add(cut.id);
			if ("chapters" in cut && cut.chapters !== void 0) return `Cut "${cut.id}" must use "segments" instead of "chapters"`;
			if (!Array.isArray(cut.segments) || cut.segments.length === 0) return `Cut "${cut.id}" requires a non-empty segments array`;
			let prevEndMs;
			for (let s = 0; s < cut.segments.length; s++) {
				const seg = cut.segments[s];
				if (!isPlainObject$1(seg)) return `Cut "${cut.id}" segment[${s}] must be an object`;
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
			if (!isPlainObject$1(item)) return `Camera[${i}] must be an object`;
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
			if (!isPlainObject$1(item)) return `Interaction[${i}] must be an object`;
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
				if (!isPlainObject$1(inter.point) || !isFiniteNumber(inter.point.x) || !isFiniteNumber(inter.point.y) || inter.point.x < -1 || inter.point.x > 2 || inter.point.y < -1 || inter.point.y > 2) return `Interaction "${inter.id}" has invalid point coordinates`;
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
					if (!isPlainObject$1(choice)) return `Interaction "${inter.id}" choice[${c}] must be an object`;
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
// dist/motion.js
const FULL_STAGE_BOX = {
	x: 0,
	y: 0,
	width: 1,
	height: 1
};
function clamp(value, min, max) {
	return Math.max(min, Math.min(max, value));
}
function lerp(a, b, t) {
	return a + (b - a) * t;
}
function solveCubicBezier(x, tuple) {
	if (x <= 0) return 0;
	if (x >= 1) return 1;
	const [x1, y1, x2, y2] = tuple;
	if (x1 === y1 && x2 === y2) return x;
	const cx = 3 * x1;
	const bx = 3 * (x2 - x1) - cx;
	const ax = 1 - cx - bx;
	const cy = 3 * y1;
	const by = 3 * (y2 - y1) - cy;
	const ay = 1 - cy - by;
	const sampleX = (u) => ((ax * u + bx) * u + cx) * u;
	const sampleDerivX = (u) => (3 * ax * u + 2 * bx) * u + cx;
	const sampleY = (u) => ((ay * u + by) * u + cy) * u;
	let u = x;
	for (let i = 0; i < 8; i++) {
		const err = sampleX(u) - x;
		if (Math.abs(err) < 1e-6) return sampleY(u);
		const d = sampleDerivX(u);
		if (Math.abs(d) < 1e-6) break;
		const next = u - err / d;
		if (next < 0 || next > 1) break;
		u = next;
	}
	let lo = 0;
	let hi = 1;
	u = x;
	for (let i = 0; i < 20; i++) {
		const err = sampleX(u) - x;
		if (Math.abs(err) < 1e-6) break;
		if (err < 0) lo = u;
		else hi = u;
		u = .5 * (lo + hi);
	}
	return sampleY(u);
}
const SPRING_ZETA = .65;
const SPRING_OMEGA = 10;
const SPRING_OMEGA_D = SPRING_OMEGA * Math.sqrt(1 - SPRING_ZETA * SPRING_ZETA);
const SPRING_END_RAW = 1 - Math.exp(-.65 * SPRING_OMEGA) * (Math.cos(SPRING_OMEGA_D) + SPRING_ZETA * SPRING_OMEGA / SPRING_OMEGA_D * Math.sin(SPRING_OMEGA_D));
function evaluateSpring(x) {
	if (x <= 0) return 0;
	if (x >= 1) return 1;
	return (1 - Math.exp(-.65 * SPRING_OMEGA * x) * (Math.cos(SPRING_OMEGA_D * x) + SPRING_ZETA * SPRING_OMEGA / SPRING_OMEGA_D * Math.sin(SPRING_OMEGA_D * x))) / SPRING_END_RAW;
}
function applyEasing(t, easing = "linear") {
	const x = clamp(t, 0, 1);
	if (Array.isArray(easing)) return solveCubicBezier(x, easing);
	switch (easing) {
		case "ease-in": return x * x * x;
		case "ease-out": {
			const inv = 1 - x;
			return 1 - inv * inv * inv;
		}
		case "ease-in-out": return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
		case "spring": return evaluateSpring(x);
		default: return x;
	}
}
function catmullRom(p0, p1, p2, p3, t) {
	const t2 = t * t;
	const t3 = t2 * t;
	return .5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
const TRANSITION_BLUR_PX = 16;
/** Binary search: largest index i in [0, len-1] with getTime(items[i]) <= targetMs, or -1 if none. */
function findLastAtOrBefore(items, targetMs, getTime) {
	let lo = 0;
	let hi = items.length - 1;
	let ans = -1;
	while (lo <= hi) {
		const mid = lo + hi >>> 1;
		if (getTime(items[mid]) <= targetMs) {
			ans = mid;
			lo = mid + 1;
		} else hi = mid - 1;
	}
	return ans;
}
function lerpBox(a, b, t) {
	return {
		x: lerp(a.x, b.x, t),
		y: lerp(a.y, b.y, t),
		width: lerp(a.width, b.width, t),
		height: lerp(a.height, b.height, t)
	};
}
function resolveKeyframes(layer) {
	const baseBox = layer.box ?? FULL_STAGE_BOX;
	const baseCrop = layer.crop;
	const baseRadius = layer.radius ?? 0;
	const baseOpacity = layer.opacity ?? 1;
	const baseBlur = layer.filter?.blur ?? 0;
	const raw = layer.motion?.keyframes;
	if (!raw || raw.length === 0) return [];
	const sorted = [...raw].sort((a, b) => a.at_ms - b.at_ms);
	let curBox = { ...baseBox };
	let curCrop = baseCrop ? { ...baseCrop } : void 0;
	let curRadius = baseRadius;
	let curOpacity = baseOpacity;
	let curScale = 1;
	let curRot = 0;
	let curBlur = baseBlur;
	return sorted.map((kf) => {
		if (kf.box) curBox = { ...kf.box };
		else if (kf.x !== void 0 || kf.y !== void 0) curBox = {
			...curBox,
			x: kf.x ?? curBox.x,
			y: kf.y ?? curBox.y
		};
		if (kf.crop) curCrop = { ...kf.crop };
		if (kf.radius !== void 0) curRadius = kf.radius;
		if (kf.opacity !== void 0) curOpacity = kf.opacity;
		if (kf.scale !== void 0) curScale = kf.scale;
		if (kf.rotation_deg !== void 0) curRot = kf.rotation_deg;
		if (kf.blur !== void 0) curBlur = kf.blur;
		return {
			at_ms: kf.at_ms,
			box: { ...curBox },
			crop: curCrop ? { ...curCrop } : void 0,
			radius: curRadius,
			opacity: curOpacity,
			scale: curScale,
			rotationDeg: curRot,
			blur: curBlur,
			easing: kf.easing ?? "linear"
		};
	});
}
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
function evaluateOwnVisualStateWithKeyframes(layer, elapsedMs, kfs) {
	let box = { ...layer.box ?? FULL_STAGE_BOX };
	let crop = layer.crop ? { ...layer.crop } : void 0;
	let radius = layer.radius ?? 0;
	let opacity = layer.opacity ?? 1;
	let scale = 1;
	let rotationDeg = 0;
	let blur = layer.filter?.blur ?? 0;
	if (kfs.length > 0) {
		if (elapsedMs <= kfs[0].at_ms) {
			const k = kfs[0];
			box = { ...k.box };
			crop = k.crop ? { ...k.crop } : void 0;
			radius = k.radius;
			opacity = k.opacity;
			scale = k.scale;
			rotationDeg = k.rotationDeg;
			blur = k.blur;
		} else if (elapsedMs >= kfs[kfs.length - 1].at_ms) {
			const k = kfs[kfs.length - 1];
			box = { ...k.box };
			crop = k.crop ? { ...k.crop } : void 0;
			radius = k.radius;
			opacity = k.opacity;
			scale = k.scale;
			rotationDeg = k.rotationDeg;
			blur = k.blur;
		} else {
			const i = Math.max(0, Math.min(kfs.length - 2, findLastAtOrBefore(kfs, elapsedMs, (k) => k.at_ms)));
			const k1 = kfs[i];
			const k2 = kfs[i + 1];
			const span = Math.max(1, k2.at_ms - k1.at_ms);
			const t = applyEasing(clamp((elapsedMs - k1.at_ms) / span, 0, 1), k2.easing);
			if (layer.motion?.interpolation === "smooth" && kfs.length >= 3) {
				const k0 = kfs[Math.max(0, i - 1)];
				const k3 = kfs[Math.min(kfs.length - 1, i + 2)];
				box = {
					x: catmullRom(k0.box.x, k1.box.x, k2.box.x, k3.box.x, t),
					y: catmullRom(k0.box.y, k1.box.y, k2.box.y, k3.box.y, t),
					width: lerp(k1.box.width, k2.box.width, t),
					height: lerp(k1.box.height, k2.box.height, t)
				};
			} else box = lerpBox(k1.box, k2.box, t);
			if (k1.crop && k2.crop) crop = lerpBox(k1.crop, k2.crop, t);
			else if (k1.crop || k2.crop) crop = lerpBox(k1.crop ?? FULL_STAGE_BOX, k2.crop ?? FULL_STAGE_BOX, t);
			radius = lerp(k1.radius, k2.radius, t);
			opacity = lerp(k1.opacity, k2.opacity, t);
			scale = lerp(k1.scale, k2.scale, t);
			rotationDeg = lerp(k1.rotationDeg, k2.rotationDeg, t);
			blur = lerp(k1.blur, k2.blur, t);
		}
	}
	let offsetX = 0;
	let offsetY = 0;
	let clipTop = 0;
	let clipRight = 0;
	let clipBottom = 0;
	let clipLeft = 0;
	if (layer.enter && layer.enter.duration_ms > 0) {
		const enterElapsed = elapsedMs - layer.start_ms;
		if (enterElapsed >= 0 && enterElapsed < layer.enter.duration_ms) {
			const p = applyEasing(enterElapsed / layer.enter.duration_ms, layer.enter.easing ?? "ease-out");
			const cp = clamp(p, 0, 1);
			switch (layer.enter.kind) {
				case "fade":
					opacity *= cp;
					break;
				case "scale":
					opacity *= cp;
					scale *= lerp(.92, 1, p);
					break;
				case "slide-up":
					opacity *= cp;
					offsetY += lerp(.06, 0, p);
					break;
				case "slide-down":
					opacity *= cp;
					offsetY -= lerp(.06, 0, p);
					break;
				case "slide-left":
					opacity *= cp;
					offsetX += lerp(.06, 0, p);
					break;
				case "slide-right":
					opacity *= cp;
					offsetX -= lerp(.06, 0, p);
					break;
				case "wipe-right":
					clipRight = Math.max(clipRight, 1 - cp);
					break;
				case "wipe-left":
					clipLeft = Math.max(clipLeft, 1 - cp);
					break;
				case "wipe-down":
					clipBottom = Math.max(clipBottom, 1 - cp);
					break;
				case "wipe-up":
					clipTop = Math.max(clipTop, 1 - cp);
					break;
				case "blur":
					opacity *= cp;
					blur += lerp(TRANSITION_BLUR_PX, 0, cp);
			}
		}
	}
	if (layer.exit && layer.exit.duration_ms > 0) {
		const exitRemaining = layer.end_ms - elapsedMs;
		if (exitRemaining >= 0 && exitRemaining < layer.exit.duration_ms) {
			const p = applyEasing(exitRemaining / layer.exit.duration_ms, layer.exit.easing ?? "ease-in");
			const cp = clamp(p, 0, 1);
			switch (layer.exit.kind) {
				case "fade":
					opacity *= cp;
					break;
				case "scale":
					opacity *= cp;
					scale *= lerp(.92, 1, p);
					break;
				case "slide-up":
					opacity *= cp;
					offsetY -= lerp(.06, 0, p);
					break;
				case "slide-down":
					opacity *= cp;
					offsetY += lerp(.06, 0, p);
					break;
				case "slide-left":
					opacity *= cp;
					offsetX -= lerp(.06, 0, p);
					break;
				case "slide-right":
					opacity *= cp;
					offsetX += lerp(.06, 0, p);
					break;
				case "wipe-right":
					clipLeft = Math.max(clipLeft, 1 - cp);
					break;
				case "wipe-left":
					clipRight = Math.max(clipRight, 1 - cp);
					break;
				case "wipe-down":
					clipTop = Math.max(clipTop, 1 - cp);
					break;
				case "wipe-up":
					clipBottom = Math.max(clipBottom, 1 - cp);
					break;
				case "blur":
					opacity *= cp;
					blur += lerp(TRANSITION_BLUR_PX, 0, cp);
			}
		}
	}
	const hasClip = clipTop > 0 || clipRight > 0 || clipBottom > 0 || clipLeft > 0;
	return {
		box: {
			x: box.x,
			y: box.y,
			width: Math.max(.001, box.width),
			height: Math.max(.001, box.height)
		},
		crop: crop ? {
			x: crop.x,
			y: crop.y,
			width: Math.max(.001, crop.width),
			height: Math.max(.001, crop.height)
		} : void 0,
		radius: clamp(radius, 0, .5),
		opacity: clamp(opacity, 0, 1),
		scale: Math.max(.001, scale),
		rotationDeg,
		offsetX,
		offsetY,
		blur: Math.max(0, blur),
		...hasClip ? { clipInset: {
			top: clipTop,
			right: clipRight,
			bottom: clipBottom,
			left: clipLeft
		} } : {}
	};
}
function evaluateOwnVisualState(layer, elapsedMs) {
	return evaluateOwnVisualStateWithKeyframes(layer, elapsedMs, resolveKeyframes(layer));
}
function evaluateWithParentChain(layer, elapsedMs, byId, visited, aspect, getKeyframes) {
	const kfs = getKeyframes?.(layer.id);
	const own = kfs ? evaluateOwnVisualStateWithKeyframes(layer, elapsedMs, kfs) : evaluateOwnVisualState(layer, elapsedMs);
	if (!layer.parent) return own;
	if (visited.has(layer.parent)) throw new Error(`Visual parent cycle detected involving "${layer.id}"`);
	const parent = byId.get(layer.parent);
	if (!parent) return own;
	if ((parent.space ?? "stage") !== (layer.space ?? "stage")) throw new Error(`Visual "${layer.id}" cannot parent to "${parent.id}" across different coordinate spaces`);
	visited.add(layer.parent);
	const pState = evaluateWithParentChain(parent, elapsedMs, byId, visited, aspect, getKeyframes);
	const pBase = parent.box ?? FULL_STAGE_BOX;
	const pBaseCx = pBase.x + pBase.width / 2;
	const pBaseCy = pBase.y + pBase.height / 2;
	const pCurCx = pState.box.x + pState.offsetX + pState.box.width / 2;
	const pCurCy = pState.box.y + pState.offsetY + pState.box.height / 2;
	const cCx = own.box.x + own.offsetX + own.box.width / 2;
	const cCy = own.box.y + own.offsetY + own.box.height / 2;
	const safeAspect = aspect > 0 ? aspect : 1;
	const rx = (cCx - pBaseCx) * pState.scale * safeAspect;
	const ry = (cCy - pBaseCy) * pState.scale;
	const rad = pState.rotationDeg * Math.PI / 180;
	const cos = Math.cos(rad);
	const sin = Math.sin(rad);
	const newCx = pCurCx + (rx * cos - ry * sin) / safeAspect;
	const newCy = pCurCy + (rx * sin + ry * cos);
	return {
		...own,
		offsetX: own.offsetX + (newCx - cCx),
		offsetY: own.offsetY + (newCy - cCy),
		scale: own.scale * pState.scale,
		rotationDeg: own.rotationDeg + pState.rotationDeg
	};
}
function evaluateVisualState(layer, elapsedMs, allVisuals, aspect = 1, getKeyframes) {
	if (!layer.parent || !allVisuals) {
		const kfs = getKeyframes?.(layer.id);
		return kfs ? evaluateOwnVisualStateWithKeyframes(layer, elapsedMs, kfs) : evaluateOwnVisualState(layer, elapsedMs);
	}
	return evaluateWithParentChain(layer, elapsedMs, allVisuals instanceof Map ? allVisuals : new Map(allVisuals.map((v) => [v.id, v])), /* @__PURE__ */ new Set([layer.id]), aspect, getKeyframes);
}
function formatMaskCss(mask, resolveSrc = (src) => src) {
	if (!mask) return "";
	if (mask.kind === "svg") return `url("${resolveSrc(mask.src).replace(/"/g, "\\\"")}")`;
	if (mask.kind === "radial") {
		const cx = clamp(mask.cx ?? .5, 0, 1) * 100;
		const cy = clamp(mask.cy ?? .5, 0, 1) * 100;
		const inner = clamp(mask.inner ?? .4, 0, 2) * 100;
		const outer = clamp(mask.outer ?? .7, 0, 2) * 100;
		const [a, b] = mask.invert ? ["transparent", "#000"] : ["#000", "transparent"];
		return `radial-gradient(circle at ${cx}% ${cy}%, ${a} ${inner}%, ${b} ${outer}%)`;
	}
	const angle = mask.angle_deg ?? 180;
	const start = clamp(mask.start ?? 0, 0, 1) * 100;
	const end = clamp(mask.end ?? 1, 0, 1) * 100;
	const [a, b] = mask.invert ? ["transparent", "#000"] : ["#000", "transparent"];
	return `linear-gradient(${angle}deg, ${a} ${start}%, ${b} ${end}%)`;
}
function resolveCameraTarget(move, atMs, resolveBox) {
	const rawBox = resolveBox(move, atMs);
	const padX = move.padding?.x ?? .04;
	const padY = move.padding?.y ?? .04;
	const w = clamp(rawBox.width + padX * 2, .08, 1);
	const h = clamp(rawBox.height + padY * 2, .08, 1);
	const scale = clamp(Math.min(1 / w, 1 / h), 1, 6);
	const cx = clamp(rawBox.x + rawBox.width / 2, 0, 1);
	const cy = clamp(rawBox.y + rawBox.height / 2, 0, 1);
	const maxPan = (scale - 1) / (2 * scale);
	return {
		scale,
		tx: clamp(.5 - cx, -maxPan, maxPan),
		ty: clamp(.5 - cy, -maxPan, maxPan)
	};
}
function evaluateCameraMoveAt(ordered, idx, atMs, resolveBox, prevIdxTable) {
	const move = ordered[idx];
	const target = resolveCameraTarget(move, atMs, resolveBox);
	const transMs = Math.max(0, move.transition_ms ?? 350);
	const into = atMs - move.start_ms;
	if (transMs <= 0 || into >= transMs) return target;
	const weight = applyEasing(into / transMs, move.easing ?? "ease-in-out");
	let prevIdx = -1;
	if (prevIdxTable) prevIdx = prevIdxTable[idx];
	else for (let j = idx - 1; j >= 0; j--) if (ordered[j].start_ms <= move.start_ms && ordered[j].end_ms >= move.start_ms) {
		prevIdx = j;
		break;
	}
	const from = prevIdx >= 0 ? evaluateCameraMoveAt(ordered, prevIdx, move.start_ms, resolveBox, prevIdxTable) : {
		scale: 1,
		tx: 0,
		ty: 0
	};
	const scale = clamp(lerp(from.scale, target.scale, weight), 1, 6);
	const maxPan = (scale - 1) / (2 * scale);
	return {
		scale,
		tx: clamp(lerp(from.tx, target.tx, weight), -maxPan, maxPan),
		ty: clamp(lerp(from.ty, target.ty, weight), -maxPan, maxPan)
	};
}
function evaluateCameraPrepared(ordered, prevIdxTable, elapsedMs, resolveBox) {
	if (ordered.length === 0) return {
		scale: 1,
		tx: 0,
		ty: 0
	};
	const lastStartIdx = findLastAtOrBefore(ordered, elapsedMs, (m) => m.start_ms);
	let activeIdx = -1;
	for (let i = lastStartIdx; i >= 0; i--) if (elapsedMs < ordered[i].end_ms) {
		activeIdx = i;
		break;
	}
	if (activeIdx < 0) return {
		scale: 1,
		tx: 0,
		ty: 0
	};
	return evaluateCameraMoveAt(ordered, activeIdx, elapsedMs, resolveBox, prevIdxTable);
}
function evaluateVideoSegmentTimeSorted(sorted, layerStartMs, elapsedMs, isPlaying, masterRate, defaultMuted, defaultVolume) {
	if (!sorted || sorted.length === 0) return {
		active: true,
		timeSec: Math.max(0, (elapsedMs - layerStartMs) / 1e3),
		playing: isPlaying,
		rate: masterRate,
		muted: defaultMuted,
		volume: defaultVolume
	};
	const lastStartIdx = findLastAtOrBefore(sorted, elapsedMs, (s) => s.start_ms);
	for (let i = 0; i <= lastStartIdx; i++) {
		const seg = sorted[i];
		if (elapsedMs < seg.end_ms) {
			const rate = seg.rate ?? 1;
			const trim = seg.trim_start_ms ?? 0;
			return {
				active: true,
				timeSec: Math.max(0, (trim + (elapsedMs - seg.start_ms) * rate) / 1e3),
				playing: isPlaying,
				rate: rate * masterRate,
				muted: seg.muted ?? defaultMuted,
				volume: seg.volume ?? defaultVolume
			};
		}
	}
	let prev;
	let next;
	for (let i = 0; i <= lastStartIdx; i++) if (elapsedMs >= sorted[i].end_ms) prev = sorted[i];
	if (lastStartIdx + 1 < sorted.length) next = sorted[lastStartIdx + 1];
	let hold;
	let atEnd;
	if (prev && next) {
		const distPrev = elapsedMs - prev.end_ms;
		if (next.start_ms - elapsedMs < distPrev) {
			hold = next;
			atEnd = false;
		} else {
			hold = prev;
			atEnd = true;
		}
	} else if (prev) {
		hold = prev;
		atEnd = true;
	} else {
		hold = next ?? sorted[0];
		atEnd = false;
	}
	const holdRate = hold.rate ?? 1;
	const holdTrim = hold.trim_start_ms ?? 0;
	const holdTimeMs = atEnd ? holdTrim + (hold.end_ms - hold.start_ms) * holdRate : holdTrim;
	return {
		active: false,
		timeSec: Math.max(0, holdTimeMs / 1e3),
		playing: false,
		rate: holdRate * masterRate,
		muted: true,
		volume: 0
	};
}
function resolveAudioClipBounds(clip, totalDurationMs = 0) {
	const isMusic = clip.kind === "music";
	return {
		startMs: clip.start_ms ?? 0,
		endMs: clip.end_ms ?? totalDurationMs,
		loop: clip.loop ?? isMusic,
		isMusic
	};
}
function computeAudioClipBufferOffsetSec(clip, elapsedMs, bufferDurationSec, totalDurationMs = 0) {
	const { startMs, endMs, loop } = resolveAudioClipBounds(clip, totalDurationMs);
	if (elapsedMs < startMs || elapsedMs >= endMs) return void 0;
	const safeDur = Math.max(.001, bufferDurationSec);
	const trimSec = Math.max(0, (clip.trim_start_ms ?? 0) / 1e3);
	if (trimSec >= safeDur) return void 0;
	const intoSec = Math.max(0, (elapsedMs - startMs) / 1e3);
	if (loop) return trimSec + intoSec % Math.max(.001, safeDur - trimSec);
	const offset = trimSec + intoSec;
	if (offset >= safeDur) return void 0;
	return offset;
}
function evaluateAudioClipGainSorted(clip, sortedGain, elapsedMs, totalDurationMs = 0) {
	const { startMs, endMs } = resolveAudioClipBounds(clip, totalDurationMs);
	let gain = clamp(clip.volume ?? 1, 0, 2);
	if (sortedGain && sortedGain.length > 0) {
		let env;
		if (elapsedMs <= sortedGain[0].at_ms) env = sortedGain[0].value;
		else if (elapsedMs >= sortedGain[sortedGain.length - 1].at_ms) env = sortedGain[sortedGain.length - 1].value;
		else {
			const i = Math.max(0, Math.min(sortedGain.length - 2, findLastAtOrBefore(sortedGain, elapsedMs, (k) => k.at_ms)));
			const k1 = sortedGain[i];
			const k2 = sortedGain[i + 1];
			const span = Math.max(1, k2.at_ms - k1.at_ms);
			const t = clamp((elapsedMs - k1.at_ms) / span, 0, 1);
			env = lerp(k1.value, k2.value, t);
		}
		gain *= clamp(env, 0, 2);
	}
	const fadeIn = clip.fade_in_ms ?? 0;
	if (fadeIn > 0) {
		const into = elapsedMs - startMs;
		if (into < fadeIn) gain *= clamp(into / fadeIn, 0, 1);
	}
	const fadeOut = clip.fade_out_ms ?? 0;
	if (fadeOut > 0) {
		const remaining = endMs - elapsedMs;
		if (remaining < fadeOut) gain *= clamp(remaining / fadeOut, 0, 1);
	}
	return clamp(gain, 0, 2);
}
function evaluateAudioClipPan(clip) {
	return clamp(clip.pan ?? 0, -1, 1);
}
function canonicalManifestUrl(url) {
	try {
		const parsed = new URL(url);
		parsed.hash = "";
		return parsed.href;
	} catch {
		return url.split("#")[0];
	}
}
function assertValidSubVideoNesting(childUrl, ancestorUrls, depth, maxDepth = 2) {
	const canonical = canonicalManifestUrl(childUrl);
	if (ancestorUrls.has(canonical)) throw new Error(`Circular webvideo nesting detected: "${canonical}"`);
	if (depth > maxDepth) throw new Error(`Maximum webvideo nesting depth (${maxDepth}) exceeded at "${canonical}"`);
	return canonical;
}
function mapCutLocalTime(localMs, cutIntervals, childDurationMs) {
	const clamped = Math.max(0, localMs);
	if (!cutIntervals || cutIntervals.length === 0) {
		if (childDurationMs > 0 && clamped >= childDurationMs) return {
			timeMs: Math.max(0, childDurationMs - 1),
			ended: true
		};
		return {
			timeMs: clamped,
			ended: false
		};
	}
	let remaining = clamped;
	for (const seg of cutIntervals) {
		const span = Math.max(0, seg.endMs - seg.startMs);
		if (remaining < span) return {
			timeMs: seg.startMs + remaining,
			ended: false
		};
		remaining -= span;
	}
	const last = cutIntervals[cutIntervals.length - 1];
	return {
		timeMs: Math.max(last.startMs, last.endMs - 1),
		ended: true
	};
}
function mapChildTimeToParent(layer, childTimeMs, cutIntervals, referenceParentMs) {
	let localMs;
	if (cutIntervals && cutIntervals.length > 0) {
		let cursor = 0;
		for (const seg of cutIntervals) {
			const span = Math.max(0, seg.endMs - seg.startMs);
			if (childTimeMs >= seg.startMs && childTimeMs <= seg.endMs) {
				localMs = cursor + (childTimeMs - seg.startMs);
				break;
			}
			cursor += span;
		}
		if (localMs === void 0) return void 0;
	} else localMs = Math.max(0, childTimeMs);
	const segments = layer.segments && layer.segments.length > 0 ? layer.segments : [{
		start_ms: layer.start_ms,
		end_ms: layer.end_ms,
		trim_start_ms: 0,
		rate: 1
	}];
	const mapInSegment = (seg) => {
		const rate = seg.rate ?? 1;
		if (rate <= 0) return void 0;
		const trim = seg.trim_start_ms ?? 0;
		const segStart = Math.max(layer.start_ms, seg.start_ms);
		const segEnd = Math.min(layer.end_ms, seg.end_ms);
		if (segEnd <= segStart) return void 0;
		const localStart = trim + (segStart - seg.start_ms) * rate;
		const localEnd = trim + (segEnd - seg.start_ms) * rate;
		if (localMs >= localStart && localMs <= localEnd) return clamp(seg.start_ms + (localMs - trim) / rate, layer.start_ms, layer.end_ms);
	};
	if (referenceParentMs !== void 0) for (const seg of segments) {
		const segStart = Math.max(layer.start_ms, seg.start_ms);
		const segEnd = Math.min(layer.end_ms, seg.end_ms);
		if (referenceParentMs >= segStart && referenceParentMs < segEnd) {
			const hit = mapInSegment(seg);
			if (hit !== void 0) return hit;
		}
	}
	for (const seg of segments) {
		const hit = mapInSegment(seg);
		if (hit !== void 0) return hit;
	}
}
function mapSpeechWindows(windows, durationMs, intervals, direction) {
	if (!windows.length) return [];
	if (intervals?.length) return projectAcrossCut(windows, intervals, direction, (_, start_ms, end_ms) => ({
		start_ms,
		end_ms
	}));
	const cap = durationMs > 0 ? durationMs : Number.POSITIVE_INFINITY;
	const clipped = [];
	for (const win of windows) {
		const lo = Math.max(0, win.start_ms);
		const hi = Math.min(cap, win.end_ms);
		if (hi > lo) clipped.push({
			start_ms: lo,
			end_ms: hi
		});
	}
	return clipped;
}
function isAudibleSpeechClip(clip) {
	if (clip.kind === "music" || clip.kind === "sfx") return false;
	if (clip.end_ms <= clip.start_ms) return false;
	if ((clip.volume ?? 1) <= 0) return false;
	if (clip.gain && clip.gain.length > 0 && clip.gain.every((k) => k.value <= 0)) return false;
	return true;
}
function projectChildSpeechWindows(layer, childAudio, childDurationMs, cutIntervals, childExtraSpeechWindows) {
	const baseMuted = layer.muted ?? false;
	const baseVolume = layer.volume ?? 1;
	const rawSpeech = [];
	for (const clip of childAudio ?? []) {
		if (!isAudibleSpeechClip(clip) || clip.kind === "music") continue;
		rawSpeech.push({
			start_ms: clip.start_ms,
			end_ms: clip.end_ms
		});
	}
	for (const win of childExtraSpeechWindows ?? []) if (win.end_ms > win.start_ms) rawSpeech.push(win);
	const localSpeech = mapSpeechWindows(rawSpeech, childDurationMs, cutIntervals, "toCut");
	if (localSpeech.length === 0) return [];
	const segments = layer.segments && layer.segments.length > 0 ? layer.segments : [{
		start_ms: layer.start_ms,
		end_ms: layer.end_ms,
		trim_start_ms: 0,
		rate: 1,
		muted: baseMuted,
		volume: baseVolume
	}];
	const projected = [];
	for (const seg of segments) {
		const segMuted = seg.muted ?? baseMuted;
		const segVol = seg.volume ?? baseVolume;
		if (segMuted || segVol <= 0) continue;
		const rate = seg.rate ?? 1;
		if (rate <= 0) continue;
		const trim = seg.trim_start_ms ?? 0;
		const segStart = Math.max(layer.start_ms, seg.start_ms);
		const segEnd = Math.min(layer.end_ms, seg.end_ms);
		if (segEnd <= segStart) continue;
		const localStart = trim + (segStart - seg.start_ms) * rate;
		const localEnd = trim + (segEnd - seg.start_ms) * rate;
		for (const ls of localSpeech) {
			const lo = Math.max(ls.start_ms, localStart);
			const hi = Math.min(ls.end_ms, localEnd);
			if (hi > lo) projected.push({
				start_ms: seg.start_ms + (lo - trim) / rate,
				end_ms: seg.start_ms + (hi - trim) / rate
			});
		}
	}
	return projected;
}
function projectParentSpeechToChild(layer, parentSpeechWindows, childDurationMs, cutIntervals, activeParentMs) {
	if (!parentSpeechWindows || parentSpeechWindows.length === 0) return [];
	const allSegments = layer.segments && layer.segments.length > 0 ? layer.segments : [{
		start_ms: layer.start_ms,
		end_ms: layer.end_ms,
		trim_start_ms: 0,
		rate: 1
	}];
	const segments = activeParentMs !== void 0 ? allSegments.filter((seg) => {
		const s = Math.max(layer.start_ms, seg.start_ms);
		const e = Math.min(layer.end_ms, seg.end_ms);
		return activeParentMs >= s && activeParentMs < e;
	}) : allSegments;
	if (segments.length === 0) return [];
	const localWindows = [];
	for (const seg of segments) {
		const rate = seg.rate ?? 1;
		if (rate <= 0) continue;
		const trim = seg.trim_start_ms ?? 0;
		const segStart = Math.max(layer.start_ms, seg.start_ms);
		const segEnd = Math.min(layer.end_ms, seg.end_ms);
		if (segEnd <= segStart) continue;
		for (const pw of parentSpeechWindows) {
			const lo = Math.max(pw.start_ms, segStart);
			const hi = Math.min(pw.end_ms, segEnd);
			if (hi > lo) localWindows.push({
				start_ms: trim + (lo - seg.start_ms) * rate,
				end_ms: trim + (hi - seg.start_ms) * rate
			});
		}
	}
	return mapSpeechWindows(localWindows, childDurationMs, cutIntervals, "toSource");
}
function evaluateMusicClipGainWithWindows(clip, sortedGain, speechWindows, elapsedMs, totalDurationMs, extraSpeechWindows) {
	const { startMs, endMs } = resolveAudioClipBounds(clip, totalDurationMs);
	if (elapsedMs < startMs || elapsedMs >= endMs) return 0;
	let gain = evaluateAudioClipGainSorted(clip, sortedGain, elapsedMs, totalDurationMs);
	const hasSpeech = speechWindows.length > 0 || extraSpeechWindows && extraSpeechWindows.length > 0;
	if (clip.ducking && hasSpeech) {
		const duckGain = clamp(clip.ducking.gain, 0, 1);
		const attack = Math.max(1, clip.ducking.attack_ms ?? 180);
		const release = Math.max(1, clip.ducking.release_ms ?? 420);
		let duckFactor = 1;
		const applyWindow = (winStartMs, winEndMs) => {
			if (elapsedMs >= winStartMs && elapsedMs <= winEndMs) duckFactor = Math.min(duckFactor, duckGain);
			else if (elapsedMs >= winStartMs - attack && elapsedMs < winStartMs) {
				const p = (elapsedMs - (winStartMs - attack)) / attack;
				duckFactor = Math.min(duckFactor, lerp(1, duckGain, clamp(p, 0, 1)));
			} else if (elapsedMs > winEndMs && elapsedMs <= winEndMs + release) {
				const p = (elapsedMs - winEndMs) / release;
				duckFactor = Math.min(duckFactor, lerp(duckGain, 1, clamp(p, 0, 1)));
			}
		};
		for (const win of speechWindows) applyWindow(win.start_ms, win.end_ms);
		for (const win of extraSpeechWindows ?? []) applyWindow(win.start_ms, win.end_ms);
		gain *= duckFactor;
	}
	return clamp(gain, 0, 2);
}
function evaluateMusicClipPauseGain(clip, sortedGain, elapsedMs, totalDurationMs) {
	const { startMs, endMs } = resolveAudioClipBounds(clip, totalDurationMs);
	if (elapsedMs < startMs || elapsedMs >= endMs) return 0;
	return clamp(evaluateAudioClipGainSorted(clip, sortedGain, elapsedMs, totalDurationMs) * (clip.ducking ? clamp(clip.ducking.gain, 0, 1) : 1), 0, 2);
}
function getChapterIndex(chapter, arrayIndex) {
	return chapter.index ?? arrayIndex + 1;
}
function resolveCutIntervals(chapters, cut) {
	if (!cut || !Array.isArray(cut.segments)) return [];
	const byId = new Map((chapters ?? []).map((ch) => [ch.id, ch]));
	const intervals = [];
	for (const seg of cut.segments) if ("chapter" in seg && typeof seg.chapter === "string") {
		const ch = byId.get(seg.chapter);
		if (ch && ch.end_ms > ch.start_ms) intervals.push({
			chapterId: ch.id,
			startMs: ch.start_ms,
			endMs: ch.end_ms
		});
	} else if (typeof seg.start_ms === "number" && typeof seg.end_ms === "number" && seg.end_ms > seg.start_ms) intervals.push({
		startMs: seg.start_ms,
		endMs: seg.end_ms
	});
	return intervals;
}
function getCutTotalDuration(intervals) {
	let total = 0;
	for (const seg of intervals) total += Math.max(0, seg.endMs - seg.startMs);
	return total;
}
function isTimeInCutIntervals(intervals, sourceMs) {
	for (const seg of intervals) if (sourceMs >= seg.startMs && sourceMs < seg.endMs) return true;
	return false;
}
function getCutIntervalContaining(intervals, sourceMs) {
	for (const seg of intervals) if (sourceMs >= seg.startMs && sourceMs < seg.endMs) return seg;
}
function sourceToCutTime(intervals, sourceMs) {
	if (intervals.length === 0) return Math.max(0, sourceMs);
	let cursor = 0;
	for (const seg of intervals) {
		const span = Math.max(0, seg.endMs - seg.startMs);
		if (sourceMs <= seg.startMs) return cursor;
		if (sourceMs < seg.endMs) return cursor + (sourceMs - seg.startMs);
		cursor += span;
	}
	return cursor;
}
function cutToSourceTime(intervals, cutMs) {
	if (intervals.length === 0) return Math.max(0, cutMs);
	let remaining = Math.max(0, cutMs);
	for (const seg of intervals) {
		const span = Math.max(0, seg.endMs - seg.startMs);
		if (remaining < span) return seg.startMs + remaining;
		remaining -= span;
	}
	const last = intervals[intervals.length - 1];
	return Math.max(last.startMs, last.endMs - 1);
}
function snapSourceTimeToCut(intervals, sourceMs) {
	if (intervals.length === 0) return {
		timeMs: sourceMs,
		ended: false
	};
	for (const seg of intervals) {
		if (sourceMs >= seg.startMs && sourceMs < seg.endMs) return {
			timeMs: sourceMs,
			ended: false
		};
		if (sourceMs < seg.startMs) return {
			timeMs: seg.startMs,
			ended: false
		};
	}
	const last = intervals[intervals.length - 1];
	return {
		timeMs: Math.max(last.startMs, last.endMs - 1),
		ended: true
	};
}
function firstIntervalEndingAfter(intervals, ms) {
	return findLastAtOrBefore(intervals, ms, (seg) => seg.endMs) + 1;
}
function projectAcrossCut(items, intervals, direction, project) {
	if (!items.length) return [];
	let cursor = 0;
	const slices = intervals.map(({ startMs, endMs }) => {
		const cutStartMs = cursor;
		cursor += endMs - startMs;
		return direction === "toCut" ? {
			startMs,
			endMs,
			outputStartMs: cutStartMs,
			results: []
		} : {
			startMs: cutStartMs,
			endMs: cursor,
			outputStartMs: startMs,
			results: []
		};
	});
	for (const item of items) {
		const first = firstIntervalEndingAfter(slices, item.start_ms);
		for (let i = first; i < slices.length && slices[i].startMs < item.end_ms; i++) {
			const slice = slices[i];
			const lo = Math.max(item.start_ms, slice.startMs);
			const hi = Math.min(item.end_ms, slice.endMs);
			if (hi <= lo) continue;
			slice.results.push(project(item, slice.outputStartMs + (lo - slice.startMs), slice.outputStartMs + (hi - slice.startMs), lo));
		}
	}
	return slices.flatMap((slice) => slice.results);
}
function firstIncludedTimeForChapter(intervals, chapter) {
	if (intervals.length === 0) return chapter.start_ms;
	const seg = intervals[firstIntervalEndingAfter(intervals, chapter.start_ms)];
	return seg && seg.startMs < chapter.end_ms ? Math.max(seg.startMs, chapter.start_ms) : void 0;
}
function projectChapterSlicesForCut(chapters, intervals) {
	if (intervals.length === 0) return chapters.map((chapter) => ({
		chapter,
		startMs: chapter.start_ms,
		endMs: chapter.end_ms,
		sourceStartMs: chapter.start_ms
	}));
	return projectAcrossCut(chapters, intervals, "toCut", (chapter, startMs, endMs, sourceStartMs) => ({
		chapter,
		startMs,
		endMs,
		sourceStartMs
	}));
}
function computeLayerStackOrder(visuals) {
	const byId = /* @__PURE__ */ new Map();
	const stage = [];
	const frame = [];
	visuals.forEach((v, idx) => {
		const entry = {
			id: v.id,
			z: v.z ?? 0,
			idx
		};
		if ((v.space ?? "stage") === "frame") frame.push(entry);
		else stage.push(entry);
	});
	const cmp = (a, b) => a.z - b.z || a.idx - b.idx;
	stage.sort(cmp);
	frame.sort(cmp);
	stage.forEach((entry, rank) => {
		const base = (rank + 1) * 2;
		byId.set(entry.id, {
			wrapperZ: base,
			effectZ: base + 1
		});
	});
	frame.forEach((entry, rank) => {
		const base = (rank + 1) * 2;
		byId.set(entry.id, {
			wrapperZ: base,
			effectZ: base + 1
		});
	});
	return {
		byId,
		stageEffectsZ: (stage.length + 1) * 2 + 1
	};
}
function collectCrossedCompanionCues(cues, prevMs, nowMs, triggered, includeStartBoundary = false, excludeEndBoundary = false) {
	if (!cues || cues.length === 0 || nowMs < prevMs) return [];
	const ordered = cues.map((cue, index) => ({
		cue,
		index
	})).sort((a, b) => a.cue.at_ms - b.cue.at_ms || a.index - b.index);
	const fired = [];
	for (const item of ordered) {
		if (triggered.has(item.index)) continue;
		const t = item.cue.at_ms;
		if ((includeStartBoundary ? t >= prevMs : t > prevMs) && (excludeEndBoundary ? t < nowMs : t <= nowMs)) fired.push(item);
	}
	return fired;
}
function findTriggeredInteractionPause(interactions, prevMs, nowMs, triggered, includeStartBoundary = false) {
	if (!interactions || interactions.length === 0 || nowMs < prevMs) return void 0;
	let best;
	for (const inter of interactions) {
		if (!inter.pause) continue;
		const key = `${inter.id}:${inter.pause}`;
		if (triggered.has(key)) continue;
		let triggerMs;
		let pauseAtMs;
		if (inter.pause === "start") {
			triggerMs = inter.start_ms;
			pauseAtMs = inter.start_ms;
		} else {
			triggerMs = Math.max(inter.start_ms, inter.end_ms - 1);
			pauseAtMs = triggerMs;
		}
		if ((includeStartBoundary ? triggerMs >= prevMs && triggerMs <= nowMs : triggerMs > prevMs && triggerMs <= nowMs) && (!best || pauseAtMs < best.pauseAtMs)) best = {
			key,
			interaction: inter,
			pauseAtMs
		};
	}
	return best;
}
// dist/vtt.js
function parseVttTimestampMs(raw) {
	const parts = raw.trim().replace(",", ".").split(":");
	if (parts.length !== 2 && parts.length !== 3) return void 0;
	let hours = 0;
	let minutes = 0;
	let seconds = 0;
	if (parts.length === 3) {
		hours = Number(parts[0]);
		minutes = Number(parts[1]);
		seconds = Number(parts[2]);
	} else {
		minutes = Number(parts[0]);
		seconds = Number(parts[1]);
	}
	if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) return void 0;
	if (hours < 0 || minutes < 0 || seconds < 0) return void 0;
	return Math.round(((hours * 60 + minutes) * 60 + seconds) * 1e3);
}
function decodeVttEntities(text) {
	return text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");
}
function parseVttCueBody(lines) {
	const raw = lines.join("\n").trim();
	let speaker;
	const voiceMatch = raw.match(/^<v(?:\.[^>\s]+)*\s+([^>]+)>/i);
	if (voiceMatch) speaker = decodeVttEntities(voiceMatch[1].trim());
	return {
		text: decodeVttEntities(raw.replace(/<\/?v(?:\.[^>\s]+)*(?:\s+[^>]*)?>/gi, "").replace(/<\/?(?:c|b|i|u|ruby|rt|lang)(?:\.[^>\s]+)*(?:\s+[^>]*)?>/gi, "").replace(/<\d{2}:\d{2}(?::\d{2})?[.,]\d{3}>/g, "")).trim(),
		...speaker ? { speaker } : {}
	};
}
function parseWebVtt(input) {
	const blocks = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/);
	const cues = [];
	for (const block of blocks) {
		const lines = block.split("\n").map((l) => l.trimEnd()).filter((l) => l.length > 0);
		if (lines.length === 0) continue;
		const first = lines[0].trim();
		if (/^WEBVTT(?:$|[ \t])/.test(first) || /^NOTE(?:$|[ \t])/.test(first) || first === "STYLE" || first === "REGION") continue;
		let timingIdx = 0;
		if (!lines[0].includes("-->") && lines.length >= 2 && lines[1].includes("-->")) timingIdx = 1;
		const timingLine = lines[timingIdx];
		if (!timingLine || !timingLine.includes("-->")) continue;
		const arrowIdx = timingLine.indexOf("-->");
		const startRaw = timingLine.slice(0, arrowIdx).trim();
		const endPart = timingLine.slice(arrowIdx + 3).trim().split(/\s+/)[0] ?? "";
		const startMs = parseVttTimestampMs(startRaw);
		const endMs = parseVttTimestampMs(endPart);
		if (startMs === void 0 || endMs === void 0 || endMs <= startMs) continue;
		const bodyLines = lines.slice(timingIdx + 1);
		if (bodyLines.length === 0) continue;
		const { text, speaker } = parseVttCueBody(bodyLines);
		if (!text) continue;
		cues.push({
			index: cues.length + 1,
			start_ms: startMs,
			end_ms: endMs,
			text,
			...speaker ? { speaker } : {}
		});
	}
	return cues;
}
// dist/urls.js
function parsePlaybackQuery(search) {
	const params = new URLSearchParams(search);
	const out = {};
	const chapter = params.get("chapter")?.trim();
	if (chapter) out.chapter = chapter;
	const tRaw = params.get("t")?.trim();
	if (tRaw !== null && tRaw !== void 0 && tRaw !== "") {
		const tNum = Number(tRaw);
		if (Number.isFinite(tNum) && tNum >= 0) out.startSec = tNum;
	}
	const lang = params.get("lang")?.trim();
	if (lang) out.lang = lang;
	const cut = params.get("cut")?.trim();
	if (cut) out.cut = cut;
	const panel = params.get("panel")?.trim().toLowerCase();
	if (panel === "1" || panel === "open" || panel === "true") out.panel = "open";
	else if (panel === "0" || panel === "closed" || panel === "false") out.panel = "closed";
	const tab = params.get("tab")?.trim().toLowerCase();
	if (tab === "all" || tab === "chapters" || tab === "code" || tab === "links") out.tab = tab;
	const captions = params.get("captions")?.trim().toLowerCase();
	if (captions === "1" || captions === "on" || captions === "true") out.captions = true;
	else if (captions === "0" || captions === "off" || captions === "false") out.captions = false;
	if (params.get("autoplay") === "1" || params.get("autoplay") === "true") out.autoplay = true;
	if (params.get("muted") === "1" || params.get("muted") === "true") out.muted = true;
	if (params.get("loop") === "1" || params.get("loop") === "true") out.loop = true;
	const rateRaw = params.get("rate");
	if (rateRaw) {
		const r = Number(rateRaw);
		if (Number.isFinite(r) && r >= .25 && r <= 4) out.rate = r;
	}
	const volRaw = params.get("volume");
	if (volRaw) {
		const v = Number(volRaw);
		if (Number.isFinite(v) && v >= 0 && v <= 1) out.volume = v;
	}
	const theme = params.get("theme")?.trim().toLowerCase();
	if (theme === "dark" || theme === "light") out.theme = theme;
	const accent = params.get("accent")?.trim();
	if (accent && /^#?[0-9a-fA-F]{6}$/.test(accent)) out.accent = accent.startsWith("#") ? accent : `#${accent}`;
	const bg = params.get("background")?.trim();
	if (bg) out.background = bg;
	const controls = params.get("controls")?.trim().toLowerCase();
	if (controls === "hidden" || controls === "0") out.controls = "hidden";
	if (params.get("embed") === "1" || params.get("embed") === "true") out.embed = true;
	const url = params.get("url")?.trim();
	if (url) out.url = url;
	return out;
}
function normalizeHexColor(value) {
	if (!value) return void 0;
	const trimmed = value.trim();
	if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
	if (/^[0-9a-fA-F]{6}$/.test(trimmed)) return `#${trimmed}`;
}
/**
* Resolves a manifest, locale, nested WebVideo, or media reference against `base`
* and allows only `http:` and `https:` URLs.
*/
function resolveHttpUrl(raw, base) {
	try {
		const resolved = new URL(raw, base);
		if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return void 0;
		return resolved;
	} catch {
		return;
	}
}
/**
* Resolves a `kind: "html"` view URL against the declaring manifest URL and
* requires it to stay on that manifest's own HTTP(S) origin (or an optional
* proxy-declared upstream origin when previewing a remote bundle through a
* local CLI proxy).
*/
function resolveSameOriginHtmlUrl(raw, manifestUrl, extraAllowedOrigin) {
	if (manifestUrl.protocol !== "http:" && manifestUrl.protocol !== "https:" || manifestUrl.origin === "null") return;
	const resolved = resolveHttpUrl(raw, manifestUrl);
	if (!resolved) return void 0;
	if (resolved.origin === manifestUrl.origin) return resolved;
	if (extraAllowedOrigin && resolved.origin === extraAllowedOrigin) return resolved;
}
// dist/timeline.js
function needsDomMeasurement(target) {
	return Boolean(target && (target.selector || target.text));
}
function isLayerOwnStatic(v) {
	if (v.motion?.keyframes && v.motion.keyframes.length > 0) return false;
	if (v.enter && v.enter.duration_ms > 0) return false;
	if (v.exit && v.exit.duration_ms > 0) return false;
	return true;
}
function prepareTimeline(manifest, manifestUrl) {
	const assetUrl = (rel) => new URL(rel, manifestUrl).href;
	const aspect = manifest.viewport.width / Math.max(1, manifest.viewport.height);
	const stackOrder = computeLayerStackOrder(manifest.visuals);
	const rawVisualsById = /* @__PURE__ */ new Map();
	for (const v of manifest.visuals) rawVisualsById.set(v.id, v);
	const effectiveStaticCache = /* @__PURE__ */ new Map();
	const computeEffectiveStatic = (v, visited = /* @__PURE__ */ new Set()) => {
		const cached = effectiveStaticCache.get(v.id);
		if (cached !== void 0) return cached;
		if (!isLayerOwnStatic(v)) {
			effectiveStaticCache.set(v.id, false);
			return false;
		}
		if (!v.parent) {
			effectiveStaticCache.set(v.id, true);
			return true;
		}
		if (visited.has(v.parent)) {
			effectiveStaticCache.set(v.id, false);
			return false;
		}
		const parent = rawVisualsById.get(v.parent);
		if (!parent) {
			effectiveStaticCache.set(v.id, true);
			return true;
		}
		visited.add(v.id);
		const res = computeEffectiveStatic(parent, visited);
		effectiveStaticCache.set(v.id, res);
		return res;
	};
	const keyframesById = /* @__PURE__ */ new Map();
	for (const v of manifest.visuals) keyframesById.set(v.id, resolveKeyframes(v));
	const getKeyframes = (id) => keyframesById.get(id);
	const sortedRaw = [...manifest.visuals].sort((a, b) => {
		const sa = (a.space ?? "stage") === "frame" ? 1 : 0;
		const sb = (b.space ?? "stage") === "frame" ? 1 : 0;
		if (sa !== sb) return sa - sb;
		const za = a.z ?? 0;
		const zb = b.z ?? 0;
		if (za !== zb) return za - zb;
		return a.start_ms - b.start_ms;
	});
	const visualsOrdered = [];
	const visualsById = /* @__PURE__ */ new Map();
	const htmlVisuals = [];
	for (const v of sortedRaw) {
		const kfs = keyframesById.get(v.id) ?? [];
		const stack = stackOrder.byId.get(v.id) ?? {
			wrapperZ: 2,
			effectZ: 3
		};
		const isStaticEffective = computeEffectiveStatic(v);
		const staticState = isStaticEffective ? evaluateVisualState(v, v.start_ms, rawVisualsById, aspect, getKeyframes) : void 0;
		const staticFilterParts = [];
		if (v.filter?.brightness !== void 0 && v.filter.brightness !== 1) staticFilterParts.push(`brightness(${v.filter.brightness})`);
		if (v.filter?.contrast !== void 0 && v.filter.contrast !== 1) staticFilterParts.push(`contrast(${v.filter.contrast})`);
		if (v.filter?.saturate !== void 0 && v.filter.saturate !== 1) staticFilterParts.push(`saturate(${v.filter.saturate})`);
		if (v.filter?.grayscale !== void 0 && v.filter.grayscale > 0) staticFilterParts.push(`grayscale(${v.filter.grayscale})`);
		const pv = {
			visual: v,
			stack,
			keyframes: kfs,
			steps: v.kind === "html" && v.steps && v.steps.length > 0 ? [...v.steps].sort((a, b) => a.at_ms - b.at_ms) : void 0,
			imageFrames: v.kind === "image" && v.frames && v.frames.length > 0 ? [...v.frames].sort((a, b) => a.at_ms - b.at_ms).map((f) => ({
				at_ms: f.at_ms,
				src: f.src,
				url: assetUrl(f.src)
			})) : void 0,
			segments: (v.kind === "video" || v.kind === "webvideo") && v.segments && v.segments.length > 0 ? [...v.segments].sort((a, b) => a.start_ms - b.start_ms) : void 0,
			htmlMedia: v.kind === "html" && v.media && v.media.length > 0 ? v.media.map((m) => ({
				target: m.target,
				segments: m.segments && m.segments.length > 0 ? [...m.segments].sort((a, b) => a.start_ms - b.start_ms) : void 0
			})) : void 0,
			maskCss: formatMaskCss(v.mask, assetUrl),
			staticFilterParts,
			backdropBlurCss: v.backdrop_blur !== void 0 && v.backdrop_blur > 0 ? `blur(${v.backdrop_blur}px)` : "",
			blendCss: v.blend && v.blend !== "normal" ? v.blend : "",
			backgroundCss: v.background ?? "transparent",
			isStaticEffective,
			staticState
		};
		visualsOrdered.push(pv);
		visualsById.set(v.id, pv);
		if (v.kind === "html") htmlVisuals.push(pv);
	}
	const cameraMoves = manifest.camera && manifest.camera.length > 0 ? manifest.camera.map((m, i) => ({
		m,
		i
	})).sort((a, b) => a.m.start_ms - b.m.start_ms || a.i - b.i).map((entry) => entry.m) : [];
	const cameraPrevIdx = new Array(cameraMoves.length).fill(-1);
	for (let i = 0; i < cameraMoves.length; i++) {
		const startMs = cameraMoves[i].start_ms;
		for (let j = i - 1; j >= 0; j--) if (cameraMoves[j].start_ms <= startMs && cameraMoves[j].end_ms >= startMs) {
			cameraPrevIdx[i] = j;
			break;
		}
	}
	const audioClips = [];
	const speechWindows = [];
	let hasMusic = false;
	for (const clip of manifest.audio ?? []) {
		const { startMs, endMs, loop, isMusic } = resolveAudioClipBounds(clip, manifest.duration_ms);
		if (isMusic) hasMusic = true;
		const audibleSpeech = isAudibleSpeechClip(clip);
		const gainKeyframes = clip.gain && clip.gain.length > 0 ? [...clip.gain].sort((a, b) => a.at_ms - b.at_ms) : void 0;
		audioClips.push({
			clip,
			url: assetUrl(clip.src),
			startMs,
			endMs,
			loop,
			isMusic,
			continueOnPause: clip.kind === "music" && Boolean(clip.continue_on_pause),
			gainKeyframes,
			audibleSpeech,
			pan: evaluateAudioClipPan(clip)
		});
		if (audibleSpeech) speechWindows.push({
			start_ms: startMs,
			end_ms: endMs
		});
	}
	const stageEffects = [];
	const effectsByVisualMut = /* @__PURE__ */ new Map();
	const visualsWithEffects = /* @__PURE__ */ new Set();
	const measureTargetsMut = /* @__PURE__ */ new Map();
	for (const eff of manifest.effects ?? []) if (eff.visual) {
		visualsWithEffects.add(eff.visual);
		let arr = effectsByVisualMut.get(eff.visual);
		if (!arr) {
			arr = [];
			effectsByVisualMut.set(eff.visual, arr);
		}
		arr.push(eff);
		let targets = measureTargetsMut.get(eff.visual);
		const pushTarget = (id, target) => {
			if (!needsDomMeasurement(target)) return;
			if (!targets) {
				targets = [];
				measureTargetsMut.set(eff.visual, targets);
			}
			targets.push({
				id,
				target
			});
		};
		if ("target" in eff) pushTarget(eff.id, eff.target);
		if ("targets" in eff) eff.targets.forEach((t, idx) => pushTarget(`${eff.id}:${idx}`, t));
		if ("from" in eff && "target" in eff.from) pushTarget(`${eff.id}:from`, eff.from.target);
		if ("to" in eff && "target" in eff.to) pushTarget(`${eff.id}:to`, eff.to.target);
		if ("points" in eff) eff.points.forEach((pt, idx) => {
			if ("target" in pt) pushTarget(`${eff.id}:pt:${idx}`, pt.target);
		});
	} else stageEffects.push(eff);
	const chapters = manifest.chapters ?? [];
	const chaptersById = /* @__PURE__ */ new Map();
	chapters.forEach((chapter, index) => chaptersById.set(chapter.id, {
		chapter,
		index
	}));
	const companionCues = manifest.companion?.cues && manifest.companion.cues.length > 0 ? manifest.companion.cues.map((cue, index) => ({
		cue,
		index
	})).sort((a, b) => a.cue.at_ms - b.cue.at_ms || a.index - b.index) : [];
	const revealRefsBySnippet = /* @__PURE__ */ new Map();
	const revealRefsByLink = /* @__PURE__ */ new Map();
	const addRevealRef = (map, targetId, ref) => {
		let list = map.get(targetId);
		if (!list) {
			list = [];
			map.set(targetId, list);
		}
		if (!list.some((item) => item.startMs === ref.startMs && item.label === ref.label)) list.push(ref);
	};
	const interactionMeasureIdById = /* @__PURE__ */ new Map();
	for (const inter of manifest.interactions ?? []) {
		if (inter.kind === "hotspot" && inter.visual && (inter.selector || inter.text)) {
			let targets = measureTargetsMut.get(inter.visual);
			if (!targets) {
				targets = [];
				measureTargetsMut.set(inter.visual, targets);
			}
			const used = new Set(targets.map((item) => item.id));
			let measureId = `wv-inter:${inter.id}`;
			for (let suffix = 2; used.has(measureId); suffix++) measureId = `wv-inter:${inter.id}#${suffix}`;
			interactionMeasureIdById.set(inter.id, measureId);
			targets.push({
				id: measureId,
				target: {
					selector: inter.selector,
					text: inter.text,
					occurrence: inter.occurrence
				}
			});
		}
		if (inter.action?.kind === "reveal") {
			const label = inter.label?.trim() || inter.id;
			if (inter.action.snippet) addRevealRef(revealRefsBySnippet, inter.action.snippet, {
				interactionId: inter.id,
				startMs: inter.start_ms,
				label
			});
			else if (inter.action.link) addRevealRef(revealRefsByLink, inter.action.link, {
				interactionId: inter.id,
				startMs: inter.start_ms,
				label
			});
		}
		if (inter.kind === "choice" && inter.choices) for (const ch of inter.choices) {
			if (ch.action.kind !== "reveal") continue;
			const label = inter.label?.trim() || ch.label;
			if (ch.action.snippet) addRevealRef(revealRefsBySnippet, ch.action.snippet, {
				interactionId: inter.id,
				startMs: inter.start_ms,
				label
			});
			else if (ch.action.link) addRevealRef(revealRefsByLink, ch.action.link, {
				interactionId: inter.id,
				startMs: inter.start_ms,
				label
			});
		}
	}
	for (const list of revealRefsBySnippet.values()) list.sort((a, b) => a.startMs - b.startMs);
	for (const list of revealRefsByLink.values()) list.sort((a, b) => a.startMs - b.startMs);
	return {
		manifest,
		manifestUrl,
		aspect,
		stackOrder,
		visualsOrdered,
		visualsById,
		rawVisualsById,
		htmlVisuals,
		cameraMoves,
		cameraPrevIdx,
		audioClips,
		hasMusic,
		speechWindows,
		stageEffects,
		effectsByVisual: effectsByVisualMut,
		visualsWithEffects,
		measureTargetsByVisual: measureTargetsMut,
		interactionMeasureIdById,
		chapters,
		chaptersById,
		companionCues,
		revealRefsBySnippet,
		revealRefsByLink
	};
}
function evaluatePreparedVisualState(timeline, pv, elapsedMs) {
	if (pv.isStaticEffective && pv.staticState) return pv.staticState;
	return evaluateVisualState(pv.visual, elapsedMs, timeline.rawVisualsById, timeline.aspect, (id) => timeline.visualsById.get(id)?.keyframes);
}
function evaluatePreparedHtmlStep(pv, elapsedMs) {
	const hv = pv.visual;
	if (!hv.steps || hv.steps.length === 0) return 0;
	const sorted = pv.steps;
	const idx = findLastAtOrBefore(sorted, elapsedMs, (s) => s.at_ms);
	return idx >= 0 ? sorted[idx].step : void 0;
}
function evaluatePreparedImageFrameUrl(pv, elapsedMs) {
	const frames = pv.imageFrames;
	if (!frames || frames.length === 0) return void 0;
	const idx = findLastAtOrBefore(frames, elapsedMs, (f) => f.at_ms);
	return frames[Math.max(0, idx)].url;
}
function evaluatePreparedCamera(timeline, elapsedMs, resolveBox) {
	return evaluateCameraPrepared(timeline.cameraMoves, timeline.cameraPrevIdx, elapsedMs, resolveBox);
}
function evaluatePreparedVideoSegment(pv, elapsedMs, isPlaying, masterRate, defaultMuted, defaultVolume) {
	return evaluateVideoSegmentTimeSorted(pv.segments, pv.visual.start_ms, elapsedMs, isPlaying, masterRate, defaultMuted, defaultVolume);
}
function evaluatePreparedSubVideoClock(pv, elapsedMs, isPlaying, masterRate, childDurationMs, cutIntervals) {
	const v = pv.visual;
	const seg = evaluateVideoSegmentTimeSorted(pv.segments, v.start_ms, elapsedMs, isPlaying, masterRate, v.muted ?? false, v.volume ?? 1);
	const mapped = mapCutLocalTime(seg.timeSec * 1e3, cutIntervals, childDurationMs);
	return {
		active: seg.active && !mapped.ended,
		ended: mapped.ended,
		timeMs: mapped.timeMs,
		playing: seg.playing && !mapped.ended,
		rate: seg.rate,
		muted: seg.muted,
		volume: seg.volume
	};
}
function evaluatePreparedMusicClipGain(timeline, prepared, elapsedMs, extraSpeechWindows) {
	if (prepared.clip.kind !== "music") return 0;
	return evaluateMusicClipGainWithWindows(prepared.clip, prepared.gainKeyframes, timeline.speechWindows, elapsedMs, timeline.manifest.duration_ms, extraSpeechWindows);
}
function evaluatePreparedMusicClipPauseGain(timeline, prepared, elapsedMs) {
	if (prepared.clip.kind !== "music") return 0;
	return evaluateMusicClipPauseGain(prepared.clip, prepared.gainKeyframes, elapsedMs, timeline.manifest.duration_ms);
}
const disjointSortedChaptersCache = /* @__PURE__ */ new WeakMap();
function isSortedNonOverlappingChapters(chapters) {
	const cached = disjointSortedChaptersCache.get(chapters);
	if (cached !== void 0) return cached;
	let ok = true;
	for (let i = 1; i < chapters.length; i++) if (chapters[i].start_ms < chapters[i - 1].end_ms || chapters[i].start_ms < chapters[i - 1].start_ms) {
		ok = false;
		break;
	}
	disjointSortedChaptersCache.set(chapters, ok);
	return ok;
}
function findChapterIndexAt(chapters, elapsedMs) {
	if (chapters.length === 0) return -1;
	if (isSortedNonOverlappingChapters(chapters)) {
		const idx = findLastAtOrBefore(chapters, elapsedMs, (ch) => ch.start_ms);
		if (idx >= 0 && elapsedMs < chapters[idx].end_ms) return idx;
		return chapters.length - 1;
	}
	for (let i = 0; i < chapters.length; i++) if (elapsedMs >= chapters[i].start_ms && elapsedMs < chapters[i].end_ms) return i;
	return chapters.length - 1;
}
// dist/effects.js
function hexToRgba(hex, alpha) {
	const clean = hex.replace("#", "");
	return `rgba(${parseInt(clean.slice(0, 2), 16) || 0},${parseInt(clean.slice(2, 4), 16) || 0},${parseInt(clean.slice(4, 6), 16) || 0},${clamp(alpha, 0, 1)})`;
}
function envelopeAlpha(effect, elapsedMs) {
	if (elapsedMs < effect.start_ms || elapsedMs >= effect.end_ms) return 0;
	const inMs = effect.in_ms ?? 180;
	const outMs = effect.out_ms ?? 180;
	let alpha = 1;
	if (inMs > 0 && elapsedMs - effect.start_ms < inMs) alpha = Math.min(alpha, applyEasing((elapsedMs - effect.start_ms) / inMs, "ease-out"));
	if (outMs > 0 && effect.end_ms - elapsedMs < outMs) alpha = Math.min(alpha, applyEasing((effect.end_ms - elapsedMs) / outMs, "ease-in"));
	return clamp(alpha, 0, 1);
}
function resolveBoxes(effectId, target, visualId, resolveGeometry) {
	const measured = resolveGeometry(effectId, target, visualId);
	if (measured) {
		const boxes = measured.boxes && measured.boxes.length > 0 ? measured.boxes : measured.box ? [measured.box] : [];
		if (boxes.length > 0) return {
			boxes,
			words: measured.words
		};
	}
	if (target.boxes && target.boxes.length > 0) return { boxes: target.boxes };
	if (target.box) return { boxes: [target.box] };
	return { boxes: [] };
}
function anchorPoint(box, anchor = "center") {
	const cx = box.x + box.width / 2;
	const cy = box.y + box.height / 2;
	switch (anchor) {
		case "top-left": return {
			x: box.x,
			y: box.y
		};
		case "top":
		case "top-center": return {
			x: cx,
			y: box.y
		};
		case "top-right": return {
			x: box.x + box.width,
			y: box.y
		};
		case "left":
		case "center-left": return {
			x: box.x,
			y: cy
		};
		case "right":
		case "center-right": return {
			x: box.x + box.width,
			y: cy
		};
		case "bottom-left": return {
			x: box.x,
			y: box.y + box.height
		};
		case "bottom":
		case "bottom-center": return {
			x: cx,
			y: box.y + box.height
		};
		case "bottom-right": return {
			x: box.x + box.width,
			y: box.y + box.height
		};
		default: return {
			x: cx,
			y: cy
		};
	}
}
function resolveEndpoint(effectId, ep, visualId, resolveGeometry) {
	if ("x" in ep && "y" in ep) return {
		x: ep.x,
		y: ep.y
	};
	const { boxes } = resolveBoxes(effectId, ep.target, visualId, resolveGeometry);
	if (boxes.length === 0) return void 0;
	return anchorPoint(boxes[0], ep.anchor);
}
function roundedRectPath(ctx, x, y, w, h, r) {
	const radius = Math.min(r, w / 2, h / 2);
	ctx.beginPath();
	ctx.moveTo(x + radius, y);
	ctx.lineTo(x + w - radius, y);
	ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
	ctx.lineTo(x + w, y + h - radius);
	ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
	ctx.lineTo(x + radius, y + h);
	ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
	ctx.lineTo(x, y + radius);
	ctx.quadraticCurveTo(x, y, x + radius, y);
	ctx.closePath();
}
function drawStampIcon(ctx, icon, size, color) {
	ctx.save();
	ctx.strokeStyle = color;
	ctx.fillStyle = color;
	ctx.lineWidth = Math.max(2, size * .14);
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	const r = size * .42;
	switch (icon) {
		case "check":
			ctx.beginPath();
			ctx.moveTo(-r * .7, 0);
			ctx.lineTo(-r * .15, r * .55);
			ctx.lineTo(r * .8, -r * .55);
			ctx.stroke();
			break;
		case "cross":
			ctx.beginPath();
			ctx.moveTo(-r * .55, -r * .55);
			ctx.lineTo(r * .55, r * .55);
			ctx.moveTo(r * .55, -r * .55);
			ctx.lineTo(-r * .55, r * .55);
			ctx.stroke();
			break;
		case "warning":
			ctx.beginPath();
			ctx.moveTo(0, -r * .75);
			ctx.lineTo(r * .78, r * .65);
			ctx.lineTo(-r * .78, r * .65);
			ctx.closePath();
			ctx.stroke();
			ctx.beginPath();
			ctx.moveTo(0, -r * .25);
			ctx.lineTo(0, r * .18);
			ctx.stroke();
			ctx.beginPath();
			ctx.arc(0, r * .42, size * .06, 0, Math.PI * 2);
			ctx.fill();
			break;
		case "star":
			ctx.beginPath();
			for (let i = 0; i < 10; i++) {
				const rad = i % 2 === 0 ? r * .85 : r * .38;
				const ang = -Math.PI / 2 + i * Math.PI / 5;
				const px = Math.cos(ang) * rad;
				const py = Math.sin(ang) * rad;
				if (i === 0) ctx.moveTo(px, py);
				else ctx.lineTo(px, py);
			}
			ctx.closePath();
			ctx.fill();
			break;
		case "info":
			ctx.beginPath();
			ctx.arc(0, -r * .42, size * .07, 0, Math.PI * 2);
			ctx.fill();
			ctx.beginPath();
			ctx.moveTo(0, -r * .1);
			ctx.lineTo(0, r * .58);
			ctx.stroke();
			break;
		case "arrow-right":
			ctx.beginPath();
			ctx.moveTo(-r * .7, 0);
			ctx.lineTo(r * .65, 0);
			ctx.moveTo(r * .15, -r * .48);
			ctx.lineTo(r * .68, 0);
			ctx.lineTo(r * .15, r * .48);
			ctx.stroke();
	}
	ctx.restore();
}
function sampleLaserPosition(points, startMs, endMs, tMs, interpolation = "linear") {
	if (points.length === 0) return {
		x: 0,
		y: 0
	};
	if (points.length === 1) return {
		x: points[0].x,
		y: points[0].y
	};
	const totalDur = Math.max(1, endMs - startMs);
	const elapsed = clamp(tMs - startMs, 0, totalDur);
	const rawDwells = points.map((p) => Math.max(0, p.dwell_ms ?? 0));
	const totalDwell = rawDwells.reduce((sum, d) => sum + d, 0);
	let dwells;
	let movePerSeg;
	if (totalDwell >= totalDur && totalDwell > 0) {
		const scale = totalDur / totalDwell;
		dwells = rawDwells.map((d) => d * scale);
		movePerSeg = 0;
	} else {
		dwells = rawDwells;
		movePerSeg = (totalDur - totalDwell) / (points.length - 1);
	}
	let cursor = 0;
	for (let i = 0; i < points.length; i++) {
		const dwellEnd = cursor + dwells[i];
		if (elapsed <= dwellEnd || i === points.length - 1) return {
			x: points[i].x,
			y: points[i].y
		};
		cursor = dwellEnd;
		const moveEnd = cursor + movePerSeg;
		if (movePerSeg > 0 && elapsed < moveEnd) {
			const localT = clamp((elapsed - cursor) / movePerSeg, 0, 1);
			if (interpolation === "smooth" && points.length >= 3) {
				const p0 = points[Math.max(0, i - 1)];
				const p1 = points[i];
				const p2 = points[i + 1];
				const p3 = points[Math.min(points.length - 1, i + 2)];
				return {
					x: catmullRom(p0.x, p1.x, p2.x, p3.x, localT),
					y: catmullRom(p0.y, p1.y, p2.y, p3.y, localT)
				};
			}
			return {
				x: lerp(points[i].x, points[i + 1].x, localT),
				y: lerp(points[i].y, points[i + 1].y, localT)
			};
		}
		cursor = moveEnd;
	}
	const last = points[points.length - 1];
	return {
		x: last.x,
		y: last.y
	};
}
function computeStaticEffectsKey(effects, elapsedMs, width, height, geomVersion) {
	let key = `${width}x${height}|g${geomVersion}`;
	let activeCount = 0;
	for (let i = 0; i < effects.length; i++) {
		const effect = effects[i];
		if (elapsedMs < effect.start_ms || elapsedMs >= effect.end_ms) continue;
		const env = envelopeAlpha(effect, elapsedMs);
		if (env <= 0) continue;
		if (env < 1) return null;
		activeCount++;
		switch (effect.kind) {
			case "spotlight": break;
			case "highlight":
				if (effect.words && effect.words.length > 0) return null;
				break;
			case "underline": {
				if (effect.words && effect.words.length > 0) return null;
				const totalDur = Math.max(1, effect.end_ms - effect.start_ms);
				const inSpan = Math.max(1, Math.min(effect.in_ms ?? 350, totalDur));
				const outSpan = Math.max(0, Math.min(effect.out_ms ?? 0, totalDur));
				if (elapsedMs < effect.start_ms + inSpan) return null;
				if (outSpan > 0 && elapsedMs > effect.end_ms - outSpan) return null;
				break;
			}
			case "arrow": {
				const drawDur = Math.max(1, Math.min(effect.in_ms ?? 320, effect.end_ms - effect.start_ms));
				if (elapsedMs < effect.start_ms + drawDur) return null;
				break;
			}
			case "stamp":
				if (effect.motion === "pop") {
					const inMs = Math.max(1, effect.in_ms ?? 220);
					if (elapsedMs < effect.start_ms + inMs) return null;
				}
				break;
			case "laser":
			case "cursor": return null;
		}
		key += `|${effect.id}`;
	}
	return activeCount > 0 ? key : null;
}
const MAX_SPOTLIGHT_CACHE_ENTRIES = 4;
var WebVideoEffectRenderer = class {
	#spotlightCache = [];
	#useSeq = 0;
	#acquireSpotlightMask(key, width, height) {
		for (const item of this.#spotlightCache) if (item.key === key && item.canvas.width === width && item.canvas.height === height) {
			item.lastUsed = ++this.#useSeq;
			return {
				entry: item,
				hit: true
			};
		}
		if (typeof document === "undefined") return void 0;
		let entry;
		if (this.#spotlightCache.length < MAX_SPOTLIGHT_CACHE_ENTRIES) {
			const canvas = document.createElement("canvas");
			canvas.width = width;
			canvas.height = height;
			entry = {
				key,
				canvas,
				ctx: canvas.getContext("2d"),
				lastUsed: ++this.#useSeq
			};
			this.#spotlightCache.push(entry);
		} else {
			let oldest = this.#spotlightCache[0];
			for (let i = 1; i < this.#spotlightCache.length; i++) if (this.#spotlightCache[i].lastUsed < oldest.lastUsed) oldest = this.#spotlightCache[i];
			entry = oldest;
			entry.key = key;
			entry.lastUsed = ++this.#useSeq;
			if (entry.canvas.width !== width || entry.canvas.height !== height) {
				entry.canvas.width = width;
				entry.canvas.height = height;
			}
			if (!entry.ctx) entry.ctx = entry.canvas.getContext("2d");
		}
		return {
			entry,
			hit: false
		};
	}
	paintSpotlight(ctx, width, height, effect, env, resolveGeometry) {
		const allBoxes = [];
		effect.targets.forEach((t, idx) => {
			allBoxes.push(...resolveBoxes(`${effect.id}:${idx}`, t, effect.visual, resolveGeometry).boxes);
		});
		const padX = (effect.padding?.x ?? .012) * width;
		const padY = (effect.padding?.y ?? .012) * height;
		const r = effect.radius ?? 14;
		const bg = effect.color ?? "#000000";
		const shape = effect.shape ?? "rounded-rect";
		const rawSoft = effect.softness ?? 0;
		const softPx = rawSoft > 1 ? rawSoft * (Math.min(width, height) / 720) : rawSoft * Math.min(width, height) * .45;
		let boxesKey = "";
		for (let i = 0; i < allBoxes.length; i++) {
			const b = allBoxes[i];
			if (i > 0) boxesKey += ";";
			boxesKey += `${b.x.toFixed(5)},${b.y.toFixed(5)},${b.width.toFixed(5)},${b.height.toFixed(5)}`;
		}
		const maskKey = `${width}x${height}|${bg}|${shape}|${r}|${padX.toFixed(2)}|${padY.toFixed(2)}|${softPx.toFixed(2)}|${boxesKey}`;
		const acquired = this.#acquireSpotlightMask(maskKey, width, height);
		if (!acquired || !acquired.entry.ctx) return;
		const { entry, hit } = acquired;
		if (!hit) {
			const octx = entry.ctx;
			octx.save();
			octx.globalCompositeOperation = "source-over";
			octx.clearRect(0, 0, width, height);
			octx.fillStyle = hexToRgba(bg, 1);
			octx.fillRect(0, 0, width, height);
			octx.globalCompositeOperation = "destination-out";
			const drawCutout = (expand, alpha) => {
				octx.fillStyle = `rgba(0,0,0,${clamp(alpha, 0, 1)})`;
				for (const b of allBoxes) {
					const x = b.x * width - padX - expand;
					const y = b.y * height - padY - expand;
					const w = Math.max(1, b.width * width + (padX + expand) * 2);
					const h = Math.max(1, b.height * height + (padY + expand) * 2);
					octx.beginPath();
					if (shape === "ellipse") octx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
					else {
						const rad = Math.min(r + Math.max(0, expand * .5), w / 2, h / 2);
						roundedRectPath(octx, x, y, w, h, rad);
					}
					octx.fill();
				}
			};
			if (softPx > 1) {
				const steps = 16;
				for (let i = steps; i >= 1; i--) {
					const t = i / steps;
					const smooth = t * t * (3 - 2 * t);
					drawCutout((1 - t) * softPx, smooth * (1 / (steps * .35)));
				}
			}
			drawCutout(0, 1);
			octx.restore();
		}
		ctx.globalAlpha = clamp(effect.opacity * env, 0, 1);
		ctx.drawImage(entry.canvas, 0, 0);
	}
	paint(ctx, width, height, effects, elapsedMs, resolveGeometry) {
		return paintWebVideoEffectsInternal(ctx, width, height, effects, elapsedMs, resolveGeometry, this);
	}
	clearCaches() {
		for (const item of this.#spotlightCache) item.key = "";
	}
	destroy() {
		for (const item of this.#spotlightCache) {
			item.canvas.width = 0;
			item.canvas.height = 0;
			item.ctx = null;
			item.key = "";
		}
		this.#spotlightCache.length = 0;
	}
};
function createEffectRenderer() {
	return new WebVideoEffectRenderer();
}
function paintWebVideoEffectsInternal(ctx, width, height, effects, elapsedMs, resolveGeometry, renderer) {
	if (effects.length === 0 || width <= 0 || height <= 0) return false;
	ctx.clearRect(0, 0, width, height);
	let painted = false;
	for (const effect of effects) {
		const env = envelopeAlpha(effect, elapsedMs);
		if (env <= 0) continue;
		painted = true;
		ctx.save();
		switch (effect.kind) {
			case "highlight": {
				const { boxes, words } = resolveBoxes(effect.id, effect.target, effect.visual, resolveGeometry);
				const padX = (effect.padding?.x ?? .004) * width;
				const padY = (effect.padding?.y ?? .004) * height;
				const radius = effect.radius ?? 6;
				ctx.globalCompositeOperation = effect.blend === "darken" ? "darken" : "source-over";
				ctx.fillStyle = hexToRgba(effect.color, effect.opacity * env);
				const drawHighlightBox = (rx, ry, rw, rh, alpha) => {
					if (rw <= 0 || rh <= 0 || alpha <= 0) return;
					ctx.fillStyle = hexToRgba(effect.color, effect.opacity * alpha);
					roundedRectPath(ctx, rx, ry, rw, rh, radius);
					ctx.fill();
					if (effect.bottom_border) {
						const bh = Math.max(1.5, (effect.bottom_border.height ?? .004) * height);
						ctx.fillStyle = hexToRgba(effect.bottom_border.color, (effect.bottom_border.opacity ?? .95) * alpha);
						ctx.fillRect(rx, ry + rh - bh, rw, bh);
					}
				};
				if (effect.words && effect.words.length > 0 && words && words.length > 0) for (const w of effect.words) {
					if (elapsedMs < w.start_ms || elapsedMs >= w.end_ms) continue;
					const wb = words[w.index];
					if (!wb) continue;
					const rh = wb.height * height + padY * 2;
					const wordPadX = Math.min(padX, rh * .12);
					const fadeIn = Math.min(80, Math.max(1, (w.end_ms - w.start_ms) * .25));
					const wordAlpha = clamp((elapsedMs - w.start_ms) / fadeIn, 0, 1);
					const rx = wb.x * width - wordPadX;
					const ry = wb.y * height - padY;
					const rw = wb.width * width + wordPadX * 2;
					drawHighlightBox(rx, ry, Math.max(1, rw), rh, env * wordAlpha);
				}
				else {
					const revealProg = effect.words && effect.words.length > 0 ? clamp(effect.words.filter((w) => elapsedMs >= w.start_ms).length / effect.words.length, 0, 1) : 1;
					for (const b of boxes) drawHighlightBox(b.x * width - padX, b.y * height - padY, (b.width * width + padX * 2) * revealProg, b.height * height + padY * 2, env);
				}
				break;
			}
			case "underline": {
				const { boxes, words } = resolveBoxes(effect.id, effect.target, effect.visual, resolveGeometry);
				const offsetPx = (effect.offset ?? 3) * (height / 720);
				const lineW = Math.max(1, effect.width * (height / 720));
				ctx.globalCompositeOperation = effect.blend === "darken" ? "darken" : "source-over";
				ctx.strokeStyle = hexToRgba(effect.color, effect.opacity * env);
				ctx.lineWidth = lineW;
				ctx.lineCap = "round";
				if (effect.style === "dashed") ctx.setLineDash([lineW * 3, lineW * 2]);
				const drawUnderlineSpan = (b, startFrac, endFrac) => {
					const s = clamp(startFrac, 0, 1);
					const e = clamp(endFrac, 0, 1);
					if (e <= s) return;
					const x1 = b.x * width + b.width * width * s;
					const x2 = b.x * width + b.width * width * e;
					const y = (b.y + b.height) * height + offsetPx;
					ctx.beginPath();
					ctx.moveTo(x1, y);
					ctx.lineTo(x2, y);
					ctx.stroke();
				};
				if (effect.words && effect.words.length > 0 && words && words.length > 0) for (const w of effect.words) {
					if (elapsedMs < w.start_ms) continue;
					const wb = words[w.index];
					if (!wb) continue;
					drawUnderlineSpan(wb, 0, w.end_ms > w.start_ms ? clamp((elapsedMs - w.start_ms) / (w.end_ms - w.start_ms), 0, 1) : 1);
				}
				else {
					const totalDur = Math.max(1, effect.end_ms - effect.start_ms);
					const inSpan = Math.max(1, Math.min(effect.in_ms ?? 350, totalDur));
					const outSpan = Math.max(0, Math.min(effect.out_ms ?? 0, totalDur));
					const wipeEnd = effect.words && effect.words.length > 0 ? clamp(effect.words.filter((w) => elapsedMs >= w.start_ms).length / effect.words.length, 0, 1) : applyEasing(clamp((elapsedMs - effect.start_ms) / inSpan, 0, 1), "ease-out");
					const wipeStart = outSpan > 0 && elapsedMs > effect.end_ms - outSpan ? applyEasing(clamp((elapsedMs - (effect.end_ms - outSpan)) / outSpan, 0, 1), "ease-in") : 0;
					const totalW = boxes.reduce((sum, b) => sum + Math.max(1e-4, b.width), 0);
					let cursor = 0;
					for (const b of boxes) {
						const segW = Math.max(1e-4, b.width);
						const segStart = cursor / totalW;
						const segEnd = (cursor + segW) / totalW;
						drawUnderlineSpan(b, (wipeStart - segStart) / (segEnd - segStart), (wipeEnd - segStart) / (segEnd - segStart));
						cursor += segW;
					}
				}
				break;
			}
			case "spotlight": {
				if (renderer) {
					renderer.paintSpotlight(ctx, width, height, effect, env, resolveGeometry);
					break;
				}
				const allBoxes = [];
				effect.targets.forEach((t, idx) => {
					allBoxes.push(...resolveBoxes(`${effect.id}:${idx}`, t, effect.visual, resolveGeometry).boxes);
				});
				const padX = (effect.padding?.x ?? .012) * width;
				const padY = (effect.padding?.y ?? .012) * height;
				const r = effect.radius ?? 14;
				const bg = effect.color ?? "#000000";
				const rawSoft = effect.softness ?? 0;
				const softPx = rawSoft > 1 ? rawSoft * (Math.min(width, height) / 720) : rawSoft * Math.min(width, height) * .45;
				const off = document.createElement("canvas");
				off.width = width;
				off.height = height;
				const octx = off.getContext("2d");
				if (octx) {
					octx.fillStyle = hexToRgba(bg, effect.opacity * env);
					octx.fillRect(0, 0, width, height);
					octx.globalCompositeOperation = "destination-out";
					const drawCutout = (expand, alpha) => {
						octx.fillStyle = `rgba(0,0,0,${clamp(alpha, 0, 1)})`;
						for (const b of allBoxes) {
							const x = b.x * width - padX - expand;
							const y = b.y * height - padY - expand;
							const w = Math.max(1, b.width * width + (padX + expand) * 2);
							const h = Math.max(1, b.height * height + (padY + expand) * 2);
							octx.beginPath();
							if (effect.shape === "ellipse") octx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
							else {
								const rad = Math.min(r + Math.max(0, expand * .5), w / 2, h / 2);
								roundedRectPath(octx, x, y, w, h, rad);
							}
							octx.fill();
						}
					};
					if (softPx > 1) {
						const steps = 16;
						for (let i = steps; i >= 1; i--) {
							const t = i / steps;
							const smooth = t * t * (3 - 2 * t);
							drawCutout((1 - t) * softPx, smooth * (1 / (steps * .35)));
						}
					}
					drawCutout(0, 1);
					ctx.drawImage(off, 0, 0);
				}
				break;
			}
			case "laser": {
				const resolvedPts = [];
				effect.points.forEach((pt, idx) => {
					const coord = resolveEndpoint(`${effect.id}:pt:${idx}`, pt, effect.visual, resolveGeometry);
					if (coord) resolvedPts.push({
						x: coord.x,
						y: coord.y,
						dwell_ms: pt.dwell_ms ?? 0
					});
				});
				if (resolvedPts.length === 0) break;
				const samplePos = (tMs) => sampleLaserPosition(resolvedPts, effect.start_ms, effect.end_ms, tMs, effect.interpolation ?? "linear");
				const trailMs = effect.trail_ms ?? 260;
				const steps = 28;
				const rPx = Math.max(2, effect.radius * (height / 720));
				if (trailMs > 0) {
					const trailPts = [];
					for (let i = steps; i >= 0; i--) {
						const sampleT = elapsedMs - trailMs * i / steps;
						if (sampleT < effect.start_ms) continue;
						const p = samplePos(sampleT);
						trailPts.push({
							x: p.x * width,
							y: p.y * height,
							frac: 1 - i / 29
						});
					}
					ctx.lineCap = "round";
					ctx.lineJoin = "round";
					for (let i = 1; i < trailPts.length; i++) {
						const a = trailPts[i - 1];
						const b = trailPts[i];
						ctx.strokeStyle = hexToRgba(effect.color, effect.opacity * env * b.frac * .65);
						ctx.lineWidth = Math.max(1, rPx * 1.6 * b.frac);
						ctx.beginPath();
						ctx.moveTo(a.x, a.y);
						ctx.lineTo(b.x, b.y);
						ctx.stroke();
					}
				}
				const head = samplePos(elapsedMs);
				const hx = head.x * width;
				const hy = head.y * height;
				const glow = (effect.glow ?? 14) * (height / 720);
				if (glow > 0) {
					const grad = ctx.createRadialGradient(hx, hy, rPx * .3, hx, hy, rPx + glow);
					grad.addColorStop(0, hexToRgba(effect.color, effect.opacity * env * .7));
					grad.addColorStop(1, hexToRgba(effect.color, 0));
					ctx.fillStyle = grad;
					ctx.beginPath();
					ctx.arc(hx, hy, rPx + glow, 0, Math.PI * 2);
					ctx.fill();
				}
				ctx.fillStyle = hexToRgba(effect.color, effect.opacity * env);
				ctx.beginPath();
				ctx.arc(hx, hy, rPx, 0, Math.PI * 2);
				ctx.fill();
				ctx.fillStyle = hexToRgba("#ffffff", .85 * env);
				ctx.beginPath();
				ctx.arc(hx, hy, rPx * .42, 0, Math.PI * 2);
				ctx.fill();
				break;
			}
			case "arrow": {
				const pFrom = resolveEndpoint(`${effect.id}:from`, effect.from, effect.visual, resolveGeometry);
				const pTo = resolveEndpoint(`${effect.id}:to`, effect.to, effect.visual, resolveGeometry);
				if (!pFrom || !pTo) break;
				const x1 = pFrom.x * width;
				const y1 = pFrom.y * height;
				const x2 = pTo.x * width;
				const y2 = pTo.y * height;
				const dx = x2 - x1;
				const dy = y2 - y1;
				const len = Math.hypot(dx, dy) || 1;
				const curve = effect.curve ?? 0;
				const cx = (x1 + x2) / 2 - dy / len * curve * len;
				const cy = (y1 + y2) / 2 + dx / len * curve * len;
				const drawDur = Math.max(1, Math.min(effect.in_ms ?? 320, effect.end_ms - effect.start_ms));
				const prog = applyEasing(clamp((elapsedMs - effect.start_ms) / drawDur, 0, 1), "ease-out");
				const qx = lerp(lerp(x1, cx, prog), lerp(cx, x2, prog), prog);
				const qy = lerp(lerp(y1, cy, prog), lerp(cy, y2, prog), prog);
				const c1x = lerp(x1, cx, prog);
				const c1y = lerp(y1, cy, prog);
				const lw = Math.max(1.5, effect.width * (height / 720));
				ctx.strokeStyle = hexToRgba(effect.color, effect.opacity * env);
				ctx.fillStyle = hexToRgba(effect.color, effect.opacity * env);
				ctx.lineWidth = lw;
				ctx.lineCap = "round";
				ctx.beginPath();
				ctx.moveTo(x1, y1);
				ctx.quadraticCurveTo(c1x, c1y, qx, qy);
				ctx.stroke();
				const tx = 2 * (1 - prog) * (cx - x1) + 2 * prog * (x2 - cx);
				const ty = 2 * (1 - prog) * (cy - y1) + 2 * prog * (y2 - cy);
				const angle = Math.atan2(ty, tx);
				const headLen = Math.max(10, lw * 3.6);
				ctx.beginPath();
				ctx.moveTo(qx, qy);
				ctx.lineTo(qx - headLen * Math.cos(angle - Math.PI / 6), qy - headLen * Math.sin(angle - Math.PI / 6));
				ctx.lineTo(qx - headLen * Math.cos(angle + Math.PI / 6), qy - headLen * Math.sin(angle + Math.PI / 6));
				ctx.closePath();
				ctx.fill();
				break;
			}
			case "stamp": {
				const { boxes } = resolveBoxes(effect.id, effect.target, effect.visual, resolveGeometry);
				if (boxes.length === 0) break;
				const pt = anchorPoint(boxes[0], effect.anchor ?? "top-right");
				const sx = pt.x * width;
				const sy = pt.y * height;
				const baseScale = (effect.scale ?? 1) * (height / 720);
				let popScale = 1;
				if (effect.motion === "pop") {
					const inMs = Math.max(1, effect.in_ms ?? 220);
					const p = clamp((elapsedMs - effect.start_ms) / inMs, 0, 1);
					popScale = p < .7 ? lerp(.5, 1.12, p / .7) : lerp(1.12, 1, (p - .7) / .3);
				}
				ctx.translate(sx, sy);
				if (effect.rotation_deg) ctx.rotate(effect.rotation_deg * Math.PI / 180);
				ctx.scale(popScale, popScale);
				ctx.globalAlpha = (effect.opacity ?? 1) * env;
				const fontSize = Math.round(15 * baseScale);
				ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
				const textW = effect.text ? ctx.measureText(effect.text).width : 0;
				const iconSize = effect.icon ? 18 * baseScale : 0;
				const gap = effect.icon && effect.text ? 7 * baseScale : 0;
				const padX = 12 * baseScale;
				const padY = 7 * baseScale;
				const pillW = padX * 2 + iconSize + gap + textW;
				const pillH = padY * 2 + Math.max(iconSize, fontSize * 1.15);
				roundedRectPath(ctx, -pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
				ctx.fillStyle = effect.background ?? "#0f172a";
				ctx.fill();
				ctx.strokeStyle = effect.color;
				ctx.lineWidth = Math.max(1.5, 2 * baseScale);
				ctx.stroke();
				let cursorX = -pillW / 2 + padX;
				if (effect.icon) {
					ctx.save();
					ctx.translate(cursorX + iconSize / 2, 0);
					drawStampIcon(ctx, effect.icon, iconSize, effect.color);
					ctx.restore();
					cursorX += iconSize + gap;
				}
				if (effect.text) {
					ctx.fillStyle = effect.color;
					ctx.textBaseline = "middle";
					ctx.textAlign = "left";
					ctx.fillText(effect.text, cursorX, 1);
				}
				break;
			}
			case "cursor": {
				const samples = effect.samples;
				if (!samples || samples.length === 0) break;
				let cx = samples[0].x;
				let cy = samples[0].y;
				if (elapsedMs >= samples[samples.length - 1].at_ms) {
					cx = samples[samples.length - 1].x;
					cy = samples[samples.length - 1].y;
				} else if (elapsedMs > samples[0].at_ms) {
					let i = 0;
					while (i < samples.length - 1 && samples[i + 1].at_ms <= elapsedMs) i++;
					const a = samples[i];
					const b = samples[i + 1];
					const span = Math.max(1, b.at_ms - a.at_ms);
					const t = clamp((elapsedMs - a.at_ms) / span, 0, 1);
					cx = lerp(a.x, b.x, t);
					cy = lerp(a.y, b.y, t);
				}
				const color = effect.color ?? "#38bdf8";
				const px = cx * width;
				const py = cy * height;
				const scale = height / 720;
				if (effect.clicks) for (const click of effect.clicks) {
					const dur = click.duration_ms ?? 450;
					const dt = elapsedMs - click.at_ms;
					if (dt < 0 || dt > dur) continue;
					const p = dt / dur;
					const r = lerp(4 * scale, 28 * scale, applyEasing(p, "ease-out"));
					ctx.strokeStyle = hexToRgba(color, (1 - p) * env * .9);
					ctx.lineWidth = Math.max(1.5, 2.5 * scale);
					ctx.beginPath();
					ctx.arc(click.x * width, click.y * height, r, 0, Math.PI * 2);
					ctx.stroke();
				}
				ctx.save();
				ctx.translate(px, py);
				ctx.scale(scale, scale);
				ctx.globalAlpha = env;
				ctx.beginPath();
				ctx.moveTo(0, 0);
				ctx.lineTo(0, 22);
				ctx.lineTo(5.5, 17);
				ctx.lineTo(10, 25);
				ctx.lineTo(13, 23.5);
				ctx.lineTo(8.5, 15.5);
				ctx.lineTo(16, 15.5);
				ctx.closePath();
				ctx.fillStyle = color;
				ctx.fill();
				ctx.strokeStyle = "#0b0f19";
				ctx.lineWidth = 1.6;
				ctx.stroke();
				ctx.restore();
				break;
			}
		}
		ctx.restore();
	}
	return painted;
}
// dist/bridge.js
const MAX_ID_LENGTH = 256;
const MAX_GEOMETRY_ITEMS = 2048;
const ALLOWED_SHORTCUT_KEYS = /* @__PURE__ */ new Map([
	[" ", " "],
	["Space", " "],
	["ArrowLeft", "ArrowLeft"],
	["ArrowRight", "ArrowRight"],
	["[", "["],
	["]", "]"],
	["m", "m"],
	["M", "M"],
	["c", "c"],
	["C", "C"],
	["t", "t"],
	["T", "T"],
	["/", "/"],
	["f", "f"],
	["F", "F"],
	["s", "s"],
	["S", "S"],
	["?", "?"],
	["Escape", "Escape"]
]);
function isPlainObject(value) {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function isViewOrStep(value) {
	return typeof value === "string" && value.length <= MAX_ID_LENGTH || typeof value === "number" && Number.isFinite(value);
}
function isNormalizedBox(value) {
	if (!isPlainObject(value)) return false;
	const { x, y, width, height } = value;
	return typeof x === "number" && Number.isFinite(x) && x >= -1 && x <= 2 && typeof y === "number" && Number.isFinite(y) && y >= -1 && y <= 2 && typeof width === "number" && Number.isFinite(width) && width >= 0 && width <= 2 && typeof height === "number" && Number.isFinite(height) && height >= 0 && height <= 2;
}
function sanitizeBoxList(value) {
	if (!Array.isArray(value) || value.length > MAX_GEOMETRY_ITEMS) return void 0;
	const out = [];
	for (const item of value) {
		if (!isNormalizedBox(item)) return void 0;
		out.push({
			x: item.x,
			y: item.y,
			width: item.width,
			height: item.height
		});
	}
	return out;
}
function parseExpectedOrigin(rawUrl) {
	if (!rawUrl) return void 0;
	try {
		const parsed = new URL(rawUrl);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return void 0;
		return parsed.origin && parsed.origin !== "null" ? parsed.origin : void 0;
	} catch {
		return;
	}
}
/**
* Validates `event.origin` against an expected origin while accounting for
* opaque `'null'` origins produced when iframe sandboxing omits `allow-same-origin`.
* Callers must always verify `event.source` against the expected window as well.
*/
function isAllowedMessageOrigin(actualOrigin, expectedOrigin, options) {
	if (!expectedOrigin) return true;
	if (actualOrigin === "null") return Boolean(options?.allowOpaque);
	return actualOrigin === expectedOrigin;
}
function parseHostCommand(data) {
	if (!isPlainObject(data) || data.type !== "webvideo:cmd" || typeof data.command !== "string") return;
	switch (data.command) {
		case "play":
		case "pause":
		case "restart": return { command: data.command };
		case "seek": return typeof data.ms === "number" && Number.isFinite(data.ms) && data.ms >= 0 ? {
			command: "seek",
			ms: data.ms
		} : void 0;
		case "setRate": return typeof data.rate === "number" && Number.isFinite(data.rate) && data.rate >= .25 && data.rate <= 4 ? {
			command: "setRate",
			rate: data.rate
		} : void 0;
		case "setMuted": return typeof data.muted === "boolean" ? {
			command: "setMuted",
			muted: data.muted
		} : void 0;
		case "setVolume": return typeof data.volume === "number" && Number.isFinite(data.volume) && data.volume >= 0 && data.volume <= 1 ? {
			command: "setVolume",
			volume: data.volume
		} : void 0;
		case "setChapter": return typeof data.chapterId === "string" && data.chapterId.length <= MAX_ID_LENGTH ? {
			command: "setChapter",
			chapterId: data.chapterId
		} : void 0;
		case "setCut": return typeof data.cutId === "string" && data.cutId.length <= MAX_ID_LENGTH ? {
			command: "setCut",
			cutId: data.cutId
		} : void 0;
		case "setLang": return typeof data.lang === "string" && data.lang.length <= MAX_ID_LENGTH ? {
			command: "setLang",
			lang: data.lang
		} : void 0;
		case "setAppearance": {
			const out = { command: "setAppearance" };
			let hasField = false;
			if ("theme" in data) {
				if (data.theme === null || data.theme === void 0) out.theme = "dark";
				else if (data.theme === "dark" || data.theme === "light") out.theme = data.theme;
				else return;
				hasField = true;
			}
			if ("accent" in data) {
				if (data.accent !== null && data.accent !== void 0 && (typeof data.accent !== "string" || data.accent.length > 32)) return;
				out.accent = data.accent ?? null;
				hasField = true;
			}
			return hasField ? out : void 0;
		}
		default: return;
	}
}
function parseViewApplied(data) {
	if (!isPlainObject(data) || data.type !== "webvideo:applied") return void 0;
	if (data.view !== void 0 && !isViewOrStep(data.view)) return void 0;
	if (data.step !== void 0 && !isViewOrStep(data.step)) return void 0;
	return {
		view: data.view,
		step: data.step
	};
}
function parseViewNavigate(data) {
	if (!isPlainObject(data) || data.type !== "webvideo:navigate") return void 0;
	if (data.view !== void 0 && !isViewOrStep(data.view)) return void 0;
	if (data.step !== void 0 && !isViewOrStep(data.step)) return void 0;
	return {
		view: data.view,
		step: data.step
	};
}
function parseViewKey(data) {
	if (!isPlainObject(data) || data.type !== "webvideo:key" || typeof data.key !== "string") return void 0;
	const normalized = ALLOWED_SHORTCUT_KEYS.get(data.key);
	if (!normalized) return void 0;
	if (data.code !== void 0 && (typeof data.code !== "string" || data.code.length > 64)) return void 0;
	return data.code !== void 0 ? {
		key: normalized,
		code: data.code
	} : { key: normalized };
}
function parseViewGeometry(data, allowedTargetIds) {
	if (!isPlainObject(data) || data.type !== "webvideo:geometry") return void 0;
	if (typeof data.requestId !== "string" || data.requestId.length === 0 || data.requestId.length > MAX_ID_LENGTH) return;
	if (!isPlainObject(data.geometry)) return void 0;
	const geometry = Object.create(null);
	for (const key of Object.keys(data.geometry)) {
		if (!allowedTargetIds.has(key)) continue;
		const raw = data.geometry[key];
		if (!isPlainObject(raw)) continue;
		const cleaned = {};
		if (raw.box !== void 0) {
			if (!isNormalizedBox(raw.box)) continue;
			cleaned.box = {
				x: raw.box.x,
				y: raw.box.y,
				width: raw.box.width,
				height: raw.box.height
			};
		}
		if (raw.boxes !== void 0) {
			const boxes = sanitizeBoxList(raw.boxes);
			if (!boxes) continue;
			cleaned.boxes = boxes;
		}
		if (raw.words !== void 0) {
			const words = sanitizeBoxList(raw.words);
			if (!words) continue;
			cleaned.words = words;
		}
		if (cleaned.box || cleaned.boxes || cleaned.words) geometry[key] = cleaned;
	}
	return {
		requestId: data.requestId,
		geometry
	};
}
// dist/stage.js
function createLayerDomCache(zIndex, effectZ) {
	return {
		display: "none",
		zIndex: String(zIndex),
		left: "",
		top: "",
		width: "",
		height: "",
		opacity: "",
		borderRadius: "",
		background: "",
		shadow: false,
		mixBlendMode: "",
		filter: "",
		backdropFilter: "",
		clipPath: "",
		maskImage: "",
		transform: "",
		innerTransformOrigin: "",
		innerTransform: "",
		effZIndex: String(effectZ),
		effLeft: "",
		effTop: "",
		effWidth: "",
		effHeight: "",
		effOpacity: "",
		effTransform: "",
		effClipPath: "",
		interactive: false,
		subLeft: "",
		subTop: "",
		appliedStaticVisualId: void 0,
		appliedLayoutGen: -1,
		lastWidthPx: 0,
		lastHeightPx: 0
	};
}
const MUSIC_RESUME_CROSSFADE_SEC = .15;
const CROSSFADE_SAMPLES = 32;
function syncClipParameters(ctx, active, rate, gain) {
	if (active.playbackRate !== rate) {
		active.source.playbackRate.value = rate;
		active.playbackRate = rate;
	}
	if (active.fadeIn && !active.pausedContinue) {
		if (ctx.currentTime < active.fadeIn.untilSec) return;
		active.fadeIn = void 0;
	}
	if (active.targetGain === gain) return;
	const at = Math.max(ctx.currentTime, active.fadeIn?.untilSec ?? 0);
	active.gain.gain.setTargetAtTime(gain, at, active.prepared.isMusic ? .03 : .015);
	active.targetGain = gain;
}
function syncChildGain(ctx, sub, gain) {
	if (sub.targetGain === gain) return;
	sub.gainNode?.gain.setTargetAtTime(gain, ctx.currentTime, .015);
	sub.targetGain = gain;
}
function buildEqualPowerFadeOut(fromGain) {
	const curve = new Float32Array(CROSSFADE_SAMPLES);
	for (let i = 0; i < CROSSFADE_SAMPLES; i++) {
		const t = i / 31;
		curve[i] = Math.max(0, fromGain * Math.cos(t * Math.PI * .5));
	}
	return curve;
}
function buildEqualPowerFadeIn(toGain) {
	const curve = new Float32Array(CROSSFADE_SAMPLES);
	for (let i = 0; i < CROSSFADE_SAMPLES; i++) {
		const t = i / 31;
		curve[i] = Math.max(0, toGain * Math.sin(t * Math.PI * .5));
	}
	return curve;
}
function filterInteractionForSurface(inter, allowReveal) {
	if (allowReveal) return inter;
	if (inter.kind === "choice") {
		const usable = (inter.choices ?? []).filter((ch) => ch.action.kind !== "reveal");
		if (usable.length === 0) return void 0;
		return usable.length === (inter.choices?.length ?? 0) ? inter : {
			...inter,
			choices: usable
		};
	}
	if (inter.action?.kind === "reveal") return void 0;
	return inter;
}
function createWebVideoStage(options) {
	const { manifest, manifestUrl, stageEl, ancestorUrls, depth, playMusic, host } = options;
	const maxDepth = options.maxDepth ?? 2;
	let allowReveal = options.allowReveal ?? depth === 0;
	const surfaceInteractions = [];
	const activeInteractions = [];
	let activeFromMs = 0;
	let activeUntilMs = 0;
	const rebuildSurfaceInteractions = () => {
		activeFromMs = activeUntilMs = 0;
		activeInteractions.length = 0;
		surfaceInteractions.length = 0;
		for (const inter of manifest.interactions ?? []) {
			const filtered = filterInteractionForSurface(inter, allowReveal);
			if (filtered) surfaceInteractions.push(filtered);
		}
	};
	rebuildSurfaceInteractions();
	const stageGroup = options.stageGroup ?? (() => {
		const el = document.createElement("div");
		el.className = "wv-stage-group";
		stageEl.appendChild(el);
		return el;
	})();
	const stageEffectsCanvas = options.stageEffectsCanvas ?? (() => {
		const el = document.createElement("canvas");
		el.className = "wv-stage-effects";
		stageGroup.appendChild(el);
		return el;
	})();
	const frameGroup = options.frameGroup ?? (() => {
		const el = document.createElement("div");
		el.className = "wv-frame-group";
		stageEl.appendChild(el);
		return el;
	})();
	const interactionsHost = options.interactionsHost ?? (() => {
		const el = document.createElement("div");
		el.className = "wv-interactions";
		stageEl.appendChild(el);
		return el;
	})();
	let destroyed = false;
	let stagePxW = manifest.viewport.width;
	let stagePxH = manifest.viewport.height;
	let lastRenderedNowMs = 0;
	let lastInteractionPlayMs;
	let includeInteractionStartNext = false;
	const timeline = options.prepared ?? prepareTimeline(manifest, manifestUrl);
	const stackOrder = timeline.stackOrder;
	const effectRenderer = createEffectRenderer();
	stageEffectsCanvas.style.zIndex = String(stackOrder.stageEffectsZ);
	stageGroup.style.transformOrigin = "50% 50%";
	stageGroup.style.transform = "";
	let lastStageTransform = "";
	let stageEffectsDirty = false;
	let stageEffectsVisible = false;
	let stageEffectsStaticKey = "";
	let geomVersion = 0;
	stageEffectsCanvas.style.display = "none";
	const htmlPool = [];
	const mediaLayers = /* @__PURE__ */ new Map();
	const subVideos = /* @__PURE__ */ new Map();
	let projectedSpeech;
	let mixedSpeech;
	const imageCache = /* @__PURE__ */ new Map();
	const visualsById = timeline.rawVisualsById;
	const visualsWithEffects = timeline.visualsWithEffects;
	const triggeredPauses = /* @__PURE__ */ new Set();
	const renderedInteractions = /* @__PURE__ */ new Map();
	let lastCam = {
		scale: 1,
		tx: 0,
		ty: 0
	};
	const audioBufferCache = /* @__PURE__ */ new Map();
	const failedAudioUrls = /* @__PURE__ */ new Set();
	const rawAudioCache = /* @__PURE__ */ new Map();
	const pendingAudioFetches = /* @__PURE__ */ new Map();
	const pendingAudioDecodes = /* @__PURE__ */ new Map();
	const activeAudioSources = /* @__PURE__ */ new Map();
	const endedDuringPauseIds = /* @__PURE__ */ new Set();
	const fadingAudioSources = /* @__PURE__ */ new Set();
	let measureSeq = 0;
	let layoutGen = 0;
	const pendingMeasureVisual = /* @__PURE__ */ new Map();
	function retirePendingMeasurements(entry) {
		if (!entry) {
			pendingMeasureVisual.clear();
			return;
		}
		for (const [reqId, pending] of pendingMeasureVisual.entries()) if (pending.entry === entry) pendingMeasureVisual.delete(reqId);
	}
	const cacheBust = options.cacheBust;
	const withCacheBust = (href) => {
		if (!cacheBust) return href;
		try {
			const u = new URL(href);
			u.searchParams.set("_wv_rev", cacheBust);
			return u.href;
		} catch {
			return href;
		}
	};
	const assetUrl = (rel) => withCacheBust(new URL(rel, manifestUrl).href);
	const allowedProxyOrigin = options.proxyOrigin && typeof window !== "undefined" && manifestUrl.origin === window.location.origin ? options.proxyOrigin : void 0;
	const htmlViewUrl = (rel) => {
		const resolved = resolveSameOriginHtmlUrl(rel, manifestUrl, allowedProxyOrigin);
		return resolved ? withCacheBust(resolved.href) : void 0;
	};
	function createLayerDom(space, wrapperZ, effectZ) {
		const wrapper = document.createElement("div");
		wrapper.className = "wv-layer";
		wrapper.style.zIndex = String(wrapperZ);
		wrapper.style.display = "none";
		const effectCanvas = document.createElement("canvas");
		effectCanvas.className = "wv-effect-canvas";
		effectCanvas.width = 1;
		effectCanvas.height = 1;
		effectCanvas.style.zIndex = String(effectZ);
		effectCanvas.style.display = "none";
		const parent = space === "frame" ? frameGroup : stageGroup;
		parent.appendChild(wrapper);
		parent.appendChild(effectCanvas);
		return {
			wrapper,
			effectCanvas
		};
	}
	function requestHtmlMeasurements(entry, visualId) {
		const targets = timeline.measureTargetsByVisual.get(visualId);
		if (!targets || targets.length === 0) return;
		for (const [reqId, pending] of pendingMeasureVisual.entries()) {
			if (pending.entry !== entry) continue;
			if (pending.visualId === visualId && pending.view === entry.lastView && pending.step === entry.lastStep && pending.layoutGen === layoutGen) return;
			pendingMeasureVisual.delete(reqId);
		}
		const requestId = `m-${depth}-${++measureSeq}`;
		pendingMeasureVisual.set(requestId, {
			entry,
			visualId,
			view: entry.lastView,
			step: entry.lastStep,
			layoutGen,
			targetIds: new Set(targets.map((t) => t.id))
		});
		entry.iframe.contentWindow?.postMessage({
			type: "webvideo:measure",
			requestId,
			view: entry.lastView,
			step: entry.lastStep,
			targets
		}, "*");
	}
	async function loadSubVideo(sub) {
		const v = sub.visual;
		try {
			let childUrl = resolveHttpUrl(v.src, manifestUrl);
			if (!childUrl) throw new Error(`Unsupported nested WebVideo URL: ${v.src}`);
			let canonical = assertValidSubVideoNesting(childUrl.href, ancestorUrls, depth + 1, maxDepth);
			const stripCacheBust = (u) => {
				if (!cacheBust) return u;
				const clean = new URL(u.href);
				clean.searchParams.delete("_wv_rev");
				return clean;
			};
			const res = await fetch(withCacheBust(childUrl.href), cacheBust ? { cache: "no-store" } : void 0);
			if (!res.ok) throw new Error(`HTTP ${res.status} loading ${childUrl.href}`);
			if (res.url) {
				const resolvedFinal = resolveHttpUrl(res.url, childUrl);
				if (!resolvedFinal) throw new Error(`Unsupported redirected nested WebVideo URL: ${res.url}`);
				childUrl = stripCacheBust(resolvedFinal);
				canonical = assertValidSubVideoNesting(childUrl.href, ancestorUrls, depth + 1, maxDepth);
			}
			const data = await res.json();
			const validationErr = validateWebVideoManifest(data);
			if (validationErr || !isWebVideoManifest(data)) throw new Error(`Nested manifest "${childUrl.href}" is invalid: ${validationErr ?? "failed validation"}`);
			let childManifest = data;
			if (v.lang && childManifest.locales && v.lang.toLowerCase() !== (childManifest.lang ?? "").toLowerCase()) {
				const loc = childManifest.locales.find((l) => l.lang.toLowerCase() === v.lang.toLowerCase());
				if (loc) {
					const nextChildUrl = resolveHttpUrl(loc.src, childUrl);
					if (!nextChildUrl) throw new Error(`Unsupported nested locale URL: ${loc.src}`);
					childUrl = nextChildUrl;
					canonical = assertValidSubVideoNesting(childUrl.href, ancestorUrls, depth + 1, maxDepth);
					const locRes = await fetch(withCacheBust(childUrl.href), cacheBust ? { cache: "no-store" } : void 0);
					if (!locRes.ok) throw new Error(`HTTP ${locRes.status} loading ${childUrl.href}`);
					if (locRes.url) {
						const resolvedLocFinal = resolveHttpUrl(locRes.url, childUrl);
						if (!resolvedLocFinal) throw new Error(`Unsupported redirected nested locale URL: ${locRes.url}`);
						childUrl = stripCacheBust(resolvedLocFinal);
						canonical = assertValidSubVideoNesting(childUrl.href, ancestorUrls, depth + 1, maxDepth);
					}
					const locData = await locRes.json();
					const locErr = validateWebVideoManifest(locData);
					if (locErr || !isWebVideoManifest(locData)) throw new Error(`Nested localized manifest "${childUrl.href}" is invalid: ${locErr ?? "failed validation"}`);
					childManifest = locData;
				}
			}
			validateVisualParentGraph(childManifest.visuals);
			if (destroyed) return;
			const childCut = v.cut ? childManifest.cuts?.find((c) => c.id === v.cut) : void 0;
			sub.cutIntervals = childCut ? resolveCutIntervals(childManifest.chapters, childCut) : void 0;
			const nextAncestors = new Set(ancestorUrls);
			nextAncestors.add(canonical);
			const childStage = createWebVideoStage({
				manifest: childManifest,
				manifestUrl: childUrl,
				cacheBust,
				proxyOrigin: allowedProxyOrigin,
				stageEl: sub.subStageEl,
				ancestorUrls: nextAncestors,
				depth: depth + 1,
				maxDepth,
				playMusic: Boolean(v.music),
				allowReveal: false,
				host: {
					ensureAudioContext: host.ensureAudioContext,
					getAudioContext: host.getAudioContext,
					getDestinationNode: () => {
						const ctx = host.ensureAudioContext();
						const parentDest = host.getDestinationNode();
						if (!ctx || !parentDest) return void 0;
						if (!sub.gainNode) {
							sub.gainNode = ctx.createGain();
							sub.gainNode.gain.value = sub.targetGain;
							sub.gainNode.connect(parentDest);
						}
						return sub.gainNode;
					},
					getAudioState: host.getAudioState,
					onInteractionAction: (inter, action, choice) => {
						if ((choice?.action ?? action)?.kind === "reveal") return;
						const resolveChildChapterMs = (id) => {
							const ch = (childManifest.chapters ?? []).find((c) => c.id === id);
							if (ch) return sub.cutIntervals && sub.cutIntervals.length > 0 ? firstIncludedTimeForChapter(sub.cutIntervals, ch) : ch.start_ms;
							return childManifest.visuals.find((item) => item.id === id)?.start_ms;
						};
						const mapChildAction = (act) => {
							if (!act) return void 0;
							if (act.kind === "seek") {
								const rawChildTarget = act.chapter !== void 0 ? resolveChildChapterMs(act.chapter) : act.at_ms;
								const childTarget = rawChildTarget !== void 0 && sub.cutIntervals && sub.cutIntervals.length > 0 ? snapSourceTimeToCut(sub.cutIntervals, rawChildTarget).timeMs : rawChildTarget;
								const parentMs = childTarget !== void 0 ? mapChildTimeToParent(v, childTarget, sub.cutIntervals, lastRenderedNowMs) : void 0;
								if (parentMs === void 0) return void 0;
								return {
									kind: "seek",
									at_ms: parentMs
								};
							}
							return act;
						};
						const mappedEndMs = mapChildTimeToParent(v, inter.end_ms, sub.cutIntervals, lastRenderedNowMs) ?? v.end_ms;
						const mappedInter = {
							...inter,
							end_ms: mappedEndMs
						};
						if (choice) {
							const mappedAction = mapChildAction(choice.action);
							if (!mappedAction) return;
							const mappedChoice = {
								...choice.id !== void 0 ? { id: choice.id } : {},
								label: choice.label,
								action: mappedAction
							};
							host.onInteractionAction?.(mappedInter, mappedAction, mappedChoice);
							return;
						}
						const mappedAction = mapChildAction(action);
						if (action?.kind === "seek" && !mappedAction) return;
						host.onInteractionAction?.(mappedInter, mappedAction);
					},
					onPauseRequest: (childPauseAtMs) => {
						const parentMs = childPauseAtMs !== void 0 ? mapChildTimeToParent(v, childPauseAtMs, sub.cutIntervals, lastRenderedNowMs) : void 0;
						host.onPauseRequest?.(parentMs);
					},
					onNavigate: (childTargetMs) => {
						const parentMs = mapChildTimeToParent(v, childTargetMs, sub.cutIntervals, lastRenderedNowMs);
						if (parentMs !== void 0) host.onNavigate?.(parentMs);
					},
					onShortcutKey: host.onShortcutKey,
					onSubStageLoaded: () => onSubStageLoaded(sub)
				}
			});
			sub.stage = childStage;
			childStage.preloadAudio();
			onSubStageLoaded(sub);
		} catch (err) {
			sub.error = err instanceof Error ? err.message : String(err);
		}
	}
	stageEl.style.background = manifest.background ?? "#0b0f19";
	for (const pv of timeline.visualsOrdered) {
		const v = pv.visual;
		if (v.kind === "svg") {
			const u = assetUrl(v.src);
			if (!imageCache.has(u)) {
				const img = new Image();
				img.src = u;
				img.decode?.().catch(() => {});
				imageCache.set(u, img);
			}
		} else if (v.kind === "image") {
			const urls = pv.imageFrames ? pv.imageFrames.map((f) => f.url) : v.src ? [assetUrl(v.src)] : [];
			for (const u of urls) if (!imageCache.has(u)) {
				const img = new Image();
				img.src = u;
				img.decode?.().catch(() => {});
				imageCache.set(u, img);
			}
		}
	}
	const htmlBySrc = /* @__PURE__ */ new Map();
	for (const pv of timeline.htmlVisuals) {
		const hv = pv.visual;
		const u = htmlViewUrl(hv.src);
		if (!u) continue;
		const list = htmlBySrc.get(u) ?? [];
		list.push(hv);
		htmlBySrc.set(u, list);
	}
	for (const [src, list] of htmlBySrc.entries()) {
		const events = [];
		for (const hv of list) {
			events.push({
				t: hv.start_ms,
				delta: 1
			});
			events.push({
				t: hv.end_ms,
				delta: -1
			});
		}
		events.sort((a, b) => a.t - b.t || a.delta - b.delta);
		let cur = 0;
		let peak = 1;
		for (const ev of events) {
			cur += ev.delta;
			if (cur > peak) peak = cur;
		}
		for (let i = 0; i < peak; i++) {
			const sample = list[0];
			const sampleStack = stackOrder.byId.get(sample.id) ?? {
				wrapperZ: 2,
				effectZ: 3
			};
			const { wrapper, effectCanvas } = createLayerDom(sample.space ?? "stage", sampleStack.wrapperZ, sampleStack.effectZ);
			const iframe = document.createElement("iframe");
			iframe.title = sample.title ?? sample.id;
			iframe.style.opacity = "0";
			iframe.style.transition = "opacity 120ms ease";
			const expectedOrigin = parseExpectedOrigin(src);
			if (expectedOrigin && typeof window !== "undefined" && expectedOrigin !== window.location.origin) iframe.sandbox.add("allow-scripts", "allow-same-origin", "allow-forms", "allow-popups", "allow-popups-to-escape-sandbox");
			const entry = {
				src,
				expectedOrigin,
				iframe,
				wrapper,
				effectCanvas,
				dom: createLayerDomCache(sampleStack.wrapperZ, sampleStack.effectZ),
				effectCanvasDirty: false,
				effectCanvasVisible: false,
				effectStaticKey: "",
				loaded: false,
				ready: false,
				measured: /* @__PURE__ */ new Map()
			};
			iframe.addEventListener("load", () => {
				if (destroyed) return;
				entry.loaded = true;
				retirePendingMeasurements(entry);
				entry.measured.clear();
				setTimeout(() => {
					if (!entry.ready) {
						entry.ready = true;
						entry.iframe.style.opacity = "1";
					}
				}, 120);
				try {
					const fonts = iframe.contentDocument?.fonts;
					if (fonts && typeof fonts.ready?.then === "function") fonts.ready.then(() => {
						if (entry.assignedVisualId) requestHtmlMeasurements(entry, entry.assignedVisualId);
					});
				} catch {}
				const st = host.getAudioState();
				renderFrame(lastRenderedNowMs, true, st.playing, st.rate, st.muted, st.volume);
				if (entry.assignedVisualId) requestHtmlMeasurements(entry, entry.assignedVisualId);
			});
			iframe.src = src;
			wrapper.appendChild(iframe);
			htmlPool.push(entry);
		}
	}
	const initialMuted = host.getAudioState().muted;
	for (const pv of timeline.visualsOrdered) {
		const v = pv.visual;
		if (v.kind === "html") continue;
		const vStack = pv.stack;
		const { wrapper, effectCanvas } = createLayerDom(v.space ?? "stage", vStack.wrapperZ, vStack.effectZ);
		const inner = document.createElement("div");
		inner.className = "wv-layer-crop";
		wrapper.appendChild(inner);
		if (v.kind === "webvideo") {
			const subStageEl = document.createElement("div");
			subStageEl.className = "wv-substage";
			inner.appendChild(subStageEl);
			const sub = {
				prepared: pv,
				visual: v,
				wrapper,
				inner,
				subStageEl,
				targetGain: v.muted ? 0 : clamp(v.volume ?? 1, 0, 2),
				effectCanvas,
				dom: createLayerDomCache(vStack.wrapperZ, vStack.effectZ),
				effectCanvasDirty: false,
				effectCanvasVisible: false,
				effectStaticKey: ""
			};
			subVideos.set(v.id, sub);
			loadSubVideo(sub);
			continue;
		}
		let el;
		if (v.kind === "video") {
			const vid = document.createElement("video");
			vid.src = assetUrl(v.src);
			if (manifest.poster) vid.poster = assetUrl(manifest.poster);
			vid.playsInline = true;
			vid.preload = "auto";
			vid.muted = v.muted ?? initialMuted;
			vid.style.objectFit = v.fit ?? "contain";
			el = vid;
		} else {
			const img = document.createElement("img");
			img.alt = v.title ?? v.id;
			img.decoding = "async";
			img.style.objectFit = v.fit ?? "contain";
			if (v.kind === "svg") img.src = assetUrl(v.src);
			else if (v.src) img.src = assetUrl(v.src);
			else if (pv.imageFrames && pv.imageFrames.length > 0) img.src = pv.imageFrames[0].url;
			el = img;
		}
		inner.appendChild(el);
		mediaLayers.set(v.id, {
			prepared: pv,
			visual: v,
			wrapper,
			inner,
			el,
			effectCanvas,
			dom: createLayerDomCache(vStack.wrapperZ, vStack.effectZ),
			effectCanvasDirty: false,
			effectCanvasVisible: false,
			effectStaticKey: ""
		});
	}
	function applyLayerTransform(wrapper, effectCanvas, dom, pv, nowMs, innerCrop) {
		const visual = pv.visual;
		if (pv.isStaticEffective && dom.display === "block" && dom.appliedStaticVisualId === visual.id && dom.appliedLayoutGen === layoutGen) return {
			widthPx: dom.lastWidthPx,
			heightPx: dom.lastHeightPx
		};
		const st = evaluatePreparedVisualState(timeline, pv, nowMs);
		const leftPx = (st.box.x + st.offsetX) * stagePxW;
		const topPx = (st.box.y + st.offsetY) * stagePxH;
		const widthPx = st.box.width * stagePxW;
		const heightPx = st.box.height * stagePxH;
		dom.lastWidthPx = widthPx;
		dom.lastHeightPx = heightPx;
		dom.appliedLayoutGen = layoutGen;
		dom.appliedStaticVisualId = pv.isStaticEffective ? visual.id : void 0;
		const radiusPx = st.radius * Math.min(widthPx, heightPx);
		const parent = (visual.space ?? "stage") === "frame" ? frameGroup : stageGroup;
		if (wrapper.parentElement !== parent) {
			parent.appendChild(wrapper);
			parent.appendChild(effectCanvas);
		}
		const layerStack = pv.stack;
		const styleRec = wrapper.style;
		if (dom.display !== "block") {
			dom.display = "block";
			wrapper.style.display = "block";
		}
		const zStr = String(layerStack.wrapperZ);
		if (dom.zIndex !== zStr) {
			dom.zIndex = zStr;
			wrapper.style.zIndex = zStr;
		}
		const leftStr = `${leftPx}px`;
		if (dom.left !== leftStr) {
			dom.left = leftStr;
			wrapper.style.left = leftStr;
		}
		const topStr = `${topPx}px`;
		if (dom.top !== topStr) {
			dom.top = topStr;
			wrapper.style.top = topStr;
		}
		const widthStr = `${widthPx}px`;
		if (dom.width !== widthStr) {
			dom.width = widthStr;
			wrapper.style.width = widthStr;
		}
		const heightStr = `${heightPx}px`;
		if (dom.height !== heightStr) {
			dom.height = heightStr;
			wrapper.style.height = heightStr;
		}
		const opacityStr = String(st.opacity);
		if (dom.opacity !== opacityStr) {
			dom.opacity = opacityStr;
			wrapper.style.opacity = opacityStr;
		}
		const radiusStr = `${radiusPx}px`;
		if (dom.borderRadius !== radiusStr) {
			dom.borderRadius = radiusStr;
			wrapper.style.borderRadius = radiusStr;
		}
		if (dom.background !== pv.backgroundCss) {
			dom.background = pv.backgroundCss;
			wrapper.style.background = pv.backgroundCss;
		}
		const hasShadow = Boolean(visual.shadow);
		if (dom.shadow !== hasShadow) {
			dom.shadow = hasShadow;
			wrapper.classList.toggle("wv-shadow", hasShadow);
		}
		if (dom.mixBlendMode !== pv.blendCss) {
			dom.mixBlendMode = pv.blendCss;
			styleRec.mixBlendMode = pv.blendCss;
		}
		let filterCss = "";
		if (st.blur > .001) filterCss = pv.staticFilterParts.length > 0 ? `blur(${st.blur.toFixed(2)}px) ${pv.staticFilterParts.join(" ")}` : `blur(${st.blur.toFixed(2)}px)`;
		else if (pv.staticFilterParts.length > 0) filterCss = pv.staticFilterParts.join(" ");
		if (dom.filter !== filterCss) {
			dom.filter = filterCss;
			styleRec.filter = filterCss;
		}
		if (dom.backdropFilter !== pv.backdropBlurCss) {
			dom.backdropFilter = pv.backdropBlurCss;
			styleRec.backdropFilter = pv.backdropBlurCss;
			styleRec.webkitBackdropFilter = pv.backdropBlurCss;
		}
		const clipCss = st.clipInset ? `inset(${(st.clipInset.top * 100).toFixed(3)}% ${(st.clipInset.right * 100).toFixed(3)}% ${(st.clipInset.bottom * 100).toFixed(3)}% ${(st.clipInset.left * 100).toFixed(3)}%)` : "";
		if (dom.clipPath !== clipCss) {
			dom.clipPath = clipCss;
			styleRec.clipPath = clipCss;
		}
		const maskCss = cacheBust && visual.mask?.kind === "svg" ? formatMaskCss(visual.mask, assetUrl) : pv.maskCss;
		if (dom.maskImage !== maskCss) {
			dom.maskImage = maskCss;
			styleRec.maskImage = maskCss;
			styleRec.webkitMaskImage = maskCss;
			const maskSize = maskCss ? "100% 100%" : "";
			const maskRepeat = maskCss ? "no-repeat" : "";
			const maskPos = maskCss ? "center" : "";
			styleRec.maskSize = maskSize;
			styleRec.webkitMaskSize = maskSize;
			styleRec.maskRepeat = maskRepeat;
			styleRec.webkitMaskRepeat = maskRepeat;
			styleRec.maskPosition = maskPos;
			styleRec.webkitMaskPosition = maskPos;
		}
		let transformStr = "";
		if (st.scale !== 1 && st.rotationDeg !== 0) transformStr = `scale(${st.scale}) rotate(${st.rotationDeg}deg)`;
		else if (st.scale !== 1) transformStr = `scale(${st.scale})`;
		else if (st.rotationDeg !== 0) transformStr = `rotate(${st.rotationDeg}deg)`;
		if (dom.transform !== transformStr) {
			dom.transform = transformStr;
			wrapper.style.transform = transformStr;
		}
		if (innerCrop) {
			if (st.crop) {
				const sx = 1 / Math.max(.01, st.crop.width);
				const sy = 1 / Math.max(.01, st.crop.height);
				if (dom.innerTransformOrigin !== "0 0") {
					dom.innerTransformOrigin = "0 0";
					innerCrop.style.transformOrigin = "0 0";
				}
				const innerT = `scale(${sx}, ${sy}) translate(${-st.crop.x * 100}%, ${-st.crop.y * 100}%)`;
				if (dom.innerTransform !== innerT) {
					dom.innerTransform = innerT;
					innerCrop.style.transform = innerT;
				}
			} else if (dom.innerTransform !== "") {
				dom.innerTransform = "";
				innerCrop.style.transform = "";
			}
		}
		if (visualsWithEffects.has(visual.id)) {
			const effStyleRec = effectCanvas.style;
			const effZ = String(layerStack.effectZ);
			if (dom.effZIndex !== effZ) {
				dom.effZIndex = effZ;
				effectCanvas.style.zIndex = effZ;
			}
			if (dom.effLeft !== leftStr) {
				dom.effLeft = leftStr;
				effectCanvas.style.left = leftStr;
			}
			if (dom.effTop !== topStr) {
				dom.effTop = topStr;
				effectCanvas.style.top = topStr;
			}
			if (dom.effWidth !== widthStr) {
				dom.effWidth = widthStr;
				effectCanvas.style.width = widthStr;
			}
			if (dom.effHeight !== heightStr) {
				dom.effHeight = heightStr;
				effectCanvas.style.height = heightStr;
			}
			if (dom.effOpacity !== opacityStr) {
				dom.effOpacity = opacityStr;
				effectCanvas.style.opacity = opacityStr;
			}
			if (dom.effTransform !== transformStr) {
				dom.effTransform = transformStr;
				effectCanvas.style.transform = transformStr;
			}
			if (dom.effClipPath !== clipCss) {
				dom.effClipPath = clipCss;
				effStyleRec.clipPath = clipCss;
			}
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			const cw = Math.max(1, Math.round(widthPx * dpr));
			const ch = Math.max(1, Math.round(heightPx * dpr));
			if (effectCanvas.width !== cw || effectCanvas.height !== ch) {
				effectCanvas.width = cw;
				effectCanvas.height = ch;
				geomVersion++;
			}
		}
		return {
			widthPx,
			heightPx
		};
	}
	const resolveGeometry = (effectId, target, visualId) => {
		if (visualId) {
			for (const entry of htmlPool) if (entry.assignedVisualId === visualId) {
				const hit = entry.measured.get(`${visualId}:${effectId}`);
				if (hit) return hit;
			}
		}
		if (target.boxes && target.boxes.length > 0) return {
			boxes: target.boxes,
			box: target.boxes[0]
		};
		if (target.box) return {
			box: target.box,
			boxes: [target.box]
		};
	};
	function clearCanvasOnce(canvas) {
		if (canvas.width <= 0 || canvas.height <= 0) return;
		const ctx = canvas.getContext("2d");
		if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
	}
	function hasActiveEffect(list, nowMs) {
		for (let i = 0; i < list.length; i++) {
			const e = list[i];
			if (nowMs >= e.start_ms && nowMs < e.end_ms) return true;
		}
		return false;
	}
	function renderEffectsOnly(nowMs) {
		const stageEffects = timeline.stageEffects;
		if (stageEffects.length > 0 && hasActiveEffect(stageEffects, nowMs)) {
			if (!stageEffectsVisible) {
				stageEffectsCanvas.style.display = "block";
				stageEffectsVisible = true;
			}
			const staticKey = computeStaticEffectsKey(stageEffects, nowMs, stageEffectsCanvas.width, stageEffectsCanvas.height, geomVersion);
			if (!staticKey || staticKey !== stageEffectsStaticKey || !stageEffectsDirty) {
				const sCtx = stageEffectsCanvas.getContext("2d");
				if (sCtx) {
					const painted = effectRenderer.paint(sCtx, stageEffectsCanvas.width, stageEffectsCanvas.height, stageEffects, nowMs, resolveGeometry);
					stageEffectsDirty = painted;
					stageEffectsStaticKey = painted && staticKey ? staticKey : "";
				}
			}
		} else {
			if (stageEffectsDirty) {
				clearCanvasOnce(stageEffectsCanvas);
				stageEffectsDirty = false;
			}
			stageEffectsStaticKey = "";
			if (stageEffectsVisible) {
				stageEffectsCanvas.style.display = "none";
				stageEffectsVisible = false;
			}
		}
		const byVisual = timeline.effectsByVisual;
		for (const entry of htmlPool) {
			const vid = entry.assignedVisualId;
			const list = vid ? byVisual.get(vid) : void 0;
			if (Boolean(list && list.length > 0 && hasActiveEffect(list, nowMs))) {
				if (!entry.effectCanvasVisible) {
					entry.effectCanvas.style.display = "block";
					entry.effectCanvasVisible = true;
				}
				const staticKey = computeStaticEffectsKey(list, nowMs, entry.effectCanvas.width, entry.effectCanvas.height, geomVersion);
				if (!staticKey || staticKey !== entry.effectStaticKey || !entry.effectCanvasDirty) {
					const ctx = entry.effectCanvas.getContext("2d");
					if (ctx) {
						const painted = effectRenderer.paint(ctx, entry.effectCanvas.width, entry.effectCanvas.height, list, nowMs, resolveGeometry);
						entry.effectCanvasDirty = painted;
						entry.effectStaticKey = painted && staticKey ? staticKey : "";
					}
				}
			} else {
				if (entry.effectCanvasDirty) {
					clearCanvasOnce(entry.effectCanvas);
					entry.effectCanvasDirty = false;
				}
				entry.effectStaticKey = "";
				if (entry.effectCanvasVisible) {
					entry.effectCanvas.style.display = "none";
					entry.effectCanvasVisible = false;
				}
			}
		}
		for (const [vid, item] of mediaLayers.entries()) {
			const list = byVisual.get(vid);
			if (Boolean(list && list.length > 0 && item.dom.display !== "none" && hasActiveEffect(list, nowMs))) {
				if (!item.effectCanvasVisible) {
					item.effectCanvas.style.display = "block";
					item.effectCanvasVisible = true;
				}
				const staticKey = computeStaticEffectsKey(list, nowMs, item.effectCanvas.width, item.effectCanvas.height, geomVersion);
				if (!staticKey || staticKey !== item.effectStaticKey || !item.effectCanvasDirty) {
					const ctx = item.effectCanvas.getContext("2d");
					if (ctx) {
						const painted = effectRenderer.paint(ctx, item.effectCanvas.width, item.effectCanvas.height, list, nowMs, resolveGeometry);
						item.effectCanvasDirty = painted;
						item.effectStaticKey = painted && staticKey ? staticKey : "";
					}
				}
			} else {
				if (item.effectCanvasDirty) {
					clearCanvasOnce(item.effectCanvas);
					item.effectCanvasDirty = false;
				}
				item.effectStaticKey = "";
				if (item.effectCanvasVisible) {
					item.effectCanvas.style.display = "none";
					item.effectCanvasVisible = false;
				}
			}
		}
		for (const [vid, sub] of subVideos.entries()) {
			const list = byVisual.get(vid);
			if (Boolean(list && list.length > 0 && sub.dom.display !== "none" && hasActiveEffect(list, nowMs))) {
				if (!sub.effectCanvasVisible) {
					sub.effectCanvas.style.display = "block";
					sub.effectCanvasVisible = true;
				}
				const staticKey = computeStaticEffectsKey(list, nowMs, sub.effectCanvas.width, sub.effectCanvas.height, geomVersion);
				if (!staticKey || staticKey !== sub.effectStaticKey || !sub.effectCanvasDirty) {
					const ctx = sub.effectCanvas.getContext("2d");
					if (ctx) {
						const painted = effectRenderer.paint(ctx, sub.effectCanvas.width, sub.effectCanvas.height, list, nowMs, resolveGeometry);
						sub.effectCanvasDirty = painted;
						sub.effectStaticKey = painted && staticKey ? staticKey : "";
					}
				}
			} else {
				if (sub.effectCanvasDirty) {
					clearCanvasOnce(sub.effectCanvas);
					sub.effectCanvasDirty = false;
				}
				sub.effectStaticKey = "";
				if (sub.effectCanvasVisible) {
					sub.effectCanvas.style.display = "none";
					sub.effectCanvasVisible = false;
				}
			}
		}
	}
	function beforeEnd(endMs) {
		return endMs - .001;
	}
	function findEarliestInteractionPause(limitMs, startMsOverride, includeStartOverride) {
		const prevMs = startMsOverride ?? lastInteractionPlayMs ?? limitMs;
		const includeStart = includeStartOverride ?? (includeInteractionStartNext || lastInteractionPlayMs === void 0);
		if (limitMs < prevMs) return void 0;
		let best;
		if (surfaceInteractions.length > 0 && host.onPauseRequest) {
			const hit = findTriggeredInteractionPause(surfaceInteractions, prevMs, limitMs, triggeredPauses, includeStart);
			if (hit) {
				const markTriggered = () => {
					triggeredPauses.add(hit.key);
					lastInteractionPlayMs = void 0;
					includeInteractionStartNext = false;
				};
				best = {
					pauseAtMs: hit.pauseAtMs,
					markTriggered,
					commit: () => {
						markTriggered();
						host.onPauseRequest?.(hit.pauseAtMs);
					}
				};
			}
		}
		for (const sub of subVideos.values()) {
			if (!sub.stage) continue;
			const v = sub.visual;
			const playbackSegs = sub.prepared.segments && sub.prepared.segments.length > 0 ? sub.prepared.segments : [{
				start_ms: v.start_ms,
				end_ms: v.end_ms
			}];
			for (const pSeg of playbackSegs) {
				const segLo = Math.max(prevMs, v.start_ms, pSeg.start_ms);
				const segEndExclusive = Math.min(v.end_ms, pSeg.end_ms);
				const segHi = limitMs < segEndExclusive ? limitMs : beforeEnd(segEndExclusive);
				if (segHi < segLo) continue;
				const segIncludeStart = segLo > prevMs ? true : includeStart;
				const startClock = evaluatePreparedSubVideoClock(sub.prepared, segLo, true, 1, sub.stage.manifest.duration_ms, sub.cutIntervals);
				const endClock = evaluatePreparedSubVideoClock(sub.prepared, segHi, true, 1, sub.stage.manifest.duration_ms, sub.cutIntervals);
				if (startClock.ended) continue;
				let childCandidate;
				if (sub.cutIntervals && sub.cutIntervals.length > 0) {
					const sIdx = sub.cutIntervals.findIndex((seg) => startClock.timeMs >= seg.startMs && startClock.timeMs < seg.endMs);
					const eIdx = !endClock.ended ? sub.cutIntervals.findIndex((seg) => endClock.timeMs >= seg.startMs && endClock.timeMs < seg.endMs) : sub.cutIntervals.length - 1;
					if (sIdx >= 0 && eIdx >= sIdx) for (let k = sIdx; k <= eIdx; k++) {
						const seg = sub.cutIntervals[k];
						const segStart = k === sIdx ? startClock.timeMs : seg.startMs;
						const segEnd = k === eIdx && !endClock.ended ? endClock.timeMs : beforeEnd(seg.endMs);
						const cand = sub.stage.findEarliestInteractionPause(segEnd, segStart, k === sIdx ? segIncludeStart : true);
						if (cand) {
							childCandidate = cand;
							break;
						}
					}
				} else childCandidate = sub.stage.findEarliestInteractionPause(endClock.timeMs, startClock.timeMs, segIncludeStart);
				if (childCandidate) {
					const fallbackParentMs = Math.min(limitMs, Math.max(segLo, segEndExclusive - 1));
					const parentMs = mapChildTimeToParent(v, childCandidate.pauseAtMs, sub.cutIntervals, segLo) ?? fallbackParentMs;
					if (!best || parentMs < best.pauseAtMs) {
						const matchedChild = childCandidate;
						const markTriggered = () => {
							matchedChild.markTriggered();
							lastInteractionPlayMs = void 0;
							includeInteractionStartNext = false;
						};
						best = {
							pauseAtMs: parentMs,
							markTriggered,
							commit: () => {
								markTriggered();
								host.onPauseRequest?.(parentMs);
							}
						};
					}
					break;
				}
			}
		}
		return best;
	}
	function flushInteractionPauseBefore(endExclusiveMs, startMsOverride, includeStartOverride) {
		const best = findEarliestInteractionPause(beforeEnd(endExclusiveMs), startMsOverride, includeStartOverride);
		if (!best) return void 0;
		best.commit();
		return best.pauseAtMs;
	}
	function setInteractionClock(ms, includeStart = false) {
		lastInteractionPlayMs = ms;
		includeInteractionStartNext = includeStart;
		for (const sub of subVideos.values()) {
			if (!sub.stage) continue;
			const v = sub.visual;
			if (ms >= v.start_ms && ms < v.end_ms) {
				const subClock = evaluatePreparedSubVideoClock(sub.prepared, ms, true, 1, sub.stage.manifest.duration_ms, sub.cutIntervals);
				sub.lastRenderedChildMs = subClock.timeMs;
				sub.stage.setInteractionClock(subClock.timeMs, includeStart);
			} else {
				sub.lastRenderedChildMs = void 0;
				sub.stage.resetInteractionClock();
			}
		}
	}
	function getTriggeredPauses() {
		const children = {};
		for (const [subId, sub] of subVideos.entries()) if (sub.stage) children[subId] = sub.stage.getTriggeredPauses();
		return {
			own: [...triggeredPauses],
			children
		};
	}
	function restoreTriggeredPauses(snapshot) {
		triggeredPauses.clear();
		for (const k of snapshot.own) triggeredPauses.add(k);
		lastInteractionPlayMs = void 0;
		includeInteractionStartNext = false;
		for (const [subId, sub] of subVideos.entries()) {
			sub.lastRenderedChildMs = void 0;
			const childSnap = snapshot.children[subId];
			if (sub.stage && childSnap) sub.stage.restoreTriggeredPauses(childSnap);
			else sub.stage?.resetInteractionClock();
		}
	}
	function setAllowReveal(nextAllow) {
		const resolved = depth === 0 ? nextAllow : false;
		if (resolved === allowReveal) return;
		allowReveal = resolved;
		rebuildSurfaceInteractions();
		renderedInteractions.clear();
		interactionsHost.innerHTML = "";
		syncInteractions(lastRenderedNowMs, false, lastCam);
	}
	function resolveInteractionGeometry(inter, isAttached, nowMs, cam) {
		let box;
		if (isAttached) {
			if (inter.kind === "hotspot" && (inter.selector || inter.text)) {
				const measureId = timeline.interactionMeasureIdById.get(inter.id);
				const resolved = measureId ? resolveGeometry(measureId, {
					selector: inter.selector,
					text: inter.text,
					occurrence: inter.occurrence
				}, inter.visual) : void 0;
				let measured = resolved?.box;
				if (!measured && resolved?.boxes && resolved.boxes.length > 0) {
					let minX = Infinity;
					let minY = Infinity;
					let maxX = -Infinity;
					let maxY = -Infinity;
					for (const b of resolved.boxes) {
						minX = Math.min(minX, b.x);
						minY = Math.min(minY, b.y);
						maxX = Math.max(maxX, b.x + b.width);
						maxY = Math.max(maxY, b.y + b.height);
					}
					if (maxX > minX && maxY > minY) measured = {
						x: minX,
						y: minY,
						width: maxX - minX,
						height: maxY - minY
					};
				}
				if (!measured) return {
					box: {
						x: 0,
						y: 0,
						width: 0,
						height: 0
					},
					rotationDeg: 0,
					visible: false
				};
				box = measured;
			} else box = {
				x: 0,
				y: 0,
				width: 1,
				height: 1
			};
		} else {
			const pt = inter.point ?? {
				x: .5,
				y: .5
			};
			box = {
				x: pt.x,
				y: pt.y,
				width: 0,
				height: 0
			};
		}
		let isFrameSpace = false;
		let rotationDeg = 0;
		if (inter.visual) {
			const pv = timeline.visualsById.get(inter.visual);
			if (pv) {
				isFrameSpace = pv.visual.space === "frame";
				const vs = evaluatePreparedVisualState(timeline, pv, nowMs);
				const vx = vs.box.x + vs.offsetX;
				const vy = vs.box.y + vs.offsetY;
				const vw = vs.box.width;
				const vh = vs.box.height;
				const vcx = vx + vw / 2;
				const vcy = vy + vh / 2;
				const s = vs.scale;
				rotationDeg = isAttached ? vs.rotationDeg : 0;
				const bw = box.width * vw * s;
				const bh = box.height * vh * s;
				let dx = (box.x + box.width / 2 - .5) * vw * s;
				let dy = (box.y + box.height / 2 - .5) * vh * s;
				if (vs.rotationDeg !== 0) {
					const aspect = manifest.viewport.width / Math.max(1, manifest.viewport.height);
					const rad = vs.rotationDeg * Math.PI / 180;
					const cos = Math.cos(rad);
					const sin = Math.sin(rad);
					const dxA = dx * aspect;
					dx = (dxA * cos - dy * sin) / aspect;
					dy = dxA * sin + dy * cos;
				}
				const cx = vcx + dx;
				const cy = vcy + dy;
				box = {
					x: cx - bw / 2,
					y: cy - bh / 2,
					width: bw,
					height: bh
				};
			}
		}
		if (!isFrameSpace && (cam.scale !== 1 || cam.tx !== 0 || cam.ty !== 0)) box = {
			x: .5 + (box.x - .5 + cam.tx) * cam.scale,
			y: .5 + (box.y - .5 + cam.ty) * cam.scale,
			width: box.width * cam.scale,
			height: box.height * cam.scale
		};
		return {
			box,
			rotationDeg,
			visible: true
		};
	}
	function positionInteractionElement(entry, geom) {
		const { box, rotationDeg, visible } = geom;
		if (entry.isAttached) {
			if (!visible) {
				if (entry.lastStyleKey !== "hidden") {
					entry.lastStyleKey = "hidden";
					entry.wrap.style.display = "none";
				}
				return;
			}
			const left = `${box.x * 100}%`;
			const top = `${box.y * 100}%`;
			const width = `${box.width * 100}%`;
			const height = `${box.height * 100}%`;
			const transform = rotationDeg !== 0 ? `rotate(${rotationDeg}deg)` : "";
			const key = `${left}|${top}|${width}|${height}|${transform}`;
			if (key === entry.lastStyleKey) return;
			entry.lastStyleKey = key;
			if (entry.wrap.style.display) entry.wrap.style.display = "";
			entry.wrap.style.left = left;
			entry.wrap.style.top = top;
			entry.wrap.style.width = width;
			entry.wrap.style.height = height;
			entry.wrap.style.transformOrigin = transform ? "center center" : "";
			entry.wrap.style.transform = transform;
		} else {
			const left = `${(box.x + box.width / 2) * 100}%`;
			const top = `${(box.y + box.height / 2) * 100}%`;
			const key = `${left}|${top}`;
			if (key === entry.lastStyleKey) return;
			entry.lastStyleKey = key;
			entry.wrap.style.left = left;
			entry.wrap.style.top = top;
			if (entry.wrap.style.transform) entry.wrap.style.transform = "";
		}
	}
	function updateActiveInteractions(nowMs) {
		if (nowMs >= activeFromMs && nowMs < activeUntilMs) return;
		for (const inter of activeInteractions) {
			if (nowMs >= inter.start_ms && nowMs < inter.end_ms) continue;
			renderedInteractions.get(inter.id)?.wrap.remove();
			renderedInteractions.delete(inter.id);
		}
		activeInteractions.length = 0;
		activeFromMs = 0;
		activeUntilMs = Infinity;
		for (const inter of surfaceInteractions) if (nowMs < inter.start_ms) activeUntilMs = Math.min(activeUntilMs, inter.start_ms);
		else if (nowMs >= inter.end_ms) activeFromMs = Math.max(activeFromMs, inter.end_ms);
		else {
			activeFromMs = Math.max(activeFromMs, inter.start_ms);
			activeUntilMs = Math.min(activeUntilMs, inter.end_ms);
			activeInteractions.push(inter);
		}
	}
	function renderInteractions(nowMs, cam = lastCam) {
		updateActiveInteractions(nowMs);
		for (let i = 0; i < activeInteractions.length; i++) {
			const inter = activeInteractions[i];
			const existing = renderedInteractions.get(inter.id);
			const isAttached = inter.kind === "hotspot" && Boolean(inter.visual) && !inter.point;
			const geom = resolveInteractionGeometry(inter, isAttached, nowMs, cam);
			if (existing && existing.isAttached === isAttached) {
				positionInteractionElement(existing, geom);
				continue;
			}
			if (existing) {
				existing.wrap.remove();
				renderedInteractions.delete(inter.id);
			}
			const wrap = document.createElement("div");
			wrap.className = isAttached ? "wv-inter-item wv-inter-item-attached" : "wv-inter-item";
			wrap.dataset.interactionId = inter.id;
			const runAction = (action, choice) => {
				host.onInteractionAction?.(inter, action, choice);
			};
			if (inter.kind === "cta") {
				const btn = document.createElement("button");
				btn.type = "button";
				btn.className = "wv-inter-cta";
				btn.textContent = inter.label || "Continue";
				btn.addEventListener("click", (e) => {
					e.stopPropagation();
					runAction(inter.action);
				});
				wrap.appendChild(btn);
			} else if (inter.kind === "hotspot") {
				const btn = document.createElement("button");
				btn.type = "button";
				btn.className = isAttached ? "wv-inter-hotspot-attached" : "wv-inter-hotspot";
				btn.setAttribute("aria-label", inter.label || "Interactive hotspot");
				if (!isAttached && inter.label) {
					const lbl = document.createElement("span");
					lbl.textContent = inter.label;
					btn.appendChild(lbl);
				}
				btn.addEventListener("click", (e) => {
					e.stopPropagation();
					runAction(inter.action);
				});
				wrap.appendChild(btn);
			} else if (inter.kind === "choice") {
				const card = document.createElement("div");
				card.className = "wv-inter-choice";
				if (inter.label) {
					const h = document.createElement("p");
					h.className = "wv-inter-choice-title";
					h.textContent = inter.label;
					card.appendChild(h);
				}
				const list = document.createElement("div");
				list.className = "wv-inter-choice-list";
				for (const ch of inter.choices ?? []) {
					const btn = document.createElement("button");
					btn.type = "button";
					btn.className = "wv-inter-choice-btn";
					if (ch.id) btn.dataset.choiceId = ch.id;
					btn.textContent = ch.label;
					btn.addEventListener("click", (e) => {
						e.stopPropagation();
						runAction(ch.action, ch);
					});
					list.appendChild(btn);
				}
				card.appendChild(list);
				wrap.appendChild(card);
			}
			const entry = {
				wrap,
				isAttached,
				lastStyleKey: ""
			};
			positionInteractionElement(entry, geom);
			renderedInteractions.set(inter.id, entry);
			interactionsHost.insertBefore(wrap, interactionsHost.children.item(i));
		}
	}
	function syncInteractions(nowMs, playing, cam = lastCam) {
		lastInteractionPlayMs = playing ? nowMs : void 0;
		includeInteractionStartNext = false;
		renderInteractions(nowMs, cam);
	}
	function resize(widthPx, heightPx) {
		const nextW = Math.max(1, Math.round(widthPx));
		const nextH = Math.max(1, Math.round(heightPx));
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const nextCw = Math.max(1, Math.round(nextW * dpr));
		const nextCh = Math.max(1, Math.round(nextH * dpr));
		const initialized = Boolean(stageEl.style.width && stageEl.style.height);
		const sizeChanged = nextW !== stagePxW || nextH !== stagePxH;
		const canvasChanged = stageEffectsCanvas.width !== nextCw || stageEffectsCanvas.height !== nextCh;
		if (initialized && !sizeChanged && !canvasChanged) return false;
		if (sizeChanged || canvasChanged) layoutGen++;
		stagePxW = nextW;
		stagePxH = nextH;
		stageEl.style.width = `${stagePxW}px`;
		stageEl.style.height = `${stagePxH}px`;
		if (canvasChanged) {
			stageEffectsCanvas.width = nextCw;
			stageEffectsCanvas.height = nextCh;
			stageEffectsDirty = false;
			stageEffectsStaticKey = "";
			geomVersion++;
		}
		if (sizeChanged) {
			for (const entry of htmlPool) if (entry.loaded && entry.assignedVisualId) requestHtmlMeasurements(entry, entry.assignedVisualId);
		}
		return true;
	}
	function renderFrame(nowMs, isSeek, playing, playbackRate, muted, volume) {
		lastRenderedNowMs = nowMs;
		const visualNowMs = nowMs >= manifest.duration_ms ? Math.max(0, manifest.duration_ms - 1) : Math.max(0, nowMs);
		if (depth === 0 && playing && !isSeek && host.onPauseRequest) {
			const earliest = findEarliestInteractionPause(visualNowMs);
			if (earliest) {
				earliest.commit();
				if (!host.getAudioState().playing) return;
			}
		}
		const cam = evaluatePreparedCamera(timeline, visualNowMs, (move, atMs) => {
			if (move.target?.box) {
				if (move.visual) {
					const pv = timeline.visualsById.get(move.visual);
					if (pv) {
						const vs = evaluatePreparedVisualState(timeline, pv, atMs);
						return {
							x: vs.box.x + vs.offsetX + move.target.box.x * vs.box.width,
							y: vs.box.y + vs.offsetY + move.target.box.y * vs.box.height,
							width: move.target.box.width * vs.box.width,
							height: move.target.box.height * vs.box.height
						};
					}
				}
				return move.target.box;
			}
			return FULL_STAGE_BOX;
		});
		lastCam = cam;
		const nextStageTransform = cam.scale !== 1 ? `scale(${cam.scale}) translate(${cam.tx * 100}%, ${cam.ty * 100}%)` : "";
		if (nextStageTransform !== lastStageTransform) {
			lastStageTransform = nextStageTransform;
			stageGroup.style.transform = nextStageTransform;
		}
		const usedPool = /* @__PURE__ */ new Set();
		for (const pv of timeline.htmlVisuals) {
			const hv = pv.visual;
			if (visualNowMs < hv.start_ms || visualNowMs >= hv.end_ms) continue;
			const src = htmlViewUrl(hv.src);
			if (!src) continue;
			let entry = htmlPool.find((e) => !usedPool.has(e) && e.src === src && e.assignedVisualId === hv.id) ?? htmlPool.find((e) => !usedPool.has(e) && e.src === src);
			if (!entry) continue;
			usedPool.add(entry);
			const visualChanged = entry.assignedVisualId !== hv.id;
			entry.assignedVisualId = hv.id;
			applyLayerTransform(entry.wrapper, entry.effectCanvas, entry.dom, pv, visualNowMs);
			const allowInteractive = !playing && hv.interactive_on_pause !== false;
			if (entry.dom.interactive !== allowInteractive) {
				entry.dom.interactive = allowInteractive;
				entry.wrapper.classList.toggle("wv-interactive", allowInteractive);
			}
			const stepVal = evaluatePreparedHtmlStep(pv, visualNowMs);
			let mediaSync;
			if (pv.htmlMedia && pv.htmlMedia.length > 0) mediaSync = pv.htmlMedia.map((m) => ({
				target: m.target,
				...evaluateVideoSegmentTimeSorted(m.segments, hv.start_ms, visualNowMs, playing, playbackRate, muted, volume)
			}));
			const viewChanged = visualChanged || entry.lastView !== hv.view || entry.lastStep !== stepVal;
			if (viewChanged) {
				retirePendingMeasurements(entry);
				entry.measured.clear();
				entry.effectStaticKey = "";
				geomVersion++;
			}
			entry.lastView = hv.view;
			entry.lastStep = stepVal;
			if (entry.loaded || entry.ready) {
				entry.iframe.contentWindow?.postMessage({
					type: "webvideo:step",
					view: hv.view,
					step: stepVal,
					seek: isSeek,
					elapsedMs: visualNowMs,
					playing,
					rate: playbackRate,
					muted,
					media: mediaSync
				}, "*");
				if (viewChanged) requestHtmlMeasurements(entry, hv.id);
			}
		}
		for (const entry of htmlPool) if (!usedPool.has(entry)) {
			if (entry.assignedVisualId !== void 0) {
				suspendHtmlEntryMedia(entry, playbackRate, true);
				retirePendingMeasurements(entry);
				entry.assignedVisualId = void 0;
				entry.lastView = void 0;
				entry.lastStep = void 0;
			}
			if (entry.dom.display !== "none") {
				entry.dom.display = "none";
				entry.wrapper.style.display = "none";
			}
			if (entry.effectCanvasDirty) {
				clearCanvasOnce(entry.effectCanvas);
				entry.effectCanvasDirty = false;
			}
			if (entry.effectCanvasVisible) {
				entry.effectCanvas.style.display = "none";
				entry.effectCanvasVisible = false;
			}
			if (entry.dom.interactive) {
				entry.dom.interactive = false;
				entry.wrapper.classList.remove("wv-interactive");
			}
		}
		for (const item of mediaLayers.values()) {
			const v = item.visual;
			if (!(visualNowMs >= v.start_ms && visualNowMs < v.end_ms)) {
				if (item.dom.display !== "none") {
					item.dom.display = "none";
					item.wrapper.style.display = "none";
				}
				if (item.effectCanvasDirty) {
					clearCanvasOnce(item.effectCanvas);
					item.effectCanvasDirty = false;
				}
				if (item.effectCanvasVisible) {
					item.effectCanvas.style.display = "none";
					item.effectCanvasVisible = false;
				}
				if (v.kind === "video") {
					const vid = item.el;
					if (!vid.paused) vid.pause();
					item.lastHoldTargetSec = void 0;
				}
				continue;
			}
			applyLayerTransform(item.wrapper, item.effectCanvas, item.dom, item.prepared, visualNowMs, item.inner);
			if (v.kind === "image" && item.prepared.imageFrames && item.prepared.imageFrames.length > 0) {
				const resolved = evaluatePreparedImageFrameUrl(item.prepared, visualNowMs);
				const busted = resolved ? withCacheBust(resolved) : void 0;
				if (busted && item.lastFrameSrc !== busted) {
					item.lastFrameSrc = busted;
					item.el.src = busted;
				}
			} else if (v.kind === "video") {
				const vid = item.el;
				const segState = evaluatePreparedVideoSegment(item.prepared, visualNowMs, playing, playbackRate, v.muted ?? muted, v.volume ?? volume);
				const nextMuted = muted || segState.muted;
				if (item.lastMediaMuted !== nextMuted) {
					item.lastMediaMuted = nextMuted;
					vid.muted = nextMuted;
				}
				const nextVolume = clamp(segState.volume * volume, 0, 1);
				if (item.lastMediaVolume !== nextVolume) {
					item.lastMediaVolume = nextVolume;
					vid.volume = nextVolume;
				}
				const nextRate = clamp(segState.rate, .1, 16);
				if (item.lastMediaRate !== nextRate) {
					item.lastMediaRate = nextRate;
					vid.playbackRate = nextRate;
				}
				if (vid.readyState >= 1) {
					const clampedTarget = Math.min(segState.timeSec, Math.max(0, (vid.duration || segState.timeSec) - .01));
					if (segState.playing) {
						item.lastHoldTargetSec = void 0;
						const drift = Math.abs(vid.currentTime - clampedTarget);
						if (isSeek || !vid.seeking && drift > .28) try {
							vid.currentTime = clampedTarget;
						} catch {}
					} else {
						const targetChanged = item.lastHoldTargetSec === void 0 || Math.abs(item.lastHoldTargetSec - clampedTarget) > .005;
						if (isSeek || targetChanged) {
							item.lastHoldTargetSec = clampedTarget;
							if (Math.abs(vid.currentTime - clampedTarget) > .005 || isSeek) try {
								vid.currentTime = clampedTarget;
							} catch {}
						}
					}
				} else item.lastHoldTargetSec = void 0;
				if (segState.playing && vid.paused) vid.play().catch(() => {});
				else if (!segState.playing && !vid.paused) vid.pause();
			}
		}
		for (const sub of subVideos.values()) {
			const v = sub.visual;
			if (!(visualNowMs >= v.start_ms && visualNowMs < v.end_ms)) {
				if (sub.dom.display !== "none") {
					sub.dom.display = "none";
					sub.wrapper.style.display = "none";
				}
				if (sub.effectCanvasDirty) {
					clearCanvasOnce(sub.effectCanvas);
					sub.effectCanvasDirty = false;
				}
				if (sub.effectCanvasVisible) {
					sub.effectCanvas.style.display = "none";
					sub.effectCanvasVisible = false;
				}
				if (sub.lastActive && sub.stage) sub.stage.suspendMedia();
				sub.lastActive = false;
				sub.lastRenderedChildMs = void 0;
				sub.lastAudioParentMs = void 0;
				sub.lastAudioChildMs = void 0;
				continue;
			}
			sub.lastActive = true;
			const { widthPx, heightPx } = applyLayerTransform(sub.wrapper, sub.effectCanvas, sub.dom, sub.prepared, visualNowMs, sub.inner);
			if (!sub.stage) continue;
			const childVp = sub.stage.manifest.viewport;
			const childAspect = childVp.width / childVp.height;
			const fit = v.fit ?? "contain";
			let subW = widthPx;
			let subH = subW / childAspect;
			if (fit === "cover" ? subH < heightPx : subH > heightPx) {
				subH = heightPx;
				subW = subH * childAspect;
			}
			const subLeftStr = `${(widthPx - subW) / 2}px`;
			const subTopStr = `${(heightPx - subH) / 2}px`;
			if (sub.dom.subLeft !== subLeftStr) {
				sub.dom.subLeft = subLeftStr;
				sub.subStageEl.style.left = subLeftStr;
			}
			if (sub.dom.subTop !== subTopStr) {
				sub.dom.subTop = subTopStr;
				sub.subStageEl.style.top = subTopStr;
			}
			sub.stage.resize(subW, subH);
			const subClock = evaluatePreparedSubVideoClock(sub.prepared, visualNowMs, playing, playbackRate, sub.stage.manifest.duration_ms, sub.cutIntervals);
			let childJump = false;
			if (!isSeek && subClock.playing && sub.lastRenderedChildMs !== void 0) {
				if (subClock.timeMs < sub.lastRenderedChildMs) childJump = true;
				else if (sub.cutIntervals && sub.cutIntervals.length > 0) {
					if (sub.cutIntervals.findIndex((seg) => sub.lastRenderedChildMs >= seg.startMs && sub.lastRenderedChildMs < seg.endMs) !== (!subClock.ended ? sub.cutIntervals.findIndex((seg) => subClock.timeMs >= seg.startMs && subClock.timeMs < seg.endMs) : -1)) childJump = true;
				} else if (subClock.timeMs - sub.lastRenderedChildMs > Math.max(150, 250 * subClock.rate)) childJump = true;
			}
			sub.lastRenderedChildMs = subClock.playing ? subClock.timeMs : void 0;
			sub.stage.renderFrame(subClock.timeMs, isSeek || childJump, subClock.playing, subClock.rate, muted || subClock.muted, clamp(volume * subClock.volume, 0, 1));
			if (playing && !host.getAudioState().playing) return;
		}
		renderEffectsOnly(visualNowMs);
		syncInteractions(visualNowMs, playing, cam);
	}
	function stopSingleActiveSource(clipId) {
		const active = activeAudioSources.get(clipId);
		if (!active) return;
		try {
			active.source.stop();
		} catch {}
		active.source.disconnect();
		active.gain.disconnect();
		active.panner?.disconnect();
		activeAudioSources.delete(clipId);
	}
	function stopFadingSources() {
		for (const fading of fadingAudioSources) {
			if (fading.timer !== void 0) clearTimeout(fading.timer);
			try {
				fading.source.stop();
			} catch {}
			fading.source.disconnect();
			fading.gain.disconnect();
			fading.panner?.disconnect();
		}
		fadingAudioSources.clear();
	}
	function stopAllAudio(preserveEndedPause = false) {
		for (const active of activeAudioSources.values()) {
			try {
				active.source.stop();
			} catch {}
			active.source.disconnect();
			active.gain.disconnect();
			active.panner?.disconnect();
		}
		activeAudioSources.clear();
		if (!preserveEndedPause) endedDuringPauseIds.clear();
		stopFadingSources();
		for (const sub of subVideos.values()) {
			sub.lastAudioParentMs = void 0;
			sub.lastAudioChildMs = void 0;
			sub.stage?.stopAllAudio(preserveEndedPause);
		}
	}
	function stopNonContinuingAudio() {
		for (const [clipId, active] of activeAudioSources.entries()) {
			if (active.pausedContinue) continue;
			try {
				active.source.stop();
			} catch {}
			active.source.disconnect();
			active.gain.disconnect();
			active.panner?.disconnect();
			activeAudioSources.delete(clipId);
		}
		stopFadingSources();
		for (const sub of subVideos.values()) sub.stage?.stopNonContinuingAudio();
	}
	function suspendHtmlEntryMedia(entry, rate = 1, onlyIfHasMedia = false) {
		if (!entry.loaded && !entry.ready) return;
		const hv = entry.assignedVisualId ? visualsById.get(entry.assignedVisualId) : void 0;
		const mediaSync = hv && hv.kind === "html" && hv.media && hv.media.length > 0 ? hv.media.map((m) => ({
			target: m.target,
			active: false,
			timeSec: 0,
			playing: false,
			rate: 1,
			muted: true,
			volume: 0
		})) : void 0;
		if (onlyIfHasMedia && !mediaSync) return;
		entry.iframe.contentWindow?.postMessage({
			type: "webvideo:step",
			view: entry.lastView,
			step: entry.lastStep,
			seek: false,
			elapsedMs: lastRenderedNowMs,
			playing: false,
			rate,
			muted: true,
			media: mediaSync
		}, "*");
	}
	function suspendMedia() {
		stopAllAudio();
		for (const item of mediaLayers.values()) if (item.visual.kind === "video") {
			const vid = item.el;
			if (!vid.paused) vid.pause();
		}
		for (const entry of htmlPool) suspendHtmlEntryMedia(entry, 1, false);
		for (const sub of subVideos.values()) sub.stage?.suspendMedia();
	}
	async function fetchRawAudio(url) {
		const cached = rawAudioCache.get(url);
		if (cached) return cached;
		let pending = pendingAudioFetches.get(url);
		if (!pending) {
			pending = fetch(url).then((res) => res.ok ? res.arrayBuffer() : void 0).then((arr) => {
				if (arr && !destroyed) rawAudioCache.set(url, arr);
				return arr;
			}).catch(() => void 0).finally(() => {
				pendingAudioFetches.delete(url);
			});
			pendingAudioFetches.set(url, pending);
		}
		return pending;
	}
	function isAudioReady() {
		if (typeof AudioContext === "undefined") return true;
		for (const pc of timeline.audioClips) {
			if (pc.isMusic && !playMusic) continue;
			const url = withCacheBust(pc.url);
			if (!audioBufferCache.has(url) && !failedAudioUrls.has(url)) return false;
		}
		for (const sub of subVideos.values()) if (sub.stage && !sub.stage.isAudioReady()) return false;
		return true;
	}
	async function preloadAudio(decode = false) {
		const urls = /* @__PURE__ */ new Set();
		for (const pc of timeline.audioClips) {
			if (pc.isMusic && !playMusic) continue;
			urls.add(withCacheBust(pc.url));
		}
		const ctx = decode ? host.ensureAudioContext() : host.getAudioContext?.();
		await Promise.all([...urls].map(async (url) => {
			if (audioBufferCache.has(url) || failedAudioUrls.has(url)) return;
			const arr = await fetchRawAudio(url);
			if (!arr) {
				if (!destroyed) failedAudioUrls.add(url);
				return;
			}
			if (!ctx || destroyed) return;
			let decodePromise = pendingAudioDecodes.get(url);
			if (!decodePromise) {
				decodePromise = ctx.decodeAudioData(arr.slice(0)).then((decoded) => {
					if (!destroyed) audioBufferCache.set(url, decoded);
				}).catch(() => {
					if (!destroyed) failedAudioUrls.add(url);
				}).finally(() => {
					pendingAudioDecodes.delete(url);
				});
				pendingAudioDecodes.set(url, decodePromise);
			}
			await decodePromise;
		}));
		await Promise.all([...subVideos.values()].map((sub) => sub.stage ? sub.stage.preloadAudio(decode) : Promise.resolve()));
	}
	function hasAudibleMusic() {
		if (playMusic && timeline.hasMusic) return true;
		for (const sub of subVideos.values()) if (sub.stage?.hasAudibleMusic()) return true;
		return false;
	}
	function onSubStageLoaded(sub) {
		sub.childSpeech = void 0;
		projectedSpeech = void 0;
		mixedSpeech = void 0;
		for (const sibling of subVideos.values()) sibling.parentSpeech = void 0;
		host.onSubStageLoaded?.();
	}
	function getChildSpeech(sub) {
		if (sub.childSpeech) return sub.childSpeech;
		const child = sub.stage;
		if (!child) return [];
		sub.childSpeech = projectChildSpeechWindows(sub.visual, child.manifest.audio, child.manifest.duration_ms, sub.cutIntervals, child.getProjectedSpeechWindows());
		return sub.childSpeech;
	}
	function getProjectedSpeechWindows() {
		if (projectedSpeech) return projectedSpeech;
		const windows = [];
		for (const sub of subVideos.values()) for (const w of getChildSpeech(sub)) windows.push(w);
		projectedSpeech = windows;
		return windows;
	}
	function getMusicSpeech(external) {
		const children = getProjectedSpeechWindows();
		if (!external?.length) return children;
		if (!children.length) return external;
		if (mixedSpeech?.external !== external) mixedSpeech = {
			external,
			windows: children.concat(external)
		};
		return mixedSpeech.windows;
	}
	function getParentSpeech(sub, nowMs, external) {
		const child = sub.stage;
		if (!child?.hasAudibleMusic()) return void 0;
		const cached = sub.parentSpeech;
		if (cached && cached.external === external && nowMs >= cached.startMs && nowMs < cached.endMs) return cached.windows;
		const speech = external?.length ? timeline.speechWindows.concat(external) : [...timeline.speechWindows];
		for (const sibling of subVideos.values()) {
			if (sibling === sub) continue;
			for (const w of getChildSpeech(sibling)) speech.push(w);
		}
		let startMs = sub.visual.start_ms;
		let endMs = sub.visual.end_ms;
		for (const seg of sub.prepared.segments ?? []) {
			if (seg.start_ms <= nowMs) startMs = Math.max(startMs, seg.start_ms);
			else endMs = Math.min(endMs, seg.start_ms);
			if (seg.end_ms <= nowMs) startMs = Math.max(startMs, seg.end_ms);
			else endMs = Math.min(endMs, seg.end_ms);
		}
		const windows = projectParentSpeechToChild(sub.visual, speech, child.manifest.duration_ms, sub.cutIntervals, nowMs);
		sub.parentSpeech = {
			external,
			startMs,
			endMs,
			windows
		};
		return windows;
	}
	function startAudioClipNode(ctx, dest, pc, buf, offsetSec, initialGain, playbackRate, nowMs, pausedContinue) {
		const src = ctx.createBufferSource();
		src.buffer = buf;
		src.loop = pc.loop;
		const trimSec = Math.max(0, (pc.clip.trim_start_ms ?? 0) / 1e3);
		if (pc.loop && trimSec > 0 && trimSec < buf.duration) {
			src.loopStart = trimSec;
			src.loopEnd = buf.duration;
		}
		src.playbackRate.value = playbackRate;
		const gain = ctx.createGain();
		gain.gain.value = initialGain;
		src.connect(gain);
		const panValue = pc.pan;
		let panner;
		if (panValue !== 0 && typeof ctx.createStereoPanner === "function") {
			panner = ctx.createStereoPanner();
			panner.pan.value = panValue;
			gain.connect(panner);
			panner.connect(dest);
		} else gain.connect(dest);
		if (pc.loop || pc.isMusic && pc.continueOnPause) src.start(0, Math.max(0, offsetSec));
		else {
			const remainingSec = Math.max(.01, (pc.endMs - nowMs) / 1e3);
			src.start(0, Math.max(0, offsetSec), remainingSec);
		}
		const entry = {
			prepared: pc,
			source: src,
			gain,
			targetGain: initialGain,
			playbackRate,
			panner,
			pausedContinue
		};
		src.onended = () => {
			const current = activeAudioSources.get(pc.clip.id);
			if (current?.source === src) {
				if (current.pausedContinue && !pc.loop) endedDuringPauseIds.add(pc.clip.id);
				activeAudioSources.delete(pc.clip.id);
			}
		};
		activeAudioSources.set(pc.clip.id, entry);
		return entry;
	}
	function advanceChildAudioClock(sub, parentMs, clock, parentRate) {
		const prevParentMs = sub.lastAudioParentMs;
		const prevChildMs = sub.lastAudioChildMs;
		sub.lastAudioParentMs = clock.active ? parentMs : void 0;
		sub.lastAudioChildMs = clock.active ? clock.timeMs : void 0;
		if (!clock.active || prevParentMs === void 0 || prevChildMs === void 0) return false;
		const expectedMs = prevChildMs + (parentMs - prevParentMs) * (clock.rate / parentRate);
		if (Math.abs(clock.timeMs - expectedMs) > .001) return true;
		return !!sub.cutIntervals && getCutIntervalContaining(sub.cutIntervals, prevChildMs) !== getCutIntervalContaining(sub.cutIntervals, clock.timeMs);
	}
	function syncAudio(nowMs, playing, playbackRate, forceRestart, volumeScale = 1, mutedOverride = false, pauseReason = "user", externalSpeechWindows) {
		const audioState = host.getAudioState();
		const effectiveScale = mutedOverride ? 0 : clamp(volumeScale, 0, 2);
		if (!playing) {
			if (pauseReason !== "interaction" || forceRestart) {
				stopAllAudio(false);
				return;
			}
			if (audioState.muted || audioState.musicMuted || effectiveScale <= 0) {
				stopAllAudio(true);
				return;
			}
			const ctx = host.getAudioContext?.() ?? host.ensureAudioContext();
			const dest = host.getDestinationNode();
			if (!ctx || !dest) {
				stopAllAudio();
				return;
			}
			const musicBusGain = audioState.musicMuted ? 0 : audioState.musicVolume;
			for (const pc of timeline.audioClips) {
				if (!pc.isMusic || !pc.continueOnPause || !playMusic) {
					stopSingleActiveSource(pc.clip.id);
					continue;
				}
				if (!(nowMs >= pc.startMs && nowMs < pc.endMs)) {
					stopSingleActiveSource(pc.clip.id);
					continue;
				}
				const pauseGain = evaluatePreparedMusicClipPauseGain(timeline, pc, nowMs) * musicBusGain * effectiveScale;
				if (pauseGain <= 0) {
					stopSingleActiveSource(pc.clip.id);
					continue;
				}
				const existing = activeAudioSources.get(pc.clip.id);
				if (existing) {
					existing.pausedContinue = true;
					syncClipParameters(ctx, existing, 1, pauseGain);
				} else if (!endedDuringPauseIds.has(pc.clip.id)) {
					const buf = audioBufferCache.get(withCacheBust(pc.url));
					if (!buf) continue;
					const offsetSec = computeAudioClipBufferOffsetSec(pc.clip, nowMs, buf.duration, manifest.duration_ms);
					if (offsetSec === void 0) continue;
					startAudioClipNode(ctx, dest, pc, buf, offsetSec, pauseGain, 1, nowMs, true);
				}
			}
			for (const sub of subVideos.values()) {
				if (!sub.stage) continue;
				const v = sub.visual;
				if (!(nowMs >= v.start_ms && nowMs < v.end_ms) || !sub.stage.hasAudibleMusic()) {
					sub.stage.stopAllAudio(true);
					continue;
				}
				const subClock = evaluatePreparedSubVideoClock(sub.prepared, nowMs, false, 1, sub.stage.manifest.duration_ms, sub.cutIntervals);
				const childMuted = mutedOverride || subClock.muted;
				const childVol = childMuted ? 0 : clamp(subClock.volume * effectiveScale, 0, 2);
				syncChildGain(ctx, sub, childVol);
				const discontinuity = advanceChildAudioClock(sub, nowMs, subClock, 1);
				if (subClock.active && !childMuted && childVol > 0) {
					if (discontinuity) sub.stage.stopAllAudio();
					sub.stage.syncAudio(subClock.timeMs, false, 1, false, 1, false, "interaction");
				} else sub.stage.stopAllAudio();
			}
			return;
		}
		endedDuringPauseIds.clear();
		const ctx = host.ensureAudioContext();
		const dest = host.getDestinationNode();
		if (!ctx || !dest) return;
		if (forceRestart) stopNonContinuingAudio();
		const extraSpeech = timeline.hasMusic && playMusic ? getMusicSpeech(externalSpeechWindows) : void 0;
		const musicBusGain = audioState.musicMuted ? 0 : audioState.musicVolume;
		for (const pc of timeline.audioClips) {
			const clip = pc.clip;
			if (pc.isMusic && !playMusic) {
				stopSingleActiveSource(clip.id);
				continue;
			}
			const inWindow = nowMs >= pc.startMs && nowMs < pc.endMs;
			const existing = activeAudioSources.get(clip.id);
			if (!inWindow) {
				if (existing) stopSingleActiveSource(clip.id);
				continue;
			}
			const targetClipGain = pc.isMusic ? evaluatePreparedMusicClipGain(timeline, pc, nowMs, extraSpeech) * musicBusGain * effectiveScale : evaluateAudioClipGainSorted(clip, pc.gainKeyframes, nowMs, manifest.duration_ms) * effectiveScale;
			if (existing && existing.pausedContinue) {
				const buf = audioBufferCache.get(withCacheBust(pc.url));
				const masterOffsetSec = buf ? computeAudioClipBufferOffsetSec(clip, nowMs, buf.duration, manifest.duration_ms) : void 0;
				activeAudioSources.delete(clip.id);
				const nowTime = ctx.currentTime;
				const fadeStart = Math.max(nowTime, existing.fadeIn?.untilSec ?? 0);
				const currentGain = existing.fadeIn && nowTime < existing.fadeIn.untilSec ? existing.fadeIn.targetGain : Math.max(0, existing.gain.gain.value);
				try {
					existing.gain.gain.cancelScheduledValues(fadeStart);
					existing.gain.gain.setValueCurveAtTime(buildEqualPowerFadeOut(currentGain), fadeStart, MUSIC_RESUME_CROSSFADE_SEC);
				} catch {
					existing.gain.gain.setValueAtTime(currentGain, fadeStart);
					existing.gain.gain.linearRampToValueAtTime(0, fadeStart + MUSIC_RESUME_CROSSFADE_SEC);
				}
				const fading = {
					source: existing.source,
					gain: existing.gain,
					panner: existing.panner
				};
				fading.timer = setTimeout(() => {
					fadingAudioSources.delete(fading);
					try {
						fading.source.stop();
					} catch {}
					fading.source.disconnect();
					fading.gain.disconnect();
					fading.panner?.disconnect();
				}, Math.round((fadeStart - nowTime + MUSIC_RESUME_CROSSFADE_SEC + .04) * 1e3));
				fadingAudioSources.add(fading);
				if (buf && masterOffsetSec !== void 0) {
					const nextEntry = startAudioClipNode(ctx, dest, pc, buf, masterOffsetSec, 0, playbackRate, nowMs, false);
					try {
						nextEntry.gain.gain.setValueCurveAtTime(buildEqualPowerFadeIn(targetClipGain), fadeStart, MUSIC_RESUME_CROSSFADE_SEC);
					} catch {
						nextEntry.gain.gain.setValueAtTime(0, fadeStart);
						nextEntry.gain.gain.linearRampToValueAtTime(targetClipGain, fadeStart + MUSIC_RESUME_CROSSFADE_SEC);
					}
					nextEntry.targetGain = targetClipGain;
					nextEntry.fadeIn = {
						untilSec: Math.max(fadeStart, ctx.currentTime) + MUSIC_RESUME_CROSSFADE_SEC,
						targetGain: targetClipGain
					};
				}
				continue;
			}
			if (!existing) {
				const buf = audioBufferCache.get(withCacheBust(pc.url));
				if (!buf) continue;
				const offsetSec = computeAudioClipBufferOffsetSec(clip, nowMs, buf.duration, manifest.duration_ms);
				if (offsetSec === void 0) continue;
				startAudioClipNode(ctx, dest, pc, buf, offsetSec, targetClipGain, playbackRate, nowMs, false);
			} else syncClipParameters(ctx, existing, playbackRate, targetClipGain);
		}
		for (const sub of subVideos.values()) {
			if (!sub.stage) continue;
			const v = sub.visual;
			if (!(nowMs >= v.start_ms && nowMs < v.end_ms)) {
				sub.stage.stopAllAudio();
				sub.lastAudioParentMs = void 0;
				sub.lastAudioChildMs = void 0;
				continue;
			}
			const subClock = evaluatePreparedSubVideoClock(sub.prepared, nowMs, playing, playbackRate, sub.stage.manifest.duration_ms, sub.cutIntervals);
			const childMuted = mutedOverride || subClock.muted;
			syncChildGain(ctx, sub, childMuted ? 0 : clamp(subClock.volume * effectiveScale, 0, 2));
			const childPlaying = subClock.playing && subClock.active;
			const childDiscontinuity = advanceChildAudioClock(sub, nowMs, subClock, playbackRate);
			sub.stage.syncAudio(subClock.timeMs, childPlaying, subClock.rate, forceRestart || childDiscontinuity, 1, childMuted, pauseReason, childPlaying ? getParentSpeech(sub, nowMs, externalSpeechWindows) : void 0);
		}
	}
	function handleWindowMessage(event) {
		if (destroyed) return false;
		const msg = event.data;
		if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return false;
		const entry = htmlPool.find((item) => item.iframe.contentWindow === event.source);
		if (entry) {
			if (!(isAllowedMessageOrigin(event.origin, entry.expectedOrigin, { allowOpaque: true }) || Boolean(allowedProxyOrigin && event.origin === allowedProxyOrigin))) return true;
			switch (msg.type) {
				case "webvideo:applied":
					if (!parseViewApplied(msg)) break;
					entry.ready = true;
					entry.iframe.style.opacity = "1";
					if (entry.assignedVisualId) requestHtmlMeasurements(entry, entry.assignedVisualId);
					break;
				case "webvideo:geometry": {
					if (typeof msg.requestId !== "string") break;
					const pending = pendingMeasureVisual.get(msg.requestId);
					if (!pending || pending.entry !== entry) break;
					pendingMeasureVisual.delete(msg.requestId);
					if (entry.assignedVisualId === pending.visualId && entry.lastView === pending.view && entry.lastStep === pending.step && pending.layoutGen === layoutGen) {
						const parsedGeom = parseViewGeometry(msg, pending.targetIds);
						if (!parsedGeom) break;
						const prefix = `${pending.visualId}:`;
						for (const existingKey of [...entry.measured.keys()]) if (existingKey.startsWith(prefix)) entry.measured.delete(existingKey);
						for (const [key, geom] of Object.entries(parsedGeom.geometry)) entry.measured.set(`${prefix}${key}`, geom);
						entry.effectStaticKey = "";
						geomVersion++;
						renderEffectsOnly(lastRenderedNowMs);
						renderInteractions(lastRenderedNowMs, lastCam);
					}
					break;
				}
				case "webvideo:navigate": {
					if (!entry.assignedVisualId || !host.onNavigate) break;
					const nav = parseViewNavigate(msg);
					if (!nav) break;
					const matchingVisual = manifest.visuals.find((v) => v.kind === "html" && htmlViewUrl(v.src) === entry.src && (nav.view === void 0 || String(v.view ?? "") === String(nav.view)));
					if (matchingVisual) {
						let targetMs = matchingVisual.start_ms;
						if (nav.step !== void 0 && matchingVisual.steps) {
							const st = matchingVisual.steps.find((s) => String(s.step) === String(nav.step));
							if (st) targetMs = st.at_ms;
						}
						host.onNavigate(targetMs);
					}
					break;
				}
				case "webvideo:key": {
					if (!entry.assignedVisualId) break;
					const parsedKey = parseViewKey(msg);
					if (parsedKey) host.onShortcutKey?.(parsedKey.key);
					break;
				}
			}
			return true;
		}
		for (const sub of subVideos.values()) if (sub.stage?.handleWindowMessage(event)) return true;
		return false;
	}
	function resetInteractionClock() {
		lastInteractionPlayMs = void 0;
		includeInteractionStartNext = false;
		for (const sub of subVideos.values()) {
			sub.lastRenderedChildMs = void 0;
			sub.stage?.resetInteractionClock();
		}
	}
	function resetInteractionPauses() {
		triggeredPauses.clear();
		lastInteractionPlayMs = void 0;
		includeInteractionStartNext = false;
		for (const sub of subVideos.values()) {
			sub.lastRenderedChildMs = void 0;
			sub.stage?.resetInteractionPauses();
		}
	}
	function destroy() {
		destroyed = true;
		effectRenderer.destroy();
		retirePendingMeasurements();
		stopAllAudio();
		for (const item of htmlPool) {
			item.measured.clear();
			try {
				item.iframe.src = "about:blank";
			} catch {}
			item.effectCanvas.width = 0;
			item.effectCanvas.height = 0;
			item.wrapper.remove();
			item.effectCanvas.remove();
		}
		htmlPool.length = 0;
		for (const item of mediaLayers.values()) {
			if (item.visual.kind === "video") {
				const vid = item.el;
				try {
					vid.pause();
					vid.removeAttribute("src");
					vid.load();
				} catch {}
			}
			item.effectCanvas.width = 0;
			item.effectCanvas.height = 0;
			item.wrapper.remove();
			item.effectCanvas.remove();
		}
		mediaLayers.clear();
		imageCache.clear();
		for (const sub of subVideos.values()) {
			sub.stage?.destroy();
			sub.gainNode?.disconnect();
			sub.effectCanvas.width = 0;
			sub.effectCanvas.height = 0;
			sub.wrapper.remove();
			sub.effectCanvas.remove();
		}
		subVideos.clear();
		projectedSpeech = void 0;
		mixedSpeech = void 0;
		triggeredPauses.clear();
		activeInteractions.length = 0;
		renderedInteractions.clear();
		audioBufferCache.clear();
		rawAudioCache.clear();
		failedAudioUrls.clear();
		pendingAudioFetches.clear();
		pendingAudioDecodes.clear();
		interactionsHost.innerHTML = "";
		if (!options.stageGroup) stageGroup.remove();
		if (!options.stageEffectsCanvas) stageEffectsCanvas.remove();
		if (!options.frameGroup) frameGroup.remove();
		if (!options.interactionsHost) interactionsHost.remove();
	}
	return {
		manifest,
		manifestUrl,
		stageEl,
		resize,
		renderFrame,
		renderEffectsOnly,
		syncAudio,
		stopAllAudio,
		stopNonContinuingAudio,
		suspendMedia,
		preloadAudio,
		isAudioReady,
		hasAudibleMusic,
		handleWindowMessage,
		getProjectedSpeechWindows,
		flushInteractionPauseBefore,
		findEarliestInteractionPause,
		setInteractionClock,
		getTriggeredPauses,
		restoreTriggeredPauses,
		setAllowReveal,
		resetInteractionPauses,
		resetInteractionClock,
		destroy
	};
}
// dist/companion.js
function formatTimeMs(ms) {
	const totalSec = Math.max(0, Math.floor(ms / 1e3));
	const h = Math.floor(totalSec / 3600);
	const m = Math.floor(totalSec % 3600 / 60);
	const s = totalSec % 60;
	if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
	return `${m}:${String(s).padStart(2, "0")}`;
}
function copyText(text) {
	if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true, () => fallbackCopy(text));
	return Promise.resolve(fallbackCopy(text));
}
function fallbackCopy(text) {
	try {
		const ta = document.createElement("textarea");
		ta.value = text;
		ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
		document.body.appendChild(ta);
		ta.select();
		const ok = document.execCommand("copy");
		ta.remove();
		return ok;
	} catch {
		return false;
	}
}
function safeHref(raw) {
	const trimmed = raw.trim();
	if (!trimmed) return void 0;
	if (trimmed.startsWith("//")) return void 0;
	if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
		try {
			const u = new URL(trimmed);
			if (u.protocol === "http:" || u.protocol === "https:" || u.protocol === "mailto:") return u.href;
		} catch {
			return;
		}
		return;
	}
	return trimmed;
}
function formatLinkHost(raw) {
	try {
		const u = new URL(raw, location.href);
		const path = u.pathname === "/" ? "" : u.pathname.replace(/\/$/, "");
		const shortPath = path.length > 28 ? `${path.slice(0, 27)}…` : path;
		return `${u.host}${shortPath}`;
	} catch {
		return raw;
	}
}
const companionCss = `
.wv-scrub { position:relative; height:26px; display:flex; align-items:center; cursor:pointer; touch-action:none; user-select:none; outline:none }
.wv-scrub:focus-visible .wv-scrub-segs { outline:2px solid var(--wv-accent, #60a5fa); outline-offset:3px; border-radius:999px }
.wv-scrub-segs { position:relative; display:flex; align-items:center; width:100%; height:5px; gap:3px; transition:height .12s }
.wv-scrub:hover .wv-scrub-segs, .wv-scrub.dragging .wv-scrub-segs { height:7px }
.wv-scrub-seg { position:relative; flex:1 0 0; height:100%; border-radius:999px; background:#8596ad40; overflow:hidden; transition:background .12s }
.wv-scrub-seg.active { background:#8596ad66 }
.wv-scrub-fill { position:absolute; inset:0 auto 0 0; width:0%; border-radius:999px; background:var(--wv-accent, #60a5fa) }
.wv-scrub-thumb { position:absolute; top:50%; left:0%; width:13px; height:13px; border-radius:50%; background:var(--wv-accent, #60a5fa); transform:translate(-50%,-50%) scale(0.85); transition:transform .12s; box-shadow:0 0 0 2px var(--wv-surface, #151d28); pointer-events:none; z-index:2 }
.wv-scrub:hover .wv-scrub-thumb, .wv-scrub.dragging .wv-scrub-thumb { transform:translate(-50%,-50%) scale(1.12) }
.wv-reveal-highlight { outline:2px solid var(--wv-accent, #60a5fa); outline-offset:2px; border-radius:10px; box-shadow:0 0 0 4px color-mix(in srgb, var(--wv-accent, #60a5fa) 22%, transparent) }
.wv-reveal-bar { display:flex; flex-wrap:wrap; align-items:center; gap:6px; padding:7px 10px; border-top:1px solid #8596ad24; background:color-mix(in srgb, var(--wv-surface, #151d28) 70%, transparent) }
.wv-reveal-return { appearance:none; border:1px solid var(--wv-accent, #60a5fa); background:color-mix(in srgb, var(--wv-accent, #60a5fa) 18%, transparent); color:var(--wv-fg, #e2e8f0); font:600 11px/1.2 system-ui,-apple-system,sans-serif; padding:4px 9px; border-radius:999px; cursor:pointer }
.wv-reveal-return:hover { background:color-mix(in srgb, var(--wv-accent, #60a5fa) 32%, transparent) }
.wv-scene-chip { appearance:none; border:1px solid #8596ad3d; background:#8596ad16; color:var(--wv-fg, #e2e8f0); font:500 11px/1.2 system-ui,-apple-system,sans-serif; padding:4px 8px; border-radius:999px; cursor:pointer }
.wv-scene-chip:hover { border-color:var(--wv-accent, #60a5fa); color:var(--wv-accent, #60a5fa) }
.wv-link-item { display:flex; flex-direction:column; gap:5px; border-radius:10px }
.wv-link-item .wv-reveal-bar { border-top:none; padding:2px 4px 4px; background:transparent }
.wv-scrub-tip { position:absolute; bottom:calc(100% + 8px); left:0; transform:translateX(-50%); pointer-events:none; background:var(--wv-surface, #151d28); color:var(--wv-ink, #f1f5f9); border:1px solid var(--wv-line, #8996aa42); border-radius:10px; padding:6px; font:600 12px/1.3 system-ui,-apple-system,sans-serif; white-space:nowrap; box-shadow:0 10px 28px rgba(0,0,0,.45); opacity:0; transition:opacity .12s; z-index:20; display:flex; flex-direction:column; gap:5px }
.wv-scrub-tip.visible { opacity:1 }
.wv-scrub-tip-img { display:block; width:168px; aspect-ratio:16/9; object-fit:cover; border-radius:6px; background:#0b0f19 }
.wv-scrub-tip-img[hidden] { display:none }
.wv-scrub-tip-row { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:0 3px }
.wv-scrub-tip-time { font:600 11px/1 ui-monospace,monospace; color:var(--wv-accent, #60a5fa) }
.wv-panel { position:relative; display:flex; flex-direction:column; height:100%; min-height:0; background:var(--wv-surface, #151d28); color:var(--wv-ink, #f1f5f9); border-left:1px solid var(--wv-line, #8996aa42); font:14px/1.5 system-ui,-apple-system,sans-serif; container-type:inline-size }
.wv-head { display:flex; align-items:center; gap:6px; padding:10px 12px; border-bottom:1px solid var(--wv-line, #8996aa42) }
.wv-tabs { display:flex; gap:4px; flex:1; overflow-x:auto; scrollbar-width:none }
.wv-tabs::-webkit-scrollbar { display:none }
.wv-tab { border:0; background:transparent; color:inherit; font:600 12px/1 system-ui,sans-serif; padding:7px 9px; border-radius:8px; cursor:pointer; white-space:nowrap; opacity:.82 }
.wv-tab:hover { background:#8596ad2a; opacity:1 }
.wv-tab.active { background:var(--wv-accent, #60a5fa); color:var(--wv-accent-ink, #0b0f19); opacity:1 }
.wv-close { border:0; background:transparent; color:inherit; width:30px; height:30px; border-radius:8px; cursor:pointer; font-size:16px; flex:0 0 auto }
.wv-close:hover { background:#8596ad2a }
.wv-search-wrap { padding:8px 12px; border-bottom:1px solid var(--wv-line, #8996aa42) }
.wv-search { width:100%; box-sizing:border-box; padding:7px 10px; border-radius:8px; border:1px solid var(--wv-line, #8996aa42); background:var(--wv-canvas, #0b1018); color:inherit; font:13px/1.4 system-ui,sans-serif }
.wv-body { flex:1; overflow:auto; padding:12px; display:flex; flex-direction:column; gap:10px; scroll-behavior:smooth }
.wv-follow-btn { position:absolute; bottom:14px; left:50%; transform:translateX(-50%); border:0; border-radius:999px; padding:7px 14px; font:600 12px/1.2 system-ui,sans-serif; background:var(--wv-accent, #60a5fa); color:var(--wv-accent-ink, #0b0f19); cursor:pointer; box-shadow:0 8px 20px rgba(0,0,0,.35); z-index:10; transition:opacity .15s, transform .15s }
.wv-follow-btn[hidden] { display:none }
.wv-follow-btn:hover { transform:translateX(-50%) scale(1.03) }
.wv-chapter { border:1px solid var(--wv-line, #8996aa42); border-radius:10px; padding:10px 12px; background:#8596ad0d; transition:opacity .15s }
.wv-chapter.active { border-color:var(--wv-accent, #60a5fa) }
.wv-chapter.wv-chapter-excluded { opacity:.42 }
.wv-cuts-bar { display:flex; flex-wrap:wrap; align-items:center; gap:6px; padding-bottom:4px }
.wv-cut-pill { border:1px solid var(--wv-line, #8996aa42); background:#8596ad16; color:inherit; border-radius:999px; padding:5px 10px; font:600 11px/1.2 system-ui,sans-serif; cursor:pointer; transition:background .12s, border-color .12s }
.wv-cut-pill:hover { background:#8596ad2c }
.wv-cut-pill.active { background:var(--wv-accent, #60a5fa); color:var(--wv-accent-ink, #0b0f19); border-color:var(--wv-accent, #60a5fa) }
.wv-chapter-head { display:flex; align-items:center; gap:8px; cursor:pointer; border:0; background:transparent; color:inherit; width:100%; text-align:left; padding:0; font:600 13px/1.35 system-ui,sans-serif }
.wv-chapter-thumb { width:68px; aspect-ratio:16/9; object-fit:cover; border-radius:6px; background:#0b0f19; border:1px solid var(--wv-line, #8996aa42); flex:0 0 auto }
.wv-chapter-num { display:inline-flex; align-items:center; justify-content:center; min-width:22px; height:22px; padding:0 6px; border-radius:6px; font:700 11px/1 ui-monospace,monospace; background:var(--wv-accent, #60a5fa); color:var(--wv-accent-ink, #0b0f19) }
.wv-chapter-time { margin-left:auto; font:12px/1 ui-monospace,monospace; opacity:.7 }
.wv-chapter-prog { height:3px; margin-top:8px; border-radius:999px; background:#8596ad2e; overflow:hidden }
.wv-chapter-prog-fill { height:100%; width:0%; border-radius:999px; background:var(--wv-accent, #60a5fa); transition:width .12s linear }
.wv-para { margin:8px 0 0; font-size:14px; line-height:1.7; border-radius:6px; padding:2px 3px }
.wv-para:focus-visible { outline:2px solid var(--wv-accent, #60a5fa); outline-offset:2px }
.wv-speaker { display:inline-block; font:700 11px/1 system-ui,sans-serif; text-transform:uppercase; letter-spacing:.05em; opacity:.7; margin-right:6px }
.wv-word { cursor:pointer; padding:1px 2px; border-radius:4px; transition:background .1s, opacity .1s }
.wv-word:hover { background:#8596ad30 }
.wv-word-past { opacity:.92 }
.wv-word-active { background:var(--wv-accent, #60a5fa); color:var(--wv-accent-ink, #0b0f19); opacity:1 }
.wv-word-future { opacity:.62 }
.wv-snippet { margin-top:8px; border:1px solid var(--wv-line, #8996aa42); border-radius:8px; overflow:hidden; background:var(--wv-canvas, #0b1018) }
.wv-snippet-head { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 10px; font:600 11px/1 ui-monospace,monospace; border-bottom:1px solid var(--wv-line, #8996aa42); background:#8596ad16 }
.wv-snippet-title { display:inline-flex; align-items:center; gap:6px; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.wv-term-badge { display:inline-flex; align-items:center; justify-content:center; padding:2px 5px; border-radius:4px; background:#8596ad30; font:700 10px/1 ui-monospace,monospace }
.wv-copy-btn { border:0; background:var(--wv-accent, #60a5fa); color:var(--wv-accent-ink, #0b0f19); font:600 11px/1 system-ui,sans-serif; padding:4px 8px; border-radius:6px; cursor:pointer; flex:0 0 auto }
.wv-snippet-code { margin:0; padding:10px; overflow:auto; font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace }
.wv-links { display:flex; flex-direction:column; gap:6px; margin-top:8px }
.wv-link { display:flex; flex-direction:column; gap:2px; padding:7px 10px; border-radius:8px; text-decoration:none; background:#8596ad1a; color:inherit; border:1px solid transparent; transition:background .12s, border-color .12s }
.wv-link:hover { background:#8596ad30; border-color:var(--wv-line, #8996aa42) }
.wv-link-label { font:600 13px/1.3 system-ui,sans-serif }
.wv-link-host { font:500 11px/1.2 ui-monospace,monospace; opacity:.65; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.wv-empty { opacity:.65; font-size:13px; text-align:center; padding:24px 8px }
@container (max-width: 365px) {
  .wv-head { padding:8px 10px }
  .wv-tab { padding:6px 7px; font-size:11px }
}
`;
function mountScrubber(host, onSeek, resolveThumbnail) {
	host.innerHTML = `<div class="wv-scrub" role="slider" tabindex="0" aria-label="Seek timeline" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-valuetext="0:00 of 0:00">
    <div class="wv-scrub-segs"></div>
    <div class="wv-scrub-thumb"></div>
    <div class="wv-scrub-tip" aria-hidden="true"><img class="wv-scrub-tip-img" alt="" hidden><div class="wv-scrub-tip-row"><span class="wv-scrub-tip-title"></span><span class="wv-scrub-tip-time"></span></div></div>
  </div>`;
	const scrub = host.querySelector(".wv-scrub");
	const segsHost = host.querySelector(".wv-scrub-segs");
	const thumb = host.querySelector(".wv-scrub-thumb");
	const tip = host.querySelector(".wv-scrub-tip");
	const tipImg = host.querySelector(".wv-scrub-tip-img");
	const tipTitle = host.querySelector(".wv-scrub-tip-title");
	const tipTime = host.querySelector(".wv-scrub-tip-time");
	let currentDuration = 1;
	let currentElapsed = 0;
	let currentChapters = [];
	let currentCutIntervals = [];
	let currentProjectedSlices = [];
	let segNodes = [];
	let dragging = false;
	let lastChaptersRef;
	let lastCutIntervalsRef;
	let lastDurationForSegs = -1;
	let lastSegSig = "";
	let lastThumbLeft = "";
	let lastAriaNow = "";
	let lastAriaText = "";
	let lastActiveSegIdx = -1;
	let segsSortedNonOverlapping = true;
	let lastSeekAt = 0;
	let pendingSeekTimer;
	let pendingSeekMs;
	const clientXToDisplayMs = (clientX) => {
		const rect = scrub.getBoundingClientRect();
		if (rect.width <= 0) return {
			displayMs: 0,
			sourceMs: cutToSourceTime(currentCutIntervals, 0),
			pct: 0
		};
		const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
		const displayMs = pct * currentDuration;
		return {
			displayMs,
			sourceMs: currentCutIntervals.length > 0 ? cutToSourceTime(currentCutIntervals, displayMs) : displayMs,
			pct
		};
	};
	const chapterInfoAtDisplayMs = (displayMs) => {
		if (currentCutIntervals.length > 0) {
			if (currentProjectedSlices.length === 0) return void 0;
			for (const slice of currentProjectedSlices) if (displayMs >= slice.startMs && displayMs < slice.endMs) {
				const arrIdx = currentChapters.indexOf(slice.chapter);
				return {
					chapter: slice.chapter,
					displayIndex: getChapterIndex(slice.chapter, Math.max(0, arrIdx))
				};
			}
			const last = currentProjectedSlices[currentProjectedSlices.length - 1];
			const arrIdx = currentChapters.indexOf(last.chapter);
			return {
				chapter: last.chapter,
				displayIndex: getChapterIndex(last.chapter, Math.max(0, arrIdx))
			};
		}
		const idx = findChapterIndexAt(currentChapters, displayMs);
		if (idx < 0) return void 0;
		return {
			chapter: currentChapters[idx],
			displayIndex: getChapterIndex(currentChapters[idx], idx)
		};
	};
	const showTip = (clientX) => {
		const rect = scrub.getBoundingClientRect();
		if (rect.width <= 0) return;
		const { displayMs, pct } = clientXToDisplayMs(clientX);
		const info = chapterInfoAtDisplayMs(displayMs);
		const thumbUrl = info ? resolveThumbnail?.(info.chapter) : void 0;
		if (thumbUrl) {
			if (tipImg.getAttribute("src") !== thumbUrl) tipImg.src = thumbUrl;
			tipImg.hidden = false;
		} else tipImg.hidden = true;
		tipTitle.textContent = info ? `${String(info.displayIndex).padStart(2, "0")} · ${info.chapter.title}` : "";
		tipTime.textContent = formatTimeMs(displayMs);
		tip.classList.add("visible");
		const tipW = tip.offsetWidth || 180;
		const rawLeft = pct * rect.width;
		const clamped = Math.max(tipW / 2 + 4, Math.min(rect.width - tipW / 2 - 4, rawLeft));
		tip.style.left = `${clamped}px`;
	};
	const hideTip = () => {
		tip.classList.remove("visible");
	};
	const throttledSeek = (ms, immediate = false) => {
		if (immediate) {
			if (pendingSeekTimer !== void 0) {
				clearTimeout(pendingSeekTimer);
				pendingSeekTimer = void 0;
			}
			pendingSeekMs = void 0;
			lastSeekAt = performance.now();
			onSeek(ms);
			return;
		}
		const now = performance.now();
		if (now - lastSeekAt >= 60) {
			lastSeekAt = now;
			onSeek(ms);
		} else {
			pendingSeekMs = ms;
			if (pendingSeekTimer === void 0) pendingSeekTimer = window.setTimeout(() => {
				pendingSeekTimer = void 0;
				if (pendingSeekMs !== void 0) {
					lastSeekAt = performance.now();
					const target = pendingSeekMs;
					pendingSeekMs = void 0;
					onSeek(target);
				}
			}, 60 - (now - lastSeekAt));
		}
	};
	scrub.addEventListener("pointerdown", (e) => {
		dragging = true;
		scrub.classList.add("dragging");
		scrub.setPointerCapture(e.pointerId);
		const { sourceMs } = clientXToDisplayMs(e.clientX);
		showTip(e.clientX);
		throttledSeek(sourceMs, true);
	});
	scrub.addEventListener("pointermove", (e) => {
		showTip(e.clientX);
		if (dragging) {
			const { sourceMs } = clientXToDisplayMs(e.clientX);
			throttledSeek(sourceMs, false);
		}
	});
	scrub.addEventListener("pointerup", (e) => {
		if (!dragging) return;
		dragging = false;
		scrub.classList.remove("dragging");
		const { sourceMs } = clientXToDisplayMs(e.clientX);
		throttledSeek(sourceMs, true);
	});
	scrub.addEventListener("pointercancel", () => {
		dragging = false;
		scrub.classList.remove("dragging");
		hideTip();
	});
	scrub.addEventListener("pointerleave", () => {
		if (!dragging) hideTip();
	});
	scrub.addEventListener("keydown", (e) => {
		const step = e.shiftKey ? 5e3 : 1e3;
		const toSource = (displayMs) => currentCutIntervals.length > 0 ? cutToSourceTime(currentCutIntervals, displayMs) : displayMs;
		if (e.key === "ArrowLeft") {
			e.preventDefault();
			e.stopPropagation();
			onSeek(toSource(Math.max(0, currentElapsed - step)));
		} else if (e.key === "ArrowRight") {
			e.preventDefault();
			e.stopPropagation();
			onSeek(toSource(Math.min(currentDuration, currentElapsed + step)));
		} else if (e.key === "Home") {
			e.preventDefault();
			e.stopPropagation();
			onSeek(toSource(0));
		} else if (e.key === "End") {
			e.preventDefault();
			e.stopPropagation();
			onSeek(toSource(currentDuration));
		} else if (e.key === "[" || e.key === "]") {
			if (currentProjectedSlices.length === 0) return;
			e.preventDefault();
			e.stopPropagation();
			let idx = currentProjectedSlices.findIndex((s) => currentElapsed >= s.startMs && currentElapsed < s.endMs);
			if (idx < 0) idx = 0;
			const next = Math.max(0, Math.min(currentProjectedSlices.length - 1, idx + (e.key === "]" ? 1 : -1)));
			onSeek(currentProjectedSlices[next].sourceStartMs);
		}
	});
	function rebuildSegments(durationMs, chapters, cutIntervals) {
		const normalizedIntervals = cutIntervals ?? [];
		if (chapters === lastChaptersRef && normalizedIntervals === lastCutIntervalsRef && durationMs === lastDurationForSegs) return;
		lastChaptersRef = chapters;
		lastCutIntervalsRef = normalizedIntervals;
		lastDurationForSegs = durationMs;
		currentProjectedSlices = projectChapterSlicesForCut(chapters ?? [], normalizedIntervals);
		const list = currentProjectedSlices.length > 0 ? currentProjectedSlices.map((s) => ({
			startMs: s.startMs,
			endMs: Math.max(s.startMs + 1, s.endMs)
		})) : [{
			startMs: 0,
			endMs: Math.max(1, durationMs)
		}];
		const sig = `${durationMs}|${list.map((s) => `${s.startMs}-${s.endMs}`).join(",")}`;
		if (sig === lastSegSig) return;
		lastSegSig = sig;
		lastActiveSegIdx = -1;
		segsHost.innerHTML = "";
		segsHost.style.gap = list.length > 60 ? "0px" : list.length > 20 ? "1px" : "3px";
		segNodes = [];
		for (const seg of list) {
			const el = document.createElement("div");
			el.className = "wv-scrub-seg";
			el.style.flexGrow = String(Math.max(1, seg.endMs - seg.startMs));
			const fill = document.createElement("div");
			fill.className = "wv-scrub-fill";
			el.appendChild(fill);
			segsHost.appendChild(el);
			segNodes.push({
				el,
				fill,
				startMs: seg.startMs,
				endMs: seg.endMs,
				lastPct: -1,
				lastActive: false
			});
		}
		segsSortedNonOverlapping = true;
		for (let i = 1; i < segNodes.length; i++) if (segNodes[i].startMs < segNodes[i - 1].endMs || segNodes[i].startMs < segNodes[i - 1].startMs) {
			segsSortedNonOverlapping = false;
			break;
		}
	}
	function syncSegNode(seg, elapsedMs) {
		const span = Math.max(1, seg.endMs - seg.startMs);
		const segPct = elapsedMs <= seg.startMs ? 0 : elapsedMs >= seg.endMs ? 100 : (elapsedMs - seg.startMs) / span * 100;
		const roundedPct = Math.round(segPct * 100) / 100;
		if (seg.lastPct !== roundedPct) {
			seg.lastPct = roundedPct;
			seg.fill.style.width = `${roundedPct}%`;
		}
		const isActive = elapsedMs >= seg.startMs && elapsedMs < seg.endMs;
		if (seg.lastActive !== isActive) {
			seg.lastActive = isActive;
			seg.el.classList.toggle("active", isActive);
		}
	}
	return {
		update(elapsedMs, durationMs, chapters, cutIntervals) {
			currentCutIntervals = cutIntervals ?? [];
			const hasCut = currentCutIntervals.length > 0;
			const displayDuration = Math.max(1, hasCut ? getCutTotalDuration(currentCutIntervals) : durationMs);
			const displayElapsed = hasCut ? sourceToCutTime(currentCutIntervals, elapsedMs) : elapsedMs;
			currentDuration = displayDuration;
			currentElapsed = displayElapsed;
			currentChapters = chapters ?? [];
			rebuildSegments(displayDuration, chapters, currentCutIntervals);
			const pct = Math.max(0, Math.min(100, displayElapsed / displayDuration * 100));
			const thumbLeft = `${pct}%`;
			if (lastThumbLeft !== thumbLeft) {
				lastThumbLeft = thumbLeft;
				thumb.style.left = thumbLeft;
			}
			const ariaNow = String(Math.round(pct));
			if (lastAriaNow !== ariaNow) {
				lastAriaNow = ariaNow;
				scrub.setAttribute("aria-valuenow", ariaNow);
			}
			const ariaText = `${formatTimeMs(displayElapsed)} of ${formatTimeMs(displayDuration)}`;
			if (lastAriaText !== ariaText) {
				lastAriaText = ariaText;
				scrub.setAttribute("aria-valuetext", ariaText);
			}
			if (segNodes.length === 0) return;
			if (!segsSortedNonOverlapping) {
				for (let i = 0; i < segNodes.length; i++) syncSegNode(segNodes[i], displayElapsed);
				lastActiveSegIdx = -1;
				return;
			}
			const nextActiveIdx = Math.max(0, findLastAtOrBefore(segNodes, displayElapsed, (s) => s.startMs));
			if (lastActiveSegIdx === nextActiveIdx && segNodes[nextActiveIdx].lastPct >= 0) syncSegNode(segNodes[nextActiveIdx], displayElapsed);
			else if (lastActiveSegIdx >= 0 && Math.abs(nextActiveIdx - lastActiveSegIdx) <= 2) {
				const lo = Math.max(0, Math.min(lastActiveSegIdx, nextActiveIdx));
				const hi = Math.min(segNodes.length - 1, Math.max(lastActiveSegIdx, nextActiveIdx));
				for (let i = lo; i <= hi; i++) syncSegNode(segNodes[i], displayElapsed);
				lastActiveSegIdx = nextActiveIdx;
			} else {
				for (let i = 0; i < segNodes.length; i++) syncSegNode(segNodes[i], displayElapsed);
				lastActiveSegIdx = nextActiveIdx;
			}
		},
		isDragging() {
			return dragging;
		}
	};
}
function mountCompanionPanel(host, callbacks) {
	let chapters = [];
	let cuts = [];
	let activeCutId;
	let revealRefsBySnippet = /* @__PURE__ */ new Map();
	let revealRefsByLink = /* @__PURE__ */ new Map();
	let activeReveal;
	let activeTab = "all";
	let query = "";
	let currentMs = 0;
	let panelVisible = false;
	let pendingHighlight = false;
	let autoFollow = true;
	let programmaticScrollUntil = 0;
	let lastScrolledWord;
	let chapterNodes = [];
	let chapterNodeById = /* @__PURE__ */ new Map();
	let wordNodes = [];
	let wordPrefixMaxEndMs = [];
	let lastActiveChapterNode;
	let lastActiveChapterId;
	let chapterProgressDirty = true;
	let chaptersNonOverlapping = true;
	let lastActiveWordEl;
	let wordBoundaryIdx = -1;
	let activeWordIndices = [];
	host.innerHTML = `<aside class="wv-panel" aria-label="Companion panel">
    <div class="wv-head">
      <div class="wv-tabs" role="tablist">
        <button class="wv-tab active" data-tab="all" role="tab" aria-selected="true">Transcript</button>
        <button class="wv-tab" data-tab="chapters" role="tab" aria-selected="false">Chapters</button>
        <button class="wv-tab" data-tab="code" role="tab" aria-selected="false">Code</button>
        <button class="wv-tab" data-tab="links" role="tab" aria-selected="false">Links</button>
      </div>
      <button class="wv-close" aria-label="Close companion" title="Close (T)">×</button>
    </div>
    <div class="wv-search-wrap"><input class="wv-search" type="search" placeholder="Search transcript & snippets (/)" aria-label="Search companion"></div>
    <div class="wv-body"></div>
    <button class="wv-follow-btn" type="button" hidden>↓ Follow narrator</button>
  </aside>`;
	const tabBtns = Array.from(host.querySelectorAll(".wv-tab"));
	const closeBtn = host.querySelector(".wv-close");
	const searchInput = host.querySelector(".wv-search");
	const body = host.querySelector(".wv-body");
	const followBtn = host.querySelector(".wv-follow-btn");
	const pauseAutoFollow = () => {
		if (performance.now() < programmaticScrollUntil) return;
		if (autoFollow && activeTab === "all") {
			autoFollow = false;
			followBtn.hidden = false;
		}
	};
	body.addEventListener("wheel", pauseAutoFollow, { passive: true });
	body.addEventListener("touchmove", pauseAutoFollow, { passive: true });
	body.addEventListener("scroll", () => {
		if (performance.now() < programmaticScrollUntil) return;
		if (autoFollow && activeTab === "all") {
			autoFollow = false;
			followBtn.hidden = false;
		}
	}, { passive: true });
	followBtn.addEventListener("click", () => {
		autoFollow = true;
		followBtn.hidden = true;
		lastScrolledWord = void 0;
		scrollActiveWordIntoView(true);
	});
	closeBtn.addEventListener("click", () => callbacks.onClose());
	for (const btn of tabBtns) btn.addEventListener("click", () => {
		const tab = btn.dataset.tab;
		setTab(tab);
	});
	searchInput.addEventListener("input", () => {
		query = searchInput.value.trim().toLowerCase();
		render();
	});
	function updateTabCounts() {
		const chCount = chapters.length;
		const codeCount = chapters.reduce((sum, c) => sum + c.snippets.length, 0);
		const linkCount = chapters.reduce((sum, c) => sum + c.links.length, 0);
		for (const btn of tabBtns) {
			const tab = btn.dataset.tab;
			if (tab === "chapters") btn.textContent = chCount > 0 ? `Chapters (${chCount})` : "Chapters";
			else if (tab === "code") btn.textContent = codeCount > 0 ? `Code (${codeCount})` : "Code";
			else if (tab === "links") btn.textContent = linkCount > 0 ? `Links (${linkCount})` : "Links";
		}
	}
	function setTab(tab) {
		activeTab = tab;
		for (const btn of tabBtns) {
			const match = btn.dataset.tab === tab;
			btn.classList.toggle("active", match);
			btn.setAttribute("aria-selected", match ? "true" : "false");
		}
		if (tab !== "all") followBtn.hidden = true;
		else followBtn.hidden = autoFollow;
		render();
	}
	function getActiveChapter() {
		const idx = findChapterIndexAt(chapters, currentMs);
		return idx >= 0 ? chapters[idx] : void 0;
	}
	function scrollActiveWordIntoView(force = false) {
		if (activeTab !== "all" || !autoFollow && !force) return;
		const activeWord = lastActiveWordEl;
		if (!activeWord || !force && activeWord === lastScrolledWord) return;
		const bodyRect = body.getBoundingClientRect();
		if (bodyRect.height <= 0) return;
		const wordRect = activeWord.getBoundingClientRect();
		const relTop = (wordRect.top - bodyRect.top) / bodyRect.height;
		if (force || relTop < .18 || relTop > .68) {
			lastScrolledWord = activeWord;
			programmaticScrollUntil = performance.now() + 700;
			const targetTop = body.scrollTop + (wordRect.top - bodyRect.top) - bodyRect.height * .32;
			body.scrollTo({
				top: Math.max(0, targetTop),
				behavior: "smooth"
			});
		}
	}
	function render() {
		body.innerHTML = "";
		chapterNodes = [];
		chapterNodeById = /* @__PURE__ */ new Map();
		wordNodes = [];
		wordPrefixMaxEndMs = [];
		lastActiveChapterNode = void 0;
		lastActiveChapterId = void 0;
		chapterProgressDirty = true;
		chaptersNonOverlapping = true;
		lastActiveWordEl = void 0;
		wordBoundaryIdx = -1;
		activeWordIndices = [];
		const q = query;
		let renderedCount = 0;
		const activeCut = activeCutId ? cuts.find((c) => c.id === activeCutId) : void 0;
		const activeCutIntervals = activeCut ? resolveCutIntervals(chapters, activeCut) : [];
		if (activeTab === "chapters" && cuts.length > 0) {
			const bar = document.createElement("div");
			bar.className = "wv-cuts-bar";
			bar.setAttribute("role", "group");
			bar.setAttribute("aria-label", "Cuts");
			const makePill = (id, label, isActive) => {
				const btn = document.createElement("button");
				btn.type = "button";
				btn.className = isActive ? "wv-cut-pill active" : "wv-cut-pill";
				btn.dataset.cutId = id;
				btn.setAttribute("aria-pressed", isActive ? "true" : "false");
				btn.textContent = label;
				btn.addEventListener("click", () => callbacks.onCutSelect?.(id));
				return btn;
			};
			bar.appendChild(makePill("", "Full", !activeCut));
			for (const c of cuts) bar.appendChild(makePill(c.id, c.label, activeCut?.id === c.id));
			body.appendChild(bar);
		}
		for (let ci = 0; ci < chapters.length; ci++) {
			const ch = chapters[ci];
			const matchesTitle = !q || ch.title.toLowerCase().includes(q);
			const matchingTranscript = ch.transcript.filter((b) => !q || b.text.toLowerCase().includes(q));
			const matchingSnippets = ch.snippets.filter((s) => !q || s.code.toLowerCase().includes(q) || (s.label ?? "").toLowerCase().includes(q));
			const matchingLinks = ch.links.filter((l) => !q || l.label.toLowerCase().includes(q) || l.url.toLowerCase().includes(q));
			if (activeTab === "code" && matchingSnippets.length === 0) continue;
			if (activeTab === "links" && matchingLinks.length === 0) continue;
			if (activeTab === "all") {
				if (q) {
					if (!matchesTitle && matchingTranscript.length === 0 && matchingSnippets.length === 0 && matchingLinks.length === 0) continue;
				} else if (ch.transcript.length === 0) continue;
			}
			if (activeTab === "chapters" && q && !matchesTitle) continue;
			const firstIncludedMs = activeCut ? firstIncludedTimeForChapter(activeCutIntervals, ch) : ch.start_ms;
			const excludedByCut = Boolean(activeCut && firstIncludedMs === void 0);
			renderedCount++;
			const card = document.createElement("section");
			card.className = excludedByCut && activeTab === "chapters" ? "wv-chapter wv-chapter-excluded" : "wv-chapter";
			card.dataset.chapterId = ch.id;
			card.dataset.startMs = String(ch.start_ms);
			card.dataset.endMs = String(ch.end_ms);
			const head = document.createElement("button");
			head.className = "wv-chapter-head";
			head.type = "button";
			if (activeTab === "chapters") {
				const thumbUrl = callbacks.resolveThumbnail?.(ch);
				if (thumbUrl) {
					const img = document.createElement("img");
					img.className = "wv-chapter-thumb";
					img.src = thumbUrl;
					img.alt = "";
					img.loading = "lazy";
					img.decoding = "async";
					head.appendChild(img);
				}
			}
			const numEl = document.createElement("span");
			numEl.className = "wv-chapter-num";
			numEl.textContent = String(getChapterIndex(ch, ci));
			const titleEl = document.createElement("span");
			titleEl.textContent = ch.title;
			const timeEl = document.createElement("span");
			timeEl.className = "wv-chapter-time";
			timeEl.textContent = formatTimeMs(firstIncludedMs ?? ch.start_ms);
			head.append(numEl, titleEl, timeEl);
			if (excludedByCut) {
				head.disabled = true;
				head.setAttribute("aria-disabled", "true");
			} else head.addEventListener("click", () => {
				callbacks.onChapterSelect(ch);
				callbacks.onSeek(firstIncludedMs ?? ch.start_ms);
			});
			card.appendChild(head);
			let progFill = null;
			if (activeTab === "chapters") {
				const prog = document.createElement("div");
				prog.className = "wv-chapter-prog";
				progFill = document.createElement("div");
				progFill.className = "wv-chapter-prog-fill";
				prog.appendChild(progFill);
				card.appendChild(prog);
			}
			const chNode = {
				el: card,
				id: ch.id,
				startMs: ch.start_ms,
				endMs: ch.end_ms,
				fill: progFill,
				lastActive: false,
				lastPct: -1
			};
			chapterNodes.push(chNode);
			chapterNodeById.set(ch.id, chNode);
			if (activeTab === "all") for (const block of matchingTranscript) {
				const p = document.createElement("p");
				p.className = "wv-para";
				p.tabIndex = 0;
				p.setAttribute("role", "button");
				p.setAttribute("aria-label", `Jump to ${formatTimeMs(block.start_ms)}`);
				p.addEventListener("keydown", (e) => {
					if (e.key === "Enter") {
						e.preventDefault();
						callbacks.onSeek(block.start_ms);
					}
				});
				if (block.speaker) {
					const sp = document.createElement("span");
					sp.className = "wv-speaker";
					sp.textContent = block.speaker;
					p.appendChild(sp);
				}
				if (block.words.length > 0) for (const w of block.words) {
					const span = document.createElement("span");
					span.className = "wv-word wv-word-future";
					span.dataset.startMs = String(w.start_ms);
					span.dataset.endMs = String(w.end_ms);
					span.textContent = w.text;
					span.addEventListener("click", () => callbacks.onSeek(w.start_ms));
					p.appendChild(span);
					p.appendChild(document.createTextNode(" "));
					wordNodes.push({
						el: span,
						startMs: w.start_ms,
						endMs: w.end_ms,
						state: 0
					});
				}
				else {
					const span = document.createElement("span");
					span.className = "wv-word wv-word-future";
					span.dataset.startMs = String(block.start_ms);
					span.dataset.endMs = String(block.end_ms);
					span.textContent = block.text;
					span.addEventListener("click", () => callbacks.onSeek(block.start_ms));
					p.appendChild(span);
					wordNodes.push({
						el: span,
						startMs: block.start_ms,
						endMs: block.end_ms,
						state: 0
					});
				}
				card.appendChild(p);
			}
			const appendRevealBar = (container, targetKind, itemId, refs) => {
				const returnMs = Boolean(itemId && activeReveal?.kind === targetKind && activeReveal.id === itemId) ? activeReveal?.returnMs : void 0;
				const hasRefs = Boolean(refs && refs.length > 0);
				if (returnMs === void 0 && !hasRefs) return;
				const bar = document.createElement("div");
				bar.className = "wv-reveal-bar";
				if (returnMs !== void 0) {
					const retBtn = document.createElement("button");
					retBtn.type = "button";
					retBtn.className = "wv-reveal-return";
					retBtn.dataset.returnMs = String(returnMs);
					retBtn.textContent = `↩ Return (${formatTimeMs(returnMs)})`;
					retBtn.addEventListener("click", () => {
						activeReveal = void 0;
						if (callbacks.onReturn) callbacks.onReturn(returnMs);
						else callbacks.onSeek(returnMs);
						render();
					});
					bar.appendChild(retBtn);
				}
				if (refs) for (const ref of refs) {
					const chip = document.createElement("button");
					chip.type = "button";
					chip.className = "wv-scene-chip";
					chip.dataset.startMs = String(ref.startMs);
					chip.dataset.interactionId = ref.interactionId;
					chip.textContent = `${ref.label} · ${formatTimeMs(ref.startMs)}`;
					chip.addEventListener("click", () => {
						callbacks.onSeek(ref.startMs);
					});
					bar.appendChild(chip);
				}
				container.appendChild(bar);
			};
			if (activeTab === "code" || activeTab === "all" && Boolean(q)) for (const sn of matchingSnippets) {
				const box = document.createElement("div");
				box.className = Boolean(sn.id && activeReveal?.kind === "snippet" && activeReveal.id === sn.id) ? "wv-snippet wv-reveal-highlight" : "wv-snippet";
				if (sn.id) box.dataset.snippetId = sn.id;
				const sh = document.createElement("div");
				sh.className = "wv-snippet-head";
				const title = document.createElement("span");
				title.className = "wv-snippet-title";
				if (sn.kind === "terminal") {
					const badge = document.createElement("span");
					badge.className = "wv-term-badge";
					badge.textContent = ">_";
					title.appendChild(badge);
				}
				const label = document.createElement("span");
				label.textContent = sn.label ?? sn.language ?? sn.kind;
				title.appendChild(label);
				const copyBtn = document.createElement("button");
				copyBtn.className = "wv-copy-btn";
				copyBtn.type = "button";
				copyBtn.textContent = "Copy";
				copyBtn.addEventListener("click", () => {
					copyText(sn.copy_text ?? sn.code).then((ok) => {
						copyBtn.textContent = ok ? "Copied" : "Copy";
						setTimeout(() => {
							copyBtn.textContent = "Copy";
						}, 1400);
					});
					callbacks.onCopy(sn, ch.id);
				});
				sh.append(title, copyBtn);
				const pre = document.createElement("pre");
				pre.className = "wv-snippet-code";
				const code = document.createElement("code");
				code.textContent = sn.code;
				pre.appendChild(code);
				box.append(sh, pre);
				appendRevealBar(box, "snippet", sn.id, sn.id ? revealRefsBySnippet.get(sn.id) : void 0);
				card.appendChild(box);
			}
			if (activeTab === "links" || activeTab === "all" && Boolean(q)) {
				const validLinks = matchingLinks.filter((ln) => safeHref(ln.url));
				if (validLinks.length > 0) {
					const wrap = document.createElement("div");
					wrap.className = "wv-links";
					for (const ln of validLinks) {
						const href = safeHref(ln.url);
						const item = document.createElement("div");
						item.className = Boolean(ln.id && activeReveal?.kind === "link" && activeReveal.id === ln.id) ? "wv-link-item wv-reveal-highlight" : "wv-link-item";
						if (ln.id) item.dataset.linkId = ln.id;
						const a = document.createElement("a");
						a.className = "wv-link";
						a.href = href;
						a.target = "_blank";
						a.rel = "noopener noreferrer";
						const lbl = document.createElement("span");
						lbl.className = "wv-link-label";
						lbl.textContent = `${ln.label} ↗`;
						const hostEl = document.createElement("span");
						hostEl.className = "wv-link-host";
						hostEl.textContent = formatLinkHost(href);
						a.append(lbl, hostEl);
						a.addEventListener("click", () => callbacks.onLink(ln, ch.id));
						item.appendChild(a);
						appendRevealBar(item, "link", ln.id, ln.id ? revealRefsByLink.get(ln.id) : void 0);
						wrap.appendChild(item);
					}
					card.appendChild(wrap);
				}
			}
			body.appendChild(card);
		}
		if (renderedCount === 0) {
			const empty = document.createElement("div");
			empty.className = "wv-empty";
			empty.textContent = q ? "No matching entries." : "No companion items in this tab.";
			body.appendChild(empty);
		}
		chaptersNonOverlapping = true;
		for (let i = 1; i < chapterNodes.length; i++) if (chapterNodes[i].startMs < chapterNodes[i - 1].endMs || chapterNodes[i].startMs < chapterNodes[i - 1].startMs) {
			chaptersNonOverlapping = false;
			break;
		}
		if (wordNodes.length > 1) {
			let sorted = true;
			for (let i = 1; i < wordNodes.length; i++) if (wordNodes[i].startMs < wordNodes[i - 1].startMs) {
				sorted = false;
				break;
			}
			if (!sorted) wordNodes.sort((a, b) => a.startMs - b.startMs);
		}
		let maxEnd = 0;
		for (let i = 0; i < wordNodes.length; i++) {
			if (wordNodes[i].endMs > maxEnd) maxEnd = wordNodes[i].endMs;
			wordPrefixMaxEndMs.push(maxEnd);
		}
		if (panelVisible) highlightActive(false);
		else pendingHighlight = true;
	}
	function applyWordState(node, nextState) {
		if (node.state === nextState) return;
		node.state = nextState;
		node.el.className = nextState === 1 ? "wv-word wv-word-active" : nextState === 2 ? "wv-word wv-word-past" : "wv-word wv-word-future";
	}
	function syncChapterProgress(node) {
		if (!node.fill) return;
		const pct = currentMs <= node.startMs ? 0 : currentMs >= node.endMs ? 100 : (currentMs - node.startMs) / Math.max(1, node.endMs - node.startMs) * 100;
		const rounded = Math.round(pct * 10) / 10;
		if (node.lastPct !== rounded) {
			node.lastPct = rounded;
			node.fill.style.width = `${rounded}%`;
		}
	}
	function highlightActive(playing) {
		pendingHighlight = false;
		const activeChId = getActiveChapter()?.id;
		const nextChNode = activeChId ? chapterNodeById.get(activeChId) : void 0;
		if (lastActiveChapterNode !== nextChNode || lastActiveChapterId !== activeChId || chapterProgressDirty && activeTab === "chapters") {
			if (lastActiveChapterNode && lastActiveChapterNode !== nextChNode) {
				lastActiveChapterNode.lastActive = false;
				lastActiveChapterNode.el.classList.remove("active");
			}
			if (nextChNode && lastActiveChapterNode !== nextChNode) {
				nextChNode.lastActive = true;
				nextChNode.el.classList.add("active");
			}
			if (activeTab === "chapters") {
				for (let i = 0; i < chapterNodes.length; i++) syncChapterProgress(chapterNodes[i]);
				chapterProgressDirty = false;
			}
			lastActiveChapterNode = nextChNode;
			lastActiveChapterId = activeChId;
		} else if (activeTab === "chapters") {
			if (!chaptersNonOverlapping) for (let i = 0; i < chapterNodes.length; i++) syncChapterProgress(chapterNodes[i]);
			else if (nextChNode) syncChapterProgress(nextChNode);
		}
		const totalWords = wordNodes.length;
		if (totalWords > 0) {
			const nextBoundary = findLastAtOrBefore(wordNodes, currentMs, (w) => w.startMs);
			const prevBoundary = wordBoundaryIdx;
			if (prevBoundary < 0) for (let i = 0; i <= nextBoundary; i++) {
				const w = wordNodes[i];
				applyWordState(w, currentMs >= w.endMs ? 2 : 1);
			}
			else if (nextBoundary >= prevBoundary) {
				for (let k = 0; k < activeWordIndices.length; k++) {
					const idx = activeWordIndices[k];
					const w = wordNodes[idx];
					applyWordState(w, currentMs >= w.endMs ? 2 : currentMs >= w.startMs ? 1 : 0);
				}
				const start = Math.max(0, prevBoundary);
				for (let i = start; i <= nextBoundary; i++) {
					const w = wordNodes[i];
					applyWordState(w, currentMs >= w.endMs ? 2 : currentMs >= w.startMs ? 1 : 0);
				}
			} else {
				const hi = Math.min(totalWords - 1, prevBoundary);
				for (let i = Math.max(0, nextBoundary + 1); i <= hi; i++) applyWordState(wordNodes[i], 0);
				for (let k = 0; k < activeWordIndices.length; k++) {
					const idx = activeWordIndices[k];
					if (idx <= nextBoundary) {
						const w = wordNodes[idx];
						applyWordState(w, currentMs >= w.endMs ? 2 : currentMs >= w.startMs ? 1 : 0);
					}
				}
			}
			activeWordIndices = [];
			lastActiveWordEl = void 0;
			for (let i = nextBoundary; i >= 0; i--) {
				if (wordPrefixMaxEndMs[i] <= currentMs) break;
				const w = wordNodes[i];
				if (currentMs >= w.startMs && currentMs < w.endMs) {
					applyWordState(w, 1);
					activeWordIndices.push(i);
					if (!lastActiveWordEl) lastActiveWordEl = w.el;
				} else if (currentMs >= w.endMs) {
					if (w.state !== 2) applyWordState(w, 2);
				}
			}
			wordBoundaryIdx = nextBoundary;
		}
		if (playing) scrollActiveWordIntoView(false);
	}
	return {
		setChapters(nextChapters) {
			chapters = nextChapters;
			activeReveal = void 0;
			updateTabCounts();
			render();
		},
		setCuts(nextCuts, nextActiveCutId) {
			cuts = nextCuts;
			activeCutId = nextActiveCutId;
			render();
		},
		setRevealRefs(refsBySnippet, refsByLink) {
			revealRefsBySnippet = refsBySnippet;
			revealRefsByLink = refsByLink;
			render();
		},
		reveal(options) {
			if (query || searchInput.value) {
				query = "";
				searchInput.value = "";
			}
			const nextTab = options.snippet ? "code" : options.link ? "links" : options.tab ?? activeTab;
			activeReveal = options.snippet ? {
				kind: "snippet",
				id: options.snippet,
				returnMs: options.returnMs
			} : options.link ? {
				kind: "link",
				id: options.link,
				returnMs: options.returnMs
			} : void 0;
			activeTab = nextTab;
			for (const b of tabBtns) {
				const isCurrent = b.dataset.tab === nextTab;
				b.classList.toggle("active", isCurrent);
				b.setAttribute("aria-selected", isCurrent ? "true" : "false");
			}
			render();
			const targetAttr = options.snippet ? `[data-snippet-id="${typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(options.snippet) : options.snippet.replaceAll("\"", "\\\"")}"]` : options.link ? `[data-link-id="${typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(options.link) : options.link.replaceAll("\"", "\\\"")}"]` : void 0;
			if (targetAttr) {
				const el = body.querySelector(targetAttr);
				if (el) {
					programmaticScrollUntil = performance.now() + 700;
					el.scrollIntoView?.({
						behavior: "smooth",
						block: "center"
					});
					el.tabIndex = -1;
					el.focus?.({ preventScroll: true });
				}
			}
		},
		setActiveTime(elapsedMs, playing = false) {
			currentMs = elapsedMs;
			if (!panelVisible) {
				pendingHighlight = true;
				return;
			}
			highlightActive(playing);
		},
		setVisible(visible) {
			panelVisible = visible;
			if (visible && pendingHighlight) highlightActive(false);
		},
		setTab,
		getTab() {
			return activeTab;
		},
		focusSearch() {
			searchInput.focus();
			searchInput.select();
		},
		getActiveChapter
	};
}
// dist/player.js
const ICONS = {
	play: "M6 4l13 8-13 8z",
	pause: "M8 5v14M16 5v14",
	prev: "M5 5v14M19 5L8 12l11 7z",
	next: "M19 5v14M5 5l11 7-11 7z",
	sound: "M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14",
	muted: "M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6",
	music: "M9 18V5l12-2v13M9 18a3 3 0 1 1-2-2.83M21 16a3 3 0 1 1-2-2.83",
	cc: "M2 5h20v14H2zM10 10H7v4h3m7-4h-3v4h3",
	panel: "M3 4h18v16H3zM14 4v16M17 8h1m-1 4h1",
	full: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
	stageFull: "M3 7V4h3m12 0h3v3m0 10v3h-3M6 20H3v-3M7 8h10v8H7z",
	exitFull: "M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5",
	share: "M4 13v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6M16 6l-4-4-4 4M12 2v13",
	settings: "M4 7h6m4 0h6M4 17h10m4 0h2M10 5h4v4h-4zM14 15h4v4h-4z"
};
function iconSvg(name) {
	return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="${ICONS[name]}"/></svg>`;
}
const playerCss = `
:root { --wv-surface:#151d28; --wv-ink:#f1f5f9; --wv-canvas:#0b0f19; --wv-line:#8996aa42; --wv-accent:#60a5fa; --wv-accent-ink:#0b0f19; --wv-panel-width:clamp(300px,34vw,380px) }
:root[data-theme=light] { color-scheme:light; --wv-surface:#ffffff; --wv-ink:#152234; --wv-canvas:#e6ecf2; --wv-line:#64748b38 }
* { box-sizing:border-box }
html, body { margin:0; width:100%; height:100%; overflow:hidden; background:var(--wv-canvas); color:var(--wv-ink); font-family:system-ui,-apple-system,sans-serif }
html.wv-transparent, .wv-transparent body, .wv-transparent #wv-workspace, .wv-transparent #wv-stage-wrap { background:transparent }
#webvideo-root { position:relative; width:100%; height:100%; display:grid; grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1fr) auto }
#webvideo-root.wv-stage-fullscreen { grid-template-rows:minmax(0,1fr) }
html.wv-pseudo-fs, html.wv-pseudo-fs body { overflow:hidden; overscroll-behavior:none }
#webvideo-root.wv-pseudo-fullscreen { position:fixed; inset:0; width:100vw; height:100vh; height:100dvh; z-index:2147483647; background:var(--wv-canvas); padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left) }
#wv-fs-exit { display:none }
#webvideo-root.wv-pseudo-fullscreen.wv-stage-fullscreen #wv-fs-exit { display:grid; place-items:center; position:absolute; top:calc(env(safe-area-inset-top) + 12px); right:calc(env(safe-area-inset-right) + 12px); z-index:70; width:44px; height:44px; padding:0; border:0; border-radius:999px; color:#fff; background:#0b0f19b3; cursor:pointer }
#wv-fs-exit svg { width:20px; height:20px }
#webvideo-root.wv-stage-fullscreen #wv-workspace { grid-template-columns:minmax(0,1fr)!important; grid-template-rows:minmax(0,1fr)!important }
#webvideo-root.wv-stage-fullscreen #wv-footer, #webvideo-root.wv-stage-fullscreen #wv-divider, #webvideo-root.wv-stage-fullscreen #wv-companion-host { display:none!important }
#webvideo-root.wv-cinema #wv-footer { position:absolute; left:0; right:0; bottom:0; transition:opacity .25s ease, transform .25s ease }
#webvideo-root.wv-cinema.wv-idle #wv-footer { opacity:0; transform:translateY(8px); pointer-events:none }
#wv-workspace { position:relative; display:grid; grid-template-columns:minmax(0,1fr); min-height:0; min-width:0; overflow:hidden }
#wv-workspace.panel-open { grid-template-columns:minmax(0,1fr) 6px var(--wv-panel-width) }
#wv-divider { width:6px; cursor:col-resize; background:transparent; position:relative; z-index:55; touch-action:none }
#wv-divider::after { content:''; position:absolute; top:50%; left:2px; width:2px; height:36px; transform:translateY(-50%); border-radius:99px; background:var(--wv-line); transition:background .15s, height .15s }
#wv-divider:hover::after, #wv-divider:focus-visible::after, #wv-divider.dragging::after { background:var(--wv-accent); height:56px }
#wv-divider:focus-visible { outline:none }
#wv-workspace:not(.panel-open) #wv-divider { display:none }
#wv-stage-wrap { position:relative; display:flex; align-items:center; justify-content:center; min-width:0; min-height:0; overflow:hidden; background:var(--wv-canvas) }
#wv-stage { position:relative; overflow:hidden; background:#0b0f19; box-shadow:0 8px 32px #0006; user-select:none }
#wv-stage-group, #wv-frame-group, #wv-interactions, .wv-stage-group, .wv-frame-group, .wv-interactions { position:absolute; inset:0; overflow:hidden }
#wv-stage-group, .wv-stage-group { transform-origin:50% 50%; will-change:transform; isolation:isolate; z-index:1 }
#wv-frame-group, .wv-frame-group { pointer-events:none; isolation:isolate; z-index:2 }
#wv-interactions, .wv-interactions { container-type:inline-size; pointer-events:none; z-index:45 }
.wv-substage { position:absolute; overflow:hidden; background:#0b0f19 }
.wv-layer { position:absolute; overflow:hidden; transform-origin:center center; will-change:transform,opacity; pointer-events:none }
.wv-layer.wv-shadow { box-shadow:0 12px 36px rgba(0,0,0,0.45) }
.wv-layer.wv-interactive { pointer-events:auto }
.wv-layer > iframe, .wv-layer-crop > img, .wv-layer-crop > video { display:block; width:100%; height:100%; border:0 }
.wv-layer > iframe { color-scheme:normal }
.wv-layer-crop { position:absolute; inset:0; overflow:hidden }
.wv-effect-canvas { position:absolute; pointer-events:none; top:0; left:0; width:100%; height:100% }
#wv-stage-effects, .wv-stage-effects { position:absolute; inset:0; width:100%; height:100%; pointer-events:none }
#wv-captions { position:absolute; left:50%; bottom:16px; transform:translateX(-50%); max-width:88%; padding:6px 14px; border-radius:8px; background:rgba(11,15,25,0.82); color:#f8fafc; font:500 clamp(13px,1.8vw,19px)/1.4 system-ui,sans-serif; text-align:center; pointer-events:none; z-index:50; backdrop-filter:blur(4px) }
#wv-captions[hidden] { display:none }
#wv-poster { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; pointer-events:none; z-index:47; background:#0b0f19 }
#wv-poster[hidden] { display:none }
#wv-hero { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:14px; padding:24px; background:radial-gradient(circle at 50% 45%, rgba(11,15,25,0.22), rgba(11,15,25,0.58)); border:0; cursor:pointer; z-index:48; transition:opacity .2s; color:#f8fafc }
#wv-hero[hidden] { display:none }
#wv-hero-btn { width:72px; height:72px; border-radius:50%; background:var(--wv-accent); color:var(--wv-accent-ink); display:flex; align-items:center; justify-content:center; box-shadow:0 12px 34px rgba(0,0,0,0.48); transition:transform .16s ease }
#wv-hero:hover #wv-hero-btn { transform:scale(1.06) }
#wv-hero-btn svg { width:32px; height:32px; margin-left:3px }
#wv-hero-title { font:700 clamp(16px,2.4vw,24px)/1.2 system-ui,sans-serif; text-shadow:0 2px 12px rgba(0,0,0,0.65); max-width:80%; text-align:center }
#wv-hero-meta { font:500 12px/1.3 system-ui,sans-serif; padding:5px 12px; border-radius:999px; background:rgba(11,15,25,0.72); border:1px solid rgba(148,163,184,0.28); color:#e2e8f0; backdrop-filter:blur(6px) }
#wv-hero-title:empty, #wv-hero-meta:empty { display:none }
.wv-inter-item { position:absolute; pointer-events:auto; z-index:46 }
.wv-inter-item-attached { box-sizing:border-box }
.wv-inter-cta { border:0; border-radius:999px; padding:10px 18px; background:var(--wv-accent); color:var(--wv-accent-ink); font:700 14px/1.2 system-ui,sans-serif; cursor:pointer; box-shadow:0 8px 24px rgba(0,0,0,0.4); transform:translate(-50%,-50%) }
.wv-inter-cta:hover { filter:brightness(1.08) }
.wv-inter-cta:focus-visible { outline:2px solid #fff; outline-offset:3px }
.wv-inter-hotspot { width:38px; height:38px; border-radius:50%; border:2px solid var(--wv-accent); background:color-mix(in srgb,var(--wv-accent) 22%,transparent); color:#fff; cursor:pointer; transform:translate(-50%,-50%); display:flex; align-items:center; justify-content:center; box-shadow:0 0 0 6px color-mix(in srgb,var(--wv-accent) 20%,transparent); animation:wv-pulse 1.6s infinite }
.wv-inter-hotspot:focus-visible { outline:2px solid #fff; outline-offset:3px }
.wv-inter-hotspot span { position:absolute; top:calc(100% + 6px); white-space:nowrap; padding:4px 9px; border-radius:6px; background:rgba(11,15,25,0.9); color:#f8fafc; font:600 12px/1.2 system-ui,sans-serif; pointer-events:none }
.wv-inter-hotspot-attached { position:relative; width:100%; height:100%; padding:0; border:0; background:transparent; cursor:pointer; display:block }
.wv-inter-hotspot-attached:focus-visible { outline:2px solid var(--wv-accent); outline-offset:2px; border-radius:6px }
@keyframes wv-pulse { 0%,100% { box-shadow:0 0 0 4px color-mix(in srgb,var(--wv-accent) 25%,transparent) } 50% { box-shadow:0 0 0 12px color-mix(in srgb,var(--wv-accent) 5%,transparent) } }
.wv-inter-choice { transform:translate(-50%,-50%); min-width:220px; max-width:340px; padding:14px; border-radius:14px; background:rgba(15,23,42,0.94); color:#f8fafc; border:1px solid rgba(148,163,184,0.35); box-shadow:0 14px 36px rgba(0,0,0,0.5) }
.wv-inter-choice-title { font:700 14px/1.3 system-ui,sans-serif; margin:0 0 10px }
.wv-inter-choice-list { display:flex; flex-direction:column; gap:7px }
.wv-inter-choice-btn { border:1px solid rgba(148,163,184,0.3); background:rgba(30,41,59,0.9); color:#f8fafc; padding:8px 12px; border-radius:8px; cursor:pointer; font:600 13px/1.3 system-ui,sans-serif; text-align:left }
.wv-inter-choice-btn:hover { background:var(--wv-accent); color:var(--wv-accent-ink); border-color:var(--wv-accent) }
.wv-inter-choice-btn:focus-visible { outline:2px solid var(--wv-accent); outline-offset:2px }
#wv-footer { min-width:0; position:relative; padding:0 12px 8px; background:var(--wv-surface); color:var(--wv-ink); border-top:1px solid var(--wv-line); z-index:60 }
#wv-footer[hidden] { display:none }
#wv-bar { display:flex; overflow-x:auto; align-items:center; gap:4px; flex-wrap:nowrap }
#wv-bar .wv-spacer { flex:1 }
#wv-footer :is(button, select) { cursor:pointer; font:13px/1.2 system-ui,sans-serif; border:0; color:inherit; background:transparent; border-radius:8px; padding:0 8px; min-height:36px }
#wv-footer option { color:CanvasText; background:Canvas }
#wv-footer button svg { display:block; width:19px; height:19px; margin:auto }
#wv-footer button:not(.alt) svg + svg, #wv-footer button.alt svg:first-child { display:none }
#wv-footer button:hover, #wv-footer select:hover { background:#8596ad2c }
#wv-footer button:disabled { opacity:.35; cursor:default; pointer-events:none }
#wv-play-btn { width:36px; border-radius:50%!important; background:var(--wv-accent)!important; color:var(--wv-accent-ink)!important; flex:none }
#wv-footer button[aria-pressed=true] { background:var(--wv-accent); color:var(--wv-accent-ink) }
#wv-panel-btn { position:relative; display:inline-flex; align-items:center; gap:6px }
#wv-panel-btn[data-resources=true]::after { content:''; position:absolute; top:6px; right:6px; width:6px; height:6px; border-radius:50%; background:var(--wv-accent) }
#wv-panel-btn[aria-pressed=true]::after { background:var(--wv-accent-ink) }
.wv-btn-label { display:none; font-weight:600; font-size:12px }
@media (min-width:1200px) {
  .wv-btn-label { display:inline }
  #wv-panel-btn[data-resources=true]::after { top:7px; right:4px }
}
#wv-chapter-pill { max-width:22vw; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:600 }
#wv-time { font:12px/1 ui-monospace,monospace; font-variant-numeric:tabular-nums; opacity:.85; white-space:nowrap; margin:0 4px }
#wv-volume { width:72px; accent-color:var(--wv-accent); vertical-align:middle }
.wv-select-pill { background:#8596ad1f!important; font-size:12px!important; padding:0 6px!important; max-width:130px }
.wv-menu { position:absolute; right:12px; bottom:52px; width:min(280px,calc(100vw - 24px)); background:var(--wv-surface); color:var(--wv-ink); border:1px solid var(--wv-line); border-radius:12px; padding:10px; box-shadow:0 12px 36px rgba(0,0,0,0.45); z-index:70; display:flex; flex-direction:column; gap:6px }
.wv-menu[hidden] { display:none }
.wv-menu label { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:13px; padding:4px 6px }
.wv-menu label[hidden], .wv-menu label:has(select[hidden]) { display:none }
.wv-menu input[type=text] { width:100%; padding:6px 8px; border-radius:7px; border:1px solid var(--wv-line); background:var(--wv-canvas); color:inherit; font:12px/1.4 ui-monospace,monospace }
.wv-menu input[type=range] { width:120px; accent-color:var(--wv-accent) }
.wv-menu input[type=color] { width:32px; height:26px; border:1px solid var(--wv-line); border-radius:6px; background:transparent; padding:1px; cursor:pointer }
.wv-menu-primary { width:100%; background:var(--wv-accent)!important; color:var(--wv-accent-ink)!important; font-weight:700!important }
.wv-menu-brand { display:flex; align-items:center; justify-content:center; gap:6px; margin-top:4px; padding:8px 6px 2px; border-top:1px solid var(--wv-line); color:inherit; text-decoration:none; font:600 12px/1 system-ui,sans-serif; opacity:.72; transition:opacity .12s }
.wv-menu-brand:hover { opacity:1 }
#wv-guide { background:var(--wv-surface); color:var(--wv-ink); border:1px solid var(--wv-line); border-radius:14px; padding:18px 20px; width:min(420px,calc(100vw - 32px)); box-shadow:0 20px 50px rgba(0,0,0,0.55) }
#wv-guide::backdrop { background:rgba(5,9,18,0.65); backdrop-filter:blur(3px) }
#wv-guide h2 { margin:0 0 12px; font:700 16px/1.3 system-ui,sans-serif; display:flex; align-items:center; justify-content:space-between }
#wv-guide dl { margin:0; display:grid; grid-template-columns:auto 1fr; gap:8px 16px; font:13px/1.4 system-ui,sans-serif; align-items:center }
#wv-guide dt { display:flex; gap:4px }
#wv-guide dd { margin:0; opacity:.86 }
#wv-guide kbd { padding:2px 7px; border-radius:6px; border:1px solid var(--wv-line); background:var(--wv-canvas); font:600 11px/1.4 ui-monospace,monospace }
#wv-companion-host { min-width:0; min-height:0; overflow:hidden }
#wv-workspace:not(.panel-open) #wv-companion-host { display:none }
#wv-error { max-width:520px; margin:auto; padding:24px; color:var(--wv-ink); font:14px/1.55 system-ui,sans-serif; display:flex; flex-direction:column; gap:12px }
#wv-error-title { margin:0; font:700 16px/1.3 system-ui,sans-serif; color:#fca5a5 }
#wv-error-msg { margin:0; opacity:.85; word-break:break-word }
#wv-error-cmd { display:flex; align-items:center; gap:8px; padding:8px 10px; border-radius:8px; background:var(--wv-surface); border:1px solid var(--wv-line); font:12px/1.4 ui-monospace,monospace }
#wv-error-cmd code { flex:1; overflow:auto; white-space:nowrap }
#wv-error-cmd button { border:0; border-radius:6px; padding:5px 10px; background:var(--wv-accent); color:var(--wv-accent-ink); font:600 12px/1 system-ui,sans-serif; cursor:pointer }
#wv-error a { color:var(--wv-accent); font-weight:600; text-decoration:none }
#wv-error a:hover { text-decoration:underline }
@media (max-width:960px) and (orientation:landscape) {
  #wv-workspace.panel-open { grid-template-columns:minmax(0,1fr) 6px 42vw; grid-template-rows:minmax(0,1fr) }
}
@media (max-width:960px) and (orientation:portrait) {
  #wv-workspace.panel-open { grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1fr) minmax(0,1fr) }
  #wv-divider { display:none }
  #wv-footer :is(button, select) { min-height:44px }
  #wv-captions { font-size:13px; padding:4px 10px; bottom:10px }
}
@media (max-width:860px) {
  #wv-chapter-pill { display:none }
}
@media (max-width:560px) {
  #wv-footer { padding-inline:8px }
  #wv-bar { gap:2px }
  #wv-bar .wv-select-pill { min-width:44px; max-width:76px; flex:1 }
  #wv-footer :is(button, select) { padding:0 5px }
  #wv-prev-btn, #wv-next-btn, #wv-fs-stage-btn { display:none }
}
@media (max-width:440px) {
  #wv-bar:has(.wv-select-pill:not([hidden])) #wv-time { display:none }
}
@container (max-width:460px) {
  .wv-inter-choice { width:46cqw; min-width:0; padding:6px; border-radius:8px }
  .wv-inter-choice-title { display:none }
  .wv-inter-choice-list { gap:3px }
  .wv-inter-choice-btn { font-size:clamp(10px,3cqw,13px); padding:5px }
  .wv-inter-cta { font-size:11px; padding:6px 9px; max-width:40cqw }
}
${companionCss}
`;
async function mountWebVideoPlayer(root) {
	if (!document.getElementById("wv-player-style")) {
		const style = document.createElement("style");
		style.id = "wv-player-style";
		style.textContent = playerCss;
		document.head.appendChild(style);
	}
	const query = parsePlaybackQuery(location.search);
	if (query.theme) document.documentElement.dataset.theme = query.theme;
	if (query.background === "transparent") document.documentElement.classList.add("wv-transparent");
	const initialBundleRaw = query.url || root.dataset.bundle || "./webvideo.json";
	const proxyOrigin = parseExpectedOrigin(root.dataset.proxyOrigin);
	let manifestUrl = new URL(initialBundleRaw, location.href);
	let manifest;
	let activeLang = query.lang;
	const ancestorOrigin = window.location.ancestorOrigins?.[0];
	const expectedParentOrigin = ancestorOrigin && ancestorOrigin !== "null" ? ancestorOrigin : void 0;
	function emitParent(type, detail) {
		if (window.parent && window.parent !== window) window.parent.postMessage({
			type,
			detail
		}, expectedParentOrigin ?? "*");
	}
	async function fetchManifest(url, cacheMode) {
		if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`Unsupported manifest URL protocol: ${url.protocol}`);
		const res = await fetch(url.href, cacheMode ? { cache: cacheMode } : void 0);
		if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url.href}`);
		const finalUrl = res.url ? resolveHttpUrl(res.url, url) : url;
		if (!finalUrl) throw new Error(`Unsupported redirected manifest URL: ${res.url}`);
		const data = await res.json();
		const validationErr = validateWebVideoManifest(data);
		if (validationErr || !isWebVideoManifest(data)) throw new Error(`Invalid WebVideo 1.0 manifest: ${validationErr ?? "failed validation"}`);
		validateVisualParentGraph(data.visuals);
		return {
			manifest: data,
			finalUrl
		};
	}
	try {
		const loaded = await fetchManifest(manifestUrl);
		manifest = loaded.manifest;
		manifestUrl = loaded.finalUrl;
		if (activeLang && manifest.locales && activeLang.toLowerCase() !== (manifest.lang ?? "").toLowerCase()) {
			const targetLocale = manifest.locales.find((l) => l.lang.toLowerCase() === activeLang.toLowerCase());
			if (targetLocale) {
				const nextUrl = resolveHttpUrl(targetLocale.src, manifestUrl);
				if (!nextUrl) throw new Error(`Unsupported locale manifest URL: ${targetLocale.src}`);
				const nextLoaded = await fetchManifest(nextUrl);
				manifestUrl = nextLoaded.finalUrl;
				manifest = nextLoaded.manifest;
			}
		}
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		const box = document.createElement("div");
		box.id = "wv-error";
		const heading = document.createElement("h2");
		heading.id = "wv-error-title";
		heading.textContent = "Could not load WebVideo";
		const msgEl = document.createElement("p");
		msgEl.id = "wv-error-msg";
		msgEl.textContent = message;
		const hint = document.createElement("p");
		hint.style.margin = "0";
		hint.textContent = "If this manifest is blocked by CORS or opened from a local file, play it locally with:";
		const cmdWrap = document.createElement("div");
		cmdWrap.id = "wv-error-cmd";
		const cmdText = `npx @webvideo/play ${manifestUrl.href}`;
		const codeEl = document.createElement("code");
		codeEl.textContent = cmdText;
		const copyBtn = document.createElement("button");
		copyBtn.type = "button";
		copyBtn.textContent = "Copy";
		copyBtn.addEventListener("click", () => {
			copyText(cmdText).then((ok) => {
				copyBtn.textContent = ok ? "Copied" : "Copy";
				setTimeout(() => {
					copyBtn.textContent = "Copy";
				}, 1400);
			});
		});
		cmdWrap.append(codeEl, copyBtn);
		const openLink = document.createElement("a");
		openLink.href = manifestUrl.href;
		openLink.target = "_blank";
		openLink.rel = "noopener noreferrer";
		openLink.textContent = "Open manifest URL ↗";
		box.append(heading, msgEl, hint, cmdWrap, openLink);
		root.replaceChildren(box);
		emitParent("webvideo:error", { message });
		return;
	}
	let currentCacheBust;
	const assetUrl = (rel) => {
		const u = new URL(rel, manifestUrl);
		if (currentCacheBust) u.searchParams.set("_wv_rev", currentCacheBust);
		return u.href;
	};
	root.innerHTML = `<div id="wv-workspace">
    <div id="wv-stage-wrap">
      <div id="wv-stage">
        <div id="wv-stage-group"><canvas id="wv-stage-effects"></canvas></div>
        <div id="wv-frame-group"></div>
        <div id="wv-interactions"></div>
        <div id="wv-captions" role="region" aria-live="polite" aria-label="Captions" hidden></div>
        <img id="wv-poster" alt="" hidden>
        <button id="wv-hero" type="button" aria-label="Play video">
          <span id="wv-hero-btn">${iconSvg("play")}</span>
          <span id="wv-hero-title"></span>
          <span id="wv-hero-meta"></span>
        </button>
      </div>
    </div>
    <div id="wv-divider" role="separator" tabindex="0" aria-orientation="vertical" aria-label="Resize companion panel"></div>
    <div id="wv-companion-host"></div>
  </div>
  <button id="wv-fs-exit" type="button" title="Exit fullscreen" aria-label="Exit fullscreen">${iconSvg("exitFull")}</button>
  <footer id="wv-footer">
    <div id="wv-scrub-host"></div>
    <div id="wv-bar" role="region" aria-label="Playback controls">
      <button id="wv-play-btn" type="button" title="Play (Space)" aria-label="Play">${iconSvg("play")}${iconSvg("pause")}</button>
      <button id="wv-prev-btn" type="button" title="Previous chapter ([)" aria-label="Previous chapter">${iconSvg("prev")}</button>
      <button id="wv-chapter-pill" type="button" title="Open chapters">Chapters</button>
      <button id="wv-next-btn" type="button" title="Next chapter (])" aria-label="Next chapter">${iconSvg("next")}</button>
      <span id="wv-time">0:00 / 0:00</span>
      <span class="wv-spacer"></span>
      <select id="wv-lang-select" class="wv-select-pill" aria-label="Language" hidden></select>
      <button id="wv-music-btn" type="button" title="Background music" aria-label="Background music" aria-expanded="false" hidden>${iconSvg("music")}</button>
      <button id="wv-mute-btn" type="button" title="Mute (M)" aria-label="Mute">${iconSvg("sound")}${iconSvg("muted")}</button>
      <input id="wv-volume" type="range" min="0" max="1" step="0.01" value="1" aria-label="Volume">
      <select id="wv-rate-select" aria-label="Playback speed">
        <option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1" selected>1×</option>
        <option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option>
      </select>
      <select id="wv-cc-select" class="wv-select-pill" aria-label="Caption track" hidden></select>
      <button id="wv-cc-btn" type="button" title="Captions (C)" aria-label="Captions" aria-pressed="false">${iconSvg("cc")}</button>
      <button id="wv-panel-btn" type="button" title="Companion (T)" aria-label="Companion" aria-pressed="false">${iconSvg("panel")}<span class="wv-btn-label">Companion</span></button>
      <button id="wv-share-btn" type="button" title="Share" aria-label="Share" aria-expanded="false">${iconSvg("share")}</button>
      <button id="wv-settings-btn" type="button" title="Settings" aria-label="Settings" aria-expanded="false">${iconSvg("settings")}</button>
      <button id="wv-fs-stage-btn" type="button" title="Stage fullscreen (S)" aria-label="Stage fullscreen">${iconSvg("stageFull")}${iconSvg("exitFull")}</button>
      <button id="wv-fs-btn" type="button" title="Fullscreen (F)" aria-label="Fullscreen">${iconSvg("full")}${iconSvg("exitFull")}</button>
    </div>
    <div id="wv-music-menu" class="wv-menu" hidden>
      <label><span>Music volume</span><input id="wv-music-vol" type="range" min="0" max="1" step="0.01" value="1" aria-label="Music volume"></label>
      <label><input id="wv-music-mute" type="checkbox"> <span>Mute music</span></label>
    </div>
    <div id="wv-share-menu" class="wv-menu" hidden>
      <label>Chapter <select id="wv-share-chapter" aria-label="Share chapter" hidden></select></label>
      <label><input id="wv-share-time" type="checkbox"> <span id="wv-share-time-label">Start at 0:00</span></label>
      <label><input id="wv-share-panel" type="checkbox"> <span>Open companion</span></label>
      <label id="wv-share-captions-row"><input id="wv-share-captions" type="checkbox"> <span>Enable captions</span></label>
      <label>Cut <select id="wv-share-cut" aria-label="Share cut" hidden></select></label>
      <input id="wv-share-url" type="text" readonly aria-label="Shareable URL">
      <button id="wv-share-copy" class="wv-menu-primary" type="button">Copy link</button>
    </div>
    <div id="wv-settings-menu" class="wv-menu" hidden>
      <button id="wv-restart-btn" type="button">Restart from beginning</button>
      <label><input id="wv-cinema-check" type="checkbox"> <span>Cinema mode</span></label>
      <label>Theme <select id="wv-theme-select"><option value="dark">Dark</option><option value="light">Light</option></select></label>
      <label>Accent <input id="wv-accent-input" type="color" value="#60a5fa" aria-label="Accent color"></label>
      <button id="wv-guide-btn" type="button">Keyboard shortcuts (?)</button>
      <a class="wv-menu-brand" href="https://webvideo.dev/" target="_blank" rel="noopener noreferrer" aria-label="WebVideo">
        <svg viewBox="0 0 160 100" width="18" height="11" aria-hidden="true"><path fill="#2563EB" d="M2 50 43 9 56 22 28 50 56 78 43 91Z M158 50 117 9 104 22 132 50 104 78 117 91Z"/><path fill="#00A572" d="M64 19 115 50 64 81Z"/></svg>
        <span>WebVideo</span>
      </a>
    </div>
  </footer>
  <dialog id="wv-guide" aria-label="Keyboard shortcuts">
    <h2><span>Keyboard shortcuts</span><button id="wv-guide-close" type="button" aria-label="Close">×</button></h2>
    <dl>
      <dt><kbd>Space</kbd></dt><dd>Play / pause (across player controls)</dd>
      <dt><kbd>Enter</kbd></dt><dd>Activate focused control</dd>
      <dt><kbd>←</kbd><kbd>→</kbd></dt><dd>Seek 5 seconds</dd>
      <dt><kbd>[</kbd><kbd>]</kbd></dt><dd>Previous / next chapter</dd>
      <dt><kbd>M</kbd></dt><dd>Mute / unmute</dd>
      <dt><kbd>C</kbd></dt><dd>Toggle captions</dd>
      <dt><kbd>T</kbd></dt><dd>Toggle companion panel</dd>
      <dt><kbd>/</kbd></dt><dd>Search companion</dd>
      <dt><kbd>F</kbd></dt><dd>Fullscreen</dd>
      <dt><kbd>S</kbd></dt><dd>Stage-only fullscreen</dd>
      <dt><kbd>?</kbd></dt><dd>Show shortcuts</dd>
    </dl>
  </dialog>`;
	const workspace = root.querySelector("#wv-workspace");
	const stageWrap = root.querySelector("#wv-stage-wrap");
	const stageEl = root.querySelector("#wv-stage");
	const stageGroup = root.querySelector("#wv-stage-group");
	const frameGroup = root.querySelector("#wv-frame-group");
	const stageEffectsCanvas = root.querySelector("#wv-stage-effects");
	const interactionsHost = root.querySelector("#wv-interactions");
	const captionsEl = root.querySelector("#wv-captions");
	const posterImg = root.querySelector("#wv-poster");
	const heroBtn = root.querySelector("#wv-hero");
	const heroTitleEl = root.querySelector("#wv-hero-title");
	const heroMetaEl = root.querySelector("#wv-hero-meta");
	const dividerEl = root.querySelector("#wv-divider");
	const companionHost = root.querySelector("#wv-companion-host");
	const footer = root.querySelector("#wv-footer");
	const scrubHost = root.querySelector("#wv-scrub-host");
	const playBtn = root.querySelector("#wv-play-btn");
	const prevBtn = root.querySelector("#wv-prev-btn");
	const nextBtn = root.querySelector("#wv-next-btn");
	const chapterPill = root.querySelector("#wv-chapter-pill");
	const timeLabel = root.querySelector("#wv-time");
	const langSelect = root.querySelector("#wv-lang-select");
	const musicBtn = root.querySelector("#wv-music-btn");
	const musicMenu = root.querySelector("#wv-music-menu");
	const musicVolInput = root.querySelector("#wv-music-vol");
	const musicMuteCheck = root.querySelector("#wv-music-mute");
	const muteBtn = root.querySelector("#wv-mute-btn");
	const volumeInput = root.querySelector("#wv-volume");
	const rateSelect = root.querySelector("#wv-rate-select");
	const ccSelect = root.querySelector("#wv-cc-select");
	const ccBtn = root.querySelector("#wv-cc-btn");
	const panelBtn = root.querySelector("#wv-panel-btn");
	const shareBtn = root.querySelector("#wv-share-btn");
	const settingsBtn = root.querySelector("#wv-settings-btn");
	const fsStageBtn = root.querySelector("#wv-fs-stage-btn");
	const fsBtn = root.querySelector("#wv-fs-btn");
	const fsExitBtn = root.querySelector("#wv-fs-exit");
	const shareMenu = root.querySelector("#wv-share-menu");
	const shareChapterSelect = root.querySelector("#wv-share-chapter");
	const shareTimeCheck = root.querySelector("#wv-share-time");
	const shareTimeLabel = root.querySelector("#wv-share-time-label");
	const sharePanelCheck = root.querySelector("#wv-share-panel");
	const shareCaptionsRow = root.querySelector("#wv-share-captions-row");
	const shareCaptionsCheck = root.querySelector("#wv-share-captions");
	const shareCutSelect = root.querySelector("#wv-share-cut");
	const shareUrlInput = root.querySelector("#wv-share-url");
	const shareCopyBtn = root.querySelector("#wv-share-copy");
	const settingsMenu = root.querySelector("#wv-settings-menu");
	const restartBtn = root.querySelector("#wv-restart-btn");
	const cinemaCheck = root.querySelector("#wv-cinema-check");
	const themeSelect = root.querySelector("#wv-theme-select");
	const accentInput = root.querySelector("#wv-accent-input");
	const guideBtn = root.querySelector("#wv-guide-btn");
	const guideDialog = root.querySelector("#wv-guide");
	const guideCloseBtn = root.querySelector("#wv-guide-close");
	const lifecycleAbort = new AbortController();
	const listenerSignal = lifecycleAbort.signal;
	if (query.controls === "hidden") footer.hidden = true;
	if (query.theme) themeSelect.value = query.theme;
	const isEmbedded = Boolean(query.embed) || window.self !== window.top;
	const themeRow = themeSelect.closest("label");
	if (isEmbedded) {
		volumeInput.hidden = true;
		const moveIntoSettings = (labelText, sel) => {
			const row = document.createElement("label");
			row.append(document.createTextNode(`${labelText} `), sel);
			settingsMenu.insertBefore(row, themeRow);
		};
		moveIntoSettings("Speed", rateSelect);
		moveIntoSettings("Language", langSelect);
		moveIntoSettings("Captions", ccSelect);
	} else {
		const narrowVolRow = document.createElement("label");
		narrowVolRow.hidden = true;
		narrowVolRow.append(document.createTextNode("Volume "));
		const narrowRateRow = document.createElement("label");
		narrowRateRow.hidden = true;
		narrowRateRow.append(document.createTextNode("Speed "));
		settingsMenu.insertBefore(narrowVolRow, themeRow);
		settingsMenu.insertBefore(narrowRateRow, themeRow);
		const compactMq = window.matchMedia("(max-width: 720px)");
		const syncCompactControls = () => {
			if (compactMq.matches) {
				narrowVolRow.append(volumeInput);
				narrowRateRow.append(rateSelect);
				narrowVolRow.hidden = false;
				narrowRateRow.hidden = false;
			} else {
				muteBtn.insertAdjacentElement("afterend", volumeInput);
				volumeInput.insertAdjacentElement("afterend", rateSelect);
				narrowVolRow.hidden = true;
				narrowRateRow.hidden = true;
			}
		};
		syncCompactControls();
		compactMq.addEventListener?.("change", syncCompactControls, { signal: listenerSignal });
	}
	const PREFS_KEY = "webvideo:prefs";
	const loadPrefs = () => {
		try {
			const raw = localStorage.getItem(PREFS_KEY);
			return raw ? JSON.parse(raw) : {};
		} catch {
			return {};
		}
	};
	const savePrefs = (patch) => {
		try {
			const next = {
				...loadPrefs(),
				...patch
			};
			localStorage.setItem(PREFS_KEY, JSON.stringify(next));
		} catch {}
	};
	const prefs = isEmbedded ? {} : loadPrefs();
	if (!query.theme && prefs.theme) {
		document.documentElement.dataset.theme = prefs.theme;
		themeSelect.value = prefs.theme;
	}
	let playing = false;
	let pauseReason = "user";
	let waitingForAudio = false;
	let elapsedMs = 0;
	let playbackRate = query.rate ?? prefs.rate ?? 1;
	let muted = query.muted ?? false;
	let volume = query.volume ?? prefs.volume ?? 1;
	let musicVolume = prefs.musicVolume ?? 1;
	let musicMuted = prefs.musicMuted ?? false;
	let customAccent = query.accent ?? prefs.accent;
	let cinemaMode = false;
	let savedPanelBeforeCinema = false;
	let idleTimer;
	let loop = query.loop ?? false;
	let captionsEnabled = query.captions ?? prefs.captions ?? false;
	let selectedCaptionLang;
	const loadedVttCues = /* @__PURE__ */ new Map();
	const pendingVttLoads = /* @__PURE__ */ new Set();
	let activeCut;
	let activeCutIntervals = [];
	let navigableChapters = [];
	const cutChapters = /* @__PURE__ */ new Map();
	let savedReturnPauses;
	const triggeredCompanionCues = /* @__PURE__ */ new Set();
	let lastCompanionPlayMs;
	let includeCompanionStartNext = false;
	let lastChapterId;
	let lastTimeText = "";
	let lastChapterPillText = "";
	let lastPrevDisabled;
	let lastNextDisabled;
	let lastCaptionHidden = true;
	let lastCaptionText = "";
	let readyEmitted = false;
	let rafId = 0;
	let lastTickTs = 0;
	let playSessionId = 0;
	let revisionId = 1;
	let reloadSeq = 0;
	let destroyed = false;
	let preparedTimeline = prepareTimeline(manifest, manifestUrl);
	let rootStage;
	rateSelect.value = String(playbackRate);
	volumeInput.value = String(volume);
	musicVolInput.value = String(musicVolume);
	musicMuteCheck.checked = musicMuted;
	muteBtn.classList.toggle("alt", muted);
	if (prefs.panelWidth && prefs.panelWidth >= 300) workspace.style.setProperty("--wv-panel-width", `${prefs.panelWidth}px`);
	let audioCtx;
	let masterGain;
	let masterGainTarget = muted ? 0 : volume;
	function updateMasterGain() {
		const target = muted ? 0 : volume;
		if (target === masterGainTarget) return;
		if (masterGain && audioCtx) masterGain.gain.setTargetAtTime(target, audioCtx.currentTime, .015);
		masterGainTarget = target;
	}
	function ensureAudioContext() {
		if (typeof AudioContext === "undefined") return void 0;
		if (!audioCtx) {
			audioCtx = new AudioContext();
			masterGain = audioCtx.createGain();
			masterGain.gain.value = masterGainTarget;
			masterGain.connect(audioCtx.destination);
		}
		if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
		return audioCtx;
	}
	let lastAudioMs;
	function stopAllAudio() {
		lastAudioMs = void 0;
		rootStage?.stopAllAudio();
	}
	function syncAudio(nowMs, forceRestart = false) {
		const activePlaying = playing && !waitingForAudio;
		if (!activePlaying && pauseReason !== "interaction") {
			stopAllAudio();
			return;
		}
		if (!(activePlaying ? ensureAudioContext() : audioCtx ?? void 0) || !masterGain) {
			if (!activePlaying) stopAllAudio();
			return;
		}
		if (!activePlaying && lastAudioMs !== void 0 && activeCutIntervals.length > 0 && getCutIntervalContaining(activeCutIntervals, lastAudioMs) !== getCutIntervalContaining(activeCutIntervals, nowMs)) stopAllAudio();
		lastAudioMs = nowMs;
		rootStage?.syncAudio(nowMs, activePlaying, playbackRate, forceRestart, 1, false, pauseReason);
	}
	const resolveChapterThumbnail = (ch) => {
		if (ch.thumbnail) return assetUrl(ch.thumbnail);
		const vis = manifest.visuals.find((v) => ch.start_ms >= v.start_ms && ch.start_ms < v.end_ms && (v.kind === "image" || v.kind === "svg"));
		if (!vis) return void 0;
		if (vis.kind === "svg") return assetUrl(vis.src);
		if (vis.kind === "image") {
			const src = vis.src ?? vis.frames?.[0]?.src;
			return src ? assetUrl(src) : void 0;
		}
	};
	const scrubber = mountScrubber(scrubHost, (ms) => seek(ms), resolveChapterThumbnail);
	const companion = mountCompanionPanel(companionHost, {
		onSeek: (ms) => seek(ms),
		onReturn: (ms) => {
			const snapshot = savedReturnPauses;
			savedReturnPauses = void 0;
			seek(ms, {
				restoreInteractionPauses: snapshot,
				preserveInteractionPauses: true
			});
		},
		onChapterSelect: (ch) => {
			const idx = preparedTimeline.chaptersById.get(ch.id)?.index ?? 0;
			emitParent("webvideo:chapter", {
				chapterId: ch.id,
				index: getChapterIndex(ch, idx),
				title: ch.title,
				startMs: ch.start_ms
			});
		},
		onCutSelect: (cutId) => setCut(cutId),
		onCopy: (snippet, chapterId) => emitParent("webvideo:copy", {
			chapterId,
			kind: snippet.kind,
			label: snippet.label,
			language: snippet.language
		}),
		onLink: (link, chapterId) => {
			if (playing) pause();
			emitParent("webvideo:link", {
				chapterId,
				label: link.label,
				url: link.url
			});
		},
		onClose: () => setPanelOpen(false),
		resolveThumbnail: resolveChapterThumbnail
	});
	function setPanelOpen(open) {
		workspace.classList.toggle("panel-open", open);
		panelBtn.setAttribute("aria-pressed", open ? "true" : "false");
		companion.setVisible?.(open);
		requestAnimationFrame(resizeStage);
	}
	function setPanelWidth(px) {
		const maxPx = Math.max(300, Math.round(window.innerWidth * .55));
		const clamped = clamp(Math.round(px), 300, maxPx);
		workspace.style.setProperty("--wv-panel-width", `${clamped}px`);
		savePrefs({ panelWidth: clamped });
		requestAnimationFrame(resizeStage);
	}
	let dividerDragging = false;
	dividerEl.addEventListener("pointerdown", (e) => {
		dividerDragging = true;
		dividerEl.classList.add("dragging");
		dividerEl.setPointerCapture(e.pointerId);
	});
	dividerEl.addEventListener("pointermove", (e) => {
		if (!dividerDragging) return;
		setPanelWidth(workspace.getBoundingClientRect().right - e.clientX);
	});
	dividerEl.addEventListener("pointerup", () => {
		dividerDragging = false;
		dividerEl.classList.remove("dragging");
	});
	dividerEl.addEventListener("pointercancel", () => {
		dividerDragging = false;
		dividerEl.classList.remove("dragging");
	});
	dividerEl.addEventListener("keydown", (e) => {
		if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
		e.preventDefault();
		e.stopPropagation();
		setPanelWidth((companionHost.getBoundingClientRect().width || 360) + (e.key === "ArrowLeft" ? 24 : -24));
	});
	if (query.panel === "open") setPanelOpen(true);
	if (query.tab) companion.setTab(query.tab);
	let resizeRafId;
	function scheduleResize() {
		if (resizeRafId !== void 0) return;
		resizeRafId = requestAnimationFrame(() => {
			resizeRafId = void 0;
			resizeStage();
		});
	}
	function resizeStage() {
		const rect = stageWrap.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) return;
		const aspect = manifest.viewport.width / manifest.viewport.height;
		let w = rect.width;
		let h = w / aspect;
		if (h > rect.height) {
			h = rect.height;
			w = h * aspect;
		}
		if (rootStage && !rootStage.resize(w, h)) return;
		renderFrame(elapsedMs, false);
	}
	const ro = new ResizeObserver(scheduleResize);
	ro.observe(stageWrap);
	function applyAccent() {
		const accent = normalizeHexColor(customAccent) ?? normalizeHexColor(query.accent) ?? normalizeHexColor(manifest.accent);
		const resolved = accent ?? "#60a5fa";
		const style = document.documentElement.style;
		style.setProperty("--wv-accent", accent ?? "");
		accentInput.value = resolved;
		const [r, g, b] = [
			1,
			3,
			5
		].map((i) => {
			const value = parseInt(resolved.slice(i, i + 2), 16) / 255;
			return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
		});
		const luminance = .2126 * r + .7152 * g + .0722 * b;
		style.setProperty("--wv-accent-ink", luminance < .18 ? "#fff" : "#0b0f19");
	}
	function closeMenus() {
		shareMenu.hidden = true;
		settingsMenu.hidden = true;
		musicMenu.hidden = true;
		shareBtn.setAttribute("aria-expanded", "false");
		settingsBtn.setAttribute("aria-expanded", "false");
		musicBtn.setAttribute("aria-expanded", "false");
	}
	function resetIdleTimer() {
		root.classList.remove("wv-idle");
		if (idleTimer !== void 0) {
			clearTimeout(idleTimer);
			idleTimer = void 0;
		}
		if (!cinemaMode || !playing) return;
		if (!shareMenu.hidden || !settingsMenu.hidden || !musicMenu.hidden || guideDialog.open || scrubber.isDragging()) return;
		idleTimer = window.setTimeout(() => {
			if (cinemaMode && playing && shareMenu.hidden && settingsMenu.hidden && musicMenu.hidden && !guideDialog.open && !scrubber.isDragging()) root.classList.add("wv-idle");
		}, 2800);
	}
	function setCinemaMode(on) {
		cinemaMode = on;
		cinemaCheck.checked = on;
		root.classList.toggle("wv-cinema", on);
		if (on) {
			savedPanelBeforeCinema = workspace.classList.contains("panel-open");
			if (savedPanelBeforeCinema) setPanelOpen(false);
		} else {
			root.classList.remove("wv-idle");
			if (savedPanelBeforeCinema) setPanelOpen(true);
		}
		resetIdleTimer();
		requestAnimationFrame(resizeStage);
	}
	for (const ev of [
		"pointermove",
		"pointerdown",
		"keydown",
		"focusin"
	]) root.addEventListener(ev, resetIdleTimer, { passive: true });
	window.addEventListener("message", (event) => {
		const msg = event.data;
		if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;
		if (window.parent !== window && event.source === window.parent && msg.type === "webvideo:cmd") {
			if (!isAllowedMessageOrigin(event.origin, expectedParentOrigin, { allowOpaque: true })) return;
			const cmd = parseHostCommand(msg);
			if (!cmd) return;
			switch (cmd.command) {
				case "setAppearance":
					if (cmd.theme !== void 0) {
						themeSelect.value = cmd.theme;
						document.documentElement.dataset.theme = themeSelect.value;
					}
					if ("accent" in cmd) {
						customAccent = typeof cmd.accent === "string" ? normalizeHexColor(cmd.accent) : void 0;
						query.accent = customAccent;
						applyAccent();
					}
					break;
				case "play":
					play();
					break;
				case "pause":
					pause();
					break;
				case "restart":
					seek(0);
					play();
					break;
				case "seek":
					seek(cmd.ms);
					break;
				case "setRate":
					setRate(cmd.rate);
					break;
				case "setMuted":
					setMuted(cmd.muted);
					break;
				case "setVolume":
					setVolume(cmd.volume);
					break;
				case "setChapter":
					jumpToChapter(cmd.chapterId);
					break;
				case "setCut":
					setCut(cmd.cutId);
					break;
				case "setLang": switchLocale(cmd.lang);
			}
			return;
		}
		rootStage?.handleWindowMessage(event);
	}, { signal: listenerSignal });
	function resetControlCaches() {
		lastTimeText = "";
		lastChapterPillText = "";
		lastPrevDisabled = void 0;
		lastNextDisabled = void 0;
		lastCaptionHidden = Boolean(captionsEl.hidden);
		lastCaptionText = captionsEl.textContent ?? "";
	}
	function applyCut(cutId) {
		const cuts = manifest.cuts ?? [];
		activeCut = cuts.find((c) => c.id === cutId);
		activeCutIntervals = resolveCutIntervals(preparedTimeline.chapters, activeCut);
		cutChapters.clear();
		navigableChapters = preparedTimeline.chapters;
		if (activeCutIntervals.length > 0) {
			const included = [];
			for (const ch of preparedTimeline.chapters) {
				const startMs = firstIncludedTimeForChapter(activeCutIntervals, ch);
				if (startMs === void 0) continue;
				cutChapters.set(ch.id, {
					position: included.length,
					startMs
				});
				included.push(ch);
			}
			navigableChapters = included;
		}
		companion.setCuts(cuts, activeCut?.id);
	}
	function buildLayers(cutId) {
		const buildRev = revisionId;
		rootStage?.destroy();
		savedReturnPauses = void 0;
		resetControlCaches();
		applyAccent();
		rootStage = createWebVideoStage({
			manifest,
			manifestUrl,
			prepared: preparedTimeline,
			cacheBust: currentCacheBust,
			proxyOrigin,
			stageEl,
			stageGroup,
			frameGroup,
			stageEffectsCanvas,
			interactionsHost,
			ancestorUrls: /* @__PURE__ */ new Set([canonicalManifestUrl(manifestUrl.href)]),
			depth: 0,
			playMusic: true,
			allowReveal: !(isFullscreenActive() && stageOnlyFullscreen),
			host: {
				ensureAudioContext,
				getAudioContext: () => audioCtx,
				getDestinationNode: () => {
					ensureAudioContext();
					return masterGain;
				},
				getAudioState: () => ({
					elapsedMs,
					playing: playing && !waitingForAudio,
					rate: playbackRate,
					muted,
					volume,
					musicMuted,
					musicVolume
				}),
				onInteractionAction: (inter, action, choice) => {
					if (buildRev !== revisionId) return;
					const effectiveAction = choice?.action ?? action;
					emitParent("webvideo:interaction", {
						id: inter.id,
						kind: inter.kind,
						label: inter.label,
						action: effectiveAction,
						...choice ? {
							choice: {
								...choice.id !== void 0 ? { id: choice.id } : {},
								label: choice.label
							},
							...choice.id !== void 0 ? { choiceId: choice.id } : {}
						} : {}
					});
					if (!effectiveAction || effectiveAction.kind === "resume") {
						if (elapsedMs >= inter.end_ms - 40) {
							const targetEnd = Math.min(manifest.duration_ms, inter.end_ms);
							if (activeCutIntervals.length > 0) {
								elapsedMs = snapSourceTimeToCut(activeCutIntervals, targetEnd).timeMs;
								rootStage?.resetInteractionClock();
								lastCompanionPlayMs = void 0;
								includeCompanionStartNext = false;
							} else elapsedMs = targetEnd;
						}
						play();
					} else if (effectiveAction.kind === "seek") {
						if (effectiveAction.chapter !== void 0) jumpToChapter(effectiveAction.chapter);
						else seek(effectiveAction.at_ms);
						play();
					} else if (effectiveAction.kind === "reveal") {
						if (isFullscreenActive() && stageOnlyFullscreen) return;
						const returnMs = elapsedMs;
						savedReturnPauses = rootStage?.getTriggeredPauses();
						if (effectiveAction.playback === "pause" && playing) pause("user");
						setPanelOpen(true);
						companion.reveal({
							snippet: effectiveAction.snippet,
							link: effectiveAction.link,
							tab: effectiveAction.tab,
							returnMs
						});
					} else if (effectiveAction.kind === "link") {
						pause("user");
						window.open(effectiveAction.url, "_blank", "noopener,noreferrer");
					}
				},
				onPauseRequest: (pauseAtMs) => {
					if (buildRev !== revisionId) return;
					if (typeof pauseAtMs === "number") {
						const clampedMs = clamp(pauseAtMs, 0, manifest.duration_ms);
						if (playing && !waitingForAudio) syncCompanionCues(clampedMs, false, false);
						elapsedMs = clampedMs;
					}
					pause("interaction");
				},
				onNavigate: (targetMs) => {
					if (buildRev !== revisionId) return;
					seek(targetMs);
				},
				onShortcutKey: (key) => {
					if (buildRev !== revisionId) return;
					if (guideDialog.open && key !== "Escape") return;
					handleShortcutKey(key);
				},
				onSubStageLoaded: () => {
					if (buildRev !== revisionId) return;
					musicBtn.hidden = !(rootStage?.hasAudibleMusic() ?? false);
					renderFrame(elapsedMs, true);
				}
			}
		});
		const chapters = manifest.chapters ?? [];
		companion.setChapters(chapters, manifest.duration_ms);
		companion.setRevealRefs(preparedTimeline.revealRefsBySnippet, preparedTimeline.revealRefsByLink);
		const hasResources = chapters.some((c) => c.snippets.length > 0 || c.links.length > 0);
		panelBtn.dataset.resources = hasResources ? "true" : "false";
		musicBtn.hidden = !(rootStage?.hasAudibleMusic() ?? false);
		triggeredCompanionCues.clear();
		lastCompanionPlayMs = void 0;
		if (query.panel === void 0 && typeof manifest.companion?.open === "boolean") setPanelOpen(manifest.companion.open);
		if (!query.tab && manifest.companion?.tab) companion.setTab(manifest.companion.tab);
		heroTitleEl.textContent = manifest.title ?? "";
		if (manifest.poster && query.startSec === void 0 && !query.chapter && !query.autoplay) {
			posterImg.src = assetUrl(manifest.poster);
			posterImg.hidden = false;
		} else posterImg.hidden = true;
		const metaParts = [formatTimeMs(manifest.duration_ms)];
		if (chapters.length > 0) metaParts.push(`${chapters.length} chapters`);
		if (chapters.some((c) => c.transcript.length > 0)) metaParts.push("Transcript (/)");
		if (chapters.some((c) => c.snippets.length > 0)) metaParts.push("Code");
		if (chapters.some((c) => c.links.length > 0)) metaParts.push("Links");
		heroMetaEl.textContent = metaParts.join(" · ");
		const hasChapters = (manifest.chapters?.length ?? 0) > 0;
		prevBtn.hidden = !hasChapters;
		nextBtn.hidden = !hasChapters;
		chapterPill.hidden = !hasChapters;
		const tracks = manifest.captions ?? [];
		ccBtn.hidden = tracks.length === 0;
		ccSelect.hidden = tracks.length <= 1;
		ccSelect.innerHTML = "";
		if (tracks.length > 0) {
			selectedCaptionLang = (tracks.find((t) => t.default) ?? tracks[0]).lang;
			for (const t of tracks) {
				const opt = document.createElement("option");
				opt.value = t.lang;
				opt.textContent = t.label;
				opt.selected = t.lang === selectedCaptionLang;
				ccSelect.appendChild(opt);
			}
			ccBtn.setAttribute("aria-pressed", captionsEnabled ? "true" : "false");
		}
		const cuts = manifest.cuts ?? [];
		applyCut(cutId);
		shareCaptionsRow.hidden = (manifest.captions ?? []).length === 0;
		shareCutSelect.hidden = cuts.length === 0;
		shareCutSelect.innerHTML = "";
		if (cuts.length > 0) {
			const fullOpt = document.createElement("option");
			fullOpt.value = "";
			fullOpt.textContent = "Full";
			shareCutSelect.appendChild(fullOpt);
			for (const c of cuts) {
				const opt = document.createElement("option");
				opt.value = c.id;
				opt.textContent = c.label;
				shareCutSelect.appendChild(opt);
			}
			shareCutSelect.value = activeCut?.id ?? "";
		}
		populateShareChapters(activeCut);
		const locales = manifest.locales ?? [];
		langSelect.hidden = locales.length === 0;
		langSelect.innerHTML = "";
		if (locales.length > 0) for (const loc of locales) {
			const opt = document.createElement("option");
			opt.value = loc.lang;
			opt.textContent = loc.label;
			opt.selected = loc.lang.toLowerCase() === (manifest.lang ?? "").toLowerCase();
			langSelect.appendChild(opt);
		}
		rootStage.preloadAudio();
	}
	function resolveTrackCues(track) {
		if (track.cues && track.cues.length > 0) return track.cues;
		if (!track.vtt) return void 0;
		const vttUrl = assetUrl(track.vtt);
		if (loadedVttCues.has(vttUrl)) return loadedVttCues.get(vttUrl) ?? void 0;
		if (!pendingVttLoads.has(vttUrl)) {
			const fetchRev = revisionId;
			pendingVttLoads.add(vttUrl);
			fetch(vttUrl, currentCacheBust ? { cache: "no-store" } : void 0).then((res) => res.ok ? res.text() : Promise.reject(/* @__PURE__ */ new Error(`HTTP ${res.status}`))).then((text) => {
				if (fetchRev !== revisionId) return;
				loadedVttCues.set(vttUrl, parseWebVtt(text));
			}).catch(() => {
				if (fetchRev !== revisionId) return;
				loadedVttCues.set(vttUrl, null);
			}).finally(() => {
				if (fetchRev !== revisionId) return;
				pendingVttLoads.delete(vttUrl);
				renderCaptions(elapsedMs);
			});
		}
	}
	function renderCaptions(nowMs) {
		const tracks = manifest.captions ?? [];
		if (!captionsEnabled || tracks.length === 0) {
			if (!lastCaptionHidden) {
				lastCaptionHidden = true;
				captionsEl.hidden = true;
			}
			return;
		}
		const cue = (resolveTrackCues(tracks.find((t) => t.lang === selectedCaptionLang) ?? tracks[0]) ?? []).find((c) => nowMs >= c.start_ms && nowMs < c.end_ms);
		if (!cue) {
			if (!lastCaptionHidden) {
				lastCaptionHidden = true;
				captionsEl.hidden = true;
			}
			return;
		}
		const nextText = cue.speaker ? `${cue.speaker}: ${cue.text}` : cue.text;
		if (lastCaptionHidden) {
			lastCaptionHidden = false;
			captionsEl.hidden = false;
		}
		if (lastCaptionText !== nextText) {
			lastCaptionText = nextText;
			captionsEl.textContent = nextText;
		}
	}
	function flushCompanionCuesInRange(startMs, endMs, includeStart, excludeEnd) {
		const cues = manifest.companion?.cues;
		if (!cues || cues.length === 0 || endMs < startMs) return;
		const crossed = collectCrossedCompanionCues(cues, startMs, endMs, triggeredCompanionCues, includeStart, excludeEnd);
		for (const item of crossed) {
			triggeredCompanionCues.add(item.index);
			if (typeof item.cue.open === "boolean") setPanelOpen(item.cue.open);
			if (item.cue.tab) companion.setTab(item.cue.tab);
		}
	}
	function syncCompanionCues(nowMs, isSeek, excludeEndBoundary = false) {
		const cues = manifest.companion?.cues;
		if (!playing) {
			lastCompanionPlayMs = void 0;
			includeCompanionStartNext = false;
			return;
		}
		if (isSeek) {
			lastCompanionPlayMs = nowMs;
			includeCompanionStartNext = false;
			return;
		}
		const prevMs = lastCompanionPlayMs ?? nowMs;
		const includeStart = includeCompanionStartNext || lastCompanionPlayMs === void 0;
		includeCompanionStartNext = false;
		lastCompanionPlayMs = nowMs;
		if (!cues || cues.length === 0) return;
		flushCompanionCuesInRange(prevMs, nowMs, includeStart, excludeEndBoundary);
	}
	function renderFrame(nowMs, isSeek) {
		const lastCutEnd = activeCutIntervals.length > 0 ? activeCutIntervals[activeCutIntervals.length - 1].endMs : manifest.duration_ms;
		const endBoundary = Math.min(manifest.duration_ms, lastCutEnd);
		const visualNowMs = nowMs >= endBoundary ? Math.max(0, endBoundary - 1) : nowMs;
		const mediaPlaying = playing && !waitingForAudio;
		const wasPlaying = mediaPlaying;
		rootStage?.renderFrame(visualNowMs, isSeek, mediaPlaying, playbackRate, muted, volume);
		if (wasPlaying && !playing) return;
		renderCaptions(visualNowMs);
		scrubber.update(nowMs, manifest.duration_ms, manifest.chapters, activeCutIntervals);
		companion.setActiveTime(visualNowMs, mediaPlaying);
		if (!waitingForAudio) syncCompanionCues(nowMs, isSeek);
		const displayElapsedMs = activeCutIntervals.length > 0 ? sourceToCutTime(activeCutIntervals, nowMs) : nowMs;
		const displayTotalMs = activeCutIntervals.length > 0 ? getCutTotalDuration(activeCutIntervals) : manifest.duration_ms;
		const nextTimeText = `${formatTimeMs(displayElapsedMs)} / ${formatTimeMs(displayTotalMs)}`;
		if (lastTimeText !== nextTimeText) {
			lastTimeText = nextTimeText;
			timeLabel.textContent = nextTimeText;
		}
		const ch = companion.getActiveChapter();
		if (ch) {
			const chAllIdx = preparedTimeline.chaptersById.get(ch.id)?.index ?? 0;
			const displayIdx = getChapterIndex(ch, chAllIdx);
			const nextPillText = `${String(displayIdx).padStart(2, "0")}/${String(preparedTimeline.chapters.length).padStart(2, "0")} · ${ch.title} ▾`;
			if (lastChapterPillText !== nextPillText) {
				lastChapterPillText = nextPillText;
				chapterPill.textContent = nextPillText;
			}
			const navPos = activeCut ? cutChapters.get(ch.id)?.position ?? -1 : chAllIdx;
			const nextPrevDisabled = navPos <= 0;
			const nextNextDisabled = navPos < 0 || navPos >= navigableChapters.length - 1;
			if (lastPrevDisabled !== nextPrevDisabled) {
				lastPrevDisabled = nextPrevDisabled;
				prevBtn.disabled = nextPrevDisabled;
			}
			if (lastNextDisabled !== nextNextDisabled) {
				lastNextDisabled = nextNextDisabled;
				nextBtn.disabled = nextNextDisabled;
			}
			if (ch.id !== lastChapterId) {
				lastChapterId = ch.id;
				if (readyEmitted) emitParent("webvideo:chapter", {
					chapterId: ch.id,
					index: displayIdx,
					title: ch.title,
					startMs: ch.start_ms
				});
			}
		} else {
			if (lastPrevDisabled !== true) {
				lastPrevDisabled = true;
				prevBtn.disabled = true;
			}
			if (lastNextDisabled !== true) {
				lastNextDisabled = true;
				nextBtn.disabled = true;
			}
		}
	}
	function emitState(status) {
		emitParent("webvideo:state", {
			status,
			elapsedMs: Math.round(elapsedMs),
			durationMs: manifest.duration_ms,
			chapterId: lastChapterId,
			cutId: activeCut?.id,
			lang: manifest.lang,
			playbackRate,
			muted
		});
	}
	function tick(ts) {
		if (!playing) return;
		const prevElapsedMs = elapsedMs;
		if (lastTickTs > 0) {
			const delta = Math.max(0, Math.min(100, ts - lastTickTs)) * playbackRate;
			elapsedMs += delta;
		}
		lastTickTs = ts;
		let forceAudioRestart = false;
		if (activeCutIntervals.length > 0) {
			const prevSegIdx = activeCutIntervals.findIndex((seg) => prevElapsedMs >= seg.startMs && prevElapsedMs < seg.endMs);
			const next = snapSourceTimeToCut(activeCutIntervals, elapsedMs);
			const nextSegIdx = next.ended ? -1 : activeCutIntervals.findIndex((seg) => next.timeMs >= seg.startMs && next.timeMs < seg.endMs);
			if (next.ended) {
				if (prevSegIdx >= 0) {
					const prevSeg = activeCutIntervals[prevSegIdx];
					if (rootStage?.flushInteractionPauseBefore(prevSeg.endMs) !== void 0) return;
					syncCompanionCues(prevSeg.endMs, false, true);
					for (let k = prevSegIdx + 1; k < activeCutIntervals.length; k++) {
						const seg = activeCutIntervals[k];
						lastCompanionPlayMs = seg.startMs;
						includeCompanionStartNext = true;
						if (rootStage?.flushInteractionPauseBefore(seg.endMs, seg.startMs, true) !== void 0) return;
						flushCompanionCuesInRange(seg.startMs, seg.endMs, true, true);
					}
				}
				if (loop) {
					elapsedMs = activeCutIntervals[0].startMs;
					rootStage?.resetInteractionPauses();
					triggeredCompanionCues.clear();
					lastCompanionPlayMs = void 0;
					forceAudioRestart = true;
				} else {
					elapsedMs = activeCutIntervals[activeCutIntervals.length - 1].endMs;
					rootStage?.resetInteractionClock();
					lastCompanionPlayMs = elapsedMs;
					includeCompanionStartNext = false;
					renderFrame(elapsedMs, true);
					if (!playing) return;
					pause("ended");
					emitParent("webvideo:ended", { elapsedMs: Math.round(elapsedMs) });
					return;
				}
			} else if (next.timeMs !== elapsedMs || prevSegIdx >= 0 && nextSegIdx !== prevSegIdx) {
				if (prevSegIdx >= 0) {
					const prevSeg = activeCutIntervals[prevSegIdx];
					if (rootStage?.flushInteractionPauseBefore(prevSeg.endMs) !== void 0) return;
					syncCompanionCues(prevSeg.endMs, false, true);
					if (nextSegIdx > prevSegIdx) for (let k = prevSegIdx + 1; k < nextSegIdx; k++) {
						const midSeg = activeCutIntervals[k];
						lastCompanionPlayMs = midSeg.startMs;
						includeCompanionStartNext = true;
						if (rootStage?.flushInteractionPauseBefore(midSeg.endMs, midSeg.startMs, true) !== void 0) return;
						flushCompanionCuesInRange(midSeg.startMs, midSeg.endMs, true, true);
					}
				}
				if (next.timeMs !== elapsedMs) {
					elapsedMs = next.timeMs;
					rootStage?.resetInteractionClock();
					lastCompanionPlayMs = void 0;
					includeCompanionStartNext = false;
				} else if (nextSegIdx >= 0) {
					const nextSeg = activeCutIntervals[nextSegIdx];
					rootStage?.setInteractionClock(nextSeg.startMs, true);
					lastCompanionPlayMs = nextSeg.startMs;
					includeCompanionStartNext = true;
				}
				forceAudioRestart = true;
			}
		} else if (elapsedMs >= manifest.duration_ms) {
			if (rootStage?.flushInteractionPauseBefore(manifest.duration_ms) !== void 0) return;
			if (loop) {
				elapsedMs = 0;
				rootStage?.resetInteractionPauses();
				triggeredCompanionCues.clear();
				lastCompanionPlayMs = void 0;
				forceAudioRestart = true;
			} else {
				elapsedMs = manifest.duration_ms;
				renderFrame(elapsedMs, false);
				if (!playing) return;
				pause("ended");
				emitParent("webvideo:ended", { elapsedMs: Math.round(elapsedMs) });
				return;
			}
		}
		renderFrame(elapsedMs, false);
		if (!playing) return;
		syncAudio(elapsedMs, forceAudioRestart);
		rafId = requestAnimationFrame(tick);
	}
	function play() {
		const endLimit = activeCutIntervals.length > 0 ? activeCutIntervals[activeCutIntervals.length - 1].endMs : manifest.duration_ms;
		const resumingFromInteraction = pauseReason === "interaction" && elapsedMs < endLimit;
		if (elapsedMs >= endLimit) {
			elapsedMs = activeCutIntervals[0]?.startMs ?? 0;
			rootStage?.resetInteractionPauses();
			triggeredCompanionCues.clear();
		} else if (activeCutIntervals.length > 0) {
			const snapped = snapSourceTimeToCut(activeCutIntervals, elapsedMs);
			elapsedMs = snapped.ended ? activeCutIntervals[0].startMs : snapped.timeMs;
		}
		const session = ++playSessionId;
		lastCompanionPlayMs = void 0;
		pauseReason = "user";
		playing = true;
		posterImg.hidden = true;
		heroBtn.hidden = true;
		playBtn.classList.add("alt");
		playBtn.setAttribute("aria-label", "Pause");
		ensureAudioContext();
		const startPlaybackLoop = () => {
			if (!playing || session !== playSessionId) return;
			waitingForAudio = false;
			lastTickTs = performance.now();
			renderFrame(elapsedMs, false);
			if (!playing || session !== playSessionId) return;
			syncAudio(elapsedMs, !resumingFromInteraction);
			emitState("playing");
			resetIdleTimer();
			cancelAnimationFrame(rafId);
			rafId = requestAnimationFrame(tick);
		};
		if (rootStage && !rootStage.isAudioReady()) {
			waitingForAudio = true;
			rootStage.preloadAudio(true).then(startPlaybackLoop);
		} else startPlaybackLoop();
	}
	function pause(reason = "user") {
		playSessionId++;
		waitingForAudio = false;
		playing = false;
		pauseReason = reason;
		lastCompanionPlayMs = void 0;
		playBtn.classList.remove("alt");
		playBtn.setAttribute("aria-label", "Play");
		cancelAnimationFrame(rafId);
		if (reason === "interaction") syncAudio(elapsedMs, false);
		else stopAllAudio();
		renderFrame(elapsedMs, false);
		resetIdleTimer();
		emitState("paused");
	}
	function seek(ms, options) {
		posterImg.hidden = true;
		let targetMs = clamp(ms, 0, manifest.duration_ms);
		if (activeCutIntervals.length > 0) targetMs = snapSourceTimeToCut(activeCutIntervals, targetMs).timeMs;
		elapsedMs = targetMs;
		if (options?.restoreInteractionPauses) rootStage?.restoreTriggeredPauses(options.restoreInteractionPauses);
		else if (options?.preserveInteractionPauses) rootStage?.resetInteractionClock();
		else rootStage?.resetInteractionPauses();
		triggeredCompanionCues.clear();
		lastCompanionPlayMs = void 0;
		includeCompanionStartNext = false;
		if (playing) syncAudio(elapsedMs, true);
		else {
			pauseReason = "user";
			stopAllAudio();
		}
		renderFrame(elapsedMs, true);
		emitState(playing ? "playing" : "paused");
	}
	function setRate(rate) {
		playbackRate = clamp(rate, .25, 4);
		rateSelect.value = String(playbackRate);
		savePrefs({ rate: playbackRate });
		if (playing) syncAudio(elapsedMs, false);
		emitState(playing ? "playing" : "paused");
	}
	function setMuted(nextMuted) {
		muted = nextMuted;
		muteBtn.classList.toggle("alt", muted);
		updateMasterGain();
		if (!playing && pauseReason === "interaction") syncAudio(elapsedMs, false);
		renderFrame(elapsedMs, false);
		emitState(playing ? "playing" : "paused");
	}
	function setVolume(nextVol) {
		volume = clamp(nextVol, 0, 1);
		volumeInput.value = String(volume);
		savePrefs({ volume });
		if (volume > 0 && muted) setMuted(false);
		else updateMasterGain();
	}
	function chapterTargetMs(chapterId) {
		return cutChapters.get(chapterId)?.startMs ?? preparedTimeline.chaptersById.get(chapterId)?.chapter.start_ms ?? preparedTimeline.rawVisualsById.get(chapterId)?.start_ms;
	}
	function jumpToChapter(chapterId) {
		const targetMs = chapterTargetMs(chapterId);
		if (targetMs !== void 0) seek(targetMs);
	}
	function stepChapter(dir) {
		const chs = navigableChapters;
		if (chs.length === 0) return;
		let idx = chs.findIndex((c) => elapsedMs >= c.start_ms && elapsedMs < c.end_ms);
		if (idx < 0) idx = 0;
		jumpToChapter(chs[clamp(idx + dir, 0, chs.length - 1)].id);
	}
	function setCut(cutId) {
		applyCut(cutId);
		if (activeCutIntervals.length > 0) {
			const snapped = snapSourceTimeToCut(activeCutIntervals, elapsedMs);
			if (snapped.ended || snapped.timeMs !== elapsedMs) seek(snapped.ended ? activeCutIntervals[0].startMs : snapped.timeMs);
			else renderFrame(elapsedMs, false);
		} else renderFrame(elapsedMs, false);
		emitState(playing ? "playing" : "paused");
	}
	function replaceManifest(nextManifestData, nextUrl, options) {
		if (destroyed) return;
		const validationErr = validateWebVideoManifest(nextManifestData);
		if (validationErr || !isWebVideoManifest(nextManifestData)) throw new Error(`Invalid WebVideo 1.0 manifest: ${validationErr ?? "failed validation"}`);
		validateVisualParentGraph(nextManifestData.visuals);
		const resolvedUrl = nextUrl ? nextUrl instanceof URL ? nextUrl : new URL(nextUrl, manifestUrl) : manifestUrl;
		const nextPrepared = prepareTimeline(nextManifestData, resolvedUrl);
		const wasPlaying = playing;
		const prevElapsedMs = elapsedMs;
		const prevCutId = activeCut?.id;
		const prevCaptionLang = selectedCaptionLang;
		playSessionId++;
		reloadSeq++;
		waitingForAudio = false;
		playing = false;
		cancelAnimationFrame(rafId);
		rafId = 0;
		stopAllAudio();
		revisionId++;
		loadedVttCues.clear();
		pendingVttLoads.clear();
		lastChapterId = void 0;
		manifest = nextManifestData;
		manifestUrl = resolvedUrl;
		currentCacheBust = options?.cacheBust ?? String(revisionId);
		activeLang = manifest.lang ?? activeLang;
		preparedTimeline = nextPrepared;
		buildLayers(prevCutId);
		if (prevCaptionLang && (manifest.captions ?? []).some((t) => t.lang === prevCaptionLang)) {
			selectedCaptionLang = prevCaptionLang;
			ccSelect.value = prevCaptionLang;
		}
		resizeStage();
		seek(options?.preserveTime === false ? 0 : clamp(prevElapsedMs, 0, manifest.duration_ms));
		if (wasPlaying) play();
	}
	async function reload(options) {
		if (destroyed) return;
		const expectedRev = revisionId;
		const reqSeq = ++reloadSeq;
		const bust = options?.cacheBust ?? String(revisionId + 1);
		const fetchUrl = new URL(manifestUrl.href);
		fetchUrl.searchParams.set("_wv_rev", bust);
		const loaded = await fetchManifest(fetchUrl, "no-store");
		if (destroyed || expectedRev !== revisionId || reqSeq !== reloadSeq) return;
		const cleanUrl = new URL(loaded.finalUrl.href);
		cleanUrl.searchParams.delete("_wv_rev");
		replaceManifest(loaded.manifest, cleanUrl, {
			cacheBust: bust,
			preserveTime: options?.preserveTime ?? true
		});
	}
	async function switchLocale(lang) {
		if (destroyed) return;
		const target = (manifest.locales ?? []).find((l) => l.lang.toLowerCase() === lang.toLowerCase());
		if (!target) return;
		const nextUrl = resolveHttpUrl(target.src, manifestUrl);
		if (!nextUrl) {
			emitParent("webvideo:error", { message: `Unsupported locale manifest URL: ${target.src}` });
			return;
		}
		const expectedRev = revisionId;
		const reqSeq = ++reloadSeq;
		const prevChapterId = lastChapterId;
		try {
			const nextLoaded = await fetchManifest(nextUrl);
			if (destroyed || expectedRev !== revisionId || reqSeq !== reloadSeq) return;
			const shouldResume = playing;
			if (playing) pause();
			replaceManifest(nextLoaded.manifest, nextLoaded.finalUrl, { preserveTime: false });
			activeLang = manifest.lang ?? target.lang;
			if (prevChapterId) jumpToChapter(prevChapterId);
			else seek(0);
			if (shouldResume) play();
		} catch (err) {
			if (destroyed || expectedRev !== revisionId || reqSeq !== reloadSeq) return;
			emitParent("webvideo:error", { message: err instanceof Error ? err.message : String(err) });
		}
	}
	heroBtn.addEventListener("click", (e) => {
		e.stopPropagation();
		closeMenus();
		play();
	});
	stageEl.addEventListener("click", () => {
		closeMenus();
		if (playing) pause();
		else play();
	});
	playBtn.addEventListener("click", () => playing ? pause() : play());
	prevBtn.addEventListener("click", () => stepChapter(-1));
	nextBtn.addEventListener("click", () => stepChapter(1));
	chapterPill.addEventListener("click", () => {
		setPanelOpen(true);
		companion.setTab("chapters");
	});
	musicBtn.addEventListener("click", (e) => {
		e.stopPropagation();
		const nextHidden = !musicMenu.hidden;
		closeMenus();
		musicMenu.hidden = nextHidden;
		musicBtn.setAttribute("aria-expanded", nextHidden ? "false" : "true");
	});
	musicVolInput.addEventListener("input", () => {
		musicVolume = clamp(Number(musicVolInput.value), 0, 1);
		if (musicVolume > 0 && musicMuted) {
			musicMuted = false;
			musicMuteCheck.checked = false;
		}
		savePrefs({
			musicVolume,
			musicMuted
		});
		if (playing || pauseReason === "interaction") syncAudio(elapsedMs, false);
	});
	musicMuteCheck.addEventListener("change", () => {
		musicMuted = musicMuteCheck.checked;
		savePrefs({ musicMuted });
		if (playing || pauseReason === "interaction") syncAudio(elapsedMs, false);
	});
	muteBtn.addEventListener("click", () => setMuted(!muted));
	volumeInput.addEventListener("input", () => setVolume(Number(volumeInput.value)));
	rateSelect.addEventListener("change", () => setRate(Number(rateSelect.value)));
	ccBtn.addEventListener("click", () => {
		captionsEnabled = !captionsEnabled;
		ccBtn.setAttribute("aria-pressed", captionsEnabled ? "true" : "false");
		savePrefs({ captions: captionsEnabled });
		renderCaptions(elapsedMs);
	});
	ccSelect.addEventListener("change", () => {
		selectedCaptionLang = ccSelect.value;
		captionsEnabled = true;
		ccBtn.setAttribute("aria-pressed", "true");
		savePrefs({ captions: true });
		renderCaptions(elapsedMs);
	});
	langSelect.addEventListener("change", () => void switchLocale(langSelect.value));
	panelBtn.addEventListener("click", () => setPanelOpen(!workspace.classList.contains("panel-open")));
	let fullscreenBusy = false;
	let fullscreenBusyTimer;
	let pendingFullscreenEnter = false;
	let pendingFullscreenTimer;
	let fullscreenEnterSeq = 0;
	let stageOnlyFullscreen = false;
	let pseudoFullscreen = false;
	const clearPendingFullscreenEnter = () => {
		pendingFullscreenEnter = false;
		if (pendingFullscreenTimer !== void 0) {
			clearTimeout(pendingFullscreenTimer);
			pendingFullscreenTimer = void 0;
		}
	};
	const clearFullscreenBusy = () => {
		fullscreenBusy = false;
		if (fullscreenBusyTimer !== void 0) {
			clearTimeout(fullscreenBusyTimer);
			fullscreenBusyTimer = void 0;
		}
	};
	const getFullscreenElement = () => {
		const doc = document;
		return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? doc.webkitCurrentFullScreenElement;
	};
	const isFullscreenActive = () => pseudoFullscreen || Boolean(getFullscreenElement());
	const syncFullscreenButtons = () => {
		clearFullscreenBusy();
		if (getFullscreenElement()) {
			clearPendingFullscreenEnter();
			if (pseudoFullscreen) {
				setPseudoFullscreen(false);
				return;
			}
		}
		const active = isFullscreenActive();
		if (!active) stageOnlyFullscreen = false;
		const inStageOnly = active && stageOnlyFullscreen;
		root.classList.toggle("wv-stage-fullscreen", inStageOnly);
		fsBtn.classList.toggle("alt", active && !stageOnlyFullscreen);
		fsStageBtn.classList.toggle("alt", inStageOnly);
		rootStage?.setAllowReveal(!inStageOnly);
		scheduleResize();
		window.setTimeout(scheduleResize, 120);
	};
	const setPseudoFullscreen = (on) => {
		clearPendingFullscreenEnter();
		if (on && getFullscreenElement()) {
			syncFullscreenButtons();
			return;
		}
		if (pseudoFullscreen === on) {
			syncFullscreenButtons();
			return;
		}
		pseudoFullscreen = on;
		root.classList.toggle("wv-pseudo-fullscreen", on);
		document.documentElement.classList.toggle("wv-pseudo-fs", on);
		emitParent("webvideo:fullscreen", { active: on });
		syncFullscreenButtons();
	};
	const onFullscreenError = () => {
		if (pendingFullscreenEnter) {
			setPseudoFullscreen(true);
			return;
		}
		syncFullscreenButtons();
	};
	const runFullscreenOp = (fn, onFail, onResolve) => {
		if (!fn) {
			onFail?.();
			return false;
		}
		try {
			const res = fn();
			if (res === false) {
				onFail?.();
				return false;
			}
			if (res && typeof res.then === "function") {
				res.then(() => {
					onResolve?.();
				}, () => {
					onFail?.();
				});
				return true;
			}
			return false;
		} catch {
			onFail?.();
			return false;
		}
	};
	const toggleFullscreenMode = (stageOnly) => {
		if (fullscreenBusy) return;
		const doc = document;
		const el = root;
		const active = isFullscreenActive();
		if (active && stageOnly !== stageOnlyFullscreen) {
			stageOnlyFullscreen = stageOnly;
			if (stageOnly) closeMenus();
			syncFullscreenButtons();
			return;
		}
		if (pseudoFullscreen) {
			setPseudoFullscreen(false);
			return;
		}
		const exitFn = doc.exitFullscreen ? () => doc.exitFullscreen() : doc.webkitExitFullscreen ? () => doc.webkitExitFullscreen() : doc.webkitCancelFullScreen ? () => doc.webkitCancelFullScreen() : void 0;
		const enterFn = el.requestFullscreen ? () => el.requestFullscreen() : el.webkitRequestFullscreen ? () => el.webkitRequestFullscreen() : void 0;
		const hasFullscreenElementProp = "fullscreenElement" in doc || "webkitFullscreenElement" in doc || "webkitCurrentFullScreenElement" in doc;
		const fsEnabled = doc.fullscreenEnabled === true || doc.webkitFullscreenEnabled === true || doc.fullscreenEnabled === void 0 && doc.webkitFullscreenEnabled === void 0;
		const nativeAllowed = Boolean(enterFn && exitFn && hasFullscreenElementProp) && fsEnabled;
		if (active) {
			fullscreenBusy = true;
			fullscreenBusyTimer = window.setTimeout(clearFullscreenBusy, 600);
			runFullscreenOp(exitFn, syncFullscreenButtons);
			return;
		}
		stageOnlyFullscreen = stageOnly;
		if (stageOnly) closeMenus();
		if (!nativeAllowed) {
			setPseudoFullscreen(true);
			return;
		}
		fullscreenBusy = true;
		fullscreenBusyTimer = window.setTimeout(clearFullscreenBusy, 1200);
		const enterSeq = ++fullscreenEnterSeq;
		pendingFullscreenEnter = true;
		const fallbackIfPending = () => {
			if (pendingFullscreenEnter && enterSeq === fullscreenEnterSeq && !getFullscreenElement()) setPseudoFullscreen(true);
		};
		if (!runFullscreenOp(enterFn, () => {
			if (pendingFullscreenEnter && enterSeq === fullscreenEnterSeq) setPseudoFullscreen(true);
		}, () => {
			if (pendingFullscreenEnter && enterSeq === fullscreenEnterSeq && !getFullscreenElement()) pendingFullscreenTimer = window.setTimeout(fallbackIfPending, 150);
		}) && pendingFullscreenEnter && enterSeq === fullscreenEnterSeq) pendingFullscreenTimer = window.setTimeout(fallbackIfPending, 1200);
	};
	fsBtn.addEventListener("click", () => toggleFullscreenMode(false));
	fsStageBtn.addEventListener("click", () => toggleFullscreenMode(true));
	fsExitBtn.addEventListener("click", () => setPseudoFullscreen(false));
	document.addEventListener("fullscreenchange", syncFullscreenButtons, { signal: listenerSignal });
	document.addEventListener("webkitfullscreenchange", syncFullscreenButtons, { signal: listenerSignal });
	document.addEventListener("fullscreenerror", onFullscreenError, { signal: listenerSignal });
	document.addEventListener("webkitfullscreenerror", onFullscreenError, { signal: listenerSignal });
	function isChapterInCut(chapterId, cut) {
		if (!cut) return true;
		if (cut === activeCut) return cutChapters.has(chapterId);
		const ch = preparedTimeline.chaptersById.get(chapterId)?.chapter;
		if (!ch) return false;
		return firstIncludedTimeForChapter(resolveCutIntervals(manifest.chapters, cut), ch) !== void 0;
	}
	function formatShareSeconds(ms) {
		const sec = Math.floor(Math.max(0, ms) + 1e-6) / 1e3;
		return Number(sec.toFixed(3)).toString();
	}
	function populateShareChapters(cut) {
		let allowed = navigableChapters;
		if (cut !== activeCut) {
			const allChapters = manifest.chapters ?? [];
			const cutIntervals = resolveCutIntervals(allChapters, cut);
			allowed = cut ? allChapters.filter((ch) => firstIncludedTimeForChapter(cutIntervals, ch) !== void 0) : allChapters;
		}
		const prev = shareChapterSelect.value;
		shareChapterSelect.hidden = allowed.length === 0;
		shareChapterSelect.innerHTML = "";
		if (allowed.length === 0) return;
		const startOpt = document.createElement("option");
		startOpt.value = "";
		startOpt.textContent = "Beginning";
		shareChapterSelect.appendChild(startOpt);
		for (const ch of allowed) {
			const allIdx = preparedTimeline.chaptersById.get(ch.id)?.index ?? 0;
			const opt = document.createElement("option");
			opt.value = ch.id;
			opt.textContent = `${getChapterIndex(ch, allIdx)}. ${ch.title}`;
			shareChapterSelect.appendChild(opt);
		}
		shareChapterSelect.value = allowed.some((ch) => ch.id === prev) ? prev : "";
	}
	function isTimeInCut(timeMs, cut) {
		if (!cut) return true;
		return isTimeInCutIntervals(resolveCutIntervals(manifest.chapters, cut), timeMs);
	}
	function updateShareUrl() {
		const u = new URL(location.href);
		const shareMs = Math.floor(Math.max(0, elapsedMs) + 1e-6);
		const shareSecStr = formatShareSeconds(shareMs);
		shareTimeLabel.textContent = `Start at ${formatTimeMs(elapsedMs)}`;
		const chosenCutId = shareCutSelect.hidden ? "" : shareCutSelect.value;
		const chosenCut = chosenCutId ? (manifest.cuts ?? []).find((c) => c.id === chosenCutId) : void 0;
		const chosenChapterId = shareChapterSelect.hidden ? "" : shareChapterSelect.value;
		const chapterInCut = !chosenCut || (chosenChapterId ? isChapterInCut(chosenChapterId, chosenCut) : true);
		const timeInCut = isTimeInCut(shareMs, chosenCut);
		if (chosenChapterId && chapterInCut) u.searchParams.set("chapter", chosenChapterId);
		else u.searchParams.delete("chapter");
		if (shareTimeCheck.checked && shareMs > 0 && timeInCut) u.searchParams.set("t", shareSecStr);
		else u.searchParams.delete("t");
		if (sharePanelCheck.checked) {
			u.searchParams.set("panel", "1");
			const tabNow = companion.getTab();
			if (tabNow !== "all") u.searchParams.set("tab", tabNow);
			else u.searchParams.delete("tab");
		} else {
			u.searchParams.delete("panel");
			u.searchParams.delete("tab");
		}
		if (!shareCaptionsRow.hidden && shareCaptionsCheck.checked) u.searchParams.set("captions", "1");
		else u.searchParams.delete("captions");
		if (chosenCut) u.searchParams.set("cut", chosenCut.id);
		else u.searchParams.delete("cut");
		if (manifest.lang) u.searchParams.set("lang", manifest.lang);
		shareUrlInput.value = u.href;
	}
	shareBtn.addEventListener("click", (e) => {
		e.stopPropagation();
		const nextHidden = !shareMenu.hidden;
		closeMenus();
		shareMenu.hidden = nextHidden;
		shareBtn.setAttribute("aria-expanded", nextHidden ? "false" : "true");
		if (!shareMenu.hidden) {
			shareCutSelect.value = activeCut?.id ?? "";
			populateShareChapters(activeCut);
			shareChapterSelect.value = lastChapterId && isChapterInCut(lastChapterId, activeCut) ? lastChapterId : "";
			shareTimeCheck.checked = elapsedMs > 0 && isTimeInCut(elapsedMs, activeCut);
			sharePanelCheck.checked = workspace.classList.contains("panel-open");
			shareCaptionsCheck.checked = captionsEnabled;
			updateShareUrl();
		}
	});
	shareChapterSelect.addEventListener("change", () => {
		if (shareChapterSelect.value !== (lastChapterId ?? "")) shareTimeCheck.checked = false;
		updateShareUrl();
	});
	shareTimeCheck.addEventListener("change", updateShareUrl);
	sharePanelCheck.addEventListener("change", updateShareUrl);
	shareCaptionsCheck.addEventListener("change", updateShareUrl);
	shareCutSelect.addEventListener("change", () => {
		const chosenCut = shareCutSelect.value ? (manifest.cuts ?? []).find((c) => c.id === shareCutSelect.value) : void 0;
		populateShareChapters(chosenCut);
		if (!isTimeInCut(elapsedMs, chosenCut) || shareCutSelect.value !== (activeCut?.id ?? "")) shareTimeCheck.checked = false;
		updateShareUrl();
	});
	shareUrlInput.addEventListener("click", () => shareUrlInput.select());
	shareCopyBtn.addEventListener("click", () => {
		copyText(shareUrlInput.value).then((ok) => {
			shareCopyBtn.textContent = ok ? "Copied" : "Copy link";
			setTimeout(() => {
				shareCopyBtn.textContent = "Copy link";
			}, 1400);
		});
	});
	settingsBtn.addEventListener("click", (e) => {
		e.stopPropagation();
		const nextHidden = !settingsMenu.hidden;
		closeMenus();
		settingsMenu.hidden = nextHidden;
		settingsBtn.setAttribute("aria-expanded", nextHidden ? "false" : "true");
	});
	restartBtn.addEventListener("click", () => {
		closeMenus();
		seek(activeCutIntervals[0]?.startMs ?? 0);
		play();
	});
	cinemaCheck.addEventListener("change", () => setCinemaMode(cinemaCheck.checked));
	themeSelect.addEventListener("change", () => {
		const val = themeSelect.value === "light" ? "light" : "dark";
		document.documentElement.dataset.theme = val;
		savePrefs({ theme: val });
	});
	accentInput.addEventListener("input", () => {
		customAccent = normalizeHexColor(accentInput.value);
		if (customAccent) {
			applyAccent();
			savePrefs({ accent: customAccent });
		}
	});
	guideBtn.addEventListener("click", () => {
		closeMenus();
		if (!guideDialog.open) guideDialog.showModal();
	});
	guideCloseBtn.addEventListener("click", () => guideDialog.close());
	guideDialog.addEventListener("click", (e) => {
		if (e.target === guideDialog) guideDialog.close();
	});
	document.addEventListener("click", (e) => {
		const target = e.target;
		if (!target) return;
		if (!shareMenu.hidden && !shareMenu.contains(target) && !shareBtn.contains(target)) {
			shareMenu.hidden = true;
			shareBtn.setAttribute("aria-expanded", "false");
		}
		if (!settingsMenu.hidden && !settingsMenu.contains(target) && !settingsBtn.contains(target)) {
			settingsMenu.hidden = true;
			settingsBtn.setAttribute("aria-expanded", "false");
		}
		if (!musicMenu.hidden && !musicMenu.contains(target) && !musicBtn.contains(target)) {
			musicMenu.hidden = true;
			musicBtn.setAttribute("aria-expanded", "false");
		}
	}, { signal: listenerSignal });
	function handleShortcutKey(key) {
		switch (key) {
			case " ":
				if (playing) pause();
				else play();
				break;
			case "ArrowLeft":
			case "ArrowRight": {
				const delta = key === "ArrowRight" ? 5e3 : -5e3;
				if (activeCutIntervals.length > 0) {
					const cutTotal = getCutTotalDuration(activeCutIntervals);
					const nextCutMs = clamp(sourceToCutTime(activeCutIntervals, elapsedMs) + delta, 0, cutTotal);
					seek(cutToSourceTime(activeCutIntervals, nextCutMs));
				} else seek(elapsedMs + delta);
				break;
			}
			case "[":
				stepChapter(-1);
				break;
			case "]":
				stepChapter(1);
				break;
			case "m":
			case "M":
				setMuted(!muted);
				break;
			case "c":
			case "C":
				if ((manifest.captions?.length ?? 0) > 0) ccBtn.click();
				break;
			case "t":
			case "T":
				setPanelOpen(!workspace.classList.contains("panel-open"));
				break;
			case "/":
				setPanelOpen(true);
				companion.focusSearch();
				break;
			case "f":
			case "F":
				fsBtn.click();
				break;
			case "s":
			case "S":
				fsStageBtn.click();
				break;
			case "?":
				closeMenus();
				if (guideDialog.open) guideDialog.close();
				else guideDialog.showModal();
				break;
			case "Escape":
				closeMenus();
				if (guideDialog.open) guideDialog.close();
				else if (pseudoFullscreen) setPseudoFullscreen(false);
		}
	}
	function isEditableOrModalTarget(el) {
		if (!el) return false;
		if (guideDialog.open && guideDialog.contains(el)) return true;
		if (el.closest("dialog[open], [role=\"dialog\"], [role=\"alertdialog\"]")) return true;
		if (el.isContentEditable) return true;
		const tag = el.tagName;
		if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
		if (el.closest("[contenteditable=\"\"], [contenteditable=\"true\"], [role=\"textbox\"], [role=\"combobox\"], [role=\"searchbox\"], .monaco-editor, .cm-editor, .CodeMirror")) return true;
		return false;
	}
	window.addEventListener("keydown", (e) => {
		if (e.key !== " " || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
		if (e.isComposing || e.keyCode === 229) return;
		const el = e.target;
		if (el && el !== document.body && el !== document.documentElement && !root.contains(el)) return;
		if (isEditableOrModalTarget(el)) return;
		e.preventDefault();
		e.stopPropagation();
		if (!e.repeat) handleShortcutKey(" ");
	}, {
		capture: true,
		signal: listenerSignal
	});
	window.addEventListener("keydown", (e) => {
		if (e.defaultPrevented || e.key === " ") return;
		const el = e.target;
		if (el && el !== document.body && el !== document.documentElement && !root.contains(el)) return;
		if (e.isComposing || e.keyCode === 229) return;
		if (e.key === "Escape" && pseudoFullscreen && !guideDialog.open && !e.metaKey && !e.ctrlKey && !e.altKey) {
			closeMenus();
			setPseudoFullscreen(false);
			return;
		}
		if (e.key === "Escape" && guideDialog.open && !e.metaKey && !e.ctrlKey && !e.altKey) {
			closeMenus();
			guideDialog.close();
			return;
		}
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		if (isEditableOrModalTarget(el)) return;
		if (e.repeat && ![
			"ArrowLeft",
			"ArrowRight",
			"[",
			"]"
		].includes(e.key)) return;
		if ([
			"ArrowLeft",
			"ArrowRight",
			"[",
			"]",
			"/",
			"?"
		].includes(e.key)) e.preventDefault();
		handleShortcutKey(e.key);
	}, { signal: listenerSignal });
	window.addEventListener("keyup", (e) => {
		if (e.key !== " " || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
		const el = e.target;
		if (el && el !== document.body && el !== document.documentElement && !root.contains(el)) return;
		if (isEditableOrModalTarget(el)) return;
		e.preventDefault();
		e.stopPropagation();
	}, {
		capture: true,
		signal: listenerSignal
	});
	buildLayers(query.cut);
	resizeStage();
	let startMs = query.chapter ? chapterTargetMs(query.chapter) ?? 0 : 0;
	if (query.startSec !== void 0) {
		const tMs = query.startSec * 1e3;
		if (query.chapter && Math.floor(tMs / 1e3) === Math.floor(startMs / 1e3)) startMs = Math.max(startMs, tMs);
		else startMs = tMs;
	}
	let initialMs = clamp(startMs, 0, manifest.duration_ms);
	if (activeCutIntervals.length > 0) initialMs = snapSourceTimeToCut(activeCutIntervals, initialMs).timeMs;
	elapsedMs = initialMs;
	renderFrame(elapsedMs, true);
	readyEmitted = true;
	emitParent("webvideo:ready", {
		status: "ready",
		elapsedMs: Math.round(elapsedMs),
		durationMs: manifest.duration_ms,
		chapterId: lastChapterId,
		cutId: activeCut?.id,
		lang: manifest.lang,
		playbackRate,
		muted
	});
	const initialChapter = companion.getActiveChapter();
	if (initialChapter) {
		const initChIdx = preparedTimeline.chaptersById.get(initialChapter.id)?.index ?? 0;
		emitParent("webvideo:chapter", {
			chapterId: initialChapter.id,
			index: getChapterIndex(initialChapter, initChIdx),
			title: initialChapter.title,
			startMs: initialChapter.start_ms
		});
	}
	if (query.autoplay) play();
	function destroy() {
		fullscreenEnterSeq++;
		clearPendingFullscreenEnter();
		clearFullscreenBusy();
		if (pseudoFullscreen) {
			pseudoFullscreen = false;
			emitParent("webvideo:fullscreen", { active: false });
		}
		root.classList.remove("wv-pseudo-fullscreen", "wv-stage-fullscreen");
		document.documentElement.classList.remove("wv-pseudo-fs");
		destroyed = true;
		playSessionId++;
		reloadSeq++;
		revisionId++;
		lifecycleAbort.abort();
		playing = false;
		waitingForAudio = false;
		cancelAnimationFrame(rafId);
		rafId = 0;
		if (resizeRafId !== void 0) {
			cancelAnimationFrame(resizeRafId);
			resizeRafId = void 0;
		}
		if (idleTimer !== void 0) {
			clearTimeout(idleTimer);
			idleTimer = void 0;
		}
		ro.disconnect();
		rootStage?.destroy();
		rootStage = void 0;
		loadedVttCues.clear();
		pendingVttLoads.clear();
	}
	return {
		replaceManifest,
		reload,
		getRevisionId: () => revisionId,
		getElapsedMs: () => elapsedMs,
		isPlaying: () => playing,
		seek,
		play,
		pause,
		destroy
	};
}
if (typeof document !== "undefined") {
	const root = document.getElementById("webvideo-root");
	if (root && !root.dataset.manualMount) mountWebVideoPlayer(root);
}
export { mountWebVideoPlayer };
