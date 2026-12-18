import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import Ajv from 'ajv';
import { isWebVideoManifest, validateWebVideoManifest } from '../dist/contracts.js';
import { paintWebVideoEffects, sampleLaserPosition } from '../dist/effects.js';
import { parseWebVtt } from '../dist/vtt.js';
import { isWebVideoManifestFilename, parsePlaybackQuery, webVideoUrls } from '../dist/urls.js';
import {
  applyEasing,
  assertValidSubVideoNesting,
  collectCrossedCompanionCues,
  computeLayerStackOrder,
  evaluateAudioClipGain,
  evaluateAudioClipPan,
  evaluateCamera,
  evaluateMusicClipGain,
  evaluateSubVideoClock,
  evaluateVideoSegmentTime,
  evaluateVisualState,
  findTriggeredInteractionPause,
  formatMaskCss,
  isAudibleSpeechClip,
  mapChildTimeToParent,
  projectChildSpeechWindows,
  resolveCutIntervals,
  snapSourceTimeToCut,
  validateVisualParentGraph,
} from '../dist/motion.js';

async function compileWebVideoSchema() {
  const schema = JSON.parse(await readFile('schemas/webvideo.v1.json', 'utf8'));
  assert.equal(schema.$id, 'https://webvideo.dev/schemas/webvideo.v1.json');
  return new Ajv({ allErrors: true, strict: false }).compile(schema);
}

test('SPEC.md shows the first basic visual and site/player.md links to a chapter with code', async () => {
  const spec = await readFile('SPEC.md', 'utf8');
  const playerDoc = await readFile('site/player.md', 'utf8');
  const example = JSON.parse(await readFile('examples/basic/webvideo.json', 'utf8'));
  const [, visual] = spec.match(/```json\n([\s\S]+?)\n```/);
  assert.deepEqual(JSON.parse(visual), example.visuals[0]);
  const [, id] = playerDoc.match(/index\.html\?chapter=([^&]+)&panel=1&tab=code/);
  assert.ok(example.chapters.find(chapter => chapter.id === id)?.snippets.length);
});

test('schemas/webvideo.v1.json validates all examples/* manifests and rejects unknown fields', async () => {
  const validate = await compileWebVideoSchema();
  const basic = JSON.parse(await readFile('examples/basic/webvideo.json', 'utf8'));

  const dirs = (await readdir('examples', { withFileTypes: true })).filter(d => d.isDirectory());
  assert.ok(dirs.length >= 6);
  for (const dir of dirs) {
    const files = (await readdir(join('examples', dir.name))).filter(f => /^webvideo(?:\.[a-z0-9-]+)?\.json$/i.test(f));
    assert.ok(files.length >= 1, `Missing webvideo.json in examples/${dir.name}`);
    for (const file of files) {
      const manifest = JSON.parse(await readFile(join('examples', dir.name, file), 'utf8'));
      assert.equal(validate(manifest), true, `${dir.name}/${file}: ${JSON.stringify(validate.errors)}`);
      assert.equal(isWebVideoManifest(manifest), true, `${dir.name}/${file} failed isWebVideoManifest`);
    }
  }

  for (const invalid of [
    { ...basic, format: 'web' },
    { ...basic, scenes: [] },
    { ...basic, overlays: [] },
  ]) {
    assert.equal(validate(invalid), false);
  }
});

test('webVideoUrls supports directories, index.html, webvideo.json, and localized webvideo.<lang>.json', () => {
  assert.equal(isWebVideoManifestFilename('webvideo.json'), true);
  assert.equal(isWebVideoManifestFilename('webvideo.de.json'), true);
  assert.equal(isWebVideoManifestFilename('webvideo.zh-Hans.json'), true);
  assert.equal(isWebVideoManifestFilename('other.json'), false);

  const fromDir = webVideoUrls(new URL('https://webvideo.dev/examples/totality'));
  assert.equal(fromDir.page.href, 'https://webvideo.dev/examples/totality/index.html');
  assert.equal(fromDir.manifest.href, 'https://webvideo.dev/examples/totality/webvideo.json');

  const fromLocale = webVideoUrls(new URL('https://webvideo.dev/examples/totality/webvideo.de.json?chapter=intro'));
  assert.equal(fromLocale.page.href, 'https://webvideo.dev/examples/totality/index.html');
  assert.equal(fromLocale.manifest.href, 'https://webvideo.dev/examples/totality/webvideo.de.json');

  const q = parsePlaybackQuery('?chapter=details&t=4.5&lang=de&cut=overview&panel=1&tab=code&captions=1');
  assert.deepEqual(q, {
    chapter: 'details',
    startSec: 4.5,
    lang: 'de',
    cut: 'overview',
    panel: 'open',
    tab: 'code',
    captions: true,
  });
});

test('motion.ts evaluates smooth Catmull-Rom paths, transitions, camera, video segments, ducking, and cuts', () => {
  const layer = {
    id: 'pip',
    start_ms: 0,
    end_ms: 4000,
    box: { x: 0, y: 0, width: 1, height: 1 },
    enter: { kind: 'fade', duration_ms: 400 },
    exit: { kind: 'fade', duration_ms: 400 },
    motion: {
      interpolation: 'smooth',
      keyframes: [
        { at_ms: 0, x: 0, y: 0, radius: 0 },
        { at_ms: 2000, x: 0.4, y: 0.2, radius: 0.25 },
        { at_ms: 4000, x: 0.8, y: 0.6, radius: 0.5 },
      ],
    },
  };
  const mid = evaluateVisualState(layer, 2000);
  assert.ok(Math.abs(mid.box.x - 0.4) < 1e-6);
  assert.ok(Math.abs(mid.radius - 0.25) < 1e-6);
  assert.equal(mid.opacity, 1);

  const cam = evaluateCamera(
    [{ id: 'c1', start_ms: 1000, end_ms: 3000, transition_ms: 200, target: { box: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } } }],
    2000,
    m => m.target.box,
  );
  assert.ok(cam.scale > 1.5);
  const camHold = evaluateCamera(
    [{ id: 'c1', start_ms: 1000, end_ms: 3000, transition_ms: 200, target: { box: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } } }],
    2950,
    m => m.target.box,
  );
  assert.equal(camHold.scale, cam.scale);

  const segHold = evaluateVideoSegmentTime(
    [{ start_ms: 1000, end_ms: 3000, trim_start_ms: 500, rate: 2 }],
    0,
    3500,
    true,
    1,
    false,
    1,
  );
  assert.equal(segHold.active, false);
  assert.equal(segHold.playing, false);
  assert.equal(segHold.timeSec, 4.5);

  const ducked = evaluateMusicClipGain(
    { id: 'score', kind: 'music', src: 'bed.wav', duration_ms: 10000, volume: 1, ducking: { gain: 0.3, attack_ms: 100, release_ms: 200 } },
    [{ id: 's1', kind: 'speech', src: 's1.wav', start_ms: 1000, end_ms: 2000, duration_ms: 1000 }],
    1500,
    10000,
  );
  assert.ok(Math.abs(ducked - 0.3) < 1e-6);

  const intervals = resolveCutIntervals(
    [
      { id: 'a', index: 1, title: 'A', start_ms: 0, end_ms: 2000, transcript: [], snippets: [], links: [] },
      { id: 'b', index: 2, title: 'B', start_ms: 2000, end_ms: 5000, transcript: [], snippets: [], links: [] },
      { id: 'c', index: 3, title: 'C', start_ms: 5000, end_ms: 8000, transcript: [], snippets: [], links: [] },
    ],
    { id: 'short', label: 'Short', segments: [{ chapter: 'a' }, { chapter: 'c' }] },
  );
  assert.deepEqual(snapSourceTimeToCut(intervals, 2500), { timeMs: 5000, ended: false });
  assert.deepEqual(snapSourceTimeToCut(intervals, 8500), { timeMs: 7999, ended: true });
});

