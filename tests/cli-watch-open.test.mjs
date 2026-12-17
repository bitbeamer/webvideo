import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  buildBrowserOpenCommand,
  resolveBrowserOpenUrl,
  shouldAutoOpen,
} from '../dist/opener.js';
import { runPlayCli } from '../dist/play.js';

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

async function launchCdp(browserPath) {
  const userDataDir = mkdtempSync(join(tmpdir(), 'wv-watch-cdp-'));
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
    '--mute-audio',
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
  async function close() {
    for (const { timer, reject } of pending.values()) { clearTimeout(timer); reject(new Error('CDP closed')); }
    pending.clear();
    try { ws?.close(); } catch {}
    if (proc.exitCode === null && proc.signalCode === null) {
      killGroup('SIGTERM');
      await new Promise(r => {
        const t = setTimeout(() => { killGroup('SIGKILL'); r(); }, 2000);
        t.unref();
        proc.once('exit', () => { clearTimeout(t); r(); });
      });
    }
    killGroup('SIGKILL');
    try { rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch {}
  }

  const wsUrl = await new Promise((resolveUrl, rejectUrl) => {
    let stderr = '';
    const timer = setTimeout(() => rejectUrl(new Error(`Chromium CDP timeout: ${stderr}`)), 30000);
    timer.unref();
    proc.stderr.on('data', chunk => {
      stderr += chunk.toString('utf8');
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) { clearTimeout(timer); resolveUrl(m[1]); }
    });
    proc.once('exit', code => { clearTimeout(timer); rejectUrl(new Error(`Chromium exited (${code})`)); });
  });

  ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  let nextId = 1;
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { timer, resolve: res, reject: rej } = pending.get(msg.id);
      clearTimeout(timer);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
      else res(msg.result);
    }
  });
  function send(method, params = {}, sessionId, timeoutMs = 15000) {
    const id = nextId++;
    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
    return new Promise((res, rej) => {
      const timer = setTimeout(() => { pending.delete(id); rej(new Error(`CDP ${method} timeout`)); }, timeoutMs);
      timer.unref();
      pending.set(id, { timer, resolve: res, reject: rej });
      ws.send(JSON.stringify(payload));
    });
  }
  return { send, close };
}

async function waitFor(fn, timeoutMs = 8000, intervalMs = 60) {
  const deadline = Date.now() + timeoutMs;
  let lastErr;
  while (Date.now() < deadline) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) {
      lastErr = e;
    }
    await new Promise(r => setTimeout(r, intervalMs));
  }
  throw lastErr ?? new Error(`waitFor timed out after ${timeoutMs}ms`);
}

test('#67: shouldAutoOpen, resolveBrowserOpenUrl, and buildBrowserOpenCommand handle platforms, environments, wildcards, and queries', () => {
  // Desktop interactive defaults
  assert.equal(shouldAutoOpen({ platform: 'darwin', stdoutIsTTY: true, env: {} }), true);
  assert.equal(shouldAutoOpen({ platform: 'win32', stdoutIsTTY: true, env: {} }), true);
  assert.equal(shouldAutoOpen({ platform: 'linux', stdoutIsTTY: true, env: { DISPLAY: ':0' } }), true);
  assert.equal(shouldAutoOpen({ platform: 'linux', stdoutIsTTY: true, env: { WAYLAND_DISPLAY: 'wayland-0' } }), true);

  // Suppressed in non-TTY, CI, SSH, and headless Linux
  assert.equal(shouldAutoOpen({ platform: 'darwin', stdoutIsTTY: false, env: {} }), false);
  assert.equal(shouldAutoOpen({ platform: 'darwin', stdoutIsTTY: true, env: { CI: 'true' } }), false);
  assert.equal(shouldAutoOpen({ platform: 'darwin', stdoutIsTTY: true, env: { GITHUB_ACTIONS: 'true' } }), false);
  assert.equal(shouldAutoOpen({ platform: 'linux', stdoutIsTTY: true, env: { DISPLAY: ':0', SSH_CONNECTION: '1.2.3.4 1 2 3' } }), false);
  assert.equal(shouldAutoOpen({ platform: 'linux', stdoutIsTTY: true, env: {} }), false);

  // Explicit overrides & conflict rejection
  assert.equal(shouldAutoOpen({ open: true, platform: 'linux', stdoutIsTTY: false, env: { CI: 'true' } }), true);
  assert.equal(shouldAutoOpen({ noOpen: true, platform: 'darwin', stdoutIsTTY: true, env: {} }), false);
  assert.throws(() => shouldAutoOpen({ open: true, noOpen: true }), /Cannot combine --open and --no-open/);

  // Wildcard host resolution preserving port & encoded query
  assert.deepEqual(
    resolveBrowserOpenUrl('http://0.0.0.0:4173/?t=12&q=a%20b'),
    { openUrl: 'http://127.0.0.1:4173/?t=12&q=a%20b', isWildcard: true },
  );
  assert.deepEqual(
    resolveBrowserOpenUrl('http://[::]:8080/?panel=1'),
    { openUrl: 'http://[::1]:8080/?panel=1', isWildcard: true },
  );
  assert.deepEqual(
    resolveBrowserOpenUrl('http://127.0.0.1:9000/'),
    { openUrl: 'http://127.0.0.1:9000/', isWildcard: false },
  );

  // Cross-platform command construction without shell interpolation
  assert.deepEqual(
    buildBrowserOpenCommand('http://127.0.0.1:4173/?a=1&b=2', 'darwin'),
    { command: 'open', args: ['http://127.0.0.1:4173/?a=1&b=2'] },
  );
  assert.deepEqual(
    buildBrowserOpenCommand('http://127.0.0.1:4173/?a=1&b=2', 'win32'),
    { command: 'rundll32.exe', args: ['url.dll,FileProtocolHandler', 'http://127.0.0.1:4173/?a=1&b=2'] },
  );
  assert.deepEqual(
    buildBrowserOpenCommand('http://127.0.0.1:4173/?a=1&b=2', 'linux'),
    { command: 'xdg-open', args: ['http://127.0.0.1:4173/?a=1&b=2'] },
  );
  assert.throws(() => buildBrowserOpenCommand('file:///etc/passwd', 'linux'), /non-HTTP/);
});

