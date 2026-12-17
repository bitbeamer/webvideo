import type {
  EffectTarget,
  HtmlVisual,
  ImageVisual,
  NormalizedBox,
  SvgVisual,
  VideoVisual,
  WebVideoAudioClip,
  WebVideoEffect,
  WebVideoInteraction,
  WebVideoManifest,
  WebVideoMeasuredGeometry,
  WebVideoStepMediaSync,
  WebVideoSubVisual,
  WebVideoVisual,
} from './contracts.js';
import { isWebVideoManifest, validateWebVideoManifest } from './contracts.js';
import { resolveHttpUrl, resolveSameOriginHtmlUrl } from './urls.js';
import {
  assertValidSubVideoNesting,
  clamp,
  computeLayerStackOrder,
  DEFAULT_MAX_NESTING_DEPTH,
  evaluateAudioClipGain,
  evaluateAudioClipPan,
  evaluateCamera,
  evaluateSoundtrackGain,
  evaluateSubVideoClock,
  evaluateVideoSegmentTime,
  evaluateVisualState,
  findTriggeredInteractionPause,
  formatMaskCss,
  FULL_STAGE_BOX,
  mapChildTimeToParent,
  projectChildSpeechWindows,
  resolveCutIntervals,
  validateVisualParentGraph,
  type CutInterval,
  type SpeechWindow,
} from './motion.js';
import { paintWebVideoEffects, type GeometryResolver } from './effects.js';
import {
  isAllowedMessageOrigin,
  parseExpectedOrigin,
  parseViewApplied,
  parseViewGeometry,
  parseViewKey,
  parseViewNavigate,
} from './bridge.js';

