import { configWithoutCloudSupport } from '@n8n/node-cli/eslint';

export default [
  ...configWithoutCloudSupport,
  { files: ['shared/**/*.ts'], rules: { '@n8n/community-nodes/require-node-api-error': 'off' } },
  { files: ['scripts/**/*.ts'], rules: { 'no-console': 'off' } },
  { files: ['nodes/StrapiCms/properties.ts'], rules: { 'n8n-nodes-base/node-param-default-missing': 'off' } },
  { files: ['package.json'], rules: { '@n8n/community-nodes/valid-author': 'off' } },
  { files: ['nodes/StrapiCms/StrapiCms.node.ts'], rules: {
    // Draft mutations are intentionally not available as direct AI tools.
    '@n8n/community-nodes/node-usable-as-tool': 'off',
    // Local input errors are mapped to NodeOperationError at execute's boundary.
    'n8n-nodes-base/node-execute-block-wrong-error-thrown': 'off',
  } },
];
