import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const [tag, mode] = process.argv.slice(2);
const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
assert.match(tag ?? '', /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/, 'Expected a stable version tag');
assert.equal(tag, 'v' + version, 'Tag must match package.json');
execFileSync('git', ['merge-base', '--is-ancestor', 'HEAD', 'refs/remotes/origin/main']);
const sections = readFileSync('CHANGELOG.md', 'utf8').split(/^## /m).slice(1);
const section = sections.find(entry => entry.split(/\r?\n/)[0].trim() === version);
const notes = section?.slice(section.indexOf('\n') + 1).trim();
assert(notes, 'A matching nonempty changelog section is required');
assert(mode === undefined || mode === '--notes-only', 'Unexpected release mode');
if (mode !== '--notes-only') {
  const result = spawnSync('npm', ['view', name + '@' + version, 'version', '--json', '--registry=https://registry.npmjs.org/'], { encoding: 'utf8', timeout: 30_000 });
  assert(!result.error && !result.signal && result.status !== null, 'npm registry check failed');
  assert.notEqual(result.status, 0, 'Version is already published');
  const missing = [result.stdout, result.stderr].some(value => {
    try { return JSON.parse(value).error?.code === 'E404'; } catch { return false; }
  });
  assert(missing, 'Only a structured npm E404 permits publishing');
}
mkdirSync('.artifacts', { recursive: true });
writeFileSync('.artifacts/release-notes.md', notes + '\n');
