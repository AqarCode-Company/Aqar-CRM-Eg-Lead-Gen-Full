export const OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'AqarCode CRM API',
    version: '1.0.0',
    description:
      'Multi-Sector Lead & Customer Relationship Management REST API backed by Firebase Firestore & Firebase Auth.',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'AqarCode Personal API Token (aqc_...)',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              message_ar: { type: 'string' },
              message_en: { type: 'string' },
              field: { type: 'string' },
            },
            required: ['code', 'message_ar', 'message_en'],
          },
        },
      },
      Company: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          nameAr: { type: 'string', nullable: true, maxLength: 200 },
          nameEn: { type: 'string', nullable: true, maxLength: 200 },
          sectorId: { type: 'string' },
          countryId: { type: 'string' },
          governorateId: { type: 'string', nullable: true },
          cityId: { type: 'string', nullable: true },
          propertyType: { type: 'string', nullable: true },
          roomCount: { type: 'integer', nullable: true },
          phone: { type: 'string', nullable: true },
          phoneE164: { type: 'string', nullable: true },
          websiteStatus: {
            type: 'string',
            enum: ['none', 'outdated', 'active', 'ota_only', 'unknown'],
          },
          currentStageCode: { type: 'string', nullable: true },
        },
      },
      Contact: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          companyId: { type: 'string' },
          fullName: { type: 'string', maxLength: 160 },
          jobTitle: { type: 'string', nullable: true },
          phoneE164: { type: 'string', nullable: true },
          email: { type: 'string', nullable: true },
          hasWhatsapp: { type: 'boolean' },
          preferredLanguage: { type: 'string', enum: ['ar', 'en'] },
          isPrimary: { type: 'boolean' },
        },
      },
      Opportunity: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          companyId: { type: 'string' },
          sectorId: { type: 'string' },
          title: { type: 'string' },
          stageCode: { type: 'string' },
          status: { type: 'string', enum: ['open', 'won', 'lost', 'deferred'] },
          estimatedValue: { type: 'number', nullable: true },
          currency: { type: 'string', nullable: true },
          lostReason: { type: 'string', nullable: true },
          deferredUntil: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      Activity: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          companyId: { type: 'string' },
          type: {
            type: 'string',
            enum: ['call', 'whatsapp', 'email', 'meeting', 'visit', 'note', 'task', 'stage_change'],
          },
          summary: { type: 'string' },
          outcome: { type: 'string', nullable: true },
          occurredAt: { type: 'string', format: 'date-time' },
          dueAt: { type: 'string', format: 'date-time', nullable: true },
          isCompleted: { type: 'boolean' },
        },
      },
    },
  },
  security: [{ BearerAuth: [] }],
  paths: {
    '/companies': {
      get: { summary: 'List paginated companies with filters', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create a company (idempotent)', responses: { '201': { description: 'Created' } } },
    },
    '/companies/{id}': {
      get: { summary: 'Get company workspace details', responses: { '200': { description: 'OK' } } },
      patch: { summary: 'Update company record', responses: { '200': { description: 'Updated' } } },
      delete: { summary: 'Soft delete company', responses: { '200': { description: 'Archived' } } },
    },
    '/companies/{id}/contacts': {
      get: { summary: 'List company contacts', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Add contact to company', responses: { '201': { description: 'Created' } } },
    },
    '/companies/{id}/activities': {
      get: { summary: 'List company activity timeline', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Log activity or follow-up', responses: { '201': { description: 'Created' } } },
    },
    '/opportunities': {
      get: { summary: 'List sales opportunities', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create opportunity', responses: { '201': { description: 'Created' } } },
    },
    '/opportunities/{id}': {
      patch: { summary: 'Transition opportunity stage or update fields', responses: { '200': { description: 'Updated' } } },
    },
    '/regions': { get: { summary: 'List countries and regions', responses: { '200': { description: 'OK' } } } },
    '/sectors': { get: { summary: 'List business sectors', responses: { '200': { description: 'OK' } } } },
    '/pipeline-stages': { get: { summary: 'List configurable pipeline stages', responses: { '200': { description: 'OK' } } } },
    '/imports': { post: { summary: 'Execute spreadsheet import batch', responses: { '201': { description: 'Created' } } } },
    '/imports/{id}/undo': { post: { summary: 'Safely undo an import batch', responses: { '200': { description: 'Undone' } } } },
    '/audit': { get: { summary: 'Query immutable audit log', responses: { '200': { description: 'OK' } } } },
    '/emails/send': { post: { summary: 'Send direct outreach email or return client handoff mode', responses: { '200': { description: 'OK' } } } },
    '/export': { get: { summary: 'Export CSV/XLSX dataset', responses: { '200': { description: 'OK' } } } },
    '/search': { get: { summary: 'Arabic-normalized search across companies', responses: { '200': { description: 'OK' } } } },
    '/openapi.json': { get: { summary: 'OpenAPI 3.1 Specification', responses: { '200': { description: 'OK' } } } },
  },
};
