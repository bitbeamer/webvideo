import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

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
  const userDataDir = mkdtempSync(join(tmpdir(), 'wv-isolation-'));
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

  function killBrowserGroup(signal) {
    if (proc.pid) {
      try { process.kill(-proc.pid, signal); return; } catch {}
    }
    try { proc.kill(signal); } catch {}
  }

  let ws;
  const pending = new Map();
  function rejectAllPending(reason) {
    for (const { timer, reject: rej } of pending.values()) {
      clearTimeout(timer);
      rej(reason);
    }
    pending.clear();
  }

  async function cleanup() {
    rejectAllPending(new Error('CDP session closed'));
    try { ws?.close(); } catch {}
    if (proc.exitCode === null && proc.signalCode === null) {
      killBrowserGroup('SIGTERM');
      await new Promise(resolveExit => {
        const killTimer = setTimeout(() => {
          if (proc.exitCode === null && proc.signalCode === null) {
            killBrowserGroup('SIGKILL');
          }
          resolveExit();
        }, 2000);
        killTimer.unref();
        proc.once('exit', () => {
          clearTimeout(killTimer);
          resolveExit();
        });
      });
    }
    killBrowserGroup('SIGKILL');
    proc.stdout?.destroy();
    proc.stderr?.destroy();
    proc.unref();
    try {
      rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore transient ENOTEMPTY/EBUSY from exiting browser helper processes
    }
  }

  try {
    const wsUrl = await new Promise((resolveUrl, rejectUrl) => {
      let stderr = '';
      const timer = setTimeout(() => rejectUrl(new Error(`Timed out waiting for Chromium CDP: ${stderr}`)), 30000);
      timer.unref();
      proc.stderr.on('data', chunk => {
        stderr += chunk.toString('utf8');
        const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match) {
          clearTimeout(timer);
          resolveUrl(match[1]);
        }
      });
      proc.once('error', err => {
        clearTimeout(timer);
        rejectUrl(err);
      });
      proc.once('exit', code => {
        clearTimeout(timer);
        rejectUrl(new Error(`Chromium exited early (${code}): ${stderr}`));
      });
    });

    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      const timer = setTimeout(() => rej(new Error('Timed out opening Chromium CDP WebSocket')), 10000);
      timer.unref();
      ws.addEventListener('open', () => { clearTimeout(timer); res(); }, { once: true });
      ws.addEventListener('error', err => { clearTimeout(timer); rej(err); }, { once: true });
    });
  } catch (err) {
    await cleanup();
    throw err;
  }

  let nextId = 1;
  ws.addEventListener('close', () => rejectAllPending(new Error('Chromium CDP WebSocket closed')));
  ws.addEventListener('error', () => rejectAllPending(new Error('Chromium CDP WebSocket error')));
  proc.once('exit', code => rejectAllPending(new Error(`Chromium exited (${code})`)));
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

  function send(method, params = {}, sessionId, timeoutMs = 10000) {
    if (ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP WebSocket not open for ${method}`));
    }
    const id = nextId++;
    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        rej(new Error(`CDP ${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      timer.unref();
      pending.set(id, { timer, resolve: res, reject: rej });
      ws.send(JSON.stringify(payload));
    });
  }

  await send('Target.setDiscoverTargets', { discover: true });

  return { send, close: cleanup };
}

async function waitFor(fn, timeoutMs = 8000, intervalMs = 80) {
  const deadline = Date.now() + timeoutMs;
  let lastErr;
  while (Date.now() < deadline) {
    try {
      const val = await fn();
      if (val) return val;
    } catch (err) {
      lastErr = err;
    }
    await new Promise(r => setTimeout(r, intervalMs));
  }
  throw lastErr ?? new Error(`Timed out after ${timeoutMs}ms`);
}

const pubViewHtml = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Publisher View</title>
<body>
  <div id="status">init</div>
  <form id="pub-form" action="/api/form-submit" method="get" target="form-sink">
    <input id="pub-input" name="q" value="hello">
    <button id="pub-submit" type="submit">Submit</button>
  </form>
  <iframe name="form-sink" id="form-sink" style="width:1px;height:1px;border:0"></iframe>
  <button id="pub-btn" type="button">Click</button>
  <script>
    window.__probe = {
      instanceId: Math.random().toString(36).slice(2),
      viewOrigin: window.location.origin,
      stepsReceived: 0,
      viewsSeen: [],
      buttonClicks: 0,
      formSubmitEventFired: false,
      formSinkLoaded: false,
      hashNavigated: false,
      checkIsolation(forbiddenOrigins) {
        let parentDocBlocked = false;
        let topDocBlocked = false;
        let parentStorageBlocked = false;
        try { void window.parent.document.title; } catch { parentDocBlocked = true; }
        try { void window.top.document.title; } catch { topDocBlocked = true; }
        try { void window.parent.localStorage.getItem('host_secret'); } catch { parentStorageBlocked = true; }
        const cookieHasHostSecret = document.cookie.includes('host_secret');
        let localStorageHasHostSecret = false;
        try {
          localStorageHasHostSecret = Boolean(
            localStorage.getItem('host_secret') || localStorage.getItem('player_secret')
          );
        } catch {}
        return Promise.all([
          fetch('/api/ping').then(r => r.ok).catch(() => false),
          ...forbiddenOrigins.map(origin =>
            fetch(origin + '/secret').then(() => false).catch(() => true)
          ),
        ]).then(([publisherApiOk, ...blockedList]) => ({
          instanceId: this.instanceId,
          viewOrigin: window.location.origin,
          stepsReceived: this.stepsReceived,
          viewsSeen: [...this.viewsSeen],
          buttonClicks: this.buttonClicks,
          formSubmitEventFired: this.formSubmitEventFired,
          formSinkLoaded: this.formSinkLoaded,
          hashNavigated: this.hashNavigated,
          parentDocBlocked,
          topDocBlocked,
          parentStorageBlocked,
          cookieHasHostSecret,
          localStorageHasHostSecret,
          publisherApiOk,
          allHostFetchesBlocked: blockedList.every(Boolean),
        }));
      },
    };

    document.getElementById('pub-btn').addEventListener('click', () => {
      window.__probe.buttonClicks++;
    });
    document.getElementById('pub-form').addEventListener('submit', () => {
      window.__probe.formSubmitEventFired = true;
    });
    document.getElementById('form-sink').addEventListener('load', () => {
      try {
        if (document.getElementById('form-sink').contentDocument?.getElementById('submitted')) {
          window.__probe.formSinkLoaded = true;
        }
      } catch {}
    });
    window.addEventListener('hashchange', () => {
      window.__probe.hashNavigated = true;
    });
    window.addEventListener('message', (ev) => {
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'webvideo:step') {
        window.__probe.stepsReceived++;
        if (msg.view && window.__probe.viewsSeen[window.__probe.viewsSeen.length - 1] !== msg.view) {
          window.__probe.viewsSeen.push(msg.view);
        }
      }
    });
    window.parent.postMessage({ type: 'webvideo:applied', view: 'v1', step: 0 }, '*');
  </script>
