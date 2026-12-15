import { createRequire } from 'node:module'
import { access, copyFile, cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import {
  htmlViewsExample,
  interactiveTourExample,
  layersAndMotionExample,
  localizationExample,
  minimalExample,
} from './example/manifest.mjs'

import { diveExample } from './example/dive.mjs'
import { concertExample, flightExample } from './example/posters.mjs'
import { soundExample } from './example/sound.mjs'

const root = resolve(import.meta.dirname, '..')
const output = join(import.meta.dirname, 'public')
const json = async file => JSON.parse(await readFile(file, 'utf8'))
const Ajv = createRequire(join(root, 'package.json'))('ajv')

async function playerPage(folder, title, script, manifest) {
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><link rel="icon" type="image/svg+xml" href="/logo-dark.svg">
<script>const p=new URLSearchParams(location.search);if(p.get('theme')==='light')document.documentElement.dataset.theme='light';if(p.get('background')==='transparent')document.documentElement.classList.add('wv-transparent');</script>
<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0b0f19;color:#f8fafc;color-scheme:dark}html[data-theme=light],html[data-theme=light] body{background:#e6ecf2;color:#152234;color-scheme:light}html.wv-transparent,.wv-transparent body{background:transparent;color-scheme:normal}#webvideo-root{width:100%;height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto}</style>
</head>
<body><div id="webvideo-root" data-aspect="1280 / 720"${manifest ? ` data-bundle="${manifest}"` : ''}></div>
<script type="module" src="${script}"></script></body></html>\n`)
}

async function validateManifestAndAssets(folder, manifest, validate, label) {
  if (!validate(manifest)) {
    throw new Error(`Schema validation failed for ${label}: ${JSON.stringify(validate.errors, null, 2)}`)
  }
  const refs = new Set()
  for (const v of manifest.visuals) {
    if (v.src) refs.add(v.src)
    if (v.frames) for (const f of v.frames) refs.add(f.src)
  }
  for (const a of manifest.audio ?? []) refs.add(a.src)
  if (manifest.soundtrack) refs.add(manifest.soundtrack.src)
  for (const c of manifest.captions ?? []) if (c.vtt) refs.add(c.vtt)
  if (manifest.poster) refs.add(manifest.poster)
  if (manifest.fonts) refs.add(manifest.fonts)
  for (const f of manifest.files ?? []) refs.add(f.path)
  for (const ref of refs) {
    if (/^https?:\/\//i.test(ref)) continue
    await access(join(folder, ref))
  }
}

await rm(output, { recursive: true, force: true })
const runtime = join(output, 'player/v1')
await mkdir(runtime, { recursive: true })
for (const name of ['player.js', 'embed.js']) {
  await copyFile(join(root, 'packages/player', name), join(runtime, name))
}
await cp(join(root, 'schemas'), join(output, 'schemas'), { recursive: true })
const spec = await readFile(join(root, 'SPEC.md'), 'utf8')
await writeFile(join(import.meta.dirname, 'spec.md'), spec
  .replaceAll('](schemas/', '](/schemas/')
  .replaceAll('](examples/', '](/examples/'))
const logo = await readFile(join(root, 'assets/logo.svg'), 'utf8')
await writeFile(join(output, 'logo-light.svg'), logo)
await writeFile(join(output, 'logo-dark.svg'), logo.replace('#2563EB', '#60a5fa'))

const launcher = join(output, 'play')
await playerPage(launcher, 'Open a WebVideo', '/play/launch.js')
for (const name of ['launch.js', 'shell.css']) {
  await copyFile(join(import.meta.dirname, name), join(launcher, name))
}

const schema = await json(join(output, 'schemas/webvideo.v1.json'))
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema)

for (const [slug, title, source] of [
  ['basic', 'Explore WebVideo', join(root, 'examples/basic')],
  ['totality', 'Totality', join(import.meta.dirname, 'example/totality')],
]) {
  const dir = join(output, 'examples', slug)
  await cp(source, dir, { recursive: true })
  await playerPage(dir, title, '/player/v1/player.js', `/examples/${slug}/webvideo.json`)
  await validateManifestAndAssets(dir, await json(join(dir, 'webvideo.json')), validate, `examples/${slug}`)
}

const examples = [
  ['dive', 'Beneath the Surface · WebVideo', diveExample],
  ['after-hours', 'After Hours', concertExample],
  ['above-the-ridge', 'Above the Ridge', flightExample],
  ['sound-check', 'Sound Check', soundExample],
  ['minimal', 'From point to triangle', minimalExample],
  ['html-views', 'HTML Views & Live DOM Effects', htmlViewsExample],
  ['layers-and-motion', 'Overlapping Layers, PiP & Path Motion', layersAndMotionExample],
  ['interactive-tour', 'Interactive Dashboard Tour', interactiveTourExample],
]

for (const [slug, title, builder] of examples) {
  const dir = join(output, 'examples', slug)
  const manifest = await builder(dir)
  await writeFile(join(dir, 'webvideo.json'), JSON.stringify(manifest, null, 2) + '\n')
  await playerPage(dir, title, '/player/v1/player.js', `/examples/${slug}/webvideo.json`)
  await validateManifestAndAssets(dir, manifest, validate, `examples/${slug}`)
  let bytes = 0
  for (const path of await readdir(dir, { recursive: true })) {
    const file = await stat(join(dir, path))
    if (file.isFile()) bytes += file.size
  }
  console.log(`Validated examples/${slug} (${bytes} bytes)`)
}

const locDir = join(output, 'examples/localization')
const { manifestEn, manifestDe } = await localizationExample(locDir)
await writeFile(join(locDir, 'webvideo.json'), JSON.stringify(manifestEn, null, 2) + '\n')
await writeFile(join(locDir, 'webvideo.de.json'), JSON.stringify(manifestDe, null, 2) + '\n')
await playerPage(locDir, 'Multi-Language Geometry', '/player/v1/player.js', '/examples/localization/webvideo.json')
await validateManifestAndAssets(locDir, manifestEn, validate, 'examples/localization/webvideo.json')
await validateManifestAndAssets(locDir, manifestDe, validate, 'examples/localization/webvideo.de.json')
console.log('Validated examples/localization (en + de)')
