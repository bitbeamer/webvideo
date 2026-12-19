import { createRequire } from 'node:module'
import { access, copyFile, cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const output = join(import.meta.dirname, 'public')
const json = async file => JSON.parse(await readFile(file, 'utf8'))
const Ajv = createRequire(join(root, 'package.json'))('ajv')

const SITE_URL = 'https://webvideo.dev'
const DEFAULT_DESCRIPTION = 'Interactive browser-native video rendered live with WebVideo 1.0.'
const DEFAULT_UPLOAD_DATE = '2026-12-15T00:00:00Z'

function escapeAttr(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function formatIsoDuration(durationMs) {
  const totalSeconds = Math.max(1, Math.round(Number(durationMs || 0) / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return `PT${hours ? `${hours}H` : ''}${minutes ? `${minutes}M` : ''}${seconds || (!hours && !minutes) ? `${seconds}S` : ''}`
}

function safeJsonLd(data) {
  return JSON.stringify(data).replaceAll('<', '\\u003c')
}

const PLAYER_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ')

async function playerPage(folder, title, script, manifest, viewport = { width: 1280, height: 720 }, noindex = false, meta = {}) {
  await mkdir(folder, { recursive: true })
  const aspect = `${viewport.width} / ${viewport.height}`
  const safeTitle = escapeAttr(title)
  const desc = escapeAttr(meta.description || DEFAULT_DESCRIPTION)
  const ogImage = escapeAttr(meta.posterUrl || `${SITE_URL}/og-preview.jpg`)
  const canonical = meta.canonicalUrl ? escapeAttr(meta.canonicalUrl) : ''
  const videoJsonLd = !noindex && meta.canonicalUrl ? `\n<script type="application/ld+json">${safeJsonLd({
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: title,
    description: meta.description || DEFAULT_DESCRIPTION,
    thumbnailUrl: [meta.posterUrl || `${SITE_URL}/og-preview.jpg`],
    uploadDate: meta.uploadDate || DEFAULT_UPLOAD_DATE,
    ...(meta.durationMs ? { duration: formatIsoDuration(meta.durationMs) } : {}),
    embedUrl: meta.canonicalUrl,
  })}</script>` : ''
  const socialTags = noindex ? '\n<meta name="robots" content="noindex">' : `
<meta name="description" content="${desc}">${canonical ? `\n<link rel="canonical" href="${canonical}">` : ''}
<meta property="og:site_name" content="WebVideo">
<meta property="og:type" content="website">
<meta property="og:title" content="${safeTitle}">
<meta property="og:description" content="${desc}">${canonical ? `\n<meta property="og:url" content="${canonical}">` : ''}
<meta property="og:image" content="${ogImage}">
<meta property="og:image:width" content="${viewport.width}">
<meta property="og:image:height" content="${viewport.height}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${safeTitle}">
<meta name="twitter:description" content="${desc}">
<meta name="twitter:image" content="${ogImage}">${videoJsonLd}`
  await writeFile(join(folder, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${escapeAttr(PLAYER_CSP)}">${socialTags}
<title>${safeTitle}</title><link rel="icon" type="image/svg+xml" href="/logo-dark.svg">
<script>const p=new URLSearchParams(location.search);if(p.get('theme')==='light')document.documentElement.dataset.theme='light';if(p.get('background')==='transparent')document.documentElement.classList.add('wv-transparent');</script>
<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0b0f19;color:#f8fafc;color-scheme:dark}html[data-theme=light],html[data-theme=light] body{background:#e6ecf2;color:#152234;color-scheme:light}html.wv-transparent,.wv-transparent body{background:transparent;color-scheme:normal}#webvideo-root{width:100%;height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto}</style>
</head>
<body><div id="webvideo-root" data-aspect="${aspect}" data-same-origin="true"${manifest ? ` data-bundle="${manifest}" data-lock-bundle="true"` : ''}></div>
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
    if (v.mask?.kind === 'svg' && v.mask.src) refs.add(v.mask.src)
  }
  for (const a of manifest.audio ?? []) refs.add(a.src)
  for (const c of manifest.captions ?? []) if (c.vtt) refs.add(c.vtt)
  for (const ch of manifest.chapters ?? []) if (ch.thumbnail) refs.add(ch.thumbnail)
  for (const loc of manifest.locales ?? []) refs.add(loc.src)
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
const specFrontmatter = `---\ntitle: Format Specification\ndescription: Complete WebVideo 1.0 JSON manifest specification covering visuals, Web Audio, captions, camera moves, vector effects, chapters, cuts, and the HTML bridge protocol.\n---\n\n`
await writeFile(join(import.meta.dirname, 'spec.md'), specFrontmatter + spec
  .replaceAll('](schemas/', '](/schemas/')
  .replaceAll('](examples/', '](/examples/'))
const changelog = (await readFile(join(root, 'CHANGELOG.md'), 'utf8'))
  .replace(/^## Unreleased\r?\n+(?=^## )/m, '')
const changelogFrontmatter = `---\ntitle: Changelog\ndescription: Release history and notable changes for the WebVideo 1.0 format, @webvideo/player, and @webvideo/play.\n---\n\n`
await writeFile(join(import.meta.dirname, 'changelog.md'), changelogFrontmatter + changelog)
const logo = await readFile(join(root, 'assets/logo.svg'), 'utf8')
await writeFile(join(output, 'logo-light.svg'), logo)
await writeFile(join(output, 'logo-dark.svg'), logo.replace('#2563EB', '#60a5fa'))
await copyFile(join(root, 'assets/preview.jpg'), join(output, 'og-preview.jpg'))
await writeFile(join(output, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /play/\n\nSitemap: https://webvideo.dev/sitemap.xml\n`)

const launcher = join(output, 'play')
await playerPage(launcher, 'Open a WebVideo', '/play/launch.js', undefined, undefined, true)
for (const name of ['launch.js', 'shell.css']) {
  await copyFile(join(import.meta.dirname, name), join(launcher, name))
}

const schema = await json(join(output, 'schemas/webvideo.v1.json'))
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema)

const examplesRoot = join(root, 'examples')
const entries = (await readdir(examplesRoot, { withFileTypes: true }))
  .filter(entry => entry.isDirectory())
  .sort((a, b) => a.name.localeCompare(b.name))

for (const entry of entries) {
  const slug = entry.name
  await cp(join(examplesRoot, slug), join(output, 'examples', slug), { recursive: true })
}

for (const entry of entries) {
  const slug = entry.name
  const dstDir = join(output, 'examples', slug)

  const manifestFiles = (await readdir(dstDir))
    .filter(name => /^webvideo(?:\.[a-z0-9-]+)?\.json$/i.test(name))
    .sort()
  if (manifestFiles.length === 0) {
    throw new Error(`No webvideo.json found in examples/${slug}`)
  }

  const primary = await json(join(dstDir, 'webvideo.json'))
  const exampleBaseUrl = `${SITE_URL}/examples/${slug}/`
  const posterUrl = primary.poster
    ? new URL(primary.poster, exampleBaseUrl).href
    : `${SITE_URL}/og-preview.jpg`
  await playerPage(
    dstDir,
    primary.title || slug,
    '/player/v1/player.js',
    `/examples/${slug}/webvideo.json`,
    primary.viewport,
    false,
    {
      description: primary.description,
      posterUrl,
      canonicalUrl: exampleBaseUrl,
      uploadDate: primary.generated_at,
      durationMs: primary.duration_ms,
    },
  )

  for (const mf of manifestFiles) {
    const data = mf === 'webvideo.json' ? primary : await json(join(dstDir, mf))
    await validateManifestAndAssets(dstDir, data, validate, `examples/${slug}/${mf}`)
  }

  let bytes = 0
  for (const rel of await readdir(dstDir, { recursive: true })) {
    const file = await stat(join(dstDir, rel))
    if (file.isFile()) bytes += file.size
  }
  console.log(`Validated examples/${slug} (${manifestFiles.length} manifest${manifestFiles.length > 1 ? 's' : ''}, ${bytes} bytes)`)
}
