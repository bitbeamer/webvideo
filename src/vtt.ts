import type { WebVideoCaptionCue } from './contracts.js';

function parseVttTimestampMs(raw: string): number | undefined {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length !== 2 && parts.length !== 3) return undefined;
  let hours = 0;
  let minutes = 0;
  let seconds = 0;
  if (parts.length === 3) {
    hours = Number(parts[0]);
    minutes = Number(parts[1]);
    seconds = Number(parts[2]);
  } else {
    minutes = Number(parts[0]);
    seconds = Number(parts[1]);
  }
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) return undefined;
  if (hours < 0 || minutes < 0 || seconds < 0) return undefined;
  return Math.round(((hours * 60 + minutes) * 60 + seconds) * 1000);
}

function decodeVttEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function parseVttCueBody(lines: string[]): { text: string; speaker?: string } {
  const raw = lines.join('\n').trim();
  let speaker: string | undefined;
  const voiceMatch = raw.match(/^<v(?:\.[^>\s]+)*\s+([^>]+)>/i);
  if (voiceMatch) {
    speaker = decodeVttEntities(voiceMatch[1].trim());
  }
  const stripped = raw
    .replace(/<\/?v(?:\.[^>\s]+)*(?:\s+[^>]*)?>/gi, '')
    .replace(/<\/?(?:c|b|i|u|ruby|rt|lang)(?:\.[^>\s]+)*(?:\s+[^>]*)?>/gi, '')
    .replace(/<\d{2}:\d{2}(?::\d{2})?[.,]\d{3}>/g, '');
  return {
    text: decodeVttEntities(stripped).trim(),
    ...(speaker ? { speaker } : {}),
  };
}

export function parseWebVtt(input: string): WebVideoCaptionCue[] {
  const normalized = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: WebVideoCaptionCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trimEnd()).filter(l => l.length > 0);
    if (lines.length === 0) continue;
    const first = lines[0].trim();
    if (
      /^WEBVTT(?:$|[ \t])/.test(first)
      || /^NOTE(?:$|[ \t])/.test(first)
      || first === 'STYLE'
      || first === 'REGION'
    ) {
      continue;
    }

    let timingIdx = 0;
    if (!lines[0].includes('-->') && lines.length >= 2 && lines[1].includes('-->')) {
      timingIdx = 1;
    }
    const timingLine = lines[timingIdx];
    if (!timingLine || !timingLine.includes('-->')) continue;

    const arrowIdx = timingLine.indexOf('-->');
    const startRaw = timingLine.slice(0, arrowIdx).trim();
    const endPart = timingLine.slice(arrowIdx + 3).trim().split(/\s+/)[0] ?? '';
    const startMs = parseVttTimestampMs(startRaw);
    const endMs = parseVttTimestampMs(endPart);
    if (startMs === undefined || endMs === undefined || endMs <= startMs) continue;

    const bodyLines = lines.slice(timingIdx + 1);
    if (bodyLines.length === 0) continue;
    const { text, speaker } = parseVttCueBody(bodyLines);
    if (!text) continue;

    cues.push({
      index: cues.length + 1,
      start_ms: startMs,
      end_ms: endMs,
      text,
      ...(speaker ? { speaker } : {}),
    });
  }

  return cues;
}
