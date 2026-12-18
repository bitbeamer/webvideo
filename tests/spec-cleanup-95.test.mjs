import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import Ajv from 'ajv';
import { isWebVideoManifest, validateWebVideoManifest } from '../dist/contracts.js';
import {
  computeAudioClipBufferOffsetSec,
  cutToSourceTime,
  evaluateMusicClipGain,
  evaluateMusicClipPauseGain,
  firstIncludedTimeForChapter,
  getChapterIndex,
  getCutTotalDuration,
  projectParentSpeechToChild,
  resolveCutIntervals,
  snapSourceTimeToCut,
  sourceToCutTime,
} from '../dist/motion.js';
import { prepareTimeline } from '../dist/timeline.js';

const ROOT = resolve(import.meta.dirname, '..');

function compileSchema() {
  const schema = JSON.parse(readFileSync(join(ROOT, 'schemas/webvideo.v1.json'), 'utf8'));
  return new Ajv({ allErrors: true, strict: false }).compile(schema);
}

function makeBaseManifest(overrides = {}) {
  return {
    version: 1,
    viewport: { width: 1280, height: 720 },
    duration_ms: 120000,
    visuals: [
      { id: 'v1', kind: 'svg', src: 'slide.svg', start_ms: 0, end_ms: 120000 },
    ],
    chapters: [
      {
        id: 'ch1',
        title: 'Chapter One',
        start_ms: 5250,
        end_ms: 15250,
        transcript: [],
        snippets: [{ id: 'snip-1', kind: 'code', label: 'Motion', code: '{"ok":true}' }],
        links: [{ id: 'link-1', label: 'Docs', url: 'https://example.com/docs' }],
      },
      {
        id: 'ch2',
        title: 'Chapter Two',
        start_ms: 60000,
        end_ms: 90000,
        transcript: [],
        snippets: [],
        links: [],
      },
    ],
    ...overrides,
  };
}

function makeSilentWav(durationSec = 1, sampleRate = 8000) {
  const numSamples = Math.max(1, Math.round(durationSec * sampleRate));
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ].filter(Boolean);
  return candidates.find(p => existsSync(p));
}

function listen(server) {
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server.address().port)));
}