interface HtmlPoolEntry {
  src: string;
  expectedOrigin?: string;
  iframe: HTMLIFrameElement;
  wrapper: HTMLDivElement;
  effectCanvas: HTMLCanvasElement;
  loaded: boolean;
  ready: boolean;
  assignedVisualId?: string;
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

interface SubVideoEntry {
  visual: WebVideoSubVisual;
  wrapper: HTMLDivElement;
  inner: HTMLDivElement;
  subStageEl: HTMLDivElement;
  effectCanvas: HTMLCanvasElement;
  stage?: WebVideoStage;
  cutIntervals?: CutInterval[];
  gainNode?: GainNode;
  lastActive?: boolean;
  lastRenderedChildMs?: number;
  lastAudioParentMs?: number;
  lastAudioChildMs?: number;
  error?: string;
}

interface ActiveAudioSource {
  clip: WebVideoAudioClip;
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner?: StereoPannerNode;
}

export interface WebVideoStageHost {
  ensureAudioContext: () => AudioContext | undefined;
  getAudioContext?: () => AudioContext | undefined;
  getDestinationNode: () => AudioNode | undefined;
  getAudioState: () => {
    elapsedMs: number;
    playing: boolean;
    rate: number;
    muted: boolean;
    volume: number;
    musicMuted: boolean;
    musicVolume: number;
  };
  onInteractionAction?: (
    inter: WebVideoInteraction,
    action: WebVideoInteraction['action'],
    choice?: { label: string; chapter?: string; at_ms?: number; url?: string },
  ) => void;
  onPauseRequest?: (pauseAtMs?: number) => void;
  onNavigate?: (targetMs: number) => void;
  onShortcutKey?: (key: string) => void;
  onSubStageLoaded?: () => void;
}

export interface WebVideoStageOptions {
  manifest: WebVideoManifest;
  manifestUrl: URL;
  proxyOrigin?: string;
  stageEl: HTMLElement;
  stageGroup?: HTMLElement;
  frameGroup?: HTMLElement;
  stageEffectsCanvas?: HTMLCanvasElement;
  interactionsHost?: HTMLElement;
  ancestorUrls: ReadonlySet<string>;
  depth: number;
  maxDepth?: number;
  playSoundtrack: boolean;
  host: WebVideoStageHost;
}

export interface WebVideoStage {
  readonly manifest: WebVideoManifest;
  readonly manifestUrl: URL;
  readonly stageEl: HTMLElement;
  resize: (widthPx: number, heightPx: number) => boolean;
  renderFrame: (
    nowMs: number,
    isSeek: boolean,
    playing: boolean,
    playbackRate: number,
    muted: boolean,
    volume: number,
  ) => void;
  renderEffectsOnly: (nowMs: number) => void;
  syncAudio: (
    nowMs: number,
    playing: boolean,
    playbackRate: number,
    forceRestart: boolean,
    volumeScale?: number,
    mutedOverride?: boolean,
  ) => void;
  stopAllAudio: () => void;
  suspendMedia: () => void;
  preloadAudio: (decode?: boolean) => Promise<void>;
  isAudioReady: () => boolean;
  handleWindowMessage: (event: MessageEvent) => boolean;
  getProjectedSpeechWindows: () => SpeechWindow[];
  resetInteractionPauses: () => void;
  resetInteractionClock: () => void;
  destroy: () => void;
}

function setIfChanged(rec: Record<string, string>, prop: string, val: string): void {
  if (rec[prop] !== val) rec[prop] = val;
}

export function createWebVideoStage(options: WebVideoStageOptions): WebVideoStage {
  const {
    manifest,
    manifestUrl,
    stageEl,
    ancestorUrls,
    depth,
    playSoundtrack,
    host,
  } = options;
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_NESTING_DEPTH;

  const stageGroup = options.stageGroup ?? (() => {
    const el = document.createElement('div');
    el.className = 'wv-stage-group';
    stageEl.appendChild(el);
    return el;
  })();
  const stageEffectsCanvas = options.stageEffectsCanvas ?? (() => {
    const el = document.createElement('canvas');
    el.className = 'wv-stage-effects';
    stageGroup.appendChild(el);
    return el;
  })();
  const frameGroup = options.frameGroup ?? (() => {
    const el = document.createElement('div');
    el.className = 'wv-frame-group';
    stageEl.appendChild(el);
    return el;
  })();
  const interactionsHost = options.interactionsHost ?? (() => {
    const el = document.createElement('div');
    el.className = 'wv-interactions';
    stageEl.appendChild(el);
    return el;
  })();

  let destroyed = false;
  let stagePxW = manifest.viewport.width;
  let stagePxH = manifest.viewport.height;
  let lastRenderedNowMs = 0;
  let lastInteractionPlayMs: number | undefined;
  const stackOrder = computeLayerStackOrder(manifest.visuals);
  stageEffectsCanvas.style.zIndex = String(stackOrder.stageEffectsZ);

  const htmlPool: HtmlPoolEntry[] = [];
  const mediaLayers = new Map<string, MediaLayerEntry>();
  const subVideos = new Map<string, SubVideoEntry>();
  const imageCache = new Map<string, HTMLImageElement>();
  const visualsById = new Map<string, WebVideoVisual>();
  const visualsWithEffects = new Set<string>();
  const triggeredPauses = new Set<string>();
  const renderedInteractionIds = new Set<string>();

  const audioBufferCache = new Map<string, AudioBuffer>();
  const failedAudioUrls = new Set<string>();
  const rawAudioCache = new Map<string, ArrayBuffer>();
  const pendingAudioFetches = new Map<string, Promise<ArrayBuffer | undefined>>();
  const pendingAudioDecodes = new Map<string, Promise<void>>();
  const activeAudioSources = new Map<string, ActiveAudioSource>();
  let soundtrackBuffer: AudioBuffer | undefined;
  let soundtrackSource: AudioBufferSourceNode | undefined;
  let soundtrackGain: GainNode | undefined;
  let soundtrackStartOffsetSec = 0;
  let measureSeq = 0;
  let layoutGen = 0;
  const pendingMeasureVisual = new Map<string, {
    entry: HtmlPoolEntry;
    visualId: string;
    view?: string | number;
    step?: number | string;
    layoutGen: number;
    targetIds: Set<string>;
  }>();

  function retirePendingMeasurements(entry?: HtmlPoolEntry): void {
    if (!entry) {
      pendingMeasureVisual.clear();
      return;
    }
    for (const [reqId, pending] of pendingMeasureVisual.entries()) {
      if (pending.entry === entry) pendingMeasureVisual.delete(reqId);
    }
  }

  const assetUrl = (rel: string): string => new URL(rel, manifestUrl).href;
  const allowedProxyOrigin = (
    options.proxyOrigin
    && typeof window !== 'undefined'
    && manifestUrl.origin === window.location.origin
  ) ? options.proxyOrigin : undefined;
  const htmlViewUrl = (rel: string): string | undefined => resolveSameOriginHtmlUrl(rel, manifestUrl, allowedProxyOrigin)?.href;

  function createLayerDom(space: 'stage' | 'frame', wrapperZ: number, effectZ: number): { wrapper: HTMLDivElement; effectCanvas: HTMLCanvasElement } {
    const wrapper = document.createElement('div');
    wrapper.className = 'wv-layer';
    wrapper.style.zIndex = String(wrapperZ);
    wrapper.style.display = 'none';
    const effectCanvas = document.createElement('canvas');
    effectCanvas.className = 'wv-effect-canvas';
    effectCanvas.width = 1;
    effectCanvas.height = 1;
    effectCanvas.style.zIndex = String(effectZ);
    effectCanvas.style.display = 'none';
    const parent = space === 'frame' ? frameGroup : stageGroup;
    parent.appendChild(wrapper);
    parent.appendChild(effectCanvas);
    return { wrapper, effectCanvas };
  }

  function needsDomMeasurement(target: EffectTarget | undefined): boolean {
    return Boolean(target && (target.selector || target.text));
  }

  function requestHtmlMeasurements(entry: HtmlPoolEntry, visualId: string): void {
    const targets: Array<{ id: string; target: EffectTarget }> = [];
    for (const eff of manifest.effects ?? []) {
      if (eff.visual !== visualId) continue;
      if ('target' in eff && needsDomMeasurement(eff.target)) targets.push({ id: eff.id, target: eff.target });
      if ('targets' in eff) {
        eff.targets.forEach((t, idx) => {
          if (needsDomMeasurement(t)) targets.push({ id: `${eff.id}:${idx}`, target: t });
        });
      }
      if ('from' in eff && 'target' in eff.from && needsDomMeasurement(eff.from.target)) {
        targets.push({ id: `${eff.id}:from`, target: eff.from.target });
      }
      if ('to' in eff && 'target' in eff.to && needsDomMeasurement(eff.to.target)) {
        targets.push({ id: `${eff.id}:to`, target: eff.to.target });
      }
      if ('points' in eff) {
        eff.points.forEach((pt, idx) => {
          if ('target' in pt && needsDomMeasurement(pt.target)) targets.push({ id: `${eff.id}:pt:${idx}`, target: pt.target });
        });
      }
    }
    if (targets.length === 0) return;
    for (const [reqId, pending] of pendingMeasureVisual.entries()) {
      if (pending.entry !== entry) continue;
      if (
        pending.visualId === visualId
        && pending.view === entry.lastView
        && pending.step === entry.lastStep
        && pending.layoutGen === layoutGen
      ) {
        // Coalesce while an identical assignment and layout already has an in-flight measurement
        return;
      }
      pendingMeasureVisual.delete(reqId);
    }
    const requestId = `m-${depth}-${++measureSeq}`;
    pendingMeasureVisual.set(requestId, {
      entry,
      visualId,
      view: entry.lastView,
      step: entry.lastStep,
      layoutGen,
      targetIds: new Set(targets.map(t => t.id)),
    });
    entry.iframe.contentWindow?.postMessage({
      type: 'webvideo:measure',
      requestId,
      view: entry.lastView,
      step: entry.lastStep,
      targets,
    }, '*');
  }

  async function loadSubVideo(sub: SubVideoEntry): Promise<void> {
    const v = sub.visual;
    try {
      let childUrl = resolveHttpUrl(v.src, manifestUrl);
      if (!childUrl) throw new Error(`Unsupported nested WebVideo URL: ${v.src}`);
      let canonical = assertValidSubVideoNesting(childUrl.href, ancestorUrls, depth + 1, maxDepth);
      const res = await fetch(childUrl.href);
      if (!res.ok) throw new Error(`HTTP ${res.status} loading ${childUrl.href}`);
      if (res.url) {
        const resolvedFinal = resolveHttpUrl(res.url, childUrl);
        if (!resolvedFinal) throw new Error(`Unsupported redirected nested WebVideo URL: ${res.url}`);
        childUrl = resolvedFinal;
        canonical = assertValidSubVideoNesting(childUrl.href, ancestorUrls, depth + 1, maxDepth);
      }
      const data: unknown = await res.json();
      const validationErr = validateWebVideoManifest(data);
      if (validationErr || !isWebVideoManifest(data)) {
        throw new Error(`Nested manifest "${childUrl.href}" is invalid: ${validationErr ?? 'failed validation'}`);
      }
      let childManifest: WebVideoManifest = data;
      if (v.lang && childManifest.locales && v.lang.toLowerCase() !== (childManifest.lang ?? '').toLowerCase()) {
        const loc = childManifest.locales.find(l => l.lang.toLowerCase() === v.lang!.toLowerCase());
        if (loc) {
          const nextChildUrl = resolveHttpUrl(loc.src, childUrl);
          if (!nextChildUrl) throw new Error(`Unsupported nested locale URL: ${loc.src}`);
          childUrl = nextChildUrl;
          canonical = assertValidSubVideoNesting(childUrl.href, ancestorUrls, depth + 1, maxDepth);
          const locRes = await fetch(childUrl.href);
          if (!locRes.ok) throw new Error(`HTTP ${locRes.status} loading ${childUrl.href}`);
          if (locRes.url) {
            const resolvedLocFinal = resolveHttpUrl(locRes.url, childUrl);
            if (!resolvedLocFinal) throw new Error(`Unsupported redirected nested locale URL: ${locRes.url}`);
            childUrl = resolvedLocFinal;
            canonical = assertValidSubVideoNesting(childUrl.href, ancestorUrls, depth + 1, maxDepth);
          }
          const locData: unknown = await locRes.json();
          const locErr = validateWebVideoManifest(locData);
          if (locErr || !isWebVideoManifest(locData)) {
            throw new Error(`Nested localized manifest "${childUrl.href}" is invalid: ${locErr ?? 'failed validation'}`);
          }
          childManifest = locData;
        }
      }
      validateVisualParentGraph(childManifest.visuals);
      if (destroyed) return;

      const childCut = v.cut ? childManifest.cuts?.find(c => c.id === v.cut) : undefined;
      sub.cutIntervals = childCut ? resolveCutIntervals(childManifest.chapters, childCut) : undefined;

      const nextAncestors = new Set(ancestorUrls);
      nextAncestors.add(canonical);

      const childStage = createWebVideoStage({
        manifest: childManifest,
        manifestUrl: childUrl,
        proxyOrigin: allowedProxyOrigin,
        stageEl: sub.subStageEl,
        ancestorUrls: nextAncestors,
        depth: depth + 1,
        maxDepth,
        playSoundtrack: Boolean(v.soundtrack),
        host: {
          ensureAudioContext: host.ensureAudioContext,
          getAudioContext: host.getAudioContext,
          getDestinationNode: () => {
            const ctx = host.ensureAudioContext();
            const parentDest = host.getDestinationNode();
            if (!ctx || !parentDest) return undefined;
            if (!sub.gainNode) {
              sub.gainNode = ctx.createGain();
              sub.gainNode.gain.value = v.muted ? 0 : clamp(v.volume ?? 1, 0, 2);
              sub.gainNode.connect(parentDest);
            }
            return sub.gainNode;
          },
          getAudioState: host.getAudioState,
          onInteractionAction: (inter, action, choice) => {
            const resolveChildChapterMs = (id: string): number | undefined => {
              const ch = (childManifest.chapters ?? []).find(c => c.id === id);
              if (ch) return ch.start_ms;
              const vis = childManifest.visuals.find(item => item.id === id);
              return vis?.start_ms;
            };
            const mappedEndMs = mapChildTimeToParent(v, inter.end_ms, sub.cutIntervals) ?? v.end_ms;
            const mappedInter: WebVideoInteraction = { ...inter, end_ms: mappedEndMs };
            if (choice) {
              if (choice.url) {
                host.onInteractionAction?.(mappedInter, action, choice);
                return;
              }
              const childTarget = choice.chapter
                ? resolveChildChapterMs(choice.chapter)
                : typeof choice.at_ms === 'number' ? choice.at_ms : undefined;
              const parentMs = childTarget !== undefined ? mapChildTimeToParent(v, childTarget, sub.cutIntervals) : undefined;
              host.onInteractionAction?.(
                mappedInter,
                action,
                parentMs !== undefined ? { label: choice.label, at_ms: parentMs } : { label: choice.label },
              );
              return;
            }
            if (action?.type === 'seek') {
              const childTarget = action.chapter
                ? resolveChildChapterMs(action.chapter)
                : typeof action.at_ms === 'number' ? action.at_ms : undefined;
              const parentMs = childTarget !== undefined ? mapChildTimeToParent(v, childTarget, sub.cutIntervals) : undefined;
              if (parentMs !== undefined) {
                host.onInteractionAction?.(mappedInter, { type: 'seek', at_ms: parentMs });
              }
              return;
            }
            host.onInteractionAction?.(mappedInter, action);
          },
          onPauseRequest: childPauseAtMs => {
            const parentMs = childPauseAtMs !== undefined
              ? mapChildTimeToParent(v, childPauseAtMs, sub.cutIntervals, lastRenderedNowMs)
              : undefined;
            host.onPauseRequest?.(parentMs);
          },
          onNavigate: childTargetMs => {
            const parentMs = mapChildTimeToParent(v, childTargetMs, sub.cutIntervals);
            if (parentMs !== undefined) host.onNavigate?.(parentMs);
          },
          onShortcutKey: host.onShortcutKey,
          onSubStageLoaded: host.onSubStageLoaded,
        },
      });
      sub.stage = childStage;
      void childStage.preloadAudio();
      host.onSubStageLoaded?.();
    } catch (err) {
      sub.error = err instanceof Error ? err.message : String(err);
    }
  }

  // Build layers once for this manifest
  for (const v of manifest.visuals) visualsById.set(v.id, v);
  for (const eff of manifest.effects ?? []) {
    if (eff.visual) visualsWithEffects.add(eff.visual);
  }
  stageEl.style.background = manifest.background ?? '#0b0f19';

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

  const sortedVisuals = [...manifest.visuals].sort((a, b) => {
    const sa = (a.space ?? 'stage') === 'frame' ? 1 : 0;
    const sb = (b.space ?? 'stage') === 'frame' ? 1 : 0;
    if (sa !== sb) return sa - sb;
    const za = a.z ?? 0;
    const zb = b.z ?? 0;
    if (za !== zb) return za - zb;
    return a.start_ms - b.start_ms;
  });

  // Pooled HTML iframes (restricted to the declaring manifest's own HTTP(S) origin)
  const htmlVisuals = sortedVisuals.filter((v): v is HtmlVisual => v.kind === 'html');
  const htmlBySrc = new Map<string, HtmlVisual[]>();
  for (const hv of htmlVisuals) {
    const u = htmlViewUrl(hv.src);
    if (!u) continue;
    const list = htmlBySrc.get(u) ?? [];
    list.push(hv);
    htmlBySrc.set(u, list);
  }
  for (const [src, list] of htmlBySrc.entries()) {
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
      const sampleStack = stackOrder.byId.get(sample.id) ?? { wrapperZ: 2, effectZ: 3 };
      const { wrapper, effectCanvas } = createLayerDom(sample.space ?? 'stage', sampleStack.wrapperZ, sampleStack.effectZ);
      const iframe = document.createElement('iframe');
      iframe.title = sample.title ?? sample.id;
      iframe.style.opacity = '0';
      iframe.style.transition = 'opacity 120ms ease';
      const expectedOrigin = parseExpectedOrigin(src);
      if (expectedOrigin && typeof window !== 'undefined' && expectedOrigin !== window.location.origin) {
        iframe.sandbox.add('allow-scripts', 'allow-same-origin', 'allow-forms', 'allow-popups', 'allow-popups-to-escape-sandbox');
      }
      const entry: HtmlPoolEntry = {
        src,
        expectedOrigin,
        iframe,
        wrapper,
        effectCanvas,
        loaded: false,
        ready: false,
        measured: new Map(),
      };
      iframe.addEventListener('load', () => {
        if (destroyed) return;
        entry.loaded = true;
        retirePendingMeasurements(entry);
        entry.measured.clear();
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
          // Cross-origin iframe handles document.fonts.ready itself
        }
        const st = host.getAudioState();
        renderFrame(lastRenderedNowMs, true, st.playing, st.rate, st.muted, st.volume);
        if (entry.assignedVisualId) requestHtmlMeasurements(entry, entry.assignedVisualId);
      });
      iframe.src = src;
      wrapper.appendChild(iframe);
      htmlPool.push(entry);
    }
  }

  // Media layers (svg, image, video) & nested webvideo layers
  const initialMuted = host.getAudioState().muted;
  for (const v of sortedVisuals) {
    if (v.kind === 'html') continue;
    const vStack = stackOrder.byId.get(v.id) ?? { wrapperZ: 2, effectZ: 3 };
    const { wrapper, effectCanvas } = createLayerDom(v.space ?? 'stage', vStack.wrapperZ, vStack.effectZ);
    const inner = document.createElement('div');
    inner.className = 'wv-layer-crop';
    wrapper.appendChild(inner);

    if (v.kind === 'webvideo') {
      const subStageEl = document.createElement('div');
      subStageEl.className = 'wv-substage';
      inner.appendChild(subStageEl);
      const sub: SubVideoEntry = { visual: v, wrapper, inner, subStageEl, effectCanvas };
      subVideos.set(v.id, sub);
      void loadSubVideo(sub);
      continue;
    }

    let el: HTMLImageElement | HTMLVideoElement;
    if (v.kind === 'video') {
      const vid = document.createElement('video');
      vid.src = assetUrl(v.src);
      vid.playsInline = true;
      vid.preload = 'auto';
      vid.muted = v.muted ?? initialMuted;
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

  function applyLayerTransform(
    wrapper: HTMLDivElement,
    effectCanvas: HTMLCanvasElement,
    visual: WebVideoVisual,
    nowMs: number,
    innerCrop?: HTMLDivElement,
  ): { widthPx: number; heightPx: number } {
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
    const layerStack = stackOrder.byId.get(visual.id) ?? { wrapperZ: 2, effectZ: 3 };

    const styleRec = wrapper.style as unknown as Record<string, string>;

    wrapper.style.display = 'block';
    wrapper.style.zIndex = String(layerStack.wrapperZ);
    wrapper.style.left = `${leftPx}px`;
    wrapper.style.top = `${topPx}px`;
    wrapper.style.width = `${widthPx}px`;
    wrapper.style.height = `${heightPx}px`;
    wrapper.style.opacity = String(st.opacity);
    wrapper.style.borderRadius = `${radiusPx}px`;
    wrapper.style.background = visual.background ?? 'transparent';
    wrapper.classList.toggle('wv-shadow', Boolean(visual.shadow));
    setIfChanged(styleRec, 'mixBlendMode', visual.blend && visual.blend !== 'normal' ? visual.blend : '');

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

    const bf = visual.backdrop_blur !== undefined && visual.backdrop_blur > 0 ? `blur(${visual.backdrop_blur}px)` : '';
    setIfChanged(styleRec, 'backdropFilter', bf);
    setIfChanged(styleRec, 'webkitBackdropFilter', bf);

    const clipCss = st.clipInset
      ? `inset(${(st.clipInset.top * 100).toFixed(3)}% ${(st.clipInset.right * 100).toFixed(3)}% ${(st.clipInset.bottom * 100).toFixed(3)}% ${(st.clipInset.left * 100).toFixed(3)}%)`
      : '';
    setIfChanged(styleRec, 'clipPath', clipCss);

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

    if (visualsWithEffects.has(visual.id)) {
      const effStyleRec = effectCanvas.style as unknown as Record<string, string>;
      effectCanvas.style.zIndex = String(layerStack.effectZ);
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
    return { widthPx, heightPx };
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

    const sCtx = stageEffectsCanvas.getContext('2d');
    if (sCtx) {
      paintWebVideoEffects(sCtx, stageEffectsCanvas.width, stageEffectsCanvas.height, stageEffects, nowMs, resolveGeometry);
    }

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
    for (const [vid, sub] of subVideos.entries()) {
      const list = byVisual.get(vid) ?? [];
      const hasActive = list.some(e => nowMs >= e.start_ms && nowMs < e.end_ms) && sub.wrapper.style.display !== 'none';
      sub.effectCanvas.style.display = hasActive ? 'block' : 'none';
      if (!hasActive) continue;
      const ctx = sub.effectCanvas.getContext('2d');
      if (ctx) {
        paintWebVideoEffects(ctx, sub.effectCanvas.width, sub.effectCanvas.height, list, nowMs, resolveGeometry);
      }
    }
  }

  function syncInteractions(nowMs: number, playing: boolean, isSeek: boolean): void {
    const interactions = manifest.interactions ?? [];
    if (interactions.length === 0) {
      if (renderedInteractionIds.size > 0) {
        renderedInteractionIds.clear();
        interactionsHost.innerHTML = '';
      }
      lastInteractionPlayMs = playing ? nowMs : undefined;
      return;
    }

    let effectiveNowMs = nowMs;
    if (!playing) {
      lastInteractionPlayMs = undefined;
    } else if (isSeek) {
      lastInteractionPlayMs = nowMs;
    } else if (host.onPauseRequest) {
      const prevMs = lastInteractionPlayMs ?? nowMs;
      const includeStart = lastInteractionPlayMs === undefined;
      const hit = findTriggeredInteractionPause(interactions, prevMs, nowMs, triggeredPauses, includeStart);
      if (hit) {
        triggeredPauses.add(hit.key);
        effectiveNowMs = hit.pauseAtMs;
        lastInteractionPlayMs = undefined;
        host.onPauseRequest(hit.pauseAtMs);
      } else {
        lastInteractionPlayMs = nowMs;
      }
    }

    const activeNow = interactions.filter(i => effectiveNowMs >= i.start_ms && effectiveNowMs < i.end_ms);
    const activeSet = new Set(activeNow.map(i => i.id));
    let changed = activeSet.size !== renderedInteractionIds.size;
    if (!changed) {
      for (const id of activeSet) {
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
        host.onInteractionAction?.(inter, action, choice);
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

  function resize(widthPx: number, heightPx: number): boolean {
    const nextW = Math.max(1, Math.round(widthPx));
    const nextH = Math.max(1, Math.round(heightPx));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextCw = Math.max(1, Math.round(nextW * dpr));
    const nextCh = Math.max(1, Math.round(nextH * dpr));
    const initialized = Boolean(stageEl.style.width && stageEl.style.height);
    const sizeChanged = nextW !== stagePxW || nextH !== stagePxH;
    const canvasChanged = stageEffectsCanvas.width !== nextCw || stageEffectsCanvas.height !== nextCh;
    if (initialized && !sizeChanged && !canvasChanged) return false;

    if (sizeChanged) layoutGen++;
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
    return true;
  }

  function renderFrame(
    nowMs: number,
    isSeek: boolean,
    playing: boolean,
    playbackRate: number,
    muted: boolean,
    volume: number,
  ): void {
    lastRenderedNowMs = nowMs;
    const visualNowMs = nowMs >= manifest.duration_ms ? Math.max(0, manifest.duration_ms - 1) : Math.max(0, nowMs);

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
      const src = htmlViewUrl(hv.src);
      if (!src) continue;
      let entry = htmlPool.find(e => !usedPool.has(e) && e.src === src && e.assignedVisualId === hv.id)
        ?? htmlPool.find(e => !usedPool.has(e) && e.src === src);
      if (!entry) continue;
      usedPool.add(entry);
      const visualChanged = entry.assignedVisualId !== hv.id;
      entry.assignedVisualId = hv.id;
      applyLayerTransform(entry.wrapper, entry.effectCanvas, hv, visualNowMs);
      const allowInteractive = !playing && hv.interactive_on_pause !== false;
      entry.wrapper.classList.toggle('wv-interactive', allowInteractive);

      let stepVal: number | string | undefined = 0;
      if (hv.steps && hv.steps.length > 0) {
        const sortedSteps = [...hv.steps].sort((a, b) => a.at_ms - b.at_ms);
        stepVal = undefined;
        for (const st of sortedSteps) {
          if (visualNowMs >= st.at_ms) stepVal = st.step;
        }
      }

      let mediaSync: WebVideoStepMediaSync[] | undefined;
      if (hv.media && hv.media.length > 0) {
        mediaSync = hv.media.map(m => ({
          target: m.target,
          ...evaluateVideoSegmentTime(m.segments, hv.start_ms, visualNowMs, playing, playbackRate, muted, volume),
        }));
      }

      const viewChanged = visualChanged || entry.lastView !== hv.view || entry.lastStep !== stepVal;
      if (viewChanged) {
        retirePendingMeasurements(entry);
        entry.measured.clear();
      }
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
        if (entry.assignedVisualId !== undefined) {
          suspendHtmlEntryMedia(entry, playbackRate, true);
          retirePendingMeasurements(entry);
          entry.assignedVisualId = undefined;
          entry.lastView = undefined;
          entry.lastStep = undefined;
        }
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

    // 4. Nested kind: "webvideo" layers
    for (const sub of subVideos.values()) {
      const v = sub.visual;
      const active = visualNowMs >= v.start_ms && visualNowMs < v.end_ms;
      if (!active) {
        sub.wrapper.style.display = 'none';
        sub.effectCanvas.style.display = 'none';
        if (sub.lastActive && sub.stage) {
          sub.stage.suspendMedia();
        }
        sub.lastActive = false;
        sub.lastRenderedChildMs = undefined;
        sub.lastAudioParentMs = undefined;
        sub.lastAudioChildMs = undefined;
        continue;
      }
      sub.lastActive = true;
      const { widthPx, heightPx } = applyLayerTransform(sub.wrapper, sub.effectCanvas, v, visualNowMs, sub.inner);
      if (!sub.stage) continue;

      const childVp = sub.stage.manifest.viewport;
      const childAspect = childVp.width / childVp.height;
      const fit = v.fit ?? 'contain';
      let subW = widthPx;
      let subH = subW / childAspect;
      if (fit === 'cover' ? subH < heightPx : subH > heightPx) {
        subH = heightPx;
        subW = subH * childAspect;
      }
      sub.subStageEl.style.left = `${(widthPx - subW) / 2}px`;
      sub.subStageEl.style.top = `${(heightPx - subH) / 2}px`;
      sub.stage.resize(subW, subH);

      const subClock = evaluateSubVideoClock(
        v,
        visualNowMs,
        playing,
        playbackRate,
        sub.stage.manifest.duration_ms,
        sub.cutIntervals,
      );
      const childJump = !isSeek
        && subClock.playing
        && sub.lastRenderedChildMs !== undefined
        && (subClock.timeMs < sub.lastRenderedChildMs || subClock.timeMs - sub.lastRenderedChildMs > Math.max(150, 250 * subClock.rate));
      sub.lastRenderedChildMs = subClock.playing ? subClock.timeMs : undefined;
      sub.stage.renderFrame(
        subClock.timeMs,
        isSeek || childJump,
        subClock.playing,
        subClock.rate,
        muted || subClock.muted,
        clamp(volume * subClock.volume, 0, 1),
      );
      // If a child interaction paused the player synchronously, abort this stale playing render pass
      if (playing && !host.getAudioState().playing) return;
    }

    // 5. Vector effects & stage interactions
    renderEffectsOnly(visualNowMs);
    syncInteractions(visualNowMs, playing, isSeek);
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
    for (const sub of subVideos.values()) {
      sub.stage?.stopAllAudio();
    }
  }

  function suspendHtmlEntryMedia(entry: HtmlPoolEntry, rate = 1, onlyIfHasMedia = false): void {
    if (!entry.loaded && !entry.ready) return;
    const hv = entry.assignedVisualId ? visualsById.get(entry.assignedVisualId) : undefined;
    const mediaSync = hv && hv.kind === 'html' && hv.media && hv.media.length > 0
      ? hv.media.map(m => ({
          target: m.target,
          active: false,
          timeSec: 0,
          playing: false,
          rate: 1,
          muted: true,
          volume: 0,
        }))
      : undefined;
    if (onlyIfHasMedia && !mediaSync) return;
    entry.iframe.contentWindow?.postMessage({
      type: 'webvideo:step',
      view: entry.lastView,
      step: entry.lastStep,
      seek: false,
      elapsedMs: lastRenderedNowMs,
      playing: false,
      rate,
      muted: true,
      media: mediaSync,
    }, '*');
  }

  function suspendMedia(): void {
    stopAllAudio();
    for (const item of mediaLayers.values()) {
      if (item.visual.kind === 'video') {
        const vid = item.el as HTMLVideoElement;
        if (!vid.paused) vid.pause();
      }
    }
    for (const entry of htmlPool) {
      suspendHtmlEntryMedia(entry, 1, false);
    }
    for (const sub of subVideos.values()) {
      sub.stage?.suspendMedia();
    }
  }

  async function fetchRawAudio(url: string): Promise<ArrayBuffer | undefined> {
    const cached = rawAudioCache.get(url);
    if (cached) return cached;
    let pending = pendingAudioFetches.get(url);
    if (!pending) {
      pending = fetch(url)
        .then(res => (res.ok ? res.arrayBuffer() : undefined))
        .then(arr => {
          if (arr && !destroyed) rawAudioCache.set(url, arr);
          return arr;
        })
        .catch(() => undefined)
        .finally(() => { pendingAudioFetches.delete(url); });
      pendingAudioFetches.set(url, pending);
    }
    return pending;
  }

  function isAudioReady(): boolean {
    if (typeof AudioContext === 'undefined') return true;
    for (const clip of manifest.audio ?? []) {
      const url = assetUrl(clip.src);
      if (!audioBufferCache.has(url) && !failedAudioUrls.has(url)) return false;
    }
    if (playSoundtrack && manifest.soundtrack) {
      const url = assetUrl(manifest.soundtrack.src);
      if (!audioBufferCache.has(url) && !failedAudioUrls.has(url)) return false;
    }
    for (const sub of subVideos.values()) {
      if (sub.stage && !sub.stage.isAudioReady()) return false;
    }
    return true;
  }

  async function preloadAudio(decode = false): Promise<void> {
    const urls = new Set<string>();
    for (const clip of manifest.audio ?? []) urls.add(assetUrl(clip.src));
    if (playSoundtrack && manifest.soundtrack) urls.add(assetUrl(manifest.soundtrack.src));
    const ctx = decode ? host.ensureAudioContext() : host.getAudioContext?.();
    await Promise.all([...urls].map(async url => {
      if (audioBufferCache.has(url) || failedAudioUrls.has(url)) return;
      const arr = await fetchRawAudio(url);
      if (!arr) {
        if (!destroyed) failedAudioUrls.add(url);
        return;
      }
      if (!ctx || destroyed) return;
      let decodePromise = pendingAudioDecodes.get(url);
      if (!decodePromise) {
        decodePromise = ctx.decodeAudioData(arr.slice(0))
          .then(decoded => {
            if (!destroyed) {
              audioBufferCache.set(url, decoded);
              if (manifest.soundtrack && assetUrl(manifest.soundtrack.src) === url) {
                soundtrackBuffer = decoded;
              }
            }
          })
          .catch(() => {
            if (!destroyed) failedAudioUrls.add(url);
          })
          .finally(() => {
            pendingAudioDecodes.delete(url);
          });
        pendingAudioDecodes.set(url, decodePromise);
      }
      await decodePromise;
    }));
    await Promise.all([...subVideos.values()].map(sub => (sub.stage ? sub.stage.preloadAudio(decode) : Promise.resolve())));
  }

  function getProjectedSpeechWindows(): SpeechWindow[] {
    const out: SpeechWindow[] = [];
    for (const sub of subVideos.values()) {
      if (!sub.stage) continue;
      const nested = sub.stage.getProjectedSpeechWindows();
      const projected = projectChildSpeechWindows(
        sub.visual,
        sub.stage.manifest.audio,
        sub.stage.manifest.duration_ms,
        sub.cutIntervals,
        nested,
      );
      for (const w of projected) out.push(w);
    }
    return out;
  }

  function syncAudio(
    nowMs: number,
    playing: boolean,
    playbackRate: number,
    forceRestart: boolean,
    volumeScale = 1,
    mutedOverride = false,
  ): void {
    if (!playing) {
      stopAllAudio();
      return;
    }
    const ctx = host.ensureAudioContext();
    const dest = host.getDestinationNode();
    if (!ctx || !dest) return;

    if (forceRestart) stopAllAudio();

    const effectiveScale = mutedOverride ? 0 : clamp(volumeScale, 0, 2);

    // Discrete audio clips (speech & sfx)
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
      const targetClipGain = evaluateAudioClipGain(clip, nowMs) * effectiveScale;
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
          panner.connect(dest);
        } else {
          gain.connect(dest);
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

    // Soundtrack with ducking (including projected unmuted child speech)
    if (playSoundtrack && manifest.soundtrack && soundtrackBuffer) {
      const audioState = host.getAudioState();
      const extraSpeech = getProjectedSpeechWindows();
      const duckedGain = evaluateSoundtrackGain(
        manifest.soundtrack,
        manifest.audio,
        nowMs,
        manifest.duration_ms,
        extraSpeech,
      );
      const targetGain = duckedGain * (audioState.musicMuted ? 0 : audioState.musicVolume) * effectiveScale;
      if (!soundtrackSource) {
        const src = ctx.createBufferSource();
        src.buffer = soundtrackBuffer;
        src.loop = true;
        src.playbackRate.value = playbackRate;
        const g = ctx.createGain();
        g.gain.value = targetGain;
        src.connect(g);
        g.connect(dest);
        soundtrackStartOffsetSec = (nowMs / 1000) % Math.max(0.01, soundtrackBuffer.duration);
        src.start(0, soundtrackStartOffsetSec);
        soundtrackSource = src;
        soundtrackGain = g;
      } else if (soundtrackGain) {
        soundtrackSource.playbackRate.value = playbackRate;
        soundtrackGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.03);
      }
    }

    // Nested webvideo audio synced on shared master bus
    for (const sub of subVideos.values()) {
      if (!sub.stage) continue;
      const v = sub.visual;
      const inLayer = nowMs >= v.start_ms && nowMs < v.end_ms;
      if (!inLayer) {
        sub.stage.stopAllAudio();
        sub.lastAudioParentMs = undefined;
        sub.lastAudioChildMs = undefined;
        continue;
      }
      const subClock = evaluateSubVideoClock(
        v,
        nowMs,
        playing,
        playbackRate,
        sub.stage.manifest.duration_ms,
        sub.cutIntervals,
      );
      const childMuted = mutedOverride || subClock.muted;
      const childVol = childMuted ? 0 : clamp(subClock.volume * effectiveScale, 0, 2);
      if (sub.gainNode) {
        sub.gainNode.gain.setTargetAtTime(childVol, ctx.currentTime, 0.015);
      }
      const childPlaying = subClock.playing && subClock.active;
      let childDiscontinuity = false;
      if (childPlaying && sub.lastAudioParentMs !== undefined && sub.lastAudioChildMs !== undefined) {
        const expectedChildMs = sub.lastAudioChildMs + (nowMs - sub.lastAudioParentMs) * subClock.rate;
        if (Math.abs(subClock.timeMs - expectedChildMs) > 150) {
          childDiscontinuity = true;
        }
      }
      if (childPlaying) {
        sub.lastAudioParentMs = nowMs;
        sub.lastAudioChildMs = subClock.timeMs;
      } else {
        sub.lastAudioParentMs = undefined;
        sub.lastAudioChildMs = undefined;
      }
      sub.stage.syncAudio(
        subClock.timeMs,
        childPlaying,
        subClock.rate,
        forceRestart || childDiscontinuity,
        1,
        childMuted,
      );
    }
  }

  function handleWindowMessage(event: MessageEvent): boolean {
    if (destroyed) return false;
    const msg = event.data;
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return false;

    const entry = htmlPool.find(item => item.iframe.contentWindow === event.source);
    if (entry) {
      const originOk = isAllowedMessageOrigin(event.origin, entry.expectedOrigin, { allowOpaque: true })
        || Boolean(allowedProxyOrigin && event.origin === allowedProxyOrigin);
      if (!originOk) {
        return true;
      }
      switch (msg.type) {
        case 'webvideo:applied': {
          if (!parseViewApplied(msg)) break;
          entry.ready = true;
          entry.iframe.style.opacity = '1';
          if (entry.assignedVisualId) requestHtmlMeasurements(entry, entry.assignedVisualId);
          break;
        }
        case 'webvideo:geometry': {
          if (typeof msg.requestId !== 'string') break;
          const pending = pendingMeasureVisual.get(msg.requestId);
          if (!pending || pending.entry !== entry) break;
          pendingMeasureVisual.delete(msg.requestId);
          if (
            entry.assignedVisualId === pending.visualId
            && entry.lastView === pending.view
            && entry.lastStep === pending.step
            && pending.layoutGen === layoutGen
          ) {
            const parsedGeom = parseViewGeometry(msg, pending.targetIds);
            if (!parsedGeom) break;
            const prefix = `${pending.visualId}:`;
            for (const existingKey of [...entry.measured.keys()]) {
              if (existingKey.startsWith(prefix)) entry.measured.delete(existingKey);
            }
            for (const [key, geom] of Object.entries(parsedGeom.geometry)) {
              entry.measured.set(`${prefix}${key}`, geom);
            }
            renderEffectsOnly(lastRenderedNowMs);
          }
          break;
        }
        case 'webvideo:navigate': {
          if (!entry.assignedVisualId || !host.onNavigate) break;
          const nav = parseViewNavigate(msg);
          if (!nav) break;
          const matchingVisual = manifest.visuals.find(v =>
            v.kind === 'html'
            && htmlViewUrl(v.src) === entry.src
            && (nav.view === undefined || String(v.view ?? '') === String(nav.view)),
          ) as HtmlVisual | undefined;
          if (matchingVisual) {
            let targetMs = matchingVisual.start_ms;
            if (nav.step !== undefined && matchingVisual.steps) {
              const st = matchingVisual.steps.find(s => String(s.step) === String(nav.step));
              if (st) targetMs = st.at_ms;
            }
            host.onNavigate(targetMs);
          }
          break;
        }
        case 'webvideo:key': {
          if (!entry.assignedVisualId) break;
          const parsedKey = parseViewKey(msg);
          if (parsedKey) host.onShortcutKey?.(parsedKey.key);
          break;
        }
      }
      return true;
    }

    for (const sub of subVideos.values()) {
      if (sub.stage?.handleWindowMessage(event)) return true;
    }
    return false;
  }

  function resetInteractionClock(): void {
    lastInteractionPlayMs = undefined;
    for (const sub of subVideos.values()) {
      sub.stage?.resetInteractionClock();
    }
  }

  function resetInteractionPauses(): void {
    triggeredPauses.clear();
    lastInteractionPlayMs = undefined;
    for (const sub of subVideos.values()) {
      sub.stage?.resetInteractionPauses();
    }
  }

  function destroy(): void {
    destroyed = true;
    retirePendingMeasurements();
    stopAllAudio();
    for (const item of htmlPool) {
      item.measured.clear();
      item.wrapper.remove();
      item.effectCanvas.remove();
    }
    htmlPool.length = 0;
    for (const item of mediaLayers.values()) {
      if (item.visual.kind === 'video') {
        const vid = item.el as HTMLVideoElement;
        try { vid.pause(); } catch { /* ignore */ }
      }
      item.wrapper.remove();
      item.effectCanvas.remove();
    }
    mediaLayers.clear();
    for (const sub of subVideos.values()) {
      sub.stage?.destroy();
      sub.gainNode?.disconnect();
      sub.wrapper.remove();
      sub.effectCanvas.remove();
    }
    subVideos.clear();
    triggeredPauses.clear();
    renderedInteractionIds.clear();
    rawAudioCache.clear();
    failedAudioUrls.clear();
    pendingAudioFetches.clear();
    pendingAudioDecodes.clear();
    interactionsHost.innerHTML = '';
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
    suspendMedia,
    preloadAudio,
    isAudioReady,
    handleWindowMessage,
    getProjectedSpeechWindows,
    resetInteractionPauses,
    resetInteractionClock,
    destroy,
  };
}
