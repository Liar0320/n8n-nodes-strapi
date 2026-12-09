import type { ICredentialType, INodeProperties } from 'n8n-workflow';

export class StrapiAdminApi implements ICredentialType {
  name = 'strapiAdminApi';
  icon = 'file:../nodes/StrapiCms/strapi.svg' as const;
  displayName = 'Strapi Admin API';
  documentationUrl = 'https://docs.strapi.io/cms/features/rbac';
  properties: INodeProperties[] = [
    { displayName: 'CMS Base URL', name: 'baseUrl', type: 'string', default: '', required: true, placeholder: 'https://cms.example.com' },
    { displayName: 'Admin Bearer Token', name: 'token', type: 'string', default: '', required: true, typeOptions: { password: true }, description: 'A Strapi admin credential accepted by the Content Manager. Do not use a Content API token.' },
  ];
}
