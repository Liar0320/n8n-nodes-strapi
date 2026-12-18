import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { StrapiCms } from '../nodes/StrapiCms/StrapiCms.node.ts';

function mockContext(parameters: Record<string, unknown>[], continueOnFail = false, respond?: (options: IHttpRequestOptions) => unknown) {
  const requests: IHttpRequestOptions[] = [];
  const context = {
    getNode: () => ({ name: 'Strapi CMS', type: 'strapiCms', typeVersion: 1, id: 'test', position: [0, 0], parameters: {} }),
    getInputData: () => parameters.map(() => ({ json: {} })),
    getNodeParameter: (name: string, index: number, fallback?: unknown) => parameters[index][name] ?? fallback,
    getCredentials: async () => ({ baseUrl: 'https://cms.example.com', token: 'mock-admin-token' }),
    continueOnFail: () => continueOnFail,
    helpers: { httpRequest: async (options: IHttpRequestOptions) => {
      requests.push(options);
      if (respond) return respond(options);
      throw new Error('mock transport failure with sensitive token mock-admin-token');
    } },
  } as unknown as IExecuteFunctions;
  return { context, requests };
}

test('both draft update operations require explicit boolean confirmation', async () => {
  const { context, requests } = mockContext([
    { operation: 'updateDraft', confirmWrite: false },
    { operation: 'updateLocaleDraft', confirmWrite: 'true' },
  ], true);
  const [result] = await new StrapiCms().execute.call(context);
  assert.equal(requests.length, 0);
  assert.deepEqual(result.map((item) => item.pairedItem), [{ item: 0 }, { item: 1 }]);
  for (const item of result) assert.match(String(item.json.error), /Confirm Draft Write/);
});

test('invalid explicit payload is rejected before requesting CMS', async () => {
  const { context, requests } = mockContext([{ operation: 'updateDraft', confirmWrite: true, payload: '[]' }], true);
  const [result] = await new StrapiCms().execute.call(context);
  assert.equal(requests.length, 0);
  assert.match(String(result[0].json.error), /JSON object/);
});

test('fill operation is not gated by write confirmation; transport disables redirects and sanitizes error', async () => {
  const { context, requests } = mockContext([{
    operation: 'fillFromLocale', uid: 'api::item.item', documentId: 'doc1', sourceLocale: 'en', targetLocale: 'es',
  }], true);
  const [result] = await new StrapiCms().execute.call(context);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].method, 'GET');
  assert.equal(requests[0].disableFollowRedirect, true);
  assert.equal(requests[0].maxRedirects, 0);
  assert.ok(Number(requests[0].timeout) > 0);
  assert.doesNotMatch(String(result[0].json.error), /mock-admin-token|Confirm Draft Write/);
});

test('prepares a translation template using GET only and preserves product relations', async () => {
  const uid = 'api::item.item';
  const provider = 'example-upload-provider';
  const image = { id: 42, provider, mime: 'image/png', formats: {} };
  const spu = { connect: [{ documentId: 'product1', locale: 'es', status: 'published', id: 7, name: 'Product', label: 'Product', __temp_key__: 'a0' }], disconnect: [] };
  const freeGifts = {
    connect: [{ documentId: 'gift1', locale: 'es', position: { end: true }, label: 'Gift' }],
    disconnect: [{ id: 123 }, { documentId: 'oldGift', locale: 'es', label: 'Old gift' }],
  };
  const compactSpu = { connect: [{ documentId: 'product1', locale: 'es', status: 'published' }], disconnect: [] };
  const compactFreeGifts = {
    connect: [{ documentId: 'gift1', locale: 'es', position: { end: true } }],
    disconnect: [{ id: 123 }, { documentId: 'oldGift', locale: 'es' }],
  };
  const other = { ...image, provider: 'local' };
  const video = { ...image, mime: 'video/mp4' };
  const input = { spu, freeGifts, nested: [{ images: [image, other, video] }] };
  const params = { operation: 'prepareTranslationTemplate', uid, documentId: 'doc1', sourceLocale: 'en', targetLocale: 'es' };
  const { context, requests } = mockContext([{ ...params, imageProvider: provider }, params], false, options => {
    const url = new URL(options.url);
    if (url.pathname.endsWith('/init')) return { data: { contentTypes: [{ uid, apiID: 'item', kind: 'collectionType',
      info: { displayName: 'Item' }, options: { draftAndPublish: true }, pluginOptions: { i18n: { localized: true } } }] } };
    assert.match(url.pathname, /get-fill-from-locale/);
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      sourceLocale: 'en', targetLocale: 'es', collectionType: 'collection-types', documentId: 'doc1',
    });
    return { data: input };
  });
  const [result] = await new StrapiCms().execute.call(context);
  assert.deepEqual(requests.map(x => x.method), ['GET', 'GET', 'GET', 'GET']);
  assert.deepEqual(result.map(x => x.json), [
    { payload: { spu: compactSpu, freeGifts: compactFreeGifts, nested: [{ images: [42, other, video] }] }, media: [{ path: ['nested', 0, 'images', 0], id: 42 }] },
    { payload: { ...input, spu: compactSpu, freeGifts: compactFreeGifts }, media: [] },
  ]);
  assert.deepEqual(input.nested[0].images[0], image);
  assert.equal(input.spu.connect[0].label, 'Product');
});

test('non-continue-on-fail rejects with a node error before any unconfirmed write', async () => {
  const { context, requests } = mockContext([{ operation: 'updateDraft' }]);
  await assert.rejects(new StrapiCms().execute.call(context), /Confirm Draft Write/);
  assert.equal(requests.length, 0);
});
