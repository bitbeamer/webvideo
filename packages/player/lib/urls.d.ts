export declare function isWebVideoManifestFilename(name: string): boolean;
/**
 * Normalizes any WebVideo target URL (directory, index.html, webvideo.json,
 * or localized webvideo.<lang>.json) into its canonical sibling page URL and
 * manifest URL.
 */
export declare function webVideoUrls(target: URL): {
    page: URL;
    manifest: URL;
};
export interface PlaybackQueryOptions {
    chapter?: string;
    startSec?: number;
    lang?: string;
    cut?: string;
    panel?: 'open' | 'closed';
    tab?: 'all' | 'chapters' | 'code' | 'links';
    captions?: boolean;
    autoplay?: boolean;
    muted?: boolean;
    loop?: boolean;
    rate?: number;
    volume?: number;
    theme?: 'dark' | 'light';
    accent?: string;
    background?: string;
    controls?: 'visible' | 'hidden';
    embed?: boolean;
    url?: string;
}
export declare function parsePlaybackQuery(search: string): PlaybackQueryOptions;
export declare function normalizeHexColor(value: string | undefined): string | undefined;
/**
 * Resolves a manifest, locale, nested WebVideo, or media reference against `base`
 * and allows only `http:` and `https:` URLs.
 */
export declare function resolveHttpUrl(raw: string, base: URL): URL | undefined;
/**
 * Resolves a `kind: "html"` view URL against the declaring manifest URL and
 * requires it to stay on that manifest's own HTTP(S) origin (or an optional
 * proxy-declared upstream origin when previewing a remote bundle through a
 * local CLI proxy).
 */
export declare function resolveSameOriginHtmlUrl(raw: string, manifestUrl: URL, extraAllowedOrigin?: string): URL | undefined;
