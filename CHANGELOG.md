# Changelog

## 0.2.0

- Adds the read-only **Prepare Translation Template** operation. It can reduce images from a selected upload provider to numeric IDs and compact `spu` and `freeGifts` relation references while retaining the information required for writeback.

## 0.1.0

- Introduces the Strapi CMS node for self-hosted n8n: content type and locale discovery, schema and document reads, read-only locale fill, and explicitly confirmed draft updates.
- Tested with n8n 2.49.9 and Strapi 5.51, including simple-field draft updates and readback in two locales. Complex nested writes and n8n Cloud are outside the validated scope.
