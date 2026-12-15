import { cp, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { collectFilesInventory, htmlBridgeScript } from './manifest.mjs'
import { narration } from './narration.mjs'

const sections = [
  ['surface', 'Beneath the surface', 9000],
  ['layers', 'Build the scene', 12000],
  ['labels', 'Select live text', 8500],
  ['camera', 'Move the camera', 11000],
  ['audio', 'Hear the cues', 14500],
  ['explore', 'Choose a detail', 9600],
  ['code', 'Copy and share', 8500],
  ['finale', 'One timeline', 9400],
]
const mint = '#85f5d2'
const amber = '#ffae6c'
const box = (x, y, width, height) => ({ x, y, width, height })
const target = (...args) => ({ box: box(...args) })
const fade = duration_ms => ({ type: 'fade', duration_ms })
const snippet = (label, data) => ({ kind: 'code', language: 'json', label, code: JSON.stringify(data, null, 2) })

function fieldNotes(transcript) {
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Field notes</title>
<style>
*{box-sizing:border-box}
html,body{background:transparent;color-scheme:light dark}
body{margin:0;color:#fcf9eb;overflow:hidden;font:3vw/1.3 system-ui,sans-serif}
main{height:100vh;padding:12vh 7vw;background:linear-gradient(90deg,#021325ed,#021325ad 39%,transparent 68%)}
small{font:600 1.65vw monospace;letter-spacing:.18em;color:${mint}}
h1{width:fit-content;font:italic 7.4vw/1 Georgia,serif;margin:6vh 0 2vh;letter-spacing:-.05em}
p{margin:0;font:2vw monospace;color:#ffbe87}
article{margin-top:5vh;width:40vw;font-size:2.55vw;line-height:1.48}
article div+div{margin-top:2vh}
[data-step]{opacity:0;transition:opacity .32s}
.visible{opacity:1} ::selection{background:#ffbf88;color:#081427}
</style><main><small>04 / LIVE HTML</small><h1 id="name">Sea nettle</h1>
<p>Chrysaora</p><article><div id="spoken">${transcript[0].text}</div>
<div data-step="1" id="instruction">${transcript.slice(1).map(phrase => phrase.text).join(' ')}</div></article></main>
${htmlBridgeScript()}</html>`
}

const titles = {
  surface: ['WEBVIDEO    /    A FIELD GUIDE', 'Beneath', 'the surface'],
  layers: ['01    /    MP4', 'Moving', 'water'],
  photo: ['02    /    JPEG', 'Still', 'image'],
  vector: ['03    /    SVG', 'Vector', 'outline'],
  camera: ['05    /    CAMERA', 'Closer', 'still'],
  audio: ['06    /    WEB AUDIO', 'Listen', 'closely'],
  explore: ['07    /    INTERACTION', 'Your', 'dive'],
  code: ['08    /    THE SOURCE', 'Take the', 'code'],
  finale: ['WEBVIDEO.JSON', 'One', 'timeline'],
  end: ['THE INTERACTIVE VIDEO FORMAT', 'WebVideo', ''],
}

function lettering([tag, first, second]) {
  return `<defs><linearGradient id="veil"><stop stop-color="#021124" stop-opacity=".93"/><stop offset="1" stop-color="#021124" stop-opacity="0"/></linearGradient></defs>
    <rect width="900" height="720" fill="url(#veil)"/>
    <text x="84" y="146" font-size="21" font-family="monospace" letter-spacing="3.5" fill="${mint}">${tag}</text>
    <g font-family="Georgia,serif" font-size="112" letter-spacing="-5" fill="#fff9ed">
      <text x="76" y="300" ${second ? '' : 'font-family="system-ui,sans-serif" font-weight="750" font-size="96"'}>${first}</text>
      <text x="76" y="406" font-style="italic" fill="${amber}">${second}</text>
    </g>
    <path d="M86 ${second ? 475 : 350}H168" stroke="${mint}" stroke-width="4"/>`
}

function voiceTrack(i, chapter, audio, captions) {
  const { duration, phrases } = narration[i]
  const origin = chapter.start_ms + 470
  // Leave the stage to the three notes in the silence after "sound".
  const breakAt = chapter.id === 'audio' ? 5100 : duration
  const clock = t => origin + t + (t >= breakAt && breakAt < duration ? 2750 : 0)
  for (const trim of breakAt < duration ? [0, breakAt] : [0]) {
    const length = trim ? duration - trim : breakAt
    const text = phrases.filter(([, times]) => times[0] >= trim && times[0] < trim + length).map(([line]) => line).join(' ')
    audio.push({ kind: 'speech', id: 'voice-' + i + '-' + trim, src: 'assets/voice' + i + '.mp3',
      start_ms: clock(trim), end_ms: clock(trim) + length, trim_start_ms: trim, duration_ms: duration, text, speaker: 'Kore' })
  }
  for (const [j, [text, times]] of phrases.entries()) {
    const next = phrases[j+1]?.[1][0] ?? duration - 200
    const start_ms = clock(times[0])
    const end_ms = Math.min(clock(next), clock(times.at(-1)) + 1250)
    const words = text.split(' ').map((word, k) => ({
      text: word, start_ms: clock(times[k]), end_ms: k+1 < times.length ? clock(times[k+1]) : end_ms,
    }))
    chapter.transcript.push({ id: chapter.id + '-' + j, text, start_ms, end_ms, words })
    captions.push({ index: captions.length + 1, start_ms, end_ms, text })
  }
}

// Artwork: Nano Banana 3. English narration: Gemini 3.1 Flash TTS, Kore.
export async function diveExample(folder) {
  const assets = join(folder, 'assets')
  await cp(join(import.meta.dirname, 'dive'), assets, { recursive: true })
  await mkdir(join(folder, 'views/notes'), { recursive: true })
  const audio = [], captions = [], visuals = [], effects = []
  let duration_ms = 0
  const chapters = sections.map(([id, title, length], i) => {
    const start_ms = duration_ms
    duration_ms += length
    const chapter = { id, title, index: i+1, start_ms, end_ms: duration_ms, transcript: [], snippets: [], links: [] }
    voiceTrack(i, chapter, audio, captions)
    return chapter
  })
  const [intro, layers, labels, camera, sound, explore, code, finale] = chapters
  const layer = (id, kind, src, start_ms, end_ms, z, options = {}) => {
    const visual = { id, kind, src: 'assets/' + src, start_ms, end_ms, z, ...options }
    visuals.push(visual)
    return visual
  }
  const svg = (name, body, viewBox = '0 0 1280 720') => writeFile(join(assets, name+'.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`)
  for (const [name, title] of Object.entries(titles)) await svg(name, lettering(title))
  function title(name, start, end) {
    return layer(name, 'svg', name+'.svg', start, end, 10, { space: 'frame',
      ...(start ? { enter: fade(360) } : {}), exit: fade(400) })
  }

  const segments = []
  for (let t = 0; t < duration_ms; t += 12000) {
    segments.push({ start_ms: t, end_ms: Math.min(t+12000, duration_ms), trim_start_ms: 0, rate: 1 })
  }
  const water = layer('water', 'video', 'water.mp4', 0, duration_ms, 0, { muted: true, fit: 'cover', segments })
  const photoAt = layers.transcript[2].words.at(-1).start_ms
  const traceAt = layers.transcript[3].words[1].start_ms
  layer('cover', 'image', 'cover.jpg', 0, intro.end_ms, 1, { exit: fade(950),
    motion: { keyframes: [{ at_ms: 0, scale: 1, opacity: .96 }, { at_ms: intro.end_ms, scale: 1.065, opacity: .84 }] } })
  title('surface', 0, intro.end_ms)
  intro.snippets.push(snippet('Background video', water))
  title('layers', layers.start_ms, photoAt)
  title('photo', photoAt, traceAt)
  title('vector', traceAt, labels.start_ms)
  const photo = layer('nettle', 'image', 'cover.jpg', photoAt, camera.end_ms, 1, { enter: fade(680), exit: fade(850), opacity: .93 })
  await svg('outline', `<path d="M434 139 C431 110 446 93 482 75 C523 48 563 50 600 65 C651 81 674 117 688 174 Q699 222 650 231 Q605 189 548 167 Q493 146 454 164 Q435 157 434 139Z"
    fill="#85f5d21c" stroke="${mint}" stroke-width="2.2" stroke-dasharray="6 3"/>
    <path d="M651 230L715 283H760" fill="none" stroke="${mint}" stroke-width="1.6"/>
    <circle cx="651" cy="230" r="4" fill="${mint}"/><text x="760" y="306" text-anchor="end" fill="#fff" font-size="16" font-family="monospace">BELL</text>`, '0 0 800 450')
  const outline = layer('bell', 'svg', 'outline.svg', traceAt, labels.end_ms, 3, { enter: fade(500), exit: fade(420) })
  layers.snippets.push(snippet('Image and vector layers', [photo, outline]))
  effects.push({ id: 'trace', kind: 'laser', start_ms: traceAt, end_ms: traceAt+2850,
    points: [[.543,.31],[.558,.223],[.61,.156],[.687,.12],[.75,.145],[.82,.224],[.86,.386],[.85,.478],[.813,.51]].map(([x,y])=>({x,y})),
    interpolation: 'smooth', radius: 5, glow: 12, color: '#ffffff', opacity: .95, trail_ms: 540 })

  await writeFile(join(folder, 'views/notes/index.html'), fieldNotes(labels.transcript))
  const instructionAt = labels.transcript[1].start_ms
  const notes = layer('labels', 'html', '', labels.start_ms, labels.end_ms, 5, {
    src: 'views/notes/index.html', view: 'field-notes', steps: [{ at_ms: labels.start_ms, step: 0 }, { at_ms: instructionAt-300, step: 1 }],
    interactive_on_pause: true, enter: fade(320), exit: fade(460) })
  labels.snippets.push(snippet('Selectable HTML', notes))
  for (const [id, phrases, fallback] of [
    ['spoken', labels.transcript.slice(0, 1), target(.07, .51, .33, .06)],
    ['instruction', labels.transcript.slice(1), target(.07, .6, .39, .13)],
  ]) {
    const words = phrases.flatMap(phrase => phrase.words).map(({ start_ms, end_ms }, index) => ({
      index, start_ms, end_ms: Math.min(end_ms, start_ms + 115),
    }))
    const highlight = {
      id, kind: 'highlight', visual: notes.id, start_ms: words[0].start_ms, end_ms: phrases.at(-1).end_ms + 280,
      target: { selector: '#' + id, ...fallback }, words, color: id === 'spoken' ? mint : amber,
      radius: 3, padding: {x: .001, y: .002}, opacity: .38, out_ms: 240,
    }
    effects.push(highlight)
    labels.snippets.push(snippet('Highlight spoken words', highlight))
  }
  const liveAt = labels.transcript[0].words[3].start_ms
  const selectAt = labels.transcript[2].words[1].start_ms
  effects.push(
    { id: 'live', kind: 'underline', visual: notes.id, start_ms: liveAt, end_ms: labels.end_ms-500,
      target: {selector:'#name', ...target(.07,.26,.33,.13)}, width: 3, color: mint, opacity: .9 },
    { id: 'select', kind: 'cursor', visual: notes.id, start_ms: instructionAt, end_ms: labels.end_ms-500,
      color: mint, samples: [{at_ms:instructionAt,x:.44,y:.81},{at_ms:selectAt,x:.13,y:.73},{at_ms:labels.end_ms-600,x:.31,y:.72}] })

  const zoom = { id: 'push', start_ms: camera.start_ms+3000, end_ms: camera.end_ms, transition_ms: 2650,
    target: target(.52, .12, .43, .46), easing: 'ease-in-out' }
  title('camera', camera.start_ms, camera.end_ms)
  await svg('gauge', `<g stroke="#fff9ed">${Array.from({length:31},(_,i)=>`<path d="M1224 ${120+i*16}h-${i%5 ? 13 : 32}"/>`).join('')}</g>
    <path d="M1174 360h58" stroke="${mint}" stroke-width="5"/><text x="1160" y="369" text-anchor="end" fill="#fff" font-family="monospace" font-size="26">15 m</text>`)
  const gauge = layer('depth', 'svg', 'gauge.svg', camera.start_ms, camera.end_ms, 12, { space: 'frame', enter: fade(500), exit: fade(520) })
  const detail = layer('detail', 'image', 'detail.jpg', camera.start_ms, camera.start_ms+4100, 4, {
    box: box(.69,.58,.155,.276), fit: 'cover', radius: .5, shadow: true, enter: fade(400), exit: fade(580),
    motion: { interpolation: 'smooth', keyframes: [{at_ms:camera.start_ms,x:.53,y:.57},
      {at_ms:camera.start_ms+2000,x:.65,y:.49,scale:1.35},{at_ms:camera.start_ms+4100,x:.75,y:.3,scale:.82}] } })
  camera.snippets.push(snippet('Camera and fixed gauge', [zoom, gauge]), snippet('Macro lens', detail))

  const soundtrack = { src: 'assets/score.mp3', duration_ms: 24000, volume: .46,
    fade_in_ms: 1800, fade_out_ms: 2400, ducking: { gain: .23, attack_ms: 230, release_ms: 580 } }
  for (let t = 0; t < duration_ms; t += 24000) {
    audio.push({ id: 'current-'+t, kind: 'sfx', src: 'assets/current.mp3', duration_ms: 24000,
      start_ms: t, end_ms: Math.min(duration_ms, t+24000), volume: .16 })
  }
  title('audio', sound.start_ms, sound.end_ms)
  await svg('pulse', `<g fill="none" stroke="${mint}"><circle cx="100" cy="100" r="95" stroke-width="2"/>
    <circle cx="100" cy="100" r="66" stroke-width="4"/><circle cx="100" cy="100" r="29" fill="${mint}"/></g>`, '0 0 200 200')
  const notesAt = [5550, 6360, 7170].map(offset => sound.start_ms + offset)
  for (const [i, start_ms] of notesAt.entries()) {
    const end_ms = start_ms + 1250
    audio.push({ id: 'ping-'+i, kind: 'sfx', src: 'assets/ping'+i+'.mp3', start_ms, end_ms, duration_ms: 1250, volume: .54 })
    layer('pulse-'+i, 'svg', 'pulse.svg', start_ms, end_ms, 6, {
      box: box(.49+i*.13, [.51,.23,.38][i], .19, .338),
      motion: { keyframes: [{ at_ms: start_ms, scale: .2 }, { at_ms: end_ms, scale: 1.36, opacity: 0, easing: 'ease-out' }] } })
  }
  sound.snippets.push(snippet('Music and speech ducking', soundtrack), snippet('Synchronized note', audio.at(-1)))
  const reveal = notesAt[2]+1000
  layer('bloom', 'image', 'bloom.jpg', reveal, code.start_ms, 1, { enter: fade(1450), exit: fade(630), opacity: .9,
    motion: { keyframes: [{at_ms:reveal,scale:1.13},{at_ms:code.start_ms,scale:1}] } })
  title('explore', explore.start_ms, explore.end_ms)
  const interactions = [
    { id: 'macro', kind: 'hotspot', label: 'Zoom in', target: target(.71,.34,.025,.025), action: { type:'seek', chapter:'camera' },
      start_ms: labels.start_ms+850, end_ms: labels.end_ms-650 },
    { id: 'choose', kind: 'choice', label: 'Explore a layer', start_ms: explore.start_ms+1500, end_ms: explore.end_ms-380,
      target: target(.68,.44,.02,.02), choices: [
        { label: 'Trace the bell', at_ms: traceAt }, { label: 'Replay the sound', chapter: 'audio' }, { label: 'See the code', chapter: 'code' },
      ] },
    { id: 'spec', kind: 'cta', label: 'Read the specification ↗', start_ms: finale.start_ms+5050, end_ms: duration_ms,
      target: target(.135,.58,.02,.02), action: { type: 'link', url:'https://webvideo.dev/spec.html' } },
  ]
  explore.snippets.push(snippet('Viewer choice', interactions[1]))
  title('code', code.start_ms, code.end_ms)
  const embed = '<webvideo-player src="/examples/dive/" chapter="layers"></webvideo-player>'
  await svg('source', `<rect x="589" y="156" width="640" height="360" rx="18" fill="#04111e" stroke="#73a0ad"/>
    <g font-family="monospace" font-size="29" fill="#f3f6e8"><text x="636" y="222" font-size="21" fill="${mint}">INDEX.HTML</text>
    <text x="636" y="301">&lt;webvideo-player</text><text x="670" y="354" fill="${amber}">src="./webvideo.json"</text>
    <text x="670" y="407" fill="${mint}">chapter="layers"</text><text x="636" y="460">&gt;&lt;/webvideo-player&gt;</text></g>`)
  layer('source', 'svg', 'source.svg', code.start_ms, code.end_ms, 12, { space:'frame', enter:{type:'slide-up',duration_ms:420},exit:fade(400) })
  effects.push({ id:'chapter', kind:'arrow', visual:'source', start_ms:code.start_ms+3900,end_ms:code.end_ms-400,
    from:{x:.90,y:.49},to:{x:.742,y:.552},color:mint,opacity:1,width:3,curve:.25 })
  code.snippets.push({ kind:'code', language:'html', label:'Embed this chapter',
    code:'<script type="module" src="/player/v1/embed.js"></script>\n'+embed })
  code.links.push({ label:'Embedding guide', url:'https://webvideo.dev/embed.html' })
  layer('return', 'image', 'cover.jpg', finale.start_ms, duration_ms, 1, { enter: fade(630), opacity: .96 })
  title('finale', finale.start_ms, finale.start_ms+4500)
  title('end', finale.start_ms+4500, duration_ms)
  finale.links.push({ label:'WebVideo specification', url:'https://webvideo.dev/spec.html' })
  effects.push({id:'focus',kind:'spotlight',visual:'return',start_ms:finale.start_ms+550,end_ms:finale.start_ms+4000,
    targets:[target(.53,.095,.35,.47)],shape:'ellipse',opacity:.34,softness:22,in_ms:500,out_ms:600},
    {id:'ready',kind:'stamp',visual:'source',start_ms:code.start_ms+1500,end_ms:code.start_ms+3600,
      target:target(.866,.246,.04,.05),icon:'check',motion:'pop',color:mint})
  const byTime = (a,b) => a.start_ms-b.start_ms || (a.z ?? 0)-(b.z ?? 0)
  const described = [...captions, ...notesAt.map((start_ms,i) => ({start_ms,end_ms:start_ms+730,text:['[Low chime]','[Higher chime]','[High chime]'][i]}))]
    .sort(byTime).map((cue,i)=>({...cue,index:i+1}))
  return {
    version: 1, title: 'Beneath the Surface · WebVideo', lang: 'en', viewport: { width:1280, height:720 },
    duration_ms, background:'#021124', accent:'#85f5d2', visuals: visuals.sort(byTime), audio: audio.sort(byTime),
    soundtrack, effects: effects.sort(byTime), camera:[zoom], chapters, interactions,
    captions: [{ lang:'en', label:'English', cues:captions },{ lang:'en-x-sdh', label:'English CC', cues:described }],
    cuts: [{id:'short',label:'Highlights',chapters:['surface','layers','camera','finale']},
      {id:'build',label:'Developer cut',chapters:['labels','audio','code']}],
    files: await collectFilesInventory(folder),
  }
}
