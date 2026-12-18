import type { JsonObject } from './client';

const relationOperations = ['connect', 'disconnect', 'set'];

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function compactProductRelation(value: unknown): unknown {
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, entries]) => {
    if (!relationOperations.includes(key) || !Array.isArray(entries)) return [key, entries];
    return [key, entries.map((entry: unknown) => {
      if (!isObject(entry) || typeof entry.documentId !== 'string' || !entry.documentId.trim()) return entry;
      return Object.fromEntries(Object.entries(entry).filter(([field]) =>
        ['documentId', 'locale', 'status', 'position', '__type'].includes(field)));
    })];
  }));
}

export function prepareTranslationTemplate(payload: JsonObject, imageProvider: string) {
  const media: { path: (string | number)[]; id: number }[] = [];

  function clean(value: unknown, path: (string | number)[]): unknown {
    if (Array.isArray(value)) return value.map((item, index) => clean(item, [...path, index]));
    if (value === null || typeof value !== 'object') return value;
    const object = value as JsonObject;
    // Do not mistake media-like data inside an unrelated relation for page media.
    if (relationOperations.some((key) => Array.isArray(object[key]))) return object;
    const { id, provider, mime } = object;
    if (provider === imageProvider && typeof mime === 'string' && mime.startsWith('image/')
        && typeof id === 'number' && Number.isSafeInteger(id) && id > 0) {
      media.push({ path, id });
      return id;
    }
    return Object.fromEntries(Object.entries(object).map(([key, item]) => [key, clean(item, [...path, key])]));
  }

  const prepared = Object.fromEntries(Object.entries(payload).map(([key, value]) => [
    key,
    key === 'spu' || key === 'freeGifts' ? compactProductRelation(value) : imageProvider ? clean(value, [key]) : value,
  ]));
  return { payload: prepared, media };
}
