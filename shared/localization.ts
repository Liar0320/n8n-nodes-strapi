import { CmsError } from './client';
import type { ContentType, JsonObject } from './client';
import type { ContentManager } from './contentManager';

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

function responseData(response: unknown): JsonObject {
  if (!isObject(response) || !isObject(response.data)) {
    throw new CmsError('Strapi returned an invalid document response.');
  }
  return response.data;
}

function segment(type: ContentType): string {
  return type.kind === 'singleType' ? 'single-types' : 'collection-types';
}

function validateDocument(type: ContentType, documentId: string): void {
  if (type.options?.draftAndPublish !== true) {
    throw new CmsError('Draft & Publish must be enabled for this content type.');
  }
  if (type.kind === 'singleType') {
    if (documentId !== '') throw new CmsError('Document ID must be empty for single types.');
  } else if (typeof documentId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(documentId)) {
    throw new CmsError('A valid document ID is required for collection types.');
  }
}

function validateLocale(type: ContentType, locale: string): void {
  const localized = type.pluginOptions?.i18n?.localized === true;
  if (typeof locale !== 'string' || (localized ? !locale.trim() || locale !== locale.trim() || locale === '*' : locale !== '')) {
    throw new CmsError(localized ? 'An explicit locale is required for localized content types.' : 'Locale must be empty for non-localized content types.');
  }
}

async function putDraft(manager: ContentManager, type: ContentType, documentId: string, locale: string, payload: JsonObject): Promise<JsonObject> {
  validateDocument(type, documentId);
  validateLocale(type, locale);
  if (!isObject(payload)) throw new CmsError('Payload must be a JSON object.');
  if (Object.hasOwn(payload, 'locale') && payload.locale !== locale) {
    throw new CmsError('Payload locale conflicts with the requested locale.');
  }
  if (Object.hasOwn(payload, 'status') && payload.status !== 'draft') {
    throw new CmsError('Payload status must be draft.');
  }
  if (Object.hasOwn(payload, 'documentId') && payload.documentId !== documentId) {
    throw new CmsError('Payload documentId conflicts with the requested document ID.');
  }
  for (const field of ['publishedAt', 'firstPublishedAt', 'publishedBy', 'publicationState', 'publicationStatus', 'availableStatus', 'availableLocales']) {
    if (Object.hasOwn(payload, field)) throw new CmsError('Payload must not contain server-managed publication metadata.');
  }

  const path = `/content-manager/${segment(type)}/${encodeURIComponent(type.uid)}`
    + (type.kind === 'collectionType' ? `/${encodeURIComponent(documentId)}` : '');
  // The Admin controllers read dimensions from the body; query alone is insufficient.
  // Only add root dimensions, without modifying nested relation/media/component values.
  const body: JsonObject = { ...payload, locale, status: 'draft' };
  delete body.documentId; // The URL (or single-type metadata) determines document identity.
  return responseData(await manager.client.request('PUT', path, { locale, status: 'draft' }, body));
}

export async function fillFromLocale(manager: ContentManager, uid: string, documentId: string, sourceLocale: string, targetLocale: string): Promise<JsonObject> {
  const type = await manager.resolveType(uid);
  validateDocument(type, documentId);
  if (type.pluginOptions?.i18n?.localized !== true) {
    throw new CmsError('Fill From Locale requires a localized content type.');
  }
  validateLocale(type, sourceLocale);
  validateLocale(type, targetLocale);
  if (sourceLocale === targetLocale) throw new CmsError('Source and target locales must be different.');
  return responseData(await manager.client.request('GET', `/i18n/content-manager/get-fill-from-locale/${encodeURIComponent(type.uid)}`, {
    sourceLocale,
    targetLocale,
    collectionType: segment(type),
    ...(type.kind === 'collectionType' ? { documentId } : {}),
  }));
}

export async function updateDraft(manager: ContentManager, uid: string, documentId: string, locale: string, payload: JsonObject): Promise<JsonObject> {
  return putDraft(manager, await manager.resolveType(uid), documentId, locale, payload);
}
