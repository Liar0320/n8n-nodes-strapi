import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type {
  ICredentialTestFunctions,
  ICredentialsDecrypted,
  IDataObject,
  IExecuteFunctions,
  IHttpRequestOptions,
  ILoadOptionsFunctions,
  INodeCredentialTestResult,
  INodeExecutionData,
  INodeListSearchResult,
  INodeType,
  INodeTypeDescription,
} from 'n8n-workflow';
import { CmsError, StrapiClient } from '../../shared/client';
import { ContentManager } from '../../shared/contentManager';
import { fillFromLocale, updateDraft } from '../../shared/localization';
import { prepareTranslationTemplate } from '../../shared/translationTemplate';
import type { JsonObject, RequestTransport } from '../../shared/client';
import { properties } from './properties';
import codex from './StrapiCms.node.json';

const credentialName = 'strapiAdminApi';

class InputError extends Error {}

function safeMessage(error: unknown): string {
  return error instanceof CmsError || error instanceof InputError
    ? error.message
    : 'The Strapi CMS operation failed. Check the node parameters and credentials.';
}

function transport(httpRequest: (options: IHttpRequestOptions) => Promise<unknown>): RequestTransport {
  return ({ method, url, headers, body, timeout }) => httpRequest({
    method, url, headers,
    ...(body === undefined ? {} : { body: body as IDataObject }),
    timeout, json: true, disableFollowRedirect: true, maxRedirects: 0,
  });
}

function managerFor(credentials: { baseUrl?: unknown; token?: unknown }, request: RequestTransport): ContentManager {
  return new ContentManager(new StrapiClient({ baseUrl: credentials.baseUrl, token: credentials.token }, request));
}

async function contextManager(context: IExecuteFunctions | ILoadOptionsFunctions): Promise<ContentManager> {
  return managerFor(await context.getCredentials(credentialName), transport((options) => context.helpers.httpRequest(options)));
}

function locatorValue(value: unknown, label: string, required = false): string {
  if (value && typeof value === 'object' && '__rl' in value && 'value' in value) {
    value = value.value;
  }
  if (value === undefined || value === null || value === '') {
    if (!required) return '';
    throw new InputError(`${label} is required.`);
  }
  if (typeof value !== 'string' || !value.trim()) throw new InputError(`${label} must be a non-empty string.`);
  return value.trim();
}

function statusValue(value: unknown): 'draft' | 'published' {
  if (value !== 'draft' && value !== 'published') throw new InputError('Status must be draft or published.');
  return value;
}

function pageValue(value: unknown, label: string, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new InputError(`${label} must be a positive integer${max === Number.MAX_SAFE_INTEGER ? '' : ` up to ${max}`}.`);
  }
  return value;
}

function payloadObject(value: unknown): JsonObject {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      // eslint-disable-next-line @n8n/community-nodes/require-node-api-error -- Converted at the execute boundary.
      throw new InputError('Payload must be a valid JSON object.');
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || !Object.keys(value).length) {
    throw new InputError('Payload must be a non-empty JSON object.');
  }
  return value as JsonObject;
}

async function searchOptions(context: ILoadOptionsFunctions, load: () => Promise<INodeListSearchResult>): Promise<INodeListSearchResult> {
  try {
    return await load();
  } catch (error) {
    throw new NodeOperationError(context.getNode(), safeMessage(error));
  }
}

