import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const mode = process.argv[2];
assert(mode === undefined || mode === '--artifact', 'Use --artifact to write a checked tarball');
const directory = '.artifacts/package';
if (mode) mkdirSync(directory, { recursive: true });
const [pack] = JSON.parse(execFileSync('npm', ['pack', '--json', '--ignore-scripts', ...(mode ? ['--pack-destination', directory] : ['--dry-run'])], { encoding: 'utf8' }));
assert.equal(pack.name, pkg.name);
assert.equal(pack.version, pkg.version);
const tarball = `${directory}/${pkg.name}-${pkg.version}.tgz`;
assert.equal(`${directory}/${pack.filename}`, tarball);
const paths = new Set(pack.files.map(file => file.path));
for (const entry of [...pkg.n8n.credentials, ...pkg.n8n.nodes]) {
  assert(paths.has(entry), `Missing package entry: ${entry}`);
}
for (const entry of ['dist/nodes/StrapiCms/strapi.svg', 'dist/nodes/StrapiCms/StrapiCms.node.json', 'dist/shared/client.js', 'dist/shared/contentManager.js', 'dist/shared/localization.js', 'README.md', 'LICENSE']) {
  assert(paths.has(entry), `Missing package file: ${entry}`);
}
for (const path of paths) {
  assert(/^(dist\/|docs\/|README\.md$|CHANGELOG\.md$|LICENSE$|package\.json$)/.test(path), `Unexpected package file: ${path}`);
  assert(!/(^|\/)(\.env(?:\..*)?|\.npmrc|credentials\.json|.*\.(?:key|pem|p12|sqlite3?|db))$/i.test(path), `Unexpected sensitive file: ${path}`);
  const contents = mode
    ? execFileSync('tar', ['-xOzf', tarball, `package/${path}`], { encoding: 'utf8' })
    : readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  assert(!/-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{40,}|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/.test(contents), `Potential credential in package file: ${path}`);
  assert(!/\/Users\/[^\s"']+/.test(contents), `Local absolute path in package file: ${path}`);
}
console.log(`Package check passed: ${pack.files.length} files, ${pack.size} bytes${mode ? ` (${tarball})` : ''}`);