async function launchCdp(browserPath) {
  const userDataDir = mkdtempSync(join(tmpdir(), 'wv-spec95-'));
  const env = { ...process.env };
  delete env.DBUS_SESSION_BUS_ADDRESS;
  const proc = spawn(browserPath, [
    '--headless=new',
    '--no-sandbox',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-extensions',
    '--disable-sync',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'], env, detached: true });

  function killGroup(signal) {
    if (proc.pid) {
      try { process.kill(-proc.pid, signal); return; } catch {}
    }
    try { proc.kill(signal); } catch {}
  }

  let ws;
  const pending = new Map();
  async function cleanup() {
    for (const { timer, reject } of pending.values()) {
      clearTimeout(timer);
      reject(new Error('CDP closed'));
    }
    pending.clear();
    try { ws?.close(); } catch {}
    if (proc.exitCode === null && proc.signalCode === null) {
      killGroup('SIGTERM');
      await new Promise(res => {
        const t = setTimeout(() => { killGroup('SIGKILL'); res(); }, 2000);
        t.unref();
        proc.once('exit', () => { clearTimeout(t); res(); });
      });
    }
    rmSync(userDataDir, { recursive: true, force: true });
  }

  try {
    const wsUrl = await new Promise((resolveUrl, rejectUrl) => {
      let errBuf = '';
      const t = setTimeout(() => rejectUrl(new Error(`CDP timeout: ${errBuf}`)), 15000);
      proc.stderr.on('data', chunk => {
        errBuf += chunk.toString();
        const m = errBuf.match(/DevTools listening on (ws:\/\/\S+)/);
        if (m) { clearTimeout(t); resolveUrl(m[1]); }
      });
      proc.once('exit', code => { clearTimeout(t); rejectUrl(new Error(`Chrome exited ${code}: ${errBuf}`)); });
    });

    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });

    let nextId = 1;
    ws.addEventListener('message', event => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve: res, reject: rej, timer } = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(timer);
        if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
        else res(msg.result);
      }
    });

    const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        rej(new Error(`CDP timeout on ${method}`));
      }, 15000);
      pending.set(id, { resolve: res, reject: rej, timer });
      ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
    });

    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Page.enable', {}, sessionId);
    await send('Runtime.enable', {}, sessionId);

    const navigate = async url => {
      await send('Page.navigate', { url }, sessionId);
      await new Promise(r => setTimeout(r, 150));
    };

    const evalJs = async expr => {
      const res = await send('Runtime.evaluate', {
        expression: expr,
        awaitPromise: true,
        returnByValue: true,
      }, sessionId);
      if (res.exceptionDetails) {
        throw new Error(`Browser exception: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
      }
      return res.result?.value;
    };

    return { navigate, evalJs, close: cleanup };
  } catch (err) {
    await cleanup();
    throw err;
  }
}

test('#95 schema & runtime validator enforce mutual exclusion, unique IDs, cuts, audio music, optional index, and meta', () => {
  const validate = compileSchema();

  // Valid comprehensive manifest exercising all #95 features
  const valid = makeBaseManifest({
    meta: { project: 'conformance', tags: ['v1'] },
    visuals: [
      {
        id: 'v1',
        kind: 'svg',
        src: 'slide.svg',
        start_ms: 0,
        end_ms: 120000,
        enter: { kind: 'fade', duration_ms: 300 },
        exit: { kind: 'blur', duration_ms: 200 },
        meta: { source: 'diagram-a' },
      },
    ],
    audio: [
      {
        id: 'score-1',
        kind: 'music',
        src: 'bed.wav',
        duration_ms: 16000,
        volume: 0.4,
        ducking: { gain: 0.25, attack_ms: 150, release_ms: 300 },
        continue_on_pause: true,
      },
      {
        id: 'score-2',
        kind: 'music',
        src: 'bed2.wav',
        start_ms: 60000,
        end_ms: 90000,
        duration_ms: 16000,
        loop: false,
      },
      {
        id: 'sp-1',
        kind: 'speech',
        src: 'sp.wav',
        start_ms: 6000,
        end_ms: 8000,
        duration_ms: 2000,
      },
    ],
    chapters: [
      {
        id: 'prologue',
        index: 0,
        title: 'Prologue',
        start_ms: 0,
        end_ms: 5250,
        transcript: [],
        snippets: [],
        links: [],
        meta: { custom: true },
      },
      {
        id: 'ch1',
        title: 'Chapter One',
        start_ms: 5250,
        end_ms: 15250,
        transcript: [],
        snippets: [{ id: 'snip-1', kind: 'code', label: 'Motion', code: '{}' }],
        links: [{ id: 'link-1', label: 'Docs', url: 'https://example.com' }],
      },
      {
        id: 'ch2',
        title: 'Chapter Two',
        start_ms: 60000,
        end_ms: 90000,
        transcript: [],
        snippets: [],
        links: [],
      },
    ],
    cuts: [
      {
        id: 'teaser',
        label: '40s Cut',
        segments: [
          { chapter: 'ch1' },
          { start_ms: 60000, end_ms: 90000 },
        ],
      },
    ],
    interactions: [
      {
        id: 'i-resume',
        kind: 'cta',
        label: 'Continue',
        start_ms: 1000,
        end_ms: 2000,
        action: { kind: 'resume' },
        meta: { analytics: 'cta-1' },
      },
      {
        id: 'i-choice',
        kind: 'choice',
        label: 'Choose',
        start_ms: 5300,
        end_ms: 15250,
        pause: 'end',
        choices: [
          { id: 'c-seek-ch', label: 'Ch2', action: { kind: 'seek', chapter: 'ch2' } },
          { id: 'c-seek-ms', label: 'At 70s', action: { kind: 'seek', at_ms: 70000 } },
          { id: 'c-rev-s', label: 'Code', action: { kind: 'reveal', snippet: 'snip-1' } },
          { id: 'c-rev-l', label: 'Link', action: { kind: 'reveal', link: 'link-1' } },
          { id: 'c-rev-t', label: 'Tab', action: { kind: 'reveal', tab: 'chapters' } },
          { id: 'c-link', label: 'External', action: { kind: 'link', url: 'https://example.com' } },
          { id: 'c-resume', label: 'Resume', action: { kind: 'resume' } },
        ],
      },
    ],
  });
  assert.equal(validate(valid), true, JSON.stringify(validate.errors));
  assert.equal(validateWebVideoManifest(valid), null);
  assert.equal(isWebVideoManifest(valid), true);

  // Derived 1-based chapter index when omitted, explicit 0 preserved
  assert.equal(getChapterIndex(valid.chapters[0], 0), 0);
  assert.equal(getChapterIndex(valid.chapters[1], 1), 2);
  assert.equal(getChapterIndex(valid.chapters[2], 2), 3);

  // Time-only cut without chapters[] is valid
  const chapterlessCut = {
    version: 1,
    viewport: { width: 1280, height: 720 },
    duration_ms: 120000,
    visuals: [{ id: 'v1', kind: 'svg', src: 'a.svg', start_ms: 0, end_ms: 120000 }],
    cuts: [
      { id: 'raw', label: 'Raw 40s', segments: [{ start_ms: 5250, end_ms: 15250 }, { start_ms: 60000, end_ms: 90000 }] },
    ],
  };
  assert.equal(validate(chapterlessCut), true, JSON.stringify(validate.errors));
  assert.equal(validateWebVideoManifest(chapterlessCut), null);

  // Rejections checked against BOTH Ajv and validateWebVideoManifest
  const rejectBoth = (label, mutate) => {
    const m = structuredClone(valid);
    mutate(m);
    assert.equal(validate(m), false, `Ajv should reject: ${label}`);
    assert.notEqual(validateWebVideoManifest(m), null, `Runtime should reject: ${label}`);
  };

  rejectBoth('resume with target field', m => { m.interactions[0].action = { kind: 'resume', chapter: 'ch1' }; });
  rejectBoth('seek with zero targets', m => { m.interactions[0].action = { kind: 'seek' }; });
  rejectBoth('seek with both chapter and at_ms', m => { m.interactions[0].action = { kind: 'seek', chapter: 'ch1', at_ms: 500 }; });
  rejectBoth('reveal with zero targets', m => { m.interactions[0].action = { kind: 'reveal' }; });
  rejectBoth('reveal with two targets', m => { m.interactions[0].action = { kind: 'reveal', snippet: 'snip-1', tab: 'code' }; });
  rejectBoth('link without url', m => { m.interactions[0].action = { kind: 'link' }; });
  rejectBoth('legacy action.type', m => { m.interactions[0].action = { type: 'resume' }; });
  rejectBoth('legacy enter.type', m => { m.visuals[0].enter = { type: 'fade', duration_ms: 200 }; });
  rejectBoth('legacy soundtrack', m => { m.soundtrack = { src: 'bed.wav', duration_ms: 5000 }; });
  rejectBoth('legacy cut.chapters', m => { m.cuts = [{ id: 'old', label: 'Old', chapters: ['ch1'] }]; });
  rejectBoth('hybrid cut segment', m => { m.cuts[0].segments = [{ chapter: 'ch1', start_ms: 0, end_ms: 5000 }]; });
  rejectBoth('legacy flat choice', m => { m.interactions[1].choices = [{ label: 'Old', chapter: 'ch1' }]; });
  rejectBoth('ducking on speech', m => { m.audio[2].ducking = { gain: 0.3 }; });
  rejectBoth('continue_on_pause on speech', m => { m.audio[2].continue_on_pause = true; });
  rejectBoth('nested webvideo soundtrack prop', m => {
    m.visuals.push({ id: 'sub', kind: 'webvideo', src: 'child/webvideo.json', start_ms: 0, end_ms: 5000, soundtrack: true });
  });
  // #6: CTA missing action, choice with action, choice missing choices
  rejectBoth('cta missing action', m => { delete m.interactions[0].action; });
  rejectBoth('choice with top-level action', m => { m.interactions[1].action = { kind: 'resume' }; });
  rejectBoth('choice missing choices', m => { delete m.interactions[1].choices; });
  rejectBoth('cta with choices', m => {
    m.interactions[0].choices = [{ label: 'Bad', action: { kind: 'resume' } }];
  });
  // #8: malformed gain array, out-of-range volume/pan, speaker/text on music
  rejectBoth('music with null gain entries', m => { m.audio[0].gain = [null, null]; });
  rejectBoth('music with volume > 2', m => { m.audio[0].volume = 5; });
  rejectBoth('music with pan > 1', m => { m.audio[0].pan = 2; });
  rejectBoth('music with speaker', m => { m.audio[0].speaker = 'Narrator'; });
  // #10: duration_ms === 0 rejected by both JSON Schema and runtime
  rejectBoth('music with duration_ms = 0', m => { m.audio[0].duration_ms = 0; });
  rejectBoth('speech with duration_ms = 0', m => { m.audio[2].duration_ms = 0; });

  // Semantic runtime rejections (relations/order/uniqueness)
  const rejectRuntime = (label, mutate, pattern) => {
    const m = structuredClone(valid);
    mutate(m);
    const err = validateWebVideoManifest(m);
    assert.ok(err, `Runtime should reject: ${label}`);
    assert.match(err, pattern, `${label}: got "${err}"`);
  };

  // #7: chapter exceeding duration_ms
  rejectRuntime('chapter exceeding duration_ms', m => {
    m.chapters[2].end_ms = 200000;
  }, /duration_ms/i);

  rejectRuntime('missing snippet ref', m => { m.interactions[0].action = { kind: 'reveal', snippet: 'missing' }; }, /missing snippet/i);
  rejectRuntime('missing link ref', m => { m.interactions[0].action = { kind: 'reveal', link: 'missing' }; }, /missing link/i);
  rejectRuntime('missing seek chapter ref', m => { m.interactions[0].action = { kind: 'seek', chapter: 'missing' }; }, /missing chapter/i);
  rejectRuntime('duplicate snippet id across chapters', m => {
    m.chapters[2].snippets.push({ id: 'snip-1', kind: 'code', code: 'x' });
  }, /duplicate snippet id/i);
  rejectRuntime('duplicate link id across chapters', m => {
    m.chapters[2].links.push({ id: 'link-1', label: 'Dup', url: 'https://example.com' });
  }, /duplicate link id/i);
  rejectRuntime('duplicate choice id within interaction', m => {
    m.interactions[1].choices[1].id = 'c-seek-ch';
  }, /duplicate choice id/i);
  rejectRuntime('out-of-order cut segments', m => {
    m.cuts[0].segments = [{ chapter: 'ch2' }, { chapter: 'ch1' }];
  }, /chronological/i);
  rejectRuntime('overlapping cut segments', m => {
    m.cuts[0].segments = [{ start_ms: 5000, end_ms: 20000 }, { start_ms: 15000, end_ms: 30000 }];
  }, /chronological/i);
  rejectRuntime('cut segment past duration_ms', m => {
    m.cuts[0].segments = [{ start_ms: 60000, end_ms: 130000 }];
  }, /duration_ms/i);
});

test('#95 inline webvideo.json blocks in SPEC.md and site/start.md validate against schema & runtime', async () => {
  const validate = compileSchema();
  for (const relPath of ['SPEC.md', 'site/start.md']) {
    const md = await readFile(join(ROOT, relPath), 'utf8');
    const blocks = [...md.matchAll(/```json\n([\s\S]*?)\n```/g)];
    let validatedCount = 0;
    for (const [, raw] of blocks) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.version === 1) {
        assert.equal(validate(parsed), true, `${relPath} manifest failed Ajv: ${JSON.stringify(validate.errors)}`);
        assert.equal(validateWebVideoManifest(parsed), null, `${relPath} manifest failed runtime validation`);
        validatedCount++;
      }
    }
    assert.ok(validatedCount >= 1, `Expected at least one full webvideo.json block in ${relPath}`);
  }
  // #17: documented site/effects.md interactions fragment validates against examples/basic/webvideo.json
  const basic = JSON.parse(await readFile(join(ROOT, 'examples/basic/webvideo.json'), 'utf8'));
  const effectsDoc = await readFile(join(ROOT, 'site/effects.md'), 'utf8');
  const interMatch = effectsDoc.match(/```json\n("interactions":\s*\[[\s\S]*?\])\n```/);
  assert.ok(interMatch, 'Expected interactions JSON block in site/effects.md');
  const combinedBasic = { ...basic, ...JSON.parse(`{${interMatch[1]}}`) };
  assert.equal(validate(combinedBasic), true, `basic + site/effects.md failed Ajv: ${JSON.stringify(validate.errors)}`);
  assert.equal(validateWebVideoManifest(combinedBasic), null);
});

test('#95 unified audio[] music ducking, pause gain, deterministic loop offset, and cut projection helpers', () => {
  const musicClip = {
    id: 'score',
    kind: 'music',
    src: 'bed.wav',
    duration_ms: 16000,
    volume: 0.5,
    ducking: { gain: 0.4, attack_ms: 100, release_ms: 200 },
    continue_on_pause: true,
  };
  const speech = { id: 'sp', kind: 'speech', src: 'sp.wav', start_ms: 10000, end_ms: 15000, duration_ms: 5000 };

  // Deterministic master-clock offset: 16s loop at 38.6s -> 6.6s
  const offset = computeAudioClipBufferOffsetSec(musicClip, 38600, 16, 120000);
  assert.ok(Math.abs(offset - 6.6) < 1e-6);

  // Non-looping music returns undefined after source end
  const nonLoop = { ...musicClip, loop: false };
  assert.equal(computeAudioClipBufferOffsetSec(nonLoop, 20000, 16, 120000), undefined);

  // Pause gain applies ducking.gain * clip volume
  assert.ok(Math.abs(evaluateMusicClipPauseGain(musicClip, undefined, 38600, 120000) - 0.2) < 1e-6);
  // Active speech ducks playback gain; outside speech returns full volume
  assert.ok(Math.abs(evaluateMusicClipGain(musicClip, [speech], 12000, 120000) - 0.2) < 1e-6);
  assert.ok(Math.abs(evaluateMusicClipGain(musicClip, [speech], 20000, 120000) - 0.5) < 1e-6);

  // Cut projection for 120s video with [5250, 15250) + [60000, 90000)
  const intervals = resolveCutIntervals(
    undefined,
    { id: 'c', label: '40s', segments: [{ start_ms: 5250, end_ms: 15250 }, { start_ms: 60000, end_ms: 90000 }] },
  );
  assert.equal(getCutTotalDuration(intervals), 40000);
  assert.equal(sourceToCutTime(intervals, 5250), 0);
  assert.equal(sourceToCutTime(intervals, 62000), 12000);
  assert.equal(cutToSourceTime(intervals, 12000), 62000);
  assert.deepEqual(snapSourceTimeToCut(intervals, 25000), { timeMs: 60000, ended: false });
  assert.deepEqual(snapSourceTimeToCut(intervals, 95000), { timeMs: 89999, ended: true });
  assert.equal(firstIncludedTimeForChapter(intervals, { start_ms: 0, end_ms: 15250 }), 5250);
  assert.equal(firstIncludedTimeForChapter(intervals, { start_ms: 20000, end_ms: 40000 }), undefined);

  // #11: bidirectional ducking projection (parent speech -> child clock across segments & cut)
  const parentSpeech = [{ start_ms: 2000, end_ms: 4000 }];
  const childWins = projectParentSpeechToChild(
    { start_ms: 0, end_ms: 10000, segments: [{ start_ms: 0, end_ms: 10000, trim_start_ms: 0, rate: 1 }] },
    parentSpeech,
    10000,
    [{ startMs: 1000, endMs: 4000 }, { startMs: 6000, endMs: 9000 }],
  );
  // Cut-local [2000..4000] splits across [1000..4000) -> [3000..4000] and [6000..9000) -> [6000..7000]
  assert.deepEqual(childWins, [{ start_ms: 3000, end_ms: 4000 }, { start_ms: 6000, end_ms: 7000 }]);

  // #8: repeated child segment only ducks during active parent segment
  const repSegs = [
    { start_ms: 0, end_ms: 3000, trim_start_ms: 0, rate: 1 },
    { start_ms: 5000, end_ms: 8000, trim_start_ms: 0, rate: 1 },
  ];
  const repSpeech = [{ start_ms: 1000, end_ms: 2000 }];
  assert.deepEqual(
    projectParentSpeechToChild({ start_ms: 0, end_ms: 8000, segments: repSegs }, repSpeech, 3000, undefined, 1500),
    [{ start_ms: 1000, end_ms: 2000 }],
  );
  assert.deepEqual(
    projectParentSpeechToChild({ start_ms: 0, end_ms: 8000, segments: repSegs }, repSpeech, 3000, undefined, 6500),
    [],
  );

  // PreparedTimeline derives revealRefsBySnippet from multiple referring interactions
  const m = makeBaseManifest({
    interactions: [
      { id: 'i-height', kind: 'cta', label: 'Height', start_ms: 6000, end_ms: 8000, action: { kind: 'reveal', snippet: 'snip-1' } },
      { id: 'i-scale', kind: 'cta', label: 'Scale', start_ms: 65000, end_ms: 70000, action: { kind: 'reveal', snippet: 'snip-1' } },
    ],
  });
  const tl = prepareTimeline(m, new URL('https://example.test/webvideo.json'));
  assert.equal(tl.hasMusic, false);
  const refs = tl.revealRefsBySnippet.get('snip-1');
  assert.equal(refs?.length, 2);
  assert.deepEqual(refs.map(r => [r.label, r.startMs]), [['Height', 6000], ['Scale', 65000]]);
});

test('#95 Chromium regression: cut playback (40s scrubber, 15249ms reading pause, gap snap, ?t=5.3, chapterless), reveal UI, child reveal suppression, and music continue_on_pause', async t => {
  const browserPath = findBrowser();
  if (!browserPath) {
    t.skip('No Chromium binary found');
    return;
  }

  const playerJs = readFileSync(join(ROOT, 'packages/player/player.js'), 'utf8');
  const embedJs = readFileSync(join(ROOT, 'packages/player/embed.js'), 'utf8');
  const playerHtml = readFileSync(join(ROOT, 'packages/player/index.html'), 'utf8');
  const wavBuf = makeSilentWav(2, 8000);
  const svgBuf = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#102030"/></svg>`;

  // 1. Cut regression manifest (120s with [5250, 15250) + [60000, 90000))
  const cutManifest = makeBaseManifest({
    chapters: [
      { id: 'ch1', title: 'First Slice', start_ms: 5250, end_ms: 15250, transcript: [], snippets: [], links: [] },
      { id: 'ch-gap', title: 'Excluded Gap', start_ms: 15250, end_ms: 60000, transcript: [], snippets: [], links: [] },
      { id: 'ch2', title: 'Second Slice', start_ms: 60000, end_ms: 90000, transcript: [], snippets: [], links: [] },
    ],
    cuts: [
      { id: 'teaser', label: '40s Cut', segments: [{ chapter: 'ch1' }, { chapter: 'ch2' }] },
    ],
    interactions: [
      {
        id: 'read-end',
        kind: 'cta',
        label: 'Finish reading',
        start_ms: 14500,
        end_ms: 15250,
        pause: 'end',
        action: { kind: 'resume' },
      },
      {
        id: 'gap-pause',
        kind: 'cta',
        label: 'Should be skipped',
        start_ms: 20000,
        end_ms: 25000,
        pause: 'start',
        action: { kind: 'resume' },
      },
    ],
  });

  // 2. Chapterless cut manifest
  const chapterlessManifest = {
    version: 1,
    viewport: { width: 1280, height: 720 },
    duration_ms: 120000,
    visuals: [{ id: 'v1', kind: 'svg', src: 'slide.svg', start_ms: 0, end_ms: 120000 }],
    cuts: [
      { id: 'raw', label: '40s Raw', segments: [{ start_ms: 5250, end_ms: 15250 }, { start_ms: 60000, end_ms: 90000 }] },
    ],
  };

  // 3. Reveal + child reveal suppression + music continue_on_pause manifest
  const childManifest = {
    version: 1,
    viewport: { width: 1280, height: 720 },
    duration_ms: 20000,
    visuals: [{ id: 'cv1', kind: 'svg', src: '/slide.svg', start_ms: 0, end_ms: 20000 }],
    chapters: [
      {
        id: 'cch1',
        title: 'Child Ch',
        start_ms: 0,
        end_ms: 20000,
        transcript: [],
        snippets: [{ id: 'child-snip', kind: 'code', label: 'Child', code: 'x=1' }],
        links: [],
      },
    ],
    interactions: [
      // Pure reveal pause in child MUST be suppressed (not rendered, pause skipped)
      {
        id: 'child-reveal-only',
        kind: 'cta',
        label: 'Child Reveal Only',
        start_ms: 0,
        end_ms: 5000,
        pause: 'start',
        action: { kind: 'reveal', snippet: 'child-snip' },
      },
      // Mixed choice in child: reveal choice suppressed, seek choice kept with choiceId preserved
      {
        id: 'child-mixed-choice',
        kind: 'choice',
        label: 'Child Mixed',
        start_ms: 6000,
        end_ms: 10000,
        choices: [
          { id: 'child-rev', label: 'Hidden Reveal', action: { kind: 'reveal', snippet: 'child-snip' } },
          { id: 'child-jump', label: 'Child Jump', action: { kind: 'seek', at_ms: 12000 } },
        ],
      },
    ],
  };

  const revealManifest = {
    version: 1,
    viewport: { width: 1280, height: 720 },
    duration_ms: 30000,
    visuals: [
      { id: 'v1', kind: 'svg', src: '/slide.svg', start_ms: 0, end_ms: 30000 },
      {
        id: 'nested-child',
        kind: 'webvideo',
        src: '/child/webvideo.json',
        start_ms: 0,
        end_ms: 20000,
        box: { x: 0.5, y: 0.5, width: 0.4, height: 0.4 },
      },
    ],
    audio: [
      {
        id: 'bg-music',
        kind: 'music',
        src: '/bed.wav',
        duration_ms: 2000,
        volume: 0.4,
        ducking: { gain: 0.3 },
        continue_on_pause: true,
      },
    ],
    chapters: [
      {
        id: 'intro',
        title: 'Intro',
        start_ms: 0,
        end_ms: 15000,
        transcript: [],
        snippets: [
          { id: 'flight-motion', kind: 'code', label: 'Flight Path', language: 'json', code: '{"interpolation":"smooth"}' },
        ],
        links: [],
      },
      {
        id: 'scale',
        title: 'Scale',
        start_ms: 15000,
        end_ms: 30000,
        transcript: [],
        snippets: [],
        links: [],
      },
    ],
    interactions: [
      {
        id: 'inter-height',
        kind: 'choice',
        label: 'Height',
        start_ms: 1000,
        end_ms: 4000,
        pause: 'start',
        choices: [
          { id: 'inspect-flight', label: 'Inspect code', action: { kind: 'reveal', snippet: 'flight-motion' } },
          { id: 'continue-btn', label: 'Continue', action: { kind: 'resume' } },
        ],
      },
      {
        id: 'inter-scale',
        kind: 'cta',
        label: 'Scale',
        start_ms: 16000,
        end_ms: 20000,
        action: { kind: 'reveal', snippet: 'flight-motion' },
      },
    ],
  };

  const embedHostHtml = (src, extraAttrs = '') => `<!doctype html>
<html><head><meta charset="utf-8"><script type="module" src="/embed.js"></script></head>
<body style="margin:0"><webvideo-player id="p" src="${src}" ${extraAttrs} style="width:960px;height:540px"></webvideo-player>
<script>
window.__events = [];
const p = document.getElementById('p');
for (const name of ['webvideo:ready','webvideo:state','webvideo:interaction','webvideo:ended']) {
  p.addEventListener(name, e => window.__events.push({ type: name, detail: e.detail }));
}
</script></body></html>`;

  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/player.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end(playerJs); return; }
    if (u.pathname === '/embed.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end(embedJs); return; }
    if (u.pathname === '/slide.svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); res.end(svgBuf); return; }
    if (u.pathname === '/bed.wav') { res.writeHead(200, { 'Content-Type': 'audio/wav' }); res.end(wavBuf); return; }
    if (u.pathname === '/cut/index.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(playerHtml.replace('./player.js', '/player.js')); return; }
    if (u.pathname === '/cut/webvideo.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(cutManifest)); return; }
    if (u.pathname === '/cut/slide.svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); res.end(svgBuf); return; }
    if (u.pathname === '/chapterless/index.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(playerHtml.replace('./player.js', '/player.js')); return; }
    if (u.pathname === '/chapterless/webvideo.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(chapterlessManifest)); return; }
    if (u.pathname === '/chapterless/slide.svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); res.end(svgBuf); return; }
    if (u.pathname === '/reveal/index.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(playerHtml.replace('./player.js', '/player.js')); return; }
    if (u.pathname === '/reveal/webvideo.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(revealManifest)); return; }
    if (u.pathname === '/child/webvideo.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(childManifest)); return; }
    if (u.pathname === '/host-cut.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(embedHostHtml('/cut/webvideo.json', 'cut="teaser"')); return; }
    if (u.pathname === '/host-reveal.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(embedHostHtml('/reveal/webvideo.json')); return; }
    res.writeHead(404); res.end('not found');
  });

  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  const cdp = await launchCdp(browserPath);

  try {
    // --- Part 1: Cut playback regression (40s scrubber, 12s->62s, 15249ms reading pause, gap snap, ?t=5.3) ---
    await cdp.navigate(`${base}/host-cut.html`);
    const cutResult = await cdp.evalJs(`(async () => {
      const p = document.getElementById('p');
      const wait = (label, fn, ms = 6000) => new Promise((res, rej) => {
        const start = Date.now();
        const check = () => {
          const v = fn();
          if (v) return res(v);
          if (Date.now() - start > ms) return rej(new Error('timeout waiting for ' + label + ' (state=' + JSON.stringify(p.state) + ', time=' + doc?.querySelector('#wv-time')?.textContent + ')'));
          setTimeout(check, 25);
        };
        check();
      });
      let doc;
      await wait('ready', () => window.__events.some(e => e.type === 'webvideo:ready'));
      doc = p.shadowRoot.querySelector('iframe').contentDocument;
      const timeEl = () => doc.querySelector('#wv-time')?.textContent?.trim();
      const scrubAria = () => doc.querySelector('.wv-scrub')?.getAttribute('aria-valuetext');

      const initTime = timeEl();
      const initState = { ...p.state };

      // Seek to 62s source -> 0:12 / 0:40 on projected cut scrubber
      p.seek(62000);
      await wait('seek-62000', () => p.state.elapsedMs === 62000);
      const at62Time = timeEl();
      const at62Aria = scrubAria();

      // Seek into gap (25000ms) -> snaps forward to 60000ms
      p.seek(25000);
      await wait('gap-snap', () => p.state.elapsedMs === 60000);
      const afterGapSnap = p.state.elapsedMs;

      // Seek to 15050ms and play -> must hit reading pause at 15249ms (NOT jump straight to 60000ms!)
      p.seek(15050);
      await wait('seek-15050', () => p.state.elapsedMs === 15050);
      p.play();
      await wait('pause-15249', () => p.state.status === 'paused' && p.state.elapsedMs === 15249, 4000);
      const pausedAtMs = p.state.elapsedMs;
      const pauseCtaVisible = Boolean(doc.querySelector('[data-interaction-id="read-end"]'));

      // Resume from 15249ms -> must jump across excluded gap to 60000ms (0:10 / 0:40+), skipping gap-pause at 20000ms
      p.play();
      await wait('jump-past-gap', () => {
        const t = timeEl() || '';
        return t.startsWith('0:10 /') || t.startsWith('0:11 /');
      }, 4000);
      const jumpedTimeText = timeEl();
      const stillPlayingAfterJump = p.state.status === 'playing';
      p.pause();
      await wait('pause-after-jump', () => p.state.status === 'paused');
      const jumpedToMs = p.state.elapsedMs;

      // Seek to 5300ms and inspect share URL -> must preserve ?t=5.3 inside the cut
      p.seek(5300);
      await wait('seek-5300', () => p.state.elapsedMs === 5300);
      doc.querySelector('#wv-share-btn').click();
      await new Promise(r => setTimeout(r, 50));
      const shareUrl = doc.querySelector('#wv-share-url')?.value || '';

      return { initTime, initState, at62Time, at62Aria, afterGapSnap, pausedAtMs, pauseCtaVisible, jumpedToMs, jumpedTimeText, stillPlayingAfterJump, shareUrl };
    })()`);

    assert.equal(cutResult.initTime, '0:00 / 0:40');
    assert.equal(cutResult.initState.elapsedMs, 5250);
    assert.equal(cutResult.at62Time, '0:12 / 0:40');
    assert.equal(cutResult.at62Aria, '0:12 of 0:40');
    assert.equal(cutResult.afterGapSnap, 60000);
    assert.equal(cutResult.pausedAtMs, 15249);
    assert.equal(cutResult.pauseCtaVisible, true);
    assert.ok(cutResult.jumpedToMs >= 60000, `Expected jump to >= 60000, got ${cutResult.jumpedToMs}`);
    assert.equal(cutResult.stillPlayingAfterJump, true);
    assert.match(cutResult.shareUrl, /[?&]t=5\.3(?:&|$)/);
    assert.match(cutResult.shareUrl, /[?&]cut=teaser(?:&|$)/);

    // --- Part 2: Chapterless cut & sub-second ?t=5.3 deep-link load ---
    await cdp.navigate(`${base}/chapterless/index.html?cut=raw&t=5.3`);
    const rawCutResult = await cdp.evalJs(`(async () => {
      const wait = (fn, ms = 5000) => new Promise((res, rej) => {
        const s = Date.now();
        const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 25); };
        c();
      });
      await wait(() => document.querySelector('#wv-time')?.textContent?.includes('0:40'));
      return {
        timeText: document.querySelector('#wv-time').textContent.trim(),
        aria: document.querySelector('.wv-scrub').getAttribute('aria-valuetext'),
      };
    })()`);
    assert.equal(rawCutResult.timeText, '0:00 / 0:40');
    assert.equal(rawCutResult.aria, '0:00 of 0:40');

    // --- Part 3: Reveal (clears search, highlights, Return, derived scene chips, choiceId) + Nested child reveal suppression + Music button ---
    await cdp.navigate(`${base}/host-reveal.html`);
    const revealResult = await cdp.evalJs(`(async () => {
      const p = document.getElementById('p');
      const wait = (fn, ms = 6000) => new Promise((res, rej) => {
        const start = Date.now();
        const check = () => {
          const v = fn();
          if (v) return res(v);
          if (Date.now() - start > ms) return rej(new Error('timeout waiting for condition'));
          setTimeout(check, 25);
        };
        check();
      });
      await wait(() => window.__events.some(e => e.type === 'webvideo:ready'));
      const doc = p.shadowRoot.querySelector('iframe').contentDocument;

      // Music toggle must be visible because audio[] has kind: "music"
      const musicBtnHidden = doc.querySelector('#wv-music-btn')?.hidden;

      // Wait for nested child manifest to load and verify child-reveal-only is NOT rendered and did NOT pause at 0
      await new Promise(r => setTimeout(r, 300));
      const childRevealRendered = Boolean(doc.querySelector('[data-interaction-id="child-reveal-only"]'));

      // Type a search filter in Companion that would hide 'flight-motion'
      doc.querySelector('#wv-panel-btn').click();
      const searchInput = doc.querySelector('.wv-search');
      searchInput.value = 'nomatchxyz';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      // Close Companion again so we also verify reveal re-opens it
      doc.querySelector('#wv-panel-btn').click();

      // Seek to 1500ms where inter-height choice is active, and click 'Inspect code' (reveal)
      p.seek(1500);
      await wait(() => doc.querySelector('[data-choice-id="inspect-flight"]'));
      doc.querySelector('[data-choice-id="inspect-flight"]').click();
      await wait(() => doc.querySelector('.wv-reveal-highlight[data-snippet-id="flight-motion"]')
        && window.__events.some(e => e.type === 'webvideo:interaction' && e.detail.id === 'inter-height'));

      const panelOpenAfterReveal = doc.querySelector('#wv-workspace')?.classList.contains('panel-open');
      const searchCleared = doc.querySelector('.wv-search')?.value === '';
      const returnBtnText = doc.querySelector('.wv-reveal-return')?.textContent?.trim() || '';
      const sceneChips = Array.from(doc.querySelectorAll('.wv-scene-chip')).map(el => ({
        text: el.textContent.trim(),
        startMs: Number(el.dataset.startMs),
      }));
      const interEvent = window.__events.find(e => e.type === 'webvideo:interaction' && e.detail.id === 'inter-height')?.detail;

      // Click second derived scene-jump chip ('Scale' -> 16000ms) and verify Return button STILL persists (#9)
      doc.querySelectorAll('.wv-scene-chip')[1].click();
      await wait(() => p.state.elapsedMs === 16000);
      const afterChipSeekMs = p.state.elapsedMs;
      const returnStillPresentAfterChip = Boolean(doc.querySelector('.wv-reveal-return'));
      doc.querySelector('.wv-reveal-return').click();
      await wait(() => p.state.elapsedMs === 1500);
      const afterReturnSeekMs = p.state.elapsedMs;
      // Round 3 (#4): reach pause: "start" at 1000ms -> reveal -> scene chip -> Return -> Play must NOT re-pause at 1000ms
      p.seek(850);
      await wait(() => p.state.elapsedMs === 850);
      p.play();
      await wait(() => p.state.status === 'paused' && p.state.elapsedMs === 1000, 4000);
      await wait(() => doc.querySelector('[data-choice-id="inspect-flight"]'));
      doc.querySelector('[data-choice-id="inspect-flight"]').click();
      await wait(() => doc.querySelector('.wv-reveal-return'));
      doc.querySelectorAll('.wv-scene-chip')[1].click();
      await wait(() => p.state.elapsedMs === 16000);
      doc.querySelector('.wv-reveal-return').click();
      await wait(() => p.state.elapsedMs === 1000);
      p.play();
      await new Promise(r => setTimeout(r, 150));
      const statusAfterChipReturnPlay = p.state.status;
      p.pause();
      await wait(() => p.state.status === 'paused');

      // Now check nested child mixed choice at 7000ms: hidden reveal suppressed, seek kept with choiceId preserved
      p.seek(7000);
      await wait(() => doc.querySelector('[data-interaction-id="child-mixed-choice"]'));
      const childChoiceButtons = Array.from(doc.querySelectorAll('[data-interaction-id="child-mixed-choice"] .wv-inter-choice-btn'))
        .map(b => ({ id: b.dataset.choiceId, text: b.textContent.trim() }));
      doc.querySelector('[data-choice-id="child-jump"]').click();
      await wait(() => window.__events.some(e => e.type === 'webvideo:interaction' && e.detail.id === 'child-mixed-choice'));
      const childEvent = window.__events.find(e => e.type === 'webvideo:interaction' && e.detail.id === 'child-mixed-choice')?.detail;
      p.pause();

      // Instrument AudioContext in player frame to verify continue_on_pause lifecycle (interaction pause keeps running, resume crossfades to master offset, manual pause stops)
      const win = p.shadowRoot.querySelector('iframe').contentWindow;
      let startedSources = [];
      let stoppedCount = 0;
      const origCreate = win.AudioContext.prototype.createBufferSource;
      win.AudioContext.prototype.createBufferSource = function() {
        const node = origCreate.call(this);
        const origStart = node.start.bind(node);
        const origStop = node.stop.bind(node);
        node.start = (when, offset, dur) => {
          startedSources.push({ offset, loop: node.loop });
          return origStart(when, offset, dur);
        };
        node.stop = (...args) => {
          stoppedCount++;
          return origStop(...args);
        };
        return node;
      };
      p.seek(850);
      await wait(() => p.state.elapsedMs === 850);
      p.play();
      // Wait for interaction pause at 1000ms (inter-height pause: "start")
      await wait(() => p.state.status === 'paused' && p.state.elapsedMs === 1000, 4000);
      const stopsDuringInterPause = stoppedCount;
      const startsBeforeResume = startedSources.length;
      // Resume from interaction pause -> crossfades by starting a fresh master-clock source at ~1.0s
      // and MUST continue playing smoothly past 150ms crossfade without throwing AudioParam overlap error (#1)
      let audioErrors = [];
      win.addEventListener('error', ev => audioErrors.push(String(ev.message || ev.error)));
      p.play();
      await wait(() => startedSources.length > startsBeforeResume, 4000);
      const resumedSource = startedSources[startedSources.length - 1];
      await new Promise(r => setTimeout(r, 350));
      const stopsBeforeManualPause = stoppedCount;
      p.pause();
      await wait(() => p.state.status === 'paused');
      const advancedAfterResumeMs = p.state.elapsedMs;
      const stopsAfterManualPause = stoppedCount;

      return {
        musicBtnHidden,
        childRevealRendered,
        panelOpenAfterReveal,
        searchCleared,
        returnBtnText,
        returnStillPresentAfterChip,
        afterReturnSeekMs,
        statusAfterChipReturnPlay,
        sceneChips,
        interEvent,
        afterChipSeekMs,
        childChoiceButtons,
        childEvent,
        stopsDuringInterPause,
        startsBeforeResume,
        resumedSource,
        audioErrors,
        advancedAfterResumeMs,
        stopsBeforeManualPause,
        stopsAfterManualPause,
      };
    })()`);

    assert.equal(revealResult.musicBtnHidden, false);
    assert.equal(revealResult.childRevealRendered, false);
    assert.equal(revealResult.panelOpenAfterReveal, true);
    assert.equal(revealResult.searchCleared, true);
    assert.match(revealResult.returnBtnText, /Return/);
    assert.equal(revealResult.returnStillPresentAfterChip, true);
    assert.equal(revealResult.afterReturnSeekMs, 1500);
    assert.equal(revealResult.statusAfterChipReturnPlay, 'playing', 'Return after scene chip must not retrigger consumed reading pause');
    assert.deepEqual(revealResult.sceneChips.map(c => c.startMs), [1000, 16000]);
    assert.equal(revealResult.interEvent?.choiceId, 'inspect-flight');
    assert.equal(revealResult.afterChipSeekMs, 16000);
    assert.deepEqual(revealResult.childChoiceButtons, [{ id: 'child-jump', text: 'Child Jump' }]);
    assert.equal(revealResult.childEvent?.choiceId, 'child-jump');
    assert.ok(revealResult.startsBeforeResume >= 1, 'Expected music source to start during playback');
    assert.equal(revealResult.stopsDuringInterPause, 0, 'continue_on_pause music must stay playing during interaction pause');
    assert.ok(Math.abs(revealResult.resumedSource.offset - 1.0) < 0.05, `Expected deterministic resume offset ~1.0s, got ${revealResult.resumedSource.offset}`);
    assert.deepEqual(revealResult.audioErrors, [], `Unexpected audio errors during crossfade: ${revealResult.audioErrors}`);
    assert.ok(revealResult.advancedAfterResumeMs > 1150, `Expected playback to advance past crossfade, got ${revealResult.advancedAfterResumeMs}`);
    assert.ok(revealResult.stopsAfterManualPause > revealResult.stopsBeforeManualPause, 'Manual pause must stop continue_on_pause music immediately');
  } finally {
    await cdp.close();
    server.closeAllConnections?.();
    server.close();
  }
});

test('#95 Chromium review regressions: short cut gaps (#2), nested cuts (#3/#4/#5), end-hold (#13), autoplay pause (#14), share truncation (#15), excluded chapters (#16), and @webvideo/play CLI (#19)', async t => {
  const browserPath = findBrowser();
  if (!browserPath) {
    t.skip('No Chromium binary found');
    return;
  }

  const playerJs = readFileSync(join(ROOT, 'packages/player/player.js'), 'utf8');
  const embedJs = readFileSync(join(ROOT, 'packages/player/embed.js'), 'utf8');
  const playerHtml = readFileSync(join(ROOT, 'packages/player/index.html'), 'utf8');
  const wavBuf = makeSilentWav(2, 8000);
  const svgBuf = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#102030"/></svg>`;

  // #2: Short cut gap [0, 300) + [302, 3500) at 4x with excluded pause & cue at 301ms
  const shortGapManifest = {
    version: 1,
    viewport: { width: 1280, height: 720 },
    duration_ms: 4000,
    visuals: [{ id: 'v1', kind: 'svg', src: '/slide.svg', start_ms: 0, end_ms: 4000 }],
    cuts: [{ id: 'c', label: 'ShortGap', segments: [{ start_ms: 0, end_ms: 300 }, { start_ms: 302, end_ms: 3500 }] }],
    companion: { open: false, cues: [{ at_ms: 301, open: true }] },
    interactions: [
      { id: 'excluded-pause', kind: 'cta', label: 'Excluded', start_ms: 301, end_ms: 302, pause: 'start', action: { kind: 'resume' } },
    ],
  };

  // #13 + #15 + #16: Cut completion captions/chapter hold, share truncation at 999.8ms, excluded chapter disabled
  const endHoldManifest = {
    version: 1,
    viewport: { width: 1280, height: 720 },
    duration_ms: 5000,
    visuals: [{ id: 'v1', kind: 'svg', src: '/slide.svg', start_ms: 0, end_ms: 5000 }],
    captions: [{
      lang: 'en',
      label: 'English',
      default: true,
      cues: [
        { index: 1, start_ms: 0, end_ms: 1000, text: 'Cap One' },
        { index: 2, start_ms: 1000, end_ms: 5000, text: 'Cap Two' },
      ],
    }],
    chapters: [
      { id: 'c1', title: 'One', start_ms: 0, end_ms: 1000, transcript: [], snippets: [], links: [] },
      { id: 'c2', title: 'Two', start_ms: 1000, end_ms: 3000, transcript: [], snippets: [], links: [] },
      { id: 'c3', title: 'Three', start_ms: 3000, end_ms: 5000, transcript: [], snippets: [], links: [] },
    ],
    cuts: [
      { id: 'only-one', label: 'Only One', segments: [{ start_ms: 0, end_ms: 1000 }] },
      { id: 'skip-two', label: 'Skip Two', segments: [{ start_ms: 0, end_ms: 1000 }, { start_ms: 4000, end_ms: 5000 }] },
    ],
  };

  // #14: Autoplay cut starting at 350ms with pause: "start" at 350ms
  const autoplayPauseManifest = {
    version: 1,
    viewport: { width: 1280, height: 720 },
    duration_ms: 5000,
    visuals: [{ id: 'v1', kind: 'svg', src: '/slide.svg', start_ms: 0, end_ms: 5000 }],
    cuts: [{ id: 'c', label: 'Start350', segments: [{ start_ms: 350, end_ms: 3000 }] }],
    interactions: [
      { id: 'p350', kind: 'cta', label: 'Wait', start_ms: 350, end_ms: 1500, pause: 'start', action: { kind: 'resume' } },
    ],
  };

  // #3 + #4 + #5: Nested child cut boundary pause (501ms), partial chapter seek (1500ms), and child music: true button + continue_on_pause
  const nestedChildManifest = {
    version: 1,
    viewport: { width: 1280, height: 720 },
    duration_ms: 6000,
    visuals: [{ id: 'cv1', kind: 'svg', src: '/slide.svg', start_ms: 0, end_ms: 6000 }],
    audio: [
      { id: 'cmusic', kind: 'music', src: '/bed.wav', duration_ms: 2000, volume: 0.4, continue_on_pause: true },
    ],
    chapters: [
      { id: 'full-ch', title: 'Full', start_ms: 0, end_ms: 6000, transcript: [], snippets: [], links: [] },
    ],
    cuts: [
      { id: 'bound', label: 'Bound', segments: [{ start_ms: 0, end_ms: 502 }, { start_ms: 3000, end_ms: 5000 }] },
      { id: 'partial', label: 'Partial', segments: [{ start_ms: 1500, end_ms: 3000 }, { start_ms: 4000, end_ms: 5000 }] },
    ],
    interactions: [
      { id: 'end502', kind: 'cta', label: 'End 502', start_ms: 200, end_ms: 502, pause: 'end', action: { kind: 'resume' } },
      {
        id: 'partial-ch-choice',
        kind: 'choice',
        label: 'Jump',
        start_ms: 4000,
        end_ms: 5000,
        choices: [{ id: 'go-full', label: 'Go Full', action: { kind: 'seek', chapter: 'full-ch' } }],
      },
    ],
  };

  const nestedParentManifest = {
    version: 1,
    viewport: { width: 1280, height: 720 },
    duration_ms: 8000,
    visuals: [
      { id: 'sub-bound', kind: 'webvideo', src: '/nested-child/webvideo.json', cut: 'bound', music: true, start_ms: 0, end_ms: 3000 },
      { id: 'sub-partial', kind: 'webvideo', src: '/nested-child/webvideo.json', cut: 'partial', start_ms: 3000, end_ms: 6000 },
    ],
  };

  const embedHost = (src, attrs = '') => `<!doctype html>
<html><head><meta charset="utf-8"><script type="module" src="/embed.js"></script></head>
<body style="margin:0"><webvideo-player id="p" src="${src}" ${attrs} style="width:960px;height:540px"></webvideo-player>
<script>
window.__events = [];
const p = document.getElementById('p');
for (const name of ['webvideo:ready','webvideo:state','webvideo:interaction','webvideo:ended']) {
  p.addEventListener(name, e => window.__events.push({ type: name, detail: e.detail }));
}
</script></body></html>`;

  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/player.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end(playerJs); return; }
    if (u.pathname === '/embed.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end(embedJs); return; }
    if (u.pathname === '/slide.svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); res.end(svgBuf); return; }
    if (u.pathname === '/bed.wav') { res.writeHead(200, { 'Content-Type': 'audio/wav' }); res.end(wavBuf); return; }
    if (u.pathname.endsWith('/index.html')) { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(playerHtml.replace('./player.js', '/player.js')); return; }
    if (u.pathname === '/shortgap/webvideo.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(shortGapManifest)); return; }
    if (u.pathname === '/endhold/webvideo.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(endHoldManifest)); return; }
    if (u.pathname === '/autoplay/webvideo.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(autoplayPauseManifest)); return; }
    if (u.pathname === '/nested-parent/webvideo.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(nestedParentManifest)); return; }
    if (u.pathname === '/nested-child/webvideo.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(nestedChildManifest)); return; }
    if (u.pathname === '/host-shortgap.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(embedHost('/shortgap/webvideo.json', 'cut="c" rate="4"')); return; }
    if (u.pathname === '/host-endhold.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(embedHost('/endhold/webvideo.json', 'cut="only-one" captions="on"')); return; }
    if (u.pathname === '/host-autoplay.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(embedHost('/autoplay/webvideo.json', 'cut="c" autoplay muted')); return; }
    if (u.pathname === '/host-nested.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(embedHost('/nested-parent/webvideo.json')); return; }
    res.writeHead(404); res.end('not found');
  });

  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  const cdp = await launchCdp(browserPath);

  // Start real @webvideo/play CLI serving examples/basic (#19)
  const cliProc = spawn(process.execPath, [join(ROOT, 'packages/play/play.js'), join(ROOT, 'examples/basic'), '--host', '127.0.0.1', '--port', '0', '--no-open'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const cliUrl = await new Promise((res, rej) => {
    let out = '';
    const t = setTimeout(() => rej(new Error(`CLI start timeout: ${out}`)), 10000);
    cliProc.stdout.on('data', d => {
      out += d.toString();
      const m = out.match(/http:\/\/127\.0\.0\.1:\d+\/?/);
      if (m) { clearTimeout(t); res(m[0]); }
    });
  });

  try {
    // #2: Short cut gap at 4x must NOT fire pause or Companion cue at 301ms
    await cdp.navigate(`${base}/host-shortgap.html`);
    const r2 = await cdp.evalJs(`(async () => {
      const p = document.getElementById('p');
      const wait = (fn, ms = 4000) => new Promise((res, rej) => {
        const s = Date.now();
        const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 25); };
        c();
      });
      await wait(() => window.__events.some(e => e.type === 'webvideo:ready'));
      const doc = p.shadowRoot.querySelector('iframe').contentDocument;
      p.seek(200);
      await wait(() => p.state.elapsedMs === 200);
      p.play();
      await new Promise(r => setTimeout(r, 250));
      const status = p.state.status;
      const panelOpen = doc.querySelector('#wv-workspace').classList.contains('panel-open');
      p.pause();
      await wait(() => p.state.status === 'paused');
      return { status, panelOpen, finalMs: p.state.elapsedMs };
    })()`);
    assert.equal(r2.status, 'playing', 'Short cut gap pause at 301ms must be skipped');
    assert.equal(r2.panelOpen, false, 'Short cut gap Companion cue at 301ms must be skipped');
    assert.ok(r2.finalMs > 400, `Expected playback past 400ms, got ${r2.finalMs}`);

    // #13 + #15 + #16: Cut completion holds ch1 caption/chapter, share at 999.8ms emits t=0.999, excluded chapter button disabled
    await cdp.navigate(`${base}/host-endhold.html`);
    const r13 = await cdp.evalJs(`(async () => {
      const p = document.getElementById('p');
      const wait = (fn, ms = 4000) => new Promise((res, rej) => {
        const s = Date.now();
        const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 25); };
        c();
      });
      await wait(() => window.__events.some(e => e.type === 'webvideo:ready'));
      const doc = p.shadowRoot.querySelector('iframe').contentDocument;
      p.seek(900);
      await wait(() => p.state.elapsedMs === 900);
      p.play();
      await wait(() => window.__events.some(e => e.type === 'webvideo:ended'), 4000);
      const endCaption = doc.querySelector('#wv-captions')?.textContent?.trim();
      const endChapter = doc.querySelector('#wv-chapter-pill')?.textContent?.trim();
      return { endCaption, endChapter };
    })()`);
    assert.equal(r13.endCaption, 'Cap One');
    assert.match(r13.endChapter, /One/);

    // #15 + #16 + #9 (millisecond float precision ?t=1.001) on direct player page
    await cdp.navigate(`${base}/endhold/index.html?cut=skip-two&t=0.9998&panel=1&tab=chapters`);
    const r15 = await cdp.evalJs(`(async () => {
      const wait = (fn, ms = 4000) => new Promise((res, rej) => {
        const s = Date.now();
        const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 25); };
        c();
      });
      await wait(() => document.querySelector('[data-chapter-id="c2"] .wv-chapter-head'));
      const excludedDisabled = document.querySelector('[data-chapter-id="c2"] .wv-chapter-head').disabled;
      document.querySelector('#wv-share-btn').click();
      await new Promise(r => setTimeout(r, 40));
      const shareUrl = document.querySelector('#wv-share-url').value;
      return { excludedDisabled, shareUrl };
    })()`);
    assert.equal(r15.excludedDisabled, true, 'Excluded chapter button must be disabled');
    assert.match(r15.shareUrl, /[?&]t=0\.999(?:&|$)/, `Expected t=0.999 (not t=1), got ${r15.shareUrl}`);

    // #9: ?t=1.001 preserves millisecond precision without float-truncation to t=1
    await cdp.navigate(`${base}/endhold/index.html?t=1.001`);
    const r9 = await cdp.evalJs(`(async () => {
      const wait = (fn, ms = 4000) => new Promise((res, rej) => {
        const s = Date.now();
        const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 25); };
        c();
      });
      await wait(() => document.querySelector('#wv-share-btn'));
      document.querySelector('#wv-share-btn').click();
      await new Promise(r => setTimeout(r, 40));
      return document.querySelector('#wv-share-url').value;
    })()`);
    assert.match(r9, /[?&]t=1\.001(?:&|$)/, `Expected t=1.001, got ${r9}`);

    // #14: Autoplay with pause: "start" at cut start 350ms must emit paused and NOT playing after it
    await cdp.navigate(`${base}/host-autoplay.html`);
    const r14 = await cdp.evalJs(`(async () => {
      const p = document.getElementById('p');
      const wait = (fn, ms = 4000) => new Promise((res, rej) => {
        const s = Date.now();
        const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 25); };
        c();
      });
      await wait(() => window.__events.some(e => e.type === 'webvideo:state' && e.detail.status === 'paused'));
      await new Promise(r => setTimeout(r, 150));
      return {
        finalStatus: p.state.status,
        statuses: window.__events.filter(e => e.type === 'webvideo:state').map(e => e.detail.status),
      };
    })()`);
    assert.equal(r14.finalStatus, 'paused');
    assert.equal(r14.statuses[r14.statuses.length - 1], 'paused');
    assert.ok(!r14.statuses.includes('playing'), `Unexpected playing event: ${JSON.stringify(r14.statuses)}`);

    // #3 + #4 + #5: Nested child cut boundary pause at 501ms, partial chapter seek to 1500ms (parent 3000ms), and Music button visible
    await cdp.navigate(`${base}/host-nested.html`);
    const rNested = await cdp.evalJs(`(async () => {
      const p = document.getElementById('p');
      const wait = (fn, ms = 4000) => new Promise((res, rej) => {
        const s = Date.now();
        const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 25); };
        c();
      });
      await wait(() => window.__events.some(e => e.type === 'webvideo:ready'));
      const doc = p.shadowRoot.querySelector('iframe').contentDocument;
      await wait(() => doc.querySelector('#wv-music-btn')?.hidden === false, 4000);
      const musicVisible = !doc.querySelector('#wv-music-btn').hidden;

      // #1 (round 2): manually pausing nested cut at ~150ms must NOT advance playhead to 501ms
      p.seek(100);
      await wait(() => p.state.elapsedMs === 100);
      p.play();
      await new Promise(r => setTimeout(r, 80));
      p.pause();
      await wait(() => p.state.status === 'paused');
      const manualPauseNestedMs = p.state.elapsedMs;

      // Play from 400ms across child cut boundary [0,502)->[3000,5000): must pause at 501ms (#3)
      p.seek(400);
      await wait(() => p.state.elapsedMs === 400);
      p.play();
      await wait(() => p.state.status === 'paused' && p.state.elapsedMs === 501, 4000);
      const nestedBoundaryPauseMs = p.state.elapsedMs;

      // Seek into sub-partial at parent 4800ms (child local 1800ms -> child source 4300ms where partial-ch-choice is active)
      // Clicking 'Go Full' targets full-ch [0,6000) whose first included time in partial cut is 1500ms -> parent 3000ms (#4)
      p.seek(4800);
      await wait(() => doc.querySelector('[data-choice-id="go-full"]'), 4000);
      doc.querySelector('[data-choice-id="go-full"]').click();
      await wait(() => p.state.elapsedMs >= 3000 && p.state.elapsedMs < 3500, 4000);
      p.pause();
      await wait(() => p.state.status === 'paused');
      const afterPartialSeekMs = p.state.elapsedMs;
      return { musicVisible, manualPauseNestedMs, nestedBoundaryPauseMs, afterPartialSeekMs };
    })()`);
    assert.equal(rNested.musicVisible, true, 'Music button must appear when nested child has music: true');
    assert.ok(rNested.manualPauseNestedMs < 350, `Manual pause on nested cut must not jump to 501ms, got ${rNested.manualPauseNestedMs}`);
    assert.equal(rNested.nestedBoundaryPauseMs, 501);
    assert.ok(rNested.afterPartialSeekMs >= 3000 && rNested.afterPartialSeekMs < 3600, `Expected parent seek ~3000ms, got ${rNested.afterPartialSeekMs}`);

    // #11 / Round 3 (#8): Real @webvideo/play CLI runs shared cut playback (boundary pause + jump) + reveal + music recovery conformance
    const cliTmpDir = mkdtempSync(join(tmpdir(), 'wv-cli-conf-'));
    try {
      writeFileSync(join(cliTmpDir, 'slide.svg'), svgBuf, 'utf8');
      writeFileSync(join(cliTmpDir, 'bed.wav'), wavBuf);
      writeFileSync(join(cliTmpDir, 'webvideo.json'), JSON.stringify({
        version: 1,
        viewport: { width: 1280, height: 720 },
        duration_ms: 120000,
        visuals: [{ id: 'v1', kind: 'svg', src: 'slide.svg', start_ms: 0, end_ms: 120000 }],
        audio: [
          { id: 'cli-music', kind: 'music', src: 'bed.wav', duration_ms: 2000, volume: 0.4, continue_on_pause: true },
        ],
        chapters: [
          {
            id: 'ch1',
            title: 'One',
            start_ms: 5250,
            end_ms: 15250,
            transcript: [],
            snippets: [{ id: 'cli-snip', kind: 'code', label: 'CLI Snip', code: 'cli()' }],
            links: [],
          },
          { id: 'ch2', title: 'Two', start_ms: 60000, end_ms: 90000, transcript: [], snippets: [], links: [] },
        ],
        cuts: [{ id: 'teaser', label: '40s', segments: [{ chapter: 'ch1' }, { chapter: 'ch2' }] }],
        interactions: [
          {
            id: 'cli-reveal',
            kind: 'cta',
            label: 'Show CLI snippet',
            start_ms: 5250,
            end_ms: 14000,
            action: { kind: 'reveal', snippet: 'cli-snip' },
          },
          {
            id: 'cli-end-pause',
            kind: 'cta',
            label: 'CLI End Pause',
            start_ms: 15000,
            end_ms: 15250,
            pause: 'end',
            action: { kind: 'resume' },
          },
        ],
      }), 'utf8');
      const cliConfProc = spawn(process.execPath, [join(ROOT, 'packages/play/play.js'), cliTmpDir, '--host', '127.0.0.1', '--port', '0', '--no-open'], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      try {
        const cliConfUrl = await new Promise((res, rej) => {
          let out = '';
          const t = setTimeout(() => rej(new Error(`CLI conf timeout: ${out}`)), 10000);
          cliConfProc.stdout.on('data', d => {
            out += d.toString();
            const m = out.match(/http:\/\/127\.0\.0\.1:\d+\/?/);
            if (m) { clearTimeout(t); res(m[0]); }
          });
        });
        await cdp.navigate(`${cliConfUrl}?cut=teaser&t=5.3`);
        const cliConf = await cdp.evalJs(`(async () => {
          const wait = (fn, ms = 4000) => new Promise((res, rej) => {
            const s = Date.now();
            const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 25); };
            c();
          });
          await wait(() => document.querySelector('#wv-time')?.textContent?.includes('0:40'));
          const cutTime = document.querySelector('#wv-time').textContent.trim();
          const musicBtnVisible = !document.querySelector('#wv-music-btn').hidden;
          await wait(() => document.querySelector('[data-interaction-id="cli-reveal"] button'));
          document.querySelector('[data-interaction-id="cli-reveal"] button').click();
          await wait(() => document.querySelector('.wv-reveal-highlight[data-snippet-id="cli-snip"]'));
          const revealed = Boolean(document.querySelector('.wv-reveal-highlight[data-snippet-id="cli-snip"]'));
          document.querySelector('#wv-share-btn').click();
          await new Promise(r => setTimeout(r, 40));
          const shareUrl = document.querySelector('#wv-share-url').value;
          return { cutTime, musicBtnVisible, revealed, shareUrl };
        })()`);
        assert.equal(cliConf.cutTime, '0:00 / 0:40');
        assert.equal(cliConf.musicBtnVisible, true);
        assert.equal(cliConf.revealed, true);
        assert.match(cliConf.shareUrl, /[?&]t=5\.3(?:&|$)/);

        // Start playback near 15250ms through CLI, instrument AudioContext to prove continue_on_pause continuity + resume offset (#6)
        await cdp.navigate(`${cliConfUrl}?cut=teaser&t=15.05`);
        const cliPlay = await cdp.evalJs(`(async () => {
          const wait = (fn, ms = 4000) => new Promise((res, rej) => {
            const s = Date.now();
            const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 25); };
            c();
          });
          await wait(() => document.querySelector('#wv-play-btn'));
          let starts = [];
          let stops = 0;
          let curves = 0;
          let errors = [];
          window.addEventListener('error', ev => errors.push(String(ev.message || ev.error)));
          const origCreate = AudioContext.prototype.createBufferSource;
          const origCurve = AudioParam.prototype.setValueCurveAtTime;
          AudioParam.prototype.setValueCurveAtTime = function(...args) { curves++; return origCurve.apply(this, args); };
          AudioContext.prototype.createBufferSource = function() {
            const node = origCreate.call(this);
            const origStart = node.start.bind(node);
            const origStop = node.stop.bind(node);
            node.start = (when, offset, dur) => { starts.push({ offset, loop: node.loop }); return origStart(when, offset, dur); };
            node.stop = (...args) => { stops++; return origStop(...args); };
            return node;
          };
          document.querySelector('#wv-play-btn').click();
          await wait(() => document.querySelector('[data-interaction-id="cli-end-pause"] button')
            && document.querySelector('#wv-play-btn')?.getAttribute('aria-label') === 'Play', 4000);
          const stopsDuringPause = stops;
          const startsAtPause = starts.length;
          document.querySelector('[data-interaction-id="cli-end-pause"] button').click();
          await wait(() => (document.querySelector('#wv-time')?.textContent || '').startsWith('0:10 /'), 4000);
          await new Promise(r => setTimeout(r, 250));
          return {
            timeText: document.querySelector('#wv-time').textContent.trim(),
            stopsDuringPause,
            startsAtPause,
            startsAfterResume: starts.length,
            resumedOffset: starts[starts.length - 1]?.offset,
            curves,
            errors,
          };
        })()`);
        assert.match(cliPlay.timeText, /^0:10 \/ 0:40$/);
        assert.ok(cliPlay.startsAtPause >= 1, 'CLI music must start during playback');
        assert.equal(cliPlay.stopsDuringPause, 0, 'CLI continue_on_pause music must stay alive during boundary pause');
        assert.ok(cliPlay.startsAfterResume > cliPlay.startsAtPause, 'CLI music must restart at deterministic offset after cut jump');
        assert.ok(typeof cliPlay.resumedOffset === 'number' && cliPlay.resumedOffset >= 0 && cliPlay.resumedOffset < 0.15, `Expected deterministic 60000ms % 2000ms offset ~0s, got ${cliPlay.resumedOffset}`);
        assert.ok(cliPlay.curves >= 2, `Expected equal-power crossfade curves (>=2), got ${cliPlay.curves}`);
        assert.deepEqual(cliPlay.errors, [], `Unexpected CLI audio errors: ${cliPlay.errors}`);
      } finally {
        cliConfProc.kill('SIGTERM');
      }
    } finally {
      rmSync(cliTmpDir, { recursive: true, force: true });
    }

    // Also keep basic example CLI smoke check
    await cdp.navigate(cliUrl);
    const cliCheck = await cdp.evalJs(`(async () => {
      const wait = (fn, ms = 4000) => new Promise((res, rej) => {
        const s = Date.now();
        const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 25); };
        c();
      });
      await wait(() => document.querySelector('#wv-time')?.textContent?.includes('0:10'));
      return document.querySelector('#wv-time').textContent.trim();
    })()`);
    assert.equal(cliCheck, '0:00 / 0:10');
  } finally {
    cliProc.kill('SIGTERM');
    await cdp.close();
    server.closeAllConnections?.();
    server.close();
  }
});

test('nested segment pause and resume mapping, trim offsets, 4x music stability, and cut crossfades', async (t) => {
  const browserPath = findBrowser();
  if (!browserPath) {
    t.skip('No Chromium binary available');
    return;
  }

  const playerJs = readFileSync(join(ROOT, 'packages/player/player.js'), 'utf8');
  const playerHtml = readFileSync(join(ROOT, 'packages/player/index.html'), 'utf8');
  const svgBuf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#101828"/></svg>');
  const wavBuf = makeSilentWav(6, 8000);

  const manifests = {
    // #1: repeated child segments [0,500) and [1000,1500)
    '/r1-child.json': {
      version: 1, viewport: { width: 1280, height: 720 }, duration_ms: 2000,
      visuals: [{ id: 'v', kind: 'svg', src: '/slide.svg', start_ms: 0, end_ms: 2000 }],
      interactions: [{ id: 'c-end', kind: 'cta', label: 'Continue', start_ms: 200, end_ms: 500, pause: 'end', action: { kind: 'resume' } }],
    },
    '/r1-parent.json': {
      version: 1, viewport: { width: 1280, height: 720 }, duration_ms: 3000,
      visuals: [{
        id: 'sub', kind: 'webvideo', src: '/r1-child.json', start_ms: 0, end_ms: 2000,
        segments: [
          { start_ms: 0, end_ms: 500, trim_start_ms: 0 },
          { start_ms: 1000, end_ms: 1500, trim_start_ms: 0 },
        ],
      }],
    },
    // #2: forward trim discontinuity [0,500) and [500,2000) trim 1700, child cut [0,1500) & [3000,5000), child pause:start at 1000
    '/r2-child.json': {
      version: 1, viewport: { width: 1280, height: 720 }, duration_ms: 5000,
      visuals: [{ id: 'v', kind: 'svg', src: '/slide.svg', start_ms: 0, end_ms: 5000 }],
      cuts: [{ id: 'c', label: 'c', segments: [{ start_ms: 0, end_ms: 1500 }, { start_ms: 3000, end_ms: 5000 }] }],
      interactions: [{ id: 'c-skip', kind: 'cta', label: 'Skip', start_ms: 1000, end_ms: 1200, pause: 'start', action: { kind: 'resume' } }],
    },
    '/r2-parent.json': {
      version: 1, viewport: { width: 1280, height: 720 }, duration_ms: 3000,
      visuals: [{
        id: 'sub', kind: 'webvideo', src: '/r2-child.json', cut: 'c', start_ms: 0, end_ms: 2000,
        segments: [
          { start_ms: 0, end_ms: 500, trim_start_ms: 0 },
          { start_ms: 500, end_ms: 2000, trim_start_ms: 1700 },
        ],
      }],
    },
    // #3: uncut parent, child cut [0,500) & [3000,6000), continuing music, child pause:end at 500
    '/r3-child.json': {
      version: 1, viewport: { width: 1280, height: 720 }, duration_ms: 6000,
      visuals: [{ id: 'v', kind: 'svg', src: '/slide.svg', start_ms: 0, end_ms: 6000 }],
      audio: [{ id: 'm', kind: 'music', src: '/bed6s.wav', duration_ms: 6000, volume: 0.4, continue_on_pause: true }],
      cuts: [{ id: 'c', label: 'c', segments: [{ start_ms: 0, end_ms: 500 }, { start_ms: 3000, end_ms: 6000 }] }],
      interactions: [{ id: 'c-end', kind: 'cta', label: 'Hold', start_ms: 200, end_ms: 500, pause: 'end', action: { kind: 'resume' } }],
    },
    '/r3-parent.json': {
      version: 1, viewport: { width: 1280, height: 720 }, duration_ms: 4000,
      visuals: [{ id: 'sub', kind: 'webvideo', src: '/r3-child.json', cut: 'c', music: true, start_ms: 0, end_ms: 4000 }],
    },
    // #4: uninterrupted child with music: true at rate=4
    '/r4-child.json': {
      version: 1, viewport: { width: 1280, height: 720 }, duration_ms: 6000,
      visuals: [{ id: 'v', kind: 'svg', src: '/slide.svg', start_ms: 0, end_ms: 6000 }],
      audio: [{ id: 'm', kind: 'music', src: '/bed6s.wav', duration_ms: 6000, volume: 0.4 }],
    },
    '/r4-parent.json': {
      version: 1, viewport: { width: 1280, height: 720 }, duration_ms: 6000,
      visuals: [{ id: 'sub', kind: 'webvideo', src: '/r4-child.json', music: true, start_ms: 0, end_ms: 6000 }],
    },
    // #5: temporary gap [0,500) & [3000,5000) trim 900, child CTA [500,700) pause:start
    '/r5-child.json': {
      version: 1, viewport: { width: 1280, height: 720 }, duration_ms: 5000,
      visuals: [{ id: 'v', kind: 'svg', src: '/slide.svg', start_ms: 0, end_ms: 5000 }],
      cuts: [{ id: 'c', label: 'c', segments: [{ start_ms: 0, end_ms: 1500 }, { start_ms: 3000, end_ms: 5000 }] }],
      interactions: [{ id: 'c-500', kind: 'cta', label: 'Excluded', start_ms: 500, end_ms: 700, pause: 'start', action: { kind: 'resume' } }],
    },
    '/r5-parent.json': {
      version: 1, viewport: { width: 1280, height: 720 }, duration_ms: 5000,
      visuals: [{
        id: 'sub', kind: 'webvideo', src: '/r5-child.json', cut: 'c', start_ms: 0, end_ms: 5000,
        segments: [
          { start_ms: 0, end_ms: 500, trim_start_ms: 0 },
          { start_ms: 3000, end_ms: 5000, trim_start_ms: 900 },
        ],
      }],
    },
    // #6: parent cut [0,500) & [1000,2500), child cut [0,500) & [3000,6000), continuing child music, parent resume CTA ending at 500
    '/r6-parent.json': {
      version: 1, viewport: { width: 1280, height: 720 }, duration_ms: 3000,
      visuals: [{ id: 'sub', kind: 'webvideo', src: '/r3-child.json', cut: 'c', music: true, start_ms: 0, end_ms: 3000 }],
      cuts: [{ id: 'pc', label: 'pc', segments: [{ start_ms: 0, end_ms: 500 }, { start_ms: 1000, end_ms: 2500 }] }],
      interactions: [{ id: 'p-res', kind: 'cta', label: 'Resume', start_ms: 200, end_ms: 500, pause: 'end', action: { kind: 'resume' } }],
    },
  };

  const childWithPause = (start_ms, end_ms, pause) => ({
    ...manifests['/r1-child.json'],
    interactions: [{ id: 'hold', kind: 'cta', start_ms, end_ms, pause, action: { kind: 'resume' } }],
  });
  const withSegments = (src, segments) => ({
    ...manifests['/r1-parent.json'],
    visuals: [{ id: 'sub', kind: 'webvideo', src, start_ms: 0, end_ms: 2000, music: true, segments }],
  });
  manifests['/adjacent-child.json'] = childWithPause(10, 200, 'start');
  manifests['/adjacent.json'] = withSegments('/adjacent-child.json', [
    { start_ms: 0, end_ms: 500 },
    { start_ms: 500, end_ms: 1000, trim_start_ms: 0 },
  ]);
  manifests['/fast-child.json'] = childWithPause(700, 1000, 'end');
  manifests['/fast.json'] = {
    ...withSegments('/fast-child.json', [{ start_ms: 0, end_ms: 500, rate: 2 }]),
    cuts: manifests['/r6-parent.json'].cuts,
  };
  manifests['/trim.json'] = withSegments('/r4-child.json', [
    { start_ms: 0, end_ms: 500 },
    { start_ms: 500, end_ms: 1000, trim_start_ms: 600 },
    { start_ms: 1000, end_ms: 2000, trim_start_ms: 1200 },
  ]);
  manifests['/incoming.json'] = {
    ...manifests['/r3-child.json'],
    audio: [{ id: 'short', kind: 'music', src: '/short.wav', duration_ms: 1500, loop: false, continue_on_pause: true }],
    interactions: [{ id: 'incoming', kind: 'cta', start_ms: 3000, end_ms: 3900, pause: 'start', action: { kind: 'resume' } }],
  };
  manifests['/quick-pauses.json'] = {
    ...manifests['/r4-child.json'],
    audio: [{ id: 'music', kind: 'music', src: '/bed6s.wav', duration_ms: 6000, continue_on_pause: true }],
    interactions: [500, 550].map(start_ms => ({
      id: 'pause-' + start_ms, kind: 'cta', start_ms, end_ms: start_ms + 200,
      pause: 'start', action: { kind: 'resume' },
    })),
  };
  manifests['/incoming-parent.json'] = {
    ...manifests['/r3-parent.json'],
    visuals: [{ ...manifests['/r3-parent.json'].visuals[0], src: '/incoming.json' }],
  };

  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/player.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(playerJs); return; }
    if (u.pathname === '/slide.svg') { res.writeHead(200, { 'content-type': 'image/svg+xml' }); res.end(svgBuf); return; }
    if (u.pathname === '/short.wav') { res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(makeSilentWav(1.5, 8000)); return; }
    if (u.pathname === '/bed6s.wav') { res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(wavBuf); return; }
    if (manifests[u.pathname]) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(manifests[u.pathname])); return; }
    if (u.pathname.endsWith('/index.html')) {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(playerHtml.replace('./player.js', '/player.js'));
      return;
    }
    if (u.pathname.endsWith('/webvideo.json')) {
      const name = u.pathname.slice(1, -'/webvideo.json'.length);
      const m = manifests[`/${name}.json`];
      if (m) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(m)); return; }
    }
    res.writeHead(404); res.end('not found');
  });

  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  const cdp = await launchCdp(browserPath);

  try {
    // Drive the real player in exact 100 ms frames so the boundary is always
    // crossed in a single frame, regardless of the browser's refresh rate.
    const playFrames = async (path, count, resumes = 0) => {
      await cdp.navigate(base + '/' + path);
      return cdp.evalJs(`(async () => {
        const wait = async predicate => {
          const deadline = performance.now() + 4000;
          while (!predicate()) {
            if (performance.now() > deadline) throw new Error('Player did not become ready');
            await new Promise(resolve => setTimeout(resolve, 10));
          }
        };
        const get = selector => document.querySelector(selector);
        await wait(() => get('#wv-play-btn') && (!get('.wv-substage') || get('.wv-substage .wv-stage-group')));
        const starts = [];
        let stops = 0;
        const proto = AudioBufferSourceNode.prototype;
        const start = proto.start;
        const stop = proto.stop;
        proto.start = function(...args) { starts.push(args[1]); return start.apply(this, args); };
        proto.stop = function(...args) { stops++; return stop.apply(this, args); };
        // An already-started curve can survive cancellation in Chromium.
        const ends = new WeakMap();
        const overlaps = [];
        for (const method of ['setValueCurveAtTime', 'setTargetAtTime']) {
          const native = AudioParam.prototype[method];
          AudioParam.prototype[method] = function(...args) {
            if (args[1] < ends.get(this)) overlaps.push(method);
            if (method === 'setValueCurveAtTime') ends.set(this, args[1] + args[2]);
            return native.apply(this, args);
          };
        }
        const frames = new Map();
        let id = 0;
        window.requestAnimationFrame = fn => { frames.set(++id, fn); return id; };
        window.cancelAnimationFrame = key => frames.delete(key);
        const shareTime = () => {
          get('#wv-share-btn').click();
          const time = new URL(get('#wv-share-url').value).searchParams.get('t');
          get('#wv-share-btn').click();
          return Number(time);
        };
        const play = get('#wv-play-btn');
        play.click();
        await wait(() => frames.size > 0 && (get('#wv-music-btn').hidden || starts.length > 0));
        let ts = performance.now();
        const step = () => {
          ts += 100;
          const batch = [...frames.values()];
          frames.clear();
          for (const fn of batch) fn(ts);
        };
        for (let i = 0; i < ${count}; i++) step();
        const paused = play.getAttribute('aria-label') === 'Play';
        const time = shareTime();
        const button = get('[data-interaction-id] button');
        for (let i = 0; i < ${resumes}; i++) {
          if (i) step();
          if (play.getAttribute('aria-label') !== 'Play') throw new Error('Expected an interaction pause');
          get('[data-interaction-id] button').click();
        }
        return { paused, time, hasButton: !!button, starts, stops,
          overlaps, resumedAt: ${resumes} ? shareTime() : undefined };
      })()`);
    };

    const quick = await playFrames('quick-pauses/index.html?t=0.46&rate=1', 1, 2);
    assert.deepEqual(quick.overlaps, []);
    assert.deepEqual(quick.starts.map(t => Math.round(t * 1000)), [460, 500, 550]);

    const repeated = await playFrames('r1-parent/index.html?t=1.49&rate=4', 1, 1);
    assert.ok(repeated.paused);
    assert.equal(repeated.time, 1.499);
    assert.equal(repeated.resumedAt, 1.5, 'Resume must stay in the second occurrence');

    const adjacent = await playFrames('adjacent/index.html?t=0.46&rate=1', 1);
    assert.ok(adjacent.paused && adjacent.hasButton);
    assert.equal(adjacent.time, 0.51, 'The shared endpoint belongs to the incoming segment');

    const fast = await playFrames('fast/index.html?cut=pc&t=0.46&rate=1', 1);
    assert.ok(fast.paused && fast.hasButton, 'The 2x child must pause before the parent cut jumps');
    assert.equal(fast.time, 0.499, 'Share truncates the 499.5 ms parent timestamp');

    for (const path of ['incoming/index.html?cut=c', 'incoming-parent/index.html?panel=0']) {
      const incoming = await playFrames(path + '&t=0.46&rate=1', 1);
      assert.ok(incoming.paused && incoming.hasButton, path);
      assert.deepEqual(incoming.starts, [0.46], path);
      assert.equal(incoming.stops, 1, 'The non-looping source ended before the incoming pause');
    }

    const trimmed = await playFrames('trim/index.html?t=0.25&rate=1', 8);
    assert.deepEqual(trimmed.starts.map(t => Math.round(t * 1000)), [250, 650, 1250]);

    // #2: Forward trim discontinuity does not trigger excluded child pause at 1000ms
    await cdp.navigate(`${base}/r2-parent/index.html?t=0.25&rate=2`);
    const r2 = await cdp.evalJs(`(async () => {
      const wait = (fn, ms = 4000) => new Promise((res, rej) => { const s = Date.now(); const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 20); }; c(); });
      await wait(() => document.querySelector('#wv-play-btn'));
      await new Promise(r => setTimeout(r, 150));
      document.querySelector('#wv-play-btn').click();
      await new Promise(r => setTimeout(r, 400));
      const label = document.querySelector('#wv-play-btn').getAttribute('aria-label');
      document.querySelector('#wv-share-btn').click();
      return { label, share: document.querySelector('#wv-share-url').value };
    })()`);
    assert.equal(r2.label, 'Pause', `Expected playback to keep running past 500ms trim jump, got ${JSON.stringify(r2)}`);

    // #3: Nested music does not jump to 3.06s before child reading pause at 499ms is committed
    await cdp.navigate(`${base}/r3-parent/index.html?t=0.45`);
    const r3 = await cdp.evalJs(`(async () => {
      const wait = (fn, ms = 4000) => new Promise((res, rej) => { const s = Date.now(); const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 20); }; c(); });
      await wait(() => document.querySelector('#wv-play-btn'));
      await new Promise(r => setTimeout(r, 200));
      const starts = [];
      const origCreate = AudioContext.prototype.createBufferSource;
      AudioContext.prototype.createBufferSource = function() {
        const node = origCreate.call(this);
        const origStart = node.start.bind(node);
        node.start = (w, o, d) => { starts.push(o); return origStart(w, o, d); };
        return node;
      };
      document.querySelector('#wv-play-btn').click();
      await wait(() => document.querySelector('[data-interaction-id="c-end"]') && document.querySelector('#wv-play-btn')?.getAttribute('aria-label') === 'Play');
      await new Promise(r => setTimeout(r, 120));
      return { starts };
    })()`);
    assert.ok(r3.starts.length >= 1, 'Expected initial music start');
    assert.ok(r3.starts.every(o => o < 1.0), `Music must not restart at 3s+ before pause, got starts=${JSON.stringify(r3.starts)}`);

    // #4: Nested music does not repeatedly restart at 4x playback
    await cdp.navigate(`${base}/r4-parent/index.html?rate=4`);
    const r4 = await cdp.evalJs(`(async () => {
      const wait = (fn, ms = 4000) => new Promise((res, rej) => { const s = Date.now(); const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 20); }; c(); });
      await wait(() => document.querySelector('#wv-play-btn'));
      await new Promise(r => setTimeout(r, 200));
      const starts = [];
      const origCreate = AudioContext.prototype.createBufferSource;
      AudioContext.prototype.createBufferSource = function() {
        const node = origCreate.call(this);
        const origStart = node.start.bind(node);
        node.start = (w, o, d) => { starts.push(o); return origStart(w, o, d); };
        return node;
      };
      document.querySelector('#wv-play-btn').click();
      await new Promise(r => setTimeout(r, 450));
      return { starts };
    })()`);
    assert.equal(r4.starts.length, 1, `Expected 1 music start at 4x, got ${JSON.stringify(r4.starts)}`);

    // #5: Temporary gap does not include exclusive playback-segment endpoint (500ms)
    await cdp.navigate(`${base}/r5-parent/index.html?t=0.4&rate=2`);
    const r5 = await cdp.evalJs(`(async () => {
      const wait = (fn, ms = 4000) => new Promise((res, rej) => { const s = Date.now(); const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 20); }; c(); });
      await wait(() => document.querySelector('#wv-play-btn'));
      await new Promise(r => setTimeout(r, 150));
      document.querySelector('#wv-play-btn').click();
      await new Promise(r => setTimeout(r, 350));
      return { label: document.querySelector('#wv-play-btn').getAttribute('aria-label') };
    })()`);
    assert.equal(r5.label, 'Pause', `Expected playback not to pause at exclusive endpoint 500ms, got ${JSON.stringify(r5)}`);

    // #6: Dual parent+child cut jump preserves equal-power crossfade on resume
    await cdp.navigate(`${base}/r6-parent/index.html?cut=pc&t=0.45`);
    const r6 = await cdp.evalJs(`(async () => {
      const wait = (fn, ms = 4000) => new Promise((res, rej) => { const s = Date.now(); const c = () => { const v = fn(); if (v) return res(v); if (Date.now() - s > ms) return rej(new Error('timeout')); setTimeout(c, 20); }; c(); });
      await wait(() => document.querySelector('#wv-play-btn'));
      await new Promise(r => setTimeout(r, 200));
      const starts = [];
      let curves = 0;
      const origCreate = AudioContext.prototype.createBufferSource;
      const origCurve = AudioParam.prototype.setValueCurveAtTime;
      AudioParam.prototype.setValueCurveAtTime = function(...args) { curves++; return origCurve.apply(this, args); };
      AudioContext.prototype.createBufferSource = function() {
        const node = origCreate.call(this);
        const origStart = node.start.bind(node);
        node.start = (w, o, d) => { starts.push(o); return origStart(w, o, d); };
        return node;
      };
      document.querySelector('#wv-play-btn').click();
      await wait(() => document.querySelector('[data-interaction-id="p-res"] button') && document.querySelector('#wv-play-btn')?.getAttribute('aria-label') === 'Play');
      document.querySelector('[data-interaction-id="p-res"] button').click();
      await new Promise(r => setTimeout(r, 250));
      return { starts, curves };
    })()`);
    assert.ok(r6.curves >= 2, `Expected >=2 crossfade curves on dual-cut resume, got ${JSON.stringify(r6)}`);
    assert.ok(r6.starts.some(o => o >= 3.4 && o <= 3.7), `Expected resumed child music offset ~3.5s, got ${JSON.stringify(r6.starts)}`);
  } finally {
    await cdp.close();
    server.closeAllConnections?.();
    server.close();
  }
});
