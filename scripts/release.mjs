import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const target = process.argv[2];
if (!target) {
  console.error('Usage: node scripts/release.mjs <patch|minor|major|x.y.z>');
  process.exit(1);
}

const pkgPath = join(root, 'package.json');
const pkg = JSON.parse(await readFile(pkgPath, 'utf8'));
const [maj, min, pat] = pkg.version.split('.').map(Number);

let nextVersion;
if (target === 'patch') nextVersion = `${maj}.${min}.${pat + 1}`;
else if (target === 'minor') nextVersion = `${maj}.${min + 1}.0`;
else if (target === 'major') nextVersion = `${maj + 1}.0.0`;
else if (/^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(target)) nextVersion = target;
else {
  console.error(`Invalid bump/version: ${target}`);
  process.exit(1);
}

for (const rel of ['package.json', 'packages/player/package.json', 'packages/play/package.json']) {
  const file = join(root, rel);
  const data = JSON.parse(await readFile(file, 'utf8'));
  data.version = nextVersion;
  await writeFile(file, JSON.stringify(data, null, 2) + '\n');
}

const changelogPath = join(root, 'CHANGELOG.md');
const changelog = await readFile(changelogPath, 'utf8');
const unreleasedHeader = '## Unreleased';
const startIdx = changelog.indexOf(unreleasedHeader);
if (startIdx !== -1 && !new RegExp(`^## ${nextVersion.replaceAll('.', '\\.')}\\b`, 'm').test(changelog)) {
  const afterHeader = startIdx + unreleasedHeader.length;
  const nextSectionRel = changelog.slice(afterHeader).search(/\r?\n## /);
  const sectionEnd = nextSectionRel === -1 ? changelog.length : afterHeader + nextSectionRel;
  const body = changelog.slice(afterHeader, sectionEnd).trim();
  if (body.length > 0) {
    const before = changelog.slice(0, startIdx);
    const after = changelog.slice(sectionEnd).replace(/^\r?\n+/, '');
    const suffix = after.length > 0 ? `\n\n${after}` : '\n';
    await writeFile(changelogPath, `${before}## Unreleased\n\n## ${nextVersion}\n\n${body}${suffix}`);
  }
}

console.log(nextVersion);
