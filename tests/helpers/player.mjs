import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { waitFor } from './chromium.mjs';
import { makeSilentWav } from './fixtures.mjs';
import { startPlayCli } from './server.mjs';

// Each case gets its own origin, storage and real packaged player.
export async function openPlayer(t, browser, { video, child, query = '', embed, audioSeconds = 6 }) {
  const dir = mkdtempSync(join(tmpdir(), 'webvideo-player-'));
  const write = (name, data) => writeFileSync(join(dir, name), data);
  let cli, tab;
  const errors = [];
  t.after(async () => {
    try {
      if (tab) await browser.send('Target.disposeBrowserContext', { browserContextId: tab.browserContextId });
    } finally {
      await cli?.stop();
      rmSync(dir, { recursive: true, force: true });
      assert.deepEqual(errors, [], 'Browser or HTTP failures');
    }
  });
  write('webvideo.json', JSON.stringify(video));
  if (child) write('child.json', JSON.stringify(child));
  write('slide.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"/>');
  if (video.audio || child?.audio) write('bed.wav', makeSilentWav(audioSeconds));
  if (embed !== undefined) {
    write('host.html', `<!doctype html><script type="module" src="/embed.js"></script>
      <webvideo-player src="/webvideo.json" ${embed} style="width:960px;height:540px"></webvideo-player>
      <script>
        window.events = [];
        for (const name of ['ready', 'state', 'interaction', 'ended', 'error']) {
          document.querySelector('webvideo-player').addEventListener('webvideo:' + name,
            event => events.push({ name, ...event.detail }));
        }
      </script>`);
  }
  cli = await startPlayCli(dir);
  tab = await browser.openTab(cli.url + (embed === undefined ? '?' + query : 'host.html'), errors);
  const evaluate = expression => browser.evaluate(tab.sessionId, expression);
  await waitFor(() => evaluate(embed === undefined
    ? "!!document.querySelector('#wv-play-btn')"
    : "window.events?.some(event => event.name === 'ready')"));
  await evaluate(`(${setupPlayer})(${Boolean(child)})`);
  return scenario => browser.evaluate(tab.sessionId, `(${scenario})(window.controls)`, true);
}

// Runs in Chromium. Advance only the player window's animation frames. Network,
// audio decoding and host messages use readiness signals on the real clock.
async function setupPlayer(hasChild) {
  const host = document.querySelector('webvideo-player');
  const win = host?.shadowRoot.querySelector('iframe').contentWindow ?? window;
  const get = selector => win.document.querySelector(selector);
  async function until(condition) {
    const deadline = performance.now() + 5000;
    while (!condition()) {
      if (performance.now() > deadline) throw new Error('Timed out waiting for ' + condition);
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  }
  if (hasChild) await until(() => get('.wv-substage .wv-stage-group'));

  const audio = { starts: [], stops: 0, curves: [] };
  const source = win.AudioBufferSourceNode.prototype;
  const { start, stop } = source;
  source.start = function(...args) { audio.starts.push(args[1]); return start.apply(this, args); };
  source.stop = function(...args) { audio.stops++; return stop.apply(this, args); };
  const param = win.AudioParam.prototype;
  const curve = param.setValueCurveAtTime;
  param.setValueCurveAtTime = function(...args) {
    const result = curve.apply(this, args);
    audio.curves.push(args[2]);
    return result;
  };

  const frames = new Map();
  let id = 0;
  let clock;
  win.requestAnimationFrame = fn => { frames.set(++id, fn); return id; };
  win.cancelAnimationFrame = key => frames.delete(key);
  const playing = () => get('#wv-play-btn').getAttribute('aria-label') === 'Pause';
  async function play() {
    get('#wv-play-btn').click();
    await until(() => frames.size && (get('#wv-music-btn').hidden || audio.starts.length));
    clock = win.performance.now();
  }
  function advance(count = 1) {
    if (clock === undefined) clock = win.performance.now();
    for (let i = 0; i < count; i++) {
      clock += 100;
      const batch = [...frames.values()];
      frames.clear();
      for (const fn of batch) fn(clock);
    }
  }
  function share() {
    get('#wv-share-btn').click();
    const params = new URL(get('#wv-share-url').value).searchParams;
    get('#wv-share-btn').click();
    return Object.fromEntries(params);
  }
  window.controls = { host, get, until, play, advance, playing, share, audio };
}
