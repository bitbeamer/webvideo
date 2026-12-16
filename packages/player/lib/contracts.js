export const defaultViewport = { width: 1280, height: 720 };
export function isWebVideoManifest(value) {
    if (!value || typeof value !== 'object')
        return false;
    const candidate = value;
    if (candidate.version !== 1)
        return false;
    if (!Array.isArray(candidate.visuals))
        return false;
    if (typeof candidate.duration_ms !== 'number' || !(candidate.duration_ms > 0))
        return false;
    const vp = candidate.viewport;
    if (!vp || typeof vp.width !== 'number' || typeof vp.height !== 'number' || vp.width <= 0 || vp.height <= 0) {
        return false;
    }
    const byId = new Map();
    for (const item of candidate.visuals) {
        if (!item || typeof item !== 'object')
            return false;
        const v = item;
        if (typeof v.id === 'string') {
            byId.set(v.id, {
                space: typeof v.space === 'string' ? v.space : 'stage',
                parent: typeof v.parent === 'string' ? v.parent : undefined,
            });
        }
    }
    for (const [id, info] of byId) {
        if (!info.parent)
            continue;
        const visited = new Set([id]);
        let curId = info.parent;
        while (curId) {
            if (visited.has(curId))
                return false;
            visited.add(curId);
            const parentInfo = byId.get(curId);
            if (!parentInfo)
                break;
            if (parentInfo.space !== info.space)
                return false;
            curId = parentInfo.parent;
        }
    }
    return true;
}
