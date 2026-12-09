import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const [pack] = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { encoding: 'utf8' }));
const paths = new Set(pack.files.map(file => file.path));
for (const entry of [...pkg.n8n.credentials, ...pkg.n8n.nodes]) {
  assert(paths.has(entry), `Missing package entry: ${entry}`);
}
for (const entry of ['dist/nodes/StrapiCms/strapi.svg', 'dist/nodes/StrapiCms/StrapiCms.node.json', 'dist/shared/client.js', 'dist/shared/contentManager.js', 'dist/shared/localization.js', 'README.md', 'LICENSE']) {
  assert(paths.has(entry), `Missing package file: ${entry}`);
}
for (const path of paths) {
  assert(/^(dist\/|docs\/|README\.md$|LICENSE$|package\.json$)/.test(path), `Unexpected package file: ${path}`);
  assert(!/(^|\/)(\.env(?:\..*)?|\.npmrc|credentials\.json|.*\.(?:key|pem|p12|sqlite3?|db))$/i.test(path), `Unexpected sensitive file: ${path}`);
  const contents = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  assert(!/-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{40,}|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/.test(contents), `Potential credential in package file: ${path}`);
  assert(!/\/Users\/[^\s"']+/.test(contents), `Local absolute path in package file: ${path}`);
}
console.log(`Package dry-run passed: ${pack.files.length} files, ${pack.size} bytes`);
