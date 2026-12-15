import { createHash } from 'node:crypto'
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'

const ISO_NOW = '2026-12-15T00:00:00Z'

// --- Pure-Node Procedural Audio (WAV) & Image (PNG) Generators ---

function encodeWav(samples, sampleRate = 16000) {
  const byteRate = sampleRate * 2
  const dataSize = samples.length * 2
  const buf = Buffer.alloc(44 + dataSize)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + dataSize, 4)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(byteRate, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(dataSize, 40)
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]))
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2)
  }
  return buf
}

export function makeChimeWav(durationSec = 0.28, freq = 880, sampleRate = 16000) {
  const len = Math.floor(durationSec * sampleRate)
  const samples = new Float32Array(len)
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate
    const env = Math.exp(-t * 14) * Math.min(1, t / 0.01)
    samples[i] = 0.35 * env * (Math.sin(2 * Math.PI * freq * t) + 0.4 * Math.sin(2 * Math.PI * freq * 1.5 * t))
  }
  return encodeWav(samples, sampleRate)
}

export function makeAmbientBedWav(durationSec = 10, sampleRate = 16000) {
  const len = Math.floor(durationSec * sampleRate)
  const samples = new Float32Array(len)
  const freqs = [220, 277.18, 329.63, 440]
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate
    let s = 0
    for (let f = 0; f < freqs.length; f++) {
      const lfo = 0.75 + 0.25 * Math.sin(2 * Math.PI * (0.2 + f * 0.07) * t)
      s += lfo * Math.sin(2 * Math.PI * freqs[f] * t)
    }
    const fade = Math.min(1, t / 0.4) * Math.min(1, (durationSec - t) / 0.4)
    samples[i] = (s / freqs.length) * 0.22 * fade
  }
  return encodeWav(samples, sampleRate)
}

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii')
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crc])
}

function encodePng(width, height, drawPixel) {
  const stride = width * 4 + 1
  const raw = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = drawPixel(x, y, width, height)
      const off = y * stride + 1 + x * 4
      raw[off] = r
      raw[off + 1] = g
      raw[off + 2] = b
      raw[off + 3] = a
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))])
}

function makeDashboardFramePng(stepIndex, accentRgb) {
  const [ar, ag, ab] = accentRgb
  return encodePng(320, 180, (x, y, w, h) => {
    // Dark app shell background
    if (y < 26) return [18, 26, 40, 255]
    if (x < 68) {
      // Sidebar with highlighted nav item for stepIndex
      const itemY = 40 + stepIndex * 28
      if (x >= 10 && x <= 58 && y >= itemY && y <= itemY + 18) return [ar, ag, ab, 255]
      if (x >= 12 && x <= 54 && y >= 40 && y <= 145 && ((y - 40) % 28) < 12) return [42, 56, 78, 255]
      return [14, 21, 33, 255]
    }
    // Main content cards
    const inCard1 = x >= 82 && x <= 192 && y >= 40 && y <= 104
    const inCard2 = x >= 204 && x <= 306 && y >= 40 && y <= 104
    const inCard3 = x >= 82 && x <= 306 && y >= 116 && y <= 166
    if (inCard1) {
      if (stepIndex === 0 && y >= 40 && y <= 44) return [ar, ag, ab, 255]
      if (x >= 94 && x <= 94 + 30 + stepIndex * 18 && y >= 76 && y <= 90) return [ar, ag, ab, 255]
      return [24, 34, 52, 255]
    }
    if (inCard2) {
      if (stepIndex === 1 && y >= 40 && y <= 44) return [ar, ag, ab, 255]
      const dx = x - 255, dy = y - 74
      if (dx * dx + dy * dy < 320 && dx * dx + dy * dy > 140) return [ar, ag, ab, 255]
      return [24, 34, 52, 255]
    }
    if (inCard3) {
      if (stepIndex >= 2 && y >= 116 && y <= 120) return [ar, ag, ab, 255]
      const bar = Math.floor((x - 94) / 20)
      if (x >= 94 && x <= 294 && (x - 94) % 20 < 12) {
        const barH = 12 + ((bar * 7 + stepIndex * 9) % 28)
        if (y >= 158 - barH && y <= 158) return [ar, ag, ab, 255]
      }
      return [24, 34, 52, 255]
    }
    return [11, 15, 25, 255]
  })
}

function makeHeatmapPng() {
  return encodePng(240, 160, (x, y, w, h) => {
    const u = x / w
    const v = y / h
    const wave = 0.5 + 0.5 * Math.sin(u * 10 + v * 6) * Math.cos(v * 8 - u * 4)
    const r = Math.round(20 + 70 * wave)
    const g = Math.round(45 + 150 * wave)
    const b = Math.round(80 + 165 * (1 - wave * 0.4))
    return [r, g, b, 255]
  })
}

export async function collectFilesInventory(folder, exclude = new Set(['index.html'])) {
  const entries = await readdir(folder, { recursive: true })
  const files = []
  for (const rel of entries.sort()) {
    const normalized = rel.replace(/\\/g, '/')
    if (exclude.has(normalized)) continue
    const full = join(folder, normalized)
    const st = await stat(full)
    if (!st.isFile()) continue
    const buf = await readFile(full)
    const sha256 = createHash('sha256').update(buf).digest('hex')
    files.push({ path: normalized, bytes: st.size, sha256 })
  }
  return files
}

// --- 1. Minimal Example (examples/minimal/) ---