test('v1.1 easing: cubic-bezier solver and damped spring curve', () => {
  // Endpoints and linear identity
  assert.equal(applyEasing(0, [0.42, 0, 0.58, 1]), 0);
  assert.equal(applyEasing(1, [0.42, 0, 0.58, 1]), 1);
  assert.ok(Math.abs(applyEasing(0.35, [0, 0, 1, 1]) - 0.35) < 1e-5);
  assert.ok(Math.abs(applyEasing(0.5, [0.42, 0, 0.58, 1]) - 0.5) < 1e-3);

  // Overshoot cubic-bezier exceeds 1 in mid-flight
  const overshoot = applyEasing(0.65, [0.34, 1.56, 0.64, 1]);
  assert.ok(overshoot > 1.0, `Expected overshoot > 1, got ${overshoot}`);

  // Spring starts at 0, overshoots gently in mid-flight, settles at 1
  assert.equal(applyEasing(0, 'spring'), 0);
  assert.equal(applyEasing(1, 'spring'), 1);
  const springPeak = applyEasing(0.42, 'spring');
  assert.ok(springPeak > 1.02 && springPeak < 1.15, `Expected gentle spring overshoot, got ${springPeak}`);

  // Overshooting spring must keep dimensions/scale positive while preserving position overshoot
  const shrinkLayer = {
    id: 'shrink',
    start_ms: 0,
    end_ms: 1000,
    motion: {
      keyframes: [
        { at_ms: 0, box: { x: 0, y: 0, width: 1, height: 1 }, scale: 1 },
        { at_ms: 1000, box: { x: 0.5, y: 0.5, width: 0.01, height: 0.01 }, scale: 0.01, easing: 'spring' },
      ],
    },
  };
  const midShrink = evaluateVisualState(shrinkLayer, 420);
  assert.ok(midShrink.box.x > 0.5, `Expected position overshoot > 0.5, got ${midShrink.box.x}`);
  assert.ok(midShrink.box.width > 0, `Expected positive width, got ${midShrink.box.width}`);
  assert.ok(midShrink.box.height > 0, `Expected positive height, got ${midShrink.box.height}`);
  assert.ok(midShrink.scale > 0, `Expected positive scale, got ${midShrink.scale}`);
});

test('v1.1 transitions: editorial wipes, slides, blur dissolve, and keyframed blur', () => {
  const wipeLayer = {
    id: 'wipe',
    start_ms: 0,
    end_ms: 2000,
    enter: { kind: 'wipe-right', duration_ms: 400, easing: 'linear' },
    exit: { kind: 'wipe-down', duration_ms: 400, easing: 'linear' },
  };
  const enterMid = evaluateVisualState(wipeLayer, 200);
  assert.ok(enterMid.clipInset);
  assert.ok(Math.abs(enterMid.clipInset.right - 0.5) < 1e-6);
  assert.equal(enterMid.clipInset.left, 0);

  const settle = evaluateVisualState(wipeLayer, 1000);
  assert.equal(settle.clipInset, undefined);

  const exitMid = evaluateVisualState(wipeLayer, 1800);
  assert.ok(exitMid.clipInset);
  assert.ok(Math.abs(exitMid.clipInset.top - 0.5) < 1e-6);

  // Blur-dissolve enter + keyframed rack-focus blur
  const blurLayer = {
    id: 'dof',
    start_ms: 0,
    end_ms: 3000,
    filter: { blur: 2 },
    enter: { kind: 'blur', duration_ms: 500, easing: 'linear' },
    motion: {
      keyframes: [
        { at_ms: 0, blur: 10 },
        { at_ms: 2000, blur: 0, easing: [0.25, 0.1, 0.25, 1] },
      ],
    },
  };
  const atStart = evaluateVisualState(blurLayer, 0);
  assert.equal(atStart.opacity, 0);
  assert.ok(atStart.blur > 20, `Expected combined keyframe + transition blur, got ${atStart.blur}`);
  const atMid = evaluateVisualState(blurLayer, 1000);
  assert.ok(atMid.blur > 0 && atMid.blur < 10);
  const atEnd = evaluateVisualState(blurLayer, 2500);
  assert.equal(atEnd.blur, 0);

  // Slide-down and slide-right directions
  const slideLayer = {
    id: 'slide',
    start_ms: 0,
    end_ms: 2000,
    enter: { kind: 'slide-down', duration_ms: 400, easing: 'linear' },
    exit: { kind: 'slide-right', duration_ms: 400, easing: 'linear' },
  };
  assert.ok(evaluateVisualState(slideLayer, 100).offsetY < 0);
  assert.ok(evaluateVisualState(slideLayer, 1900).offsetX > 0);
});

test('v1.1 camera: smooth camera-to-camera handoff without snapping back to 1x', () => {
  const moves = [
    {
      id: 'c1',
      start_ms: 0,
      end_ms: 2000,
      transition_ms: 400,
      easing: 'linear',
      target: { box: { x: 0.0, y: 0.0, width: 0.4, height: 0.4 } },
    },
    {
      id: 'c2',
      start_ms: 2000,
      end_ms: 4000,
      transition_ms: 400,
      easing: 'linear',
      target: { box: { x: 0.6, y: 0.6, width: 0.4, height: 0.4 } },
    },
    {
      id: 'c3',
      start_ms: 5000,
      end_ms: 7000,
      transition_ms: 400,
      easing: 'linear',
      target: { box: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } },
    },
  ];
  const resolveBox = m => m.target.box;

  const endOfC1 = evaluateCamera(moves, 1999, resolveBox);
  const startOfC2 = evaluateCamera(moves, 2000, resolveBox);
  const midC2 = evaluateCamera(moves, 2200, resolveBox);
  const settledC2 = evaluateCamera(moves, 2500, resolveBox);

  // Contiguous handoff starts from c1's resolved transform instead of 1x
  assert.ok(Math.abs(startOfC2.scale - endOfC1.scale) < 1e-6);
  assert.ok(Math.abs(startOfC2.tx - endOfC1.tx) < 1e-6);
  assert.ok(Math.abs(startOfC2.ty - endOfC1.ty) < 1e-6);

  // Mid-handoff stays zoomed in and pans smoothly across center
  assert.ok(midC2.scale > 1.8);
  assert.ok(Math.abs(midC2.tx) < 1e-6);
  assert.ok(Math.abs(midC2.ty) < 1e-6);
  assert.ok(settledC2.tx < 0 && settledC2.ty < 0);

  // Gap before c3 resets to 1x full stage before easing in
  const startOfC3 = evaluateCamera(moves, 5000, resolveBox);
  assert.equal(startOfC3.scale, 1);
  assert.equal(startOfC3.tx, 0);

  // Overlapping handoff also starts from outgoing camera's resolved state
  const overlapping = [
    { ...moves[0], end_ms: 2500 },
    { ...moves[1], start_ms: 2000 },
  ];
  const overlapStart = evaluateCamera(overlapping, 2000, resolveBox);
  assert.ok(Math.abs(overlapStart.scale - endOfC1.scale) < 1e-6);

  // Outgoing camera targeting an animated visual must freeze its geometry at handoff time (move.start_ms)
  const animatedResolver = (m, atMs) => m.id === 'c1'
    ? { x: atMs / 10000, y: 0, width: 0.4, height: 0.4 }
    : m.target.box;
  const handoffSeenTimestamps = [];
  evaluateCamera(moves, 2200, (m, atMs) => {
    handoffSeenTimestamps.push([m.id, atMs]);
    return animatedResolver(m, atMs);
  });
  assert.deepEqual(handoffSeenTimestamps, [['c2', 2200], ['c1', 2000]]);
});

