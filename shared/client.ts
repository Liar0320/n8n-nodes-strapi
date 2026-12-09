export type JsonObject = Record<string, unknown>;

export interface ContentType {
  uid: string;
  apiID: string;
  kind: 'collectionType' | 'singleType';
  info: { displayName: string };
  options?: { draftAndPublish?: boolean };
  pluginOptions?: { i18n?: { localized?: boolean } };
}

export type RequestTransport = (request: {
  method: 'GET' | 'PUT';
  url: string;
  headers: Record<string, string>;
  body?: JsonObject;
  timeout: number;
}) => Promise<unknown>;

export class CmsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CmsError';
  }
}

const uid = '(?:api::|api%3A%3A)[a-zA-Z0-9_-]+\\.[a-zA-Z0-9_-]+';
const documentId = '[a-zA-Z0-9_-]+';
const documentPath = new RegExp(`^/content-manager/(?:single-types/${uid}|collection-types/${uid}/${documentId})$`, 'i');
const readPath = new RegExp(`^(?:/admin/users/me|/content-manager/init|/i18n/locales|/content-type-builder/content-types/${uid}|/content-manager/collection-types/${uid}|/i18n/content-manager/get-fill-from-locale/${uid})$`, 'i');

function parseBaseUrl(value: unknown): URL {
  if (typeof value !== 'string' || !value.trim() || /[\\\s?#@]/.test(value)) {
    throw new CmsError('Invalid Strapi base URL.');
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new CmsError('Invalid Strapi base URL.');
  }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      !/^https?:\/\//i.test(value) ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
    throw new CmsError('Strapi base URL must be an HTTPS origin or a local HTTP origin.');
  }
  return url;
}

export class StrapiClient {
  readonly #baseUrl: URL;
  readonly #token: string;
  readonly #transport: RequestTransport;

  constructor(credentials: { baseUrl: unknown; token: unknown }, transport: RequestTransport) {
    this.#baseUrl = parseBaseUrl(credentials.baseUrl);
    if (typeof credentials.token !== 'string' || !credentials.token || /[^\x21-\x7e]/.test(credentials.token)) {
      throw new CmsError('A valid Strapi admin token is required.');
    }
    this.#token = credentials.token;
    this.#transport = transport;
  }

  async request(method: 'GET' | 'PUT', path: string, query?: Record<string, string | number>, body?: JsonObject): Promise<unknown> {
    if (typeof path !== 'string' || !(method === 'GET' && (readPath.test(path) || documentPath.test(path)) ||
        method === 'PUT' && documentPath.test(path) && query?.status === 'draft' && body?.status === 'draft')) {
      throw new CmsError('Unsupported Strapi admin request.');
    }
    const url = new URL(path, this.#baseUrl);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        url.searchParams.set(key, String(value));
      }
    }
    try {
      return await this.#transport({
        method, url: url.toString(), headers: { Authorization: `Bearer ${this.#token}`, Accept: 'application/json', 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body }), timeout: 60_000,
      });
    } catch {
      // Transport exceptions can include the complete request, including authorization.
      throw new CmsError('Strapi admin request failed. Check connectivity, credentials and permissions.');
    }
  }
}
