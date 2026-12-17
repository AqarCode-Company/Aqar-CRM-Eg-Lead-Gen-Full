import { describe, expect, it } from 'vitest';
import { buildCompanyUpdatePlan, type CreateCompanyInput } from './crmService';
import type { Company, ReferenceDataBundle } from '../types/crm';
import { normalizeArabicText } from '../lib/normalization';

const COMPANY_ID = '02762e0a-f19f-5893-ac21-8b2c9178358e';
const OWNER = 'ws-1';

const prev = {
  id: COMPANY_ID,
  ownerId: OWNER,
  nameAr: 'درة أرائك لبيوت العطلات',
  nameEn: null,
  normalizedName: normalizeArabicText('درة أرائك لبيوت العطلات'),
  sectorId: 'sector-1',
  countryId: 'country-eg',
  governorateId: null,
  cityId: null,
  areaId: null,
  regionLabel: null,
  propertyType: null,
  roomCount: null,
  address: null,
  phone: null,
  phoneE164: null,
  email: null,
  website: null,
  demoUrl: null,
  websiteStatus: 'unknown',
  sourceId: null,
  tagIds: [],
  currentStageCode: 'new',
  lastContactAt: null,
  nextAction: null,
  nextActionDueAt: null,
  notes: null,
  searchTokens: ['درة', 'ارائك'],
  searchText: 'درة أرائك لبيوت العطلات',
  importBatchId: null,
  isDeleted: false,
  deletedAt: null,
  createdAt: null,
  updatedAt: null,
} as unknown as Company;

const refs = {
  sectors: [{ id: 'sector-1', nameAr: 'ضيافة', nameEn: 'Hospitality' }],
  countries: [{ id: 'country-eg', nameAr: 'مصر', nameEn: 'Egypt', callingCode: '+20' }],
  regions: [],
  pipelineStages: [],
  sources: [],
  tags: [],
} as unknown as ReferenceDataBundle;

function input(overrides: Partial<CreateCompanyInput> = {}): CreateCompanyInput {
  return {
    nameAr: prev.nameAr,
    nameEn: null,
    sectorId: prev.sectorId,
    countryId: prev.countryId,
    websiteStatus: prev.websiteStatus,
    currentStageCode: prev.currentStageCode,
    ...overrides,
  };
}

describe('buildCompanyUpdatePlan', () => {
  it('writes the email with the derived search fields and one audit row', () => {
    const plan = buildCompanyUpdatePlan({
      ownerId: OWNER,
      actorLabel: 'mostafa@example.com',
      companyId: COMPANY_ID,
      input: input({ email: 'info@arayikresort.com' }),
      prev,
      refs,
      auditAction: 'assistant_apply',
      actorType: 'assistant',
    });
    expect(plan).not.toBeNull();
    if (!plan) return;
    expect(plan.changedFields).toContain('email');
    expect(plan.changedFields.filter((key) => key !== 'normalizedName')).toEqual(['email']);
    expect(plan.ops).toHaveLength(2);

    const [update, audit] = plan.ops;
    expect(update).toMatchObject({ op: 'update', collection: 'companies', id: COMPANY_ID });
    expect(update.data?.email).toBe('info@arayikresort.com');
    // The search text is normalised, so the address appears without its punctuation.
    expect(String(update.data?.searchText)).toContain('arayikresort');
    expect(String(update.data?.searchText)).not.toBe(prev.searchText);
    expect(Array.isArray(update.data?.searchTokens)).toBe(true);
    expect(update.data?.updatedAt).toBe('__SERVER_TIMESTAMP__');

    expect(audit).toMatchObject({ op: 'set', collection: 'auditLogs' });
    expect(audit.data).toMatchObject({
      entity: 'company',
      entityId: COMPANY_ID,
      action: 'assistant_apply',
      actorType: 'assistant',
      changedFields: ['email'],
    });
  });

  it('returns null when nothing changed, so no write and no audit row', () => {
    const plan = buildCompanyUpdatePlan({
      ownerId: OWNER,
      actorLabel: 'mostafa@example.com',
      companyId: COMPANY_ID,
      input: input({ email: null }),
      prev,
      refs,
    });
    expect(plan).toBeNull();
  });

  it('keeps the human action name when the owner edits', () => {
    const plan = buildCompanyUpdatePlan({
      ownerId: OWNER,
      actorLabel: 'mostafa@example.com',
      companyId: COMPANY_ID,
      input: input({ email: 'info@arayikresort.com' }),
      prev,
      refs,
    });
    expect(plan?.ops[1].data).toMatchObject({ action: 'update', actorType: 'user' });
  });
});
