# n8n-nodes-strapi

An n8n community node for Strapi 5 editorial content management and localization.

## Scope

The MVP uses Strapi's **Admin API** (Content Manager, Content-Type Builder and i18n routes). It does not use the public `/api` Content API, whose API tokens and permission model are separate. Content API support is a future enhancement. Internal Admin API routes and response formats may change between Strapi versions; test against your instance before use.

## Compatibility

Validated with **self-hosted n8n 2.49.9** and **Strapi 5.51**: discovery, document reads, locale fill, and simple-field draft updates with readback in two locales. Complex component, dynamic zone, relation and media writes have not been validated live. This is not an n8n Cloud-verified node.

## Install

In a self-hosted n8n instance, open **Settings → Community nodes**, select **Install a community node**, and enter `n8n-nodes-strapi`. Follow the prompts to complete installation. Community nodes must be enabled on the instance; see the [n8n community nodes documentation](https://docs.n8n.io/integrations/community-nodes/installation/) for details.

### Install from source

Requires Node.js 22.16+ and a compatible n8n instance. To install from source, build and inspect a local tarball:

```sh
npm ci
npm run validate
npm pack
```

Install the tarball only in a dedicated test n8n environment's community-node directory, then restart that instance. Do not install into an existing production or personal n8n instance for development testing.

## Credentials

Create a **Strapi Admin API** credential in n8n with:

- **CMS Base URL:** the CMS origin (e.g. `http://localhost:1337` for a local instance), not the `/admin` UI or `/api` endpoint.
- **Admin Bearer Token:** an admin credential authorized for the relevant content types and locales. A Content API token will not work here.

Keep tokens in n8n credentials or local environment variables. Never store them in workflow expressions, code, documentation or logs. Use HTTPS for remote CMS connections and apply least-privilege content permissions.

## Read-only example: list locales

1. Create a workflow and add a **Manual Trigger** node.
2. Add a **Strapi CMS** node and connect it to the trigger.
3. Select your **Strapi Admin API** credential and choose **List Locales** as the operation.
4. Execute the workflow and inspect the Strapi CMS node's output for the configured locales.

This operation only reads locale information; it does not modify CMS content. Keep the admin token in the credential, not in the workflow itself.

## Operations

| Operation | Purpose |
|---|---|
| List Content Types | Discover available content type UIDs and metadata |
| Get Schema | Inspect a content type's schema |
| List Documents | Paginated collection-type document lookup |
| Get Document | Read a single or collection type document by status and locale |
| List Locales | Discover configured locales |
| Fill From Locale | Fetch Strapi's prepared localization payload without writing a draft |
| Prepare Translation Template | Fetch the localization payload and optionally compact matching images to their numeric IDs |
| Update Draft | Submit JSON to a document draft |
| Update Locale Draft | Submit JSON to a selected locale's draft |

Choose content types and locales through the metadata-backed selectors or enter their IDs. Collection types require Strapi 5 `documentId` (not a numeric database ID); single types do not use a document ID. Draft and published reads are available where supported. Writes use draft status only, require explicit confirmation and respect the CMS's own validation and permissions.

A typical localization workflow is: manually trigger → Fill From Locale → translate the payload in a separate step → inspect/approve the JSON → confirm Update Locale Draft. Fill does not translate or persist content. The update can overwrite an existing target draft, so review the locale and payload before enabling the write. Ensure the JSON matches the content type's schema, preserves necessary relations/media/components, and contains only intended changes. Complex nested writes are not yet validated live.

**Prepare Translation Template** is read-only and returns `{ payload, media }`. It keeps relation instructions and compacts the top-level `spu` and `freeGifts` references with a `documentId`, removing display metadata while keeping locale, status and ordering information. References without a `documentId` are left unchanged. Set **Image Upload Provider** to compact image objects from that exact provider into numeric IDs; leave it empty to keep media unchanged. The `media` array records each compacted image's path and original ID for downstream checks. If using an AI step, keep the original relation instructions for writeback rather than relying on the model to reproduce them.

Create, delete, publish, unpublish, and media upload are outside this MVP. See [Admin API compatibility and permissions](docs/admin-api.md) for the distinction between server capability and supported node operations.

## Data privacy

CMS responses may contain unpublished or sensitive content. Node outputs become n8n execution data; configure execution retention, access controls and downstream integrations accordingly. Review which fields are sent to external services, including AI translation providers.

## Development and validation

```sh
npm ci
npm run validate      # lint, typecheck, mocked tests, build, dry-run package inspection
npm run smoke:cms     # local read-only smoke test; opt-in, requires an admin token
```

The smoke test requires `STRAPI_ADMIN_TOKEN` and `CMS_SMOKE_UID` (for example, `api::article.article`). It defaults to `http://localhost:1337`, source locale `en` and target `es`. Optional overrides: `STRAPI_BASE_URL` (loopback only), `CMS_SMOKE_DOCUMENT_ID`, `CMS_SMOKE_LOCALE`, and `CMS_SMOKE_TARGET_LOCALE`. The transport rejects non-GET requests and redirects; output contains only step names and counts, not content or tokens. No live mutation or publication is performed by CI or the smoke test.

Optional runtime smoke (requires the `n8n` CLI on `PATH`, or `N8N_BIN`): run `node scripts/smoke-n8n.mjs` after building. This executes a workflow with a fake admin credential against a loopback HTTP fixture, using a temporary n8n user folder. It does not install the node into your n8n environment or contact a CMS.

See [CHANGELOG.md](CHANGELOG.md) for release notes and [release procedures](docs/releases.md) for publishing.

License: MIT.