export const minimalSteps = [
  { id: 'point', title: 'Point', word: 'One', duration: 517.25, position: [320, 516] },
  { id: 'line', title: 'Line segment', word: 'Two', duration: 498.75, position: [960, 516] },
  { id: 'triangle', title: 'Triangle', word: 'Three', duration: 485.75, position: [640, 142] },
]

function geometryDiagramSvg(index, labels = ['Point', 'Line segment', 'Triangle']) {
  const vertices = minimalSteps.slice(0, index + 1)
  const points = vertices.map(item => item.position.join(',')).join(' ')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" role="img" aria-label="${labels[index]}">
  <defs>
    <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse"><circle cx="16" cy="16" r="1.5" fill="#45576a"/></pattern>
    <linearGradient id="wash" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#d8ff69" stop-opacity=".36"/><stop offset="1" stop-color="#d8ff69" stop-opacity=".04"/></linearGradient>
  </defs>
  <rect width="1280" height="720" fill="#101820"/>
  <rect width="1280" height="720" fill="url(#grid)"/>
  <g fill="#eaf0f6" font-family="system-ui,sans-serif">
    <text x="54" y="76" font-size="34" font-weight="600">${labels[index]}</text>
    <text x="1226" y="76" font-size="26" text-anchor="end" fill="#d8ff69">0${index + 1} / 03</text>
    ${index ? `<polygon points="${points}" fill="url(#wash)" stroke="#d8ff69" stroke-width="6"/>` : ''}
    ${vertices.map(({ position: [x, y] }, i) => `<g transform="translate(${x} ${y})">
      <circle r="28" fill="#101820" stroke="${i === index ? '#ff9067' : '#d8ff69'}" stroke-width="3"/>
      <circle r="13" fill="${i === index ? '#ff9067' : '#d8ff69'}"/>
      <text x="40" y="10" font-size="30">${'ABC'[i]}</text>
    </g>`).join('')}
  </g>
</svg>\n`
}

export async function minimalExample(folder) {
  const assets = join(folder, 'assets')
  await mkdir(assets, { recursive: true })
  await writeFile(join(assets, 'chime.wav'), makeChimeWav(0.24, 880))

  const duration_ms = minimalSteps.length * 3000
  const visuals = []
  const chapters = []
  const audio = []
  const cues = []

  for (const [i, step] of minimalSteps.entries()) {
    const svgPath = `assets/${step.id}.svg`
    const wavName = `${i + 1}_jackson_0.wav`
    await writeFile(join(folder, svgPath), geometryDiagramSvg(i))
    await copyFile(join(import.meta.dirname, wavName), join(assets, wavName))

    const start_ms = i * 3000
    const end_ms = start_ms + 3000
    const visual = {
      id: step.id,
      kind: 'svg',
      src: svgPath,
      title: step.title,
      start_ms,
      end_ms,
      ...(i > 0 ? { enter: { type: 'fade', duration_ms: 180 } } : {}),
    }
    visuals.push(visual)

    const spStart = start_ms + 250
    const spEnd = spStart + step.duration
    audio.push({
      id: `say-${step.id}`,
      kind: 'speech',
      src: `assets/${wavName}`,
      start_ms: spStart,
      end_ms: spEnd,
      duration_ms: step.duration,
      speaker: 'Jackson',
      text: step.word,
    })
    if (i > 0) {
      audio.push({
        id: `chime-${step.id}`,
        kind: 'sfx',
        src: 'assets/chime.wav',
        start_ms,
        end_ms: start_ms + 240,
        duration_ms: 240,
        volume: 0.4,
      })
    }
    cues.push({ index: i + 1, start_ms: spStart, end_ms: spEnd, text: step.word, speaker: 'Jackson' })
    chapters.push({
      id: step.id,
      index: i + 1,
      title: step.title,
      start_ms,
      end_ms,
      transcript: [{
        id: `say-${step.id}`,
        start_ms: spStart,
        end_ms: spEnd,
        text: step.word,
        speaker: 'Jackson',
        words: [{ text: step.word, start_ms: spStart, end_ms: spEnd }],
      }],
      snippets: [{
        kind: 'code',
        language: 'json',
        label: `${step.title} visual`,
        code: JSON.stringify(visual, null, 2),
      }],
      links: [{ label: 'View SVG', url: `https://webvideo.dev/examples/minimal/${svgPath}` }],
    })
  }

  const manifest = {
    version: 1,
    title: 'From point to triangle',
    description: 'Minimal WebVideo 1.0 example with SVG visuals, speech + SFX audio, captions, and chapters.',
    lang: 'en',
    background: '#101820',
    accent: '#d8ff69',
    generated_at: ISO_NOW,
    viewport: { width: 1280, height: 720 },
    duration_ms,
    visuals,
    audio,
    captions: [{ lang: 'en', label: 'English', default: true, cues }],
    chapters,
    files: await collectFilesInventory(folder),
  }
  return manifest
}

// --- 2. HTML Views & Live DOM Effects (examples/html-views/) ---