test('v1.1 parent tracking, cycle rejection, cross-space rejection, and mask formatting', () => {
  const parent = {
    id: 'card',
    start_ms: 0,
    end_ms: 4000,
    box: { x: 0.1, y: 0.2, width: 0.4, height: 0.4 },
    motion: {
      keyframes: [
        { at_ms: 0, x: 0.1, y: 0.2, scale: 1, rotation_deg: 0 },
        { at_ms: 2000, x: 0.4, y: 0.3, scale: 2, rotation_deg: 90 },
      ],
    },
  };
  const callout = {
    id: 'badge',
    parent: 'card',
    start_ms: 0,
    end_ms: 4000,
    // Placed 0.1 to the right of card's base center (0.3, 0.4) => center at (0.4, 0.4)
    box: { x: 0.35, y: 0.35, width: 0.1, height: 0.1 },
  };
  const all = [parent, callout];
  validateVisualParentGraph(all);

  // At t=2000: card center moved to (0.6, 0.5), scaled 2x, rotated 90deg CW.
  // Relative vector (0.1, 0) scaled 2x => (0.2, 0), rotated 90deg => (0, 0.2) => new badge center (0.6, 0.7)
  const st = evaluateVisualState(callout, 2000, all);
  const badgeCx = st.box.x + st.offsetX + st.box.width / 2;
  const badgeCy = st.box.y + st.offsetY + st.box.height / 2;
  assert.ok(Math.abs(badgeCx - 0.6) < 1e-6, `Expected badgeCx=0.6, got ${badgeCx}`);
  assert.ok(Math.abs(badgeCy - 0.7) < 1e-6, `Expected badgeCy=0.7, got ${badgeCy}`);
  assert.equal(st.scale, 2);
  assert.equal(st.rotationDeg, 90);

  // Non-square stage (1280x720): 0.1 stage-width right (128px) rotated 90deg CW with scale 2 moves 256px (256/720) down
  const st16x9 = evaluateVisualState(callout, 2000, all, 1280 / 720);
  const badgeCx16x9 = st16x9.box.x + st16x9.offsetX + st16x9.box.width / 2;
  const badgeCy16x9 = st16x9.box.y + st16x9.offsetY + st16x9.box.height / 2;
  assert.ok(Math.abs(badgeCx16x9 - 0.6) < 1e-6);
  assert.ok(Math.abs(badgeCy16x9 - (0.5 + 0.2 * (1280 / 720))) < 1e-6);

  // Cycle rejection (direct & indirect)
  const cyclic = [
    { id: 'a', parent: 'b', start_ms: 0, end_ms: 1000 },
    { id: 'b', parent: 'a', start_ms: 0, end_ms: 1000 },
  ];
  assert.throws(() => validateVisualParentGraph(cyclic), /cycle/i);
  assert.throws(() => evaluateVisualState(cyclic[0], 500, cyclic), /cycle/i);
  assert.equal(
    isWebVideoManifest({ version: 1, viewport: { width: 1280, height: 720 }, duration_ms: 1000, visuals: cyclic }),
    false,
  );

  // Cross-space parent rejection
  const crossSpace = [
    { id: 'stage-a', space: 'stage', start_ms: 0, end_ms: 1000 },
    { id: 'frame-b', space: 'frame', parent: 'stage-a', start_ms: 0, end_ms: 1000 },
  ];
  assert.throws(() => validateVisualParentGraph(crossSpace), /space/i);
  assert.equal(
    isWebVideoManifest({ version: 1, viewport: { width: 1280, height: 720 }, duration_ms: 1000, visuals: crossSpace }),
    false,
  );

  // Mask CSS formatting
  assert.match(formatMaskCss({ kind: 'radial', cx: 0.5, cy: 0.5, inner: 0.3, outer: 0.7 }), /^radial-gradient\(circle at 50% 50%, #000 30%, transparent 70%\)$/);
  assert.match(formatMaskCss({ kind: 'linear', angle_deg: 90, start: 0.2, end: 0.8, invert: true }), /^linear-gradient\(90deg, transparent 20%, #000 80%\)$/);
  assert.equal(formatMaskCss({ kind: 'svg', src: 'assets/mask.svg' }, s => `/base/${s}`), 'url("/base/assets/mask.svg")');
});

test('v1.1 audio: clip fade_in_ms, fade_out_ms, gain[] automation, and stereo pan math', () => {
  const clip = {
    id: 'sfx-1',
    kind: 'sfx',
    src: 'assets/whoosh.wav',
    start_ms: 1000,
    end_ms: 5000,
    duration_ms: 4000,
    volume: 0.8,
    fade_in_ms: 500,
    fade_out_ms: 1000,
    pan: -0.6,
    gain: [
      { at_ms: 1000, value: 1.0 },
      { at_ms: 3000, value: 0.5 },
      { at_ms: 5000, value: 1.0 },
    ],
  };
  // At start: fade-in = 0
  assert.equal(evaluateAudioClipGain(clip, 1000), 0);
  // Halfway into fade-in (t=1250): fadeIn=0.5, env=0.9375, vol=0.8 => 0.375
  assert.ok(Math.abs(evaluateAudioClipGain(clip, 1250) - 0.8 * 0.9375 * 0.5) < 1e-6);
  // Midpoint (t=3000): no fade, env=0.5, vol=0.8 => 0.4
  assert.ok(Math.abs(evaluateAudioClipGain(clip, 3000) - 0.4) < 1e-6);
  // Halfway into fade-out (t=4500): fadeOut=0.5, env=0.875, vol=0.8 => 0.35
  assert.ok(Math.abs(evaluateAudioClipGain(clip, 4500) - 0.8 * 0.875 * 0.5) < 1e-6);
  // Pan clamped to [-1, 1]
  assert.equal(evaluateAudioClipPan(clip), -0.6);
  assert.equal(evaluateAudioClipPan({ ...clip, pan: 2.5 }), 1);
});

test('schemas/webvideo.v1.json validates v1.1 compositing, transitions, easing, mask, parent, and audio fields', async () => {
  const validate = await compileWebVideoSchema();
  const v11Manifest = {
    version: 1,
    viewport: { width: 1280, height: 720 },
    duration_ms: 5000,
    visuals: [
      {
        id: 'bg',
        kind: 'svg',
        src: 'assets/bg.svg',
        start_ms: 0,
        end_ms: 5000,
        blend: 'screen',
        filter: { blur: 4, brightness: 1.1, contrast: 1.05, saturate: 1.2, grayscale: 0.1 },
        backdrop_blur: 12,
        mask: { kind: 'radial', cx: 0.5, cy: 0.5, inner: 0.3, outer: 0.8 },
        enter: { kind: 'wipe-right', duration_ms: 400, easing: [0.34, 1.56, 0.64, 1] },
        exit: { kind: 'blur', duration_ms: 400, easing: 'spring' },
        motion: {
          keyframes: [
            { at_ms: 0, blur: 8, easing: 'spring' },
            { at_ms: 2000, blur: 0, easing: [0.22, 1, 0.36, 1] },
          ],
        },
      },
      {
        id: 'callout',
        kind: 'svg',
        src: 'assets/callout.svg',
        parent: 'bg',
        start_ms: 500,
        end_ms: 4500,
        mask: { kind: 'svg', src: 'assets/mask.svg' },
      },
    ],
    audio: [
      {
        id: 'a1',
        kind: 'sfx',
        src: 'assets/a1.wav',
        start_ms: 0,
        end_ms: 4000,
        duration_ms: 4000,
        fade_in_ms: 200,
        fade_out_ms: 300,
        pan: 0.5,
        gain: [
          { at_ms: 0, value: 1 },
          { at_ms: 2000, value: 0.4 },
        ],
      },
    ],
    camera: [
      {
        id: 'cam1',
        start_ms: 0,
        end_ms: 2500,
        easing: [0.42, 0, 0.58, 1],
        target: { box: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } },
      },
    ],
  };
  assert.equal(validate(v11Manifest), true, JSON.stringify(validate.errors));

  // Reject invalid cubic-bezier x1 > 1
  const badBezier = structuredClone(v11Manifest);
  badBezier.camera[0].easing = [1.5, 0, 0.5, 1];
  assert.equal(validate(badBezier), false);

  // Reject invalid pan > 1
  const badPan = structuredClone(v11Manifest);
  badPan.audio[0].pan = 1.5;
  assert.equal(validate(badPan), false);
});

test('nested kind: "webvideo" clock/cut mapping, cycle rejection, depth cap, and child speech ducking', async () => {
  // 1. Cycle rejection & depth cap
  const rootUrl = 'https://example.test/root/webvideo.json';
  const childUrl = 'https://example.test/child/webvideo.json';
  const grandUrl = 'https://example.test/grand/webvideo.json';
  const ancestors = new Set([rootUrl]);
  assert.equal(assertValidSubVideoNesting(childUrl, ancestors, 1), childUrl);
  assert.throws(() => assertValidSubVideoNesting(rootUrl + '#hash', ancestors, 1), /Circular webvideo nesting/i);
  ancestors.add(childUrl);
  assert.equal(assertValidSubVideoNesting(grandUrl, ancestors, 2), grandUrl);
  assert.throws(() => assertValidSubVideoNesting('https://example.test/deep/webvideo.json', ancestors, 3), /Maximum webvideo nesting depth/i);

  // 2. Child clock + segment rate + cut interval mapping
  const layer = {
    start_ms: 2000,
    end_ms: 10000,
    segments: [{ start_ms: 2000, end_ms: 10000, trim_start_ms: 1000, rate: 2 }],
    muted: false,
    volume: 0.8,
  };
  const cutIntervals = [
    { chapterId: 'a', startMs: 1000, endMs: 4000 }, // 3000ms
    { chapterId: 'c', startMs: 8000, endMs: 12000 }, // 4000ms
  ];
  // At parent t=2000: local = 1000ms -> inside interval 'a' at 1000 + 1000 = 2000ms
  const c0 = evaluateSubVideoClock(layer, 2000, true, 1, 15000, cutIntervals);
  assert.equal(c0.active, true);
  assert.equal(c0.playing, true);
  assert.equal(c0.timeMs, 2000);
  assert.equal(c0.rate, 2);

  // At parent t=3500: local = 1000 + 1500*2 = 4000ms -> 1000ms into interval 'c' => 9000ms
  const c1 = evaluateSubVideoClock(layer, 3500, true, 1, 15000, cutIntervals);
  assert.equal(c1.active, true);
  assert.equal(c1.timeMs, 9000);

  // Beyond total cut duration (7000ms): holds final frame of last interval (11999ms) and stops playing
  const cEnd = evaluateSubVideoClock(layer, 8000, true, 1, 15000, cutIntervals);
  assert.equal(cEnd.active, false);
  assert.equal(cEnd.playing, false);
  assert.equal(cEnd.timeMs, 11999);

  // 2b. Reverse mapping child time -> parent time (for interactions & webvideo:navigate)
  assert.equal(mapChildTimeToParent(layer, 2000, cutIntervals), 2000);
  assert.equal(mapChildTimeToParent(layer, 9000, cutIntervals), 3500);
  assert.equal(mapChildTimeToParent(layer, 6000, cutIntervals), undefined);
  // Repeated source ranges resolve against the active parent segment when referenceParentMs is supplied
  const repeatedSegLayer = {
    start_ms: 0,
    end_ms: 5000,
    segments: [
      { start_ms: 0, end_ms: 2000, trim_start_ms: 0, rate: 1 },
      { start_ms: 3000, end_ms: 5000, trim_start_ms: 0, rate: 1 },
    ],
  };
  assert.equal(mapChildTimeToParent(repeatedSegLayer, 1000, undefined, 3500), 4000);

  // 3. Unmuted child speech ducks parent soundtrack; muted child does not
  const childAudio = [
    { id: 'cs1', kind: 'speech', src: 's.wav', start_ms: 2000, end_ms: 4000, duration_ms: 2000 },
    { id: 'sfx1', kind: 'sfx', src: 'x.wav', start_ms: 0, end_ms: 1000, duration_ms: 1000 },
  ];
  const speechWins = projectChildSpeechWindows(layer, childAudio, 15000, cutIntervals);
  // Child speech [2000..4000] maps to cut-local [1000..3000], and with trim=1000 rate=2 -> parent [2000..3000]
  assert.deepEqual(speechWins, [{ start_ms: 2000, end_ms: 3000 }]);

  const parentTrack = { id: 'score', kind: 'music', src: 'bed.wav', duration_ms: 12000, volume: 1, ducking: { gain: 0.25, attack_ms: 100, release_ms: 200 } };
  const duckedByChild = evaluateMusicClipGain(parentTrack, [], 2500, 12000, speechWins);
  assert.ok(Math.abs(duckedByChild - 0.25) < 1e-6);

  const mutedWins = projectChildSpeechWindows({ ...layer, muted: true }, childAudio, 15000, cutIntervals);
  assert.deepEqual(mutedWins, []);
  const unducked = evaluateMusicClipGain(parentTrack, [], 2500, 12000, mutedWins);
  assert.equal(unducked, 1);

  // 4. Schema validates kind: "webvideo"
  const validate = await compileWebVideoSchema();
  const nestedManifest = JSON.parse(await readFile('examples/nested/webvideo.json', 'utf8'));
  assert.equal(validate(nestedManifest), true, JSON.stringify(validate.errors));
});

test('src/** and schemas/webvideo.v1.json contain zero authoring-tool leaks', async () => {
  const srcFiles = (await readdir('src', { recursive: true }))
    .filter(f => f.endsWith('.ts'))
    .map(f => join('src', f));
  const forbidden = /\b(slidevideo|slidev|reveal\.js|marp|html-deck|webapp-keyframes|sceneId)\b|\?scene=/i;
  for (const file of [...srcFiles, 'schemas/webvideo.v1.json', 'SPEC.md']) {
    const text = await readFile(file, 'utf8');
    assert.doesNotMatch(text, forbidden, `${file} contains forbidden vocabulary`);
  }
});

test('#33: effects look up suffixed measurement IDs for arrows, spotlights, and lasers', () => {
  const seenIds = [];
  const resolveGeometry = (id) => {
    seenIds.push(id);
    const map = {
      'arr1:from': { box: { x: 0.1, y: 0.1, width: 0.1, height: 0.1 } },
      'arr1:to': { box: { x: 0.8, y: 0.8, width: 0.1, height: 0.1 } },
      'las1:pt:0': { box: { x: 0.2, y: 0.2, width: 0.1, height: 0.1 } },
      'las1:pt:1': { box: { x: 0.6, y: 0.6, width: 0.1, height: 0.1 } },
    };
    return map[id];
  };
  const noop = () => {};
  const ctx = {
    clearRect: noop,
    save: noop,
    restore: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    closePath: noop,
    stroke: noop,
    fill: noop,
    arc: noop,
    createRadialGradient: () => ({ addColorStop: noop }),
  };

  paintWebVideoEffects(
    ctx,
    1280,
    720,
    [
      {
        id: 'arr1',
        kind: 'arrow',
        visual: 'v1',
        start_ms: 0,
        end_ms: 1000,
        from: { target: { selector: '#a' } },
        to: { target: { selector: '#b' } },
        color: '#38bdf8',
        opacity: 1,
        width: 3,
      },
      {
        id: 'las1',
        kind: 'laser',
        visual: 'v1',
        start_ms: 0,
        end_ms: 1000,
        points: [
          { target: { selector: '#p0' } },
          { target: { selector: '#p1' } },
        ],
        color: '#ef4444',
        opacity: 1,
        radius: 6,
      },
    ],
    500,
    resolveGeometry,
  );

  assert.deepEqual(seenIds, ['arr1:from', 'arr1:to', 'las1:pt:0', 'las1:pt:1']);
});

test('#34: validateWebVideoManifest rejects malformed effects, reversed intervals, duplicate IDs, and missing references', () => {
  const base = {
    version: 1,
    viewport: { width: 1280, height: 720 },
    duration_ms: 5000,
    visuals: [{ id: 'v1', kind: 'svg', src: 'a.svg', start_ms: 0, end_ms: 5000 }],
    chapters: [{ id: 'ch1', index: 1, title: 'Intro', start_ms: 0, end_ms: 5000, transcript: [], snippets: [], links: [] }],
  };
  assert.equal(validateWebVideoManifest(base), null);
  assert.equal(isWebVideoManifest(base), true);

  // Malformed laser with waypoints instead of points
  const badLaser = {
    ...base,
    effects: [{ id: 'e1', kind: 'laser', start_ms: 0, end_ms: 1000, waypoints: [{ x: 0.1, y: 0.1 }], color: '#f00', opacity: 1, radius: 5 }],
  };
  assert.match(validateWebVideoManifest(badLaser) ?? '', /laser.*points/i);
  assert.equal(isWebVideoManifest(badLaser), false);

  // Malformed spotlight with target instead of targets
  const badSpotlight = {
    ...base,
    effects: [{ id: 'e1', kind: 'spotlight', start_ms: 0, end_ms: 1000, target: { box: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 } }, opacity: 0.6 }],
  };
  assert.match(validateWebVideoManifest(badSpotlight) ?? '', /spotlight.*targets/i);

  // Reversed interval
  const reversedVisual = {
    ...base,
    visuals: [{ id: 'v1', kind: 'svg', src: 'a.svg', start_ms: 2000, end_ms: 1000 }],
  };
  assert.match(validateWebVideoManifest(reversedVisual) ?? '', /end_ms > start_ms/i);

  // Duplicate visual ID
  const dupVisual = {
    ...base,
    visuals: [
      { id: 'v1', kind: 'svg', src: 'a.svg', start_ms: 0, end_ms: 2000 },
      { id: 'v1', kind: 'svg', src: 'b.svg', start_ms: 2000, end_ms: 4000 },
    ],
  };
  assert.match(validateWebVideoManifest(dupVisual) ?? '', /duplicate visual id/i);

  // Missing parent reference
  const missingParent = {
    ...base,
    visuals: [{ id: 'v1', kind: 'svg', src: 'a.svg', parent: 'ghost', start_ms: 0, end_ms: 2000 }],
  };
  assert.match(validateWebVideoManifest(missingParent) ?? '', /missing parent/i);

  // Missing chapter in cut
  const missingCutChapter = {
    ...base,
    cuts: [{ id: 'short', label: 'Short', segments: [{ chapter: 'ch1' }, { chapter: 'ch-missing' }] }],
  };
  assert.match(validateWebVideoManifest(missingCutChapter) ?? '', /missing chapter/i);

  // Missing visual in effect
  const missingEffectVisual = {
    ...base,
    effects: [{ id: 'e1', kind: 'highlight', visual: 'missing-vis', start_ms: 0, end_ms: 1000, target: { box: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 } }, color: '#ff0', opacity: 0.5 }],
  };
  assert.match(validateWebVideoManifest(missingEffectVisual) ?? '', /missing visual/i);
});

test('#35: parseWebVtt parses cues, timestamps, voice speakers, notes, and skips malformed entries', () => {
  const vtt = `\uFEFFWEBVTT - Demo captions

NOTE This comment is ignored

STYLE
::cue { color: white; }

1
00:00.500 --> 00:02.250 align:center
<v Alice>Hello <b>world</b> &amp; friends</v>

00:01:03.000 --> 00:01:05.500
Line one
Line two

NOTE1
00:01:06.000 --> 00:01:07.000
Identifier starting with NOTE

STYLES
00:01:07.000 --> 00:01:08.000
Identifier starting with STYLE

REGION1
00:01:08.000 --> 00:01:09.000
Identifier starting with REGION

bad --> timestamp
Ignored cue
`;
  const cues = parseWebVtt(vtt);
  assert.equal(cues.length, 5);
  assert.deepEqual(cues[0], {
    index: 1,
    start_ms: 500,
    end_ms: 2250,
    text: 'Hello world & friends',
    speaker: 'Alice',
  });
  assert.deepEqual(cues[1], {
    index: 2,
    start_ms: 63000,
    end_ms: 65500,
    text: 'Line one\nLine two',
  });
  assert.deepEqual(cues.slice(2).map(c => c.text), [
    'Identifier starting with NOTE',
    'Identifier starting with STYLE',
    'Identifier starting with REGION',
  ]);
});

test('#36: sampleLaserPosition honors point dwell_ms and scales overlong holds proportionally', () => {
  const pts = [
    { x: 0.1, y: 0.2, dwell_ms: 500 },
    { x: 0.9, y: 0.2, dwell_ms: 0 },
  ];
  // During the 500 ms dwell on point 0, head stays at point 0
  assert.deepEqual(sampleLaserPosition(pts, 0, 1000, 0), { x: 0.1, y: 0.2 });
  assert.deepEqual(sampleLaserPosition(pts, 0, 1000, 250), { x: 0.1, y: 0.2 });
  assert.deepEqual(sampleLaserPosition(pts, 0, 1000, 500), { x: 0.1, y: 0.2 });
  // After dwell, moves across remaining 500 ms
  const mid = sampleLaserPosition(pts, 0, 1000, 750);
  assert.ok(Math.abs(mid.x - 0.5) < 1e-6);
  assert.deepEqual(sampleLaserPosition(pts, 0, 1000, 1000), { x: 0.9, y: 0.2 });

  // Overlong holds (total dwell 2000 ms > 1000 ms duration) scale proportionally: 1500/2000 = 750ms at p0, 250ms at p1
  const overlong = [
    { x: 0.2, y: 0.2, dwell_ms: 1500 },
    { x: 0.8, y: 0.8, dwell_ms: 500 },
  ];
  assert.deepEqual(sampleLaserPosition(overlong, 0, 1000, 700), { x: 0.2, y: 0.2 });
  assert.deepEqual(sampleLaserPosition(overlong, 0, 1000, 800), { x: 0.8, y: 0.8 });
});

test('#37: interaction pauses clamp inside the half-open interval even when frames skip past end_ms', () => {
  const interactions = [
    { id: 'i1', kind: 'cta', start_ms: 1000, end_ms: 2000, pause: 'end', label: 'Continue' },
    { id: 'i2', kind: 'cta', start_ms: 2000, end_ms: 3000, pause: 'start', label: 'Next' },
  ];
  const triggered = new Set();

  // Frame skips from 1800ms to 2200ms (e.g., 4x rate): must pause at 1999ms (still inside i1)
  const hit1 = findTriggeredInteractionPause(interactions, 1800, 2200, triggered);
  assert.ok(hit1);
  assert.equal(hit1.key, 'i1:end');
  assert.equal(hit1.pauseAtMs, 1999);
  assert.ok(hit1.pauseAtMs >= interactions[0].start_ms && hit1.pauseAtMs < interactions[0].end_ms);

  // After marking i1:end triggered and advancing past 2000ms, i2:start pauses at 2000ms
  triggered.add(hit1.key);
  const hit2 = findTriggeredInteractionPause(interactions, 1999, 2050, triggered);
  assert.ok(hit2);
  assert.equal(hit2.key, 'i2:start');
  assert.equal(hit2.pauseAtMs, 2000);
});

test('#38: collectCrossedCompanionCues fires crossed cues in timeline order across large frame steps and loops', () => {
  const cues = [
    { at_ms: 1200, open: true, tab: 'links' },
    { at_ms: 950, open: true, tab: 'code' },
    { at_ms: 2500, open: false },
  ];
  const triggered = new Set();

  // 4x frame jump from 900ms to 1300ms crosses both 950ms and 1200ms in chronological order
  const crossed = collectCrossedCompanionCues(cues, 900, 1300, triggered);
  assert.deepEqual(crossed.map(c => c.cue.at_ms), [950, 1200]);
  for (const item of crossed) triggered.add(item.index);

  // Already-triggered cues do not fire again
  assert.deepEqual(collectCrossedCompanionCues(cues, 900, 1300, triggered), []);

  // After loop reset (clearing triggered), cues fire again
  triggered.clear();
  const replayed = collectCrossedCompanionCues(cues, 900, 1300, triggered);
  assert.deepEqual(replayed.map(c => c.cue.at_ms), [950, 1200]);

  // Outgoing cut flush excludes the half-open end boundary (1000ms) while incoming start includes 3000ms
  const cutCues = [
    { at_ms: 995, open: true, tab: 'code' },
    { at_ms: 1000, open: false },
    { at_ms: 3000, open: true, tab: 'links' },
  ];
  const cutTriggered = new Set();
  assert.deepEqual(
    collectCrossedCompanionCues(cutCues, 990, 1000, cutTriggered, false, true).map(c => c.cue.at_ms),
    [995],
  );
  assert.deepEqual(
    collectCrossedCompanionCues(cutCues, 3000, 3000, cutTriggered, true).map(c => c.cue.at_ms),
    [3000],
  );
});

test('#39: computeLayerStackOrder preserves fractional z, equal-z order, and keeps stage effects above high-z visuals', () => {
  const order = computeLayerStackOrder([
    { id: 'high', space: 'stage', z: 1000 },
    { id: 'frac-b', space: 'stage', z: 1.5 },
    { id: 'frac-a', space: 'stage', z: 1.2 },
    { id: 'tie-1', space: 'stage', z: 1.2 },
    { id: 'frame-hud', space: 'frame', z: 0.5 },
  ]);
  const zFracA = order.byId.get('frac-a');
  const zTie1 = order.byId.get('tie-1');
  const zFracB = order.byId.get('frac-b');
  const zHigh = order.byId.get('high');
  assert.ok(zFracA && zTie1 && zFracB && zHigh);
  assert.ok(Number.isInteger(zFracA.wrapperZ) && Number.isInteger(zFracB.wrapperZ));
  assert.ok(zFracA.wrapperZ < zFracA.effectZ);
  assert.ok(zFracA.effectZ < zTie1.wrapperZ);
  assert.ok(zTie1.effectZ < zFracB.wrapperZ);
  assert.ok(zFracB.effectZ < zHigh.wrapperZ);
  assert.ok(zHigh.effectZ < order.stageEffectsZ);
});

test('#40: zero-volume and all-zero-gain speech clips do not duck music on root or nested timelines', () => {
  const track = { id: 'score', kind: 'music', src: 'bed.wav', duration_ms: 10000, volume: 1, ducking: { gain: 0.2, attack_ms: 100, release_ms: 200 } };
  const silentVol = { id: 's0', kind: 'speech', src: 's.wav', start_ms: 1000, end_ms: 3000, duration_ms: 2000, volume: 0 };
  const silentGain = {
    id: 'sg0',
    kind: 'speech',
    src: 's.wav',
    start_ms: 1000,
    end_ms: 3000,
    duration_ms: 2000,
    volume: 1,
    gain: [{ at_ms: 1000, value: 0 }, { at_ms: 3000, value: 0 }],
  };
  const audible = { id: 's1', kind: 'speech', src: 's.wav', start_ms: 1000, end_ms: 3000, duration_ms: 2000, volume: 0.8 };

  assert.equal(isAudibleSpeechClip(silentVol), false);
  assert.equal(isAudibleSpeechClip(silentGain), false);
  assert.equal(isAudibleSpeechClip(audible), true);

  // Root music ignores silent speech
  assert.equal(evaluateMusicClipGain(track, [silentVol, silentGain], 2000, 10000), 1);
  // Audible overlapping speech still ducks
  assert.ok(Math.abs(evaluateMusicClipGain(track, [silentVol, audible], 2000, 10000) - 0.2) < 1e-6);

  // Child projection matches root eligibility
  const layer = { start_ms: 0, end_ms: 10000, muted: false, volume: 1 };
  assert.deepEqual(projectChildSpeechWindows(layer, [silentVol, silentGain], 10000), []);
  assert.deepEqual(projectChildSpeechWindows(layer, [silentVol, audible], 10000), [{ start_ms: 1000, end_ms: 3000 }]);
});

test('#41: evaluateVideoSegmentTime holds the nearest source boundary in segment gaps with tie going to previous end', () => {
  const segments = [
    { start_ms: 0, end_ms: 1000, trim_start_ms: 0, rate: 1 },
    { start_ms: 2000, end_ms: 3000, trim_start_ms: 7000, rate: 1 },
  ];
  // Closer to previous end (1000ms) -> holds 1.0s
  const nearPrev = evaluateVideoSegmentTime(segments, 0, 1200, true, 1, false, 1);
  assert.equal(nearPrev.active, false);
  assert.equal(nearPrev.timeSec, 1);
  // Exact midpoint tie (1500ms) -> holds preceding end (1.0s)
  const midTie = evaluateVideoSegmentTime(segments, 0, 1500, true, 1, false, 1);
  assert.equal(midTie.timeSec, 1);
  // Closer to next start (2000ms) -> holds 7.0s
  const nearNext = evaluateVideoSegmentTime(segments, 0, 1999, true, 1, false, 1);
  assert.equal(nearNext.active, false);
  assert.equal(nearNext.timeSec, 7);
  // Nested sub-video clock inherits the same nearest-boundary hold
  const subHold = evaluateSubVideoClock({ start_ms: 0, end_ms: 4000, segments }, 1999, true, 1, 10000);
  assert.equal(subHold.active, false);
  assert.equal(subHold.timeMs, 7000);
});

test('#50: bridge origin, command, state patch, and HTML view payload validation', async () => {
  const {
    parseExpectedOrigin,
    isAllowedMessageOrigin,
    parseHostCommand,
    sanitizePlayerStatePatch,
    parseViewApplied,
    parseViewNavigate,
    parseViewKey,
    parseViewGeometry,
  } = await import('../dist/bridge.js');

  assert.equal(parseExpectedOrigin('https://publisher.example/views/app/index.html'), 'https://publisher.example');
  assert.equal(parseExpectedOrigin('javascript:alert(1)'), undefined);
  assert.equal(parseExpectedOrigin('not-a-url'), undefined);

  assert.equal(isAllowedMessageOrigin('https://publisher.example', 'https://publisher.example'), true);
  assert.equal(isAllowedMessageOrigin('https://other.example', 'https://publisher.example'), false);
  assert.equal(isAllowedMessageOrigin('null', 'https://publisher.example', { allowOpaque: true }), true);
  assert.equal(isAllowedMessageOrigin('null', 'https://publisher.example', { allowOpaque: false }), false);
  assert.equal(isAllowedMessageOrigin('https://any.example', undefined), true);

  assert.deepEqual(parseHostCommand({ type: 'webvideo:cmd', command: 'seek', ms: 1500 }), { command: 'seek', ms: 1500 });
  assert.equal(parseHostCommand({ type: 'webvideo:cmd', command: 'seek', ms: -1 }), undefined);
  assert.equal(parseHostCommand({ type: 'webvideo:cmd', command: 'seek', ms: Number.NaN }), undefined);
  assert.equal(parseHostCommand({ type: 'webvideo:cmd', command: 'setRate', rate: 10 }), undefined);
  assert.deepEqual(parseHostCommand({ type: 'webvideo:cmd', command: 'setRate', rate: 1.5 }), { command: 'setRate', rate: 1.5 });
  assert.equal(parseHostCommand({ type: 'webvideo:cmd', command: 'setVolume', volume: 2 }), undefined);
  assert.deepEqual(parseHostCommand({ type: 'webvideo:cmd', command: 'setAppearance', theme: null }), { command: 'setAppearance', theme: 'dark' });
  assert.equal(parseHostCommand({ type: 'webvideo:cmd', command: 'setAppearance', theme: 'neon' }), undefined);
  assert.equal(parseHostCommand({ type: 'webvideo:cmd', command: 'eval', code: '1+1' }), undefined);

  const patch = sanitizePlayerStatePatch({
    status: 'playing',
    elapsedMs: 1200,
    durationMs: 4000,
    playbackRate: 1.25,
    muted: true,
    unexpected: 'ignored',
  });
  assert.deepEqual(patch, { status: 'playing', elapsedMs: 1200, durationMs: 4000, playbackRate: 1.25, muted: true });

  assert.deepEqual(parseViewApplied({ type: 'webvideo:applied', view: 'v1', step: 0 }), { view: 'v1', step: 0 });
  assert.equal(parseViewApplied({ type: 'webvideo:applied', view: {} }), undefined);
  assert.deepEqual(parseViewNavigate({ type: 'webvideo:navigate', view: 'v2', step: 1 }), { view: 'v2', step: 1 });
  assert.deepEqual(parseViewKey({ type: 'webvideo:key', key: 'Space' }), { key: ' ' });
  assert.equal(parseViewKey({ type: 'webvideo:key', key: 'a' }), undefined);

  const parsedGeom = parseViewGeometry({
    type: 'webvideo:geometry',
    requestId: 'm-0-1',
    geometry: {
      hl1: { box: { x: 0.1, y: 0.2, width: 0.3, height: 0.1 } },
      unrequested: { box: { x: 0, y: 0, width: 1, height: 1 } },
      badBox: { box: { x: 99, y: 0, width: 1, height: 1 } },
    },
  }, new Set(['hl1', 'badBox']));
  assert.ok(parsedGeom);
  assert.deepEqual(Object.keys(parsedGeom.geometry), ['hl1']);
  assert.deepEqual(parsedGeom.geometry.hl1, { box: { x: 0.1, y: 0.2, width: 0.3, height: 0.1 } });
});

test('#51: URL helpers distinguish external HTTP(S) media from same-origin HTML execution', async () => {
  const { resolveHttpUrl, resolveSameOriginHtmlUrl } = await import('../dist/urls.js');
  const base = new URL('https://publisher.example/videos/demo/webvideo.json');

  // Passive media / nested / locale references allow HTTP(S) including external origins
  assert.equal(resolveHttpUrl('assets/clip.mp4', base)?.href, 'https://publisher.example/videos/demo/assets/clip.mp4');
  assert.equal(resolveHttpUrl('https://cdn.example/media/clip.mp4', base)?.href, 'https://cdn.example/media/clip.mp4');
  assert.equal(resolveHttpUrl('javascript:alert(1)', base), undefined);
  assert.equal(resolveHttpUrl('data:text/html,hi', base), undefined);
  assert.equal(resolveHttpUrl('file:///etc/passwd', base), undefined);

  // Active kind: "html" views must stay on the declaring manifest's own HTTP(S) origin
  assert.equal(resolveSameOriginHtmlUrl('views/app/index.html', base)?.href, 'https://publisher.example/videos/demo/views/app/index.html');
  assert.equal(resolveSameOriginHtmlUrl('https://publisher.example/shared/view.html', base)?.href, 'https://publisher.example/shared/view.html');
  assert.equal(resolveSameOriginHtmlUrl('https://host.example/internal.html', base), undefined);
  assert.equal(resolveSameOriginHtmlUrl('https://other.example/view.html', base), undefined);
  assert.equal(resolveSameOriginHtmlUrl('javascript:alert(1)', base), undefined);
  assert.equal(resolveSameOriginHtmlUrl('data:text/html,<script>1</script>', base), undefined);
  assert.equal(resolveSameOriginHtmlUrl('blob:https://publisher.example/123', base), undefined);

  // Local CLI remote-proxy preview preserves the upstream publisher origin without relaxing other origins
  const localProxyBase = new URL('http://127.0.0.1:4173/webvideo.json');
  assert.equal(
    resolveSameOriginHtmlUrl('https://publisher.example/video/views/app/index.html?variant=de', localProxyBase, 'https://publisher.example')?.href,
    'https://publisher.example/video/views/app/index.html?variant=de',
  );
  assert.equal(resolveSameOriginHtmlUrl('https://other.example/view.html', localProxyBase, 'https://publisher.example'), undefined);
  assert.equal(resolveSameOriginHtmlUrl('javascript:alert(1)', localProxyBase, 'https://publisher.example'), undefined);

  // Schema rejects non-HTTP(S) schemes for html, webvideo, and locale src
  const schema = JSON.parse(await readFile(join(process.cwd(), 'schemas/webvideo.v1.json'), 'utf8'));
  const ajv = new Ajv({ allErrors: true });
  const validate = ajv.compile(schema);
  const baseDoc = { version: 1, viewport: { width: 1280, height: 720 }, duration_ms: 2000 };
  assert.equal(validate({ ...baseDoc, visuals: [{ id: 'h', kind: 'html', src: 'views/app/index.html', start_ms: 0, end_ms: 2000 }] }), true);
  assert.equal(validate({ ...baseDoc, visuals: [{ id: 'h', kind: 'html', src: 'javascript:alert(1)', start_ms: 0, end_ms: 2000 }] }), false);
  assert.equal(validate({ ...baseDoc, visuals: [{ id: 'h', kind: 'html', src: 'data:text/html,hi', start_ms: 0, end_ms: 2000 }] }), false);
  assert.equal(validate({ ...baseDoc, visuals: [{ id: 'w', kind: 'webvideo', src: 'https://partner.example/webvideo.json', start_ms: 0, end_ms: 2000 }] }), true);
  assert.equal(validate({ ...baseDoc, visuals: [{ id: 'w', kind: 'webvideo', src: 'data:application/json,{}', start_ms: 0, end_ms: 2000 }] }), false);
  assert.equal(validate({
    ...baseDoc,
    visuals: [{ id: 's', kind: 'svg', src: 'a.svg', start_ms: 0, end_ms: 2000 }],
    locales: [{ lang: 'de', label: 'Deutsch', src: 'javascript:alert(1)' }],
  }), false);
});

test('#51: CLI local serving and remote proxying prevent access to unrelated local or host resources', async () => {
  const { createServer, request: httpRequest } = await import('node:http');
  const rawGetStatus = (baseUrl, rawPath) => new Promise((resolveStatus, rejectStatus) => {
    const u = new URL(baseUrl);
    const req = httpRequest({ hostname: u.hostname, port: u.port, path: rawPath, method: 'GET' }, res => {
      res.resume();
      resolveStatus(res.statusCode);
    });
    req.on('error', rejectStatus);
    req.end();
  });
  const { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { spawn } = await import('node:child_process');

  const tmpRoot = mkdtempSync(join(tmpdir(), 'wv-cli-scope-'));
  const bundleDir = join(tmpRoot, 'bundle');
  const outsideFile = join(tmpRoot, 'secret.txt');
  mkdirSync(join(bundleDir, 'assets'), { recursive: true });
  writeFileSync(outsideFile, 'OUTSIDE_LOCAL_SECRET', 'utf8');
  writeFileSync(join(bundleDir, 'assets', 'ok.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>', 'utf8');
  symlinkSync(outsideFile, join(bundleDir, 'assets', 'escape-link.txt'));
  const minimalManifest = {
    version: 1,
    title: 'Scope Test',
    viewport: { width: 1280, height: 720 },
    duration_ms: 2000,
    visuals: [{ id: 'bg', kind: 'svg', src: 'assets/ok.svg', start_ms: 0, end_ms: 2000 }],
  };
  writeFileSync(join(bundleDir, 'webvideo.json'), JSON.stringify(minimalManifest), 'utf8');

  async function startPlayCli(target) {
    const child = spawn(process.execPath, ['packages/play/play.js', target, '--host', '127.0.0.1', '--port', '0'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const url = await new Promise((resolveUrl, rejectUrl) => {
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => rejectUrl(new Error(`CLI start timeout: ${stderr}`)), 8000);
      timer.unref();
      child.stdout.on('data', chunk => {
        stdout += chunk.toString('utf8');
        const m = stdout.match(/Open (http:\/\/[^\s]+) to play/);
        if (m) {
          clearTimeout(timer);
          resolveUrl(m[1]);
        }
      });
      child.stderr.on('data', chunk => { stderr += chunk.toString('utf8'); });
      child.once('exit', code => {
        clearTimeout(timer);
        rejectUrl(new Error(`CLI exited early (${code}): ${stderr}`));
      });
    });
    return {
      url,
      stop: async () => {
        if (child.exitCode === null) {
          child.kill('SIGTERM');
          await new Promise(r => child.once('exit', r));
        }
      },
    };
  }

  let localCli;
  let remoteCli;
  let internalHits = 0;
  const internalServer = createServer((req, res) => {
    internalHits++;
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('INTERNAL_HOST_SECRET');
  });
  let internalPort;
  let remotePort;
  const remoteServer = createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/video/webvideo.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ...minimalManifest,
        visuals: [
          ...minimalManifest.visuals,
          { id: 'in-bundle-abs-html', kind: 'html', src: `http://127.0.0.1:${remotePort}/video/views/app/index.html`, start_ms: 0, end_ms: 2000 },
          { id: 'root-index-html', kind: 'html', src: `http://127.0.0.1:${remotePort}/video/index.html`, start_ms: 0, end_ms: 2000 },
          { id: 'out-of-scope-html', kind: 'html', src: `http://127.0.0.1:${remotePort}/other/view.html`, start_ms: 0, end_ms: 2000 },
        ],
      }));
      return;
    }
    if (u.pathname === '/video/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><p>publisher-root-view</p>');
      return;
    }
    if (u.pathname === '/video/child.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ...minimalManifest,
        visuals: [
          { id: 'child-abs-html', kind: 'html', src: `http://127.0.0.1:${remotePort}/video/views/app/index.html`, start_ms: 0, end_ms: 2000 },
        ],
      }));
      return;
    }
    if (u.pathname === '/video/alias/webvideo.json') {
      res.writeHead(302, { Location: '/video/actual/webvideo.json' });
      res.end();
      return;
    }
    if (u.pathname === '/video/actual/webvideo.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ...minimalManifest,
        visuals: [
          { id: 'redir-html', kind: 'html', src: `http://127.0.0.1:${remotePort}/video/actual/views/index.html?variant=de`, start_ms: 0, end_ms: 2000 },
        ],
      }));
      return;
    }
    if (u.pathname === '/video/actual/views/index.html') {
      if (u.searchParams.get('variant') !== 'de') {
        res.writeHead(404); res.end('missing variant');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><p>actual-de</p>');
      return;
    }
    if (u.pathname === '/video/views/alias-to-root.html') {
      res.writeHead(302, { Location: '/video/index.html' });
      res.end();
      return;
    }
    if (u.pathname === '/video/views/alias.html') {
      res.writeHead(302, { Location: '/video/views/actual/index.html' });
      res.end();
      return;
    }
    if (u.pathname === '/video/views/actual/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><link rel="stylesheet" href="style.css"><p>actual-view</p>');
      return;
    }
    if (u.pathname === '/video/views/actual/style.css') {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
      res.end('body{color:#fff}');
      return;
    }
    if (u.pathname === '/video/__wv_remote__/cover.svg') {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      res.end('<svg xmlns="http://www.w3.org/2000/svg"/>');
      return;
    }
    if (u.pathname === '/video/assets/ok.svg') {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      res.end('<svg xmlns="http://www.w3.org/2000/svg"/>');
      return;
    }
    if (u.pathname === '/video/assets/in-scope-redirect.svg') {
      res.writeHead(302, { Location: '/video/assets/ok.svg' });
      res.end();
      return;
    }
    if (u.pathname === '/video/assets/escape-dir') {
      res.writeHead(302, { Location: '/other/secret.txt' });
      res.end();
      return;
    }
    if (u.pathname === '/video/assets/escape-host') {
      res.writeHead(302, { Location: `http://127.0.0.1:${internalPort}/secret` });
      res.end();
      return;
    }
    if (u.pathname === '/other/secret.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('OTHER_REMOTE_DIR_SECRET');
      return;
    }
    res.writeHead(404); res.end('not found');
  });

  try {
    // 1. CLI-local scoping
    localCli = await startPlayCli(bundleDir);
    assert.equal((await fetch(`${localCli.url}assets/ok.svg`)).status, 200);
    assert.equal((await fetch(`${localCli.url}assets/escape-link.txt`)).status, 403);
    assert.equal(await rawGetStatus(localCli.url, '/%2e%2e/secret.txt'), 403);

    // 2. CLI-remote scoping & redirect containment
    internalPort = await new Promise(r => internalServer.listen(0, '127.0.0.1', () => r(internalServer.address().port)));
    remotePort = await new Promise(r => remoteServer.listen(0, '127.0.0.1', () => r(remoteServer.address().port)));
    remoteCli = await startPlayCli(`http://127.0.0.1:${remotePort}/video/webvideo.json`);

    const playerShellHtml = await (await fetch(remoteCli.url)).text();
    assert.ok(
      playerShellHtml.includes(`data-proxy-origin="http://127.0.0.1:${remotePort}"`),
      'CLI-remote player shell records upstream publisher origin for absolute HTML views',
    );
    const proxiedManifest = await (await fetch(`${remoteCli.url}webvideo.json`)).json();
    assert.equal(proxiedManifest.visuals.find(v => v.id === 'in-bundle-abs-html')?.src, `http://127.0.0.1:${remotePort}/video/views/app/index.html`);
    assert.equal(proxiedManifest.visuals.find(v => v.id === 'root-index-html')?.src, `http://127.0.0.1:${remotePort}/video/index.html`);
    assert.equal(proxiedManifest.visuals.find(v => v.id === 'out-of-scope-html')?.src, `http://127.0.0.1:${remotePort}/other/view.html`);
    assert.equal((await fetch(`${remoteCli.url}__wv_remote__/cover.svg`)).status, 200, 'ordinary bundle path named __wv_remote__ is proxied without collision');
    const redirectedManifestRes = await fetch(`${remoteCli.url}alias/webvideo.json`);
    assert.equal(redirectedManifestRes.status, 200);
    assert.equal(redirectedManifestRes.url, `${remoteCli.url}actual/webvideo.json`);
    const redirectedViewRes = await fetch(`${remoteCli.url}views/alias.html`);
    assert.equal(redirectedViewRes.status, 200);
    assert.equal(redirectedViewRes.url, `${remoteCli.url}views/actual/index.html`);
    assert.equal((await fetch(new URL('style.css', redirectedViewRes.url))).status, 200);
    const redirectedRootViewRes = await fetch(`${remoteCli.url}views/alias-to-root.html`);
    assert.equal(redirectedRootViewRes.status, 200);
    assert.ok((await redirectedRootViewRes.text()).includes('publisher-root-view'), 'redirect to bundle index.html serves publisher document instead of player shell');
    assert.equal((await fetch(`${remoteCli.url}actual/views/index.html?variant=de`)).status, 200);
    assert.equal((await fetch(`${remoteCli.url}assets/ok.svg`)).status, 200);
    assert.equal((await fetch(`${remoteCli.url}assets/in-scope-redirect.svg`)).status, 200);
    assert.equal((await fetch(`${remoteCli.url}assets/escape-dir`)).status, 403);
    assert.equal((await fetch(`${remoteCli.url}assets/escape-host`)).status, 403);
    assert.equal(await rawGetStatus(remoteCli.url, '/%2e%2e/other/secret.txt'), 403);
    assert.equal(internalHits, 0, 'remote proxy must never fetch redirected local/host service');
  } finally {
    await localCli?.stop();
    await remoteCli?.stop();
    internalServer.closeAllConnections?.();
    internalServer.close();
    remoteServer.closeAllConnections?.();
    remoteServer.close();
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});
