import { callApi } from '@aqar/api-client';
import type { ProjectProfitability } from '@aqar/contracts/project-profitability';
import type { PartnerSettlementLedger, SettlementCommand } from '@aqar/contracts/partner-settlement';
import type { InstallmentAllocation, InstallmentInput, ProposalInstallment } from '@aqar/contracts/proposal-installments';
import type { RenewalDate, RenewalRecommendation } from '@aqar/contracts/contract-renewal';
import type { RecurringCadence, RecurringInvoice, RecurringRevenue, RecurringTerms } from '@aqar/contracts/contract-recurring';
import type { Quote } from '../websites/pricing';
import { getMarketPricing, type MarketPricing } from '../market-pricing/pricingService';
import type { ClientPain } from './fromPains';
import type { BusinessCoverage } from '@aqar/contracts/business-profile';

/**
 * The saved commercial proposal, as the API returns it.
 *
 * A proposal is the priced offer a client receives. It is not the price list (that is
 * `website-pricing-*`) and not an assistant proposal (an AI change suggestion): the price list is
 * where its figures come from, and this is the document that leaves the building.
 */
export type ProposalStatus = 'draft' | 'issued' | 'accepted' | 'declined' | 'superseded';

export type Proposal = {
  internalApprovedAt?: string | null;
  deliveryProjectId?: string | null;
  id: string;
  reference: string | null;
  clientName: string;
  companyId: string | null;
  opportunityId?: string | null;
  packageId?: string | null;
  promotionId?: string | null;
  partnerId?: string | null;
  partnerAttribution?: { partnerId: string; name: string; commissionBps: number } | null;
  collection?: CollectionSummary | null;
  collectionEntries?: CollectionEntry[];
  installments?: ProposalInstallment[];
  renewal?: RenewalDate | null;
  recurring?: RecurringTerms | null;
  recurringInvoices?: RecurringInvoice[];
  documents?: CommercialDocument[];
  contract?: CommercialContract | null;
  profitability?: ProjectProfitability | null;
  tierId: string;
  catalogEntryIds?: string[];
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
  validityDays: number;
  quote: Quote;
  /**
   * The tax line stored when the proposal was issued. Null for a draft that has never been issued,
   * which is what makes a reprint print the tax line the client was given rather than today's.
   */
  vat: {
    ratePercent: number | null;
    lineApplies: boolean;
    registrationNumber: string | null;
  } | null;
  status: ProposalStatus;
  version: number;
  supersedesId: string | null;
  decisionReason: string | null;
  issuedAt: string | null;
  decidedAt: string | null;
  /** The name a client typed when they decided through their link. Null when the owner recorded it. */
  decidedByClientName?: string | null;
  /** The live link of an issued proposal. The list carries it; a single read does not. */
  clientLink?: ClientLink | null;
  createdAt: string;
  updatedAt: string;
};

export type ClientLink = { expiresAt: string; firstOpenedAt: string | null };

/** The choices a template keeps. No price: a proposal is priced from the list published that day. */
export type ProposalChoices = {
  tierId: string;
  addonIds: string[];
  extraPages: number;
  language: 'ar' | 'en';
};
export type ProposalTemplate = ProposalChoices & { id: string; name: string };

export type ProposalCursor = { updatedAt: string; id: string };
export type ProposalPage = { proposals: Proposal[]; hasMore: boolean; nextCursor: ProposalCursor | null };
export type UpsellContext = { companyId: string; coverage: BusinessCoverage; includedAddonIds: string[] };

export type ProposalDraft = {
  clientName: string;
  tierId: string;
  catalogEntryIds?: string[];
  addonIds: string[];
  extraPages: number;
  language: 'ar' | 'en';
  quote: Quote;
  /** The CRM client the proposal is for, when it was started from its record. */
  companyId?: string | null;
  /** The market package and the running offer the quote was priced from (BR-60). */
  packageId?: string | null;
  promotionId?: string | null;
  partnerId?: string | null;
};

