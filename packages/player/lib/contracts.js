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
    return true;
}
