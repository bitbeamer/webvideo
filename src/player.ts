import type {
  EffectTarget,
  HtmlVisual,
  ImageVisual,
  NormalizedBox,
  SvgVisual,
  VideoVisual,
  WebVideoAudioClip,
  WebVideoCaptionTrack,
  WebVideoCut,
  WebVideoEffect,
  WebVideoInteraction,
  WebVideoManifest,
  WebVideoMeasuredGeometry,
  WebVideoStepMediaSync,
  WebVideoVisual,
} from './contracts.js';
import { isWebVideoManifest } from './contracts.js';
import {
  clamp,
  evaluateAudioClipGain,
  evaluateAudioClipPan,
  evaluateCamera,
  evaluateSoundtrackGain,
  evaluateVideoSegmentTime,
  evaluateVisualState,
  formatMaskCss,
  FULL_STAGE_BOX,
  nextCutTimestamp,
  resolveCutIntervals,
  validateVisualParentGraph,
  type CutInterval,
} from './motion.js';
import { paintWebVideoEffects, type GeometryResolver } from './effects.js';
import { companionCss, copyText, formatTimeMs, mountCompanionPanel, mountScrubber, type CompanionController, type CompanionTab, type ScrubberController } from './companion.js';
import { normalizeHexColor, parsePlaybackQuery } from './urls.js';

const ICONS = {
  play: 'M6 4l13 8-13 8z',
  pause: 'M8 5v14M16 5v14',
  prev: 'M5 5v14M19 5L8 12l11 7z',
  next: 'M19 5v14M5 5l11 7-11 7z',
  sound: 'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14',
  muted: 'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6',
  music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-2-2.83M21 16a3 3 0 1 1-2-2.83',
  cc: 'M2 5h20v14H2zM10 10H7v4h3m7-4h-3v4h3',
  panel: 'M3 4h18v16H3zM14 4v16M17 8h1m-1 4h1',
  full: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  stageFull: 'M3 7V4h3m12 0h3v3m0 10v3h-3M6 20H3v-3M7 8h10v8H7z',
  exitFull: 'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5',
  share: 'M4 13v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6M16 6l-4-4-4 4M12 2v13',
  settings: 'M4 7h6m4 0h6M4 17h10m4 0h2M10 5h4v4h-4zM14 15h4v4h-4z',
};