export type CommercialPartner = { id: string; name: string; commissionBps: number; isActive: boolean };
export type CollectionSummary = {
  collectedPiasters: number; refundedPiasters: number; netPiasters: number; commissionPiasters: number | null;
};
export type CollectionEntry = {
  id: string; kind: 'collection' | 'refund'; amountPiasters: number; reference: string; recordedAt: string;
  invoiceId?: string | null; installmentPosition?: number | null; allocations?: InstallmentAllocation[];
};
export type CommercialDocument = {
  id: string; proposalId: string; kind: 'invoice' | 'receipt' | 'refund_receipt'; number: string;
  collectionEntryId: string | null; invoiceId: string | null; issuedAt: string;
  changeRequestId?: string | null;
  snapshot: {
    clientName: string; proposalReference: string | null; currency: string; language: 'ar' | 'en';
    amountPiasters: number; discountPiasters: number; lines: Array<{ id: string; label: string; amount: number; kind: string; unit?: string }>;
    vatRatePercent: number | null; vatRegistrationNumber: string | null; transactionReference: string | null;
  };
};
export type ContractVersion = { version: number; scope: string; terms: string; amountPiasters: number;
  acceptanceReference: string | null; acceptedAt: string | null };
export type ContractChange = { id: string; baseVersion: number; scope: string; terms: string; amountPiasters: number;
  reason: string; status: 'pending' | 'internal_approved' | 'approved' | 'rejected'; decisionReference: string | null };
export type CommercialContract = { id: string; currentVersion: number; versions: ContractVersion[]; changes: ContractChange[] };
export type ContractCommand = { proposalId: string; operation: 'create' | 'request' | 'internal_approve' | 'approve' | 'reject';
  changeId?: string; scope?: string; terms?: string; amount?: string; reason?: string; reference?: string };

/** Everything the screen calls, behind one interface, so a test can hand in its own client. */
export interface ProposalClient {
  list(input?: { status?: string; search?: string; limit?: number; cursor?: ProposalCursor; market?: string; place?: string }): Promise<ProposalPage>;
  /** One proposal, by id. The reprint route reads the stored row and nothing else. */
  get(id: string): Promise<Proposal>;
  save(draft: ProposalDraft & { id?: string }): Promise<Proposal>;
  issue(id: string): Promise<Proposal>;
  decide(id: string, decision: 'accepted' | 'declined', reason?: string): Promise<Proposal>;
  revise(id: string): Promise<Proposal>;
  /** The secret is in this answer and nowhere else: the server keeps a hash. */
  createLink(id: string): Promise<{ token: string; link: ClientLink }>;
  revokeLink(id: string): Promise<unknown>;
  templates(): Promise<ProposalTemplate[]>;
  saveTemplate(template: ProposalChoices & { name: string }): Promise<unknown>;
  deleteTemplate(id: string): Promise<unknown>;
  /** The market's packages and offers. Optional, so a test client can leave the picker out. */
  market?(market: string): Promise<MarketPricing>;
  /** A client's name and the pains of its market with what it said, for a proposal started from CRM. */
  forCompany?(companyId: string): Promise<{ name: string; pains: ClientPain[] }>;
  coverageForCompany?(companyId: string): Promise<BusinessCoverage>;
  upsellContext?(proposalId: string): Promise<UpsellContext>;
  partners?(): Promise<CommercialPartner[]>;
  savePartner?(input: { id?: string; name: string; commissionBps: number; isActive?: boolean }): Promise<CommercialPartner>;
  settlements?(): Promise<PartnerSettlementLedger>;
  writeSettlement?(input: SettlementCommand): Promise<void>;
  recordCollection?(input: { proposalId: string; kind: 'collection' | 'refund'; amount: string; reference: string; invoiceId?: string; installmentPosition?: number }): Promise<CollectionSummary>;
  saveInstallments?(input: { proposalId: string; terms: InstallmentInput[] }): Promise<ProposalInstallment[]>;
  renewals?(): Promise<RenewalRecommendation[]>;
  saveRenewal?(input: RenewalDate & { proposalId: string }): Promise<RenewalDate>;
  recurringRevenue?(): Promise<RecurringRevenue[]>;
  saveRecurring?(input: { proposalId: string; version: number; cadence: RecurringCadence; amount: string; startsOn: string; endsOn: string | null; description: string; reference: string }): Promise<RecurringTerms>;
  recurringInvoice?(input: { proposalId: string; operation: 'issue'; version: number; periodIndex: number } |
    { proposalId: string; operation: 'entry'; invoiceId: string; kind: 'collection' | 'refund'; amount: string; reference: string }): Promise<RecurringInvoice[]>;
  issueDocument?(input: { proposalId: string; collectionEntryId?: string; changeRequestId?: string }): Promise<CommercialDocument>;
  getDocument?(proposalId: string, documentId: string): Promise<CommercialDocument>;
  writeContract?(input: ContractCommand): Promise<CommercialContract>;
}