test('#67: runPlayCli opens once after listening, honors flags/wildcards/queries, handles opener failure, and skips opener on errors', async () => {
  const playerJs = readFileSync(resolve('packages/player/player.js'), 'utf8');
  const embedJs = readFileSync(resolve('packages/player/embed.js'), 'utf8');
  const loadScripts = () => ({ player: playerJs, embed: embedJs });
  const basicDir = resolve('examples/basic');

  // 1. Help, invalid inputs, conflicting flags, and remote --watch must NEVER invoke opener
  {
    const opened = [];
    const logs = [];
    const deps = {
      platform: 'darwin',
      stdoutIsTTY: true,
      env: {},
      log: l => logs.push(l),
      warn: () => {},
      openBrowser: async u => { opened.push(u); return { opened: true }; },
      loadScripts,
    };
    await runPlayCli(['--help'], deps);
    assert.match(logs[0], /--watch/);
    assert.match(logs[0], /--no-open/);
    await assert.rejects(() => runPlayCli([basicDir, '--open', '--no-open'], deps), /Cannot combine/);
    await assert.rejects(() => runPlayCli([basicDir, '--port', '99999'], deps), /--port must be/);
    await assert.rejects(() => runPlayCli(['/nonexistent-webvideo-dir'], deps), /No webvideo\.json/);
    await assert.rejects(() => runPlayCli(['https://example.com/v/webvideo.json', '--watch'], deps), /--watch only supports local/);
    assert.equal(opened.length, 0);
  }

  // 2. Wildcard host opens loopback URL and retains LAN info; dynamic port used
  {
    const opened = [];
    const logs = [];
    const ac = new AbortController();
    const runPromise = runPlayCli([basicDir, '--host', '0.0.0.0', '--port', '0'], {
      platform: 'darwin',
      stdoutIsTTY: true,
      env: {},
      log: l => {
        logs.push(l);
        setTimeout(() => ac.abort(), 50);
      },
      warn: () => {},
      openBrowser: async u => { opened.push(u); return { opened: true }; },
      loadScripts,
      signal: ac.signal,
    });
    await runPromise;
    assert.equal(opened.length, 1);
    assert.match(opened[0], /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.match(logs[0], /0\.0\.0\.0:\d+\//);
    assert.match(logs[0], /127\.0\.0\.1:\d+\//);
  }

  // 3. --no-open suppresses opener; failed opener warns nonfatally and keeps serving
  {
    const opened = [];
    const warns = [];
    const ac = new AbortController();
    await runPlayCli([basicDir, '--no-open'], {
      platform: 'darwin',
      stdoutIsTTY: true,
      env: {},
      log: () => setTimeout(() => ac.abort(), 30),
      warn: w => warns.push(w),
      openBrowser: async u => { opened.push(u); return { opened: true }; },
      loadScripts,
      signal: ac.signal,
    });
    assert.equal(opened.length, 0);

    const ac2 = new AbortController();
    let servedUrl = '';
    const p2 = runPlayCli([basicDir, '--open'], {
      platform: 'linux',
      stdoutIsTTY: false,
      env: { CI: 'true' },
      log: line => {
        const m = line.match(/http:\/\/127\.0\.0\.1:\d+\//);
        if (m) servedUrl = m[0];
      },
      warn: w => warns.push(w),
      openBrowser: async u => {
        opened.push(u);
        return { opened: false, reason: 'xdg-open not found' };
      },
      loadScripts,
      signal: ac2.signal,
    });
    await waitFor(() => Boolean(servedUrl));
    // Verify server is still serving after opener failure AND has no watch traffic
    const htmlRes = await fetch(servedUrl);
    assert.equal(htmlRes.status, 200);
    const htmlText = await htmlRes.text();
    assert.doesNotMatch(htmlText, /__webvideo_watch|EventSource/);
    const watchRes = await fetch(`${servedUrl}__webvideo_watch`);
    assert.equal(watchRes.status, 404);
    await waitFor(() => warns.some(w => w.includes('xdg-open not found')));
    ac2.abort();
    await p2;
    assert.equal(opened.length, 1);
  }

  // 4. Remote URL preserves encoded query parameters & failed bind never calls opener
  {
    const blocker = createServer((_req, res) => { res.end('ok'); });
    const blockedPort = await new Promise(r => blocker.listen(0, '127.0.0.1', () => r(blocker.address().port)));
    const opened = [];
    try {
      await assert.rejects(() => runPlayCli([basicDir, '--port', String(blockedPort), '--open'], {
        platform: 'darwin',
        stdoutIsTTY: true,
        env: {},
        log: () => {},
        warn: () => {},
        openBrowser: async u => { opened.push(u); return { opened: true }; },
        loadScripts,
      }));
      assert.equal(opened.length, 0, 'Failed bind must never invoke opener');
    } finally {
      blocker.close();
    }

    const remoteManifest = readFileSync(join(basicDir, 'webvideo.json'), 'utf8');
    const remoteServer = createServer((req, res) => {
      if (req.url?.startsWith('/v/webvideo.json')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(remoteManifest);
      } else {
        res.writeHead(404); res.end('not found');
      }
    });
    const remotePort = await new Promise(r => remoteServer.listen(0, '127.0.0.1', () => r(remoteServer.address().port)));
    const ac = new AbortController();
    try {
      await runPlayCli([`http://127.0.0.1:${remotePort}/v/webvideo.json?t=3&panel=1&q=hello%20world`, '--open'], {
        platform: 'darwin',
        stdoutIsTTY: true,
        env: {},
        log: () => setTimeout(() => ac.abort(), 50),
        warn: () => {},
        openBrowser: async u => { opened.push(u); return { opened: true }; },
        loadScripts,
        signal: ac.signal,
      });
      assert.equal(opened.length, 1);
      assert.match(opened[0], /\?t=3&panel=1&q=hello%20world$/);
    } finally {
      remoteServer.close();
    }
  }
});

test('#66: --watch hot reloads paused/playing edits, same-path assets, shorter timelines, invalid saves + repair, and shuts down cleanly', { timeout: 60000 }, async t => {
  const browserPath = findBrowser();
  if (!browserPath) {
    t.skip('No local Chromium binary available');
    return;
  }

  const playerJs = readFileSync(resolve('packages/player/player.js'), 'utf8');
  const embedJs = readFileSync(resolve('packages/player/embed.js'), 'utf8');
  const workDir = mkdtempSync(join(tmpdir(), 'wv-watch-fixture-'));
  mkdirSync(join(workDir, 'assets'), { recursive: true });
  mkdirSync(join(workDir, 'views'), { recursive: true });

  const makeManifest = ({ title, durationMs, bgX }) => JSON.stringify({
    version: 1,
    title,
    viewport: { width: 1280, height: 720 },
    duration_ms: durationMs,
    chapters: [
      { id: 'c1', index: 1, title, start_ms: 0, end_ms: durationMs, transcript: [], snippets: [], links: [] },
    ],
    visuals: [
      {
        id: 'bg',
        kind: 'svg',
        src: 'assets/bg.svg',
        start_ms: 0,
        end_ms: durationMs,
        box: { x: bgX, y: 0, width: 0.8, height: 1 },
      },
      {
        id: 'html1',
        kind: 'html',
        src: 'views/view.html',
        view: 'main',
        start_ms: 0,
        end_ms: durationMs,
      },
    ],
  }, null, 2);

  writeFileSync(join(workDir, 'assets/bg.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#1e293b"/></svg>');
  writeFileSync(join(workDir, 'views/view.html'), '<!doctype html><body><div id="v">v1</div><script>window.parent.postMessage({type:"webvideo:applied",view:"main",step:0},"*");</script></body>');
  writeFileSync(join(workDir, 'webvideo.json'), makeManifest({ title: 'Rev 1', durationMs: 6000, bgX: 0.05 }));

  const ac = new AbortController();
  const opened = [];
  let previewUrl = '';
  const serverPromise = runPlayCli([workDir, '--watch', '--no-open'], {
    log: line => {
      const m = line.match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (m) previewUrl = m[0];
    },
    warn: () => {},
    openBrowser: async u => { opened.push(u); return { opened: true }; },
    loadScripts: () => ({ player: playerJs, embed: embedJs }),
    signal: ac.signal,
  });

  let cdp;
  try {
    await waitFor(() => Boolean(previewUrl));
    cdp = await launchCdp(browserPath);
    const { browserContextId } = await cdp.send('Target.createBrowserContext');
    const { targetId } = await cdp.send('Target.createTarget', { url: `${previewUrl}?t=4`, browserContextId });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Runtime.enable', {}, sessionId);

    const evalIn = async expr => {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };

    await waitFor(() => evalIn(`document.getElementById('wv-chapter-pill')?.textContent?.includes('Rev 1')`));
    const initialLeft = await evalIn(`document.querySelector('#wv-stage-group .wv-layer img')?.closest('.wv-layer')?.style.left`);
    const initialTime = await evalIn(`document.getElementById('wv-time')?.textContent`);
    assert.match(initialTime, /^0:04 \/ 0:06/);

    // 1. Paused edit: change manifest + same-path SVG + HTML view; preserves t=4s and paused state
    writeFileSync(join(workDir, 'assets/bg.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#065f46"/></svg>');
    writeFileSync(join(workDir, 'views/view.html'), '<!doctype html><body><div id="v">v2</div><script>window.parent.postMessage({type:"webvideo:applied",view:"main",step:0},"*");</script></body>');
    writeFileSync(join(workDir, 'webvideo.json'), makeManifest({ title: 'Rev 2', durationMs: 6000, bgX: 0.2 }));

    await waitFor(() => evalIn(`document.getElementById('wv-chapter-pill')?.textContent?.includes('Rev 2')`));
    const rev2Left = await evalIn(`document.querySelector('#wv-stage-group .wv-layer img')?.closest('.wv-layer')?.style.left`);
    const rev2Time = await evalIn(`document.getElementById('wv-time')?.textContent`);
    assert.notEqual(rev2Left, initialLeft);
    assert.match(rev2Time, /^0:04 \/ 0:06/);
    assert.equal(await evalIn(`document.getElementById('wv-play-btn').classList.contains('alt')`), false, 'Must remain paused');

    // 2. Invalid/incomplete save keeps last working preview and shows actionable error banner
    writeFileSync(join(workDir, 'webvideo.json'), '{ "version": 1, broken');
    await waitFor(() => evalIn(`(() => { const el = document.getElementById('wv-watch-error'); return Boolean(el && !el.hidden && el.textContent.includes('Invalid JSON')); })()`));
    assert.match(await evalIn(`document.getElementById('wv-chapter-pill').textContent`), /Rev 2/, 'Last working preview stays active');

    // 3. Repair with a shorter timeline (3s): error clears (both hidden & display:none) and master time clamps from 4s to 3s
    writeFileSync(join(workDir, 'webvideo.json'), makeManifest({ title: 'Rev 3 Short', durationMs: 3000, bgX: 0.1 }));
    await waitFor(() => evalIn(`document.getElementById('wv-chapter-pill')?.textContent?.includes('Rev 3 Short')`));
    await waitFor(() => evalIn(`(() => { const el = document.getElementById('wv-watch-error'); return Boolean(el && el.hidden && getComputedStyle(el).display === 'none'); })()`));
    assert.match(await evalIn(`document.getElementById('wv-time').textContent`), /^0:03 \/ 0:03/);

    // 4. Playing edit: seek to 0, start playback, edit manifest -> stays playing with single clock
    await evalIn(`document.getElementById('wv-play-btn').click()`);
    await waitFor(() => evalIn(`document.getElementById('wv-play-btn').classList.contains('alt')`));
    writeFileSync(join(workDir, 'webvideo.json'), makeManifest({ title: 'Rev 4 Playing', durationMs: 8000, bgX: 0.15 }));
    await waitFor(() => evalIn(`document.getElementById('wv-chapter-pill')?.textContent?.includes('Rev 4 Playing')`));
    assert.equal(await evalIn(`document.getElementById('wv-play-btn').classList.contains('alt')`), true, 'Must stay playing after reload');
    assert.equal(await evalIn(`document.querySelectorAll('#wv-stage-group iframe').length`), 1, 'No duplicate iframes');
    assert.equal(opened.length, 0, 'Watch reloads must never open additional tabs');

    await cdp.send('Target.disposeBrowserContext', { browserContextId });
  } finally {
    await cdp?.close();
    ac.abort();
    await serverPromise;
    rmSync(workDir, { recursive: true, force: true });
  }
});
