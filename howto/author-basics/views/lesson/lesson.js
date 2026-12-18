const $ = selector => document.querySelector(selector)
const main = $('main')
const plane = $('#plane')
const route = $('#route')
const points = $('#points')
const peak = $('#peak')

// A step changes the excerpt. The master clock drives motion within the step.
const scenes = {
  outcome: { page: 1 },
  files: {
    page: 1, title: 'Start with three files.', file: 'flight/', context: 'Folder',
    code: `flight/
├── <b>webvideo.json</b>
└── <span id="assets">assets/</span>
    ├── range.svg
    └── plane.png`,
    hint: 'Download the pictures from Links.',
  },
  canvas: {
    page: 2, title: 'Set the canvas and clock.', context: 'Timeline',
    code: `<span id="viewport">"viewport"</span>: {
  "width": <span>1280</span>,
  "height": <span>720</span>
},
<span id="duration">"duration_ms": 6000</span>`,
    hint: 'Start included, end excluded.',
  },
  layers: {
    page: 2, title: 'Stack the pictures.', context: 'visuals',
    code: `"kind": <b>"svg"</b>,
"src": <b>"assets/range.svg"</b>,
"z": <span>0</span>`,
    hint: 'The background fades in first.',
  },
  front: {
    page: 2, title: 'Bring the plane forward.', context: 'visuals',
    code: `"kind": <b>"image"</b>,
"src": <b>"assets/plane.png"</b>,
<span id="stack">"z": 4</span>`,
    hint: 'Higher layers appear in front.',
  },
  box: {
    page: 2, title: 'Place the plane.', context: 'visuals',
    code: `<span id="bounds">"box"</span>: {
  "x": <span>0.05</span>, "y": <span>0.55</span>,
  "width": <span>0.14</span>,
  "height": <span>0.14</span>
}`,
    hint: 'Measure from the top left.',
    readout: '5% across   /   55% down',
  },
  direct: {
    page: 3, title: 'A straight line hits the ridge.', context: 'keyframes',
    code: `{ "at_ms": <span>0</span>,
  "x": <span>0.05</span>, "y": <span>0.55</span> },
{ "at_ms": <span>6000</span>,
  "x": <span>1.02</span>, "y": <span>0.55</span> }`,
    hint: 'Both ends have the same height.',
  },
  peak: {
    page: 3, title: 'Lift the middle keyframe.', context: 'keyframes',
    code: `{
  "at_ms": <span id="time">3000</span>,
  "x": <span>0.43</span>,
  <span id="height">"y": 0.12</span>
}`,
    hint: 'Smaller y values move the plane higher.',
  },
  smooth: {
    page: 3, title: 'Round the turn.', context: 'motion',
    code: `"interpolation": <b id="curve">"smooth"</b>`,
    hint: 'A smooth path takes three points.',
  },
  replay: {
    page: 3, title: 'Fly over the ridge.', context: 'Transitions',
    code: `"enter": {
  "type": <b>"slide-up"</b>,
  "duration_ms": <span>420</span>
}`,
    hint: 'Fade in the ridge. Slide in the plane.',
  },
  recede: {
    page: 3, title: 'Make the plane recede.', context: 'Last keyframe',
    code: `{
  "at_ms": <span>6000</span>,
  "x": <span>1.02</span>, "y": <span>0.55</span>,
  <span id="scale">"scale": 0.3</span>
}`,
    hint: 'Set x above 1 to fly past the right edge.',
  },
  check: {
    page: 4, title: 'Check the manifest.', file: 'Terminal', context: 'Schema',
    code: `npx ajv-cli validate \\
  --spec=draft7 \\
  -s webvideo.v1.json \\
  -d flight/webvideo.json
<b>flight/webvideo.json valid</b>`,
    hint: 'Run from the folder containing flight/.',
  },
  play: {
    page: 4, title: 'Check both pictures.', file: 'Terminal', context: 'Preview',
    code: `npx @webvideo/play ./flight`,
    hint: 'Open the printed URL in your browser.',
  },
  finish: {
    page: 4, title: 'Try a closer pass.', context: 'keyframes',
    code: `"at_ms": <span>3000</span>,
"x": <span>0.43</span>,
<span id="lower">"y": 0.30</span>`,
  },
}

scenes.assets = { ...scenes.files, page: 2 }

function resize() {
  main.style.transform = `scale(${innerWidth / 1280}, ${innerHeight / 720})`
}
addEventListener('resize', resize)
resize()