</body>
</html>`;

const pubManifest = {
  version: 1,
  title: 'Benign Isolation Fixture',
  viewport: { width: 1280, height: 720 },
  duration_ms: 4000,
  visuals: [
    { id: 'v1', kind: 'html', src: 'views/app/index.html', view: 'v1', start_ms: 0, end_ms: 2000 },
    { id: 'v2', kind: 'html', src: 'views/app/index.html', view: 'v2', start_ms: 2000, end_ms: 4000 },
  ],
};

test('#48: third-party HTML keeps publisher origin isolation and normal interactions across load, seek, reuse, navigation, and replay', { timeout: 60000 }, async t => {
  const browserPath = findBrowser();
  if (!browserPath) {
    t.skip('No local Chromium/Chrome binary available');
    return;
  }

  const playerJs = readFileSync(resolve('packages/player/player.js'), 'utf8');
  const embedJs = readFileSync(resolve('packages/player/embed.js'), 'utf8');
  const indexHtml = readFileSync(resolve('packages/player/index.html'), 'utf8');

  const pubServer = createServer((req, res) => {
    const url = new URL(req.url, 'http://publisher.localhost');
    const cors = { 'Access-Control-Allow-Origin': '*' };
    if (url.pathname === '/webvideo.json') {
      res.writeHead(200, { 'Content-Type': 'application/json', ...cors });
      res.end(JSON.stringify(pubManifest));
      return;
    }
    if (url.pathname === '/redirect-child/webvideo.json') {
      res.writeHead(302, { Location: `http://pub-b.localhost:${pubBPort}/child/webvideo.json`, ...cors });
      res.end();
      return;
    }
    if (url.pathname === '/views/app/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(pubViewHtml);
      return;
    }
    if (url.pathname === '/api/ping') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (url.pathname === '/api/form-submit') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><div id="submitted">ok</div>');
      return;
    }
    res.writeHead(404); res.end('not found');
  });

  const playerServer = createServer((req, res) => {
    const url = new URL(req.url, 'http://player.localhost');
    if (url.pathname === '/index.html' || url.pathname === '/') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Set-Cookie': 'host_secret=player_cookie_val; Path=/',
      });
      res.end(indexHtml);
      return;
    }
    if (url.pathname === '/plain-embed.html') {
      const target = url.searchParams.get('target');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Set-Cookie': 'host_secret=player_cookie_val; Path=/',
      });
      res.end(`<!doctype html><title>Plain Embed</title><iframe id="f" src="${target}" style="width:600px;height:400px"></iframe>`);
      return;
    }
    if (url.pathname === '/player.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      res.end(playerJs);
      return;
    }
    if (url.pathname === '/embed.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(embedJs);
      return;
    }
    if (url.pathname === '/secret') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('TOP_SECRET_PLAYER_DATA');
      return;
    }
    res.writeHead(404); res.end('not found');
  });

  let pubPort, playerPort, hostPort;
  const hostServer = createServer((req, res) => {
    const url = new URL(req.url, 'http://host.localhost');
    if (url.pathname === '/embed-test.html') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Set-Cookie': 'host_secret=host_cookie_val; Path=/',
      });
      res.end(`<!doctype html>
<title>Host App</title>
<script type="module" src="http://player.localhost:${playerPort}/embed.js"></script>
<webvideo-player id="wv" player-src="http://player.localhost:${playerPort}/index.html" src="http://publisher.localhost:${pubPort}/webvideo.json"></webvideo-player>`);
      return;
    }
    if (url.pathname === '/secret') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('TOP_SECRET_HOST_DATA');
      return;
    }
    res.writeHead(404); res.end('not found');
  });

  let cdp;
  try {
    pubPort = await listen(pubServer);
    playerPort = await listen(playerServer);
    hostPort = await listen(hostServer);

    const pubOrigin = `http://publisher.localhost:${pubPort}`;
    const playerOrigin = `http://player.localhost:${playerPort}`;
    const hostOrigin = `http://host.localhost:${hostPort}`;

    cdp = await launchCdp(browserPath);

    async function openIsolatedTab(url) {
      const { browserContextId } = await cdp.send('Target.createBrowserContext');
      const { targetId } = await cdp.send('Target.createTarget', { url, browserContextId });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      await cdp.send('Page.enable', {}, sessionId);
      await cdp.send('Runtime.enable', {}, sessionId);
      return { browserContextId, targetId, sessionId };
    }

    async function evalInSession(sessionId, expression) {
      const res = await cdp.send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      }, sessionId);
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text);
      }
      return res.result.value;
    }

    async function attachToFrameTarget(urlPrefix) {
      const target = await waitFor(async () => {
        const { targetInfos } = await cdp.send('Target.getTargets');
        return targetInfos.find(t => t.url.startsWith(urlPrefix));
      });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
      await cdp.send('Runtime.enable', {}, sessionId);
      return sessionId;
    }

    function assertIsolated(result, expectedOrigin, label) {
      assert.equal(result.viewOrigin, expectedOrigin, `${label}: viewOrigin`);
      assert.equal(result.parentDocBlocked, true, `${label}: parentDocBlocked`);
      assert.equal(result.topDocBlocked, true, `${label}: topDocBlocked`);
      assert.equal(result.parentStorageBlocked, true, `${label}: parentStorageBlocked`);
      assert.equal(result.cookieHasHostSecret, false, `${label}: cookieHasHostSecret`);
      assert.equal(result.localStorageHasHostSecret, false, `${label}: localStorageHasHostSecret`);
      assert.equal(result.allHostFetchesBlocked, true, `${label}: allHostFetchesBlocked`);
      assert.equal(result.publisherApiOk, true, `${label}: publisherApiOk`);
    }

    // 1. Baseline: ordinary cross-origin iframe embed (playerOrigin -> pubOrigin)
    {
      const tab = await openIsolatedTab(`${playerOrigin}/plain-embed.html?target=${encodeURIComponent(pubOrigin + '/views/app/index.html')}`);
      await waitFor(() => evalInSession(tab.sessionId, `document.readyState === 'complete'`));
      await evalInSession(tab.sessionId, `localStorage.setItem('player_secret', 'p-secret')`);
      const pubSession = await attachToFrameTarget(`${pubOrigin}/views/app/index.html`);
      await waitFor(() => evalInSession(pubSession, `Boolean(window.__probe)`));
      await evalInSession(pubSession, `document.getElementById('pub-btn').click(); document.getElementById('pub-submit').click();`);
      await waitFor(() => evalInSession(pubSession, `window.__probe.formSinkLoaded`));
      const baseline = await evalInSession(pubSession, `window.__probe.checkIsolation([${JSON.stringify(playerOrigin)}])`);
      assertIsolated(baseline, pubOrigin, 'ordinary iframe embed');
      assert.equal(baseline.buttonClicks, 1);
      assert.equal(baseline.formSubmitEventFired, true);
      assert.equal(baseline.formSinkLoaded, true);
      await cdp.send('Target.disposeBrowserContext', { browserContextId: tab.browserContextId });
    }

    // 2. Hosted WebVideo player (playerOrigin -> remote pubOrigin/webvideo.json)
    {
      const tab = await openIsolatedTab(`${playerOrigin}/index.html?url=${encodeURIComponent(pubOrigin + '/webvideo.json')}`);
      await waitFor(() => evalInSession(tab.sessionId, `Boolean(document.getElementById('wv-hero'))`));
      await evalInSession(tab.sessionId, `localStorage.setItem('player_secret', 'p-secret')`);
      const pubSession = await attachToFrameTarget(`${pubOrigin}/views/app/index.html`);
      await waitFor(() => evalInSession(pubSession, `Boolean(window.__probe) && window.__probe.stepsReceived >= 1`));

      // First load / preload isolation check
      const onLoad = await evalInSession(pubSession, `window.__probe.checkIsolation([${JSON.stringify(playerOrigin)}])`);
      assertIsolated(onLoad, pubOrigin, 'hosted player on load');

      // Interactive click, form submit, and in-frame hash navigation
      await evalInSession(pubSession, `document.getElementById('pub-btn').click(); document.getElementById('pub-submit').click(); window.location.hash = '#nav';`);
      await waitFor(() => evalInSession(pubSession, `window.__probe.formSinkLoaded && window.__probe.hashNavigated`));

      // Drive the timeline scrubber (role="slider") into v2 (frame reuse) and back to v1 (replay)
      await evalInSession(tab.sessionId, `(() => {
        const scrub = document.querySelector('.wv-scrub[role="slider"]');
        if (!scrub) throw new Error('Missing timeline scrubber');
        for (let i = 0; i < 3; i++) {
          scrub.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
        }
      })()`);
      await waitFor(() => evalInSession(pubSession, `window.__probe.viewsSeen.includes('v2')`));
      await evalInSession(tab.sessionId, `(() => {
        const scrub = document.querySelector('.wv-scrub[role="slider"]');
        scrub.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
      })()`);
      await waitFor(() => evalInSession(pubSession, `window.__probe.viewsSeen[window.__probe.viewsSeen.length - 1] === 'v1'`));

      const afterReplay = await evalInSession(pubSession, `window.__probe.checkIsolation([${JSON.stringify(playerOrigin)}])`);
      assertIsolated(afterReplay, pubOrigin, 'hosted player after seek, reuse, navigation, and replay');
      assert.equal(afterReplay.instanceId, onLoad.instanceId, 'pooled iframe reused without losing isolation');
      assert.deepEqual(afterReplay.viewsSeen, ['v1', 'v2', 'v1']);
      assert.equal(afterReplay.buttonClicks, 1);
      assert.equal(afterReplay.formSubmitEventFired, true);
      assert.equal(afterReplay.formSinkLoaded, true);
      assert.equal(afterReplay.hashNavigated, true);
      await cdp.send('Target.disposeBrowserContext', { browserContextId: tab.browserContextId });
    }

    // 3. Embedded <webvideo-player> (hostOrigin -> playerOrigin -> pubOrigin)
    {
      const tab = await openIsolatedTab(`${hostOrigin}/embed-test.html`);
      await waitFor(() => evalInSession(tab.sessionId, `document.readyState === 'complete'`));
      await evalInSession(tab.sessionId, `localStorage.setItem('host_secret', 'h-secret')`);
      const pubSession = await attachToFrameTarget(`${pubOrigin}/views/app/index.html`);
      await waitFor(() => evalInSession(pubSession, `Boolean(window.__probe) && window.__probe.stepsReceived >= 1`));

      const initial = await evalInSession(pubSession, `window.__probe.checkIsolation([${JSON.stringify(hostOrigin)}, ${JSON.stringify(playerOrigin)}])`);
      assertIsolated(initial, pubOrigin, 'embedded player on load');

      // Normal JS click + HTML form submission inside sandboxed <webvideo-player>
      await evalInSession(pubSession, `document.getElementById('pub-btn').click(); document.getElementById('pub-submit').click();`);
      await waitFor(() => evalInSession(pubSession, `window.__probe.formSinkLoaded`));

      // Seek to v2 (frame reuse) and restart (replay) via <webvideo-player> host API
      await evalInSession(tab.sessionId, `document.getElementById('wv').seek(2500)`);
      await waitFor(() => evalInSession(pubSession, `window.__probe.viewsSeen.includes('v2')`));
      await evalInSession(tab.sessionId, `document.getElementById('wv').restart()`);
      await waitFor(() => evalInSession(pubSession, `window.__probe.viewsSeen[window.__probe.viewsSeen.length - 1] === 'v1'`));

      const afterReplay = await evalInSession(pubSession, `window.__probe.checkIsolation([${JSON.stringify(hostOrigin)}, ${JSON.stringify(playerOrigin)}])`);
      assertIsolated(afterReplay, pubOrigin, 'embedded player after seek, reuse, and replay');
      assert.equal(afterReplay.instanceId, initial.instanceId, 'pooled iframe reused across v1 -> v2 -> v1');
      assert.deepEqual(afterReplay.viewsSeen, ['v1', 'v2', 'v1']);
      assert.equal(afterReplay.buttonClicks, 1);
      assert.equal(afterReplay.formSubmitEventFired, true);
      assert.equal(afterReplay.formSinkLoaded, true);
      await cdp.send('Target.disposeBrowserContext', { browserContextId: tab.browserContextId });
    }
  } finally {
    try {
      await cdp?.close();
    } finally {
      for (const s of [pubServer, playerServer, hostServer]) {
        s.closeAllConnections?.();
        s.close();
      }
    }
  }
});

