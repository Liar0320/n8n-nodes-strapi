import assert from 'node:assert/strict';
import test from 'node:test';
import { CmsError, StrapiClient } from '../shared/client';
import { ContentManager } from '../shared/contentManager';
import { fillFromLocale, updateDraft } from '../shared/localization';
import type { JsonObject, RequestTransport } from '../shared/client';

type ContentType = Awaited<ReturnType<ContentManager['resolveType']>>;
const uid = 'api::article.article';
const singleUid = 'api::homepage.homepage';
const collection: ContentType = {
  uid, apiID: 'article', kind: 'collectionType', info: { displayName: 'Article' },
  options: { draftAndPublish: true }, pluginOptions: { i18n: { localized: true } },
};
const single: ContentType = { ...collection, uid: singleUid, apiID: 'homepage', kind: 'singleType' };
const nested: JsonObject = {
  blocks: [{
    __component: 'sections.hero', __temp_key__: 1, id: 42,
    image: { id: 3, url: '/uploads/hero.jpg', formats: { small: { url: '/uploads/small_hero.jpg' } } },
    links: { connect: [{ documentId: 'related', id: 12, locale: 'fr', status: 'published' }], disconnect: [{ id: 14 }] },
  }],
};

function mocked(type: ContentType, fillResponse: unknown = { data: nested }, updateResponse: unknown = { data: { title: 'Saved' } }) {
  const requests: Parameters<RequestTransport>[0][] = [];
  const client = new StrapiClient({ baseUrl: 'https://cms.example.test', token: 'test-fixture' }, async (request) => {
    requests.push(request);
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/content-manager/init') return { data: { contentTypes: [type] } };
    if (request.method === 'GET' && url.pathname.startsWith('/i18n/content-manager/get-fill-from-locale/')) return fillResponse;
    if (request.method === 'PUT' && /^\/content-manager\/(single|collection)-types\/[^/]+(?:\/[^/]+)?$/.test(url.pathname)) return updateResponse;
    assert.fail(`Unexpected mocked request: ${request.method} ${url.pathname}`);
  });
  const calls = () => requests.filter(({ url }) => new URL(url).pathname !== '/content-manager/init');
  return { manager: new ContentManager(client), calls };
}

function assertRequest(request: Parameters<RequestTransport>[0], method: 'GET' | 'PUT', path: string, query: Record<string, string>): void {
  assert.equal(request.method, method);
  const url = new URL(request.url);
  assert.equal(url.pathname, path);
  assert.deepEqual(Object.fromEntries(url.searchParams), query);
}

test('Fill From Locale retrieves the unmodified collection template without a write', async () => {
  const { manager, calls } = mocked(collection);
  assert.deepEqual(await fillFromLocale(manager, uid, 'doc123', 'en', 'fr'), nested);
  assert.equal(calls().length, 1);
  assertRequest(calls()[0], 'GET', `/i18n/content-manager/get-fill-from-locale/${encodeURIComponent(uid)}`, {
    sourceLocale: 'en', targetLocale: 'fr', collectionType: 'collection-types', documentId: 'doc123',
  });
  assert.equal(calls()[0].body, undefined);
});

test('Fill From Locale omits documentId for a single type', async () => {
  const { manager, calls } = mocked(single);
  await fillFromLocale(manager, singleUid, '', 'en', 'fr');
  assert.equal(calls().length, 1);
  assertRequest(calls()[0], 'GET', `/i18n/content-manager/get-fill-from-locale/${encodeURIComponent(singleUid)}`, {
    sourceLocale: 'en', targetLocale: 'fr', collectionType: 'single-types',
  });
});

test('Update Draft sends locale and draft status in the collection query and body and preserves nested data', async () => {
  const { manager, calls } = mocked(collection);
  const payload = { ...nested, locale: 'fr', status: 'draft', documentId: 'doc123' };
  const original = structuredClone(payload);
  assert.deepEqual(await updateDraft(manager, uid, 'doc123', 'fr', payload), { title: 'Saved' });
  assert.equal(calls().length, 1);
  assertRequest(calls()[0], 'PUT', `/content-manager/collection-types/${encodeURIComponent(uid)}/doc123`, { locale: 'fr', status: 'draft' });
  assert.deepEqual(calls()[0].body, { ...nested, locale: 'fr', status: 'draft' });
  assert.deepEqual(payload, original);
});

