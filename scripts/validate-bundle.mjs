import { access } from 'node:fs/promises'
import { join } from 'node:path'

export async function validateManifestAndAssets(folder, manifest, validate, label) {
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
  if (manifest.soundtrack) refs.add(manifest.soundtrack.src)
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
