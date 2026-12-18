# Strapi 5 Admin API compatibility and permissions

This node uses the Strapi Admin API, not the public Content API. Admin routes are internal interfaces and may change between Strapi versions. Verify compatibility and permissions against your own instance before enabling writes. Use an authorized, least-privilege admin credential.

| Operation | Admin API route | Required access |
|---|---|---|
| Credential check | `GET /admin/users/me` | Authenticated admin identity |
| List content types | `GET /content-manager/init` | Content Manager metadata |
| Get schema | `GET /content-type-builder/content-types/{uid}` | Content type schema read |
| List documents | `GET /content-manager/collection-types/{uid}` | Collection read |
| Get collection document | `GET /content-manager/collection-types/{uid}/{documentId}` | Document read |
| Get single document | `GET /content-manager/single-types/{uid}` | Single type read |
| List locales | `GET /i18n/locales` | Locale read |
| Fill From Locale / Prepare Translation Template | `GET /i18n/content-manager/get-fill-from-locale/{uid}` | Localization source and applicable content access |
| Update Draft / Update Locale Draft | `PUT /content-manager/collection-types/{uid}/{documentId}` or `PUT /content-manager/single-types/{uid}` | Draft update and applicable locale access |

Permissions depend on the server role, content type, fields and locales. Successful reads do not imply write access. A public Content API token is not interchangeable with an admin credential.

## Request and response conventions

Use the full content type UID returned by metadata and the Strapi 5 document ID for collection types. Single types do not require a document ID. Collection list responses contain `results` and `pagination`; locales are a top-level array; fill responses wrap the prepared payload in `data`.

Fill accepts `sourceLocale`, `targetLocale` and `collectionType` (`single-types` or `collection-types`), with `documentId` only for collection types. This operation is read-only and does not translate or persist content.

Draft updates require explicit confirmation and a content type with Draft & Publish enabled. The node sets `status=draft` and the selected locale in both the query and body; Strapi 5.51 reads the write locale from the body. A localized update may create a missing locale variant. Inspect the payload before writing, particularly nested components, media and relations.

## Validation scope

Read operations and simple-field draft writes in two locales have been exercised with self-hosted n8n 2.49.9 and Strapi 5.51. Automated tests use mocked writes; complex nested writes have not been validated live. The optional CMS smoke test permits GET requests only. Standalone creation, deletion, publication, unpublication and media upload are outside the current node scope.
