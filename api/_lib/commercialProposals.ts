/**
 * Commercial proposals: the priced offer a client receives.
 *
 * A proposal is not an assistant proposal (an AI change suggestion) and not a website pricing plan
 * (the published price list). Those two are its inputs: the tier and add-ons come from the price
 * list, and the document is the thing the client is sent. docs/domain/commercial-proposal.md records
 * the ownership decision.
 *
 * The server does not re-price a quote, and it does not trust the figures either. It checks that the
 * catalogue the client priced from is still the published one (tier and add-on prices match), that
 * the document's own lines add up to its subtotal, and that subtotal minus discount is the total.
 * A stale tab therefore cannot save yesterday's price as today's proposal.
 *
 * Every statement is scoped by the authenticated workspace. Status is never written by the save:
 * issue, decision and revision are conditional updates inside a transaction that also records the
 * audit row, so two concurrent requests cannot both win.
 */
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';
import { checkQuote, type QuoteSnapshot } from './commercialQuote.js';
import { selectedQuoteLinesMatch } from './selectedQuoteLines.js';
import { catalogIdsFromQuote, createNativeCommercialEntry, nativeCatalogQuoteMatches, nativeCommercialEntries, replaceProposalCatalogLines } from './commercialCatalog.js';
import { proposalOfferDiscount } from './proposalOffer.js';
import { scopeClauses } from './scope.js';
import { addonSelectionIssues, publishedTierFloors, publishedVat, type WebsiteAddonRules } from '../../packages/contracts/src/website-pricing.js';
import { vatSnapshotFrom } from './proposalTax.js';
import { proposalLinkCreate, proposalLinkRevoke } from './commercialProposalLinks.js';
import { commercialTemplateDelete, commercialTemplates, commercialTemplateSave } from './commercialTemplates.js';
import { attributeProposal, commercialPartners, proposalAttributions, saveCommercialPartner, type PartnerAttribution } from './commercialPartners.js';
import { collectionEntries, collectionSummaries, recordProposalCollection, type CollectionEntry, type CollectionSummary } from './proposalCollections.js';
import { getCommercialDocument, issueCommercialDocument, listCommercialDocuments, type CommercialDocument } from './commercialDocuments.js';
import { readCommercialContract, writeCommercialContract, type CommercialContract } from './commercialContracts.js';
import { proposalProfitability } from './projectProfitability.js';
import { partnerSettlementLedger, writePartnerSettlement } from './partnerSettlements.js';
import { proposalInstallments, saveProposalInstallments } from './proposalInstallments.js';
import type { ProposalInstallment } from '../../packages/contracts/src/proposal-installments.js';
import { readRenewalDate, renewalRecommendations, saveRenewalDate } from './contractRenewals.js';
import { companyBusinessCoverage } from './companyBusinessProfile.js';
import { readRecurringTerms, recurringRevenue, saveRecurringTerms } from './contractRecurring.js';
import { recurringInvoices, writeRecurringInvoice } from './recurringInvoices.js';
import type { RenewalDate } from '../../packages/contracts/src/contract-renewal.js';

export const PROPOSAL_STATUSES = ['draft', 'issued', 'accepted', 'declined', 'superseded'] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];


export type ProposalPayload = {
  id: string;
  deliveryProjectId?: string | null;
  reference: string | null;
  internalApprovedAt: string | null;
  internalApprovedBy: string | null;
  clientName: string;
  companyId: string | null;
  opportunityId: string | null;
  /** The market package and the dated offer this proposal was priced from (BR-60). */
  packageId: string | null;
  promotionId: string | null;
  partnerId: string | null;
  partnerAttribution?: PartnerAttribution | null;
  collection?: CollectionSummary | null;
  collectionEntries?: CollectionEntry[];
  installments?: ProposalInstallment[];
  renewal?: RenewalDate | null;
  documents?: CommercialDocument[];
  contract?: CommercialContract | null;
  tierId: string;
  catalogEntryIds: string[];
  addonIds: string[];
  extraPages: number;
  currency: string;
  language: 'ar' | 'en';
  discountKind: 'none' | 'percent' | 'amount';
  discountValue: number | null;
  discountReason: string | null;
  discountActor: string | null;
  subtotal: number;
  discountTotal: number;
  total: number;
  monthlyTotal: number | null;
  yearlyTotal: number | null;
  /** The tax line as it stood when the proposal was issued; null on a draft. */
  vat: { ratePercent: number | null; lineApplies: boolean; registrationNumber: string | null } | null;
  validityDays: number;
  quote: QuoteSnapshot;
  status: ProposalStatus;
  version: number;
  supersedesId: string | null;
  decisionReason: string | null;
  issuedAt: string | null;
  decidedAt: string | null;
  /** The name the client typed when they decided through their link; null when the owner recorded it. */
  decidedByClientName: string | null;
  createdAt: string;
  updatedAt: string;
};

const COLUMNS = `id, reference, client_name, company_id, tier_id, addon_ids, extra_pages, currency,
  language, discount_kind, discount_value, discount_reason, discount_actor, subtotal_egp,
  discount_egp, total_egp, monthly_egp, yearly_egp, validity_days, quote, status, version,
  supersedes_id, decision_reason, issued_at, decided_at, created_at, updated_at,
  vat_rate_percent, vat_line_applies, vat_registration_number, internal_approved_at, internal_approved_by, decided_by_client_name, package_id, promotion_id, opportunity_id, partner_id`;