export function htmlBridgeScript() {
  return `<script>
(function () {
  let currentView = 'overview';
  let currentStep = 0;

  function applyState(view, step) {
    if (view !== undefined) currentView = String(view);
    if (step !== undefined) currentStep = Number(step) || 0;
    document.querySelectorAll('[data-step]').forEach(el => {
      const req = Number(el.getAttribute('data-step') || 0);
      el.classList.toggle('visible', currentStep >= req);
    });
    const badge = document.getElementById('step-indicator');
    if (badge) badge.textContent = 'View: ' + currentView + ' · Step ' + currentStep;
    window.parent.postMessage({ type: 'webvideo:applied', view: currentView, step: currentStep }, '*');
  }

  function normBox(rect) {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    return { x: rect.left / w, y: rect.top / h, width: rect.width / w, height: rect.height / h };
  }

  function measureTargets(targets) {
    const geometry = {};
    for (const item of targets || []) {
      const sel = item.target && item.target.selector;
      if (!sel) continue;
      const el = document.querySelector(sel);
      if (!el) continue;
      const box = normBox(el.getBoundingClientRect());
      const words = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const text = node.textContent || '';
        const re = /\\S+/g;
        let m;
        while ((m = re.exec(text))) {
          const range = document.createRange();
          range.setStart(node, m.index);
          range.setEnd(node, m.index + m[0].length);
          words.push(normBox(range.getBoundingClientRect()));
        }
      }
      geometry[item.id] = { box, boxes: [box], words };
    }
    return geometry;
  }

  window.addEventListener('message', event => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'webvideo:step') {
      applyState(msg.view, msg.step);
      if (Array.isArray(msg.media)) {
        for (const m of msg.media) {
          const vid = document.querySelector(m.target);
          if (!(vid instanceof HTMLVideoElement)) continue;
          vid.muted = Boolean(m.muted);
          vid.playbackRate = m.rate || 1;
          if (Math.abs(vid.currentTime - m.timeSec) > 0.25 && vid.readyState >= 1) {
            try { vid.currentTime = m.timeSec; } catch {}
          }
          if (m.playing && vid.paused) vid.play().catch(() => {});
          else if (!m.playing && !vid.paused) vid.pause();
        }
      }
    } else if (msg.type === 'webvideo:measure') {
      const geometry = measureTargets(msg.targets);
      window.parent.postMessage({ type: 'webvideo:geometry', requestId: msg.requestId, geometry }, '*');
    }
  });

  document.querySelectorAll('[data-nav-step]').forEach(btn => {
    btn.addEventListener('click', () => {
      const step = Number(btn.getAttribute('data-nav-step') || 0);
      window.parent.postMessage({ type: 'webvideo:navigate', view: currentView, step }, '*');
    });
  });

  window.addEventListener('keydown', e => {
    if ([' ', '[', ']', 't', 'T', 'f', 'F', '/'].includes(e.key)) {
      window.parent.postMessage({ type: 'webvideo:key', key: e.key, code: e.code }, '*');
    }
  });

  applyState(currentView, 0);
})();
</script>`
}

