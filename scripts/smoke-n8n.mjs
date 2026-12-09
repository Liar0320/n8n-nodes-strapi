// Optional real n8n CLI smoke with fake credentials and a loopback HTTP fixture.
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const folder = await mkdtemp(join(tmpdir(), 'strapi-n8n-smoke-'));
const calls = [];
const server = createServer((req, res) => {
  calls.push([req.method, req.url]);
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'GET' && req.url === '/i18n/locales' && req.headers.authorization === 'Bearer smoke-fake-token') {
    res.end(JSON.stringify([{ code: 'en', name: 'English smoke fixture' }]));
  } else {
    res.statusCode = 400;
    res.end('{}');
  }
});
const env = {
  PATH: process.env.PATH,
  HOME: folder,
  N8N_USER_FOLDER: folder,
  N8N_CUSTOM_EXTENSIONS: resolve(process.env.STRAPI_SMOKE_EXTENSIONS ?? 'dist'),
  ...(process.env.STRAPI_SMOKE_NODE_PATH ? { NODE_PATH: process.env.STRAPI_SMOKE_NODE_PATH } : {}),
  N8N_DIAGNOSTICS_ENABLED: 'false',
  N8N_VERSION_NOTIFICATIONS_ENABLED: 'false',
  N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS: 'true',
  N8N_RUNNERS_ENABLED: 'false',
  N8N_RUNNERS_BROKER_PORT: '0',
  N8N_TEMPLATES_ENABLED: 'false',
  N8N_LOG_LEVEL: 'info',
};
function n8n(...args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.N8N_BIN ?? 'n8n', args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 90_000);
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve(output);
      else reject(new Error(`n8n ${args[0]} failed (${code}): ${output}`));
    });
  });
}
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const credential = { id: 'smokeCredential', name: 'Smoke fake admin', type: 'strapiAdminApi', data: { baseUrl: `http://127.0.0.1:${server.address().port}`, token: 'smoke-fake-token' } };
  const credentialsFile = join(folder, 'credentials.json');
  const workflowFile = join(folder, 'workflow.json');
  await writeFile(credentialsFile, JSON.stringify([credential]), { mode: 0o600 });
  await writeFile(workflowFile, JSON.stringify({
    id: 'smokeWorkflow', versionId: randomUUID(), name: 'Strapi offline smoke', active: false,
    nodes: [
      { id: 'trigger', name: 'Manual Trigger', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, position: [0, 0], parameters: {} },
      { id: 'strapi', name: 'Strapi CMS', type: 'CUSTOM.strapiCms', typeVersion: 1, position: [250, 0], parameters: { operation: 'listLocales' }, credentials: { strapiAdminApi: { id: credential.id, name: credential.name } } },
    ],
    connections: { 'Manual Trigger': { main: [[{ node: 'Strapi CMS', type: 'main', index: 0 }]] } }, settings: {},
  }));
  await n8n('import:credentials', '--input=' + credentialsFile);
  const imported = await n8n('import:workflow', '--input=' + workflowFile);
  const output = await n8n('execute', '--id=smokeWorkflow', '--rawOutput');
  assert(output.includes('English smoke fixture'), `Fixture result missing from n8n execution: ${imported}\n${output}`);
  assert.deepEqual(calls, [['GET', '/i18n/locales']]);
  console.log('PASS: actual n8n CLI executed the local node in an isolated user folder against a fake CMS');
} finally {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await rm(folder, { recursive: true, force: true });
}
