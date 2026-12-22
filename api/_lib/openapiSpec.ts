import { DB_ACTIONS } from './dbActions.js';

/**
 * The OpenAPI document for the API this repository actually serves.
 *
 * It used to describe a REST surface that did not exist - PATCH /opportunities/{id},
 * GET /companies/{id}/contacts, "backed by Firebase Firestore" - while every read and write in the
 * product went through one authenticated action endpoint. A contract that is not the contract is
 * worse than none: a client would build against it and fail.
 *
 * The action list comes from dbActions.ts, which dbActions.test.ts holds against the switch in db.ts.
 * The conventions that are not in the types (the envelope, the error codes, pagination, the write
 * transaction) are written in docs/architecture/api-contract-conventions.md and asserted by
 * scripts/verify-api-contract.mjs against the running app.
 */
const ERROR_SCHEMA = {
  type: 'object',
  required: ['error'],
  properties: {
    error: { type: 'string', description: 'A sentence for a human; translated by the client where it has a code.' },
    code: { type: 'string', description: 'A machine-readable code the client translates, when the action sets one.' },
  },
} as const;

const ACTION_RESPONSES = {
  '200': { description: 'The action succeeded. The body is the shape that action documents.' },
  '400': { description: 'The request is wrong: unknown field, unknown collection, or a bad value.', content: { 'application/json': { schema: ERROR_SCHEMA } } },
  '401': { description: 'No credentials, or a token that is not valid.', content: { 'application/json': { schema: ERROR_SCHEMA } } },
  '403': { description: 'A verified identity is required, or the API token may not call this action.', content: { 'application/json': { schema: ERROR_SCHEMA } } },
  '404': { description: 'Unknown action, or a record that is not in this workspace.', content: { 'application/json': { schema: ERROR_SCHEMA } } },
  '405': { description: 'The action endpoint answers POST only.', content: { 'application/json': { schema: ERROR_SCHEMA } } },
  '500': { description: 'An unexpected failure; the body never carries a provider or framework message.', content: { 'application/json': { schema: ERROR_SCHEMA } } },
  '503': { description: 'A dependency is unavailable: the identity provider, or the database for the public read.', content: { 'application/json': { schema: ERROR_SCHEMA } } },
} as const;

export const OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'AqarCode CRM API',
    version: '1.0.0',
    description:
      'One authenticated action endpoint over a PostgreSQL database. Sign in with Firebase Authentication to obtain an ID token, then POST /api/db/<action> with it as a bearer token. Actions, inputs and statuses: docs/architecture/api-contract.md. Conventions: docs/architecture/api-contract-conventions.md.',
  },
  servers: [{ url: '/' }],
  components: {
    securitySchemes: {
      FirebaseIdToken: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'Firebase ID token from the signed-in user',
      },
      ApiToken: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'aqc_... token minted by the api-token-mint action, limited to the actions and scopes it was given',
      },
    },
    schemas: {
      Error: ERROR_SCHEMA,
      QueryRequest: {
        type: 'object',
        properties: {
          collection: { type: 'string', description: 'A collection name from docs/architecture/api-contract.md; anything else is refused.' },
          where: { type: 'array', items: { type: 'object' } },
          orderBy: { type: 'array', items: { type: 'object' } },
          limit: { type: 'integer', maximum: 5000 },
          startAfter: { type: 'object', description: 'The opaque nextCursor of the previous page.' },
        },
      },
      WriteRequest: {
        type: 'object',
        required: ['ops'],
        properties: {
          ops: {
            type: 'array',
            description: 'Applied in one transaction: all of them land, or none does.',
            items: {
              type: 'object',
              required: ['op', 'collection'],
              properties: {
                op: { type: 'string', enum: ['set', 'update', 'delete'] },
                collection: { type: 'string' },
                id: { type: 'string' },
                data: { type: 'object' },
              },
            },
          },
        },
      },
    },
  },
  security: [{ FirebaseIdToken: [] }, { ApiToken: [] }],
  paths: {
    '/api/db/{action}': {
      post: {
        summary: 'Run one action',
        description: `One of ${DB_ACTIONS.length} actions. The full list, with each action's inputs and statuses, is in docs/architecture/api-contract.md.`,
        operationId: 'runDbAction',
        parameters: [
          {
            name: 'action',
            in: 'path',
            required: true,
            schema: { type: 'string', enum: [...DB_ACTIONS] },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { type: 'object', description: 'The action\'s own body; see docs/architecture/api-contract.md.' },
            },
          },
        },
        responses: ACTION_RESPONSES,
      },
      get: {
        summary: 'Not allowed',
        description: 'The action endpoint answers POST only. The single exception is GET /api/db/website-pricing-public.',
        responses: { '405': ACTION_RESPONSES['405'] },
      },
    },
    '/api/db/website-pricing-public': {
      get: {
        summary: 'Public website pricing (no authentication)',
        responses: {
          '200': { description: 'Plans and add-ons as the public pricing page shows them.' },
          '503': ACTION_RESPONSES['503'],
        },
        security: [],
      },
    },
    '/api/health': {
      get: {
        summary: 'Liveness',
        responses: { '200': { description: '{ status, service } when the process is up.' } },
        security: [],
      },
    },
    '/api/v1/openapi.json': {
      get: { summary: 'This document', responses: { '200': { description: 'The OpenAPI document.' } }, security: [] },
    },
    '/api/email/send': {
      post: {
        summary: 'Send outreach email through the configured provider',
        description: 'Requires a verified identity. Rate limited per workspace.',
        responses: { '200': { description: 'Sent, or a client handoff when no provider is configured.' }, '401': ACTION_RESPONSES['401'], '429': { description: 'Rate limited.' } },
      },
    },
    '/api/sheets/fetch': {
      post: {
        summary: 'Fetch a public Google Sheet server-side',
        description: 'Requires a verified identity: the proxy will not fetch a URL on behalf of anyone.',
        responses: { '200': { description: 'The sheet as rows.' }, '401': ACTION_RESPONSES['401'] },
      },
    },
    '/api/channels/feed': {
      get: {
        summary: 'The calendar feed a channel publishes (token in the query string)',
        responses: { '200': { description: 'An iCalendar document.' }, '404': { description: 'The feed token is unknown or revoked; the response never confirms a near match.' } },
        security: [],
      },
    },
    '/api/webhooks/resend': {
      post: { summary: 'Resend delivery webhook, verified by signature', responses: { '200': { description: 'Accepted.' }, '401': { description: 'Request signature is invalid.' }, '503': { description: 'RESEND_WEBHOOK_SECRET is missing or malformed; operator action is required.' } }, security: [] },
    },
    '/api/webhooks/meta': {
      post: { summary: 'Meta webhook, verified by signature', responses: { '200': { description: 'Accepted.' } }, security: [] },
    },
  },
};