export const proposalClient: ProposalClient = {
  recurringInvoice: async (recurringInvoiceEntry) => (await callApi<{ invoices: RecurringInvoice[] }>('commercial-proposal-save', { recurringInvoiceEntry })).invoices,
  recurringRevenue: async () => (await callApi<{ recurring: RecurringRevenue[] }>('commercial-proposals', { recurringOnly: true })).recurring,
  saveRecurring: async (recurringEntry) => (await callApi<{ recurring: RecurringTerms }>('commercial-proposal-save', { recurringEntry })).recurring,
  upsellContext: (upsellProposalId) => callApi<UpsellContext>('commercial-proposals', { upsellProposalId }),
  renewals: async () => (await callApi<{ renewals: RenewalRecommendation[] }>('commercial-proposals', { renewalsOnly: true })).renewals,
  saveRenewal: async (renewalEntry) => (await callApi<{ renewal: RenewalDate }>('commercial-proposal-save', { renewalEntry })).renewal,
  saveInstallments: async (installmentEntry) =>
    (await callApi<{ installments: ProposalInstallment[] }>('commercial-proposal-save', { installmentEntry })).installments,
  writeContract: async (contractEntry) =>
    (await callApi<{ contract: CommercialContract }>('commercial-proposal-save', { contractEntry })).contract,
  issueDocument: async (documentEntry) =>
    (await callApi<{ document: CommercialDocument }>('commercial-proposal-save', { documentEntry })).document,
  getDocument: async (id, documentId) =>
    (await callApi<{ document: CommercialDocument }>('commercial-proposal-get', { id, documentId })).document,
  recordCollection: async (collectionEntry) =>
    (await callApi<{ collection: CollectionSummary }>('commercial-proposal-save', { collectionEntry })).collection,
  partners: async () => (await callApi<{ partners: CommercialPartner[] }>('commercial-proposals', { partnersOnly: true })).partners,
  settlements: () => callApi<PartnerSettlementLedger>('commercial-proposals', { settlementsOnly: true }),
  writeSettlement: async (settlementEntry) => { await callApi('commercial-proposal-save', { settlementEntry }); },
  savePartner: async (partnerEntry) =>
    (await callApi<{ partner: CommercialPartner }>('commercial-proposal-save', { partnerEntry })).partner,
  coverageForCompany: (companyId) => callApi<BusinessCoverage>('company-business-coverage', { companyId }),
  market: (market) => getMarketPricing({ market }),
  forCompany: async (companyId) => {
    const [card, pains] = await Promise.all([
      callApi<{ company: { name: string } }>('company-card', { companyId }),
      callApi<{ pains: ClientPain[] }>('company-pains-get', { companyId }),
    ]);
    return { name: card.company.name, pains: pains.pains };
  },
  list: (input = {}) => callApi<ProposalPage>('commercial-proposals', input),
  get: async (id) => (await callApi<{ proposal: Proposal }>('commercial-proposal-get', { id })).proposal,
  save: async (draft) => (await callApi<{ proposal: Proposal }>('commercial-proposal-save', draft)).proposal,
  issue: async (id) => (await callApi<{ proposal: Proposal }>('commercial-proposal-issue', { id })).proposal,
  decide: async (id, decision, reason) =>
    (
      await callApi<{ proposal: Proposal }>('commercial-proposal-decide', {
        id,
        decision,
        reason,
      })
    ).proposal,
  revise: async (id) =>
    (
      await callApi<{ proposal: Proposal }>('commercial-proposal-revise', {
        id,
      })
    ).proposal,
  createLink: (id) => callApi('commercial-proposal-link-create', { id }),
  revokeLink: (id) => callApi('commercial-proposal-link-revoke', { id }),
  templates: async () => (await callApi<{ templates: ProposalTemplate[] }>('commercial-templates', {})).templates,
  saveTemplate: (template) => callApi('commercial-template-save', template),
  deleteTemplate: (id) => callApi('commercial-template-delete', { id }),
};
