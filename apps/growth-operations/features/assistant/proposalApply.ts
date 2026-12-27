/**
 * Applying an approved proposal from the browser.
 *
 * The change is built by the same function a human edit uses (buildCompanyUpdatePlan), so the
 * derived fields, the validation and the audit row are the same ones an owner's own edit writes.
 * Instead of committing, the operations go to the server, which checks them against the
 * proposal's stored payload and runs them in one transaction with the proposal's state and the
 * sources of the values it writes. Nothing is written here.
 */
import {
  buildCompanyUpdatePlan,
  fetchCompanyDetailBundle,
  fetchReferenceData,
  type CreateCompanyInput,
} from '../crm/crmService';
import { callApi, type WireOp } from '@aqar/api-client';
import type { AssistantProposal } from '../crm/assistantService';

export interface ApplyOutcome {
  status: 'applied' | 'unchanged' | 'unsupported' | 'failed';
  /** What went wrong, as a code the card turns into the owner's own language. */
  code?: string;
  /** English, for the logs only. */
  message?: string;
  result?: Record<string, unknown>;
}

/** The record as the edit form would submit it, before the proposal's own fields are applied. */
function inputFromCompany(company: Record<string, unknown>): CreateCompanyInput {
  return {
    nameAr: (company.nameAr as string | null) ?? null,
    nameEn: (company.nameEn as string | null) ?? null,
    sectorId: String(company.sectorId ?? ''),
    countryId: String(company.countryId ?? ''),
    governorateId: (company.governorateId as string | null) ?? null,
    cityId: (company.cityId as string | null) ?? null,
    areaId: (company.areaId as string | null) ?? null,
    regionLabel: (company.regionLabel as string | null) ?? null,
    propertyType: (company.propertyType as string | null) ?? null,
    roomCount: (company.roomCount as number | null) ?? null,
    address: (company.address as string | null) ?? null,
    phone: (company.phone as string | null) ?? null,
    email: (company.email as string | null) ?? null,
    website: (company.website as string | null) ?? null,
    demoUrl: (company.demoUrl as string | null) ?? null,
    websiteStatus: (company.websiteStatus as CreateCompanyInput['websiteStatus']) ?? 'unknown',
    sourceId: (company.sourceId as string | null) ?? null,
    tagIds: Array.isArray(company.tagIds) ? (company.tagIds as string[]) : [],
    currentStageCode: (company.currentStageCode as string | null) ?? null,
    nextAction: (company.nextAction as string | null) ?? null,
    nextActionDueAt: (company.nextActionDueAt as Date | null) ?? null,
    notes: (company.notes as string | null) ?? null,
  };
}

/** The values a proposal asks to change, as company record fields. */
export function proposalOverrides(proposal: AssistantProposal): Record<string, string> {
  const payload = proposal.payload ?? {};
  if (proposal.tool === 'enrich_company') {
    const fields = (payload.fields ?? {}) as Record<string, { value?: unknown }>;
    const out: Record<string, string> = {};
    for (const [name, entry] of Object.entries(fields)) {
      const value = entry && typeof entry.value === 'string' ? entry.value : '';
      if (value) out[name] = value;
    }
    return out;
  }
  const out: Record<string, string> = {};
  for (const name of ['nameAr', 'phone', 'website', 'notes']) {
    const value = payload[name];
    if (typeof value === 'string' && value.trim()) out[name] = value.trim();
  }
  return out;
}

export async function applyApprovedProposal(
  ownerId: string,
  actorLabel: string,
  proposal: AssistantProposal,
): Promise<ApplyOutcome> {
  if (proposal.tool !== 'update_company' && proposal.tool !== 'enrich_company') {
    return { status: 'unsupported', code: 'not_applicable', message: 'Only a company change is applied automatically.' };
  }
  const companyId = String(proposal.payload?.companyId ?? '');
  if (!companyId) return { status: 'unsupported', code: 'no_company', message: 'The proposal names no company.' };

  const bundle = await fetchCompanyDetailBundle(ownerId, companyId);
  if (!bundle) return { status: 'unsupported', code: 'company_missing', message: 'That company is no longer in this workspace.' };
  const refs = await fetchReferenceData(ownerId);

  const input = { ...inputFromCompany(bundle.company as unknown as Record<string, unknown>) };
  const overrides = proposalOverrides(proposal);
  for (const [name, value] of Object.entries(overrides)) {
    if (name === 'email' || name === 'nameAr' || name === 'phone' || name === 'website' || name === 'notes') {
      (input as unknown as Record<string, unknown>)[name] = value;
    }
  }

  const plan = buildCompanyUpdatePlan({
    ownerId,
    actorLabel,
    companyId,
    input,
    prev: bundle.company,
    refs,
    auditAction: 'assistant_apply',
    actorType: 'assistant',
  });
  if (!plan) {
    return { status: 'unchanged', code: 'no_change', message: 'The record already holds these values.' };
  }

  try {
    const response = await callApi<{ id: string; status: string; result?: Record<string, unknown> }>(
      'assistant-proposal-apply',
      { id: proposal.id, ops: plan.ops as WireOp[] },
    );
    return { status: 'applied', result: response.result };
  } catch (err) {
    const code = (err as { code?: string }).code ?? 'apply_failed';
    return { status: 'failed', code, message: err instanceof Error ? err.message : 'The change was not applied.' };
  }
}

/** An approved change whose values the record already holds has nothing left to do. */
function alreadyHolds(proposal: AssistantProposal): boolean {
  const wanted = Object.entries(proposalOverrides(proposal));
  const before = proposal.target?.before ?? {};
  return wanted.length > 0 && wanted.every(([field, value]) => before[field] === value);
}

/** Whether the owner still has something to do with a proposal: decide it, or write an approved change. */
export function needsOwner(proposal: AssistantProposal): boolean {
  if (proposal.status === 'proposed') return true;
  return proposal.status === 'approved' && proposal.target?.mode === 'update' && !alreadyHolds(proposal);
}
