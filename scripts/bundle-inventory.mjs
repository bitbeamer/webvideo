#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { findManifestFiles, normalizeBundleRelPath, syncBundleManifest, verifyBundle } from '../dist/bundle.js';
import { isWebVideoManifestFilename } from '../dist/urls.js';

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  options: {
    include: { type: 'string', multiple: true },
    exclude: { type: 'string', multiple: true },
    'allow-external': { type: 'boolean', default: false },
    check: { type: 'boolean', default: false },
  },
  allowPositionals: true,
});

const [command, target = 'examples'] = positionals;
const bundleOpts = {
  include: values.include,
  exclude: values.exclude,
  allowExternal: values['allow-external'] ? true : undefined,
};

async function collectManifests(targetPath) {
  const abs = resolve(targetPath);
  const st = await stat(abs);
  if (st.isFile()) return [abs];
  const direct = await findManifestFiles(abs);
  if (direct.length > 0) return direct;
  const entries = await readdir(abs, { withFileTypes: true });
  const out = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    out.push(...(await findManifestFiles(join(abs, entry.name))));
  }
  return out;
}

async function verifyRemote(manifestUrl) {
  const url = new URL(manifestUrl);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url.href}`);
  const manifest = await res.json();
  const files = manifest.files ?? [];
  if (files.length === 0) {
    throw new Error(`Deployed manifest ${url.href} has an empty files[] inventory`);
  }
  let failures = 0;
  const seen = new Set();
  for (const entry of files) {
    if (!entry || typeof entry !== 'object' || typeof entry.path !== 'string') {
      console.error('FAIL [invalid-manifest] Invalid files[] entry');
      failures++;
      continue;
    }
    const norm = normalizeBundleRelPath(entry.path);
    if (!norm || norm !== entry.path || isWebVideoManifestFilename(norm)) {
      console.error(`FAIL [unsafe-path] Invalid or unsafe files[] path: "${entry.path}"`);
      failures++;
      continue;
    }
    if (seen.has(norm)) {
      console.error(`FAIL [duplicate-file] Duplicate files[] path: "${norm}"`);
      failures++;
      continue;
    }
    seen.add(norm);
    const fileUrl = new URL(norm, url);
    if (fileUrl.origin !== url.origin) {
      console.error(`FAIL [unsafe-path] Resolved URL leaves manifest origin: "${entry.path}"`);
      failures++;
      continue;
    }
    const fRes = await fetch(fileUrl);
    if (!fRes.ok) {
      console.error(`FAIL [http-${fRes.status}] ${entry.path} (${fileUrl.href})`);
      failures++;
      continue;
    }
    const buf = Buffer.from(await fRes.arrayBuffer());
    const sha = createHash('sha256').update(buf).digest('hex');
    if (entry.bytes === undefined || entry.bytes !== buf.length) {
      console.error(`FAIL [bytes-mismatch] ${entry.path}: declared ${entry.bytes}, deployed ${buf.length}`);
      failures++;
    }
    if (entry.sha256 === undefined || entry.sha256 !== sha) {
      console.error(`FAIL [sha256-mismatch] ${entry.path}: declared ${entry.sha256}, deployed ${sha}`);
      failures++;
    }
  }
  if (failures > 0) {
    throw new Error(`Remote verification failed for ${url.href} (${failures} error(s))`);
  }
  console.log(`ok: ${url.href} (${files.length} deployed files verified)`);
}

if (command === 'sync') {
  const manifests = await collectManifests(target);
  if (manifests.length === 0) throw new Error(`No WebVideo manifests found at ${target}`);
  let stale = false;
  for (const mPath of manifests) {
    const res = await syncBundleManifest(mPath, { ...bundleOpts, write: !values.check });
    if (res.changed) stale = true;
    const status = values.check ? (res.changed ? 'stale' : 'ok') : (res.changed ? 'updated' : 'unchanged');
    console.log(`${status}: ${mPath} (${res.files.length} files)`);
  }
  if (values.check && stale) process.exit(1);
} else if (command === 'verify') {
  const manifests = await collectManifests(target);
  if (manifests.length === 0) throw new Error(`No WebVideo manifests found at ${target}`);
  let failed = 0;
  for (const mPath of manifests) {
    const res = await verifyBundle(mPath, bundleOpts);
    if (res.ok) {
      console.log(`ok: ${mPath} (${res.expectedFiles.length} files)`);
    } else {
      failed++;
      console.error(`FAIL: ${mPath}`);
      for (const issue of res.issues) {
        console.error(`  [${issue.code}] ${issue.message}`);
      }
    }
  }
  if (failed > 0) process.exit(1);
} else if (command === 'verify-remote') {
  if (!target || !/^https?:\/\//i.test(target)) {
    throw new Error('Usage: node scripts/bundle-inventory.mjs verify-remote <https://.../webvideo.json>');
  }
  await verifyRemote(target);
} else {
  console.error('Usage: node scripts/bundle-inventory.mjs <sync|verify|verify-remote> [path|url] [--include <path>] [--exclude <path>] [--allow-external] [--check]');
  process.exit(1);
}
