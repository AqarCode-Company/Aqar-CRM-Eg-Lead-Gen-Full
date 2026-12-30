// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApiClient } from '@aqar/api-client';
import type { ReferenceDataBundle } from './types';

/**
 * Quick add is one batch, and this is the test that says so.
 *
 * The dialog is the surface; the promise underneath it is that a call produces a company the
 * pipeline and the directory can both use. That promise lives in the operations `quickAddCompany`
 * sends, so this reads the request body the API would receive: one company, one opportunity, and
 * the audit row that records who added it - or, when the operator typed a contact and a note, the
 * contact and the activity too. A duplicate check that finds a match must send nothing at all.
 */
const requests: Array<{ action: string; body: Record<string, unknown> }> = [];
let queryDocs: Array<{ id: string; data: Record<string, unknown> }> = [];

function response(payload: unknown) {
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(payload),
  } as unknown as Response;
}

const refs = {
  sectors: [{ id: 'sec_hotels', nameAr: 'الفنادق', nameEn: 'Hotels', code: 'hotels' }],
  countries: [{ id: 'ctr_eg', nameAr: 'مصر', nameEn: 'Egypt', callingCode: '+20', currency: 'EGP' }],
  regions: [],
  pipelineStages: [{ id: 'stg_new', sectorId: 'sec_hotels', code: 'new', position: 1 }],
} as unknown as ReferenceDataBundle;

const { quickAddCompany } = await import('./crmService');

describe('quickAddCompany', () => {
  beforeEach(() => {
    requests.length = 0;
    queryDocs = [];
    configureApiClient({
      getToken: async () => 'test-token',
      markRejection: (error) => error,
      baseUrl: '/api/db',
    });
    vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
      const action = String(url).split('/').pop() ?? '';
      const body = JSON.parse(init.body) as Record<string, unknown>;
      requests.push({ action, body });
      if (action === 'query') return response({ docs: queryDocs });
      return response({ ok: true });
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('writes the company, its first opportunity and the audit row in one batch', async () => {
    const id = await quickAddCompany(
      'ws-1',
      'owner@example.test',
      { companyName: 'فندق اختبار', sectorId: 'sec_hotels', countryId: 'ctr_eg' },
      refs,
    );

    expect(id).toMatch(/^[0-9a-f-]{36}$/i);
    // One read for the duplicate check, one write for the batch: nothing else was sent.
    expect(requests.map((request) => request.action)).toEqual(['query', 'write']);
    const ops = requests[1]!.body.ops as Array<{ collection: string; id: string; data: Record<string, unknown> }>;
    expect(ops.map((op) => op.collection)).toEqual(['companies', 'opportunities', 'auditLogs']);
    expect(ops[0]!.id).toBe(id);
    expect(ops[0]!.data.nameAr).toBe('فندق اختبار');
    expect(ops[0]!.data.nameEn).toBeNull();
    expect(ops[0]!.data.currentStageCode).toBe('new');
    // The opportunity points at the company the same batch created, so neither can be orphaned.
    expect(ops[1]!.data.companyId).toBe(id);
    expect(ops[1]!.data.status).toBe('open');
    expect(ops[1]!.data.probability).toBe(10);
    expect(ops[2]!.data.action).toBe('quick_add');
  });

  it('adds the contact and the opening note to the same batch', async () => {
    await quickAddCompany(
      'ws-1',
      'owner@example.test',
      {
        companyName: 'شقق اختبار',
        sectorId: 'sec_hotels',
        countryId: 'ctr_eg',
        contactName: 'محمود عبد الرحمن',
        note: 'اتصل بعد الظهر',
      },
      refs,
    );

    const ops = requests[1]!.body.ops as Array<{ collection: string; data: Record<string, unknown> }>;
    expect(ops.map((op) => op.collection)).toEqual([
      'companies',
      'contacts',
      'opportunities',
      'activities',
      'auditLogs',
    ]);
    expect(ops[1]!.data.fullName).toBe('محمود عبد الرحمن');
    expect(ops[1]!.data.isPrimary).toBe(true);
    expect(ops[3]!.data.type).toBe('note');
    expect(ops[3]!.data.summary).toBe('اتصل بعد الظهر');
  });

  it('sends nothing when the duplicate check finds a match', async () => {
    queryDocs = [
      { id: 'cmp_existing', data: { nameAr: 'فندق اختبار', countryId: 'ctr_eg', isDeleted: false } },
    ];

    await expect(
      quickAddCompany(
        'ws-1',
        'owner@example.test',
        { companyName: 'فندق اختبار', sectorId: 'sec_hotels', countryId: 'ctr_eg' },
        refs,
      ),
    ).rejects.toThrow();

    expect(requests.map((request) => request.action)).toEqual(['query']);
  });

  it('refuses a blank company name before reading or writing anything', async () => {
    await expect(
      quickAddCompany(
        'ws-1',
        'owner@example.test',
        { companyName: '   ', sectorId: 'sec_hotels', countryId: 'ctr_eg' },
        refs,
      ),
    ).rejects.toThrow();

    expect(requests).toHaveLength(0);
  });
});
