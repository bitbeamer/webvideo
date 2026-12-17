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
export function validateWebVideoManifest(value) {
    if (!value || typeof value !== 'object')
        return 'Manifest must be a JSON object';
    const candidate = value;
    if (candidate.version !== 1)
        return 'Manifest version must be 1';
    if (!Array.isArray(candidate.visuals))
        return 'Manifest visuals must be an array';
    if (!isFiniteNumber(candidate.duration_ms) || candidate.duration_ms <= 0) {
        return 'Manifest duration_ms must be a positive number';
    }
    const vp = candidate.viewport;
    if (!vp || typeof vp !== 'object' || !isFiniteNumber(vp.width) || !isFiniteNumber(vp.height) || vp.width <= 0 || vp.height <= 0) {
        return 'Manifest viewport requires positive width and height';
    }
    const byId = new Map();
    for (let i = 0; i < candidate.visuals.length; i++) {
        const item = candidate.visuals[i];
        if (!item || typeof item !== 'object')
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
            if (!item || typeof item !== 'object')
                return `Audio[${i}] must be an object`;
            const a = item;
            if (!isNonEmptyString(a.id))
                return `Audio[${i}] requires a non-empty string id`;
            if (audioIds.has(a.id))
                return `Duplicate audio id "${a.id}"`;
            audioIds.add(a.id);
            if (!isNonEmptyString(a.src))
                return `Audio "${a.id}" requires a non-empty src`;
            const intervalErr = validateInterval(`Audio "${a.id}"`, a.start_ms, a.end_ms);
            if (intervalErr)
                return intervalErr;
            if (!isFiniteNumber(a.duration_ms) || a.duration_ms <= 0)
                return `Audio "${a.id}" requires duration_ms > 0`;
        }
    }
    const chapterIds = new Set();
    if (candidate.chapters !== undefined) {
        if (!Array.isArray(candidate.chapters))
            return 'Manifest chapters must be an array';
        for (let i = 0; i < candidate.chapters.length; i++) {
            const item = candidate.chapters[i];
            if (!item || typeof item !== 'object')
                return `Chapter[${i}] must be an object`;
            const ch = item;
            if (!isNonEmptyString(ch.id))
                return `Chapter[${i}] requires a non-empty string id`;
            if (chapterIds.has(ch.id))
                return `Duplicate chapter id "${ch.id}"`;
            chapterIds.add(ch.id);
            const intervalErr = validateInterval(`Chapter "${ch.id}"`, ch.start_ms, ch.end_ms);
            if (intervalErr)
                return intervalErr;
        }
    }
    if (candidate.cuts !== undefined) {
        if (!Array.isArray(candidate.cuts))
            return 'Manifest cuts must be an array';
        const cutIds = new Set();
        for (let i = 0; i < candidate.cuts.length; i++) {
            const item = candidate.cuts[i];
            if (!item || typeof item !== 'object')
                return `Cut[${i}] must be an object`;
            const cut = item;
            if (!isNonEmptyString(cut.id))
                return `Cut[${i}] requires a non-empty string id`;
            if (cutIds.has(cut.id))
                return `Duplicate cut id "${cut.id}"`;
            cutIds.add(cut.id);
            if (!Array.isArray(cut.chapters) || cut.chapters.length === 0) {
                return `Cut "${cut.id}" requires a non-empty chapters array`;
            }
            for (const chId of cut.chapters) {
                if (!isNonEmptyString(chId) || !chapterIds.has(chId)) {
                    return `Cut "${cut.id}" references missing chapter "${String(chId)}"`;
                }
            }
        }
    }
    if (candidate.camera !== undefined) {
        if (!Array.isArray(candidate.camera))
            return 'Manifest camera must be an array';
        const cameraIds = new Set();
        for (let i = 0; i < candidate.camera.length; i++) {
            const item = candidate.camera[i];
            if (!item || typeof item !== 'object')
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
            if (!item || typeof item !== 'object')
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
            if (inter.visual !== undefined && (!isNonEmptyString(inter.visual) || !visualIds.has(inter.visual))) {
                return `Interaction "${inter.id}" references missing visual "${String(inter.visual)}"`;
            }
        }
    }
    return null;
}
export function isWebVideoManifest(value) {
    return validateWebVideoManifest(value) === null;
}