test('#50: host/player/view bridges allow controls, choices, and active geometry while rejecting spoofed or stale messages', { timeout: 60000 }, async t => {
  const browserPath = findBrowser();
  if (!browserPath) {
    t.skip('No local Chromium/Chrome binary available');
    return;
  }

  const playerJs = readFileSync(resolve('packages/player/player.js'), 'utf8');
  const embedJs = readFileSync(resolve('packages/player/embed.js'), 'utf8');
  const indexHtml = readFileSync(resolve('packages/player/index.html'), 'utf8');

  const bridgeViewHtml = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Bridge Fixture View</title>
<body>
  <div id="target-el" style="position:fixed;left:10%;top:20%;width:40%;height:15%">Target</div>
  <script>
    window.__bridgeLog = { measureIds: [], lastElapsedMs: 0, viewsSeen: [] };
    window.addEventListener('message', (ev) => {
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'webvideo:step') {
        window.__bridgeLog.lastElapsedMs = msg.elapsedMs;
        if (msg.view && window.__bridgeLog.viewsSeen[window.__bridgeLog.viewsSeen.length - 1] !== msg.view) {
          window.__bridgeLog.viewsSeen.push(msg.view);
        }
      }
      if (msg.type === 'webvideo:measure') {
        window.__bridgeLog.measureIds.push(msg.requestId);
        const geometry = {};
        for (const item of msg.targets || []) {
          geometry[item.id] = { box: { x: 0.1, y: 0.2, width: 0.4, height: 0.15 } };
        }
        // Also attempt to smuggle an unrequested target key (must be ignored by player)
        geometry.smuggled = { box: { x: 0, y: 0, width: 1, height: 1 } };
        window.parent.postMessage({ type: 'webvideo:geometry', requestId: msg.requestId, geometry }, '*');
      }
    });
    window.parent.postMessage({ type: 'webvideo:applied', view: 'v1', step: 0 }, '*');
  </script>
</body>
</html>`;

  const bridgeManifest = {
    version: 1,
    title: 'Bridge Permissions Fixture',
    viewport: { width: 1280, height: 720 },
    duration_ms: 4000,
    visuals: [
      { id: 'v1', kind: 'html', src: 'views/bridge/index.html', view: 'v1', start_ms: 0, end_ms: 2000 },
      { id: 'v2', kind: 'html', src: 'views/bridge/index.html', view: 'v2', start_ms: 2000, end_ms: 4000 },
    ],
    effects: [
      {
        id: 'hl1',
        kind: 'highlight',
        visual: 'v1',
        start_ms: 0,
        end_ms: 2000,
        target: { selector: '#target-el', box: { x: 0, y: 0, width: 0.5, height: 0.5 } },
        color: '#60a5fa',
        opacity: 0.4,
      },
    ],
    interactions: [
      {
        id: 'pick',
        kind: 'choice',
        start_ms: 0,
        end_ms: 2000,
        label: 'Pick destination',
        target: { box: { x: 0.5, y: 0.5, width: 0.2, height: 0.1 } },
        choices: [{ id: 'jump-v2', label: 'Jump to v2', action: { kind: 'seek', at_ms: 2500 } }],
      },
    ],
  };

  const pubServer = createServer((req, res) => {
    const url = new URL(req.url, 'http://publisher.localhost');
    const cors = { 'Access-Control-Allow-Origin': '*' };
    if (url.pathname === '/webvideo.json') {
      res.writeHead(200, { 'Content-Type': 'application/json', ...cors });
      res.end(JSON.stringify(bridgeManifest));
      return;
    }
    if (url.pathname === '/views/bridge/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(bridgeViewHtml);
      return;
    }
    res.writeHead(404); res.end('not found');
  });

  const playerServer = createServer((req, res) => {
    const url = new URL(req.url, 'http://player.localhost');
    if (url.pathname === '/index.html' || url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(indexHtml);
      return;
    }
    if (url.pathname === '/player.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      res.end(playerJs);
      return;
    }
    if (url.pathname === '/embed.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(embedJs);
      return;
    }
    res.writeHead(404); res.end('not found');
  });

  let pubPort, playerPort, hostPort;
  const hostServer = createServer((req, res) => {
    const url = new URL(req.url, 'http://host.localhost');
    if (url.pathname === '/host.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<title>Bridge Host</title>
<script type="module" src="http://player.localhost:${playerPort}/embed.js"></script>
<webvideo-player id="wv" player-src="http://player.localhost:${playerPort}/index.html" src="http://publisher.localhost:${pubPort}/webvideo.json"></webvideo-player>
<script>
  window.__interactions = [];
  window.__ready = false;
  const wv = document.getElementById('wv');
  wv.addEventListener('webvideo:ready', () => { window.__ready = true; });
  wv.addEventListener('webvideo:interaction', ev => { window.__interactions.push(ev.detail); });
</script>`);
      return;
    }
    res.writeHead(404); res.end('not found');
  });

  let cdp;
  try {
    pubPort = await listen(pubServer);
    playerPort = await listen(playerServer);
    hostPort = await listen(hostServer);

    const pubOrigin = `http://publisher.localhost:${pubPort}`;
    const playerOrigin = `http://player.localhost:${playerPort}`;
    const hostOrigin = `http://host.localhost:${hostPort}`;

    cdp = await launchCdp(browserPath);
    const { browserContextId } = await cdp.send('Target.createBrowserContext');
    const { targetId } = await cdp.send('Target.createTarget', { url: `${hostOrigin}/host.html`, browserContextId });
    const { sessionId: hostSession } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, hostSession);
    await cdp.send('Runtime.enable', {}, hostSession);

    const evalIn = async (sid, expr) => {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sid);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };

    const attachFrame = async prefix => {
      const target = await waitFor(async () => {
        const { targetInfos } = await cdp.send('Target.getTargets');
        return targetInfos.find(x => x.url.startsWith(prefix));
      });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
      await cdp.send('Runtime.enable', {}, sessionId);
      return sessionId;
    };

    await waitFor(() => evalIn(hostSession, `window.__ready === true`));
    const playerSession = await attachFrame(`${playerOrigin}/index.html`);
    const pubSession = await attachFrame(`${pubOrigin}/views/bridge/index.html`);

    // 1. Active geometry measurement succeeds on v1
    await waitFor(() => evalIn(pubSession, `window.__bridgeLog.measureIds.length >= 1`));
    const firstMeasureId = await evalIn(pubSession, `window.__bridgeLog.measureIds[0]`);

    // 2. Normal host playback controls work
    await evalIn(hostSession, `document.getElementById('wv').setRate(1.5); document.getElementById('wv').setMuted(true);`);
    await waitFor(() => evalIn(hostSession, `document.getElementById('wv').state.playbackRate === 1.5 && document.getElementById('wv').state.muted === true`));

    // 3. Unrelated / forged messages leave playback state unchanged
    await evalIn(hostSession, `window.postMessage({ type: 'webvideo:state', detail: { status: 'spoofed', elapsedMs: 9999, playbackRate: 4 } }, '*')`);
    await evalIn(pubSession, `window.parent.postMessage({ type: 'webvideo:cmd', command: 'seek', ms: 3500 }, '*')`);
    await new Promise(r => setTimeout(r, 150));
    const stateAfterSpoof = await evalIn(hostSession, `document.getElementById('wv').state`);
    assert.notEqual(stateAfterSpoof.status, 'spoofed');
    assert.equal(stateAfterSpoof.playbackRate, 1.5);
    assert.ok(stateAfterSpoof.elapsedMs < 2000, `HTML view webvideo:cmd must not seek player (got ${stateAfterSpoof.elapsedMs})`);

    // 4. Stage choice interaction works and advances to v2 (retiring v1's pending/old measurement request)
    await evalIn(playerSession, `document.querySelector('.wv-inter-choice-btn')?.click()`);
    await waitFor(() => evalIn(hostSession, `window.__interactions.length === 1`));
    await waitFor(() => evalIn(pubSession, `window.__bridgeLog.viewsSeen.includes('v2')`));
    await evalIn(hostSession, `document.getElementById('wv').pause()`);

    // 5. Replaying stale measurement reply from v1 after frame reuse to v2 leaves playback state unchanged
    await evalIn(pubSession, `window.parent.postMessage({ type: 'webvideo:geometry', requestId: ${JSON.stringify(firstMeasureId)}, geometry: { hl1: { box: { x: 0.9, y: 0.9, width: 0.1, height: 0.1 } } } }, '*')`);
    await new Promise(r => setTimeout(r, 100));
    const finalState = await evalIn(hostSession, `document.getElementById('wv').state`);
    assert.ok(finalState.elapsedMs >= 2000, 'player stays on v2 after stale geometry replay');
    assert.equal(finalState.playbackRate, 1.5);

    await cdp.send('Target.disposeBrowserContext', { browserContextId });
  } finally {
    try {
      await cdp?.close();
    } finally {
      for (const s of [pubServer, playerServer, hostServer]) {
        s.closeAllConnections?.();
        s.close();
      }
    }
  }
});