function show(step) {
  const scene = scenes[step]
  main.dataset.step = step
  $('#page').textContent = String(scene.page).padStart(2, '0')
  $('#opening').hidden = step !== 'outcome'
  $('#walkthrough').hidden = step === 'outcome'
  $('h2').textContent = scene.title ?? ''
  $('#filename').textContent = scene.file ?? 'webvideo.json'
  $('#context').textContent = scene.context ?? ''
  const code = document.createElement('code')
  if (scene.file === 'Terminal') code.className = 'terminal'
  code.innerHTML = scene.code ?? ''
  $('pre').replaceChildren(code)
  $('#hint').textContent = scene.hint ?? ''
  $('#readout').textContent = scene.readout ?? ''
  $('#ruler').hidden = step !== 'canvas'
  $('#result').hidden = ['outcome', 'replay', 'recede'].includes(step)
  plane.hidden = ['canvas', 'layers'].includes(step)
  plane.classList.toggle('box', step === 'box')
  const path = ['direct', 'peak', 'smooth', 'finish'].includes(step)
  route.style.display = points.style.display = path ? '' : 'none'
  peak.style.display = step === 'direct' ? 'none' : ''
  $('#previous').style.display = step === 'finish' ? '' : 'none'
}

function progress(ms, start, duration) {
  const t = Math.max(0, Math.min(1, (ms - start) / duration))
  return t * t * (3 - 2 * t)
}

function draw(step, ms) {
  let x = 0.43
  let y = 0.12
  if (step === 'files' || step === 'assets') {
    x = 0.68
    y = 0.21
  } else if (['box', 'front', 'direct'].includes(step)) {
    x = step === 'direct' ? 0.05 + 0.38 * progress(ms, 27300, 1750) : 0.05
    y = 0.55
  } else if (step === 'peak') {
    y = 0.55 - 0.43 * progress(ms, 33200, 1550)
  } else if (step === 'finish') {
    y += 0.18 * progress(ms, 54800, 1100)
    $('#readout').textContent = 'y = ' + y.toFixed(2)
  }
  const scale = ['files', 'assets'].includes(step) ? 1 : 1 - 0.35 * (x - 0.05) / 0.38
  plane.style.transform = `scale(${scale})`
  plane.style.left = x * 100 + '%'
  plane.style.top = y * 100 + '%'
  const middle = (y + 0.07) * 720
  peak.setAttribute('cy', middle)
  // Mirror the example's Catmull-Rom path, with repeated endpoints.
  const bend = step === 'smooth' ? progress(ms, 39000, 900) : step === 'finish' ? 1 : 0
  const shoulder = 446.4 + (middle - 446.4) * bend / 6
  const end = 1395.2  // Final box center at (1.02 + 0.07) × 1280.
  const offset = (end - 153.6) * bend / 6
  route.setAttribute('d', `M153.6 446.4 C${153.6 + (640 - 153.6) * bend / 6} ${shoulder} ${640 - offset} ${middle} 640 ${middle} S${end - (end - 640) * bend / 6} ${shoulder} ${end} 446.4`)
}

addEventListener('message', async event => {
  if (event.source !== parent || !event.data) return
  const msg = event.data
  const reply = data => parent.postMessage(data, event.origin === 'null' ? '*' : event.origin)
  if (msg.type === 'webvideo:step' && Object.hasOwn(scenes, msg.step)) {
    const changed = msg.step !== main.dataset.step
    if (changed) show(msg.step)
    draw(msg.step, msg.elapsedMs)
    if (changed) reply({ type: 'webvideo:applied', view: msg.view, step: msg.step })
  } else if (msg.type === 'webvideo:measure') {
    await document.fonts.ready
    if (msg.step !== main.dataset.step) return
    // A panel resize can change the viewport before its resize handler runs.
    // Normalize against the same rendered surface as the measured token.
    const surface = main.getBoundingClientRect()
    const geometry = {}
    for (const { id, target } of msg.targets) {
      if (!target.selector?.startsWith('#')) continue
      const node = document.getElementById(target.selector.slice(1))
      if (!node || !node.getClientRects().length) continue
      const { x, y, width, height } = node.getBoundingClientRect()
      geometry[id] = { box: { x: (x - surface.x) / surface.width, y: (y - surface.y) / surface.height,
        width: width / surface.width, height: height / surface.height } }
    }
    reply({ type: 'webvideo:geometry', requestId: msg.requestId, geometry })
  }
})
