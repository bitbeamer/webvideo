import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { collectFilesInventory } from './manifest.mjs'

const duration_ms = 12000
const viewport = { width: 1280, height: 720 }

function titleArt({ kicker, lines, colors, footer }) {
  return `<path fill="#0c0c25" opacity=".74" d="M0 0H620L540 720H0Z"/>
    <text x="66" y="106" fill="${colors[1]}" font-size="26" letter-spacing="4">${kicker}</text>
    ${lines.map((text, i) => `<text x="56" y="${290 + i * 139}" font-size="156" font-weight="900"
      textLength="475" lengthAdjust="spacingAndGlyphs" fill="${colors[i]}">${text}</text>`).join('')}
    <path d="M68 534H512" stroke="${colors[1]}" stroke-width="4"/>
    <text x="68" y="598" font-size="28" fill="#ffffff">${footer}</text>`
}

const concert = {
  title: 'After Hours',
  backdrop: 'frequency.mp4',
  image: 'groove.png',
  graphic: 'burst',
  artwork: `<g fill="#f3ff53">${Array.from({ length: 12 }, (_, i) =>
    `<rect x="90" y="0" width="20" height="200" transform="rotate(${i * 15} 100 100)"/>`).join('')}</g>`,
  titles: [
    { kicker: 'STUDIO 09   /   LIVE', lines: ['AFTER', 'HOURS'], colors: ['#fff8e7', '#f3ff53'], footer: 'Friday     21:00 — 02:00' },
    { kicker: 'THE LINEUP   /   01', lines: ['NOVA', 'CLUB'], colors: ['#ff728a', '#fff8e7'], footer: '21:00     Opening set' },
    { kicker: 'THE LINEUP   /   02', lines: ['ECHO', 'WAVE'], colors: ['#abfbf6', '#ff728a'], footer: '23:00     Live on vinyl' },
  ],
  photoBox: { x: .57, y: .14, width: .405, height: .72 },
  photoKeys: [
    { at_ms: 0, rotation_deg: 0 },
    { at_ms: 4000, x: .52, y: .07, scale: .94, rotation_deg: 360 },
    { at_ms: 8000, x: .55, y: .21, scale: 1.08, rotation_deg: 720 },
    { at_ms: duration_ms, x: .57, y: .14, scale: 1, rotation_deg: 1080 },
  ],
  graphicBox: { x: .52, y: .64, width: .135, height: .24 },
  graphicKeys: [
    { at_ms: 0, rotation_deg: 0 },
    { at_ms: 4000, x: .82, y: .67, rotation_deg: -105 },
    { at_ms: 8000, x: .78, y: .06, rotation_deg: -210 },
    { at_ms: duration_ms, x: .5, y: .18, rotation_deg: -315 },
  ],
}

const flight = {
  title: 'Above the Ridge',
  backdrop: 'highlands.mp4',
  image: 'balloon.png',
  graphic: 'flock',
  artwork: `<g fill="#112e40">${[[0,84,1],[72,42,.78],[126,8,.6],[90,115,.55],[143,144,.48]].map(([x,y,s]) =>
    `<path transform="translate(${x} ${y}) scale(${s})" d="M0 0 Q28 -2 39 15 Q55 1 80 4 Q53 9 39 27 Q20 6 0 0Z"/>`).join('')}</g>`,
  titles: [
    { kicker: 'BALLOON FLIGHT   /   01', lines: ['FIRST', 'LIGHT'], colors: ['#fff5d5', '#ff9955'], footer: '06:10     Launch' },
    { kicker: 'BALLOON FLIGHT   /   02', lines: ['ABOVE', 'THE PINES'], colors: ['#89e9cd', '#fff5d5'], footer: '06:24     Altitude 420 m' },
    { kicker: 'BALLOON FLIGHT   /   03', lines: ['OVER', 'THE RIDGE'], colors: ['#ffad65', '#fff5d5'], footer: '06:45     Altitude 910 m' },
  ],
  photoBox: { x: .5, y: .48, width: .18, height: .427 },
  photoKeys: [
    { at_ms: 0, rotation_deg: -4 },
    { at_ms: 3600, x: .64, y: .28, scale: 1.18, rotation_deg: 3 },
    { at_ms: 7600, x: .76, y: .115, scale: .93, rotation_deg: -3 },
    { at_ms: duration_ms, x: .61, y: .03, scale: .63, rotation_deg: 2 },
  ],
  graphicBox: { x: .87, y: .06, width: .13, height: .231 },
  graphicKeys: [
    { at_ms: 0 }, { at_ms: 3100, x: .65, y: .04 },
    { at_ms: 6800, x: .48, y: .24, scale: .72 },
    { at_ms: duration_ms, x: .88, y: .36, scale: .52 },
  ],
}

async function makePoster(folder, design) {
  const assets = join(folder, 'assets')
  await mkdir(assets, { recursive: true })
  for (const file of [design.backdrop, design.image]) {
    await copyFile(join(import.meta.dirname, 'assets', file), join(assets, file))
  }
  await writeFile(join(assets, design.graphic + '.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${design.artwork}</svg>`)
  const visuals = [
    { id: 'backdrop', kind: 'video', src: 'assets/' + design.backdrop, muted: true, fit: 'cover',
      start_ms: 0, end_ms: duration_ms, z: 0 },
    { id: 'illustration', kind: 'image', src: 'assets/' + design.image, box: design.photoBox,
      start_ms: 0, end_ms: duration_ms, z: 1, motion: { interpolation: 'smooth', keyframes: design.photoKeys } },
    { id: design.graphic, kind: 'svg', src: 'assets/' + design.graphic + '.svg', box: design.graphicBox,
      start_ms: 0, end_ms: duration_ms, z: 2, motion: { interpolation: 'smooth', keyframes: design.graphicKeys } },
  ]
  const chapters = []
  const section = duration_ms / design.titles.length
  for (const [i, title] of design.titles.entries()) {
    const id = 'poster-' + (i + 1)
    const start_ms = i * section
    const end_ms = start_ms + section
    await writeFile(join(assets, id + '.svg'),
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" font-family="system-ui,sans-serif" font-weight="700">${titleArt(title)}</svg>`)
    visuals.push({ id, kind: 'svg', src: 'assets/' + id + '.svg', start_ms, end_ms, z: 3,
      ...(i ? { enter: { type: 'slide-up', duration_ms: 300 } } : {}),
      exit: { type: 'fade', duration_ms: 200 } })
    chapters.push({ id: i === 0 ? "illustration" : i === 1 ? design.graphic : id, index: i + 1, title: title.lines.join(' '), start_ms, end_ms,
      transcript: [], links: [], snippets: [] })
  }
  return { version: 1, title: design.title, viewport, duration_ms, visuals, chapters,
    files: await collectFilesInventory(folder) }
}

export const concertExample = folder => makePoster(folder, concert)
export const flightExample = folder => makePoster(folder, flight)