test('Update Draft sends explicit localized dimensions on the single type route without documentId', async () => {
  const { manager, calls } = mocked(single);
  await updateDraft(manager, singleUid, '', 'pt-BR', { title: 'Traduzido' });
  assert.equal(calls().length, 1);
  assertRequest(calls()[0], 'PUT', `/content-manager/single-types/${encodeURIComponent(singleUid)}`, { locale: 'pt-BR', status: 'draft' });
  assert.deepEqual(calls()[0].body, { title: 'Traduzido', locale: 'pt-BR', status: 'draft' });
});

test('Update Draft allows non-localized content only with an empty locale', async () => {
  const { manager, calls } = mocked({ ...collection, pluginOptions: undefined });
  await assert.rejects(updateDraft(manager, uid, 'doc123', 'fr', {}), { name: 'CmsError', message: /non-localized/ });
  assert.equal(calls().length, 0);
  await updateDraft(manager, uid, 'doc123', '', { title: 'Draft' });
  assert.equal(calls().length, 1);
  assertRequest(calls()[0], 'PUT', `/content-manager/collection-types/${encodeURIComponent(uid)}/doc123`, { locale: '', status: 'draft' });
  assert.deepEqual(calls()[0].body, { title: 'Draft', locale: '', status: 'draft' });
});

test('rejects non-draft content types, invalid locale dimensions and invalid IDs before calling the operation endpoint', async () => {
  for (const type of [{ ...collection, options: undefined }, { ...collection, options: { draftAndPublish: false } }]) {
    const { manager, calls } = mocked(type);
    await assert.rejects(updateDraft(manager, uid, 'doc123', 'fr', {}), /Draft & Publish/);
    await assert.rejects(fillFromLocale(manager, uid, 'doc123', 'en', 'fr'), /Draft & Publish/);
    assert.equal(calls().length, 0);
  }
  const nonLocalized = mocked({ ...collection, pluginOptions: undefined });
  await assert.rejects(fillFromLocale(nonLocalized.manager, uid, 'doc123', 'en', 'fr'), /requires a localized content type/);
  assert.equal(nonLocalized.calls().length, 0);

  const localized = mocked(collection);
  await assert.rejects(fillFromLocale(localized.manager, uid, 'doc123', 'en', 'en'), /must be different/);
  await assert.rejects(fillFromLocale(localized.manager, uid, 'doc123', '', 'fr'), /explicit locale/);
  await assert.rejects(updateDraft(localized.manager, uid, 'doc123', '', {}), /explicit locale/);
  await assert.rejects(updateDraft(localized.manager, uid, 'doc123', '*', {}), /explicit locale/);
  await assert.rejects(updateDraft(localized.manager, uid, '', 'fr', {}), /document ID is required/);
  await assert.rejects(fillFromLocale(localized.manager, uid, '', 'en', 'fr'), /document ID is required/);
  assert.equal(localized.calls().length, 0);

  const singleType = mocked(single);
  await assert.rejects(updateDraft(singleType.manager, singleUid, 'doc123', 'fr', {}), /must be empty for single types/);
  await assert.rejects(fillFromLocale(singleType.manager, singleUid, 'doc123', 'en', 'fr'), /must be empty for single types/);
  assert.equal(singleType.calls().length, 0);
});

test('rejects conflicting root dimensions and server-managed publication fields before requesting a write', async () => {
  const { manager, calls } = mocked(collection);
  const cases: [JsonObject, RegExp][] = [
    [{ locale: 'en' }, /locale conflicts/], [{ locale: null }, /locale conflicts/],
    [{ status: 'published' }, /status must be draft/], [{ status: null }, /status must be draft/],
    [{ documentId: 'other' }, /documentId conflicts/], [{ documentId: 42 }, /documentId conflicts/],
    [{ publishedAt: null }, /publication metadata/], [{ firstPublishedAt: '2025-01-01' }, /publication metadata/],
    [{ publishedBy: 1 }, /publication metadata/], [{ publicationState: 'live' }, /publication metadata/],
  ];
  for (const [payload, match] of cases) {
    await assert.rejects(updateDraft(manager, uid, 'doc123', 'fr', payload), (err: unknown) => err instanceof CmsError && match.test(err.message));
  }
  assert.equal(calls().length, 0);
});

test('rejects invalid Admin response data with a safe error', async () => {
  const { manager, calls } = mocked(collection, { data: [] }, { data: null });
  await assert.rejects(fillFromLocale(manager, uid, 'doc123', 'en', 'fr'), /invalid document response/);
  await assert.rejects(updateDraft(manager, uid, 'doc123', 'fr', { title: 'Draft' }), /invalid document response/);
  assert.deepEqual(calls().map(({ method }) => method), ['GET', 'PUT']);
});