export async function htmlViewsExample(folder) {
  const assetsDir = join(folder, 'assets')
  const archDir = join(folder, 'views/architecture')
  const metricsDir = join(folder, 'views/metrics')
  await mkdir(assetsDir, { recursive: true })
  await mkdir(archDir, { recursive: true })
  await mkdir(metricsDir, { recursive: true })

  await copyFile(join(import.meta.dirname, 'assets/clip-stage.mp4'), join(assetsDir, 'telemetry-feed.mp4'))
  await writeFile(join(assetsDir, 'chime.wav'), makeChimeWav(0.22, 660))

  await writeFile(join(archDir, 'index.html'), `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>HTTP Edge Cache Architecture</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;width:100vw;height:100vh;background:#0d1524;color:#f1f5f9;font:16px/1.5 system-ui,sans-serif;padding:44px 56px;display:flex;flex-direction:column;gap:24px}
  header{display:flex;justify-content:space-between;align-items:center}
  h1{margin:0;font-size:34px;letter-spacing:-0.02em}
  #step-indicator{font:600 13px/1 ui-monospace,monospace;padding:6px 12px;border-radius:999px;background:#1e293b;color:#38bdf8}
  .lead{margin:0;font-size:20px;color:#cbd5e1;max-width:78%}
  .nodes{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:8px}
  .node{padding:22px;border-radius:16px;background:#162033;border:1px solid #2b3d59;opacity:.35;transform:translateY(8px);transition:opacity .25s,transform .25s}
  .node.visible{opacity:1;transform:none}
  .node h2{margin:0 0 8px;font-size:18px;color:#38bdf8}
  .node code{display:block;margin-top:10px;padding:8px 10px;border-radius:8px;background:#0b1120;color:#d8ff69;font:13px/1.4 ui-monospace,monospace;user-select:text}
  .nav-hint{margin-top:auto;display:flex;gap:10px;align-items:center;font-size:13px;color:#94a3b8}
  .nav-hint button{border:1px solid #334155;background:#1e293b;color:#f8fafc;padding:6px 12px;border-radius:8px;cursor:pointer;font:600 12px system-ui}
</style>
</head>
<body>
  <header>
    <h1>HTTP Edge Caching Pipeline</h1>
    <span id="step-indicator">View: cache · Step 0</span>
  </header>
  <p id="cache-headline" class="lead">Immutable asset digests let edge nodes serve repeated reads directly from memory.</p>
  <section class="nodes">
    <article id="node-client" class="node visible" data-step="0">
      <h2>1. Browser Request</h2>
      <p>Sends conditional headers with an immutable cache key.</p>
      <code>Cache-Control: public, max-age=31536000, immutable</code>
    </article>
    <article id="node-edge" class="node" data-step="1">
      <h2>2. Edge POP Cache</h2>
      <p>Matches the SHA-256 digest and responds in under 15 ms.</p>
      <code>X-Cache: Hit from edge-pop-01</code>
    </article>
    <article id="node-origin" class="node" data-step="2">
      <h2>3. Origin Shield</h2>
      <p>Only queried on cold misses or explicit invalidations.</p>
      <code>ETag: "a94a8fe5ccb19ba6"</code>
    </article>
  </section>
  <footer class="nav-hint">
    <span>Pause to select text or jump steps:</span>
    <button type="button" data-nav-step="0">Step 0</button>
    <button type="button" data-nav-step="1">Step 1</button>
    <button type="button" data-nav-step="2">Step 2</button>
  </footer>
  ${htmlBridgeScript()}
</body>
</html>\n`)

  await writeFile(join(metricsDir, 'index.html'), `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Live Cache Telemetry</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;width:100vw;height:100vh;background:#0f172a;color:#f8fafc;font:16px/1.5 system-ui,sans-serif;padding:44px 56px;display:grid;grid-template-columns:1.1fr 1fr;gap:32px;align-items:center}
  h1{margin:0 0 12px;font-size:32px}
  p{margin:0 0 18px;color:#cbd5e1}
  .metric-card{padding:20px;border-radius:14px;background:#1e293b;border:1px solid #334155}
  .metric-val{font:700 42px/1.1 ui-monospace,monospace;color:#34d399}
  .video-box{border-radius:16px;overflow:hidden;border:1px solid #334155;background:#020617}
  video{display:block;width:100%;height:auto}
</style>
</head>
<body>
  <div>
    <h1 id="metrics-title">Synchronized Embedded Video</h1>
    <p>HTML views can embed native <code>&lt;video&gt;</code> elements synchronized to the master timeline via <code>media[]</code> segments.</p>
    <div id="hit-rate-card" class="metric-card">
      <div>Edge Cache Hit Ratio</div>
      <div class="metric-val">99.4%</div>
    </div>
  </div>
  <div class="video-box">
    <video id="embedded-telemetry" src="../../assets/telemetry-feed.mp4" playsinline muted preload="auto"></video>
  </div>
  ${htmlBridgeScript()}
</body>
</html>\n`)

  const manifest = {
    version: 1,
    title: 'HTML Views & Live DOM Effects',
    description: 'Multi-folder HTML views speaking the webvideo:* postMessage protocol with embedded video sync and vector DOM effects.',
    lang: 'en',
    background: '#0d1524',
    accent: '#38bdf8',
    generated_at: ISO_NOW,
    viewport: { width: 1280, height: 720 },
    duration_ms: 12000,
    visuals: [
      {
        id: 'arch-view',
        kind: 'html',
        src: 'views/architecture/index.html',
        title: 'HTTP Edge Caching Pipeline',
        view: 'cache',
        steps: [
          { at_ms: 0, step: 0 },
          { at_ms: 2500, step: 1 },
          { at_ms: 5000, step: 2 },
        ],
        interactive_on_pause: true,
        start_ms: 0,
        end_ms: 7500,
      },
      {
        id: 'metrics-view',
        kind: 'html',
        src: 'views/metrics/index.html',
        title: 'Live Cache Telemetry',
        view: 'telemetry',
        media: [{
          target: '#embedded-telemetry',
          segments: [
            { start_ms: 7500, end_ms: 10000, trim_start_ms: 0, rate: 1, muted: true },
            { start_ms: 10600, end_ms: 12000, trim_start_ms: 2500, rate: 1.25, muted: true },
          ],
        }],
        interactive_on_pause: true,
        start_ms: 7500,
        end_ms: 12000,
        enter: { type: 'fade', duration_ms: 220 },
      },
    ],
    audio: [
      { id: 'sfx-step-1', kind: 'sfx', src: 'assets/chime.wav', start_ms: 2500, end_ms: 2720, duration_ms: 220, volume: 0.35 },
      { id: 'sfx-step-2', kind: 'sfx', src: 'assets/chime.wav', start_ms: 7500, end_ms: 7720, duration_ms: 220, volume: 0.35 },
    ],
    effects: [
      {
        id: 'hl-headline',
        kind: 'highlight',
        visual: 'arch-view',
        start_ms: 300,
        end_ms: 2400,
        target: { selector: '#cache-headline', box: { x: 0.04, y: 0.14, width: 0.72, height: 0.08 } },
        color: '#fde047',
        opacity: 0.32,
        words: [
          { index: 0, start_ms: 350, end_ms: 650 },
          { index: 1, start_ms: 650, end_ms: 950 },
          { index: 2, start_ms: 950, end_ms: 1300 },
        ],
      },
      {
        id: 'ul-edge',
        kind: 'underline',
        visual: 'arch-view',
        start_ms: 2600,
        end_ms: 4800,
        target: { selector: '#node-edge h2', box: { x: 0.36, y: 0.32, width: 0.22, height: 0.05 } },
        color: '#38bdf8',
        opacity: 0.95,
        width: 4,
      },
      {
        id: 'arrow-flow',
        kind: 'arrow',
        visual: 'arch-view',
        start_ms: 2800,
        end_ms: 5200,
        from: { target: { selector: '#node-client', box: { x: 0.05, y: 0.3, width: 0.28, height: 0.36 } }, anchor: 'right' },
        to: { target: { selector: '#node-edge', box: { x: 0.36, y: 0.3, width: 0.28, height: 0.36 } }, anchor: 'left' },
        color: '#d8ff69',
        opacity: 0.92,
        width: 4,
        curve: -0.15,
      },
      {
        id: 'spot-origin',
        kind: 'spotlight',
        visual: 'arch-view',
        start_ms: 5100,
        end_ms: 7300,
        targets: [{ selector: '#node-origin', box: { x: 0.67, y: 0.28, width: 0.28, height: 0.38 } }],
        opacity: 0.58,
        shape: 'rounded-rect',
        radius: 16,
      },
      {
        id: 'laser-sweep',
        kind: 'laser',
        visual: 'metrics-view',
        start_ms: 7800,
        end_ms: 10200,
        points: [
          { x: 0.14, y: 0.58 },
          { x: 0.36, y: 0.64 },
          { x: 0.72, y: 0.48 },
        ],
        color: '#f43f5e',
        opacity: 0.95,
        radius: 7,
        interpolation: 'smooth',
      },
      {
        id: 'stamp-hit',
        kind: 'stamp',
        visual: 'metrics-view',
        start_ms: 8800,
        end_ms: 11800,
        target: { selector: '#hit-rate-card', box: { x: 0.05, y: 0.54, width: 0.42, height: 0.22 } },
        anchor: 'top-right',
        icon: 'check',
        text: '99.4% HIT',
        color: '#34d399',
        background: '#0f172a',
        motion: 'pop',
      },
    ],
    chapters: [
      {
        id: 'architecture',
        index: 1,
        title: 'HTTP Edge Caching Pipeline',
        start_ms: 0,
        end_ms: 7500,
        transcript: [],
        snippets: [{
          kind: 'code',
          language: 'js',
          label: 'Bridge listener',
          code: "window.addEventListener('message', e => {\n  if (e.data?.type === 'webvideo:step') applyState(e.data.view, e.data.step);\n});",
        }],
        links: [{ label: 'HTML bridge spec', url: 'https://webvideo.dev/spec.html#html-view-bridge-protocol-postmessage' }],
      },
      {
        id: 'telemetry',
        index: 2,
        title: 'Synchronized Embedded Video',
        start_ms: 7500,
        end_ms: 12000,
        transcript: [],
        snippets: [{
          kind: 'code',
          language: 'json',
          label: 'Embedded media sync',
          code: JSON.stringify({ target: '#embedded-telemetry', segments: [{ start_ms: 7500, end_ms: 10000, rate: 1 }] }, null, 2),
        }],
        links: [],
      },
    ],
    files: await collectFilesInventory(folder),
  }
  return manifest
}

