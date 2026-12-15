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
