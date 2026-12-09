import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { StrapiCms } from '../nodes/StrapiCms/StrapiCms.node.ts';

function mockContext(parameters: Record<string, unknown>[], continueOnFail = false) {
  const requests: IHttpRequestOptions[] = [];
  const context = {
    getNode: () => ({ name: 'Strapi CMS', type: 'strapiCms', typeVersion: 1, id: 'test', position: [0, 0], parameters: {} }),
    getInputData: () => parameters.map(() => ({ json: {} })),
    getNodeParameter: (name: string, index: number, fallback?: unknown) => parameters[index][name] ?? fallback,
    getCredentials: async () => ({ baseUrl: 'https://cms.example.com', token: 'mock-admin-token' }),
    continueOnFail: () => continueOnFail,
    helpers: { httpRequest: async (options: IHttpRequestOptions) => {
      requests.push(options);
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

test('non-continue-on-fail rejects with a node error before any unconfirmed write', async () => {
  const { context, requests } = mockContext([{ operation: 'updateDraft' }]);
  await assert.rejects(new StrapiCms().execute.call(context), /Confirm Draft Write/);
  assert.equal(requests.length, 0);
});
