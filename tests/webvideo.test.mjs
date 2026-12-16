import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import Ajv from 'ajv';
import { isWebVideoManifest } from '../dist/contracts.js';
import { isWebVideoManifestFilename, parsePlaybackQuery, webVideoUrls } from '../dist/urls.js';
import {
  evaluateCamera,
  evaluateSoundtrackGain,
  evaluateVideoSegmentTime,
  evaluateVisualState,
  nextCutTimestamp,
  resolveCutIntervals,
} from '../dist/motion.js';

async function compileWebVideoSchema() {
  const schema = JSON.parse(await readFile('schemas/webvideo.v1.json', 'utf8'));
  assert.equal(schema.$id, 'https://webvideo.dev/schemas/webvideo.v1.json');
  return new Ajv({ allErrors: true, strict: false }).compile(schema);
}

test('SPEC.md shows the first basic visual and links to a chapter with code', async () => {
  const spec = await readFile('SPEC.md', 'utf8');
  const example = JSON.parse(await readFile('examples/basic/webvideo.json', 'utf8'));
  const [, visual] = spec.match(/```json\n([\s\S]+?)\n```/);
  assert.deepEqual(JSON.parse(visual), example.visuals[0]);
  const [, id] = spec.match(/index\.html\?chapter=([^&]+)&panel=1&tab=code/);
  assert.ok(example.chapters.find(chapter => chapter.id === id)?.snippets.length);
});

test('schemas/webvideo.v1.json validates all examples/* manifests and rejects unknown fields', async () => {
  const validate = await compileWebVideoSchema();
  const basic = JSON.parse(await readFile('examples/basic/webvideo.json', 'utf8'));

  const dirs = (await readdir('examples', { withFileTypes: true })).filter(d => d.isDirectory());
  assert.ok(dirs.length >= 7);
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

  const fromDir = webVideoUrls(new URL('https://webvideo.dev/examples/localization'));
  assert.equal(fromDir.page.href, 'https://webvideo.dev/examples/localization/index.html');
  assert.equal(fromDir.manifest.href, 'https://webvideo.dev/examples/localization/webvideo.json');

  const fromLocale = webVideoUrls(new URL('https://webvideo.dev/examples/localization/webvideo.de.json?chapter=intro'));
  assert.equal(fromLocale.page.href, 'https://webvideo.dev/examples/localization/index.html');
  assert.equal(fromLocale.manifest.href, 'https://webvideo.dev/examples/localization/webvideo.de.json');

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
    enter: { type: 'fade', duration_ms: 400 },
    exit: { type: 'fade', duration_ms: 400 },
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

  const ducked = evaluateSoundtrackGain(
    { src: 'bed.wav', duration_ms: 10000, volume: 1, ducking: { gain: 0.3, attack_ms: 100, release_ms: 200 } },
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
    { id: 'short', label: 'Short', chapters: ['a', 'c'] },
  );
  assert.deepEqual(nextCutTimestamp(intervals, 2500), { timeMs: 5000, ended: false });
  assert.deepEqual(nextCutTimestamp(intervals, 8500), { timeMs: 8000, ended: true });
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