test('#51: nested, localized, and mixed-origin fixtures preserve origin boundaries, external media, and broken-child resilience', { timeout: 60000 }, async t => {
  const browserPath = findBrowser();
  if (!browserPath) {
    t.skip('No local Chromium/Chrome binary available');
    return;
  }

  const playerJs = readFileSync(resolve('packages/player/player.js'), 'utf8');
  const embedJs = readFileSync(resolve('packages/player/embed.js'), 'utf8');
  const indexHtml = readFileSync(resolve('packages/player/index.html'), 'utf8');

  let pubAPort, pubBPort, mediaPort, playerPort, hostPort;
  let hostSecretViewHits = 0;

  const mediaServer = createServer((req, res) => {
    const url = new URL(req.url, 'http://media.localhost');
    if (url.pathname === '/badge.svg') {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Access-Control-Allow-Origin': '*' });
      res.end('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><rect width="120" height="40" fill="#60a5fa"/></svg>');
      return;
    }
    res.writeHead(404); res.end('not found');
  });

  const pubBServer = createServer((req, res) => {
    const url = new URL(req.url, 'http://pub-b.localhost');
    const cors = { 'Access-Control-Allow-Origin': '*' };
    if (url.pathname === '/child/webvideo.json') {
      res.writeHead(200, { 'Content-Type': 'application/json', ...cors });
      res.end(JSON.stringify({
        version: 1,
        title: 'Nested Child on Publisher B',
        lang: 'en',
        viewport: { width: 640, height: 360 },
        duration_ms: 4000,
        visuals: [
          // Absolute URL on pubB's own final origin (tests redirected manifest adoption of Response.url)
          { id: 'child-html', kind: 'html', src: `http://pub-b.localhost:${pubBPort}/child/views/app/index.html`, view: 'child', start_ms: 0, end_ms: 4000 },
        ],
      }));
      return;
    }
    if (url.pathname === '/de/webvideo.de.json') {
      res.writeHead(200, { 'Content-Type': 'application/json', ...cors });
      res.end(JSON.stringify({
        version: 1,
        title: 'Lokalisierte Version auf Publisher B',
        lang: 'de',
        viewport: { width: 1280, height: 720 },
        duration_ms: 4000,
        chapters: [
          { id: 'intro', index: 1, title: 'Einleitung', start_ms: 0, end_ms: 2000, transcript: [], snippets: [], links: [] },
          { id: 'part2', index: 2, title: 'Teil 2', start_ms: 2000, end_ms: 4000, transcript: [], snippets: [], links: [] },
        ],
        visuals: [
          { id: 'de-html', kind: 'html', src: 'views/de-app/index.html', view: 'de', start_ms: 0, end_ms: 4000 },
        ],
      }));
      return;
    }
    if (url.pathname === '/child/views/app/index.html' || url.pathname === '/de/views/de-app/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(pubViewHtml);
      return;
    }
    if (url.pathname === '/api/ping') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, origin: 'pub-b' }));
      return;
    }
    if (url.pathname === '/api/form-submit') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><div id="submitted">ok</div>');
      return;
    }
    if (url.pathname === '/secret') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('PUB_B_SECRET');
      return;
    }
    res.writeHead(404); res.end('not found');
  });

  const pubAServer = createServer((req, res) => {
    const url = new URL(req.url, 'http://pub-a.localhost');
    const cors = { 'Access-Control-Allow-Origin': '*' };
    if (url.pathname === '/webvideo.json') {
      res.writeHead(200, { 'Content-Type': 'application/json', ...cors });
      res.end(JSON.stringify({
        version: 1,
        title: 'Mixed-Origin Parent on Publisher A',
        lang: 'en',
        viewport: { width: 1280, height: 720 },
        duration_ms: 4000,
        chapters: [
          { id: 'intro', index: 1, title: 'Intro', start_ms: 0, end_ms: 2000, transcript: [], snippets: [], links: [] },
          { id: 'part2', index: 2, title: 'Part 2', start_ms: 2000, end_ms: 4000, transcript: [], snippets: [], links: [] },
        ],
        captions: [
          {
            lang: 'en',
            label: 'English',
            default: true,
            cues: [
              { index: 1, start_ms: 0, end_ms: 2000, text: 'Parent caption intro' },
              { index: 2, start_ms: 2000, end_ms: 4000, text: 'Parent caption part two' },
            ],
          },
        ],
        locales: [
          { lang: 'de', label: 'Deutsch', src: `http://pub-b.localhost:${pubBPort}/de/webvideo.de.json` },
          { lang: 'fr', label: 'Français', src: `http://pub-b.localhost:${pubBPort}/missing/webvideo.fr.json` },
        ],
        visuals: [
          { id: 'parent-html', kind: 'html', src: 'views/app/index.html', view: 'parent', start_ms: 0, end_ms: 4000, z: 1 },
          // Passive cross-origin media under #45 must load normally
          { id: 'ext-media', kind: 'svg', src: `http://media.localhost:${mediaPort}/badge.svg`, start_ms: 0, end_ms: 4000, z: 2, box: { x: 0.02, y: 0.02, width: 0.15, height: 0.08 } },
          // Disallowed cross-origin & javascript: HTML execution must be rejected without crashing playback
          { id: 'forbidden-cross-html', kind: 'html', src: `http://host.localhost:${hostPort}/secret-view.html`, start_ms: 0, end_ms: 4000, z: 3 },
          { id: 'forbidden-js-html', kind: 'html', src: 'javascript:window.parent.document.title="pwned"', start_ms: 0, end_ms: 4000, z: 4 },
          // Valid cross-origin nested webvideo via redirect (pubA -> 302 -> pubB)
          { id: 'nested-ok', kind: 'webvideo', src: 'redirect-child/webvideo.json', muted: true, start_ms: 0, end_ms: 4000, z: 5, box: { x: 0.55, y: 0.1, width: 0.4, height: 0.4 } },
          // Broken nested webvideo (404) must not disrupt parent captions or seeking
          { id: 'nested-broken', kind: 'webvideo', src: `http://pub-b.localhost:${pubBPort}/missing/webvideo.json`, muted: true, start_ms: 0, end_ms: 4000, z: 6, box: { x: 0.55, y: 0.55, width: 0.4, height: 0.35 } },
        ],
      }));
      return;
    }
    if (url.pathname === '/redirect-child/webvideo.json') {
      res.writeHead(302, { Location: `http://pub-b.localhost:${pubBPort}/child/webvideo.json`, ...cors });
      res.end();
      return;
    }
    if (url.pathname === '/views/app/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(pubViewHtml);
      return;
    }
    if (url.pathname === '/api/ping') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, origin: 'pub-a' }));
      return;
    }
    if (url.pathname === '/api/form-submit') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><div id="submitted">ok</div>');
      return;
    }
    if (url.pathname === '/secret') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('PUB_A_SECRET');
      return;
    }
    res.writeHead(404); res.end('not found');
  });

  const playerServer = createServer((req, res) => {
    const url = new URL(req.url, 'http://player.localhost');
    if (url.pathname === '/index.html' || url.pathname === '/') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Set-Cookie': 'host_secret=player_cookie_val; Path=/',
      });
      res.end(indexHtml);
      return;
    }
    if (url.pathname === '/player.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      res.end(playerJs);
      return;
    }
    if (url.pathname === '/embed.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(embedJs);
      return;
    }
    if (url.pathname === '/secret') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('PLAYER_SECRET');
      return;
    }
    res.writeHead(404); res.end('not found');
  });

  const hostServer = createServer((req, res) => {
    const url = new URL(req.url, 'http://host.localhost');
    if (url.pathname === '/host.html') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Set-Cookie': 'host_secret=host_cookie_val; Path=/',
      });
      res.end(`<!doctype html>
<title>Mixed-Origin Host</title>
<script type="module" src="http://player.localhost:${playerPort}/embed.js"></script>
<webvideo-player id="wv" captions="on" player-src="http://player.localhost:${playerPort}/index.html" src="http://pub-a.localhost:${pubAPort}/webvideo.json"></webvideo-player>
<script>
  window.__ready = false;
  window.__errors = [];
  const wv = document.getElementById('wv');
  wv.addEventListener('webvideo:ready', () => { window.__ready = true; });
  wv.addEventListener('webvideo:error', ev => { window.__errors.push(ev.detail?.message ?? 'error'); });
</script>`);
      return;
    }
    if (url.pathname === '/secret-view.html') {
      hostSecretViewHits++;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>Host Secret View</title><p>Must never be framed by pubA</p>');
      return;
    }
    if (url.pathname === '/secret') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('HOST_SECRET');
      return;
    }
    res.writeHead(404); res.end('not found');
  });

  let cdp;
  try {
    mediaPort = await listen(mediaServer);
    pubBPort = await listen(pubBServer);
    pubAPort = await listen(pubAServer);
    playerPort = await listen(playerServer);
    hostPort = await listen(hostServer);

    const mediaOrigin = `http://media.localhost:${mediaPort}`;
    const pubAOrigin = `http://pub-a.localhost:${pubAPort}`;
    const pubBOrigin = `http://pub-b.localhost:${pubBPort}`;
    const playerOrigin = `http://player.localhost:${playerPort}`;
    const hostOrigin = `http://host.localhost:${hostPort}`;

    cdp = await launchCdp(browserPath);
    const { browserContextId } = await cdp.send('Target.createBrowserContext');
    const { targetId } = await cdp.send('Target.createTarget', { url: `${hostOrigin}/host.html`, browserContextId });
    const { sessionId: hostSession } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, hostSession);
    await cdp.send('Runtime.enable', {}, hostSession);

    const evalIn = async (sid, expr) => {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sid);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };

    const attachFrame = async prefix => {
      const target = await waitFor(async () => {
        const { targetInfos } = await cdp.send('Target.getTargets');
        return targetInfos.find(x => x.url.startsWith(prefix));
      });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
      await cdp.send('Runtime.enable', {}, sessionId);
      return sessionId;
    };

    await waitFor(() => evalIn(hostSession, `window.__ready === true`));
    await evalIn(hostSession, `localStorage.setItem('host_secret', 'h-secret')`);

    const playerSession = await attachFrame(`${playerOrigin}/index.html`);
    const pubASession = await attachFrame(`${pubAOrigin}/views/app/index.html`);
    const pubBChildSession = await attachFrame(`${pubBOrigin}/child/views/app/index.html`);

    await waitFor(() => evalIn(pubASession, `Boolean(window.__probe) && window.__probe.stepsReceived >= 1`));
    await waitFor(() => evalIn(pubBChildSession, `Boolean(window.__probe) && window.__probe.stepsReceived >= 1`));

    // 1. Cross-origin HTML view & javascript: HTML view were never framed or requested
    assert.equal(hostSecretViewHits, 0, 'cross-origin kind: "html" targeting host must never be fetched');
    const iframeAudit = await evalIn(playerSession, `(() => {
      const frames = [...document.querySelectorAll('iframe')];
      const extImg = document.querySelector('img[src="${mediaOrigin}/badge.svg"]');
      return {
        srcs: frames.map(f => f.src),
        allCrossOriginSandboxed: frames.every(f => f.sandbox.contains('allow-scripts') && f.sandbox.contains('allow-same-origin') && f.sandbox.contains('allow-forms') && !f.getAttribute('allow')),
        extMediaLoaded: Boolean(extImg && extImg.complete && extImg.naturalWidth > 0),
        captionText: document.getElementById('wv-captions')?.textContent?.trim() ?? '',
      };
    })()`);
    assert.equal(iframeAudit.srcs.length, 2, 'only pubA view and pubB nested view iframes exist');
    assert.equal(iframeAudit.allCrossOriginSandboxed, true, 'cross-origin HTML iframes preserve sandbox and do not transfer host allow permissions');
    assert.equal(iframeAudit.extMediaLoaded, true, 'external passive SVG media under #45 loads normally');
    assert.equal(iframeAudit.captionText, 'Parent caption intro', 'parent captions render despite broken sibling child');

    // 2. Parent view (pubA) and nested child view (pubB) are isolated in their own origins and support normal interactions
    await evalIn(pubBChildSession, `document.getElementById('pub-btn').click(); document.getElementById('pub-submit').click();`);
    await waitFor(() => evalIn(pubBChildSession, `window.__probe.formSinkLoaded`));

    const pubAIso = await evalIn(pubASession, `window.__probe.checkIsolation([${JSON.stringify(hostOrigin)}, ${JSON.stringify(playerOrigin)}, ${JSON.stringify(pubBOrigin)}])`);
    assert.equal(pubAIso.viewOrigin, pubAOrigin);
    assert.equal(pubAIso.parentDocBlocked, true);
    assert.equal(pubAIso.topDocBlocked, true);
    assert.equal(pubAIso.allHostFetchesBlocked, true);
    assert.equal(pubAIso.publisherApiOk, true);

    const pubBIso = await evalIn(pubBChildSession, `window.__probe.checkIsolation([${JSON.stringify(hostOrigin)}, ${JSON.stringify(playerOrigin)}, ${JSON.stringify(pubAOrigin)}])`);
    assert.equal(pubBIso.viewOrigin, pubBOrigin);
    assert.equal(pubBIso.parentDocBlocked, true);
    assert.equal(pubBIso.topDocBlocked, true);
    assert.equal(pubBIso.cookieHasHostSecret, false);
    assert.equal(pubBIso.localStorageHasHostSecret, false);
    assert.equal(pubBIso.allHostFetchesBlocked, true);
    assert.equal(pubBIso.publisherApiOk, true);
    assert.equal(pubBIso.buttonClicks, 1);
    assert.equal(pubBIso.formSinkLoaded, true);

    // 3. Seeking across chapters works normally despite broken child manifest
    await evalIn(hostSession, `document.getElementById('wv').seek(2500)`);
    await waitFor(() => evalIn(playerSession, `document.getElementById('wv-captions')?.textContent?.trim() === 'Parent caption part two'`));

    // 4. Switching to a broken locale emits an error without corrupting the active manifest
    await evalIn(hostSession, `document.getElementById('wv').setLang('fr')`);
    await waitFor(() => evalIn(hostSession, `window.__errors.length >= 1`));

    // 5. Switching to a cross-origin locale (pubB/de) evaluates it in pubB's own origin context
    await evalIn(hostSession, `document.getElementById('wv').setLang('de')`);
    const pubBLocaleSession = await attachFrame(`${pubBOrigin}/de/views/de-app/index.html`);
    await waitFor(() => evalIn(pubBLocaleSession, `Boolean(window.__probe) && window.__probe.stepsReceived >= 1`));
    await evalIn(pubBLocaleSession, `document.getElementById('pub-btn').click(); document.getElementById('pub-submit').click();`);
    await waitFor(() => evalIn(pubBLocaleSession, `window.__probe.formSinkLoaded`));

    const localeIso = await evalIn(pubBLocaleSession, `window.__probe.checkIsolation([${JSON.stringify(hostOrigin)}, ${JSON.stringify(playerOrigin)}, ${JSON.stringify(pubAOrigin)}])`);
    assert.equal(localeIso.viewOrigin, pubBOrigin);
    assert.equal(localeIso.parentDocBlocked, true);
    assert.equal(localeIso.topDocBlocked, true);
    assert.equal(localeIso.cookieHasHostSecret, false);
    assert.equal(localeIso.localStorageHasHostSecret, false);
    assert.equal(localeIso.allHostFetchesBlocked, true);
    assert.equal(localeIso.publisherApiOk, true);
    assert.equal(localeIso.buttonClicks, 1);
    assert.equal(localeIso.formSinkLoaded, true);

    await cdp.send('Target.disposeBrowserContext', { browserContextId });
  } finally {
    try {
      await cdp?.close();
    } finally {
      for (const s of [mediaServer, pubBServer, pubAServer, playerServer, hostServer]) {
        s.closeAllConnections?.();
        s.close();
      }
    }
  }
});
