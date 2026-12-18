export function manifest(overrides = {}) {
  const duration_ms = overrides.duration_ms ?? 6000;
  return {
    version: 1,
    viewport: { width: 1280, height: 720 },
    duration_ms,
    visuals: [{ id: 'slide', kind: 'svg', src: 'slide.svg', start_ms: 0, end_ms: duration_ms }],
    ...overrides,
  };
}

export function chapter(id, start_ms, end_ms, extra = {}) {
  return { id, title: id, start_ms, end_ms, transcript: [], snippets: [], links: [], ...extra };
}

export function cut(...ranges) {
  return {
    id: 'cut', label: 'Highlights',
    segments: ranges.map(range => typeof range === 'string'
      ? { chapter: range }
      : { start_ms: range[0], end_ms: range[1] }),
  };
}

export function music(options = {}) {
  return { id: 'score', kind: 'music', src: 'bed.wav', duration_ms: 6000, continue_on_pause: true, ...options };
}

export function button(id, start_ms, end_ms, action = { kind: 'resume' }, pause) {
  return { id, kind: 'cta', start_ms, end_ms, action, ...(pause && { pause }) };
}

export function makeSilentWav(durationSec = 1, sampleRate = 8000) {
  const numSamples = Math.max(1, Math.round(durationSec * sampleRate));
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}
