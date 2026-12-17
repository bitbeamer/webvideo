import type { Viewport } from './contracts.js';
export interface PlayerHtmlOptions {
    playerScriptUrl?: string;
    bundleUrl?: string;
    proxyOrigin?: string;
    watchUrl?: string;
    watchRevision?: number;
    description?: string;
    canonicalUrl?: string;
    posterUrl?: string;
    lang?: string;
    offline?: boolean;
}
export declare function buildWebVideoPlayerHtml(title: string, viewport: Viewport, options?: PlayerHtmlOptions): string;
