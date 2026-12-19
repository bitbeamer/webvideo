export interface Viewport {
    width: number;
    height: number;
}
export declare const defaultViewport: Viewport;
export interface NormalizedBox {
    x: number;
    y: number;
    width: number;
    height: number;
}
export interface NormalizedPoint {
    x: number;
    y: number;
}
export type TransitionKind = 'fade' | 'scale' | 'slide-up' | 'slide-down' | 'slide-left' | 'slide-right' | 'wipe-right' | 'wipe-left' | 'wipe-down' | 'wipe-up' | 'blur';
export type CubicBezierTuple = [number, number, number, number];
export type EasingName = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'spring';
export type Easing = EasingName | CubicBezierTuple;
export type WebVideoMeta = Record<string, unknown>;
export interface LayerTransition {
    kind: TransitionKind;
    duration_ms: number;
    easing?: Easing;
}
export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten' | 'plus-lighter';
export interface VisualFilter {
    blur?: number;
    brightness?: number;
    contrast?: number;
    saturate?: number;
    grayscale?: number;
}
export type VisualMask = {
    kind: 'radial';
    cx?: number;
    cy?: number;
    inner?: number;
    outer?: number;
    invert?: boolean;
} | {
    kind: 'linear';
    angle_deg?: number;
    start?: number;
    end?: number;
    invert?: boolean;
} | {
    kind: 'svg';
    src: string;
};
export interface VisualMotionKeyframe {
    at_ms: number;
    box?: NormalizedBox;
    x?: number;
    y?: number;
    crop?: NormalizedBox;
    radius?: number;
    opacity?: number;
    scale?: number;
    rotation_deg?: number;
    blur?: number;
    easing?: Easing;
}
export interface VisualMotion {
    interpolation?: 'linear' | 'smooth';
    keyframes: VisualMotionKeyframe[];
}
export interface VisualLayerBase {
    id: string;
    start_ms: number;
    end_ms: number;
    title?: string;
    box?: NormalizedBox;
    z?: number;
    space?: 'stage' | 'frame';
    opacity?: number;
    fit?: 'contain' | 'cover';
    crop?: NormalizedBox;
    radius?: number;
    shadow?: boolean;
    background?: string;
    blend?: BlendMode;
    filter?: VisualFilter;
    backdrop_blur?: number;
    mask?: VisualMask;
    parent?: string;
    enter?: LayerTransition;
    exit?: LayerTransition;
    motion?: VisualMotion;
    meta?: WebVideoMeta;
}
export interface VideoPlaybackSegment {
    start_ms: number;
    end_ms: number;
    trim_start_ms?: number;
    rate?: number;
    muted?: boolean;
    volume?: number;
}
export interface HtmlVisualMediaTrack {
    target: string;
    segments: VideoPlaybackSegment[];
}
export interface HtmlVisual extends VisualLayerBase {
    kind: 'html';
    src: string;
    view?: string | number;
    steps?: Array<{
        at_ms: number;
        step: number | string;
    }>;
    media?: HtmlVisualMediaTrack[];
    interactive_on_pause?: boolean;
}
export interface SvgVisual extends VisualLayerBase {
    kind: 'svg';
    src: string;
}
export interface ImageVisualFrame {
    at_ms: number;
    src: string;
}
export interface ImageVisual extends VisualLayerBase {
    kind: 'image';
    src?: string;
    frames?: ImageVisualFrame[];
}
export interface VideoVisual extends VisualLayerBase {
    kind: 'video';
    src: string;
    segments?: VideoPlaybackSegment[];
    muted?: boolean;
    volume?: number;
}
export interface WebVideoSubVisual extends VisualLayerBase {
    kind: 'webvideo';
    src: string;
    cut?: string;
    lang?: string;
    segments?: VideoPlaybackSegment[];
    muted?: boolean;
    volume?: number;
    music?: boolean;
}
export type WebVideoVisual = HtmlVisual | SvgVisual | ImageVisual | VideoVisual | WebVideoSubVisual;
export interface AudioGainKeyframe {
    at_ms: number;
    value: number;
}
export interface WebVideoAudioDucking {
    gain: number;
    attack_ms?: number;
    release_ms?: number;
}
export interface WebVideoAudioClipBase {
    id: string;
    src: string;
    duration_ms: number;
    trim_start_ms?: number;
    volume?: number;
    fade_in_ms?: number;
    fade_out_ms?: number;
    pan?: number;
    gain?: AudioGainKeyframe[];
    loop?: boolean;
}
export interface WebVideoSpeechOrSfxClip extends WebVideoAudioClipBase {
    kind?: 'speech' | 'sfx';
    start_ms: number;
    end_ms: number;
    speaker?: string;
    text?: string;
    ducking?: never;
    continue_on_pause?: never;
}
export interface WebVideoMusicClip extends WebVideoAudioClipBase {
    kind: 'music';
    start_ms?: number;
    end_ms?: number;
    ducking?: WebVideoAudioDucking;
    continue_on_pause?: boolean;
    speaker?: never;
    text?: never;
}
export type WebVideoAudioClip = WebVideoSpeechOrSfxClip | WebVideoMusicClip;
export interface WebVideoCaptionCue {
    index: number;
    start_ms: number;
    end_ms: number;
    text: string;
    speaker?: string;
}
export interface WebVideoCaptionTrack {
    lang: string;
    label: string;
    default?: boolean;
    vtt?: string;
    cues?: WebVideoCaptionCue[];
}
export interface EffectTarget {
    selector?: string;
    text?: string;
    occurrence?: number;
    box?: NormalizedBox;
    boxes?: NormalizedBox[];
}
export interface WebVideoCameraMove {
    id: string;
    start_ms: number;
    end_ms: number;
    visual?: string;
    target?: EffectTarget;
    padding?: {
        x: number;
        y: number;
    };
    transition_ms?: number;
    easing?: Easing;
}
export interface EffectBase {
    id: string;
    start_ms: number;
    end_ms: number;
    visual?: string;
    in_ms?: number;
    out_ms?: number;
}
export interface EffectWordSchedule {
    index: number;
    start_ms: number;
    end_ms: number;
}
export type EffectPoint = {
    x: number;
    y: number;
    dwell_ms?: number;
} | {
    target: EffectTarget;
    anchor?: string;
    dwell_ms?: number;
};
export type EffectEndpoint = {
    x: number;
    y: number;
} | {
    target: EffectTarget;
    anchor?: string;
};
export type StampIcon = 'check' | 'cross' | 'warning' | 'star' | 'info' | 'arrow-right';
export type WebVideoEffect = (EffectBase & {
    kind: 'highlight';
    target: EffectTarget;
    color: string;
    opacity: number;
    blend?: 'source-over' | 'darken';
    radius?: number;
    padding?: {
        x: number;
        y: number;
    };
    bottom_border?: {
        color: string;
        opacity?: number;
        height?: number;
    };
    words?: EffectWordSchedule[];
}) | (EffectBase & {
    kind: 'underline';
    target: EffectTarget;
    color: string;
    opacity: number;
    blend?: 'source-over' | 'darken';
    style?: 'solid' | 'dashed';
    width: number;
    offset?: number;
    words?: EffectWordSchedule[];
}) | (EffectBase & {
    kind: 'spotlight';
    targets: EffectTarget[];
    color?: string;
    opacity: number;
    shape?: 'rounded-rect' | 'ellipse';
    radius?: number;
    softness?: number;
    padding?: {
        x: number;
        y: number;
    };
}) | (EffectBase & {
    kind: 'laser';
    points: EffectPoint[];
    color: string;
    opacity: number;
    radius: number;
    glow?: number;
    trail_ms?: number;
    interpolation?: 'linear' | 'smooth';
}) | (EffectBase & {
    kind: 'arrow';
    from: EffectEndpoint;
    to: EffectEndpoint;
    color: string;
    opacity: number;
    width: number;
    curve?: number;
}) | (EffectBase & {
    kind: 'stamp';
    target: EffectTarget;
    anchor?: string;
    icon?: StampIcon;
    text?: string;
    color: string;
    background?: string;
    opacity?: number;
    scale?: number;
    rotation_deg?: number;
    motion?: 'fade' | 'pop';
}) | (EffectBase & {
    kind: 'cursor';
    color?: string;
    samples: Array<{
        at_ms: number;
        x: number;
        y: number;
    }>;
    clicks?: Array<{
        at_ms: number;
        x: number;
        y: number;
        duration_ms?: number;
    }>;
});
export interface WebVideoTranscriptWord {
    text: string;
    start_ms: number;
    end_ms: number;
}
export interface WebVideoTranscriptBlock {
    id: string;
    start_ms: number;
    end_ms: number;
    text: string;
    speaker?: string;
    words: WebVideoTranscriptWord[];
}
export interface WebVideoSnippet {
    id?: string;
    kind: 'code' | 'terminal';
    label?: string;
    language?: string;
    code: string;
    copy_text?: string;
}
export interface WebVideoLink {
    id?: string;
    label: string;
    url: string;
}
export interface WebVideoChapter {
    id: string;
    index?: number;
    title: string;
    start_ms: number;
    end_ms: number;
    thumbnail?: string;
    transcript: WebVideoTranscriptBlock[];
    snippets: WebVideoSnippet[];
    links: WebVideoLink[];
    meta?: WebVideoMeta;
}
export type WebVideoCutSegment = {
    chapter: string;
    start_ms?: never;
    end_ms?: never;
} | {
    start_ms: number;
    end_ms: number;
    chapter?: never;
};
export interface WebVideoCut {
    id: string;
    label: string;
    segments: WebVideoCutSegment[];
}
export type WebVideoCompanionTab = 'all' | 'chapters' | 'code' | 'links';
export type WebVideoAction = {
    kind: 'resume';
    chapter?: never;
    at_ms?: never;
    snippet?: never;
    link?: never;
    tab?: never;
    playback?: never;
    url?: never;
} | {
    kind: 'seek';
    chapter: string;
    at_ms?: never;
    snippet?: never;
    link?: never;
    tab?: never;
    playback?: never;
    url?: never;
} | {
    kind: 'seek';
    at_ms: number;
    chapter?: never;
    snippet?: never;
    link?: never;
    tab?: never;
    playback?: never;
    url?: never;
} | {
    kind: 'reveal';
    snippet: string;
    playback?: 'pause';
    link?: never;
    tab?: never;
    chapter?: never;
    at_ms?: never;
    url?: never;
} | {
    kind: 'reveal';
    link: string;
    playback?: 'pause';
    snippet?: never;
    tab?: never;
    chapter?: never;
    at_ms?: never;
    url?: never;
} | {
    kind: 'reveal';
    tab: WebVideoCompanionTab;
    playback?: 'pause';
    snippet?: never;
    link?: never;
    chapter?: never;
    at_ms?: never;
    url?: never;
} | {
    kind: 'link';
    url: string;
    chapter?: never;
    at_ms?: never;
    snippet?: never;
    link?: never;
    tab?: never;
    playback?: never;
};
export interface WebVideoInteractionChoice {
    id?: string;
    label: string;
    action: WebVideoAction;
}
export interface WebVideoInteractionBase {
    id: string;
    start_ms: number;
    end_ms: number;
    visual?: string;
    pause?: 'start' | 'end';
    label?: string;
    point?: NormalizedPoint;
    meta?: WebVideoMeta;
}
export type WebVideoInteraction = (WebVideoInteractionBase & {
    kind: 'hotspot';
    selector?: string;
    text?: string;
    occurrence?: number;
    action: WebVideoAction;
    choices?: never;
}) | (WebVideoInteractionBase & {
    kind: 'cta';
    selector?: never;
    text?: never;
    occurrence?: never;
    action: WebVideoAction;
    choices?: never;
}) | (WebVideoInteractionBase & {
    kind: 'choice';
    selector?: never;
    text?: never;
    occurrence?: never;
    choices: WebVideoInteractionChoice[];
    action?: never;
});
export interface WebVideoCompanionCue {
    at_ms: number;
    open?: boolean;
    tab?: WebVideoCompanionTab;
}
export interface WebVideoCompanionConfig {
    open?: boolean;
    tab?: WebVideoCompanionTab;
    cues?: WebVideoCompanionCue[];
}
export interface WebVideoLocale {
    lang: string;
    label: string;
    src: string;
}
export interface WebVideoFileEntry {
    path: string;
    bytes?: number;
    sha256?: string;
}
export interface WebVideoManifest {
    version: 1;
    title?: string;
    description?: string;
    lang?: string;
    poster?: string;
    background?: string;
    accent?: string;
    generated_at?: string;
    viewport: Viewport;
    duration_ms: number;
    visuals: WebVideoVisual[];
    audio?: WebVideoAudioClip[];
    captions?: WebVideoCaptionTrack[];
    camera?: WebVideoCameraMove[];
    effects?: WebVideoEffect[];
    chapters?: WebVideoChapter[];
    cuts?: WebVideoCut[];
    interactions?: WebVideoInteraction[];
    companion?: WebVideoCompanionConfig;
    locales?: WebVideoLocale[];
    fonts?: string;
    files?: WebVideoFileEntry[];
    meta?: WebVideoMeta;
}
export interface WebVideoStepMediaSync {
    target: string;
    active: boolean;
    timeSec: number;
    playing: boolean;
    rate: number;
    muted: boolean;
    volume: number;
}
export interface WebVideoStepMessage {
    type: 'webvideo:step';
    view?: string | number;
    step?: number | string;
    seek: boolean;
    elapsedMs: number;
    playing: boolean;
    rate: number;
    muted: boolean;
    media?: WebVideoStepMediaSync[];
}
export interface WebVideoAppliedMessage {
    type: 'webvideo:applied';
    view?: string | number;
    step?: number | string;
}
export interface WebVideoMeasureRequestTarget {
    id: string;
    target: EffectTarget;
}
export interface WebVideoMeasureMessage {
    type: 'webvideo:measure';
    requestId: string;
    view?: string | number;
    step?: number | string;
    targets: WebVideoMeasureRequestTarget[];
}
export interface WebVideoMeasuredGeometry {
    box?: NormalizedBox;
    boxes?: NormalizedBox[];
    words?: NormalizedBox[];
}
export interface WebVideoGeometryMessage {
    type: 'webvideo:geometry';
    requestId: string;
    geometry: Record<string, WebVideoMeasuredGeometry>;
}
export interface WebVideoNavigateMessage {
    type: 'webvideo:navigate';
    view?: string | number;
    step?: number | string;
}
export interface WebVideoKeyMessage {
    type: 'webvideo:key';
    key: string;
    code?: string;
}
export declare function validateWebVideoManifest(value: unknown): string | null;
export declare function isWebVideoManifest(value: unknown): value is WebVideoManifest;
