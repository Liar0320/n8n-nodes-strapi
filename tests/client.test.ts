import assert from 'node:assert/strict';
import test from 'node:test';
import { CmsError, StrapiClient } from '../shared/client';
import type { RequestTransport } from '../shared/client';
import { ContentManager } from '../shared/contentManager';

const uid = 'api::article.article';
const singleUid = 'api::home.home';
const collection = { uid, apiID: 'article', kind: 'collectionType', info: { displayName: 'Article' } };
const single = { uid: singleUid, apiID: 'home', kind: 'singleType', info: { displayName: 'Home' } };
const metadata = { data: { contentTypes: [collection, single, { uid: 'plugin::users-permissions.user' }] } };
const encodedUid = encodeURIComponent(uid);

function fixture(response: unknown, baseUrl = 'https://cms.example.test/') {
  const calls: Parameters<RequestTransport>[0][] = [];
  const client = new StrapiClient({ baseUrl, token: 'fixture-token' }, async request => {
    calls.push(request);
    return new URL(request.url).pathname === '/content-manager/init' ? metadata : response;
  });
  return { client, manager: new ContentManager(client), calls };
}

test('rejects unsafe base URLs and tokens', () => {
  const transport: RequestTransport = async () => ({});
  for (const baseUrl of ['http://cms.example.test', 'ftp://localhost', 'https://user:secret@example.test', 'https://example.test/admin', 'https://example.test?secret=abc', 'https://example.test#secret', 'https://example.test\\admin', 'https://', undefined]) {
    assert.throws(() => new StrapiClient({ baseUrl, token: 'fixture-token' }, transport), CmsError);
  }
  for (const token of ['', undefined, 'a\nb']) assert.throws(() => new StrapiClient({ baseUrl: 'https://example.test', token }, transport), CmsError);
  for (const baseUrl of ['https://example.test/', 'http://localhost:1337', 'http://127.0.0.1:1337', 'http://[::1]:1337']) {
    assert.doesNotThrow(() => new StrapiClient({ baseUrl, token: 'fixture-token' }, transport));
  }
});

test('encodes query values and sets bounded timeout and authorization', async () => {
  const { client, calls } = fixture({});
  await client.request('GET', `/content-manager/collection-types/${encodedUid}`, { locale: 'x&status=published', page: 2 });
  const [call] = calls;
  const url = new URL(call.url);
  assert.equal(url.origin, 'https://cms.example.test');
  assert.equal(url.pathname, `/content-manager/collection-types/${encodedUid}`);
  assert.deepEqual(Object.fromEntries(url.searchParams), { locale: 'x&status=published', page: '2' });
  assert.equal(call.headers.Authorization, 'Bearer fixture-token');
  assert.ok(call.timeout > 0);
});

test('rejects unsupported routes and non-draft transport writes', async () => {
  const { client, calls } = fixture({});
  for (const path of ['https://other.test/admin/users/me', '//other.test/admin/users/me', '/api/articles', '/content-manager/init?foo=1', `/content-manager/collection-types/${encodedUid}/..`, `/content-manager/collection-types/${encodedUid}/doc/actions/publish`]) {
    await assert.rejects(client.request('GET', path), CmsError);
  }
  await assert.rejects(client.request('PUT', `/content-manager/collection-types/${encodedUid}/doc`, { status: 'published' }, { status: 'published' }), CmsError);
  assert.equal(calls.length, 0);
});

test('transport errors never include raw request errors or credentials', async () => {
  const client = new StrapiClient({ baseUrl: 'https://cms.example.test', token: 'fixture-token' }, async () => {
    throw new Error('fixture-token https://cms.example.test raw body');
  });
  await assert.rejects(client.request('GET', '/admin/users/me'), error => error instanceof CmsError && !/fixture-token|raw body|cms\.example/.test(error.message) && error.cause === undefined);
});

test('discovers only api content types and resolves schema from metadata', async () => {
  const schema = { data: { uid, schema: { attributes: {} } } };
  const { manager, calls } = fixture(schema);
  assert.deepEqual(await manager.listContentTypes(), [collection, single]);
  assert.deepEqual(await manager.getSchema(uid), schema.data);
  assert.equal(new URL(calls.at(-1)!.url).pathname, `/content-type-builder/content-types/${encodedUid}`);
  await assert.rejects(manager.getSchema('plugin::users-permissions.user'), CmsError);
  assert.equal(new URL(calls.at(-1)!.url).pathname, '/content-manager/init');
});

test('reads single and collection documents with locale and publication status', async () => {
  const document = { data: { title: 'Article' } };
  const { manager, calls } = fixture(document);
  assert.deepEqual(await manager.getDocument(uid, 'doc123', 'pt-BR', 'published'), document.data);
  assert.deepEqual(await manager.getDocument(singleUid, '', '', 'draft'), document.data);
  const urls = calls.filter(c => !c.url.endsWith('/init')).map(c => new URL(c.url));
  assert.equal(urls[0].pathname, `/content-manager/collection-types/${encodedUid}/doc123`);
  assert.deepEqual(Object.fromEntries(urls[0].searchParams), { locale: 'pt-BR', status: 'published' });
  assert.equal(urls[1].pathname, `/content-manager/single-types/${encodeURIComponent(singleUid)}`);
  assert.deepEqual(Object.fromEntries(urls[1].searchParams), { status: 'draft' });
  await assert.rejects(manager.getDocument(uid, '', 'en', 'draft'), CmsError);
  await assert.rejects(manager.getDocument(singleUid, 'doc123', 'en', 'draft'), CmsError);
});

test('returns collection results and pagination and rejects invalid pagination', async () => {
  const response = { results: [{ documentId: 'doc1' }], pagination: { page: 2, pageSize: 5, pageCount: 2, total: 6 } };
  const { manager, calls } = fixture(response);
  assert.deepEqual(await manager.listDocuments(uid, 'en', 'draft', 2, 5), response);
  assert.deepEqual(Object.fromEntries(new URL(calls.at(-1)!.url).searchParams), { locale: 'en', status: 'draft', page: '2', pageSize: '5' });
  await assert.rejects(manager.listDocuments(uid, 'en', 'draft', 0, 5), CmsError);
  await assert.rejects(manager.listDocuments(singleUid, 'en', 'draft', 1, 5), CmsError);
  await assert.rejects(fixture({ ...response, pagination: { ...response.pagination, total: '6' } }).manager.listDocuments(uid, 'en', 'draft', 2, 5), CmsError);
});

test('validates read response shapes', async () => {
  assert.deepEqual(await fixture([{ code: 'en' }]).manager.listLocales(), [{ code: 'en' }]);
  await assert.rejects(fixture({ data: [] }).manager.listLocales(), CmsError);
  await assert.rejects(fixture({ data: [] }).manager.getDocument(uid, 'doc1', 'en', 'draft'), CmsError);
  await assert.rejects(fixture({ data: null }).manager.getSchema(uid), CmsError);
  await assert.rejects(fixture({ data: null }).manager.test(), CmsError);
  await fixture({ data: { id: 1 } }).manager.test();
  const invalid = new ContentManager(new StrapiClient({ baseUrl: 'http://localhost:1337', token: 'fixture-token' }, async () => ({ data: { contentTypes: [{ uid }] } })));
  await assert.rejects(invalid.listContentTypes(), CmsError);
});
