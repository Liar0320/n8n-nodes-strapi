import { CmsError, StrapiClient } from './client';
import type { ContentType, JsonObject } from './client';

export type { ContentType } from './client';

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

function object(value: unknown): JsonObject {
  if (!isObject(value)) throw new CmsError('Strapi returned an invalid object response.');
  return value;
}

function data(response: unknown): JsonObject {
  return object(object(response).data);
}

function objects(value: unknown): JsonObject[] {
  if (!Array.isArray(value) || !value.every(isObject)) throw new CmsError('Strapi returned an invalid list response.');
  return value;
}

function contentType(value: JsonObject): ContentType {
  if (typeof value.uid !== 'string' || !/^api::[\w-]+\.[\w-]+$/.test(value.uid) ||
      typeof value.apiID !== 'string' || !value.apiID ||
      (value.kind !== 'collectionType' && value.kind !== 'singleType') ||
      !isObject(value.info) || typeof value.info.displayName !== 'string') {
    throw new CmsError('Strapi returned invalid content type metadata.');
  }
  const options = value.options;
  const plugins = value.pluginOptions;
  if ((options !== undefined && (!isObject(options) || (options.draftAndPublish !== undefined && typeof options.draftAndPublish !== 'boolean'))) ||
      (plugins !== undefined && (!isObject(plugins) || (plugins.i18n !== undefined && (!isObject(plugins.i18n) || (plugins.i18n.localized !== undefined && typeof plugins.i18n.localized !== 'boolean')))))) {
    throw new CmsError('Strapi returned invalid content type options.');
  }
  return value as unknown as ContentType;
}

function dimensions(locale: string, status: 'draft' | 'published'): Record<string, string> {
  if (typeof locale !== 'string' || locale === '*' || locale !== locale.trim() || (status !== 'draft' && status !== 'published')) {
    throw new CmsError('Invalid document locale or status.');
  }
  return { ...(locale ? { locale } : {}), status };
}

function positiveInteger(value: unknown, minimum = 1): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum;
}

export class ContentManager {
  constructor(readonly client: StrapiClient) {}

  async test(): Promise<void> {
    data(await this.client.request('GET', '/admin/users/me'));
  }

  async listContentTypes(): Promise<ContentType[]> {
    const metadata = data(await this.client.request('GET', '/content-manager/init'));
    return objects(metadata.contentTypes)
      .filter(item => typeof item.uid === 'string' && item.uid.startsWith('api::'))
      .map(contentType);
  }

  async resolveType(uid: string): Promise<ContentType> {
    const type = (await this.listContentTypes()).find(item => item.uid === uid);
    if (!type) throw new CmsError('Content type was not found in Strapi metadata.');
    return type;
  }

  async getSchema(uid: string): Promise<JsonObject> {
    const type = await this.resolveType(uid);
    return data(await this.client.request('GET', `/content-type-builder/content-types/${encodeURIComponent(type.uid)}`));
  }

  async getDocument(uid: string, documentId: string, locale: string, status: 'draft' | 'published'): Promise<JsonObject> {
    const type = await this.resolveType(uid);
    const query = dimensions(locale, status);
    const encodedUid = encodeURIComponent(type.uid);
    if (type.kind === 'singleType') {
      if (documentId !== '') throw new CmsError('Document ID must be empty for single types.');
      return data(await this.client.request('GET', `/content-manager/single-types/${encodedUid}`, query));
    }
    if (typeof documentId !== 'string' || !/^[\w-]+$/.test(documentId)) throw new CmsError('A valid document ID is required for collection types.');
    return data(await this.client.request('GET', `/content-manager/collection-types/${encodedUid}/${encodeURIComponent(documentId)}`, query));
  }

  async listDocuments(uid: string, locale: string, status: 'draft' | 'published', page: number, pageSize: number): Promise<{ results: JsonObject[]; pagination: { page: number; pageSize: number; pageCount: number; total: number } }> {
    if (!positiveInteger(page) || !positiveInteger(pageSize)) throw new CmsError('Page and page size must be positive integers.');
    const type = await this.resolveType(uid);
    if (type.kind !== 'collectionType') throw new CmsError('List documents requires a collection type.');
    const response = object(await this.client.request('GET', `/content-manager/collection-types/${encodeURIComponent(type.uid)}`, { ...dimensions(locale, status), page, pageSize }));
    const results = objects(response.results);
    const pagination = object(response.pagination);
    if (!positiveInteger(pagination.page) || !positiveInteger(pagination.pageSize) || !positiveInteger(pagination.pageCount, 0) || !positiveInteger(pagination.total, 0)) {
      throw new CmsError('Strapi returned invalid pagination.');
    }
    return { results, pagination: { page: pagination.page, pageSize: pagination.pageSize, pageCount: pagination.pageCount, total: pagination.total } };
  }

  async listLocales(): Promise<JsonObject[]> {
    return objects(await this.client.request('GET', '/i18n/locales'));
  }
}
