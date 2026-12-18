import type { INodeProperties, INodePropertyMode } from 'n8n-workflow';

const locatorModes = (method: string, label: string): INodePropertyMode[] => [
  { displayName: 'From List', name: 'list', type: 'list', typeOptions: { searchListMethod: method, searchable: false } },
  { displayName: `By ${label}`, name: 'id', type: 'string' },
];

const templateOperations = ['fillFromLocale', 'prepareTranslationTemplate'];
const documentOperations = ['listDocuments', 'getDocument', 'updateDraft', ...templateOperations, 'updateLocaleDraft'];
const writeOperations = ['updateDraft', 'updateLocaleDraft'];

export const properties: INodeProperties[] = [
  {
    displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true,
    default: 'listContentTypes',
    options: [
      { name: 'Fill From Locale', value: 'fillFromLocale', action: 'Get localization template', description: 'Read a prepared translation payload without writing any content' },
      { name: 'Get Document', value: 'getDocument', action: 'Get a document' },
      { name: 'Get Schema', value: 'getSchema', action: 'Get a content type schema' },
      { name: 'List Content Types', value: 'listContentTypes', action: 'List content types' },
      { name: 'List Documents', value: 'listDocuments', action: 'List documents' },
      { name: 'List Locales', value: 'listLocales', action: 'List locales' },
      { name: 'Prepare Translation Template', value: 'prepareTranslationTemplate', action: 'Prepare a translation template', description: 'Read a localization template and optionally compact images without writing any content' },
      { name: 'Update Draft', value: 'updateDraft', action: 'Update a document draft' },
      { name: 'Update Locale Draft', value: 'updateLocaleDraft', action: 'Update a localized document draft' },
    ],
  },
  {
    displayName: 'Content Type', name: 'uid', type: 'resourceLocator', required: true,
    default: { mode: 'list', value: '' }, modes: locatorModes('searchContentTypes', 'UID'),
    displayOptions: { show: { operation: ['getSchema', ...documentOperations] } },
    description: 'Select a content type or enter its exact Strapi UID',
  },
  {
    displayName: 'Locale', name: 'locale', type: 'resourceLocator',
    default: { mode: 'id', value: '' }, modes: locatorModes('searchLocales', 'Code'),
    displayOptions: { show: { operation: ['listDocuments', 'getDocument', 'updateDraft'] } },
    description: 'Locale code for localized content types; leave empty for non-localized content',
  },
  {
    displayName: 'Source Locale', name: 'sourceLocale', type: 'resourceLocator', required: true,
    default: { mode: 'list', value: '' }, modes: locatorModes('searchLocales', 'Code'),
    displayOptions: { show: { operation: templateOperations } },
  },
  {
    displayName: 'Target Locale', name: 'targetLocale', type: 'resourceLocator', required: true,
    default: { mode: 'list', value: '' }, modes: locatorModes('searchLocales', 'Code'),
    displayOptions: { show: { operation: [...templateOperations, 'updateLocaleDraft'] } },
  },
  {
    displayName: 'Status', name: 'status', type: 'options', default: 'draft',
    options: [{ name: 'Draft', value: 'draft' }, { name: 'Published', value: 'published' }],
    displayOptions: { show: { operation: ['listDocuments', 'getDocument'] } },
  },
  {
    displayName: 'Document', name: 'documentId', type: 'resourceLocator',
    default: { mode: 'id', value: '' }, modes: locatorModes('searchDocuments', 'ID'),
    typeOptions: { loadOptionsDependsOn: ['uid.value', 'locale.value', 'sourceLocale.value', 'targetLocale.value', 'status', 'operation'] },
    displayOptions: { show: { operation: ['getDocument', ...templateOperations, ...writeOperations] } },
    description: 'Strapi document ID (not the numeric entry ID). Leave empty for single types.',
  },
  {
    displayName: 'Image Upload Provider', name: 'imageProvider', type: 'string', default: '',
    displayOptions: { show: { operation: ['prepareTranslationTemplate'] } },
    description: 'Exact upload provider to compact images from. Leave empty to keep all media objects unchanged.',
  },
  {
    displayName: 'Page', name: 'page', type: 'number', default: 1, typeOptions: { minValue: 1, numberPrecision: 0 },
    displayOptions: { show: { operation: ['listDocuments'] } },
  },
  {
    displayName: 'Page Size', name: 'pageSize', type: 'number', default: 25, typeOptions: { minValue: 1, maxValue: 100, numberPrecision: 0 },
    displayOptions: { show: { operation: ['listDocuments'] } },
  },
  {
    displayName: 'Payload', name: 'payload', type: 'json', default: '{}', required: true,
    displayOptions: { show: { operation: ['updateDraft', 'updateLocaleDraft'] } },
    description: 'Explicit JSON object of writable content fields to update in the draft, without a data wrapper or metadata',
  },
  {
    displayName: 'Confirm Draft Write', name: 'confirmWrite', type: 'boolean', default: false,
    displayOptions: { show: { operation: writeOperations } },
    description: 'Whether to allow this operation to write to Strapi. Review the document, locales and payload before enabling.',
  },
];
