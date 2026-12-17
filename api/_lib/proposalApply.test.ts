import { describe, expect, it } from 'vitest';
import { proposalFields, validateApplyOps } from './proposalApply';

const COMPANY = '02762e0a-f19f-5893-ac21-8b2c9178358e';

const enrichPayload = {
  companyId: COMPANY,
  website: 'https://arayikresort.com',
  fields: {
    email: {
      value: 'info@arayikresort.com',
      quote: 'mailto:info@arayikresort.com',
      sourceUrl: 'https://arayikresort.com/contact',
      observedAt: '2026-12-17T08:00:00.000Z',
    },
  },
};

function companyUpdate(data: Record<string, unknown>, id = COMPANY) {
  return { op: 'update' as const, collection: 'companies', id, data };
}

function auditRow(id = COMPANY) {
  return {
    op: 'set' as const,
    collection: 'auditLogs',
    id: 'audit-1',
    data: { entity: 'company', entityId: id, action: 'assistant_apply', changedFields: ['email'] },
  };
}

const derived = {
  searchText: 'arayik resort info@arayikresort.com',
  searchTokens: ['arayik', 'resort'],
  updatedAt: '__SERVER_TIMESTAMP__',
};

describe('proposalFields', () => {
  it('reads an enrichment as fields with their source', () => {
    const plan = proposalFields('enrich_company', enrichPayload);
    expect('error' in plan).toBe(false);
    if ('error' in plan) return;
    expect(plan.companyId).toBe(COMPANY);
    expect(plan.fields).toEqual([
      {
        field: 'email',
        value: 'info@arayikresort.com',
        sourceUrl: 'https://arayikresort.com/contact',
        quote: 'mailto:info@arayikresort.com',
        observedAt: '2026-12-17T08:00:00.000Z',
      },
    ]);
  });

  it('applies the fields the record can hold and reports the rest', () => {
    const plan = proposalFields('enrich_company', {
      companyId: COMPANY,
      fields: {
        email: { value: 'info@arayikresort.com', quote: 'mailto:info@arayikresort.com', sourceUrl: 'https://arayikresort.com/', observedAt: '2026-12-17T08:00:00.000Z' },
        booking_engine: { value: 'Booking.com', quote: 'x', sourceUrl: 'https://a.example', observedAt: 'now' },
      },
    });
    expect('error' in plan).toBe(false);
    if ('error' in plan) return;
    expect(plan.fields.map((field) => field.field)).toEqual(['email']);
    expect(plan.skipped).toEqual(['booking_engine']);
  });

  it('refuses when the record has no column for any field found', () => {
    expect(
      proposalFields('enrich_company', {
        companyId: COMPANY,
        fields: { booking_engine: { value: 'Booking.com', quote: 'x', sourceUrl: 'https://a.example', observedAt: 'now' } },
      }),
    ).toEqual({ error: 'The company record has no field for booking_engine.' });
  });

  it('refuses a tool that is not a company change', () => {
    expect(proposalFields('create_contact', { companyId: COMPANY, name: 'x' })).toHaveProperty('error');
  });
});

describe('validateApplyOps', () => {
  it('accepts the approved value plus the derived keys and the audit row', () => {
    const check = validateApplyOps('enrich_company', enrichPayload, [
      companyUpdate({ email: 'info@arayikresort.com', ...derived }),
      auditRow(),
    ]);
    expect(check.ok).toBe(true);
  });

  it('accepts an email that differs only by case and spaces', () => {
    const check = validateApplyOps('enrich_company', enrichPayload, [
      companyUpdate({ email: '  Info@ArayikResort.com ', ...derived }),
    ]);
    expect(check.ok).toBe(true);
  });

  it('refuses a different value for the approved field', () => {
    const check = validateApplyOps('enrich_company', enrichPayload, [
      companyUpdate({ email: 'someone.else@example.com', ...derived }),
    ]);
    expect(check).toEqual({
      ok: false,
      error: 'The change writes a different email than the owner approved.',
    });
  });

  it('refuses a field the proposal never named', () => {
    const check = validateApplyOps('enrich_company', enrichPayload, [
      companyUpdate({ email: 'info@arayikresort.com', phone: '+201000000000', ...derived }),
    ]);
    expect(check).toEqual({ ok: false, error: 'phone was not part of the approved change.' });
  });

  it('refuses a write to a different company', () => {
    const check = validateApplyOps('enrich_company', enrichPayload, [
      companyUpdate({ email: 'info@arayikresort.com', ...derived }, 'some-other-company'),
    ]);
    expect(check.ok).toBe(false);
  });

  it('refuses a delete and a second record', () => {
    expect(
      validateApplyOps('enrich_company', enrichPayload, [
        companyUpdate({ email: 'info@arayikresort.com', ...derived }),
        { op: 'delete', collection: 'companies', id: COMPANY },
      ]).ok,
    ).toBe(false);
    expect(
      validateApplyOps('enrich_company', enrichPayload, [
        companyUpdate({ email: 'info@arayikresort.com', ...derived }),
        { op: 'update', collection: 'companies', id: COMPANY, data: { email: 'x@y.example' } },
      ]).ok,
    ).toBe(false);
  });

  it('refuses an audit row about another record', () => {
    const check = validateApplyOps('enrich_company', enrichPayload, [
      companyUpdate({ email: 'info@arayikresort.com', ...derived }),
      auditRow('someone-else'),
    ]);
    expect(check).toEqual({ ok: false, error: 'The audit row must describe the company being changed.' });
  });

  it('refuses a write that drops the approved field', () => {
    const check = validateApplyOps('enrich_company', enrichPayload, [companyUpdate({ ...derived })]);
    expect(check).toEqual({
      ok: false,
      error: 'The approved change to email is missing from the write.',
    });
  });

  it('refuses an empty change', () => {
    expect(validateApplyOps('enrich_company', enrichPayload, [])).toEqual({
      ok: false,
      error: 'The change to apply is empty.',
    });
  });

  it('applies an owner edit proposal through the same envelope', () => {
    const check = validateApplyOps(
      'update_company',
      { companyId: COMPANY, phone: '0100 123 4567' },
      [companyUpdate({ phone: '01001234567', phoneE164: '+2010001234567', ...derived })],
    );
    expect(check.ok).toBe(true);
  });
});
