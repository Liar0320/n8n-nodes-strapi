import { StrapiClient } from '../shared/client';
import { ContentManager } from '../shared/contentManager';
import { fillFromLocale } from '../shared/localization';
import type { RequestTransport } from '../shared/client';

// This smoke test intentionally cannot send mutations, even if a helper changes.
const transport: RequestTransport = async ({ method, url, headers, timeout }) => {
  if (method !== 'GET') throw new Error('Smoke test permits GET only');
  const parsed = new URL(url);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)) {
    throw new Error('Smoke test permits local CMS only');
  }
  const response = await fetch(url, { method, headers, signal: AbortSignal.timeout(timeout), redirect: 'error' });
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { statusCode: response.status });
  return response.json();
};

async function main() {
  const token = process.env.STRAPI_ADMIN_TOKEN;
  if (!token) throw new Error('STRAPI_ADMIN_TOKEN is required');
  const uid = process.env.CMS_SMOKE_UID;
  if (!uid) throw new Error('CMS_SMOKE_UID is required');
  const baseUrl = process.env.STRAPI_BASE_URL ?? 'http://localhost:1337';
  const manager = new ContentManager(new StrapiClient({ baseUrl, token }, transport));
  await manager.test();
  console.log('PASS: credential test');
  const types = await manager.listContentTypes();
  console.log(`PASS: metadata (${types.length} content types)`);
  const locales = await manager.listLocales();
  console.log(`PASS: locales (${locales.length})`);
  const locale = process.env.CMS_SMOKE_LOCALE ?? 'en';
  const target = process.env.CMS_SMOKE_TARGET_LOCALE ?? 'es';
  const type = await manager.resolveType(uid);
  await manager.getSchema(type.uid);
  console.log('PASS: schema');
  let documentId = process.env.CMS_SMOKE_DOCUMENT_ID ?? '';
  if (type.kind === 'collectionType') {
    const list = await manager.listDocuments(type.uid, locale, 'draft', 1, 1);
    console.log(`PASS: collection list (${list.results.length} returned)`);
    if (!documentId && typeof list.results[0]?.documentId === 'string') documentId = list.results[0].documentId;
    if (!documentId) throw new Error('No document available; select CMS_SMOKE_UID/CMS_SMOKE_DOCUMENT_ID');
  }
  await manager.getDocument(type.uid, documentId, locale, 'draft');
  console.log('PASS: draft read');
  if (type.pluginOptions?.i18n?.localized) {
    await fillFromLocale(manager, type.uid, documentId, locale, target);
    console.log('PASS: fill-from-locale preview (read-only)');
  }
}

main().catch(() => {
  // Never emit raw exceptions, HTTP bodies, request URLs, or credentials.
  console.error('CMS smoke failed; check the last completed step, CMS availability, permissions and selected fixtures.');
  process.exitCode = 1;
});
