const oldDocument = {
  openapi: '3.0.3',
  info: { title: 'Pet API', version: '1.0.0' },
  paths: {
    '/pets': {
      get: {
        summary: 'List pets',
        parameters: [
          { $ref: '#/components/parameters/TenantHeader' },
          {
            name: 'limit',
            in: 'query',
            required: false,
            schema: { type: 'integer' },
          },
        ],
        responses: { '200': { description: 'OK' } },
      },
    },
    '/pets/{petId}': {
      parameters: [
        { name: 'petId', in: 'path', required: true, schema: { type: 'string' } },
      ],
      delete: {
        summary: 'Delete a pet',
        responses: { '204': { description: 'Deleted' } },
      },
    },
    '/health': {
      get: { responses: { '200': { description: 'OK' } } },
    },
  },
  components: {
    parameters: {
      TenantHeader: {
        name: 'X-Tenant-Id',
        in: 'header',
        required: false,
        schema: { type: 'string' },
      },
    },
  },
};

const newDocument = {
  openapi: '3.1.0',
  info: { title: 'Pet API', version: '2.0.0' },
  paths: {
    '/pets': {
      get: {
        summary: 'List pets',
        parameters: [
          { $ref: '#/components/parameters/TenantHeader' },
          {
            name: 'limit',
            in: 'query',
            required: true,
            schema: { type: 'integer' },
          },
          {
            name: 'owner',
            in: 'query',
            required: true,
            schema: { type: 'string' },
          },
          {
            name: 'cursor',
            in: 'query',
            required: false,
            schema: { type: 'string' },
          },
        ],
        responses: { '200': { description: 'OK' } },
      },
    },
    '/pets/{petId}': {
      parameters: [
        { name: 'petId', in: 'path', required: true, schema: { type: 'string' } },
      ],
      get: {
        summary: 'Get a pet',
        responses: { '200': { description: 'OK' } },
      },
    },
    '/health': {
      get: { responses: { '200': { description: 'OK' } } },
    },
    '/pets/{petId}/visits': {
      post: { responses: { '201': { description: 'Created' } } },
    },
  },
  components: {
    parameters: {
      TenantHeader: {
        name: 'X-Tenant-Id',
        in: 'header',
        required: true,
        schema: { type: 'string' },
      },
    },
  },
};

export const DEFAULT_OLD_OPENAPI = JSON.stringify(oldDocument, null, 2);
export const DEFAULT_NEW_OPENAPI = JSON.stringify(newDocument, null, 2);
export const OPENAPI_BREAKING_CHANGE_DEFAULT_SAMPLE = DEFAULT_OLD_OPENAPI;