function iconSvg(name: keyof typeof ICONS): string {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="${ICONS[name]}"/></svg>`;
}

const playerCss = `
:root { --wv-surface:#151d28; --wv-ink:#f1f5f9; --wv-canvas:#0b0f19; --wv-line:#8996aa42; --wv-accent:#60a5fa; --wv-accent-ink:#0b0f19; --wv-panel-width:clamp(300px,34vw,380px) }
:root[data-theme=light] { color-scheme:light; --wv-surface:#ffffff; --wv-ink:#152234; --wv-canvas:#e6ecf2; --wv-line:#64748b38 }
* { box-sizing:border-box }
html, body { margin:0; width:100%; height:100%; overflow:hidden; background:var(--wv-canvas); color:var(--wv-ink); font-family:system-ui,-apple-system,sans-serif }
html.wv-transparent, .wv-transparent body, .wv-transparent #wv-workspace, .wv-transparent #wv-stage-wrap { background:transparent }
#webvideo-root { position:relative; width:100%; height:100%; display:grid; grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1fr) auto }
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
#wv-stage-group, #wv-frame-group, #wv-interactions { position:absolute; inset:0; overflow:hidden }
#wv-stage-group { transform-origin:50% 50%; will-change:transform }
#wv-frame-group { pointer-events:none }
#wv-interactions { container-type:inline-size; pointer-events:none; z-index:45 }
.wv-layer { position:absolute; overflow:hidden; transform-origin:center center; will-change:transform,opacity; pointer-events:none }
.wv-layer.wv-shadow { box-shadow:0 12px 36px rgba(0,0,0,0.45) }
.wv-layer.wv-interactive { pointer-events:auto }
.wv-layer > iframe, .wv-layer-crop > img, .wv-layer-crop > video { display:block; width:100%; height:100%; border:0 }
.wv-layer > iframe { color-scheme:normal }
.wv-layer-crop { position:absolute; inset:0; overflow:hidden }
.wv-effect-canvas { position:absolute; pointer-events:none; top:0; left:0; width:100%; height:100% }
#wv-stage-effects { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:999 }
#wv-captions { position:absolute; left:50%; bottom:16px; transform:translateX(-50%); max-width:88%; padding:6px 14px; border-radius:8px; background:rgba(11,15,25,0.82); color:#f8fafc; font:500 clamp(13px,1.8vw,19px)/1.4 system-ui,sans-serif; text-align:center; pointer-events:none; z-index:50; backdrop-filter:blur(4px) }
#wv-captions[hidden] { display:none }
#wv-hero { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:14px; padding:24px; background:radial-gradient(circle at 50% 45%, rgba(11,15,25,0.22), rgba(11,15,25,0.58)); border:0; cursor:pointer; z-index:48; transition:opacity .2s; color:#f8fafc }
#wv-hero[hidden] { display:none }
#wv-hero-btn { width:72px; height:72px; border-radius:50%; background:var(--wv-accent); color:var(--wv-accent-ink); display:flex; align-items:center; justify-content:center; box-shadow:0 12px 34px rgba(0,0,0,0.48); transition:transform .16s ease }
#wv-hero:hover #wv-hero-btn { transform:scale(1.06) }
#wv-hero-btn svg { width:32px; height:32px; margin-left:3px }
#wv-hero-title { font:700 clamp(16px,2.4vw,24px)/1.2 system-ui,sans-serif; text-shadow:0 2px 12px rgba(0,0,0,0.65); max-width:80%; text-align:center }
#wv-hero-meta { font:500 12px/1.3 system-ui,sans-serif; padding:5px 12px; border-radius:999px; background:rgba(11,15,25,0.72); border:1px solid rgba(148,163,184,0.28); color:#e2e8f0; backdrop-filter:blur(6px) }
#wv-hero-title:empty, #wv-hero-meta:empty { display:none }
.wv-inter-item { position:absolute; pointer-events:auto; z-index:46 }
.wv-inter-cta { border:0; border-radius:999px; padding:10px 18px; background:var(--wv-accent); color:var(--wv-accent-ink); font:700 14px/1.2 system-ui,sans-serif; cursor:pointer; box-shadow:0 8px 24px rgba(0,0,0,0.4); transform:translate(-50%,-50%) }
.wv-inter-cta:hover { filter:brightness(1.08) }
.wv-inter-hotspot { width:38px; height:38px; border-radius:50%; border:2px solid var(--wv-accent); background:color-mix(in srgb,var(--wv-accent) 22%,transparent); color:#fff; cursor:pointer; transform:translate(-50%,-50%); display:flex; align-items:center; justify-content:center; box-shadow:0 0 0 6px color-mix(in srgb,var(--wv-accent) 20%,transparent); animation:wv-pulse 1.6s infinite }
.wv-inter-hotspot span { position:absolute; top:calc(100% + 6px); white-space:nowrap; padding:4px 9px; border-radius:6px; background:rgba(11,15,25,0.9); color:#f8fafc; font:600 12px/1.2 system-ui,sans-serif }
@keyframes wv-pulse { 0%,100% { box-shadow:0 0 0 4px color-mix(in srgb,var(--wv-accent) 25%,transparent) } 50% { box-shadow:0 0 0 12px color-mix(in srgb,var(--wv-accent) 5%,transparent) } }
.wv-inter-choice { transform:translate(-50%,-50%); min-width:220px; max-width:340px; padding:14px; border-radius:14px; background:rgba(15,23,42,0.94); color:#f8fafc; border:1px solid rgba(148,163,184,0.35); box-shadow:0 14px 36px rgba(0,0,0,0.5) }
.wv-inter-choice-title { font:700 14px/1.3 system-ui,sans-serif; margin:0 0 10px }
.wv-inter-choice-list { display:flex; flex-direction:column; gap:7px }
.wv-inter-choice-btn { border:1px solid rgba(148,163,184,0.3); background:rgba(30,41,59,0.9); color:#f8fafc; padding:8px 12px; border-radius:8px; cursor:pointer; font:600 13px/1.3 system-ui,sans-serif; text-align:left }
.wv-inter-choice-btn:hover { background:var(--wv-accent); color:var(--wv-accent-ink); border-color:var(--wv-accent) }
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

interface HtmlPoolEntry {
  src: string;
  iframe: HTMLIFrameElement;
  wrapper: HTMLDivElement;
  effectCanvas: HTMLCanvasElement;
  assignedVisualId?: string;
  loaded: boolean;
  ready: boolean;
  lastView?: string | number;
  lastStep?: number | string;
  measured: Map<string, WebVideoMeasuredGeometry>;
}

interface MediaLayerEntry {
  visual: SvgVisual | ImageVisual | VideoVisual;
  wrapper: HTMLDivElement;
  inner: HTMLDivElement;
  el: HTMLImageElement | HTMLVideoElement;
  effectCanvas: HTMLCanvasElement;
  lastFrameSrc?: string;
}

interface ActiveAudioSource {
  clip: WebVideoAudioClip;
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner?: StereoPannerNode;
}

export async function mountWebVideoPlayer(root: HTMLElement): Promise<void> {
  if (!document.getElementById('wv-player-style')) {
    const style = document.createElement('style');
    style.id = 'wv-player-style';
    style.textContent = playerCss;
    document.head.appendChild(style);
  }

  const query = parsePlaybackQuery(location.search);
  if (query.theme) document.documentElement.dataset.theme = query.theme;
  if (query.background === 'transparent') document.documentElement.classList.add('wv-transparent');

  const initialBundleRaw = query.url || root.dataset.bundle || './webvideo.json';
  let manifestUrl = new URL(initialBundleRaw, location.href);
  let manifest!: WebVideoManifest;
  let activeLang: string | undefined = query.lang;

  function emitParent(type: string, detail: Record<string, unknown>): void {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type, detail }, '*');
    }
  }

  async function fetchManifest(url: URL): Promise<WebVideoManifest> {
    const res = await fetch(url.href);
    if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url.href}`);
    const data: unknown = await res.json();
    if (!isWebVideoManifest(data)) {
      throw new Error('Manifest is not a valid WebVideo 1.0 document');
    }
    validateVisualParentGraph(data.visuals);
    return data;
  }

  try {
    manifest = await fetchManifest(manifestUrl);
    // If ?lang= was requested and matches a sibling locale, load that locale immediately
    if (activeLang && manifest.locales && activeLang.toLowerCase() !== (manifest.lang ?? '').toLowerCase()) {
      const targetLocale = manifest.locales.find(l => l.lang.toLowerCase() === activeLang!.toLowerCase());
      if (targetLocale) {
        manifestUrl = new URL(targetLocale.src, manifestUrl);
        manifest = await fetchManifest(manifestUrl);
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const box = document.createElement('div');
    box.id = 'wv-error';
    const heading = document.createElement('h2');
    heading.id = 'wv-error-title';
    heading.textContent = 'Could not load WebVideo';
    const msgEl = document.createElement('p');
    msgEl.id = 'wv-error-msg';
    msgEl.textContent = message;
    const hint = document.createElement('p');
    hint.style.margin = '0';
    hint.textContent = 'If this manifest is blocked by CORS or opened from a local file, play it locally with:';
    const cmdWrap = document.createElement('div');
    cmdWrap.id = 'wv-error-cmd';
    const cmdText = `npx @webvideo/play ${manifestUrl.href}`;
    const codeEl = document.createElement('code');
    codeEl.textContent = cmdText;
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.textContent = 'Copy';
    copyBtn.addEventListener('click', () => {
      void copyText(cmdText).then(ok => {
        copyBtn.textContent = ok ? 'Copied' : 'Copy';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1400);
      });
    });
    cmdWrap.append(codeEl, copyBtn);
    const openLink = document.createElement('a');
    openLink.href = manifestUrl.href;
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    openLink.textContent = 'Open manifest URL ↗';
    box.append(heading, msgEl, hint, cmdWrap, openLink);
    root.replaceChildren(box);
    emitParent('webvideo:error', { message });
    return;
  }

  const assetUrl = (rel: string): string => new URL(rel, manifestUrl).href;

  // Build Player DOM
  root.innerHTML = `<div id="wv-workspace">
    <div id="wv-stage-wrap">
      <div id="wv-stage">
        <div id="wv-stage-group"><canvas id="wv-stage-effects"></canvas></div>
        <div id="wv-frame-group"></div>
        <div id="wv-interactions"></div>
        <div id="wv-captions" role="region" aria-live="polite" aria-label="Captions" hidden></div>
        <button id="wv-hero" type="button" aria-label="Play video">
          <span id="wv-hero-btn">${iconSvg('play')}</span>
          <span id="wv-hero-title"></span>
          <span id="wv-hero-meta"></span>
        </button>
      </div>
    </div>
    <div id="wv-divider" role="separator" tabindex="0" aria-orientation="vertical" aria-label="Resize companion panel"></div>
    <div id="wv-companion-host"></div>
  </div>
  <footer id="wv-footer">
    <div id="wv-scrub-host"></div>
    <div id="wv-bar" role="region" aria-label="Playback controls">
      <button id="wv-play-btn" type="button" title="Play (Space)" aria-label="Play">${iconSvg('play')}${iconSvg('pause')}</button>
      <button id="wv-prev-btn" type="button" title="Previous chapter ([)" aria-label="Previous chapter">${iconSvg('prev')}</button>
      <button id="wv-chapter-pill" type="button" title="Open chapters">Chapters</button>
      <button id="wv-next-btn" type="button" title="Next chapter (])" aria-label="Next chapter">${iconSvg('next')}</button>
      <span id="wv-time">0:00 / 0:00</span>
      <span class="wv-spacer"></span>
      <select id="wv-lang-select" class="wv-select-pill" aria-label="Language" hidden></select>
      <button id="wv-music-btn" type="button" title="Background music" aria-label="Background music" aria-expanded="false" hidden>${iconSvg('music')}</button>
      <button id="wv-mute-btn" type="button" title="Mute (M)" aria-label="Mute">${iconSvg('sound')}${iconSvg('muted')}</button>
      <input id="wv-volume" type="range" min="0" max="1" step="0.01" value="1" aria-label="Volume">
      <select id="wv-rate-select" aria-label="Playback speed">
        <option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1" selected>1×</option>
        <option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option>
      </select>
      <select id="wv-cc-select" class="wv-select-pill" aria-label="Caption track" hidden></select>
      <button id="wv-cc-btn" type="button" title="Captions (C)" aria-label="Captions" aria-pressed="false">${iconSvg('cc')}</button>
      <button id="wv-panel-btn" type="button" title="Companion (T)" aria-label="Companion" aria-pressed="false">${iconSvg('panel')}<span class="wv-btn-label">Companion</span></button>
      <button id="wv-share-btn" type="button" title="Share" aria-label="Share" aria-expanded="false">${iconSvg('share')}</button>
      <button id="wv-settings-btn" type="button" title="Settings" aria-label="Settings" aria-expanded="false">${iconSvg('settings')}</button>
      <button id="wv-fs-stage-btn" type="button" title="Stage fullscreen (S)" aria-label="Stage fullscreen">${iconSvg('stageFull')}${iconSvg('exitFull')}</button>
      <button id="wv-fs-btn" type="button" title="Fullscreen (F)" aria-label="Fullscreen">${iconSvg('full')}${iconSvg('exitFull')}</button>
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
      <dt><kbd>Space</kbd></dt><dd>Play / pause</dd>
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

  const workspace = root.querySelector('#wv-workspace') as HTMLElement;
  const stageWrap = root.querySelector('#wv-stage-wrap') as HTMLElement;
  const stageEl = root.querySelector('#wv-stage') as HTMLElement;
  const stageGroup = root.querySelector('#wv-stage-group') as HTMLElement;
  const frameGroup = root.querySelector('#wv-frame-group') as HTMLElement;
  const stageEffectsCanvas = root.querySelector('#wv-stage-effects') as HTMLCanvasElement;
  const interactionsHost = root.querySelector('#wv-interactions') as HTMLElement;
  const captionsEl = root.querySelector('#wv-captions') as HTMLElement;
  const heroBtn = root.querySelector('#wv-hero') as HTMLButtonElement;
  const heroTitleEl = root.querySelector('#wv-hero-title') as HTMLElement;
  const heroMetaEl = root.querySelector('#wv-hero-meta') as HTMLElement;
  const dividerEl = root.querySelector('#wv-divider') as HTMLElement;
  const companionHost = root.querySelector('#wv-companion-host') as HTMLElement;
  const footer = root.querySelector('#wv-footer') as HTMLElement;
  const scrubHost = root.querySelector('#wv-scrub-host') as HTMLElement;
  const playBtn = root.querySelector('#wv-play-btn') as HTMLButtonElement;
  const prevBtn = root.querySelector('#wv-prev-btn') as HTMLButtonElement;
  const nextBtn = root.querySelector('#wv-next-btn') as HTMLButtonElement;
  const chapterPill = root.querySelector('#wv-chapter-pill') as HTMLButtonElement;
  const timeLabel = root.querySelector('#wv-time') as HTMLElement;
  const langSelect = root.querySelector('#wv-lang-select') as HTMLSelectElement;
  const musicBtn = root.querySelector('#wv-music-btn') as HTMLButtonElement;
  const musicMenu = root.querySelector('#wv-music-menu') as HTMLElement;
  const musicVolInput = root.querySelector('#wv-music-vol') as HTMLInputElement;
  const musicMuteCheck = root.querySelector('#wv-music-mute') as HTMLInputElement;
  const muteBtn = root.querySelector('#wv-mute-btn') as HTMLButtonElement;
  const volumeInput = root.querySelector('#wv-volume') as HTMLInputElement;
  const rateSelect = root.querySelector('#wv-rate-select') as HTMLSelectElement;
  const ccSelect = root.querySelector('#wv-cc-select') as HTMLSelectElement;
  const ccBtn = root.querySelector('#wv-cc-btn') as HTMLButtonElement;
  const panelBtn = root.querySelector('#wv-panel-btn') as HTMLButtonElement;
  const shareBtn = root.querySelector('#wv-share-btn') as HTMLButtonElement;
  const settingsBtn = root.querySelector('#wv-settings-btn') as HTMLButtonElement;
  const fsStageBtn = root.querySelector('#wv-fs-stage-btn') as HTMLButtonElement;
  const fsBtn = root.querySelector('#wv-fs-btn') as HTMLButtonElement;
  const shareMenu = root.querySelector('#wv-share-menu') as HTMLElement;
  const shareChapterSelect = root.querySelector('#wv-share-chapter') as HTMLSelectElement;
  const shareTimeCheck = root.querySelector('#wv-share-time') as HTMLInputElement;
  const shareTimeLabel = root.querySelector('#wv-share-time-label') as HTMLElement;
  const sharePanelCheck = root.querySelector('#wv-share-panel') as HTMLInputElement;
  const shareCaptionsRow = root.querySelector('#wv-share-captions-row') as HTMLElement;
  const shareCaptionsCheck = root.querySelector('#wv-share-captions') as HTMLInputElement;
  const shareCutSelect = root.querySelector('#wv-share-cut') as HTMLSelectElement;
  const shareUrlInput = root.querySelector('#wv-share-url') as HTMLInputElement;
  const shareCopyBtn = root.querySelector('#wv-share-copy') as HTMLButtonElement;
  const settingsMenu = root.querySelector('#wv-settings-menu') as HTMLElement;
  const restartBtn = root.querySelector('#wv-restart-btn') as HTMLButtonElement;
  const cinemaCheck = root.querySelector('#wv-cinema-check') as HTMLInputElement;
  const themeSelect = root.querySelector('#wv-theme-select') as HTMLSelectElement;
  const accentInput = root.querySelector('#wv-accent-input') as HTMLInputElement;
  const guideBtn = root.querySelector('#wv-guide-btn') as HTMLButtonElement;
  const guideDialog = root.querySelector('#wv-guide') as HTMLDialogElement;
  const guideCloseBtn = root.querySelector('#wv-guide-close') as HTMLButtonElement;

  if (query.controls === 'hidden') footer.hidden = true;
  if (query.theme) themeSelect.value = query.theme;

  // In embedded players, move dropdown controls into Settings so the bar never overflows.
  // In standalone mode, relocate Volume + Speed into Settings on narrow viewports (<=720px).
  const isEmbedded = Boolean(query.embed) || window.self !== window.top;
  const themeRow = themeSelect.closest('label');
  if (isEmbedded) {
    volumeInput.hidden = true;
    const moveIntoSettings = (labelText: string, sel: HTMLSelectElement) => {
      const row = document.createElement('label');
      row.append(document.createTextNode(`${labelText} `), sel);
      settingsMenu.insertBefore(row, themeRow);
    };
    moveIntoSettings('Speed', rateSelect);
    moveIntoSettings('Language', langSelect);
    moveIntoSettings('Captions', ccSelect);
  } else {
    const narrowVolRow = document.createElement('label');
    narrowVolRow.hidden = true;
    narrowVolRow.append(document.createTextNode('Volume '));
    const narrowRateRow = document.createElement('label');
    narrowRateRow.hidden = true;
    narrowRateRow.append(document.createTextNode('Speed '));
    settingsMenu.insertBefore(narrowVolRow, themeRow);
    settingsMenu.insertBefore(narrowRateRow, themeRow);

    const compactMq = window.matchMedia('(max-width: 720px)');
    const syncCompactControls = () => {
      if (compactMq.matches) {
        narrowVolRow.append(volumeInput);
        narrowRateRow.append(rateSelect);
        narrowVolRow.hidden = false;
        narrowRateRow.hidden = false;
      } else {
        muteBtn.insertAdjacentElement('afterend', volumeInput);
        volumeInput.insertAdjacentElement('afterend', rateSelect);
        narrowVolRow.hidden = true;
        narrowRateRow.hidden = true;
      }
    };
    syncCompactControls();
    compactMq.addEventListener?.('change', syncCompactControls);
  }

  // Saved user preferences (localStorage, ignored when embedded or restricted)
  const PREFS_KEY = 'webvideo:prefs';
  interface SavedPrefs {
    theme?: 'dark' | 'light';
    accent?: string;
    volume?: number;
    musicVolume?: number;
    musicMuted?: boolean;
    rate?: number;
    captions?: boolean;
    panelWidth?: number;
  }
  const loadPrefs = (): SavedPrefs => {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      return raw ? JSON.parse(raw) as SavedPrefs : {};
    } catch { return {}; }
  };
  const savePrefs = (patch: Partial<SavedPrefs>): void => {
    try {
      const next = { ...loadPrefs(), ...patch };
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch { /* ignore storage errors */ }
  };
  const prefs = isEmbedded ? {} : loadPrefs();

  if (!query.theme && prefs.theme) {
    document.documentElement.dataset.theme = prefs.theme;
    themeSelect.value = prefs.theme;
  }

  // Player state
  let playing = false;
  let elapsedMs = 0;
  let playbackRate = query.rate ?? prefs.rate ?? 1;
  let muted = query.muted ?? false;
  let volume = query.volume ?? prefs.volume ?? 1;
  let musicVolume = prefs.musicVolume ?? 1;
  let musicMuted = prefs.musicMuted ?? false;
  let customAccent: string | undefined = query.accent ?? prefs.accent;
  let cinemaMode = false;
  let savedPanelBeforeCinema = false;
  let idleTimer: number | undefined;
  let loop = query.loop ?? false;
  let captionsEnabled = query.captions ?? prefs.captions ?? false;
  let selectedCaptionLang: string | undefined;
  let activeCut: WebVideoCut | undefined;
  let activeCutIntervals: CutInterval[] = [];
  let lastChapterId: string | undefined;
  let rafId = 0;
  let lastTickTs = 0;
  let stagePxW = manifest.viewport.width;
  let stagePxH = manifest.viewport.height;
  const triggeredPauses = new Set<string>();
  const renderedInteractionIds = new Set<string>();

  rateSelect.value = String(playbackRate);
  volumeInput.value = String(volume);
  musicVolInput.value = String(musicVolume);
  musicMuteCheck.checked = musicMuted;
  muteBtn.classList.toggle('alt', muted);
  if (prefs.panelWidth && prefs.panelWidth >= 300) {
    workspace.style.setProperty('--wv-panel-width', `${prefs.panelWidth}px`);
  }

  // Layer pools
  const htmlPool: HtmlPoolEntry[] = [];
  const mediaLayers = new Map<string, MediaLayerEntry>();
  const imageCache = new Map<string, HTMLImageElement>();
  let measureSeq = 0;
  const pendingMeasureVisual = new Map<string, { entry: HtmlPoolEntry; visualId: string }>();

  // Web Audio engine
  let audioCtx: AudioContext | undefined;
  let masterGain: GainNode | undefined;
  const audioBufferCache = new Map<string, AudioBuffer>();
  const activeAudioSources = new Map<string, ActiveAudioSource>();
  let soundtrackBuffer: AudioBuffer | undefined;
  let soundtrackSource: AudioBufferSourceNode | undefined;
  let soundtrackGain: GainNode | undefined;
  let soundtrackStartOffsetSec = 0;
  let audioLoadGeneration = 0;

  function ensureAudioContext(): AudioContext | undefined {
    if (typeof AudioContext === 'undefined') return undefined;
    if (!audioCtx) {
      audioCtx = new AudioContext();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = muted ? 0 : volume;
      masterGain.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function stopAllAudio(): void {
    for (const active of activeAudioSources.values()) {
      try { active.source.stop(); } catch { /* ignore */ }
      active.source.disconnect();
      active.gain.disconnect();
      active.panner?.disconnect();
    }
    activeAudioSources.clear();
    if (soundtrackSource) {
      try { soundtrackSource.stop(); } catch { /* ignore */ }
      soundtrackSource.disconnect();
      soundtrackSource = undefined;
    }
    if (soundtrackGain) {
      soundtrackGain.disconnect();
      soundtrackGain = undefined;
    }
  }

  async function preloadAudio(gen: number): Promise<void> {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    const urls = new Set<string>();
    for (const clip of manifest.audio ?? []) urls.add(assetUrl(clip.src));
    if (manifest.soundtrack) urls.add(assetUrl(manifest.soundtrack.src));
    await Promise.all([...urls].map(async url => {
      if (audioBufferCache.has(url)) return;
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr.slice(0));
        if (gen === audioLoadGeneration) {
          audioBufferCache.set(url, decoded);
          if (manifest.soundtrack && assetUrl(manifest.soundtrack.src) === url) {
            soundtrackBuffer = decoded;
          }
        }
      } catch { /* ignore decode failure */ }
    }));
  }

  function syncAudio(nowMs: number, forceRestart = false): void {
    if (!playing) {
      stopAllAudio();
      return;
    }
    const ctx = ensureAudioContext();
    if (!ctx || !masterGain) return;
    masterGain.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.015);

    if (forceRestart) stopAllAudio();

    // Sync discrete audio clips (speech & sfx)
    for (const clip of manifest.audio ?? []) {
      const inWindow = nowMs >= clip.start_ms && nowMs < clip.end_ms;
      const existing = activeAudioSources.get(clip.id);
      if (!inWindow) {
        if (existing) {
          try { existing.source.stop(); } catch { /* ignore */ }
          existing.source.disconnect();
          existing.gain.disconnect();
          existing.panner?.disconnect();
          activeAudioSources.delete(clip.id);
        }
        continue;
      }
      const targetClipGain = evaluateAudioClipGain(clip, nowMs);
      if (!existing) {
        const buf = audioBufferCache.get(assetUrl(clip.src));
        if (!buf) continue;
        const offsetSec = ((clip.trim_start_ms ?? 0) + (nowMs - clip.start_ms)) / 1000;
        if (offsetSec >= buf.duration) continue;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = playbackRate;
        const gain = ctx.createGain();
        gain.gain.value = targetClipGain;
        src.connect(gain);
        const panValue = evaluateAudioClipPan(clip);
        let panner: StereoPannerNode | undefined;
        if (panValue !== 0 && typeof ctx.createStereoPanner === 'function') {
          panner = ctx.createStereoPanner();
          panner.pan.value = panValue;
          gain.connect(panner);
          panner.connect(masterGain);
        } else {
          gain.connect(masterGain);
        }
        const remainingSec = Math.max(0.01, (clip.end_ms - nowMs) / 1000);
        src.start(0, Math.max(0, offsetSec), remainingSec);
        src.onended = () => {
          if (activeAudioSources.get(clip.id)?.source === src) {
            activeAudioSources.delete(clip.id);
          }
        };
        activeAudioSources.set(clip.id, { clip, source: src, gain, panner });
      } else {
        existing.source.playbackRate.value = playbackRate;
        existing.gain.gain.setTargetAtTime(targetClipGain, ctx.currentTime, 0.015);
      }
    }

    // Sync soundtrack with ducking + independent music mixer
    if (manifest.soundtrack && soundtrackBuffer) {
      const duckedGain = evaluateSoundtrackGain(manifest.soundtrack, manifest.audio, nowMs, manifest.duration_ms);
      const targetGain = duckedGain * (musicMuted ? 0 : musicVolume);
      if (!soundtrackSource) {
        const src = ctx.createBufferSource();
        src.buffer = soundtrackBuffer;
        src.loop = true;
        src.playbackRate.value = playbackRate;
        const g = ctx.createGain();
        g.gain.value = targetGain;
        src.connect(g);
        g.connect(masterGain);
        soundtrackStartOffsetSec = (nowMs / 1000) % Math.max(0.01, soundtrackBuffer.duration);
        src.start(0, soundtrackStartOffsetSec);
        soundtrackSource = src;
        soundtrackGain = g;
      } else if (soundtrackGain) {
        soundtrackSource.playbackRate.value = playbackRate;
        soundtrackGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.03);
      }
    }
  }

  // Resolve static chapter thumbnail (explicit chapter.thumbnail, or static image/svg visual fallback)
  const resolveChapterThumbnail = (ch: { start_ms: number; thumbnail?: string }): string | undefined => {
    if (ch.thumbnail) return assetUrl(ch.thumbnail);
    const vis = manifest.visuals.find(v => ch.start_ms >= v.start_ms && ch.start_ms < v.end_ms && (v.kind === 'image' || v.kind === 'svg'));
    if (!vis) return undefined;
    if (vis.kind === 'svg') return assetUrl(vis.src);
    if (vis.kind === 'image') {
      const src = vis.src ?? vis.frames?.[0]?.src;
      return src ? assetUrl(src) : undefined;
    }
    return undefined;
  };

  // Scrubber & Companion
  const scrubber: ScrubberController = mountScrubber(scrubHost, ms => seek(ms), resolveChapterThumbnail);
  const companion: CompanionController = mountCompanionPanel(companionHost, {
    onSeek: ms => seek(ms),
    onChapterSelect: ch => emitParent('webvideo:chapter', { chapterId: ch.id, index: ch.index, title: ch.title, startMs: ch.start_ms }),
    onCutSelect: cutId => setCut(cutId),
    onCopy: (snippet, chapterId) => emitParent('webvideo:copy', { chapterId, kind: snippet.kind, label: snippet.label, language: snippet.language }),
    onLink: (link, chapterId) => {
      if (playing) pause();
      emitParent('webvideo:link', { chapterId, label: link.label, url: link.url });
    },
    onClose: () => setPanelOpen(false),
    resolveThumbnail: resolveChapterThumbnail,
  });

  function setPanelOpen(open: boolean): void {
    workspace.classList.toggle('panel-open', open);
    panelBtn.setAttribute('aria-pressed', open ? 'true' : 'false');
    requestAnimationFrame(resizeStage);
  }

  function setPanelWidth(px: number): void {
    const maxPx = Math.max(300, Math.round(window.innerWidth * 0.55));
    const clamped = clamp(Math.round(px), 300, maxPx);
    workspace.style.setProperty('--wv-panel-width', `${clamped}px`);
    savePrefs({ panelWidth: clamped });
    requestAnimationFrame(resizeStage);
  }

  let dividerDragging = false;
  dividerEl.addEventListener('pointerdown', (e: PointerEvent) => {
    dividerDragging = true;
    dividerEl.classList.add('dragging');
    dividerEl.setPointerCapture(e.pointerId);
  });
  dividerEl.addEventListener('pointermove', (e: PointerEvent) => {
    if (!dividerDragging) return;
    const rect = workspace.getBoundingClientRect();
    setPanelWidth(rect.right - e.clientX);
  });
  dividerEl.addEventListener('pointerup', () => {
    dividerDragging = false;
    dividerEl.classList.remove('dragging');
  });
  dividerEl.addEventListener('pointercancel', () => {
    dividerDragging = false;
    dividerEl.classList.remove('dragging');
  });
  dividerEl.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const curW = companionHost.getBoundingClientRect().width || 360;
    setPanelWidth(curW + (e.key === 'ArrowLeft' ? 24 : -24));
  });

  if (query.panel === 'open') setPanelOpen(true);
  if (query.tab) companion.setTab(query.tab as CompanionTab);

  // Stage sizing (aspect-ratio preserved)
  let resizeRafId: number | undefined;
  function scheduleResize(): void {
    if (resizeRafId !== undefined) return;
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = undefined;
      resizeStage();
    });
  }

  function resizeStage(): void {
    const rect = stageWrap.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const aspect = manifest.viewport.width / manifest.viewport.height;
    let w = rect.width;
    let h = w / aspect;
    if (h > rect.height) {
      h = rect.height;
      w = h * aspect;
    }
    const nextW = Math.max(1, Math.round(w));
    const nextH = Math.max(1, Math.round(h));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextCw = Math.max(1, Math.round(nextW * dpr));
    const nextCh = Math.max(1, Math.round(nextH * dpr));
    const initialized = Boolean(stageEl.style.width && stageEl.style.height);
    const sizeChanged = nextW !== stagePxW || nextH !== stagePxH;
    const canvasChanged = stageEffectsCanvas.width !== nextCw || stageEffectsCanvas.height !== nextCh;
    if (initialized && !sizeChanged && !canvasChanged) return;

    stagePxW = nextW;
    stagePxH = nextH;
    stageEl.style.width = `${stagePxW}px`;
    stageEl.style.height = `${stagePxH}px`;
    if (canvasChanged) {
      stageEffectsCanvas.width = nextCw;
      stageEffectsCanvas.height = nextCh;
    }
    if (sizeChanged) {
      for (const entry of htmlPool) {
        if (entry.loaded && entry.assignedVisualId) {
          requestHtmlMeasurements(entry, entry.assignedVisualId);
        }
      }
    }
    renderFrame(elapsedMs, false);
  }

  const ro = new ResizeObserver(scheduleResize);
  ro.observe(stageWrap);

  function applyAccent(): void {
    const accent = normalizeHexColor(customAccent) ?? normalizeHexColor(query.accent) ?? normalizeHexColor(manifest.accent);
    const resolved = accent ?? '#60a5fa';
    const style = document.documentElement.style;
    style.setProperty('--wv-accent', accent ?? '');
    accentInput.value = resolved;
    const [r, g, b] = [1, 3, 5].map(i => {
      const value = parseInt(resolved.slice(i, i + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    style.setProperty('--wv-accent-ink', luminance < 0.18 ? '#fff' : '#0b0f19');
  }

  function closeMenus(): void {
    shareMenu.hidden = true;
    settingsMenu.hidden = true;
    musicMenu.hidden = true;
    shareBtn.setAttribute('aria-expanded', 'false');
    settingsBtn.setAttribute('aria-expanded', 'false');
    musicBtn.setAttribute('aria-expanded', 'false');
  }

  function resetIdleTimer(): void {
    root.classList.remove('wv-idle');
    if (idleTimer !== undefined) {
      clearTimeout(idleTimer);
      idleTimer = undefined;
    }
    if (!cinemaMode || !playing) return;
    if (!shareMenu.hidden || !settingsMenu.hidden || !musicMenu.hidden || guideDialog.open || scrubber.isDragging()) return;
    idleTimer = window.setTimeout(() => {
      if (cinemaMode && playing && shareMenu.hidden && settingsMenu.hidden && musicMenu.hidden && !guideDialog.open && !scrubber.isDragging()) {
        root.classList.add('wv-idle');
      }
    }, 2800);
  }

  function setCinemaMode(on: boolean): void {
    cinemaMode = on;
    cinemaCheck.checked = on;
    root.classList.toggle('wv-cinema', on);
    if (on) {
      savedPanelBeforeCinema = workspace.classList.contains('panel-open');
      if (savedPanelBeforeCinema) setPanelOpen(false);
    } else {
      root.classList.remove('wv-idle');
      if (savedPanelBeforeCinema) setPanelOpen(true);
    }
    resetIdleTimer();
    requestAnimationFrame(resizeStage);
  }

  for (const ev of ['pointermove', 'pointerdown', 'keydown', 'focusin'] as const) {
    root.addEventListener(ev, resetIdleTimer, { passive: true });
  }

  // HTML postMessage bridge (strictly routed by event.source === iframe.contentWindow)
  window.addEventListener('message', (event: MessageEvent) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

    // 1. Embed host commands from <webvideo-player>
    if (event.source === window.parent && msg.type === 'webvideo:cmd') {
      switch (msg.command) {
        case 'setAppearance':
          if ('theme' in msg) {
            themeSelect.value = msg.theme === 'light' ? 'light' : 'dark';
            document.documentElement.dataset.theme = themeSelect.value;
          }
          if ('accent' in msg) {
            customAccent = typeof msg.accent === 'string' ? normalizeHexColor(msg.accent) : undefined;
            query.accent = customAccent;
            applyAccent();
          }
          break;
        case 'play': play(); break;
        case 'pause': pause(); break;
        case 'restart': seek(0); play(); break;
        case 'seek': if (typeof msg.ms === 'number') seek(msg.ms); break;
        case 'setRate': if (typeof msg.rate === 'number') setRate(msg.rate); break;
        case 'setMuted': if (typeof msg.muted === 'boolean') setMuted(msg.muted); break;
        case 'setVolume': if (typeof msg.volume === 'number') setVolume(msg.volume); break;
        case 'setChapter': if (typeof msg.chapterId === 'string') jumpToChapter(msg.chapterId); break;
        case 'setCut': if (typeof msg.cutId === 'string') setCut(msg.cutId); break;
        case 'setLang': if (typeof msg.lang === 'string') void switchLocale(msg.lang); break;
      }
      return;
    }

    // 2. HTML layer iframe bridge messages
    const entry = htmlPool.find(item => item.iframe.contentWindow === event.source);
    if (!entry) return;

    switch (msg.type) {
      case 'webvideo:applied':
        entry.ready = true;
        entry.iframe.style.opacity = '1';
        if (entry.assignedVisualId) requestHtmlMeasurements(entry, entry.assignedVisualId);
        break;
      case 'webvideo:geometry':
        if (typeof msg.requestId === 'string' && msg.geometry && typeof msg.geometry === 'object') {
          const pending = pendingMeasureVisual.get(msg.requestId);
          pendingMeasureVisual.delete(msg.requestId);
          if (pending && pending.entry === entry) {
            for (const [key, geom] of Object.entries(msg.geometry as Record<string, WebVideoMeasuredGeometry>)) {
              entry.measured.set(`${pending.visualId}:${key}`, geom);
            }
            renderEffectsOnly(elapsedMs);
          }
        }
        break;
      case 'webvideo:navigate': {
        // Align player timeline when viewer manually navigates a paused HTML view
        const matchingVisual = manifest.visuals.find(v =>
          v.kind === 'html'
          && assetUrl(v.src) === entry.src
          && (msg.view === undefined || String(v.view ?? '') === String(msg.view)),
        ) as HtmlVisual | undefined;
        if (matchingVisual) {
          let targetMs = matchingVisual.start_ms;
          if (msg.step !== undefined && matchingVisual.steps) {
            const st = matchingVisual.steps.find(s => String(s.step) === String(msg.step));
            if (st) targetMs = st.at_ms;
          }
          seek(targetMs);
        }
        break;
      }
      case 'webvideo:key':
        if (typeof msg.key === 'string') handleShortcutKey(msg.key);
        break;
    }
  });

  function requestHtmlMeasurements(entry: HtmlPoolEntry, visualId: string): void {
    const targets: Array<{ id: string; target: EffectTarget }> = [];
    for (const eff of manifest.effects ?? []) {
      if (eff.visual !== visualId) continue;
      if ('target' in eff && eff.target?.selector) targets.push({ id: eff.id, target: eff.target });
      if ('targets' in eff) {
        eff.targets.forEach((t, idx) => {
          if (t.selector) targets.push({ id: `${eff.id}:${idx}`, target: t });
        });
      }
      if ('from' in eff && 'target' in eff.from && eff.from.target.selector) {
        targets.push({ id: `${eff.id}:from`, target: eff.from.target });
      }
      if ('to' in eff && 'target' in eff.to && eff.to.target.selector) {
        targets.push({ id: `${eff.id}:to`, target: eff.to.target });
      }
      if ('points' in eff) {
        eff.points.forEach((pt, idx) => {
          if ('target' in pt && pt.target.selector) targets.push({ id: `${eff.id}:pt:${idx}`, target: pt.target });
        });
      }
    }
    if (targets.length === 0) return;
    const requestId = `m-${++measureSeq}`;
    pendingMeasureVisual.set(requestId, { entry, visualId });
    entry.iframe.contentWindow?.postMessage({
      type: 'webvideo:measure',
      requestId,
      view: entry.lastView,
      step: entry.lastStep,
      targets,
    }, '*');
  }

  function createLayerDom(space: 'stage' | 'frame', z: number): { wrapper: HTMLDivElement; effectCanvas: HTMLCanvasElement } {
    const wrapper = document.createElement('div');
    wrapper.className = 'wv-layer';
    wrapper.style.zIndex = String(z);
    wrapper.style.display = 'none';

    const effectCanvas = document.createElement('canvas');
    effectCanvas.className = 'wv-effect-canvas';
    effectCanvas.width = 1;
    effectCanvas.height = 1;
    effectCanvas.style.zIndex = String(z);
    effectCanvas.style.display = 'none';

    const parent = space === 'frame' ? frameGroup : stageGroup;
    parent.appendChild(wrapper);
    parent.appendChild(effectCanvas);
    return { wrapper, effectCanvas };
  }

  const visualsById = new Map<string, WebVideoVisual>();
  const visualsWithEffects = new Set<string>();

  function buildLayers(): void {
    visualsById.clear();
    visualsWithEffects.clear();
    for (const v of manifest.visuals) visualsById.set(v.id, v);
    for (const eff of manifest.effects ?? []) {
      if (eff.visual) visualsWithEffects.add(eff.visual);
    }
    // Clear previous layers (e.g. on locale switch)
    for (const item of htmlPool) {
      item.wrapper.remove();
      item.effectCanvas.remove();
    }
    htmlPool.length = 0;
    for (const item of mediaLayers.values()) {
      item.wrapper.remove();
      item.effectCanvas.remove();
    }
    mediaLayers.clear();
    triggeredPauses.clear();
    renderedInteractionIds.clear();
    interactionsHost.innerHTML = '';

    // Apply manifest theme colors
    stageEl.style.background = manifest.background ?? '#0b0f19';
    applyAccent();

    // Preload images & frames
    for (const v of manifest.visuals) {
      if (v.kind === 'svg') {
        const u = assetUrl(v.src);
        if (!imageCache.has(u)) {
          const img = new Image();
          img.src = u;
          img.decode?.().catch(() => {});
          imageCache.set(u, img);
        }
      } else if (v.kind === 'image') {
        const srcs = v.frames ? v.frames.map(f => f.src) : v.src ? [v.src] : [];
        for (const s of srcs) {
          const u = assetUrl(s);
          if (!imageCache.has(u)) {
            const img = new Image();
            img.src = u;
            img.decode?.().catch(() => {});
            imageCache.set(u, img);
          }
        }
      }
    }

    // Create media layer elements (svg, image, video)
    const sortedVisuals = [...manifest.visuals].sort((a, b) => {
      const sa = (a.space ?? 'stage') === 'frame' ? 1 : 0;
      const sb = (b.space ?? 'stage') === 'frame' ? 1 : 0;
      if (sa !== sb) return sa - sb;
      const za = a.z ?? 0;
      const zb = b.z ?? 0;
      if (za !== zb) return za - zb;
      return a.start_ms - b.start_ms;
    });

    // Determine max simultaneous HTML iframes needed per src
    const htmlVisuals = sortedVisuals.filter((v): v is HtmlVisual => v.kind === 'html');
    const htmlBySrc = new Map<string, HtmlVisual[]>();
    for (const hv of htmlVisuals) {
      const u = assetUrl(hv.src);
      const list = htmlBySrc.get(u) ?? [];
      list.push(hv);
      htmlBySrc.set(u, list);
    }
    for (const [src, list] of htmlBySrc.entries()) {
      // Compute max overlap for this src
      const events: Array<{ t: number; delta: number }> = [];
      for (const hv of list) {
        events.push({ t: hv.start_ms, delta: 1 });
        events.push({ t: hv.end_ms, delta: -1 });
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
        const { wrapper, effectCanvas } = createLayerDom(sample.space ?? 'stage', sample.z ?? 0);
        const iframe = document.createElement('iframe');
        iframe.title = sample.title ?? sample.id;
        iframe.style.opacity = '0';
        iframe.style.transition = 'opacity 120ms ease';
        const entry: HtmlPoolEntry = {
          src,
          iframe,
          wrapper,
          effectCanvas,
          loaded: false,
          ready: false,
          measured: new Map(),
        };
        iframe.addEventListener('load', () => {
          entry.loaded = true;
          // Reveal static HTML pages without JS bridge after brief fallback timeout
          setTimeout(() => {
            if (!entry.ready) {
              entry.ready = true;
              entry.iframe.style.opacity = '1';
            }
          }, 120);
          try {
            const fonts = iframe.contentDocument?.fonts;
            if (fonts && typeof fonts.ready?.then === 'function') {
              void fonts.ready.then(() => {
                if (entry.assignedVisualId) requestHtmlMeasurements(entry, entry.assignedVisualId);
              });
            }
          } catch {
            // Cross-origin iframe: view handles document.fonts.ready before replying to webvideo:measure
          }
          renderFrame(elapsedMs, true);
        });
        iframe.src = src;
        wrapper.appendChild(iframe);
        htmlPool.push(entry);
      }
    }

    for (const v of sortedVisuals) {
      if (v.kind === 'html') continue;
      const { wrapper, effectCanvas } = createLayerDom(v.space ?? 'stage', v.z ?? 0);
      const inner = document.createElement('div');
      inner.className = 'wv-layer-crop';
      wrapper.appendChild(inner);

      let el: HTMLImageElement | HTMLVideoElement;
      if (v.kind === 'video') {
        const vid = document.createElement('video');
        vid.src = assetUrl(v.src);
        vid.playsInline = true;
        vid.preload = 'auto';
        vid.muted = v.muted ?? muted;
        vid.style.objectFit = v.fit ?? 'contain';
        el = vid;
      } else {
        const img = document.createElement('img');
        img.alt = v.title ?? v.id;
        img.decoding = 'async';
        img.style.objectFit = v.fit ?? 'contain';
        if (v.kind === 'svg') img.src = assetUrl(v.src);
        else if (v.src) img.src = assetUrl(v.src);
        else if (v.frames && v.frames.length > 0) img.src = assetUrl(v.frames[0].src);
        el = img;
      }
      inner.appendChild(el);
      mediaLayers.set(v.id, { visual: v, wrapper, inner, el, effectCanvas });
    }

    // Companion chapters & hero metadata
    const chapters = manifest.chapters ?? [];
    companion.setChapters(chapters, manifest.duration_ms);
    const hasResources = chapters.some(c => c.snippets.length > 0 || c.links.length > 0);
    panelBtn.dataset.resources = hasResources ? 'true' : 'false';
    musicBtn.hidden = !manifest.soundtrack;

    heroTitleEl.textContent = manifest.title ?? '';
    const metaParts: string[] = [formatTimeMs(manifest.duration_ms)];
    if (chapters.length > 0) metaParts.push(`${chapters.length} chapters`);
    if (chapters.some(c => c.transcript.length > 0)) metaParts.push('Transcript (/)');
    if (chapters.some(c => c.snippets.length > 0)) metaParts.push('Code');
    if (chapters.some(c => c.links.length > 0)) metaParts.push('Links');
    heroMetaEl.textContent = metaParts.join(' · ');
    const hasChapters = (manifest.chapters?.length ?? 0) > 0;
    prevBtn.hidden = !hasChapters;
    nextBtn.hidden = !hasChapters;
    chapterPill.hidden = !hasChapters;

    // Captions tracks
    const tracks = manifest.captions ?? [];
    ccBtn.hidden = tracks.length === 0;
    ccSelect.hidden = tracks.length <= 1;
    ccSelect.innerHTML = '';
    if (tracks.length > 0) {
      const defTrack = tracks.find(t => t.default) ?? tracks[0];
      selectedCaptionLang = defTrack.lang;
      for (const t of tracks) {
        const opt = document.createElement('option');
        opt.value = t.lang;
        opt.textContent = t.label;
        opt.selected = t.lang === selectedCaptionLang;
        ccSelect.appendChild(opt);
      }
      ccBtn.setAttribute('aria-pressed', captionsEnabled ? 'true' : 'false');
    }

    // Chapters & Cuts selectors in Share menu
    const cuts = manifest.cuts ?? [];
    activeCut = query.cut ? cuts.find(c => c.id === query.cut) : undefined;
    activeCutIntervals = resolveCutIntervals(manifest.chapters, activeCut);
    companion.setCuts(cuts, activeCut?.id);
    shareCaptionsRow.hidden = (manifest.captions ?? []).length === 0;
    shareCutSelect.hidden = cuts.length === 0;
    shareCutSelect.innerHTML = '';
    if (cuts.length > 0) {
      const fullOpt = document.createElement('option');
      fullOpt.value = '';
      fullOpt.textContent = 'Full';
      shareCutSelect.appendChild(fullOpt);
      for (const c of cuts) {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = c.label;
        shareCutSelect.appendChild(opt);
      }
      shareCutSelect.value = activeCut?.id ?? '';
    }
    populateShareChapters(activeCut);

    // Locales selector
    const locales = manifest.locales ?? [];
    langSelect.hidden = locales.length === 0;
    langSelect.innerHTML = '';
    if (locales.length > 0) {
      for (const loc of locales) {
        const opt = document.createElement('option');
        opt.value = loc.lang;
        opt.textContent = loc.label;
        opt.selected = loc.lang.toLowerCase() === (manifest.lang ?? '').toLowerCase();
        langSelect.appendChild(opt);
      }
    }

    audioLoadGeneration++;
    void preloadAudio(audioLoadGeneration);
  }

  function applyLayerTransform(
    wrapper: HTMLDivElement,
    effectCanvas: HTMLCanvasElement,
    visual: WebVideoVisual,
    nowMs: number,
    innerCrop?: HTMLDivElement,
  ): void {
    const stageAspect = manifest.viewport.width / manifest.viewport.height;
    const st = evaluateVisualState(visual, nowMs, visualsById, stageAspect);
    const leftPx = (st.box.x + st.offsetX) * stagePxW;
    const topPx = (st.box.y + st.offsetY) * stagePxH;
    const widthPx = st.box.width * stagePxW;
    const heightPx = st.box.height * stagePxH;
    const radiusPx = st.radius * Math.min(widthPx, heightPx);
    const parent = (visual.space ?? 'stage') === 'frame' ? frameGroup : stageGroup;
    if (wrapper.parentElement !== parent) {
      parent.appendChild(wrapper);
      parent.appendChild(effectCanvas);
    }
    const z = visual.z ?? 0;

    const styleRec = wrapper.style as unknown as Record<string, string>;
    const setIfChanged = (rec: Record<string, string>, prop: string, val: string): void => {
      if (rec[prop] !== val) rec[prop] = val;
    };

    wrapper.style.display = 'block';
    wrapper.style.zIndex = String(z);
    wrapper.style.left = `${leftPx}px`;
    wrapper.style.top = `${topPx}px`;
    wrapper.style.width = `${widthPx}px`;
    wrapper.style.height = `${heightPx}px`;
    wrapper.style.opacity = String(st.opacity);
    wrapper.style.borderRadius = `${radiusPx}px`;
    wrapper.style.background = visual.background ?? 'transparent';
    wrapper.classList.toggle('wv-shadow', Boolean(visual.shadow));
    setIfChanged(styleRec, 'mixBlendMode', visual.blend && visual.blend !== 'normal' ? visual.blend : '');

    // Filter (keyframed/transition blur + static layer filter)
    const filters: string[] = [];
    if (st.blur > 0.001) filters.push(`blur(${st.blur.toFixed(2)}px)`);
    if (visual.filter?.brightness !== undefined && visual.filter.brightness !== 1) {
      filters.push(`brightness(${visual.filter.brightness})`);
    }
    if (visual.filter?.contrast !== undefined && visual.filter.contrast !== 1) {
      filters.push(`contrast(${visual.filter.contrast})`);
    }
    if (visual.filter?.saturate !== undefined && visual.filter.saturate !== 1) {
      filters.push(`saturate(${visual.filter.saturate})`);
    }
    if (visual.filter?.grayscale !== undefined && visual.filter.grayscale > 0) {
      filters.push(`grayscale(${visual.filter.grayscale})`);
    }
    setIfChanged(styleRec, 'filter', filters.length > 0 ? filters.join(' ') : '');

    // Backdrop blur (frosted-glass callouts / HUD layers)
    const bf = visual.backdrop_blur !== undefined && visual.backdrop_blur > 0 ? `blur(${visual.backdrop_blur}px)` : '';
    setIfChanged(styleRec, 'backdropFilter', bf);
    setIfChanged(styleRec, 'webkitBackdropFilter', bf);

    // Wipe transition clip-path
    const clipCss = st.clipInset
      ? `inset(${(st.clipInset.top * 100).toFixed(3)}% ${(st.clipInset.right * 100).toFixed(3)}% ${(st.clipInset.bottom * 100).toFixed(3)}% ${(st.clipInset.left * 100).toFixed(3)}%)`
      : '';
    setIfChanged(styleRec, 'clipPath', clipCss);

    // Layer mask (radial, linear, or SVG)
    const maskCss = formatMaskCss(visual.mask, assetUrl);
    setIfChanged(styleRec, 'maskImage', maskCss);
    setIfChanged(styleRec, 'webkitMaskImage', maskCss);
    const maskSize = maskCss ? '100% 100%' : '';
    const maskRepeat = maskCss ? 'no-repeat' : '';
    const maskPos = maskCss ? 'center' : '';
    setIfChanged(styleRec, 'maskSize', maskSize);
    setIfChanged(styleRec, 'webkitMaskSize', maskSize);
    setIfChanged(styleRec, 'maskRepeat', maskRepeat);
    setIfChanged(styleRec, 'webkitMaskRepeat', maskRepeat);
    setIfChanged(styleRec, 'maskPosition', maskPos);
    setIfChanged(styleRec, 'webkitMaskPosition', maskPos);

    const transforms: string[] = [];
    if (st.scale !== 1) transforms.push(`scale(${st.scale})`);
    if (st.rotationDeg !== 0) transforms.push(`rotate(${st.rotationDeg}deg)`);
    wrapper.style.transform = transforms.length > 0 ? transforms.join(' ') : '';

    if (innerCrop) {
      if (st.crop) {
        const sx = 1 / Math.max(0.01, st.crop.width);
        const sy = 1 / Math.max(0.01, st.crop.height);
        innerCrop.style.transformOrigin = '0 0';
        innerCrop.style.transform = `scale(${sx}, ${sy}) translate(${-st.crop.x * 100}%, ${-st.crop.y * 100}%)`;
      } else {
        innerCrop.style.transform = '';
      }
    }

    // Match bound effect canvas geometry only for layers that have bound effects
    if (visualsWithEffects.has(visual.id)) {
      const effStyleRec = effectCanvas.style as unknown as Record<string, string>;
      effectCanvas.style.zIndex = String(z);
      effectCanvas.style.left = `${leftPx}px`;
      effectCanvas.style.top = `${topPx}px`;
      effectCanvas.style.width = `${widthPx}px`;
      effectCanvas.style.height = `${heightPx}px`;
      effectCanvas.style.opacity = String(st.opacity);
      effectCanvas.style.transform = wrapper.style.transform;
      setIfChanged(effStyleRec, 'clipPath', clipCss);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.round(widthPx * dpr));
      const ch = Math.max(1, Math.round(heightPx * dpr));
      if (effectCanvas.width !== cw || effectCanvas.height !== ch) {
        effectCanvas.width = cw;
        effectCanvas.height = ch;
      }
    }
  }

  const resolveGeometry: GeometryResolver = (effectId, target, visualId) => {
    if (visualId) {
      for (const entry of htmlPool) {
        if (entry.assignedVisualId === visualId) {
          const hit = entry.measured.get(`${visualId}:${effectId}`);
          if (hit) return hit;
        }
      }
    }
    if (target.boxes && target.boxes.length > 0) return { boxes: target.boxes, box: target.boxes[0] };
    if (target.box) return { box: target.box, boxes: [target.box] };
    return undefined;
  };

  function renderEffectsOnly(nowMs: number): void {
    const allEffects = manifest.effects ?? [];
    const stageEffects: WebVideoEffect[] = [];
    const byVisual = new Map<string, WebVideoEffect[]>();
    for (const eff of allEffects) {
      if (eff.visual) {
        const arr = byVisual.get(eff.visual) ?? [];
        arr.push(eff);
        byVisual.set(eff.visual, arr);
      } else {
        stageEffects.push(eff);
      }
    }

    // Paint unbound stage effects
    const sCtx = stageEffectsCanvas.getContext('2d');
    if (sCtx) {
      paintWebVideoEffects(sCtx, stageEffectsCanvas.width, stageEffectsCanvas.height, stageEffects, nowMs, resolveGeometry);
    }

    // Paint visual-bound effects
    for (const entry of htmlPool) {
      const vid = entry.assignedVisualId;
      const list = vid ? (byVisual.get(vid) ?? []) : [];
      const hasActive = list.some(e => nowMs >= e.start_ms && nowMs < e.end_ms);
      entry.effectCanvas.style.display = hasActive ? 'block' : 'none';
      if (!hasActive) continue;
      const ctx = entry.effectCanvas.getContext('2d');
      if (ctx) {
        paintWebVideoEffects(ctx, entry.effectCanvas.width, entry.effectCanvas.height, list, nowMs, resolveGeometry);
      }
    }
    for (const [vid, item] of mediaLayers.entries()) {
      const list = byVisual.get(vid) ?? [];
      const hasActive = list.some(e => nowMs >= e.start_ms && nowMs < e.end_ms) && item.wrapper.style.display !== 'none';
      item.effectCanvas.style.display = hasActive ? 'block' : 'none';
      if (!hasActive) continue;
      const ctx = item.effectCanvas.getContext('2d');
      if (ctx) {
        paintWebVideoEffects(ctx, item.effectCanvas.width, item.effectCanvas.height, list, nowMs, resolveGeometry);
      }
    }
  }

  function renderCaptions(nowMs: number): void {
    const tracks = manifest.captions ?? [];
    if (!captionsEnabled || tracks.length === 0) {
      captionsEl.hidden = true;
      return;
    }
    const track: WebVideoCaptionTrack = tracks.find(t => t.lang === selectedCaptionLang) ?? tracks[0];
    const cue = (track.cues ?? []).find(c => nowMs >= c.start_ms && nowMs < c.end_ms);
    if (!cue) {
      captionsEl.hidden = true;
      return;
    }
    captionsEl.hidden = false;
    captionsEl.textContent = cue.speaker ? `${cue.speaker}: ${cue.text}` : cue.text;
  }

  function renderInteractions(nowMs: number): void {
    const interactions = manifest.interactions ?? [];
    const activeNow = interactions.filter(i => nowMs >= i.start_ms && nowMs <= i.end_ms);
    const activeIds = new Set(activeNow.map(i => i.id));

    // Auto-pause checks
    if (playing) {
      for (const inter of activeNow) {
        if (inter.pause === 'start' && !triggeredPauses.has(`${inter.id}:start`) && nowMs >= inter.start_ms) {
          triggeredPauses.add(`${inter.id}:start`);
          pause();
          break;
        }
        if (inter.pause === 'end' && !triggeredPauses.has(`${inter.id}:end`) && nowMs >= inter.end_ms - 40) {
          triggeredPauses.add(`${inter.id}:end`);
          pause();
          break;
        }
      }
    }

    // Check if DOM needs updating
    let changed = activeIds.size !== renderedInteractionIds.size;
    if (!changed) {
      for (const id of activeIds) {
        if (!renderedInteractionIds.has(id)) { changed = true; break; }
      }
    }
    if (!changed) return;

    renderedInteractionIds.clear();
    interactionsHost.innerHTML = '';

    for (const inter of activeNow) {
      renderedInteractionIds.add(inter.id);
      const wrap = document.createElement('div');
      wrap.className = 'wv-inter-item';
      wrap.dataset.interactionId = inter.id;

      // Compute position from target box (in visual or stage coords)
      let box: NormalizedBox = inter.target?.box ?? { x: 0.5, y: 0.5, width: 0, height: 0 };
      if (inter.visual) {
        const vis = visualsById.get(inter.visual);
        if (vis) {
          const vs = evaluateVisualState(vis, nowMs, visualsById, manifest.viewport.width / manifest.viewport.height);
          box = {
            x: vs.box.x + vs.offsetX + box.x * vs.box.width,
            y: vs.box.y + vs.offsetY + box.y * vs.box.height,
            width: box.width * vs.box.width,
            height: box.height * vs.box.height,
          };
        }
      }
      const cx = (box.x + box.width / 2) * 100;
      const cy = (box.y + box.height / 2) * 100;
      wrap.style.left = `${cx}%`;
      wrap.style.top = `${cy}%`;

      const runAction = (action: WebVideoInteraction['action'], choice?: { label: string; chapter?: string; at_ms?: number; url?: string }) => {
        emitParent('webvideo:interaction', { id: inter.id, kind: inter.kind, label: inter.label, action, choice });
        if (choice) {
          if (choice.url) window.open(choice.url, '_blank', 'noopener,noreferrer');
          else if (choice.chapter) { jumpToChapter(choice.chapter); play(); }
          else if (typeof choice.at_ms === 'number') { seek(choice.at_ms); play(); }
          else play();
          return;
        }
        if (!action || action.type === 'resume') {
          if (nowMs >= inter.end_ms - 40) seek(Math.min(manifest.duration_ms, inter.end_ms + 20));
          play();
        } else if (action.type === 'seek') {
          if (action.chapter) jumpToChapter(action.chapter);
          else if (typeof action.at_ms === 'number') seek(action.at_ms);
          play();
        } else if (action.type === 'link') {
          window.open(action.url, '_blank', 'noopener,noreferrer');
        }
      };

      if (inter.kind === 'cta') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wv-inter-cta';
        btn.textContent = inter.label || 'Continue';
        btn.addEventListener('click', e => { e.stopPropagation(); runAction(inter.action); });
        wrap.appendChild(btn);
      } else if (inter.kind === 'hotspot') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wv-inter-hotspot';
        btn.setAttribute('aria-label', inter.label || 'Interactive hotspot');
        if (inter.label) {
          const lbl = document.createElement('span');
          lbl.textContent = inter.label;
          btn.appendChild(lbl);
        }
        btn.addEventListener('click', e => { e.stopPropagation(); runAction(inter.action); });
        wrap.appendChild(btn);
      } else if (inter.kind === 'choice') {
        const card = document.createElement('div');
        card.className = 'wv-inter-choice';
        if (inter.label) {
          const h = document.createElement('p');
          h.className = 'wv-inter-choice-title';
          h.textContent = inter.label;
          card.appendChild(h);
        }
        const list = document.createElement('div');
        list.className = 'wv-inter-choice-list';
        for (const ch of inter.choices ?? []) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'wv-inter-choice-btn';
          btn.textContent = ch.label;
          btn.addEventListener('click', e => { e.stopPropagation(); runAction(undefined, ch); });
          list.appendChild(btn);
        }
        card.appendChild(list);
        wrap.appendChild(card);
      }
      interactionsHost.appendChild(wrap);
    }
  }

  function renderFrame(nowMs: number, isSeek: boolean): void {
    // Hold the final frame when playback reaches the end instead of dropping to a blank stage
    const lastCutEnd = activeCutIntervals.length > 0 ? activeCutIntervals[activeCutIntervals.length - 1].endMs : manifest.duration_ms;
    const endBoundary = Math.min(manifest.duration_ms, lastCutEnd);
    const visualNowMs = nowMs >= endBoundary ? Math.max(0, endBoundary - 1) : nowMs;

    // 1. Stage camera
    const stageAspect = manifest.viewport.width / manifest.viewport.height;
    const cam = evaluateCamera(manifest.camera, visualNowMs, (move, atMs) => {
      if (move.target?.box) {
        if (move.visual) {
          const vis = visualsById.get(move.visual);
          if (vis) {
            const vs = evaluateVisualState(vis, atMs, visualsById, stageAspect);
            return {
              x: vs.box.x + vs.offsetX + move.target.box.x * vs.box.width,
              y: vs.box.y + vs.offsetY + move.target.box.y * vs.box.height,
              width: move.target.box.width * vs.box.width,
              height: move.target.box.height * vs.box.height,
            };
          }
        }
        return move.target.box;
      }
      return FULL_STAGE_BOX;
    });
    stageGroup.style.transformOrigin = '50% 50%';
    stageGroup.style.transform = cam.scale !== 1
      ? `scale(${cam.scale}) translate(${cam.tx * 100}%, ${cam.ty * 100}%)`
      : '';

    // 2. Active HTML visuals -> assign to pooled iframes
    const activeHtml = manifest.visuals.filter(
      (v): v is HtmlVisual => v.kind === 'html' && visualNowMs >= v.start_ms && visualNowMs < v.end_ms,
    );
    const usedPool = new Set<HtmlPoolEntry>();
    for (const hv of activeHtml) {
      const src = assetUrl(hv.src);
      let entry = htmlPool.find(e => !usedPool.has(e) && e.src === src && e.assignedVisualId === hv.id)
        ?? htmlPool.find(e => !usedPool.has(e) && e.src === src);
      if (!entry) continue;
      usedPool.add(entry);
      entry.assignedVisualId = hv.id;
      applyLayerTransform(entry.wrapper, entry.effectCanvas, hv, visualNowMs);
      const allowInteractive = !playing && hv.interactive_on_pause !== false;
      entry.wrapper.classList.toggle('wv-interactive', allowInteractive);

      // Determine active step
      let stepVal: number | string | undefined = 0;
      if (hv.steps && hv.steps.length > 0) {
        const sortedSteps = [...hv.steps].sort((a, b) => a.at_ms - b.at_ms);
        stepVal = undefined;
        for (const st of sortedSteps) {
          if (visualNowMs >= st.at_ms) stepVal = st.step;
        }
      }

      // Compute embedded <video> media sync payload
      let mediaSync: WebVideoStepMediaSync[] | undefined;
      if (hv.media && hv.media.length > 0) {
        mediaSync = hv.media.map(m => ({
          target: m.target,
          ...evaluateVideoSegmentTime(m.segments, hv.start_ms, visualNowMs, playing, playbackRate, muted, volume),
        }));
      }

      const viewChanged = entry.lastView !== hv.view || entry.lastStep !== stepVal;
      entry.lastView = hv.view;
      entry.lastStep = stepVal;
      if (entry.loaded || entry.ready) {
        entry.iframe.contentWindow?.postMessage({
          type: 'webvideo:step',
          view: hv.view,
          step: stepVal,
          seek: isSeek,
          elapsedMs: visualNowMs,
          playing,
          rate: playbackRate,
          muted,
          media: mediaSync,
        }, '*');
        if (viewChanged) requestHtmlMeasurements(entry, hv.id);
      }
    }
    for (const entry of htmlPool) {
      if (!usedPool.has(entry)) {
        entry.wrapper.style.display = 'none';
        entry.effectCanvas.style.display = 'none';
        entry.wrapper.classList.remove('wv-interactive');
      }
    }

    // 3. SVG, Image, and Video layers
    for (const item of mediaLayers.values()) {
      const v = item.visual;
      const active = visualNowMs >= v.start_ms && visualNowMs < v.end_ms;
      if (!active) {
        item.wrapper.style.display = 'none';
        item.effectCanvas.style.display = 'none';
        if (v.kind === 'video') {
          const vid = item.el as HTMLVideoElement;
          if (!vid.paused) vid.pause();
        }
        continue;
      }

      applyLayerTransform(item.wrapper, item.effectCanvas, v, visualNowMs, item.inner);

      if (v.kind === 'image' && v.frames && v.frames.length > 0) {
        let chosen = v.frames[0];
        for (const f of v.frames) {
          if (f.at_ms <= visualNowMs) chosen = f;
        }
        const resolved = assetUrl(chosen.src);
        if (item.lastFrameSrc !== resolved) {
          item.lastFrameSrc = resolved;
          (item.el as HTMLImageElement).src = resolved;
        }
      } else if (v.kind === 'video') {
        const vid = item.el as HTMLVideoElement;
        const segState = evaluateVideoSegmentTime(
          v.segments,
          v.start_ms,
          visualNowMs,
          playing,
          playbackRate,
          v.muted ?? muted,
          v.volume ?? volume,
        );
        vid.muted = muted || segState.muted;
        vid.volume = clamp(segState.volume * volume, 0, 1);
        vid.playbackRate = clamp(segState.rate, 0.1, 16);
        const drift = Math.abs(vid.currentTime - segState.timeSec);
        if ((isSeek || drift > 0.28 || !segState.playing) && vid.readyState >= 1) {
          try { vid.currentTime = Math.min(segState.timeSec, Math.max(0, (vid.duration || segState.timeSec) - 0.01)); } catch { /* ignore */ }
        }
        if (segState.playing && vid.paused) {
          vid.play().catch(() => {});
        } else if (!segState.playing && !vid.paused) {
          vid.pause();
        }
      }
    }

    // 4. Effects, Captions, Interactions, Companion, Scrubber
    renderEffectsOnly(nowMs);
    renderCaptions(nowMs);
    renderInteractions(nowMs);
    scrubber.update(nowMs, manifest.duration_ms, manifest.chapters);
    companion.setActiveTime(nowMs, playing);
    timeLabel.textContent = `${formatTimeMs(nowMs)} / ${formatTimeMs(manifest.duration_ms)}`;

    const chs = manifest.chapters ?? [];
    const ch = companion.getActiveChapter();
    if (ch) {
      const idxStr = String(ch.index).padStart(2, '0');
      const totalStr = String(chs.length).padStart(2, '0');
      chapterPill.textContent = `${idxStr}/${totalStr} · ${ch.title} ▾`;
      const chPos = chs.findIndex(c => c.id === ch.id);
      prevBtn.disabled = chPos <= 0;
      nextBtn.disabled = chPos < 0 || chPos >= chs.length - 1;
      if (ch.id !== lastChapterId) {
        lastChapterId = ch.id;
        emitParent('webvideo:chapter', { chapterId: ch.id, index: ch.index, title: ch.title, startMs: ch.start_ms });
      }
    } else {
      prevBtn.disabled = true;
      nextBtn.disabled = true;
    }
  }

  function emitState(status: string): void {
    emitParent('webvideo:state', {
      status,
      elapsedMs: Math.round(elapsedMs),
      durationMs: manifest.duration_ms,
      chapterId: lastChapterId,
      cutId: activeCut?.id,
      lang: manifest.lang,
      playbackRate,
      muted,
    });
  }

  function tick(ts: number): void {
    if (!playing) return;
    if (lastTickTs > 0) {
      const delta = Math.min(100, ts - lastTickTs) * playbackRate;
      elapsedMs += delta;
    }
    lastTickTs = ts;

    if (activeCutIntervals.length > 0) {
      const next = nextCutTimestamp(activeCutIntervals, elapsedMs);
      if (next.ended) {
        if (loop) {
          elapsedMs = activeCutIntervals[0].startMs;
          triggeredPauses.clear();
          syncAudio(elapsedMs, true);
        } else {
          elapsedMs = next.timeMs;
          pause();
          emitParent('webvideo:ended', { elapsedMs: Math.round(elapsedMs) });
          return;
        }
      } else if (next.timeMs !== elapsedMs) {
        elapsedMs = next.timeMs;
        syncAudio(elapsedMs, true);
      }
    } else if (elapsedMs >= manifest.duration_ms) {
      if (loop) {
        elapsedMs = 0;
        triggeredPauses.clear();
        syncAudio(0, true);
      } else {
        elapsedMs = manifest.duration_ms;
        renderFrame(elapsedMs, false);
        pause();
        emitParent('webvideo:ended', { elapsedMs: Math.round(elapsedMs) });
        return;
      }
    }

    syncAudio(elapsedMs, false);
    renderFrame(elapsedMs, false);
    rafId = requestAnimationFrame(tick);
  }

  function play(): void {
    if (elapsedMs >= manifest.duration_ms) {
      elapsedMs = activeCutIntervals[0]?.startMs ?? 0;
      triggeredPauses.clear();
    }
    playing = true;
    heroBtn.hidden = true;
    playBtn.classList.add('alt');
    playBtn.setAttribute('aria-label', 'Pause');
    lastTickTs = performance.now();
    ensureAudioContext();
    syncAudio(elapsedMs, true);
    renderFrame(elapsedMs, false);
    emitState('playing');
    resetIdleTimer();
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tick);
  }

  function pause(): void {
    playing = false;
    playBtn.classList.remove('alt');
    playBtn.setAttribute('aria-label', 'Play');
    cancelAnimationFrame(rafId);
    stopAllAudio();
    renderFrame(elapsedMs, false);
    resetIdleTimer();
    emitState('paused');
  }

  function seek(ms: number): void {
    elapsedMs = clamp(ms, 0, manifest.duration_ms);
    triggeredPauses.clear();
    if (playing) syncAudio(elapsedMs, true);
    renderFrame(elapsedMs, true);
    emitState(playing ? 'playing' : 'paused');
  }

  function setRate(rate: number): void {
    playbackRate = clamp(rate, 0.25, 4);
    rateSelect.value = String(playbackRate);
    savePrefs({ rate: playbackRate });
    if (playing) syncAudio(elapsedMs, false);
    emitState(playing ? 'playing' : 'paused');
  }

  function setMuted(nextMuted: boolean): void {
    muted = nextMuted;
    muteBtn.classList.toggle('alt', muted);
    if (masterGain && audioCtx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : volume, audioCtx.currentTime, 0.015);
    }
    renderFrame(elapsedMs, false);
    emitState(playing ? 'playing' : 'paused');
  }

  function setVolume(nextVol: number): void {
    volume = clamp(nextVol, 0, 1);
    volumeInput.value = String(volume);
    savePrefs({ volume });
    if (volume > 0 && muted) setMuted(false);
    else if (masterGain && audioCtx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : volume, audioCtx.currentTime, 0.015);
    }
  }

  function jumpToChapter(chapterId: string): void {
    const ch = (manifest.chapters ?? []).find(c => c.id === chapterId);
    if (ch) {
      seek(ch.start_ms);
      return;
    }
    const vis = manifest.visuals.find(v => v.id === chapterId);
    if (vis) seek(vis.start_ms);
  }

  function stepChapter(dir: -1 | 1): void {
    const chs = manifest.chapters ?? [];
    if (chs.length === 0) return;
    let idx = chs.findIndex(c => elapsedMs >= c.start_ms && elapsedMs < c.end_ms);
    if (idx < 0) idx = 0;
    const nextIdx = clamp(idx + dir, 0, chs.length - 1);
    seek(chs[nextIdx].start_ms);
  }

  function setCut(cutId: string): void {
    const found = (manifest.cuts ?? []).find(c => c.id === cutId);
    activeCut = found;
    activeCutIntervals = resolveCutIntervals(manifest.chapters, found);
    companion.setCuts(manifest.cuts ?? [], found?.id);
    if (activeCutIntervals.length > 0) {
      const next = nextCutTimestamp(activeCutIntervals, elapsedMs);
      if (next.ended || next.timeMs !== elapsedMs) seek(activeCutIntervals[0].startMs);
    }
    emitState(playing ? 'playing' : 'paused');
  }

  async function switchLocale(lang: string): Promise<void> {
    const target = (manifest.locales ?? []).find(l => l.lang.toLowerCase() === lang.toLowerCase());
    if (!target) return;
    const prevChapterId = lastChapterId;
    const wasPlaying = playing;
    pause();
    try {
      manifestUrl = new URL(target.src, manifestUrl);
      manifest = await fetchManifest(manifestUrl);
      activeLang = manifest.lang ?? target.lang;
      buildLayers();
      resizeStage();
      if (prevChapterId) jumpToChapter(prevChapterId);
      else seek(0);
      if (wasPlaying) play();
    } catch (err) {
      emitParent('webvideo:error', { message: err instanceof Error ? err.message : String(err) });
    }
  }

  // Wire UI controls
  heroBtn.addEventListener('click', e => {
    e.stopPropagation();
    closeMenus();
    play();
  });
  stageEl.addEventListener('click', () => {
    closeMenus();
    if (playing) pause();
    else play();
  });
  playBtn.addEventListener('click', () => (playing ? pause() : play()));
  prevBtn.addEventListener('click', () => stepChapter(-1));
  nextBtn.addEventListener('click', () => stepChapter(1));
  chapterPill.addEventListener('click', () => {
    setPanelOpen(true);
    companion.setTab('chapters');
  });
  musicBtn.addEventListener('click', e => {
    e.stopPropagation();
    const nextHidden = !musicMenu.hidden;
    closeMenus();
    musicMenu.hidden = nextHidden;
    musicBtn.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
  });
  musicVolInput.addEventListener('input', () => {
    musicVolume = clamp(Number(musicVolInput.value), 0, 1);
    if (musicVolume > 0 && musicMuted) {
      musicMuted = false;
      musicMuteCheck.checked = false;
    }
    savePrefs({ musicVolume, musicMuted });
    if (playing) syncAudio(elapsedMs, false);
  });
  musicMuteCheck.addEventListener('change', () => {
    musicMuted = musicMuteCheck.checked;
    savePrefs({ musicMuted });
    if (playing) syncAudio(elapsedMs, false);
  });
  muteBtn.addEventListener('click', () => setMuted(!muted));
  volumeInput.addEventListener('input', () => setVolume(Number(volumeInput.value)));
  rateSelect.addEventListener('change', () => setRate(Number(rateSelect.value)));
  ccBtn.addEventListener('click', () => {
    captionsEnabled = !captionsEnabled;
    ccBtn.setAttribute('aria-pressed', captionsEnabled ? 'true' : 'false');
    savePrefs({ captions: captionsEnabled });
    renderCaptions(elapsedMs);
  });
  ccSelect.addEventListener('change', () => {
    selectedCaptionLang = ccSelect.value;
    captionsEnabled = true;
    ccBtn.setAttribute('aria-pressed', 'true');
    savePrefs({ captions: true });
    renderCaptions(elapsedMs);
  });
  langSelect.addEventListener('change', () => void switchLocale(langSelect.value));
  panelBtn.addEventListener('click', () => setPanelOpen(!workspace.classList.contains('panel-open')));

  let fullscreenBusy = false;
  let fullscreenBusyTimer: number | undefined;
  const clearFullscreenBusy = (): void => {
    fullscreenBusy = false;
    if (fullscreenBusyTimer !== undefined) {
      clearTimeout(fullscreenBusyTimer);
      fullscreenBusyTimer = undefined;
    }
  };
  const runFullscreenOp = (fn: (() => Promise<void> | void) | undefined): Promise<void> => {
    if (!fn) return Promise.resolve();
    try {
      const res = fn();
      if (res && typeof (res as Promise<void>).then === 'function') {
        return (res as Promise<void>).catch(() => {});
      }
    } catch { /* ignore */ }
    return Promise.resolve();
  };
  const toggleFullscreenTarget = (target: HTMLElement): void => {
    if (fullscreenBusy) return;
    const doc = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => Promise<void> | void };
    const el = target as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
    const active = doc.fullscreenElement ?? doc.webkitFullscreenElement;
    const exitFn = doc.exitFullscreen ? () => doc.exitFullscreen() : doc.webkitExitFullscreen ? () => doc.webkitExitFullscreen!() : undefined;
    const enterFn = el.requestFullscreen ? () => el.requestFullscreen() : el.webkitRequestFullscreen ? () => el.webkitRequestFullscreen!() : undefined;
    fullscreenBusy = true;
    fullscreenBusyTimer = window.setTimeout(clearFullscreenBusy, 600);
    if (active === target) {
      void runFullscreenOp(exitFn);
    } else if (active) {
      // On WebKit/iPadOS, exiting fullscreen first avoids re-entrant fullscreen deadlocks
      if (typeof doc.exitFullscreen === 'function' && typeof el.requestFullscreen === 'function') {
        void runFullscreenOp(exitFn).then(() => runFullscreenOp(enterFn));
      } else {
        void runFullscreenOp(exitFn);
      }
    } else {
      void runFullscreenOp(enterFn);
    }
  };
  fsBtn.addEventListener('click', () => toggleFullscreenTarget(root));
  fsStageBtn.addEventListener('click', () => toggleFullscreenTarget(stageWrap));
  const syncFullscreenButtons = (): void => {
    clearFullscreenBusy();
    const doc = document as Document & { webkitFullscreenElement?: Element };
    const active = doc.fullscreenElement ?? doc.webkitFullscreenElement;
    fsBtn.classList.toggle('alt', active === root);
    fsStageBtn.classList.toggle('alt', active === stageWrap);
    scheduleResize();
    window.setTimeout(scheduleResize, 120);
  };
  document.addEventListener('fullscreenchange', syncFullscreenButtons);
  document.addEventListener('webkitfullscreenchange', syncFullscreenButtons);

  function populateShareChapters(cut: WebVideoCut | undefined): void {
    const allChapters = manifest.chapters ?? [];
    const allowed = cut ? allChapters.filter(ch => cut.chapters.includes(ch.id)) : allChapters;
    const prev = shareChapterSelect.value;
    shareChapterSelect.hidden = allowed.length === 0;
    shareChapterSelect.innerHTML = '';
    if (allowed.length === 0) return;
    const startOpt = document.createElement('option');
    startOpt.value = '';
    startOpt.textContent = 'Beginning';
    shareChapterSelect.appendChild(startOpt);
    for (const ch of allowed) {
      const opt = document.createElement('option');
      opt.value = ch.id;
      opt.textContent = `${ch.index}. ${ch.title}`;
      shareChapterSelect.appendChild(opt);
    }
    shareChapterSelect.value = allowed.some(ch => ch.id === prev) ? prev : '';
  }

  function isTimeInCut(timeMs: number, cut: WebVideoCut | undefined): boolean {
    if (!cut) return true;
    return resolveCutIntervals(manifest.chapters, cut).some(seg => timeMs >= seg.startMs && timeMs < seg.endMs);
  }

  function updateShareUrl(): void {
    const u = new URL(location.href);
    const sec = Math.floor(elapsedMs / 1000);
    shareTimeLabel.textContent = `Start at ${formatTimeMs(elapsedMs)}`;

    const chosenCutId = shareCutSelect.hidden ? '' : shareCutSelect.value;
    const chosenCut = chosenCutId ? (manifest.cuts ?? []).find(c => c.id === chosenCutId) : undefined;
    const chosenChapterId = shareChapterSelect.hidden ? '' : shareChapterSelect.value;
    const chapterInCut = !chosenCut || (chosenChapterId ? chosenCut.chapters.includes(chosenChapterId) : true);
    const timeInCut = isTimeInCut(elapsedMs, chosenCut);

    if (chosenChapterId && chapterInCut) u.searchParams.set('chapter', chosenChapterId);
    else u.searchParams.delete('chapter');

    if (shareTimeCheck.checked && sec > 0 && timeInCut) u.searchParams.set('t', String(sec));
    else u.searchParams.delete('t');

    if (sharePanelCheck.checked) {
      u.searchParams.set('panel', '1');
      const tabNow = companion.getTab();
      if (tabNow !== 'all') u.searchParams.set('tab', tabNow);
      else u.searchParams.delete('tab');
    } else {
      u.searchParams.delete('panel');
      u.searchParams.delete('tab');
    }

    if (!shareCaptionsRow.hidden && shareCaptionsCheck.checked) u.searchParams.set('captions', '1');
    else u.searchParams.delete('captions');

    if (chosenCut) u.searchParams.set('cut', chosenCut.id);
    else u.searchParams.delete('cut');
    if (manifest.lang) u.searchParams.set('lang', manifest.lang);
    shareUrlInput.value = u.href;
  }

  shareBtn.addEventListener('click', e => {
    e.stopPropagation();
    const nextHidden = !shareMenu.hidden;
    closeMenus();
    shareMenu.hidden = nextHidden;
    shareBtn.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
    if (!shareMenu.hidden) {
      shareCutSelect.value = activeCut?.id ?? '';
      populateShareChapters(activeCut);
      shareChapterSelect.value = lastChapterId && (!activeCut || activeCut.chapters.includes(lastChapterId)) ? lastChapterId : '';
      shareTimeCheck.checked = elapsedMs >= 1000 && isTimeInCut(elapsedMs, activeCut);
      sharePanelCheck.checked = workspace.classList.contains('panel-open');
      shareCaptionsCheck.checked = captionsEnabled;
      updateShareUrl();
    }
  });
  shareChapterSelect.addEventListener('change', () => {
    if (shareChapterSelect.value !== (lastChapterId ?? '')) {
      shareTimeCheck.checked = false;
    }
    updateShareUrl();
  });
  shareTimeCheck.addEventListener('change', updateShareUrl);
  sharePanelCheck.addEventListener('change', updateShareUrl);
  shareCaptionsCheck.addEventListener('change', updateShareUrl);
  shareCutSelect.addEventListener('change', () => {
    const chosenCut = shareCutSelect.value ? (manifest.cuts ?? []).find(c => c.id === shareCutSelect.value) : undefined;
    populateShareChapters(chosenCut);
    if (!isTimeInCut(elapsedMs, chosenCut) || shareCutSelect.value !== (activeCut?.id ?? '')) {
      shareTimeCheck.checked = false;
    }
    updateShareUrl();
  });
  shareUrlInput.addEventListener('click', () => shareUrlInput.select());
  shareCopyBtn.addEventListener('click', () => {
    void copyText(shareUrlInput.value).then(ok => {
      shareCopyBtn.textContent = ok ? 'Copied' : 'Copy link';
      setTimeout(() => { shareCopyBtn.textContent = 'Copy link'; }, 1400);
    });
  });

  settingsBtn.addEventListener('click', e => {
    e.stopPropagation();
    const nextHidden = !settingsMenu.hidden;
    closeMenus();
    settingsMenu.hidden = nextHidden;
    settingsBtn.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
  });
  restartBtn.addEventListener('click', () => {
    closeMenus();
    seek(activeCutIntervals[0]?.startMs ?? 0);
    play();
  });
  cinemaCheck.addEventListener('change', () => setCinemaMode(cinemaCheck.checked));
  themeSelect.addEventListener('change', () => {
    const val = themeSelect.value === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = val;
    savePrefs({ theme: val });
  });
  accentInput.addEventListener('input', () => {
    customAccent = normalizeHexColor(accentInput.value);
    if (customAccent) {
      applyAccent();
      savePrefs({ accent: customAccent });
    }
  });
  guideBtn.addEventListener('click', () => {
    closeMenus();
    if (!guideDialog.open) guideDialog.showModal();
  });
  guideCloseBtn.addEventListener('click', () => guideDialog.close());
  guideDialog.addEventListener('click', e => {
    if (e.target === guideDialog) guideDialog.close();
  });

  document.addEventListener('click', e => {
    const target = e.target as Node | null;
    if (!target) return;
    if (!shareMenu.hidden && !shareMenu.contains(target) && !shareBtn.contains(target)) {
      shareMenu.hidden = true;
      shareBtn.setAttribute('aria-expanded', 'false');
    }
    if (!settingsMenu.hidden && !settingsMenu.contains(target) && !settingsBtn.contains(target)) {
      settingsMenu.hidden = true;
      settingsBtn.setAttribute('aria-expanded', 'false');
    }
    if (!musicMenu.hidden && !musicMenu.contains(target) && !musicBtn.contains(target)) {
      musicMenu.hidden = true;
      musicBtn.setAttribute('aria-expanded', 'false');
    }
  });

  function handleShortcutKey(key: string): void {
    switch (key) {
      case ' ':
        if (playing) pause(); else play();
        break;
      case 'ArrowLeft':
        seek(elapsedMs - 5000);
        break;
      case 'ArrowRight':
        seek(elapsedMs + 5000);
        break;
      case '[':
        stepChapter(-1);
        break;
      case ']':
        stepChapter(1);
        break;
      case 'm': case 'M':
        setMuted(!muted);
        break;
      case 'c': case 'C':
        if ((manifest.captions?.length ?? 0) > 0) ccBtn.click();
        break;
      case 't': case 'T':
        setPanelOpen(!workspace.classList.contains('panel-open'));
        break;
      case '/':
        setPanelOpen(true);
        companion.focusSearch();
        break;
      case 'f': case 'F':
        fsBtn.click();
        break;
      case 's': case 'S':
        fsStageBtn.click();
        break;
      case '?':
        closeMenus();
        if (guideDialog.open) guideDialog.close();
        else guideDialog.showModal();
        break;
      case 'Escape':
        closeMenus();
        if (guideDialog.open) guideDialog.close();
        break;
    }
  }

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    const tag = el?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === ' ' && el?.closest('button, a, summary, [role="button"], [role="tab"]')) return;
    if ([' ', 'ArrowLeft', 'ArrowRight', '[', ']', '/', '?'].includes(e.key)) e.preventDefault();
    handleShortcutKey(e.key);
  });

  // Initialize layers, apply initial deep link (?chapter= / ?t=), and render
  buildLayers();
  resizeStage();

  let startMs = 0;
  if (query.chapter) {
    const ch = (manifest.chapters ?? []).find(c => c.id === query.chapter);
    if (ch) startMs = ch.start_ms;
    else {
      const vis = manifest.visuals.find(v => v.id === query.chapter);
      if (vis) startMs = vis.start_ms;
    }
  }
  if (query.startSec !== undefined) {
    const tMs = query.startSec * 1000;
    // If ?t= falls in the same whole second as the selected chapter start, don't start before chapter start
    if (query.chapter && Math.floor(tMs / 1000) === Math.floor(startMs / 1000)) {
      startMs = Math.max(startMs, tMs);
    } else {
      startMs = tMs;
    }
  }
  elapsedMs = clamp(startMs, 0, manifest.duration_ms);
  renderFrame(elapsedMs, true);

  emitParent('webvideo:ready', {
    status: 'ready',
    elapsedMs: Math.round(elapsedMs),
    durationMs: manifest.duration_ms,
    chapterId: lastChapterId,
    cutId: activeCut?.id,
    lang: manifest.lang,
    playbackRate,
    muted,
  });

  if (query.autoplay) {
    play();
  }
}

if (typeof document !== 'undefined') {
  const root = document.getElementById('webvideo-root');
  if (root) {
    void mountWebVideoPlayer(root);
  }
}