// --- 3. Overlapping Layers, PiP & Path Motion (examples/layers-and-motion/) ---

export async function layersAndMotionExample(folder) {
  const assetsDir = join(folder, 'assets')
  const badgeDir = join(folder, 'views/badge')
  await mkdir(assetsDir, { recursive: true })
  await mkdir(badgeDir, { recursive: true })

  await copyFile(join(import.meta.dirname, 'assets/clip-stage.mp4'), join(assetsDir, 'clip-stage.mp4'))
  await copyFile(join(import.meta.dirname, 'assets/clip-pip.mp4'), join(assetsDir, 'clip-pip.mp4'))
  await copyFile(join(import.meta.dirname, '1_jackson_0.wav'), join(assetsDir, 'speech-1.wav'))
  await copyFile(join(import.meta.dirname, '2_jackson_0.wav'), join(assetsDir, 'speech-2.wav'))
  await writeFile(join(assetsDir, 'bed.wav'), makeAmbientBedWav(10))
  await writeFile(join(assetsDir, 'heatmap.png'), makeHeatmapPng())

  await writeFile(join(assetsDir, 'callout.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 220">
  <rect width="400" height="220" rx="18" fill="#111827" stroke="#60a5fa" stroke-width="3"/>
  <text x="26" y="54" fill="#60a5fa" font-family="system-ui,sans-serif" font-size="18" font-weight="700">SVG LAYER · z = 10</text>
  <text x="26" y="102" fill="#f8fafc" font-family="system-ui,sans-serif" font-size="24" font-weight="700">Curved Path Motion</text>
  <text x="26" y="144" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="16">Catmull-Rom smooth spline</text>
  <text x="26" y="172" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="16">over concurrent video + image</text>
</svg>\n`)

  await writeFile(join(badgeDir, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><style>
body{margin:0;width:100vw;height:100vh;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,0.88);color:#e2e8f0;font:700 14px/1 system-ui,sans-serif;border:1px solid #334155;border-radius:10px}
span{color:#34d399;margin-right:8px}
</style></head><body><span>●</span>FRAME-PINNED HUD (HTML)</body></html>\n`)

  const manifest = {
    version: 1,
    title: 'Overlapping Layers, PiP & Path Motion',
    description: 'Concurrent video, image, SVG, and HTML layers with circular PiP morph, smooth spline path motion, camera pan/zoom, and soundtrack ducking.',
    lang: 'en',
    background: '#0b0f19',
    accent: '#60a5fa',
    generated_at: ISO_NOW,
    viewport: { width: 1280, height: 720 },
    duration_ms: 10000,
    visuals: [
      {
        id: 'stage-video',
        kind: 'video',
        src: 'assets/clip-stage.mp4',
        title: 'Primary Video Layer',
        muted: true,
        start_ms: 0,
        end_ms: 10000,
        z: 0,
        space: 'stage',
        fit: 'cover',
        segments: [
          { start_ms: 0, end_ms: 5500, trim_start_ms: 0, rate: 1, muted: true },
          { start_ms: 6200, end_ms: 10000, trim_start_ms: 1500, rate: 1, muted: true },
        ],
      },
      {
        id: 'heatmap-crop',
        kind: 'image',
        src: 'assets/heatmap.png',
        title: 'Cropped Image Layer',
        start_ms: 1500,
        end_ms: 8500,
        z: 5,
        space: 'stage',
        box: { x: 0.05, y: 0.56, width: 0.34, height: 0.34 },
        fit: 'cover',
        radius: 0.06,
        shadow: true,
        crop: { x: 0, y: 0, width: 0.7, height: 0.7 },
        enter: { type: 'slide-up', duration_ms: 300 },
        exit: { type: 'fade', duration_ms: 250 },
        motion: {
          interpolation: 'linear',
          keyframes: [
            { at_ms: 1500, crop: { x: 0, y: 0, width: 0.7, height: 0.7 } },
            { at_ms: 8500, crop: { x: 0.3, y: 0.3, width: 0.7, height: 0.7 }, easing: 'ease-in-out' },
          ],
        },
      },
      {
        id: 'svg-spline',
        kind: 'svg',
        src: 'assets/callout.svg',
        title: 'Smooth Path SVG Callout',
        start_ms: 1000,
        end_ms: 9000,
        z: 10,
        space: 'stage',
        box: { x: 0.06, y: 0.12, width: 0.32, height: 0.31 },
        shadow: true,
        enter: { type: 'scale', duration_ms: 260 },
        exit: { type: 'fade', duration_ms: 260 },
        motion: {
          interpolation: 'smooth',
          keyframes: [
            { at_ms: 1000, x: 0.06, y: 0.12 },
            { at_ms: 4500, x: 0.36, y: 0.28, easing: 'ease-in-out' },
            { at_ms: 8500, x: 0.56, y: 0.12, easing: 'ease-in-out' },
          ],
        },
      },
      {
        id: 'pip-video',
        kind: 'video',
        src: 'assets/clip-pip.mp4',
        title: 'Fullscreen-to-Circular PiP',
        muted: true,
        start_ms: 0,
        end_ms: 10000,
        z: 20,
        space: 'frame',
        box: { x: 0, y: 0, width: 1, height: 1 },
        fit: 'cover',
        radius: 0,
        shadow: true,
        motion: {
          interpolation: 'linear',
          keyframes: [
            { at_ms: 0, box: { x: 0.0, y: 0.0, width: 1.0, height: 1.0 }, radius: 0 },
            { at_ms: 1400, box: { x: 0.78, y: 0.62, width: 0.18, height: 0.32 }, radius: 0.5, easing: 'ease-in-out' },
            { at_ms: 10000, box: { x: 0.78, y: 0.62, width: 0.18, height: 0.32 }, radius: 0.5 },
          ],
        },
      },
      {
        id: 'hud-badge',
        kind: 'html',
        src: 'views/badge/index.html',
        title: 'Frame HUD Badge',
        interactive_on_pause: false,
        start_ms: 0,
        end_ms: 10000,
        z: 25,
        space: 'frame',
        box: { x: 0.03, y: 0.04, width: 0.24, height: 0.065 },
        radius: 0.25,
        shadow: true,
      },
    ],
    audio: [
      { id: 'sp-1', kind: 'speech', src: 'assets/speech-1.wav', start_ms: 1800, end_ms: 2317, duration_ms: 517, speaker: 'Narrator', text: 'One' },
      { id: 'sp-2', kind: 'speech', src: 'assets/speech-2.wav', start_ms: 5600, end_ms: 6099, duration_ms: 499, speaker: 'Narrator', text: 'Two' },
    ],
    soundtrack: {
      src: 'assets/bed.wav',
      duration_ms: 10000,
      volume: 0.55,
      fade_in_ms: 500,
      fade_out_ms: 800,
      ducking: { gain: 0.25, attack_ms: 150, release_ms: 350 },
    },
    camera: [
      {
        id: 'cam-heatmap',
        start_ms: 3200,
        end_ms: 6800,
        target: { box: { x: 0.04, y: 0.42, width: 0.52, height: 0.52 } },
        transition_ms: 450,
        easing: 'ease-in-out',
      },
    ],
    chapters: [
      {
        id: 'pip-morph',
        index: 1,
        title: 'Fullscreen-to-PiP Morph',
        start_ms: 0,
        end_ms: 3200,
        transcript: [],
        snippets: [{
          kind: 'code',
          language: 'json',
          label: 'PiP motion keyframes',
          code: JSON.stringify({ radius: 0.5, space: 'frame', z: 20 }, null, 2),
        }],
        links: [],
      },
      {
        id: 'camera-and-spline',
        index: 2,
        title: 'Stage Camera & Spline Motion',
        start_ms: 3200,
        end_ms: 10000,
        transcript: [],
        snippets: [],
        links: [],
      },
    ],
    files: await collectFilesInventory(folder),
  }
  return manifest
}

// --- 4. Image Frame Sequences, Cursor, Cuts & Interactions (examples/interactive-tour/) ---

export async function interactiveTourExample(folder) {
  const assetsDir = join(folder, 'assets')
  await mkdir(assetsDir, { recursive: true })

  const palette = [
    [56, 189, 248],
    [52, 211, 153],
    [251, 191, 36],
    [167, 139, 250],
  ]
  for (let i = 0; i < 4; i++) {
    await writeFile(join(assetsDir, `frame-${i + 1}.png`), makeDashboardFramePng(i, palette[i]))
  }
  await writeFile(join(assetsDir, 'click.wav'), makeChimeWav(0.14, 1046))

  const manifest = {
    version: 1,
    title: 'Interactive Dashboard Tour',
    description: 'Timed image frames with a bound cursor effect, named cuts (Overview vs Full), and stage hotspot, choice, and CTA interactions.',
    lang: 'en',
    background: '#0b0f19',
    accent: '#38bdf8',
    generated_at: ISO_NOW,
    viewport: { width: 1280, height: 720 },
    duration_ms: 12000,
    visuals: [
      {
        id: 'dashboard-frames',
        kind: 'image',
        title: 'Dashboard State Sequence',
        start_ms: 0,
        end_ms: 12000,
        frames: [
          { at_ms: 0, src: 'assets/frame-1.png' },
          { at_ms: 3000, src: 'assets/frame-2.png' },
          { at_ms: 6000, src: 'assets/frame-3.png' },
          { at_ms: 9000, src: 'assets/frame-4.png' },
        ],
      },
    ],
    audio: [
      { id: 'click-1', kind: 'sfx', src: 'assets/click.wav', start_ms: 2800, end_ms: 2940, duration_ms: 140, volume: 0.4 },
      { id: 'click-2', kind: 'sfx', src: 'assets/click.wav', start_ms: 5800, end_ms: 5940, duration_ms: 140, volume: 0.4 },
    ],
    effects: [
      {
        id: 'tour-cursor',
        kind: 'cursor',
        visual: 'dashboard-frames',
        start_ms: 0,
        end_ms: 12000,
        color: '#38bdf8',
        samples: [
          { at_ms: 0, x: 0.12, y: 0.27 },
          { at_ms: 2800, x: 0.12, y: 0.42 },
          { at_ms: 5800, x: 0.12, y: 0.58 },
          { at_ms: 8800, x: 0.56, y: 0.78 },
          { at_ms: 11800, x: 0.78, y: 0.42 },
        ],
        clicks: [
          { at_ms: 2800, x: 0.12, y: 0.42, duration_ms: 480 },
          { at_ms: 5800, x: 0.12, y: 0.58, duration_ms: 480 },
          { at_ms: 8800, x: 0.56, y: 0.78, duration_ms: 480 },
        ],
      },
    ],
    chapters: [
      { id: 'overview', index: 1, title: 'Cluster Summary', start_ms: 0, end_ms: 3000, transcript: [], snippets: [], links: [] },
      { id: 'latency', index: 2, title: 'Latency Percentiles', start_ms: 3000, end_ms: 6000, transcript: [], snippets: [], links: [] },
      { id: 'throughput', index: 3, title: 'Throughput Bars', start_ms: 6000, end_ms: 9000, transcript: [], snippets: [], links: [] },
      { id: 'alerts', index: 4, title: 'Alert Routing', start_ms: 9000, end_ms: 12000, transcript: [], snippets: [], links: [] },
    ],
    cuts: [
      { id: 'overview', label: 'Overview (6s)', chapters: ['overview', 'alerts'] },
      { id: 'metrics', label: 'Metrics Only', chapters: ['latency', 'throughput'] },
    ],
    interactions: [
      {
        id: 'hs-continue',
        start_ms: 2400,
        end_ms: 3400,
        visual: 'dashboard-frames',
        pause: 'start',
        kind: 'hotspot',
        label: 'Inspect latency',
        target: { box: { x: 0.72, y: 0.34, width: 0.14, height: 0.14 } },
        action: { type: 'seek', chapter: 'latency' },
      },
      {
        id: 'choice-branch',
        start_ms: 8200,
        end_ms: 9200,
        pause: 'end',
        kind: 'choice',
        label: 'Choose your next section',
        target: { box: { x: 0.5, y: 0.5, width: 0.01, height: 0.01 } },
        choices: [
          { label: 'Continue to Alert Routing', chapter: 'alerts' },
          { label: 'Revisit Cluster Summary', chapter: 'overview' },
        ],
      },
      {
        id: 'cta-spec',
        start_ms: 9500,
        end_ms: 12000,
        kind: 'cta',
        label: 'Read WebVideo 1.0 Spec ↗',
        target: { box: { x: 0.5, y: 0.84, width: 0.01, height: 0.01 } },
        action: { type: 'link', url: 'https://webvideo.dev/spec.html' },
      },
    ],
    files: await collectFilesInventory(folder),
  }
  return manifest
}

// --- 5. Multi-Language & Captions (examples/localization/) ---

export async function localizationExample(folder) {
  const assetsDir = join(folder, 'assets')
  await mkdir(assetsDir, { recursive: true })

  // Shared language-neutral visual & audio assets
  for (let i = 0; i < 3; i++) {
    await writeFile(join(assetsDir, `step-${i + 1}.svg`), geometryDiagramSvg(i, ['01', '02', '03']))
    await copyFile(join(import.meta.dirname, `${i + 1}_jackson_0.wav`), join(assetsDir, `digit-${i + 1}.wav`))
  }

  const enVtt = `WEBVTT\n\n00:00.250 --> 00:02.500\nOne: a single point defines coordinates.\n\n00:03.250 --> 00:05.500\nTwo: two points form a segment.\n\n00:06.250 --> 00:08.500\nThree: three points close a triangle.\n`
  const deVtt = `WEBVTT\n\n00:00.250 --> 00:02.500\nEins: ein einzelner Punkt definiert Koordinaten.\n\n00:03.250 --> 00:05.500\nZwei: zwei Punkte bilden eine Strecke.\n\n00:06.250 --> 00:08.500\nDrei: drei Punkte schließen ein Dreieck.\n`
  await writeFile(join(assetsDir, 'captions-en.vtt'), enVtt)
  await writeFile(join(assetsDir, 'captions-de.vtt'), deVtt)

  const sharedVisuals = [
    { id: 'point', kind: 'svg', src: 'assets/step-1.svg', start_ms: 0, end_ms: 3000 },
    { id: 'line', kind: 'svg', src: 'assets/step-2.svg', start_ms: 3000, end_ms: 6000, enter: { type: 'fade', duration_ms: 180 } },
    { id: 'triangle', kind: 'svg', src: 'assets/step-3.svg', start_ms: 6000, end_ms: 9000, enter: { type: 'fade', duration_ms: 180 } },
  ]
  const sharedAudio = [
    { id: 'a1', kind: 'speech', src: 'assets/digit-1.wav', start_ms: 250, end_ms: 767, duration_ms: 517 },
    { id: 'a2', kind: 'speech', src: 'assets/digit-2.wav', start_ms: 3250, end_ms: 3749, duration_ms: 499 },
    { id: 'a3', kind: 'speech', src: 'assets/digit-3.wav', start_ms: 6250, end_ms: 6736, duration_ms: 486 },
  ]
  const sharedLocales = [
    { lang: 'en', label: 'English', src: 'webvideo.json' },
    { lang: 'de', label: 'Deutsch', src: 'webvideo.de.json' },
  ]

  const enCues = [
    { index: 1, start_ms: 250, end_ms: 2500, text: 'One: a single point defines coordinates.' },
    { index: 2, start_ms: 3250, end_ms: 5500, text: 'Two: two points form a segment.' },
    { index: 3, start_ms: 6250, end_ms: 8500, text: 'Three: three points close a triangle.' },
  ]
  const deCues = [
    { index: 1, start_ms: 250, end_ms: 2500, text: 'Eins: ein einzelner Punkt definiert Koordinaten.' },
    { index: 2, start_ms: 3250, end_ms: 5500, text: 'Zwei: zwei Punkte bilden eine Strecke.' },
    { index: 3, start_ms: 6250, end_ms: 8500, text: 'Drei: drei Punkte schließen ein Dreieck.' },
  ]

  const files = await collectFilesInventory(folder)

  const manifestEn = {
    version: 1,
    title: 'Multi-Language Geometry (EN)',
    description: 'Sibling webvideo.json and webvideo.de.json sharing neutral assets with multi-track captions.',
    lang: 'en',
    background: '#101820',
    accent: '#d8ff69',
    generated_at: ISO_NOW,
    viewport: { width: 1280, height: 720 },
    duration_ms: 9000,
    visuals: sharedVisuals,
    audio: sharedAudio,
    captions: [
      { lang: 'en', label: 'English', default: true, vtt: 'assets/captions-en.vtt', cues: enCues },
      { lang: 'de', label: 'Deutsch', vtt: 'assets/captions-de.vtt', cues: deCues },
    ],
    chapters: [
      { id: 'point', index: 1, title: 'Point', start_ms: 0, end_ms: 3000, transcript: [{ id: 't1', start_ms: 250, end_ms: 2500, text: enCues[0].text, words: [] }], snippets: [], links: [] },
      { id: 'line', index: 2, title: 'Line segment', start_ms: 3000, end_ms: 6000, transcript: [{ id: 't2', start_ms: 3250, end_ms: 5500, text: enCues[1].text, words: [] }], snippets: [], links: [] },
      { id: 'triangle', index: 3, title: 'Triangle', start_ms: 6000, end_ms: 9000, transcript: [{ id: 't3', start_ms: 6250, end_ms: 8500, text: enCues[2].text, words: [] }], snippets: [], links: [] },
    ],
    locales: sharedLocales,
    files,
  }

  const manifestDe = {
    version: 1,
    title: 'Mehrsprachige Geometrie (DE)',
    description: 'Sprachvariante webvideo.de.json mit geteilten Assets und mehrsprachigen Untertiteln.',
    lang: 'de',
    background: '#101820',
    accent: '#d8ff69',
    generated_at: ISO_NOW,
    viewport: { width: 1280, height: 720 },
    duration_ms: 9000,
    visuals: sharedVisuals,
    audio: sharedAudio,
    captions: [
      { lang: 'de', label: 'Deutsch', default: true, vtt: 'assets/captions-de.vtt', cues: deCues },
      { lang: 'en', label: 'English', vtt: 'assets/captions-en.vtt', cues: enCues },
    ],
    chapters: [
      { id: 'point', index: 1, title: 'Punkt', start_ms: 0, end_ms: 3000, transcript: [{ id: 't1', start_ms: 250, end_ms: 2500, text: deCues[0].text, words: [] }], snippets: [], links: [] },
      { id: 'line', index: 2, title: 'Strecke', start_ms: 3000, end_ms: 6000, transcript: [{ id: 't2', start_ms: 3250, end_ms: 5500, text: deCues[1].text, words: [] }], snippets: [], links: [] },
      { id: 'triangle', index: 3, title: 'Dreieck', start_ms: 6000, end_ms: 9000, transcript: [{ id: 't3', start_ms: 6250, end_ms: 8500, text: deCues[2].text, words: [] }], snippets: [], links: [] },
    ],
    locales: sharedLocales,
    files,
  }

  return { manifestEn, manifestDe }
}
