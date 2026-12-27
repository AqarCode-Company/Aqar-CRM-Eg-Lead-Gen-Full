import { describe, expect, it } from 'vitest';
import type { AssistantProposal } from '../crm/assistantService';
import { needsOwner, proposalOverrides } from './proposalApply';

const proposal = (patch: Partial<AssistantProposal>): AssistantProposal => ({
  id: 'p1', tool: 'update_company', summary: '', payload: { companyId: 'c1', phone: '+201001234567' }, status: 'proposed',
  target: { mode: 'update', entity: 'company', id: 'c1', name: null, href: null, before: { phone: null } },
  ...patch,
});

describe('which proposals wait for the owner', () => {
  it('keeps an approved change that was never written', () => {
    expect(needsOwner(proposal({}))).toBe(true);
    expect(needsOwner(proposal({ status: 'approved' }))).toBe(true);
  });

  it('lets go of one that is settled, done by hand, or already true', () => {
    const target = proposal({}).target!;
    expect(needsOwner(proposal({ status: 'applied' }))).toBe(false);
    expect(needsOwner(proposal({ status: 'rejected' }))).toBe(false);
    expect(needsOwner(proposal({ status: 'approved', target: { ...target, mode: 'new' } }))).toBe(false);
    expect(needsOwner(proposal({ status: 'approved', target: { ...target, before: { phone: '+201001234567' } } }))).toBe(false);
  });
});

it('writes only the fields a proposal names', () => {
  expect(proposalOverrides(proposal({}))).toEqual({ phone: '+201001234567' });
  expect(proposalOverrides(proposal({ tool: 'enrich_company', payload: { fields: { email: { value: 'a@b.example' }, phone: { value: 5 } } } }))).toEqual({ email: 'a@b.example' });
});
