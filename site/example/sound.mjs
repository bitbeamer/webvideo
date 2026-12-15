import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { collectFilesInventory, makeAmbientBedWav, makeChimeWav, minimalSteps } from './manifest.mjs'

const duration_ms = 12000
const viewport = { width: 1280, height: 720 }
const colors = { music: '#80adff', sfx: '#ffae58', speech: '#58ecc5' }
const ducking = { gain: .16, attack_ms: 160, release_ms: 440 }
const x = ms => 248 + 960 * ms / duration_ms

function timeline(audio) {
  const envelope = [[0, 0], [800, 1]]
  for (const clip of audio.filter(c => c.kind === 'speech')) {
    envelope.push([clip.start_ms - ducking.attack_ms, 1], [clip.start_ms, ducking.gain],
      [clip.end_ms, ducking.gain], [clip.end_ms + ducking.release_ms, 1])
  }
  envelope.push([10800, 1], [duration_ms, 0])
  return `<rect width="1280" height="720" fill="#101321"/>
    <text x="66" y="82" fill="#e1e6ff" letter-spacing="5" font-size="26">SOUND CHECK</text>
    ${[0, 3, 6, 9, 12].map(s => `<text x="${x(s*1000)}" y="336" fill="#b9bfd7" font-size="22" text-anchor="middle">${s}s</text>`).join('')}
    ${['Music', 'Chimes', 'Voice'].map((name, i) => `<rect x="248" y="${360+i*90}" width="960" height="74" rx="8" fill="#23293f"/>
      <text x="66" y="${408+i*90}" font-size="32" fill="#ffffff">${name}</text>`).join('')}
    <polygon points="${envelope.map(([t,g]) => x(t)+','+(428-60*g)).join(' ')}" fill="${colors.music}"/>
    ${audio.map(c => `<rect x="${x(c.start_ms)}" y="${c.kind === 'sfx' ? 456 : 546}" width="${x(c.end_ms)-x(c.start_ms)}" height="62" rx="6" fill="${colors[c.kind]}"/>`).join('')}`
}

export async function soundExample(folder) {
  const assets = join(folder, 'assets')
  await mkdir(assets, { recursive: true })
  const audio = []
  const cues = []
  const visuals = []
  const chapters = []
  const soundtrack = { src: 'assets/music.wav', duration_ms, volume: .9, fade_in_ms: 800, fade_out_ms: 1200, ducking }
  await writeFile(join(folder, soundtrack.src), makeAmbientBedWav(duration_ms / 1000))
  const svg = (id, body) => writeFile(join(assets, id+'.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" font-family="system-ui,sans-serif" font-weight="700">${body}</svg>`)

  for (const [i, step] of minimalSteps.entries()) {
    const start_ms = 1500 + i * 3200
    const voice = start_ms + 1250
    const note = [440, 554.37, 659.25][i]
    const chime = 'chime-' + (i + 1)
    const speech = 'voice-' + (i + 1)
    await writeFile(join(assets, chime+'.wav'), makeChimeWav(.55, note))
    await copyFile(join(import.meta.dirname, (i+1)+'_jackson_0.wav'), join(assets, speech+'.wav'))
    audio.push(
      { id: chime, kind: 'sfx', src: 'assets/'+chime+'.wav', start_ms, end_ms: start_ms+550, duration_ms: 550, volume: .7 },
      { id: speech, kind: 'speech', src: 'assets/'+speech+'.wav', start_ms: voice, end_ms: voice+step.duration,
        duration_ms: step.duration, text: step.word, speaker: 'Jackson' },
    )
  }

  await svg('mix', timeline(audio))
  await svg('needle', '<path d="M248 350V627" stroke="white" stroke-width="5"/><path d="M235 344H261L248 359Z" fill="white"/>')
  visuals.push(
    { id: 'mix', kind: 'svg', src: 'assets/mix.svg', start_ms: 0, end_ms: duration_ms, z: 0 },
    { id: 'needle', kind: 'svg', src: 'assets/needle.svg', start_ms: 0, end_ms: duration_ms, z: 1,
      motion: { keyframes: [{ at_ms: 0, x: 0 }, { at_ms: duration_ms, x: .75 }] } },
  )
  const events = [
    { id: 'intro', start_ms: 0, title: 'Fade in', kind: 'music' },
    ...audio.map(clip => ({ ...clip, title: clip.text ?? ['A4', 'C♯5', 'E5'][Number(clip.id.at(-1))-1] })),
    { id: 'outro', start_ms: duration_ms - soundtrack.fade_out_ms, title: 'Fade out', kind: 'music' },
  ]
  for (const [i, event] of events.entries()) {
    const { id, kind, title, start_ms } = event
    const end_ms = events[i+1]?.start_ms ?? duration_ms
    const label = kind === 'speech' ? 'Voice' : kind === 'sfx' ? 'Chime' : 'Music'
    const text = label + '  /  ' + title
    await svg(id, `<text x="60" y="243" font-size="111" letter-spacing="-5" fill="${colors[kind]}">${text}</text>`)
    visuals.push({ id, kind: 'svg', src: 'assets/'+id+'.svg', z: 2, start_ms, end_ms,
      motion: { keyframes: [{ at_ms: start_ms, scale: 1.05 }, { at_ms: start_ms+240, scale: 1, easing: 'ease-out' }] } })
    const clip = audio.find(c => c.id === id)
    if (clip) cues.push({ index: cues.length+1, start_ms, end_ms: clip.end_ms, text: clip.text ?? '[Chime]' })
    chapters.push({ id, index: i+1, title: text, start_ms, end_ms, transcript: [], links: [],
      snippets: [{ kind: 'code', language: 'json', label, code: JSON.stringify(clip ?? soundtrack, null, 2) }] })
  }
  return { version: 1, title: 'Sound Check', viewport, duration_ms, visuals, audio, soundtrack, chapters,
    captions: [{ lang: 'en', label: 'English', cues }], files: await collectFilesInventory(folder) }
}
