import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { findBrowser, launchCdp } from './helpers/chromium.mjs';
import { button, chapter, cut, manifest, music } from './helpers/fixtures.mjs';
import { openPlayer } from './helpers/player.mjs';

const chromium = findBrowser();
const subvideo = options => ({
  id: 'child', kind: 'webvideo', src: 'child.json', start_ms: 0, end_ms: 6000, music: true, ...options,
});

describe('player', { skip: chromium ? false : 'Chromium unavailable', timeout: 60000 }, () => {
  let browser;
  before(async () => { browser = await launchCdp(chromium); });
  after(async () => { await browser?.close(); });

  test('embedded navigation reports source time while the scrubber shows cut time', async t => {
    const run = await openPlayer(t, browser, {
      video: manifest({
        duration_ms: 120000,
        chapters: [chapter('intro', 5250, 15250), chapter('demo', 60000, 90000)],
        cuts: [cut('intro', 'demo')],
      }),
      embed: 'cut="cut"',
    });
    const result = await run(async ({ host, get, until, share }) => {
      const initial = host.state.elapsedMs;
      host.seek(62000);
      await until(() => host.state.elapsedMs === 62000);
      const time = get('#wv-time').textContent;
      const aria = get('.wv-scrub').getAttribute('aria-valuetext');
      host.seek(25000);
      await until(() => host.state.elapsedMs === 60000);
      host.seek(5300);
      await until(() => host.state.elapsedMs === 5300);
      return { initial, time, aria, params: share() };
    });
    assert.equal(result.initial, 5250);
    assert.equal(result.time, '0:12 / 0:40');
    assert.equal(result.aria, '0:12 of 0:40');
    assert.equal(result.params.cut, 'cut');
    assert.equal(result.params.t, '5.3');
  });

  test('a cut pauses on the last included frame and resumes music at the incoming offset', async t => {
    const run = await openPlayer(t, browser, {
      video: manifest({
        duration_ms: 120000, cuts: [cut([5250, 15250], [60000, 90000])],
        interactions: [button('continue', 15000, 15250, undefined, 'end')],
        audio: [music({ duration_ms: 2000 })],
      }),
      audioSeconds: 2, query: 'cut=cut&t=15.2',
    });
    const result = await run(async ({ get, play, playing, advance, share, audio }) => {
      await play();
      advance();
      const hold = { playing: playing(), time: share().t, stops: audio.stops };
      get('[data-interaction-id="continue"] button').click();
      const resumed = { playing: playing(), time: get('#wv-time').textContent, offset: audio.starts.at(-1) };
      get('#wv-play-btn').click();
      return { hold, resumed, audio };
    });
    assert.deepEqual(result.hold, { playing: false, time: '15.249', stops: 0 });
    assert.deepEqual(result.resumed, { playing: true, time: '0:10 / 0:40', offset: 0 });
    assert.deepEqual(result.audio.curves, [0.15, 0.15]);
    assert.ok(result.audio.stops >= 2, 'Manual pause stops both sources during crossfade');
  });

  test('fast playback skips excluded pauses and Companion cues and holds the last included caption', async t => {
    const run = await openPlayer(t, browser, {
      video: manifest({
        cuts: [cut([0, 300], [302, 1000])],
        interactions: [button('excluded', 301, 302, undefined, 'start')],
        companion: { open: false, cues: [{ at_ms: 301, open: true }] },
        chapters: [chapter('One', 0, 1000), chapter('Two', 1000, 6000)],
        captions: [{ lang: 'en', label: 'English', default: true, cues: [
          { index: 1, start_ms: 0, end_ms: 1000, text: 'Included' },
          { index: 2, start_ms: 1000, end_ms: 6000, text: 'Excluded' },
        ] }],
      }),
      query: 'cut=cut&t=0.25&rate=4&captions=1&tab=chapters',
    });
    const result = await run(async ({ play, playing, advance, get }) => {
      await play();
      advance();
      const crossed = playing() && !get('#wv-workspace').classList.contains('panel-open');
      advance();
      return { crossed, playing: playing(), caption: get('#wv-captions').textContent.trim(),
        chapter: get('#wv-chapter-pill').textContent, disabled: get('[data-chapter-id="Two"] .wv-chapter-head').disabled };
    });
    assert.ok(result.crossed && !result.playing && result.disabled);
    assert.equal(result.caption, 'Included');
    assert.match(result.chapter, /One/);
  });

  test('reveal clears search and Return restores a consumed pause after a scene jump', async t => {
    const action = { kind: 'reveal', snippet: 'demo' };
    const run = await openPlayer(t, browser, {
      video: manifest({
        chapters: [chapter('chapter', 0, 6000, { snippets: [{ id: 'demo', kind: 'code', code: 'play()' }] })],
        interactions: [
          { id: 'choose', kind: 'choice', start_ms: 1000, end_ms: 2000, pause: 'start',
            choices: [{ id: 'inspect', label: 'Show code', action }] },
          button('revisit', 4000, 5000, action),
        ],
      }),
      embed: 'start="0.95" panel="0"',
    });
    const result = await run(async ({ play, advance, get, until, host, playing }) => {
      const input = get('.wv-search');
      input.value = 'unmatched';
      input.dispatchEvent(new Event('input'));
      await play();
      advance();
      await until(() => host.state.status === 'paused' && host.state.elapsedMs === 1000);
      get('[data-choice-id="inspect"]').click();
      await until(() => window.events.some(e => e.choiceId === 'inspect'));
      const card = get('[data-snippet-id="demo"].wv-reveal-highlight');
      const visible = get('#wv-workspace').classList.contains('panel-open') && input.value === '';
      const focused = card.ownerDocument.activeElement === card;
      const chips = [...card.querySelectorAll('.wv-scene-chip')];
      chips[1].click();
      await until(() => host.state.elapsedMs === 4000);
      get('.wv-reveal-return').click();
      await until(() => host.state.elapsedMs === 1000);
      await play();
      advance();
      return { visible, focused, playing: playing(), times: chips.map(el => Number(el.dataset.startMs)) };
    });
    assert.deepEqual(result, { visible: true, focused: true, playing: true, times: [1000, 4000] });
  });

  test('nested playback suppresses unusable reveal actions and forwards reachable choices', async t => {
    const reveal = { kind: 'reveal', tab: 'code' };
    const run = await openPlayer(t, browser, {
      video: manifest({ visuals: [subvideo({ cut: 'cut' })] }),
      child: manifest({
        chapters: [chapter('full', 0, 6000)], cuts: [cut([1500, 3000], [4000, 5000])],
        interactions: [
          button('hidden', 4050, 4300, reveal, 'start'),
          { id: 'choice', kind: 'choice', start_ms: 4000, end_ms: 5000, choices: [
            { id: 'hidden-code', label: 'Code', action: reveal },
            { id: 'jump', label: 'Jump', action: { kind: 'seek', chapter: 'full' } },
          ] },
        ],
      }),
      embed: 'start="1.5"',
    });
    const result = await run(async ({ play, advance, get, until, host, playing }) => {
      await play();
      advance();
      const skipped = playing() && !get('[data-interaction-id="hidden"], [data-choice-id="hidden-code"]');
      get('[data-choice-id="jump"]').click();
      await until(() => window.events.some(e => e.choiceId === 'jump'));
      await until(() => host.state.elapsedMs === 0);
      return skipped;
    });
    assert.ok(result);
  });

  test('rapid pause and resume never overlap gain automation on the same audio parameter', async t => {
    const run = await openPlayer(t, browser, {
      video: manifest({
        audio: [music()],
        interactions: [500, 550].map(ms => button('pause-' + ms, ms, ms + 200, undefined, 'start')),
      }),
      query: 't=0.46',
    });
    const result = await run(async ({ play, advance, get, playing, audio }) => {
      // A running curve can survive cancellation in Chromium.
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
      await play();
      for (const ms of [500, 550]) {
        advance();
        if (playing()) throw new Error('Missed pause at ' + ms);
        get('[data-interaction-id="pause-' + ms + '"] button').click();
      }
      advance();
      return { playing: playing(), overlaps, audio };
    });
    assert.ok(result.playing);
    assert.deepEqual(result.overlaps, []);
    assert.deepEqual(result.audio.starts, [0.46, 0.5, 0.55]);
    assert.equal(result.audio.curves.length, 4);
  });

  for (const [name, segments, start, pause, expected] of [
    ['repeated', [[0, 500], [1000, 1500]], 1.49, [200, 500, 'end'], 1.499],
    ['adjacent', [[0, 500], [500, 1000]], 0.46, [10, 200, 'start'], 0.51],
  ]) {
    test(name + ' segments map child pauses and Resume to the current occurrence', async t => {
      const run = await openPlayer(t, browser, {
        video: manifest({ visuals: [subvideo({ segments: segments.map(([start_ms, end_ms]) => ({ start_ms, end_ms })) })] }),
        child: manifest({ interactions: [button('hold', pause[0], pause[1], undefined, pause[2])] }),
        query: 't=' + start,
      });
      const result = await run(async ({ play, advance, playing, get, share }) => {
        await play();
        advance();
        const hold = { playing: playing(), time: Number(share().t) };
        get('[data-interaction-id="hold"] button').click();
        return { hold, resumed: Number(share().t), playing: playing() };
      });
      assert.deepEqual(result.hold, { playing: false, time: expected });
      assert.ok(result.playing);
      assert.equal(result.resumed, pause[2] === 'end' ? 1.5 : expected);
    });
  }

  test('a 2x child pauses at 499.5 ms before the parent jumps across a cut', async t => {
    const run = await openPlayer(t, browser, {
      video: manifest({
        visuals: [subvideo({ segments: [{ start_ms: 0, end_ms: 500, rate: 2 }] })],
        cuts: [cut([0, 500], [1000, 2500])],
      }),
      child: manifest({ interactions: [button('hold', 700, 1000, undefined, 'end')] }),
      query: 'cut=cut&t=0.46',
    });
    const result = await run(async ({ play, advance, playing, get, share }) => {
      await play();
      advance();
      return { playing: playing(), time: share().t, active: !!get('[data-interaction-id="hold"]') };
    });
    assert.deepEqual(result, { playing: false, time: '0.499', active: true });
  });

  test('child pauses inside skipped trims and at the excluded gap boundary stay inactive', async t => {
    const run = await openPlayer(t, browser, {
      video: manifest({ visuals: [subvideo({ cut: 'cut', segments: [
        { start_ms: 0, end_ms: 500 },
        { start_ms: 500, end_ms: 800, trim_start_ms: 1700 },
        { start_ms: 1400, end_ms: 2400, trim_start_ms: 2300 },
      ] })] }),
      child: manifest({
        cuts: [cut([0, 1500], [3000, 5000])],
        interactions: [1000, 3500].map(ms => button('skip-' + ms, ms, ms + 100, undefined, 'start')),
      }),
      query: 't=0.25',
    });
    const result = await run(async ({ play, advance, playing, share }) => {
      await play();
      advance(8);
      return { playing: playing(), time: share().t };
    });
    assert.deepEqual(result, { playing: true, time: '1.05' });
  });

  test('nested music crosses cuts only after the reading pause and resumes at master time', async t => {
    const run = await openPlayer(t, browser, {
      video: manifest({ visuals: [subvideo({ cut: 'cut' })], cuts: [cut([0, 500], [1000, 2500])] }),
      child: manifest({
        cuts: [cut([0, 500], [3000, 6000])], audio: [music()],
        interactions: [button('read', 200, 500, undefined, 'end')],
      }),
      query: 'cut=cut&t=0.46',
    });
    const result = await run(async ({ play, advance, playing, get, audio, share }) => {
      await play();
      advance();
      const hold = { time: share().t, stopped: audio.stops, playing: playing(), sources: audio.starts.length };
      get('[data-interaction-id="read"] button').click();
      return { hold, audio, visible: !get('#wv-music-btn').hidden };
    });
    assert.ok(result.visible);
    assert.deepEqual(result.hold, { time: '0.499', stopped: 0, playing: false, sources: 1 });
    assert.deepEqual(result.audio.starts, [0.46, 3.5]);
    assert.deepEqual(result.audio.curves, [0.15, 0.15]);
  });

  for (const nested of [false, true]) {
    test((nested ? 'nested' : 'root') + ' non-looping music ends before an incoming pause', async t => {
      const score = manifest({
        cuts: [cut([0, 500], [3000, 6000])],
        audio: [music({ duration_ms: 1500, loop: false })],
        interactions: [button('hold', 3000, 3900, undefined, 'start')],
      });
      const run = await openPlayer(t, browser, {
        video: nested ? manifest({ visuals: [subvideo({ cut: 'cut' })] }) : score,
        child: nested ? score : undefined, audioSeconds: 1.5,
        query: nested ? 't=0.46' : 'cut=cut&t=0.46',
      });
      const result = await run(async ({ play, advance, playing, get, audio }) => {
        await play();
        advance();
        return { paused: !playing() && !!get('[data-interaction-id="hold"]'), audio };
      });
      assert.ok(result.paused);
      assert.deepEqual(result.audio.starts, [0.46]);
      assert.equal(result.audio.stops, 1);
    });
  }

  test('4x playback restarts nested music only at actual trim changes', async t => {
    const run = await openPlayer(t, browser, {
      video: manifest({ visuals: [subvideo({ segments: [
        { start_ms: 0, end_ms: 500 },
        { start_ms: 500, end_ms: 1000, trim_start_ms: 600 },
        { start_ms: 1000, end_ms: 4000, trim_start_ms: 1200 },
      ] })] }),
      child: manifest({ audio: [music()] }),
      query: 't=0.25&rate=4',
    });
    const offsets = await run(async ({ play, advance, audio }) => {
      await play();
      advance(8);
      return audio.starts.map(t => Math.round(t * 1000));
    });
    assert.deepEqual(offsets, [250, 750, 1250]);
  });
});
