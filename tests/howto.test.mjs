import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import Ajv from 'ajv'
import { validateManifestAndAssets } from '../scripts/validate-bundle.mjs'
import { validateWebVideoManifest } from '../dist/contracts.js'
import { evaluateVisualState } from '../dist/motion.js'
import { parseWebVtt } from '../dist/vtt.js'

const json = async file => JSON.parse(await readFile(file, 'utf8'))
const validate = new Ajv({ allErrors: true, strict: false }).compile(await json('schemas/webvideo.v1.json'))

test('How-To guides and their local examples have valid manifests, files and timed speech', async () => {
  for (const entry of await readdir('howto', { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const base = join('howto', entry.name)
    let bytes = 0
    for (const file of await readdir(base, { recursive: true })) {
      const path = join(base, file)
      const info = await stat(path)
      if (!info.isFile()) continue
      bytes += info.size
      if (!/(?:^|[/\\])webvideo(?:\.[a-z0-9-]+)?\.json$/i.test(file)) continue
      const manifest = await json(path)
      await validateManifestAndAssets(dirname(path), manifest, validate, path)
      assert.equal(validateWebVideoManifest(manifest), null, path)
    }
    assert.ok(bytes <= 2_500_000, base)
    const guide = await json(join(base, 'webvideo.json'))
    assert.ok(guide.audio.some(clip => clip.kind === 'speech'))
    assert.ok(guide.soundtrack.ducking)
    const track = guide.captions.find(track => track.default) ?? guide.captions[0]
    assert.deepEqual(parseWebVtt(await readFile(join(base, track.vtt), 'utf8')), track.cues)
    for (const chapter of guide.chapters) {
      assert.ok(chapter.thumbnail && chapter.links.length && chapter.transcript.length, chapter.title)
      let end = chapter.start_ms
      for (const block of chapter.transcript) {
        assert.equal(block.words.map(word => word.text).join(' '), block.text)
        for (const word of block.words) {
          assert.ok(end <= word.start_ms && word.start_ms < word.end_ms && word.end_ms <= chapter.end_ms, block.text)
          end = word.end_ms
        }
      }
    }
  }
})

test('The flight copied from Companion matches the nested animation and the lower pass changes only y', async () => {
  const dir = 'howto/author-basics'
  const lesson = await json(join(dir, 'webvideo.json'))
  const flight = await json(join(dir, 'flight/webvideo.json'))
  const copied = lesson.chapters.flatMap(ch => ch.snippets)
    .filter(s => s.language === 'json').map(s => JSON.parse(s.copy_text ?? s.code))
  const manifests = copied.filter(data => data.version === 1)
  assert.equal(manifests.length, 4)
  for (const data of manifests) {
    await validateManifestAndAssets(join(dir, 'flight'), data, validate, 'flight snippet')
  }
  assert.deepEqual(manifests[2], flight)
  const plane = flight.visuals.find(v => v.id === 'plane')
  for (const ms of [0, 1500, 3000, 4500, 5999]) {
    const { scale } = evaluateVisualState(plane, ms)
    assert.ok(Math.abs(scale - (1 - 0.7 * ms / 6000)) < 1e-6)
  }
  const last = evaluateVisualState(plane, flight.duration_ms - 1)
  assert.ok(last.box.x > 1)
  assert.equal(plane.exit, undefined)
  plane.motion.keyframes[1].y = 0.30
  assert.deepEqual(manifests[3], flight)
})

test('Reading pauses hold the current example between spoken phrases', async () => {
  const guide = await json('howto/author-basics/webvideo.json')
  const steps = guide.visuals.find(v => v.id === 'lesson').steps
  const pauses = guide.interactions.filter(item => item.pause)
  assert.deepEqual(pauses.map(item => steps.findLast(step => step.at_ms <= item.start_ms).step),
    ['assets', 'box', 'peak', 'check', 'play'])
  for (const item of pauses) {
    assert.equal(item.pause, 'start')
    assert.equal(item.action.type, 'resume')
    assert.ok(steps.some(step => step.at_ms === item.end_ms))
    assert.ok(guide.captions[0].cues.every(cue =>
      cue.end_ms <= item.start_ms || cue.start_ms >= item.end_ms))
  }
})
