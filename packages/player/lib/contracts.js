export const defaultViewport = { width: 1280, height: 720 };
function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
}
function isNonEmptyString(value) {
    return typeof value === 'string' && value.length > 0;
}
function isNormalizedBox(value) {
    if (!value || typeof value !== 'object')
        return false;
    const b = value;
    return isFiniteNumber(b.x) && isFiniteNumber(b.y)
        && isFiniteNumber(b.width) && b.width > 0
        && isFiniteNumber(b.height) && b.height > 0;
}
function isValidEffectTarget(value) {
    if (!value || typeof value !== 'object')
        return false;
    const t = value;
    const hasSelector = isNonEmptyString(t.selector);
    const hasText = isNonEmptyString(t.text);
    const hasBox = t.box !== undefined;
    const hasBoxes = t.boxes !== undefined;
    if (hasBox && !isNormalizedBox(t.box))
        return false;
    if (hasBoxes && (!Array.isArray(t.boxes) || t.boxes.length === 0 || !t.boxes.every(isNormalizedBox)))
        return false;
    if (t.selector !== undefined && !hasSelector)
        return false;
    if (t.text !== undefined && !hasText)
        return false;
    if (t.occurrence !== undefined && (!isFiniteNumber(t.occurrence) || t.occurrence < 0))
        return false;
    return hasSelector || hasText || hasBox || hasBoxes;
}
function isValidEffectEndpoint(value) {
    if (!value || typeof value !== 'object')
        return false;
    const ep = value;
    if ('x' in ep || 'y' in ep) {
        return isFiniteNumber(ep.x) && isFiniteNumber(ep.y);
    }
    return 'target' in ep && isValidEffectTarget(ep.target);
}
function isValidEffectPoint(value) {
    if (!isValidEffectEndpoint(value))
        return false;
    const pt = value;
    if (pt.dwell_ms !== undefined && (!isFiniteNumber(pt.dwell_ms) || pt.dwell_ms < 0))
        return false;
    return true;
}
function validateInterval(label, start, end) {
    if (!isFiniteNumber(start) || start < 0)
        return `${label} has an invalid start_ms`;
    if (!isFiniteNumber(end) || end <= start)
        return `${label} must have end_ms > start_ms`;
    return null;
}
function validateSegments(label, segments) {
    if (segments === undefined)
        return null;
    if (!Array.isArray(segments))
        return `${label} segments must be an array`;
    for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (!seg || typeof seg !== 'object')
            return `${label} segment[${i}] must be an object`;
        const s = seg;
        const err = validateInterval(`${label} segment[${i}]`, s.start_ms, s.end_ms);
        if (err)
            return err;
    }
    return null;
}
function validateEffect(eff, index, visualIds, effectIds) {
    if (!eff || typeof eff !== 'object')
        return `Effect[${index}] must be an object`;
    const e = eff;
    if (!isNonEmptyString(e.id))
        return `Effect[${index}] requires a non-empty string id`;
    if (effectIds.has(e.id))
        return `Duplicate effect id "${e.id}"`;
    effectIds.add(e.id);
    const label = `Effect "${e.id}"`;
    const intervalErr = validateInterval(label, e.start_ms, e.end_ms);
    if (intervalErr)
        return intervalErr;
    if (e.visual !== undefined) {
        if (!isNonEmptyString(e.visual) || !visualIds.has(e.visual)) {
            return `${label} references missing visual "${String(e.visual)}"`;
        }
    }
    switch (e.kind) {
        case 'highlight':
            if (!isValidEffectTarget(e.target))
                return `${label} (highlight) requires a valid target`;
            if (!isNonEmptyString(e.color))
                return `${label} (highlight) requires a color`;
            if (!isFiniteNumber(e.opacity) || e.opacity < 0 || e.opacity > 1)
                return `${label} (highlight) requires opacity in [0, 1]`;
            return null;
        case 'underline':
            if (!isValidEffectTarget(e.target))
                return `${label} (underline) requires a valid target`;
            if (!isNonEmptyString(e.color))
                return `${label} (underline) requires a color`;
            if (!isFiniteNumber(e.opacity) || e.opacity < 0 || e.opacity > 1)
                return `${label} (underline) requires opacity in [0, 1]`;
            if (!isFiniteNumber(e.width) || e.width <= 0)
                return `${label} (underline) requires width > 0`;
            return null;
        case 'spotlight':
            if (!Array.isArray(e.targets) || e.targets.length === 0 || !e.targets.every(isValidEffectTarget)) {
                return `${label} (spotlight) requires a non-empty targets array`;
            }
            if (!isFiniteNumber(e.opacity) || e.opacity < 0 || e.opacity > 1)
                return `${label} (spotlight) requires opacity in [0, 1]`;
            return null;
        case 'laser':
            if (!Array.isArray(e.points) || e.points.length === 0 || !e.points.every(isValidEffectPoint)) {
                return `${label} (laser) requires a non-empty points array`;
            }
            if (!isNonEmptyString(e.color))
                return `${label} (laser) requires a color`;
            if (!isFiniteNumber(e.opacity) || e.opacity < 0 || e.opacity > 1)
                return `${label} (laser) requires opacity in [0, 1]`;
            if (!isFiniteNumber(e.radius) || e.radius <= 0)
                return `${label} (laser) requires radius > 0`;
            return null;
        case 'arrow':
            if (!isValidEffectEndpoint(e.from))
                return `${label} (arrow) requires a valid from endpoint`;
            if (!isValidEffectEndpoint(e.to))
                return `${label} (arrow) requires a valid to endpoint`;
            if (!isNonEmptyString(e.color))
                return `${label} (arrow) requires a color`;
            if (!isFiniteNumber(e.opacity) || e.opacity < 0 || e.opacity > 1)
                return `${label} (arrow) requires opacity in [0, 1]`;
            if (!isFiniteNumber(e.width) || e.width <= 0)
                return `${label} (arrow) requires width > 0`;
            return null;
        case 'stamp':
            if (!isValidEffectTarget(e.target))
                return `${label} (stamp) requires a valid target`;
            if (!isNonEmptyString(e.color))
                return `${label} (stamp) requires a color`;
            return null;
        case 'cursor':
            if (!Array.isArray(e.samples) || e.samples.length === 0) {
                return `${label} (cursor) requires a non-empty samples array`;
            }
            for (let i = 0; i < e.samples.length; i++) {
                const s = e.samples[i];
                if (!s || typeof s !== 'object' || !isFiniteNumber(s.at_ms) || !isFiniteNumber(s.x) || !isFiniteNumber(s.y)) {
                    return `${label} (cursor) sample[${i}] requires numeric at_ms, x, y`;
                }
            }
            if (e.clicks !== undefined) {
                if (!Array.isArray(e.clicks))
                    return `${label} (cursor) clicks must be an array`;
                for (let i = 0; i < e.clicks.length; i++) {
                    const c = e.clicks[i];
                    if (!c || typeof c !== 'object' || !isFiniteNumber(c.at_ms) || !isFiniteNumber(c.x) || !isFiniteNumber(c.y)) {
                        return `${label} (cursor) click[${i}] requires numeric at_ms, x, y`;
                    }
                }
            }
            return null;
        default:
            return `${label} has unsupported kind "${String(e.kind)}"`;
    }
}
const VALID_VISUAL_KINDS = new Set(['html', 'svg', 'image', 'video', 'webvideo']);
const VALID_INTERACTION_KINDS = new Set(['cta', 'hotspot', 'choice']);
const VALID_AUDIO_KINDS = new Set(['speech', 'sfx', 'music']);
const VALID_COMPANION_TABS = new Set(['all', 'chapters', 'code', 'links']);
const VALID_TRANSITION_KINDS = new Set([
    'fade',
    'scale',
    'slide-up',
    'slide-down',
    'slide-left',
    'slide-right',
    'wipe-right',
    'wipe-left',
    'wipe-down',
    'wipe-up',
    'blur',
]);
function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
function validateMeta(label, value) {
    if (value === undefined)
        return null;
    if (!isPlainObject(value))
        return `${label} meta must be an object`;
    return null;
}
function validateTransition(label, value) {
    if (value === undefined)
        return null;
    if (!isPlainObject(value))
        return `${label} must be an object`;
    if ('type' in value && value.type !== undefined) {
        return `${label} must use "kind" instead of "type"`;
    }
    if (!isNonEmptyString(value.kind) || !VALID_TRANSITION_KINDS.has(value.kind)) {
        return `${label} has unsupported kind "${String(value.kind)}"`;
    }
    if (!isFiniteNumber(value.duration_ms) || value.duration_ms < 0) {
        return `${label} requires duration_ms >= 0`;
    }
    return null;
}
function validateAction(label, value, chapterIds, snippetIds, linkIds) {
    if (!isPlainObject(value))
        return `${label} action must be an object`;
    if ('type' in value && value.type !== undefined) {
        return `${label} action must use "kind" instead of "type"`;
    }
    const kind = value.kind;
    const hasChapter = value.chapter !== undefined;
    const hasAtMs = value.at_ms !== undefined;
    const hasSnippet = value.snippet !== undefined;
    const hasLink = value.link !== undefined;
    const hasTab = value.tab !== undefined;
    const hasPlayback = value.playback !== undefined;
    const hasUrl = value.url !== undefined;
    switch (kind) {
        case 'resume':
            if (hasChapter || hasAtMs || hasSnippet || hasLink || hasTab || hasPlayback || hasUrl) {
                return `${label} resume action must not specify any target fields`;
            }
            return null;
        case 'link':
            if (hasChapter || hasAtMs || hasSnippet || hasLink || hasTab || hasPlayback) {
                return `${label} link action must only specify url`;
            }
            if (!isNonEmptyString(value.url)) {
                return `${label} link action requires a non-empty url`;
            }
            return null;
        case 'seek': {
            if (hasSnippet || hasLink || hasTab || hasPlayback || hasUrl) {
                return `${label} seek action may only specify chapter or at_ms`;
            }
            const targetCount = (hasChapter ? 1 : 0) + (hasAtMs ? 1 : 0);
            if (targetCount !== 1) {
                return `${label} seek action must specify exactly one of chapter or at_ms`;
            }
            if (hasChapter) {
                if (!isNonEmptyString(value.chapter) || !chapterIds.has(value.chapter)) {
                    return `${label} seek action references missing chapter "${String(value.chapter)}"`;
                }
            }
            else if (!isFiniteNumber(value.at_ms) || value.at_ms < 0) {
                return `${label} seek action requires at_ms >= 0`;
            }
            return null;
        }
        case 'reveal': {
            if (hasChapter || hasAtMs || hasUrl) {
                return `${label} reveal action may only specify snippet, link, or tab`;
            }
            const targetCount = (hasSnippet ? 1 : 0) + (hasLink ? 1 : 0) + (hasTab ? 1 : 0);
            if (targetCount !== 1) {
                return `${label} reveal action must specify exactly one of snippet, link, or tab`;
            }
            if (hasSnippet) {
                if (!isNonEmptyString(value.snippet) || !snippetIds.has(value.snippet)) {
                    return `${label} reveal action references missing snippet "${String(value.snippet)}"`;
                }
            }
            else if (hasLink) {
                if (!isNonEmptyString(value.link) || !linkIds.has(value.link)) {
                    return `${label} reveal action references missing link "${String(value.link)}"`;
                }
            }
            else if (!isNonEmptyString(value.tab) || !VALID_COMPANION_TABS.has(value.tab)) {
                return `${label} reveal action has invalid tab "${String(value.tab)}"`;
            }
            if (hasPlayback && value.playback !== 'pause') {
                return `${label} reveal action playback must be "pause"`;
            }
            return null;
        }
        default:
            return `${label} action has unsupported kind "${String(kind)}"`;
    }
}
export function validateWebVideoManifest(value) {
    if (!isPlainObject(value))
        return 'Manifest must be a JSON object';
    const candidate = value;
    if (candidate.version !== 1)
        return 'Manifest version must be 1';
    if ('soundtrack' in candidate && candidate.soundtrack !== undefined) {
        return 'Manifest soundtrack is not supported; use audio[] with kind "music"';
    }
    const rootMetaErr = validateMeta('Manifest', candidate.meta);
    if (rootMetaErr)
        return rootMetaErr;
    if (!Array.isArray(candidate.visuals))
        return 'Manifest visuals must be an array';
    if (!isFiniteNumber(candidate.duration_ms) || candidate.duration_ms <= 0) {
        return 'Manifest duration_ms must be a positive number';
    }
    const durationMs = candidate.duration_ms;
    const vp = candidate.viewport;
    if (!vp || typeof vp !== 'object' || !isFiniteNumber(vp.width) || !isFiniteNumber(vp.height) || vp.width <= 0 || vp.height <= 0) {
        return 'Manifest viewport requires positive width and height';
    }
    const byId = new Map();
    for (let i = 0; i < candidate.visuals.length; i++) {
        const item = candidate.visuals[i];
        if (!isPlainObject(item))
            return `Visual[${i}] must be an object`;
        const v = item;
        if (!isNonEmptyString(v.id))
            return `Visual[${i}] requires a non-empty string id`;
        if (byId.has(v.id))
            return `Duplicate visual id "${v.id}"`;
        if (!isNonEmptyString(v.kind) || !VALID_VISUAL_KINDS.has(v.kind)) {
            return `Visual "${v.id}" has unsupported kind "${String(v.kind)}"`;
        }
        const intervalErr = validateInterval(`Visual "${v.id}"`, v.start_ms, v.end_ms);
        if (intervalErr)
            return intervalErr;
        const enterErr = validateTransition(`Visual "${v.id}" enter`, v.enter);
        if (enterErr)
            return enterErr;
        const exitErr = validateTransition(`Visual "${v.id}" exit`, v.exit);
        if (exitErr)
            return exitErr;
        const metaErr = validateMeta(`Visual "${v.id}"`, v.meta);
        if (metaErr)
            return metaErr;
        if (v.kind === 'webvideo' && 'soundtrack' in v && v.soundtrack !== undefined) {
            return `Visual "${v.id}" must use "music" instead of "soundtrack"`;
        }
        if (v.kind === 'video' || v.kind === 'webvideo') {
            const segErr = validateSegments(`Visual "${v.id}"`, v.segments);
            if (segErr)
                return segErr;
        }
        if (v.kind === 'html' && v.media !== undefined) {
            if (!Array.isArray(v.media))
                return `Visual "${v.id}" media must be an array`;
            for (let m = 0; m < v.media.length; m++) {
                const track = v.media[m];
                if (!track || typeof track !== 'object')
                    return `Visual "${v.id}" media[${m}] must be an object`;
                const segErr = validateSegments(`Visual "${v.id}" media[${m}]`, track.segments);
                if (segErr)
                    return segErr;
            }
        }
        byId.set(v.id, {
            space: typeof v.space === 'string' ? v.space : 'stage',
            parent: typeof v.parent === 'string' ? v.parent : undefined,
        });
    }
    const visualIds = new Set(byId.keys());
    for (const [id, info] of byId) {
        if (!info.parent)
            continue;
        const visited = new Set([id]);
        let curId = info.parent;
        while (curId) {
            if (visited.has(curId))
                return `Visual parent cycle detected involving "${id}"`;
            visited.add(curId);
            const parentInfo = byId.get(curId);
            if (!parentInfo)
                return `Visual "${id}" references missing parent "${curId}"`;
            if (parentInfo.space !== info.space) {
                return `Visual "${id}" cannot parent to "${curId}" across different coordinate spaces`;
            }
            curId = parentInfo.parent;
        }
    }
    if (candidate.audio !== undefined) {
        if (!Array.isArray(candidate.audio))
            return 'Manifest audio must be an array';
        const audioIds = new Set();
        for (let i = 0; i < candidate.audio.length; i++) {
            const item = candidate.audio[i];
            if (!isPlainObject(item))
                return `Audio[${i}] must be an object`;
            const a = item;
            if (!isNonEmptyString(a.id))
                return `Audio[${i}] requires a non-empty string id`;
            if (audioIds.has(a.id))
                return `Duplicate audio id "${a.id}"`;
            audioIds.add(a.id);
            if (!isNonEmptyString(a.src))
                return `Audio "${a.id}" requires a non-empty src`;
            const kind = a.kind === undefined ? 'speech' : a.kind;
            if (!isNonEmptyString(kind) || !VALID_AUDIO_KINDS.has(kind)) {
                return `Audio "${a.id}" has unsupported kind "${String(a.kind)}"`;
            }
            if (!isFiniteNumber(a.duration_ms) || a.duration_ms <= 0)
                return `Audio "${a.id}" requires duration_ms > 0`;
            if (a.loop !== undefined && typeof a.loop !== 'boolean') {
                return `Audio "${a.id}" loop must be a boolean`;
            }
            if (a.trim_start_ms !== undefined && (!isFiniteNumber(a.trim_start_ms) || a.trim_start_ms < 0)) {
                return `Audio "${a.id}" trim_start_ms must be >= 0`;
            }
            if (a.volume !== undefined && (!isFiniteNumber(a.volume) || a.volume < 0 || a.volume > 2)) {
                return `Audio "${a.id}" volume must be in [0, 2]`;
            }
            if (a.fade_in_ms !== undefined && (!isFiniteNumber(a.fade_in_ms) || a.fade_in_ms < 0)) {
                return `Audio "${a.id}" fade_in_ms must be >= 0`;
            }
            if (a.fade_out_ms !== undefined && (!isFiniteNumber(a.fade_out_ms) || a.fade_out_ms < 0)) {
                return `Audio "${a.id}" fade_out_ms must be >= 0`;
            }
            if (a.pan !== undefined && (!isFiniteNumber(a.pan) || a.pan < -1 || a.pan > 1)) {
                return `Audio "${a.id}" pan must be in [-1, 1]`;
            }
            if (a.gain !== undefined) {
                if (!Array.isArray(a.gain) || a.gain.length === 0) {
                    return `Audio "${a.id}" gain must be a non-empty array`;
                }
                for (let g = 0; g < a.gain.length; g++) {
                    const kf = a.gain[g];
                    if (!isPlainObject(kf) || !isFiniteNumber(kf.at_ms) || kf.at_ms < 0 || !isFiniteNumber(kf.value) || kf.value < 0 || kf.value > 2) {
                        return `Audio "${a.id}" gain[${g}] requires at_ms >= 0 and value in [0, 2]`;
                    }
                }
            }
            if (kind === 'music') {
                const startMs = a.start_ms === undefined ? 0 : a.start_ms;
                const endMs = a.end_ms === undefined ? durationMs : a.end_ms;
                const intervalErr = validateInterval(`Audio "${a.id}"`, startMs, endMs);
                if (intervalErr)
                    return intervalErr;
                if (endMs > durationMs) {
                    return `Audio "${a.id}" end_ms cannot exceed manifest duration_ms`;
                }
                if (a.speaker !== undefined) {
                    return `Audio "${a.id}" speaker is not valid on kind "music"`;
                }
                if (a.text !== undefined) {
                    return `Audio "${a.id}" text is not valid on kind "music"`;
                }
                if (a.continue_on_pause !== undefined && typeof a.continue_on_pause !== 'boolean') {
                    return `Audio "${a.id}" continue_on_pause must be a boolean`;
                }
                if (a.ducking !== undefined) {
                    if (!isPlainObject(a.ducking))
                        return `Audio "${a.id}" ducking must be an object`;
                    if (!isFiniteNumber(a.ducking.gain) || a.ducking.gain < 0 || a.ducking.gain > 1) {
                        return `Audio "${a.id}" ducking.gain must be in [0, 1]`;
                    }
                    if (a.ducking.attack_ms !== undefined && (!isFiniteNumber(a.ducking.attack_ms) || a.ducking.attack_ms < 0)) {
                        return `Audio "${a.id}" ducking.attack_ms must be >= 0`;
                    }
                    if (a.ducking.release_ms !== undefined && (!isFiniteNumber(a.ducking.release_ms) || a.ducking.release_ms < 0)) {
                        return `Audio "${a.id}" ducking.release_ms must be >= 0`;
                    }
                }
            }
            else {
                const intervalErr = validateInterval(`Audio "${a.id}"`, a.start_ms, a.end_ms);
                if (intervalErr)
                    return intervalErr;
                if (a.ducking !== undefined) {
                    return `Audio "${a.id}" ducking is only valid on kind "music"`;
                }
                if (a.continue_on_pause !== undefined) {
                    return `Audio "${a.id}" continue_on_pause is only valid on kind "music"`;
                }
            }
        }
    }
    const chapterMap = new Map();
    const snippetIds = new Set();
    const linkIds = new Set();
    if (candidate.chapters !== undefined) {
        if (!Array.isArray(candidate.chapters))
            return 'Manifest chapters must be an array';
        for (let i = 0; i < candidate.chapters.length; i++) {
            const item = candidate.chapters[i];
            if (!isPlainObject(item))
                return `Chapter[${i}] must be an object`;
            const ch = item;
            if (!isNonEmptyString(ch.id))
                return `Chapter[${i}] requires a non-empty string id`;
            if (chapterMap.has(ch.id))
                return `Duplicate chapter id "${ch.id}"`;
            if (ch.index !== undefined && (!Number.isInteger(ch.index) || ch.index < 0)) {
                return `Chapter "${ch.id}" index must be an integer >= 0`;
            }
            const intervalErr = validateInterval(`Chapter "${ch.id}"`, ch.start_ms, ch.end_ms);
            if (intervalErr)
                return intervalErr;
            if (ch.end_ms > durationMs) {
                return `Chapter "${ch.id}" end_ms cannot exceed manifest duration_ms`;
            }
            const metaErr = validateMeta(`Chapter "${ch.id}"`, ch.meta);
            if (metaErr)
                return metaErr;
            chapterMap.set(ch.id, { startMs: ch.start_ms, endMs: ch.end_ms });
            if (ch.snippets !== undefined) {
                if (!Array.isArray(ch.snippets))
                    return `Chapter "${ch.id}" snippets must be an array`;
                for (let s = 0; s < ch.snippets.length; s++) {
                    const snip = ch.snippets[s];
                    if (!isPlainObject(snip))
                        return `Chapter "${ch.id}" snippet[${s}] must be an object`;
                    if (snip.id !== undefined) {
                        if (!isNonEmptyString(snip.id))
                            return `Chapter "${ch.id}" snippet[${s}] id must be a non-empty string`;
                        if (snippetIds.has(snip.id))
                            return `Duplicate snippet id "${snip.id}"`;
                        snippetIds.add(snip.id);
                    }
                }
            }
            if (ch.links !== undefined) {
                if (!Array.isArray(ch.links))
                    return `Chapter "${ch.id}" links must be an array`;
                for (let l = 0; l < ch.links.length; l++) {
                    const link = ch.links[l];
                    if (!isPlainObject(link))
                        return `Chapter "${ch.id}" link[${l}] must be an object`;
                    if (link.id !== undefined) {
                        if (!isNonEmptyString(link.id))
                            return `Chapter "${ch.id}" link[${l}] id must be a non-empty string`;
                        if (linkIds.has(link.id))
                            return `Duplicate link id "${link.id}"`;
                        linkIds.add(link.id);
                    }
                }
            }
        }
    }
    const chapterIds = new Set(chapterMap.keys());
    if (candidate.cuts !== undefined) {
        if (!Array.isArray(candidate.cuts))
            return 'Manifest cuts must be an array';
        const cutIds = new Set();
        for (let i = 0; i < candidate.cuts.length; i++) {
            const item = candidate.cuts[i];
            if (!isPlainObject(item))
                return `Cut[${i}] must be an object`;
            const cut = item;
            if (!isNonEmptyString(cut.id))
                return `Cut[${i}] requires a non-empty string id`;
            if (cutIds.has(cut.id))
                return `Duplicate cut id "${cut.id}"`;
            cutIds.add(cut.id);
            if ('chapters' in cut && cut.chapters !== undefined) {
                return `Cut "${cut.id}" must use "segments" instead of "chapters"`;
            }
            if (!Array.isArray(cut.segments) || cut.segments.length === 0) {
                return `Cut "${cut.id}" requires a non-empty segments array`;
            }
            let prevEndMs;
            for (let s = 0; s < cut.segments.length; s++) {
                const seg = cut.segments[s];
                if (!isPlainObject(seg))
                    return `Cut "${cut.id}" segment[${s}] must be an object`;
                const hasChapter = seg.chapter !== undefined;
                const hasStart = seg.start_ms !== undefined;
                const hasEnd = seg.end_ms !== undefined;
                let startMs;
                let endMs;
                if (hasChapter && !hasStart && !hasEnd) {
                    if (!isNonEmptyString(seg.chapter) || !chapterMap.has(seg.chapter)) {
                        return `Cut "${cut.id}" segment[${s}] references missing chapter "${String(seg.chapter)}"`;
                    }
                    const ch = chapterMap.get(seg.chapter);
                    startMs = ch.startMs;
                    endMs = ch.endMs;
                    if (endMs > durationMs) {
                        return `Cut "${cut.id}" segment[${s}] end_ms cannot exceed manifest duration_ms`;
                    }
                }
                else if (!hasChapter && hasStart && hasEnd) {
                    const segErr = validateInterval(`Cut "${cut.id}" segment[${s}]`, seg.start_ms, seg.end_ms);
                    if (segErr)
                        return segErr;
                    startMs = seg.start_ms;
                    endMs = seg.end_ms;
                    if (endMs > durationMs) {
                        return `Cut "${cut.id}" segment[${s}] end_ms cannot exceed manifest duration_ms`;
                    }
                }
                else {
                    return `Cut "${cut.id}" segment[${s}] must specify either chapter or both start_ms and end_ms`;
                }
                if (prevEndMs !== undefined && startMs < prevEndMs) {
                    return `Cut "${cut.id}" segment[${s}] must be strictly chronological and non-overlapping`;
                }
                prevEndMs = endMs;
            }
        }
    }
    if (candidate.camera !== undefined) {
        if (!Array.isArray(candidate.camera))
            return 'Manifest camera must be an array';
        const cameraIds = new Set();
        for (let i = 0; i < candidate.camera.length; i++) {
            const item = candidate.camera[i];
            if (!isPlainObject(item))
                return `Camera[${i}] must be an object`;
            const cam = item;
            if (!isNonEmptyString(cam.id))
                return `Camera[${i}] requires a non-empty string id`;
            if (cameraIds.has(cam.id))
                return `Duplicate camera id "${cam.id}"`;
            cameraIds.add(cam.id);
            const intervalErr = validateInterval(`Camera "${cam.id}"`, cam.start_ms, cam.end_ms);
            if (intervalErr)
                return intervalErr;
            if (cam.visual !== undefined && (!isNonEmptyString(cam.visual) || !visualIds.has(cam.visual))) {
                return `Camera "${cam.id}" references missing visual "${String(cam.visual)}"`;
            }
        }
    }
    if (candidate.effects !== undefined) {
        if (!Array.isArray(candidate.effects))
            return 'Manifest effects must be an array';
        const effectIds = new Set();
        for (let i = 0; i < candidate.effects.length; i++) {
            const err = validateEffect(candidate.effects[i], i, visualIds, effectIds);
            if (err)
                return err;
        }
    }
    if (candidate.interactions !== undefined) {
        if (!Array.isArray(candidate.interactions))
            return 'Manifest interactions must be an array';
        const interIds = new Set();
        for (let i = 0; i < candidate.interactions.length; i++) {
            const item = candidate.interactions[i];
            if (!isPlainObject(item))
                return `Interaction[${i}] must be an object`;
            const inter = item;
            if (!isNonEmptyString(inter.id))
                return `Interaction[${i}] requires a non-empty string id`;
            if (interIds.has(inter.id))
                return `Duplicate interaction id "${inter.id}"`;
            interIds.add(inter.id);
            if (!isNonEmptyString(inter.kind) || !VALID_INTERACTION_KINDS.has(inter.kind)) {
                return `Interaction "${inter.id}" has unsupported kind "${String(inter.kind)}"`;
            }
            const intervalErr = validateInterval(`Interaction "${inter.id}"`, inter.start_ms, inter.end_ms);
            if (intervalErr)
                return intervalErr;
            const metaErr = validateMeta(`Interaction "${inter.id}"`, inter.meta);
            if (metaErr)
                return metaErr;
            if (inter.visual !== undefined && (!isNonEmptyString(inter.visual) || !visualIds.has(inter.visual))) {
                return `Interaction "${inter.id}" references missing visual "${String(inter.visual)}"`;
            }
            if ('target' in inter && inter.target !== undefined) {
                return `Interaction "${inter.id}" must use point or visual instead of target`;
            }
            if (inter.point !== undefined) {
                if (!isPlainObject(inter.point)
                    || !isFiniteNumber(inter.point.x)
                    || !isFiniteNumber(inter.point.y)
                    || inter.point.x < -1
                    || inter.point.x > 2
                    || inter.point.y < -1
                    || inter.point.y > 2) {
                    return `Interaction "${inter.id}" has invalid point coordinates`;
                }
            }
            const hasSelector = inter.selector !== undefined;
            const hasText = inter.text !== undefined;
            const hasOccurrence = inter.occurrence !== undefined;
            if (inter.kind !== 'hotspot') {
                if (hasSelector || hasText || hasOccurrence) {
                    return `Interaction "${inter.id}" (${inter.kind}) must not specify selector, text, or occurrence`;
                }
            }
            else {
                if (hasSelector && !isNonEmptyString(inter.selector)) {
                    return `Interaction "${inter.id}" selector must be a non-empty string`;
                }
                if (hasText && !isNonEmptyString(inter.text)) {
                    return `Interaction "${inter.id}" text must be a non-empty string`;
                }
                if (hasOccurrence && (!isFiniteNumber(inter.occurrence) || !Number.isInteger(inter.occurrence) || inter.occurrence < 0)) {
                    return `Interaction "${inter.id}" occurrence must be a non-negative integer`;
                }
                if (hasOccurrence && !hasSelector && !hasText) {
                    return `Interaction "${inter.id}" occurrence requires selector or text`;
                }
                if (hasSelector || hasText) {
                    if (inter.visual === undefined) {
                        return `Interaction "${inter.id}" selector/text requires visual`;
                    }
                    if (inter.point !== undefined) {
                        return `Interaction "${inter.id}" must not combine point with selector/text`;
                    }
                }
            }
            if (inter.kind === 'choice') {
                if (inter.action !== undefined) {
                    return `Interaction "${inter.id}" (choice) must not specify a top-level action`;
                }
                if (!Array.isArray(inter.choices) || inter.choices.length === 0) {
                    return `Interaction "${inter.id}" (choice) requires a non-empty choices array`;
                }
                const choiceIds = new Set();
                for (let c = 0; c < inter.choices.length; c++) {
                    const choice = inter.choices[c];
                    if (!isPlainObject(choice))
                        return `Interaction "${inter.id}" choice[${c}] must be an object`;
                    if (!isNonEmptyString(choice.label))
                        return `Interaction "${inter.id}" choice[${c}] requires a non-empty label`;
                    if (choice.id !== undefined) {
                        if (!isNonEmptyString(choice.id))
                            return `Interaction "${inter.id}" choice[${c}] id must be a non-empty string`;
                        if (choiceIds.has(choice.id))
                            return `Interaction "${inter.id}" has duplicate choice id "${choice.id}"`;
                        choiceIds.add(choice.id);
                    }
                    if (choice.chapter !== undefined || choice.at_ms !== undefined || choice.url !== undefined) {
                        return `Interaction "${inter.id}" choice[${c}] must use action instead of flat chapter/at_ms/url`;
                    }
                    const actionErr = validateAction(`Interaction "${inter.id}" choice[${c}]`, choice.action, chapterIds, snippetIds, linkIds);
                    if (actionErr)
                        return actionErr;
                }
            }
            else {
                if (inter.choices !== undefined) {
                    return `Interaction "${inter.id}" (${inter.kind}) must not specify choices`;
                }
                if (inter.action === undefined) {
                    return `Interaction "${inter.id}" (${inter.kind}) requires an action`;
                }
                const actionErr = validateAction(`Interaction "${inter.id}"`, inter.action, chapterIds, snippetIds, linkIds);
                if (actionErr)
                    return actionErr;
            }
        }
    }
    return null;
}
export function isWebVideoManifest(value) {
    return validateWebVideoManifest(value) === null;
}