export class StrapiCms implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Strapi CMS', name: 'strapiCms', icon: 'file:strapi.svg',
    group: ['transform'], version: 1, subtitle: '={{$parameter["operation"]}}',
    description: 'Read and update Strapi CMS drafts through the Strapi Admin API',
    defaults: { name: 'Strapi CMS' },
    inputs: [NodeConnectionTypes.Main], outputs: [NodeConnectionTypes.Main],
    codex,
    credentials: [{ name: 'strapiAdminApi', required: true, testedBy: 'strapiAdminApiTest' }],
    properties,
  };

  methods = {
    credentialTest: {
      async strapiAdminApiTest(this: ICredentialTestFunctions, credential: ICredentialsDecrypted): Promise<INodeCredentialTestResult> {
        try {
          if (!credential.data) throw new InputError('No Strapi Admin API credential data was supplied.');
          // n8n's credential-test context exposes the legacy request helper, not the execute helper.
          // eslint-disable-next-line @n8n/community-nodes/no-deprecated-workflow-functions -- The credential-test context only exposes request.
          const manager = managerFor(credential.data, ({ method, url, headers, body, timeout }) => this.helpers.request({
            method, uri: url, headers, body, timeout, json: true, followRedirect: false, followAllRedirects: false,
          }));
          await manager.test();
          return { status: 'OK', message: 'The Strapi Admin API credential passed the read-only check.' };
        } catch (error) {
          return { status: 'Error', message: safeMessage(error) };
        }
      },
    },
    listSearch: {
      async searchContentTypes(this: ILoadOptionsFunctions): Promise<INodeListSearchResult> {
        return searchOptions(this, async () => {
          const manager = await contextManager(this);
          return { results: (await manager.listContentTypes())
            .map((type) => ({ name: `${type.info.displayName} (${type.uid})`, value: type.uid }))
            .sort((a, b) => a.name.localeCompare(b.name)) };
        });
      },
      async searchLocales(this: ILoadOptionsFunctions): Promise<INodeListSearchResult> {
        return searchOptions(this, async () => {
          const manager = await contextManager(this);
          const results = (await manager.listLocales()).flatMap(({ code, name }) => typeof code === 'string'
            ? [{ name: typeof name === 'string' ? `${name} (${code})` : code, value: code }]
            : []);
          return { results: results.sort((a, b) => a.name.localeCompare(b.name)) };
        });
      },
      async searchDocuments(this: ILoadOptionsFunctions, _filter?: string, paginationToken?: string): Promise<INodeListSearchResult> {
        return searchOptions(this, async () => {
          const uid = locatorValue(this.getCurrentNodeParameter('uid'), 'Content type');
          if (!uid || uid.startsWith('=')) return { results: [] };
          const operation = this.getCurrentNodeParameter('operation');
          const localeParam = operation === 'fillFromLocale' || operation === 'prepareTranslationTemplate' ? 'sourceLocale'
            : operation === 'updateLocaleDraft' ? undefined : 'locale';
          // An unset target locale still allows selecting the document from the default locale.
          const locale = localeParam ? locatorValue(this.getCurrentNodeParameter(localeParam), 'Locale') : '';
          if (locale.startsWith('=')) return { results: [] };
          const rawStatus = this.getCurrentNodeParameter('status');
          const status = operation === 'getDocument' && rawStatus !== undefined ? statusValue(rawStatus) : 'draft';
          const page = pageValue(paginationToken === undefined ? 1 : Number(paginationToken), 'Page');
          const manager = await contextManager(this);
          if ((await manager.resolveType(uid)).kind === 'singleType') return { results: [] };
          const { results, pagination } = await manager.listDocuments(uid, locale, status, page, 25);
          return {
            results: results.flatMap(({ documentId, title, name }) => {
              if (typeof documentId !== 'string' || !documentId) return [];
              const label = [title, name].find((value) => typeof value === 'string' && value.trim());
              return [{ name: label ? `${label} (${documentId})` : documentId, value: documentId }];
            }),
            ...(page < pagination.pageCount ? { paginationToken: String(page + 1) } : {}),
          };
        });
      },
    },
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const output: INodeExecutionData[] = [];
    let manager: ContentManager | undefined;
    for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
      const pairedItem = { item: itemIndex };
      try {
        const parameter = (name: string, fallback?: string | number | boolean) => this.getNodeParameter(name, itemIndex, fallback);
        const locator = (name: string, label: string, required = false) => locatorValue(
          this.getNodeParameter(name, itemIndex, '', { extractValue: true }), label, required,
        );
        const operation = parameter('operation');
        const write = operation === 'updateDraft' || operation === 'updateLocaleDraft';
        if (write && parameter('confirmWrite', false) !== true) {
          throw new InputError('Enable Confirm Draft Write to allow this operation to write to Strapi.');
        }
        const payload = write ? payloadObject(parameter('payload', '{}')) : undefined;
        manager ??= await contextManager(this);
        let rows: JsonObject[];
        if (operation === 'listContentTypes') {
          rows = (await manager.listContentTypes()).map((type) => ({ ...type }));
        } else if (operation === 'listLocales') {
          rows = await manager.listLocales();
        } else {
          const uid = locator('uid', 'Content type', true);
          switch (operation) {
            case 'getSchema':
              rows = [await manager.getSchema(uid)];
              break;
            case 'listDocuments':
              rows = [await manager.listDocuments(uid, locator('locale', 'Locale'), statusValue(parameter('status', 'draft')),
                pageValue(parameter('page', 1), 'Page'), pageValue(parameter('pageSize', 25), 'Page size', 100))];
              break;
            case 'getDocument':
              rows = [await manager.getDocument(uid, locator('documentId', 'Document ID'), locator('locale', 'Locale'), statusValue(parameter('status', 'draft')))];
              break;
            case 'fillFromLocale':
            case 'prepareTranslationTemplate': {
              const provider = operation === 'prepareTranslationTemplate' ? parameter('imageProvider', '') : '';
              if (typeof provider !== 'string') throw new InputError('Image Upload Provider must be a string.');
              const template = await fillFromLocale(manager, uid, locator('documentId', 'Document ID'),
                locator('sourceLocale', 'Source locale', true), locator('targetLocale', 'Target locale', true));
              rows = [operation === 'prepareTranslationTemplate' ? prepareTranslationTemplate(template, provider.trim()) : template];
              break;
            }
            case 'updateLocaleDraft':
            case 'updateDraft': {
              const localizedUpdate = operation === 'updateLocaleDraft';
              const locale = localizedUpdate ? locator('targetLocale', 'Target locale', true) : locator('locale', 'Locale');
              if (localizedUpdate && !(await manager.resolveType(uid)).pluginOptions?.i18n?.localized) {
                throw new InputError('Update Locale Draft requires a localized content type.');
              }
              rows = [await updateDraft(manager, uid, locator('documentId', 'Document ID'), locale, payload!)];
              break;
            }
            default:
              throw new InputError('Invalid Strapi CMS operation.');
          }
        }
        for (const row of rows) output.push({ json: row as IDataObject, pairedItem });
      } catch (error) {
        const message = safeMessage(error);
        if (!this.continueOnFail()) throw new NodeOperationError(this.getNode(), message, { itemIndex });
        output.push({ json: { error: message }, pairedItem });
      }
    }
    return [output];
  }
}