type Row = {
  internal_approved_at?: Date | null; internal_approved_by?: string | null; decided_by_client_name?: string | null;
  package_id?: string | null; promotion_id?: string | null; opportunity_id: string | null; partner_id?: string | null;
  id: string; reference: string | null; client_name: string; company_id: string | null; tier_id: string;
  addon_ids: string[]; extra_pages: number; currency: string; language: 'ar' | 'en';
  discount_kind: 'none' | 'percent' | 'amount'; discount_value: string | null;
  discount_reason: string | null; discount_actor: string | null; subtotal_egp: string;
  discount_egp: string; total_egp: string; monthly_egp: string | null; yearly_egp: string | null;
  vat_rate_percent?: string | number | null; vat_line_applies?: boolean | null; vat_registration_number?: string | null;
  validity_days: number; quote: QuoteSnapshot; status: ProposalStatus; version: number;
  supersedes_id: string | null; decision_reason: string | null; issued_at: Date | null;
  decided_at: Date | null; created_at: Date; updated_at: Date;
};

const num = (value: string | null): number | null => (value === null ? null : Number(value));

function toProposal(row: Row): ProposalPayload {
  return {
    id: row.id,
    reference: row.reference,
    internalApprovedAt: row.internal_approved_at?.toISOString() ?? null,
    internalApprovedBy: row.internal_approved_by ?? null,
    clientName: row.client_name,
    companyId: row.company_id,
    opportunityId: row.opportunity_id ?? null,
    packageId: row.package_id ?? null,
    promotionId: row.promotion_id ?? null,
    partnerId: row.partner_id ?? null,
    tierId: row.tier_id,
    catalogEntryIds: catalogIdsFromQuote(row.quote),
    addonIds: row.addon_ids,
    extraPages: row.extra_pages,
    currency: row.currency,
    language: row.language,
    discountKind: row.discount_kind,
    discountValue: num(row.discount_value),
    discountReason: row.discount_reason,
    discountActor: row.discount_actor,
    subtotal: Number(row.subtotal_egp),
    discountTotal: Number(row.discount_egp),
    total: Number(row.total_egp),
    monthlyTotal: num(row.monthly_egp),
    yearlyTotal: num(row.yearly_egp),
    validityDays: row.validity_days,
    quote: row.quote,
    // Stored at issue, so a reprint shows the tax line the client was given.
    vat:
      row.vat_line_applies === null || row.vat_line_applies === undefined
        ? null
        : {
            ratePercent: row.vat_rate_percent === null || row.vat_rate_percent === undefined ? null : Number(row.vat_rate_percent),
            lineApplies: Boolean(row.vat_line_applies),
            registrationNumber: row.vat_registration_number ?? null,
          },
    status: row.status,
    version: row.version,
    supersedesId: row.supersedes_id,
    decisionReason: row.decision_reason,
    issuedAt: row.issued_at ? row.issued_at.toISOString() : null,
    decidedAt: row.decided_at ? row.decided_at.toISOString() : null,
    decidedByClientName: row.decided_by_client_name ?? null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function text(value: unknown, max = 4000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function nullableText(value: unknown, max = 4000): string | null {
  const trimmed = text(value, max);
  return trimmed ? trimmed : null;
}

function fail(status: number, error: string, code?: string): DbApiResult {
  return { status, body: code ? { error, code } : { error } };
}


/** What the published price list says, for the two checks the save makes against it. */
type PublishedPrices = { plans: Map<string, number>; addons: Map<string, number | null>; addonUnits: Map<string, string>; addonRules: Array<{ id: string } & WebsiteAddonRules> };

/** The published floor for a tier, from the kit's own values in packages/contracts/src/website-pricing.ts. */
function publishedTierFloor(tierId: string): number | null {
  const match = publishedTierFloors.find((floor) => `tier:${floor.tier}` === tierId || floor.tier === tierId);
  return match ? Number(match.price) : null;
}

async function publishedPrices(client: PoolClient | ReturnType<typeof getDbPool>): Promise<PublishedPrices> {
  const [plans, addons] = await Promise.all([
    client.query<{ id: string; price_egp: number }>('select id, price_egp from crm.website_pricing_plans'),
    client.query<{ id: string; price_egp: number | null; unit: string }>('select id, price_egp, unit from crm.website_pricing_addons order by id for share'),
  ]);
  const rules = await client.query<{ addon_id: string; related_addon_id: string; rule_kind: 'requires' | 'excludes' }>(
    'select addon_id, related_addon_id, rule_kind from crm.website_addon_selection_rules',
  );
  const addonRules = addons.rows.map(row => ({ id: row.id, requiresIds: [] as string[], excludesIds: [] as string[] }));
  const byId = new Map(addonRules.map(row => [row.id, row]));
  for (const rule of rules.rows) byId.get(rule.addon_id)?.[rule.rule_kind === 'requires' ? 'requiresIds' : 'excludesIds'].push(rule.related_addon_id);
  return {
    plans: new Map(plans.rows.map((row) => [row.id, Number(row.price_egp)])),
    addons: new Map(addons.rows.map((row) => [row.id, row.price_egp === null ? null : Number(row.price_egp)])),
    addonUnits: new Map(addons.rows.map((row) => [row.id, row.unit])),
    addonRules,
  };
}

async function recordAudit(
  client: PoolClient,
  user: AuthUser,
  proposalId: string,
  action: string,
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
  changedFields: string[],
): Promise<void> {
  await client.query(
    `insert into crm.audit_logs
       (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
        previous_values, new_values, changed_fields)
     values ($1, $2, 'user', $3, $4, 'commercial_proposal', $5, $6::jsonb, $7::jsonb, $8)`,
    [randomUUID(), user.uid, user.email ?? user.uid, action, proposalId,
      JSON.stringify(previous), JSON.stringify(next), changedFields],
  );
}

async function loadOwned(pool: ReturnType<typeof getDbPool> | PoolClient, workspaceId: string, id: string): Promise<Row | null> {
  const found = await pool.query<Row>(`select ${COLUMNS} from crm.commercial_proposals where id = $1 and workspace_id = $2`, [id, workspaceId]);
  return found.rows[0] ?? null;
}

/**
 * The number an issued proposal is quoted by: the issue date and a slice of the row's own id, so it
 * is unique without a counter, and a client reading it back can be found by it.
 */
export function proposalReference(id: string, issuedAt: Date): string {
  const day = issuedAt.toISOString().slice(0, 10).replace(/-/g, '');
  return `CP-${day}-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

/** Link a proposal to the deal it prices without changing its issued quote snapshot. */
async function linkProposalOpportunity(user: AuthUser, payload: Record<string, unknown>): Promise<DbApiResult> {
  const id = text(payload.id, 80);
  if (!id || !('opportunityId' in payload)) return fail(400, 'Choose a proposal and an opportunity.', 'missing_link');
  const opportunityId = nullableText(payload.opportunityId, 80);
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const current = await client.query<Row>(
      `select ${COLUMNS} from crm.commercial_proposals where workspace_id = $1 and id = $2 for update`,
      [user.uid, id],
    );
    const row = current.rows[0];
    if (!row) {
      await client.query('rollback');
      return fail(404, 'No such proposal.', 'not_found');
    }
    const selected = await client.query('select 1 from crm.delivery_projects where workspace_id = $1 and selected_proposal_id = $2', [user.uid, id]);
    if (selected.rowCount && row.opportunity_id !== opportunityId) {
      await client.query('rollback');
      return fail(409, 'Clear the delivery selection before changing the opportunity.', 'proposal_selected');
    }
    if (opportunityId) {
      const deal = await client.query(
        'select 1 from crm.opportunities where workspace_id = $1 and company_id = $2 and id = $3 and is_deleted = false',
        [user.uid, row.company_id, opportunityId],
      );
      if (!deal.rowCount) {
        await client.query('rollback');
        return fail(400, 'Choose an opportunity for the proposal company.', 'bad_opportunity');
      }
    }
    const updated = await client.query<Row>(
      `update crm.commercial_proposals set opportunity_id = $3, updated_at = now()
        where workspace_id = $1 and id = $2 returning ${COLUMNS}`,
      [user.uid, id, opportunityId],
    );
    await recordAudit(client, user, id, 'commercial_proposal_opportunity_link',
      { opportunityId: row.opportunity_id }, { opportunityId }, ['opportunity_id']);
    await client.query('commit');
    return { status: 200, body: { proposal: toProposal(updated.rows[0]) } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    if ((error as { constraint?: string }).constraint === 'delivery_projects_selected_proposal_fk')
      return fail(409, 'Clear the delivery selection before changing the opportunity.', 'proposal_selected');
    throw error;
  } finally {
    client.release();
  }
}

export async function commercialProposalSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const pool = getDbPool();
  if (payload.catalogEntry !== undefined) {
    const entry = asRecord(payload.catalogEntry);
    return entry.sourceId ? saveCommercialCatalogEntry(user, entry) : createNativeCommercialEntry(user, entry);
  }
  if (payload.partnerEntry !== undefined) return saveCommercialPartner(user, asRecord(payload.partnerEntry));
  if (payload.settlementEntry !== undefined) return writePartnerSettlement(user, asRecord(payload.settlementEntry));
  if (payload.installmentEntry !== undefined) return saveProposalInstallments(user, asRecord(payload.installmentEntry));
  if (payload.renewalEntry !== undefined) return saveRenewalDate(user, asRecord(payload.renewalEntry));
  if (payload.recurringEntry !== undefined) return saveRecurringTerms(user, asRecord(payload.recurringEntry));
  if (payload.recurringInvoiceEntry !== undefined) return writeRecurringInvoice(user, asRecord(payload.recurringInvoiceEntry));
  if (payload.collectionEntry !== undefined) return recordProposalCollection(user, asRecord(payload.collectionEntry));
  if (payload.documentEntry !== undefined) return issueCommercialDocument(user, asRecord(payload.documentEntry));
  if (payload.contractEntry !== undefined) return writeCommercialContract(user, asRecord(payload.contractEntry));
  if (payload.internalApproval === true) return approveCommercialProposal(user, text(payload.id, 80));
  if (payload.linkOpportunity === true) return linkProposalOpportunity(user, payload);
  const requestedId = text(payload.id, 80);
  const id = requestedId || randomUUID();

  const client = await pool.connect();
  try {
    const existing = await loadOwned(client, user.uid, id);
    if (requestedId && !existing) return fail(404, 'No such proposal.', 'not_found');
    if (existing && existing.status !== 'draft') {
      return fail(409, 'Only a draft can be edited. Revise the issued proposal instead.', 'not_draft');
    }

    const clientName = 'clientName' in payload ? text(payload.clientName, 160) : (existing?.client_name ?? '');
    if (!clientName) return fail(400, 'A client name is required.', 'client_required');
    const tierId = 'tierId' in payload ? text(payload.tierId, 80) : (existing?.tier_id ?? '');
    if (!tierId) return fail(400, 'A tier is required.', 'tier_required');
    const addonIds = Array.isArray(payload.addonIds)
      ? payload.addonIds.map((entry) => text(entry, 120)).filter(Boolean)
      : (existing?.addon_ids ?? []);
    const catalogEntryIds = Array.isArray(payload.catalogEntryIds)
      ? payload.catalogEntryIds.map((entry) => text(entry, 80)).filter(Boolean)
      : (existing ? catalogIdsFromQuote(existing.quote) : []);
    if (catalogEntryIds.length && (tierId !== `catalog:${catalogEntryIds[0]}` || addonIds.length
      || payload.packageId || payload.promotionId || Number(payload.extraPages ?? existing?.extra_pages ?? 0))) {
      return fail(400, 'Native catalog proposals cannot include website pricing selections.', 'bad_quote_selection');
    }
    const catalogEntries = catalogEntryIds.length ? await nativeCommercialEntries(client, user.uid, catalogEntryIds) : [];
    if (!catalogEntries) return fail(400, 'A catalog item is unavailable or repeated.', 'bad_catalog_selection');
    const extraPagesRaw = 'extraPages' in payload ? Number(payload.extraPages) : (existing?.extra_pages ?? 0);
    const extraPages = Number.isFinite(extraPagesRaw) ? Math.min(Math.max(Math.trunc(extraPagesRaw), 0), 200) : 0;
    const language = text(payload.language, 2) === 'en' ? 'en' : 'ar';
    const companyId = 'companyId' in payload ? nullableText(payload.companyId, 80) : (existing?.company_id ?? null);
    const partnerId = 'partnerId' in payload ? nullableText(payload.partnerId, 80) : (existing?.partner_id ?? null);
    if (partnerId) {
      const partner = await client.query('select 1 from crm.commercial_partners where workspace_id = $1 and id = $2 and is_active', [user.uid, partnerId]);
      if (!partner.rowCount) return fail(400, 'That partner is not active in this workspace.', 'bad_partner');
    }
    if (existing?.opportunity_id && companyId !== existing.company_id) {
      return fail(409, 'Remove the opportunity link before changing the company.', 'linked_opportunity');
    }
    if (companyId) {
      const company = await client.query('select 1 from crm.companies where id = $1 and workspace_id = $2 and is_deleted = false', [companyId, user.uid]);
      if (!company.rowCount) return fail(400, 'Unknown company.', 'bad_company');
    }

    const prices = await publishedPrices(client);
    const tierPrice = catalogEntries[0]?.priceEgp ?? prices.plans.get(tierId);
    if (tierPrice === undefined) return fail(400, 'That tier is not on the published price list.', 'bad_tier');
    for (const addonId of addonIds) {
      if (!prices.addons.has(addonId)) return fail(400, `The add-on ${addonId} is not on the published price list.`, 'bad_addon');
    }
    const selectionIssues = addonSelectionIssues(addonIds, prices.addonRules);
    if (selectionIssues.length) return {
      status: 400, body: { code: 'addon_rule', error: 'The selected add-ons violate published selection rules.', issues: selectionIssues },
    };

    const checked = checkQuote(payload.quote, {
      tierPrice,
      addonPrices: prices.addons,
      // The floor is published in the price kit, not in the database: read it there and pass it in,
      // rather than keeping a second copy of the number.
      tierFloor: catalogEntries.length ? null : publishedTierFloor(tierId),
    });
    if (!checked.ok) return fail(checked.code === 'price_changed' ? 409 : 400, checked.error, checked.code);
    const quote = checked.quote;
    if (catalogEntries.length ? !nativeCatalogQuoteMatches(quote, catalogEntries, language)
      : !selectedQuoteLinesMatch(quote, tierId, addonIds, prices.addonUnits)) {
      return fail(400, 'The quote lines do not match the selected catalogue items and billing units.', 'bad_quote_selection');
    }
    if (catalogEntries.length) {
      const recurring = (unit: string) => Math.round(catalogEntries.filter(e => e.unit === unit).reduce((sum, e) => sum + e.priceEgp, 0) * 100) / 100;
      quote.monthlyTotal = recurring('per_month') || undefined;
      quote.yearlyTotal = recurring('per_year') || undefined;
    }

    // A package and an offer are priced by the server from their records; the quote's discount has to
    // say exactly that, so a hand-built payload cannot claim a larger saving than the records give.
    const offer = await proposalOfferDiscount(client, user.uid, {
      proposalId: id,
      packageId: catalogEntries.length ? null : ('packageId' in payload ? nullableText(payload.packageId, 120) : (existing?.package_id ?? null)),
      promotionId: catalogEntries.length ? null : ('promotionId' in payload ? nullableText(payload.promotionId, 120) : (existing?.promotion_id ?? null)),
      tierId,
      addonIds,
      tierPrice,
      addonPrices: prices.addons,
    });
    if (!offer.ok) return fail(offer.status, offer.error, offer.code);
    if (offer.amount !== null) {
      const claimed = quote.discount;
      const matches =
        offer.amount === 0 ? claimed === null : claimed !== null && claimed.kind === 'amount' && claimed.amount === offer.amount;
      if (!matches) {
        return fail(409, `The package and offer are worth ${offer.amount} off; the quote says otherwise. Rebuild it.`, 'offer_discount_mismatch');
      }
      if (offer.maxValidityDays !== null && quote.validityDays > offer.maxValidityDays) {
        return fail(400, `The offer ends in ${offer.maxValidityDays} days, so the proposal cannot stay valid longer.`, 'validity_past_offer');
      }
    }

    // The row and its audit entry are one write: a proposal that saved without its audit row, or an
    // audit row for a proposal that rolled back, is a record nobody can trust. Same shape as issue.
    await client.query('begin');
    const saved = await client.query<Row>(
      `insert into crm.commercial_proposals
         (id, workspace_id, client_name, company_id, tier_id, addon_ids, extra_pages, currency, language,
          discount_kind, discount_value, discount_reason, discount_actor, subtotal_egp, discount_egp,
          total_egp, monthly_egp, yearly_egp, validity_days, quote, created_by, package_id, promotion_id, partner_id)
       values ($1,$2,$3,$4,$5,$6::text[],$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20::jsonb,$21,$22,$23,$24)
       on conflict (id) do update set
         package_id = excluded.package_id,
         promotion_id = excluded.promotion_id,
         partner_id = excluded.partner_id,
         client_name = excluded.client_name,
         company_id = excluded.company_id,
         tier_id = excluded.tier_id,
         addon_ids = excluded.addon_ids,
         extra_pages = excluded.extra_pages,
         currency = excluded.currency,
         language = excluded.language,
         discount_kind = excluded.discount_kind,
         discount_value = excluded.discount_value,
         discount_reason = excluded.discount_reason,
         discount_actor = excluded.discount_actor,
         subtotal_egp = excluded.subtotal_egp,
         discount_egp = excluded.discount_egp,
         total_egp = excluded.total_egp,
         monthly_egp = excluded.monthly_egp,
         yearly_egp = excluded.yearly_egp,
         validity_days = excluded.validity_days,
         quote = excluded.quote,
         internal_approved_at = null, internal_approved_by = null,
         updated_at = now()
       where crm.commercial_proposals.workspace_id = excluded.workspace_id
         and crm.commercial_proposals.status = 'draft'
       returning ${COLUMNS}`,
      [id, user.uid, clientName, companyId, tierId, addonIds, extraPages, quote.currency, language,
        quote.discount?.kind ?? 'none', quote.discount?.value ?? null, quote.discount?.reason ?? null,
        quote.discount?.actor ?? null, quote.subtotal, quote.discount?.amount ?? 0, quote.total,
        quote.monthlyTotal ?? null, quote.yearlyTotal ?? null, quote.validityDays, JSON.stringify(quote), user.uid,
        offer.packageId, offer.promotionId, partnerId],
    );
    const row = saved.rows[0];
    if (!row) {
      await client.query('rollback');
      // Why the write did not land, asked after the rollback so the answer is the committed truth:
      // an id that belongs to nobody is a missing proposal (404), an id whose draft was issued under
      // the caller's feet is a conflict (409). Before this, both answered 409, and an id owned by
      // another workspace answered 409 while an unused one answered 200 - three different truths for
      // the same "it is not yours" answer.
      const current = await loadOwned(client, user.uid, id);
      return current
        ? fail(409, 'That proposal changed while it was being saved.', 'conflict')
        : fail(404, 'No such proposal.', 'not_found');
    }
    if (catalogEntryIds.length || (existing && catalogIdsFromQuote(existing.quote).length)) {
      await replaceProposalCatalogLines(client, user.uid, id, catalogEntryIds);
    }
    await recordAudit(client, user, id, existing ? 'commercial_proposal_update' : 'commercial_proposal_create',
      existing ? { status: existing.status, total: Number(existing.total_egp) } : {},
      { status: row.status, total: Number(row.total_egp), clientName }, ['client_name', 'quote', 'total_egp']);
    await client.query('commit');
    return { status: 200, body: { proposal: toProposal(row) } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    if ((error as { code?: string }).code === '23505') return fail(409, 'That proposal number is already taken.', 'reference_taken');
    throw error;
  } finally {
    client.release();
  }
}

export async function commercialProposalGet(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  if (!id) return fail(400, 'Which proposal?', 'no_id');
  const documentId = text(payload.documentId, 80);
  if (documentId) {
    const document = await getCommercialDocument(user.uid, id, documentId);
    return document ? { status: 200, body: { document } } : fail(404, 'No such document.', 'not_found');
  }
  const row = await loadOwned(getDbPool(), user.uid, id);
  if (!row) return fail(404, 'No such proposal.', 'not_found');
  const attribution = (await proposalAttributions(user.uid, [id])).get(id) ?? null;
  const collection = (await collectionSummaries(getDbPool(), user.uid, [id])).get(id) ?? null;
  const entries = await collectionEntries(user.uid, id);
  const documents = await listCommercialDocuments(user.uid, id);
  const contract = await readCommercialContract(user.uid, id);
  const profitability = await proposalProfitability(user.uid, id);
  const installments = await proposalInstallments(getDbPool(), user.uid, id);
  const renewal = await readRenewalDate(user.uid, id);
  const recurring = await readRecurringTerms(user.uid, id);
  const invoices = await recurringInvoices(getDbPool(), user.uid, id);
  const projects = await proposalDeliveryProjects(user.uid, [id]);
  return { status: 200, body: { proposal: { ...toProposal(row), deliveryProjectId: projects.get(id) ?? null, partnerAttribution: attribution, collection, collectionEntries: entries, documents, contract, profitability, installments, renewal, recurring, recurringInvoices: invoices } } };
}

/** Only an explicitly selected proposal owns the delivery handoff. */
async function proposalDeliveryProjects(workspace: string, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const { rows } = await getDbPool().query<{ selected_proposal_id: string; id: string }>(
    `select selected_proposal_id, id from crm.delivery_projects
      where workspace_id = $1 and selected_proposal_id = any($2::text[])`, [workspace, ids]);
  return new Map(rows.map(row => [row.selected_proposal_id, row.id]));
}

export async function commercialProposalsPage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  if (payload.recurringOnly === true) return { status: 200, body: { recurring: await recurringRevenue(user.uid) } };
  if (payload.upsellProposalId !== undefined) {
    const id = text(payload.upsellProposalId, 80);
    if (!id) return fail(400, 'Provide a proposal.', 'invalid_proposal');
    const result = await getDbPool().query<{ company_id: string | null; status: ProposalStatus }>(
      'select company_id, status from crm.commercial_proposals where workspace_id = $1 and id = $2', [user.uid, id]);
    const proposal = result.rows[0];
    if (!proposal) return fail(404, 'No such proposal.', 'not_found');
    if (proposal.status !== 'accepted' || !proposal.company_id) return fail(409, 'An accepted, linked proposal is required.', 'not_eligible');
    const coverage = await companyBusinessCoverage(user, { companyId: proposal.company_id });
    if (coverage.status !== 200) return coverage;
    const included = await getDbPool().query<{ addon_id: string }>(
      `select distinct unnest(addon_ids) as addon_id from crm.commercial_proposals
       where workspace_id = $1 and company_id = $2 and status = 'accepted'`, [user.uid, proposal.company_id]);
    return { status: 200, body: { companyId: proposal.company_id, coverage: coverage.body, includedAddonIds: included.rows.map(row => row.addon_id) } };
  }
  if (payload.renewalsOnly === true) return { status: 200, body: { renewals: await renewalRecommendations(user.uid) } };
  if (payload.settlementsOnly === true) return { status: 200, body: await partnerSettlementLedger(user.uid) };
  if (payload.partnersOnly === true) return commercialPartners(user);
  const params: unknown[] = [user.uid];
  const clauses = ['workspace_id = $1'];

  const status = text(payload.status, 20);
  if (status && status !== 'all') {
    params.push(status);
    clauses.push(`status = $${params.length}`);
  }
  const search = text(payload.search, 120);
  if (search) {
    params.push(`%${search}%`);
    clauses.push(`(client_name ilike $${params.length} or coalesce(reference, '') ilike $${params.length})`);
  }
  // The market and the place in the header are the client's: a proposal tied to no client has no
  // market, so it is listed only when the whole workspace is read.
  const inScope = scopeClauses(payload, 'c', (value) => '$' + params.push(value));
  if (inScope.length) {
    clauses.push(`exists (select 1 from crm.companies c
       where c.workspace_id = $1 and c.id = commercial_proposals.company_id and ${inScope.join(' and ')})`);
  }
  const cursor = asRecord(payload.cursor);
  const cursorId = text(cursor.id, 80);
  const cursorAt = text(cursor.updatedAt, 40);
  if (cursorId && cursorAt) {
    params.push(cursorAt, cursorId);
    clauses.push(`(updated_at, id) < ($${params.length - 1}::timestamptz, $${params.length})`);
  }
  const limit = Math.min(Math.max(Math.trunc(Number(payload.limit)) || 30, 1), 100);
  params.push(limit + 1);
  const { rows } = await getDbPool().query<Row>(
    `select ${COLUMNS} from crm.commercial_proposals where ${clauses.join(' and ')}
      order by updated_at desc, id desc limit $${params.length}`,
    params,
  );
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const attributions = await proposalAttributions(user.uid, page.filter((row) => row.partner_id).map((row) => row.id));
  const collections = await collectionSummaries(getDbPool(), user.uid, page.map((row) => row.id));
  const deliveryProjects = await proposalDeliveryProjects(user.uid, page.map(row => row.id));
  const last = page[page.length - 1];
  // The live link of each issued proposal on this page: when it ends and whether the client opened it.
  // The link itself cannot be shown again, because only its hash is stored.
  const issuedIds = page.filter((row) => row.status === 'issued').map((row) => row.id);
  const links = new Map((issuedIds.length
    ? (await getDbPool().query<{ proposal_id: string; expires_at: Date; first_opened_at: Date | null }>(
      `select proposal_id, expires_at, first_opened_at from crm.commercial_proposal_links
        where workspace_id = $1 and proposal_id = any($2::text[]) and revoked_at is null and expires_at > now()`,
      [user.uid, issuedIds],
    )).rows
    : []).map((link) => [link.proposal_id, { expiresAt: link.expires_at.toISOString(), firstOpenedAt: link.first_opened_at?.toISOString() ?? null }]));
  // The catalogue is read by its own statement, so it does not depend on this page's limit or
  // cursor: a page of one proposal still carries the whole workspace catalog.
  const catalog = payload.includeCatalog === true ? await getDbPool().query<{ id: string; kind: string; source_id: string | null; name_ar: string; name_en: string; price_egp: string | number | null; unit: string }>(
    `select e.id, e.kind, e.source_id, coalesce(e.name_ar, p.name_ar, a.name_ar) as name_ar,
            coalesce(e.name_en, p.name_en, a.name_en) as name_en, coalesce(e.price_egp, p.price_egp, a.price_egp) as price_egp,
            coalesce(e.billing_unit, a.unit, 'per_project') as unit
       from crm.commercial_catalog_entries e
       left join crm.website_pricing_plans p on e.kind = 'package' and p.id = e.source_id
       left join crm.website_pricing_addons a on e.kind in ('product', 'service') and a.id = e.source_id
      where e.workspace_id = $1 and (e.source_id is null or p.id is not null or a.id is not null) order by e.kind, e.id`, [user.uid],
  ) : null;
  return {
    status: 200,
    body: {
      ...(catalog ? { catalog: catalog.rows.map((e) => ({ id: e.id, kind: e.kind, sourceId: e.source_id, nameAr: e.name_ar, nameEn: e.name_en, priceEgp: e.price_egp === null ? null : Number(e.price_egp), unit: e.unit })) } : {}),
      proposals: page.map((row) => ({ ...toProposal(row), deliveryProjectId: deliveryProjects.get(row.id) ?? null, partnerAttribution: attributions.get(row.id) ?? null,
        collection: collections.get(row.id) ?? null, clientLink: links.get(row.id) ?? null })),
      hasMore,
      nextCursor: hasMore && last ? { updatedAt: last.updated_at, id: last.id } : null,
    },
  };
}

export async function commercialProposalIssue(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = text(asRecord(body).id, 80);
  if (!id) return fail(400, 'Which proposal?', 'no_id');
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const current = await client.query<Row>(`select ${COLUMNS} from crm.commercial_proposals
      where id = $1 and workspace_id = $2 for update`, [id, user.uid]);
    const row = current.rows[0];
    if (!row) {
      await client.query('rollback');
      return fail(404, 'No such proposal.', 'not_found');
    }
    if (row.status !== 'draft') {
      await client.query('rollback');
      return fail(409, `This proposal is ${row.status}; only a draft is issued.`, 'not_draft');
    }
    if (!row.internal_approved_at) {
      await client.query('rollback');
      return fail(409, 'Internal approval is required before issuing this proposal.', 'approval_required');
    }
    if (row.supersedes_id) {
      await client.query('select id from crm.commercial_proposals where workspace_id = $1 and id = $2 for update',
        [user.uid, row.supersedes_id]);
      const collected = await client.query('select 1 from crm.proposal_collection_entries where workspace_id = $1 and proposal_id = $2 limit 1',
        [user.uid, row.supersedes_id]);
      const invoiced = await client.query('select 1 from crm.commercial_documents where workspace_id = $1 and proposal_id = $2 limit 1',
        [user.uid, row.supersedes_id]);
      const contracted = await client.query('select 1 from crm.commercial_contracts where workspace_id = $1 and proposal_id = $2',
        [user.uid, row.supersedes_id]);
      if (collected.rowCount || invoiced.rowCount || contracted.rowCount) {
        await client.query('rollback');
        return fail(409, 'A proposal with financial records cannot be replaced. Use a separate scope change.', 'collected_revision');
      }
    }
    if (row.promotion_id) {
      // The offer is held for the rest of this transaction, so two proposals issued at once cannot
      // both take its last place.
      await client.query('select id from crm.price_promotions where workspace_id = $1 and id = $2 for update',
        [user.uid, row.promotion_id]);
      // Read usage in a new statement after acquiring the lock.
      const held = await client.query<{ running: boolean; max_uses: number | null; uses: number }>(
        `select (pr.is_active and current_date between pr.starts_on and pr.ends_on) as running, pr.max_uses,
                (select count(*)::int from crm.promotion_redemptions r
                   join crm.commercial_proposals cp on cp.workspace_id = r.workspace_id and cp.id = r.proposal_id
                  where r.workspace_id = pr.workspace_id and r.promotion_id = pr.id
                    and cp.id <> $3
                    and cp.id is distinct from (select supersedes_id from crm.commercial_proposals
                      where workspace_id = $1 and id = $3)
                    and cp.status in ('issued', 'accepted')) as uses
           from crm.price_promotions pr where pr.workspace_id = $1 and pr.id = $2 for update of pr`,
        [user.uid, row.promotion_id, id],
      );
      const offer = held.rows[0];
      if (!offer || !offer.running) {
        await client.query('rollback');
        return fail(409, 'The offer on this proposal is not running any more. Save it again without it.', 'offer_not_running');
      }
      if (offer.max_uses !== null && offer.uses >= offer.max_uses) {
        await client.query('rollback');
        return fail(409, 'The offer on this proposal has reached its number of clients.', 'offer_used_up');
      }
    }
    const attribution = row.partner_id ? await attributeProposal(client, user.uid, id, row.partner_id) : null;
    if (row.partner_id && !attribution) {
      await client.query('rollback');
      return fail(409, 'The selected partner is no longer active.', 'partner_inactive');
    }
    const vat = vatSnapshotFrom(publishedVat);
    const issuedAt = new Date();
    const updated = await client.query<Row>(
      `update crm.commercial_proposals
          set status = 'issued', reference = $3, issued_at = $4, updated_at = now(),
              vat_rate_percent = $5, vat_line_applies = $6, vat_registration_number = $7
        where id = $1 and workspace_id = $2 and status = 'draft'
        returning ${COLUMNS}`,
      [
        id,
        user.uid,
        proposalReference(row.id, issuedAt),
        issuedAt,
        // The tax line as it stands at this moment, stored on the row so a reprint cannot show
        // figures the issued proposal never held.
        vat.ratePercent,
        vat.lineApplies,
        vat.registrationNumber,
      ],
    );
    const issued = updated.rows[0];
    if (!issued) {
      await client.query('rollback');
      return fail(409, 'The proposal changed while it was being issued.', 'conflict');
    }
    // A revision replaces its predecessor only when it is actually issued, so a draft revision never
    // takes a live proposal out of circulation.
    if (row.supersedes_id) {
      const predecessor = await client.query(
        `update crm.commercial_proposals set status = 'superseded', updated_at = now()
          where id = $1 and workspace_id = $2 and status in ('issued', 'accepted', 'declined')`,
        [row.supersedes_id, user.uid],
      );
      if (predecessor.rowCount !== 1) {
        await client.query('rollback');
        return fail(409, 'The proposal has already been replaced.', 'revision_conflict');
      }
    }
    await recordAudit(client, user, id, 'commercial_proposal_issue', { status: 'draft' },
      { status: 'issued', reference: issued.reference }, ['status', 'reference']);
    await client.query('commit');
    return { status: 200, body: { proposal: { ...toProposal(issued), partnerAttribution: attribution } } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    if ((error as { code?: string }).code === '23505') return fail(409, 'That proposal number is already taken.', 'reference_taken');
    throw error;
  } finally {
    client.release();
  }
}

export async function commercialProposalDecide(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  const decision = text(payload.decision, 20);
  if (!id || (decision !== 'accepted' && decision !== 'declined')) {
    return fail(400, 'A proposal and a decision of accepted or declined are required.', 'bad_request');
  }
  const reason = nullableText(payload.reason, 2000);
  if (decision === 'declined' && !reason) return fail(400, 'A declined proposal has to say why.', 'reason_required');

  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const current = await client.query<Row>(`select ${COLUMNS} from crm.commercial_proposals
      where id = $1 and workspace_id = $2 for update`, [id, user.uid]);
    const row = current.rows[0];
    if (!row) {
      await client.query('rollback');
      return fail(404, 'No such proposal.', 'not_found');
    }
    if (row.status !== 'issued') {
      await client.query('rollback');
      return fail(409, `This proposal is ${row.status}; only an issued proposal is decided.`, 'not_issued');
    }
    const updated = await client.query<Row>(
      `update crm.commercial_proposals
          set status = $3, decision_reason = $4, decided_at = now(), updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'issued'
        returning ${COLUMNS}`,
      [id, user.uid, decision, reason],
    );
    const decided = updated.rows[0];
    if (!decided) {
      await client.query('rollback');
      return fail(409, 'The proposal changed while it was being decided.', 'conflict');
    }
    await recordAudit(client, user, id, `commercial_proposal_${decision}`, { status: 'issued' },
      { status: decision, reason }, ['status', 'decision_reason']);
    await client.query('commit');
    return { status: 200, body: { proposal: toProposal(decided) } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** A new draft of an existing proposal, one version on, pointing at the one it replaces. */
export async function commercialProposalRevise(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  if (!id) return fail(400, 'Which proposal?', 'no_id');
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const current = await client.query<Row>(`select ${COLUMNS} from crm.commercial_proposals
      where id = $1 and workspace_id = $2 for update`, [id, user.uid]);
    const row = current.rows[0];
    if (!row) {
      await client.query('rollback');
      return fail(404, 'No such proposal.', 'not_found');
    }
    if (row.status === 'draft' || row.status === 'superseded') {
      await client.query('rollback');
      return fail(409, `This proposal is ${row.status}; there is nothing to revise.`, 'not_revisable');
    }
    const newId = randomUUID();
    const created = await client.query<Row>(
      `insert into crm.commercial_proposals
         (id, workspace_id, client_name, company_id, tier_id, addon_ids, extra_pages, currency, language,
          discount_kind, discount_value, discount_reason, discount_actor, subtotal_egp, discount_egp,
          total_egp, monthly_egp, yearly_egp, validity_days, quote, version, supersedes_id, created_by,
          package_id, promotion_id, opportunity_id, partner_id)
       select $1, workspace_id, client_name, company_id, tier_id, addon_ids, extra_pages, currency, language,
          discount_kind, discount_value, discount_reason, discount_actor, subtotal_egp, discount_egp,
          total_egp, monthly_egp, yearly_egp, validity_days, quote, version + 1, id, $3,
          package_id, promotion_id, opportunity_id, partner_id
         from crm.commercial_proposals where id = $2 and workspace_id = $4
       returning ${COLUMNS}`,
      [newId, id, user.uid, user.uid],
    );
    const draft = created.rows[0];
    if (!draft) {
      await client.query('rollback');
      return fail(409, 'The proposal could not be revised.', 'conflict');
    }
    await client.query(`insert into crm.commercial_proposal_catalog_lines (workspace_id, proposal_id, catalog_entry_id, position)
      select workspace_id, $1, catalog_entry_id, position from crm.commercial_proposal_catalog_lines
      where workspace_id = $2 and proposal_id = $3`, [newId, user.uid, id]);
    await recordAudit(client, user, newId, 'commercial_proposal_revise', { revisedFrom: id },
      { status: 'draft', version: draft.version }, ['version', 'supersedes_id']);
    await client.query('commit');
    return { status: 200, body: { proposal: toProposal(draft) } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** The one entry point the dispatcher calls, so the switch in db.ts names one handler per domain. */
export async function handleCommercialProposalAction(auth: AuthUser, action: string, payload: unknown): Promise<DbApiResult> {
  switch (action) {
    case 'commercial-proposals':
      return await commercialProposalsPage(auth, payload);
    case 'commercial-proposal-get':
      return await commercialProposalGet(auth, payload);
    case 'commercial-proposal-save':
      return await commercialProposalSave(auth, payload);
    case 'commercial-proposal-issue':
      return await commercialProposalIssue(auth, payload);
    case 'commercial-proposal-decide':
      return await commercialProposalDecide(auth, payload);
    case 'commercial-proposal-revise':
      return await commercialProposalRevise(auth, payload);
    case 'commercial-proposal-link-create':
      return await proposalLinkCreate(auth, payload);
    case 'commercial-proposal-link-revoke':
      return await proposalLinkRevoke(auth, payload);
    case 'commercial-templates':
      return await commercialTemplates(auth);
    case 'commercial-template-save':
      return await commercialTemplateSave(auth, asRecord(payload));
    case 'commercial-template-delete':
      return await commercialTemplateDelete(auth, asRecord(payload));
    default:
      return fail(404, 'Unknown proposal action.', 'unknown_action');
  }
}

/**
 * The published price catalogue is global to the marketing site, not tenant data.
 * `0017_website_pricing.sql` says so in its header, and `0022_website_addons.sql` adds the add-on
 * half the same way: neither table has a workspace column, because every workspace prices from the
 * same published list. A workspace predicate on the source lookup below would therefore match
 * nothing and no catalog could be built. Tenant scope lives on `crm.commercial_catalog_entries`,
 * which is inserted and read by `workspace_id`.
 */
async function saveCommercialCatalogEntry(user: AuthUser, input: Record<string, unknown>): Promise<DbApiResult> {
  const kind = text(input.kind, 20);
  const sourceId = text(input.sourceId, 80);
  if (!['product', 'service', 'package'].includes(kind) || !sourceId) return fail(400, 'Invalid catalog entry.', 'invalid_catalog');
  const pool = getDbPool();
  const source = await pool.query(kind === 'package'
    ? 'select 1 from crm.website_pricing_plans where id = $1'
    : 'select 1 from crm.website_pricing_addons where id = $1', [sourceId]);
  if (!source.rowCount) return fail(400, 'The published price item does not exist.', 'bad_source');
  const saved = await pool.query<{ id: string }>(
    `insert into crm.commercial_catalog_entries (id, workspace_id, kind, source_id) values ($1, $2, $3, $4)
     on conflict (workspace_id, kind, source_id) do update set source_id = excluded.source_id returning id`,
    [randomUUID(), user.uid, kind, sourceId],
  );
  return { status: 200, body: { catalogEntry: saved.rows[0] } };
}

/**
 * Internal approval is recorded by the authenticated workspace user, who is also the person who
 * prepared the proposal. A workspace has one owner and no second role, so this is a sign-off step
 * that unlocks issuing: it is not separation of duties, and it must not be read as an independent
 * manager's approval. The approver is stored (`internal_approved_by`) so the record says who signed.
 */
async function approveCommercialProposal(user: AuthUser, id: string): Promise<DbApiResult> {
  if (!id) return fail(400, 'Which proposal?', 'no_id');
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const updated = await client.query<Row>(
      `update crm.commercial_proposals set internal_approved_at = now(), internal_approved_by = $3, updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'draft' returning ${COLUMNS}`,
      [id, user.uid, user.uid],
    );
    if (!updated.rows[0]) {
      await client.query('rollback');
      return fail(409, 'Only a draft can be approved.', 'not_draft');
    }
    await recordAudit(client, user, id, 'commercial_proposal_internal_approve', {}, { internalApproved: true }, ['internal_approved_at']);
    await client.query('commit');
    return { status: 200, body: { proposal: toProposal(updated.rows[0]) } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
