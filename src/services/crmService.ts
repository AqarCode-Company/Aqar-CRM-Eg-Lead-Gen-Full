import {
  collection,
  deleteDoc,
  doc,
  DocumentData,
  DocumentSnapshot,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  commitOps,
  type WireOp,
} from './pgClient';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import { filterCompaniesList, type CompanySortField } from '../lib/company-query';
import { ConflictAppError, ValidationAppError } from '../lib/errors';
import { buildCompanyUpdateDiff } from '../lib/companyUpdateDiff';
import { inferLocationHierarchy, resolveCompanyLocation } from '../lib/location';
import {
  buildSearchText,
  buildSearchTokens,
  normalizeArabicText,
} from '../lib/normalization';
import { normalizePhoneNumber } from '../lib/phone';
import {
  activitySchema,
  apiTokenCreateSchema,
  attachmentSchema,
  companySchema,
  contactSchema,
  countrySchema,
  opportunitySchema,
  pipelineStageSchema,
  quickAddSchema,
  regionSchema,
  sectorSchema,
} from '../lib/validation';
import type {
  Activity,
  ApiScope,
  ApiToken,
  Attachment,
  AuditLog,
  Company,
  CompanyFilterParams,
  Contact,
  Country,
  ImportBatch,
  Opportunity,
  PipelineStage,
  ReferenceDataBundle,
  Region,
  SavedView,
  Sector,
  Source,
  StageOutcomeType,
  Tag,
  WebsiteStatus,
} from '../types/crm';
import { enqueueAuditLog } from './auditService';
import { callApi } from './pgClient';
import { makeId, sha256Hex, toDate } from './firestoreHelpers';

function col(ownerId: string, name: string) {
  return collection(db, 'workspaces', ownerId, name);
}

// =============================================================================
// Document Mappers
// =============================================================================
function mapCompany(id: string, d: DocumentData): Company {
  return {
    id,
    ownerId: String(d.ownerId),
    nameAr: d.nameAr ?? null,
    nameEn: d.nameEn ?? null,
    normalizedName: String(d.normalizedName ?? ''),
    sectorId: String(d.sectorId ?? ''),
    countryId: String(d.countryId ?? ''),
    governorateId: d.governorateId ?? null,
    cityId: d.cityId ?? null,
    areaId: d.areaId ?? null,
    regionLabel: d.regionLabel ?? null,
    propertyType: d.propertyType ?? null,
    roomCount: typeof d.roomCount === 'number' ? d.roomCount : null,
    address: d.address ?? null,
    phone: d.phone ?? null,
    phoneE164: d.phoneE164 ?? null,
    email: d.email ?? null,
    website: d.website ?? null,
    demoUrl: d.demoUrl ?? null,
    websiteStatus: (d.websiteStatus as WebsiteStatus) || 'unknown',
    sourceId: d.sourceId ?? null,
    tagIds: Array.isArray(d.tagIds) ? d.tagIds.map(String) : [],
    currentStageCode: d.currentStageCode ?? null,
    lastContactAt: toDate(d.lastContactAt),
    nextAction: d.nextAction ?? null,
    nextActionDueAt: toDate(d.nextActionDueAt),
    notes: d.notes ?? null,
    isDemo: d.isDemo === true,
    searchTokens: Array.isArray(d.searchTokens) ? d.searchTokens.map(String) : [],
    searchText: String(d.searchText ?? ''),
    importBatchId: d.importBatchId ?? null,
    isDeleted: Boolean(d.isDeleted),
    deletedAt: toDate(d.deletedAt),
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
}

function mapContact(id: string, d: DocumentData): Contact {
  return {
    id,
    ownerId: String(d.ownerId),
    companyId: String(d.companyId),
    fullName: String(d.fullName ?? ''),
    jobTitle: d.jobTitle ?? null,
    phone: d.phone ?? null,
    phoneE164: d.phoneE164 ?? null,
    email: d.email ?? null,
    hasWhatsapp: Boolean(d.hasWhatsapp),
    preferredLanguage: d.preferredLanguage === 'en' ? 'en' : 'ar',
    isPrimary: Boolean(d.isPrimary),
    notes: d.notes ?? null,
    isDeleted: Boolean(d.isDeleted),
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
}

function mapOpportunity(id: string, d: DocumentData): Opportunity {
  return {
    id,
    ownerId: String(d.ownerId),
    companyId: String(d.companyId),
    companyName: String(d.companyName ?? ''),
    sectorId: String(d.sectorId ?? ''),
    title: String(d.title ?? ''),
    stageCode: String(d.stageCode ?? 'new'),
    stageId: d.stageId ?? null,
    estimatedValue: typeof d.estimatedValue === 'number' ? d.estimatedValue : null,
    currency: d.currency ?? null,
    probability: typeof d.probability === 'number' ? d.probability : null,
    lostReason: d.lostReason ?? null,
    deferredUntil: toDate(d.deferredUntil),
    nextAction: d.nextAction ?? null,
    nextActionDueAt: toDate(d.nextActionDueAt),
    notes: d.notes ?? null,
    status: (d.status as Opportunity['status']) || 'open',
    importBatchId: d.importBatchId ?? null,
    isDeleted: Boolean(d.isDeleted),
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
}

function mapActivity(id: string, d: DocumentData): Activity {
  return {
    id,
    ownerId: String(d.ownerId),
    companyId: String(d.companyId),
    companyName: String(d.companyName ?? ''),
    contactId: d.contactId ?? null,
    opportunityId: d.opportunityId ?? null,
    type: d.type,
    summary: String(d.summary ?? ''),
    outcome: d.outcome ?? null,
    nextStep: d.nextStep ?? null,
    occurredAt: toDate(d.occurredAt) ?? new Date(),
    dueAt: toDate(d.dueAt),
    completedAt: toDate(d.completedAt),
    isCompleted: Boolean(d.isCompleted),
    importBatchId: d.importBatchId ?? null,
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
}

// =============================================================================
// Reference Data
// =============================================================================
export async function fetchReferenceData(ownerId: string): Promise<ReferenceDataBundle> {
  try {
    const [secSnap, ctrSnap, regSnap, stgSnap, srcSnap, tagSnap] = await Promise.all([
      getDocs(query(col(ownerId, 'sectors'), limit(100))),
      getDocs(query(col(ownerId, 'countries'), limit(100))),
      getDocs(query(col(ownerId, 'regions'), limit(500))),
      getDocs(query(col(ownerId, 'pipelineStages'), limit(300))),
      getDocs(query(col(ownerId, 'sources'), limit(100))),
      getDocs(query(col(ownerId, 'tags'), limit(200))),
    ]);

    const sectors: Sector[] = secSnap.docs
      .map((s) => {
        const d = s.data();
        return {
          id: s.id,
          ownerId: String(d.ownerId),
          code: String(d.code),
          nameAr: String(d.nameAr),
          nameEn: String(d.nameEn),
          sortOrder: Number(d.sortOrder ?? 0),
          isActive: Boolean(d.isActive),
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      })
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const countries: Country[] = ctrSnap.docs.map((c) => {
      const d = c.data();
      return {
        id: c.id,
        ownerId: String(d.ownerId),
        code: String(d.code),
        nameAr: String(d.nameAr),
        nameEn: String(d.nameEn),
        currency: String(d.currency),
        callingCode: String(d.callingCode),
        timezone: String(d.timezone),
        isActive: Boolean(d.isActive),
        createdAt: toDate(d.createdAt),
        updatedAt: toDate(d.updatedAt),
      };
    });

    const regions: Region[] = regSnap.docs.map((r) => {
      const d = r.data();
      return {
        id: r.id,
        ownerId: String(d.ownerId),
        countryId: String(d.countryId),
        parentId: d.parentId ?? null,
        level: d.level,
        nameAr: String(d.nameAr),
        nameEn: String(d.nameEn),
        normalizedName: String(d.normalizedName ?? ''),
        isActive: Boolean(d.isActive),
        createdAt: toDate(d.createdAt),
        updatedAt: toDate(d.updatedAt),
      };
    });

    const pipelineStages: PipelineStage[] = stgSnap.docs
      .map((st) => {
        const d = st.data();
        return {
          id: st.id,
          ownerId: String(d.ownerId),
          sectorId: String(d.sectorId),
          code: String(d.code),
          nameAr: String(d.nameAr),
          nameEn: String(d.nameEn),
          position: Number(d.position ?? 0),
          outcomeType: d.outcomeType as StageOutcomeType,
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      })
      .sort((a, b) => a.position - b.position);

    const sources: Source[] = srcSnap.docs.map((s) => {
      const d = s.data();
      return {
        id: s.id,
        ownerId: String(d.ownerId),
        code: String(d.code),
        nameAr: String(d.nameAr),
        nameEn: String(d.nameEn),
        isActive: Boolean(d.isActive),
        createdAt: toDate(d.createdAt),
        updatedAt: toDate(d.updatedAt),
      };
    });

    const tags: Tag[] = tagSnap.docs.map((t) => {
      const d = t.data();
      return {
        id: t.id,
        ownerId: String(d.ownerId),
        nameAr: String(d.nameAr),
        nameEn: String(d.nameEn),
        normalizedName: String(d.normalizedName ?? ''),
        createdAt: toDate(d.createdAt),
        updatedAt: toDate(d.updatedAt),
      };
    });

    return { sectors, countries, regions, pipelineStages, sources, tags };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/referenceData`);
  }
}

// =============================================================================
// Dashboard Operational Metrics (Bounded & Quota-Efficient)
// =============================================================================
export interface RevenueByStagePoint {
  stageCode: string;
  estimatedValue: number;
  weightedValue: number;
  count: number;
}

export interface RevenueBySectorPoint {
  sectorId: string;
  openValue: number;
  wonValue: number;
  count: number;
}

export interface ForecastStageBreakdown {
  stageCode: string;
  dealCount: number;
  totalValue: number;
  weightedValue: number;
  avgProbability: number;
}

export interface ForecastDealHighlight {
  id: string;
  companyId: string;
  companyName: string;
  title: string;
  stageCode: string;
  estimatedValue: number;
  weightedValue: number;
  probability: number;
  currency: string;
}

export interface RevenueForecastSummary {
  openDealCount: number;
  valuedOpenDealCount: number;
  weightedForecast: number;
  committedForecast: number;
  bestCaseForecast: number;
  expectedTotalWithWon: number;
  avgWinProbability: number;
  byStage: ForecastStageBreakdown[];
  topDeals: ForecastDealHighlight[];
}

export interface DashboardMetrics {
  totalCompanies: number;
  openOpportunitiesCount: number;
  addedThisWeekCount: number;
  dueTodayCount: number;
  overdueCount: number;
  upcoming7DaysCount: number;
  totalPipelineRevenue: number;
  weightedPipelineRevenue: number;
  wonRevenue: number;
  primaryCurrency: string;
  revenueByStage: RevenueByStagePoint[];
  revenueBySector: RevenueBySectorPoint[];
  forecast: RevenueForecastSummary;
  stageCounts: Array<{ stageCode: string; count: number }>;
  websiteCounts: Array<{ status: WebsiteStatus; count: number }>;
  regionCounts: Array<{ regionLabel: string; count: number; filter: CompanyFilterParams }>;
  recentImports: ImportBatch[];
  recentActivities: Activity[];
  recentAuditLogs: AuditLog[];
}

const dashboardMetricsInFlight = new Map<string, Promise<DashboardMetrics>>();

function measureDashboardQuery<T>(
  name: string,
  run: () => Promise<T>,
  rowCount: (value: T) => number,
): Promise<T> {
  const startedAt = typeof performance === 'undefined' ? Date.now() : performance.now();
  return run().then(
    (value) => {
      const endedAt = typeof performance === 'undefined' ? Date.now() : performance.now();
      console.debug('[dashboard-query]', {
        name,
        durationMs: Math.round(endedAt - startedAt),
        rowCount: rowCount(value),
      });
      return value;
    },
    (error: unknown) => {
      const endedAt = typeof performance === 'undefined' ? Date.now() : performance.now();
      console.warn('[dashboard-query]', {
        name,
        durationMs: Math.round(endedAt - startedAt),
        errorType: error instanceof Error ? error.name : 'unknown',
      });
      throw error;
    },
  );
}

export function fetchDashboardMetrics(
  ownerId: string,
  refs?: ReferenceDataBundle,
  locale: 'ar' | 'en' = 'ar',
  signal?: AbortSignal,
): Promise<DashboardMetrics> {
  if (signal) return fetchDashboardMetricsUncached(ownerId, refs, locale, signal);
  const cacheKey = `${ownerId}:${locale}`;
  const inFlight = dashboardMetricsInFlight.get(cacheKey);
  if (inFlight) return inFlight;

  const request = fetchDashboardMetricsUncached(ownerId, refs, locale);
  dashboardMetricsInFlight.set(cacheKey, request);
  void request.finally(() => {
    if (dashboardMetricsInFlight.get(cacheKey) === request) {
      dashboardMetricsInFlight.delete(cacheKey);
    }
  }).catch(() => {
    // The original promise owns the error path; this catch only prevents an
    // unhandled rejection from the cleanup chain.
  });
  return request;
}

async function fetchDashboardMetricsUncached(
  ownerId: string,
  refs?: ReferenceDataBundle,
  locale: 'ar' | 'en' = 'ar',
  signal?: AbortSignal,
): Promise<DashboardMetrics> {
  try {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const next7Days = new Date(endOfToday.getTime() + 7 * 24 * 60 * 60 * 1000);
    type DashboardSnapshot = {
      totalCompanies: number;
      addedThisWeekCount: number;
      websiteCounts: Array<{ status: string; count: string }>;
      regionGroups: Array<{
        country_id: string | null; governorate_id: string | null; city_id: string | null;
        area_id: string | null; region_label: string | null; count: string;
      }>;
      opportunityGroups: Array<{
        stage_code: string; sector_id: string; currency: string | null;
        total_count: string; estimated_value: string; weighted_value: string;
        open_count: string; open_value: string | null; open_weighted_value: string | null;
        open_probability_sum: string; valued_open_count: string; committed_value: string;
        won_value: string; sector_open_value: string;
      }>;
      topDeals: Array<{
        id: string; company_id: string; company_name: string; title: string; stage_code: string;
        estimated_value: string; weighted_value: string; probability: number; currency: string;
      }>;
      dueTodayCount: number;
      overdueCount: number;
      upcoming7DaysCount: number;
      recentImports: Array<{ id: string; data: DocumentData }>;
      recentActivities: Array<{ id: string; data: DocumentData }>;
      recentAuditLogs: Array<{ id: string; data: DocumentData }>;
    };
    const snapshot = await measureDashboardQuery(
      'dashboard.snapshot',
      () => callApi<DashboardSnapshot>('dashboard', {
        weekAgo: weekAgo.toISOString(),
        startOfToday: startOfToday.toISOString(),
        endOfToday: endOfToday.toISOString(),
        next7Days: next7Days.toISOString(),
      }, signal),
      (result) => result.opportunityGroups.length + result.websiteCounts.length +
        result.regionGroups.length + result.recentImports.length +
        result.recentActivities.length + result.recentAuditLogs.length,
    );

    const stageMap = new Map<string, number>();
    const revStageMap = new Map<string, RevenueByStagePoint>();
    const revSectorMap = new Map<string, RevenueBySectorPoint>();
    const forecastStageAcc = new Map<string, {
      dealCount: number; totalValue: number; weightedValue: number; probSum: number;
    }>();
    const currencyCount = new Map<string, number>();
    let totalPipelineRevenue = 0;
    let weightedPipelineRevenue = 0;
    let committedForecast = 0;
    let openProbSum = 0;
    let openDealCount = 0;
    let valuedOpenDealCount = 0;
    let wonRevenue = 0;

    for (const group of snapshot.opportunityGroups) {
      const count = Number(group.total_count ?? 0);
      const estimatedValue = Number(group.estimated_value ?? 0);
      const weightedValue = Number(group.weighted_value ?? 0);
      const openCount = Number(group.open_count ?? 0);
      const openValue = Number(group.open_value ?? 0);
      const openWeightedValue = Number(group.open_weighted_value ?? 0);
      const probabilitySum = Number(group.open_probability_sum ?? 0);
      const wonValue = Number(group.won_value ?? 0);
      const sectorOpenValue = Number(group.sector_open_value ?? 0);
      const committedValue = Number(group.committed_value ?? 0);

      stageMap.set(group.stage_code, (stageMap.get(group.stage_code) ?? 0) + count);
      const stage = revStageMap.get(group.stage_code) ?? {
        stageCode: group.stage_code, estimatedValue: 0, weightedValue: 0, count: 0,
      };
      stage.estimatedValue += estimatedValue;
      stage.weightedValue += weightedValue;
      stage.count += count;
      revStageMap.set(group.stage_code, stage);

      const sector = revSectorMap.get(group.sector_id) ?? {
        sectorId: group.sector_id, openValue: 0, wonValue: 0, count: 0,
      };
      sector.openValue += sectorOpenValue;
      sector.wonValue += wonValue;
      sector.count += count;
      revSectorMap.set(group.sector_id, sector);

      totalPipelineRevenue += openValue;
      weightedPipelineRevenue += openWeightedValue;
      committedForecast += committedValue;
      openProbSum += probabilitySum;
      openDealCount += openCount;
      valuedOpenDealCount += Number(group.valued_open_count ?? 0);
      wonRevenue += wonValue;
      if (group.currency) currencyCount.set(group.currency, (currencyCount.get(group.currency) ?? 0) + count);

      if (openCount > 0) {
        const acc = forecastStageAcc.get(group.stage_code) ?? {
          dealCount: 0, totalValue: 0, weightedValue: 0, probSum: 0,
        };
        acc.dealCount += openCount;
        acc.totalValue += openValue;
        acc.weightedValue += openWeightedValue;
        acc.probSum += probabilitySum;
        forecastStageAcc.set(group.stage_code, acc);
      }
    }

    let primaryCurrency = 'EGP';
    let topCurrencyHits = 0;
    for (const [currency, count] of currencyCount) {
      if (count > topCurrencyHits) {
        topCurrencyHits = count;
        primaryCurrency = currency;
      }
    }
    const stageOrder = new Map<string, number>();
    for (const stage of refs?.pipelineStages ?? []) {
      if (!stageOrder.has(stage.code)) stageOrder.set(stage.code, stage.position);
    }
    const byStage: ForecastStageBreakdown[] = Array.from(forecastStageAcc.entries())
      .map(([stageCode, acc]) => ({
        stageCode,
        dealCount: acc.dealCount,
        totalValue: acc.totalValue,
        weightedValue: acc.weightedValue,
        avgProbability: acc.dealCount > 0 ? Math.round(acc.probSum / acc.dealCount) : 0,
      }))
      .sort((a, b) => (stageOrder.get(a.stageCode) ?? 99) - (stageOrder.get(b.stageCode) ?? 99));
    const topDeals: ForecastDealHighlight[] = snapshot.topDeals.map((deal) => ({
      id: deal.id,
      companyId: deal.company_id,
      companyName: deal.company_name,
      title: deal.title,
      stageCode: deal.stage_code,
      estimatedValue: Number(deal.estimated_value ?? 0),
      weightedValue: Number(deal.weighted_value ?? 0),
      probability: Number(deal.probability ?? 0),
      currency: deal.currency || 'EGP',
    }));
    const forecast: RevenueForecastSummary = {
      openDealCount,
      valuedOpenDealCount,
      weightedForecast: weightedPipelineRevenue,
      committedForecast,
      bestCaseForecast: totalPipelineRevenue + wonRevenue,
      expectedTotalWithWon: wonRevenue + weightedPipelineRevenue,
      avgWinProbability: openDealCount > 0 ? Math.round(openProbSum / openDealCount) : 0,
      byStage,
      topDeals,
    };

    const websiteCounts = snapshot.websiteCounts.map((item) => ({
      status: item.status as WebsiteStatus,
      count: Number(item.count ?? 0),
    }));
    const regionMap = new Map<string, { count: number; filter: CompanyFilterParams }>();
    for (const group of snapshot.regionGroups) {
      const count = Number(group.count ?? 0);
      const pseudoCompany = {
        id: 'dashboard-region',
        countryId: group.country_id ?? '',
        governorateId: group.governorate_id,
        cityId: group.city_id,
        areaId: group.area_id,
        regionLabel: group.region_label,
        address: null,
      } as Company;
      const resolved = refs
        ? resolveCompanyLocation(pseudoCompany, refs, locale)
        : null;
      const regionLabel = resolved?.dashboardBucket ??
        group.region_label ?? group.governorate_id ?? group.city_id ?? group.area_id ?? 'Unspecified';
      const filter = resolved?.dashboardFilter ??
        (regionLabel === 'Unspecified' ? {} : { search: regionLabel });
      const existing = regionMap.get(regionLabel);
      if (existing) existing.count += count;
      else regionMap.set(regionLabel, { count, filter });
    }

    const recentImports: ImportBatch[] = snapshot.recentImports.map((item) => {
      const data = item.data;
      return {
        id: item.id,
        ownerId: String(data.ownerId),
        sourceType: data.sourceType,
        fileName: String(data.fileName),
        fileHash: String(data.fileHash),
        sheetName: data.sheetName ?? null,
        defaultSectorId: data.defaultSectorId ?? null,
        defaultCountryId: data.defaultCountryId ?? null,
        defaultRegionId: data.defaultRegionId ?? null,
        status: data.status,
        totalRows: Number(data.totalRows ?? 0),
        createdCount: Number(data.createdCount ?? 0),
        updatedCount: Number(data.updatedCount ?? 0),
        skippedCount: Number(data.skippedCount ?? 0),
        errorCount: Number(data.errorCount ?? 0),
        undoneAt: toDate(data.undoneAt),
        createdAt: toDate(data.createdAt),
        updatedAt: toDate(data.updatedAt),
      };
    });
    const recentActivities = snapshot.recentActivities.map((item) => mapActivity(item.id, item.data));
    const recentAuditLogs: AuditLog[] = snapshot.recentAuditLogs.map((item) => {
      const data = item.data;
      return {
        id: item.id,
        ownerId: String(data.ownerId),
        actorType: data.actorType,
        actorLabel: String(data.actorLabel),
        action: String(data.action),
        entity: String(data.entity),
        entityId: String(data.entityId),
        previousValues: data.previousValues ?? null,
        newValues: data.newValues ?? null,
        changedFields: Array.isArray(data.changedFields) ? data.changedFields.map(String) : [],
        userAgent: data.userAgent ?? null,
        createdAt: toDate(data.createdAt),
      };
    });

    return {
      totalCompanies: snapshot.totalCompanies,
      openOpportunitiesCount: openDealCount,
      addedThisWeekCount: snapshot.addedThisWeekCount,
      dueTodayCount: snapshot.dueTodayCount,
      overdueCount: snapshot.overdueCount,
      upcoming7DaysCount: snapshot.upcoming7DaysCount,
      totalPipelineRevenue,
      weightedPipelineRevenue,
      wonRevenue,
      primaryCurrency,
      revenueByStage: Array.from(revStageMap.values()),
      revenueBySector: Array.from(revSectorMap.values()),
      forecast,
      stageCounts: Array.from(stageMap.entries()).map(([stageCode, count]) => ({ stageCode, count })),
      websiteCounts,
      regionCounts: Array.from(regionMap.entries())
        .map(([regionLabel, info]) => ({ regionLabel, count: info.count, filter: info.filter }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10),
      recentImports,
      recentActivities,
      recentAuditLogs,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/dashboard`);
  }
}
// =============================================================================
// Companies CRUD, Search & Pagination
// =============================================================================
export interface CompaniesPageParams {
  filters: CompanyFilterParams;
  page: number;
  pageSize: number;
  sortBy: CompanySortField;
  sortDir: 'asc' | 'desc';
  locale: 'ar' | 'en';
  cursor?: { sortValue: string | number | null; id: string } | null;
}
export interface CompaniesPageResult {
  items: Company[];
  totalCount: number;
  hasMore: boolean;
  nextCursor: { sortValue: string | number | null; id: string } | null;
}

export async function listCompaniesPage(
  ownerId: string,
  params: CompaniesPageParams,
  signal?: AbortSignal,
): Promise<CompaniesPageResult> {
  try {
    const result = await callApi<{
      items: Array<{ id: string; data: DocumentData }>;
      totalCount: number;
      hasMore: boolean;
      nextCursor: { sortValue: string | number | null; id: string } | null;
    }>('companies-page', {
      ...params,
      search: normalizeArabicText(params.filters.search),
    }, signal);
    return {
      items: result.items.map((item) => mapCompany(item.id, item.data)),
      totalCount: Number(result.totalCount ?? 0),
      hasMore: Boolean(result.hasMore),
      nextCursor: result.nextCursor ?? null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/companies`);
  }
}

export interface PaginatedCompaniesResult {
  items: Company[];
  lastCursor: DocumentSnapshot | null;
  hasMore: boolean;
}

export async function listAllCompanies(
  ownerId: string,
  includeDeleted = false,
  maxRows = 5000,
): Promise<Company[]> {
  try {
    const snap = await getDocs(
      query(col(ownerId, 'companies'), orderBy('updatedAt', 'desc'), limit(maxRows)),
    );
    const items = snap.docs.map((d) => mapCompany(d.id, d.data()));
    return includeDeleted ? items : items.filter((c) => !c.isDeleted);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/companies`);
  }
}

export async function queryCompanies(
  ownerId: string,
  filters: CompanyFilterParams,
  pageSize = 50,
  cursor: DocumentSnapshot | null = null,
  refs?: ReferenceDataBundle,
): Promise<PaginatedCompaniesResult> {
  try {
    const searchNorm = normalizeArabicText(filters.search);
    const hasClientFilters = Boolean(
      filters.sectorId ||
        filters.countryId ||
        filters.governorateId ||
        filters.cityId ||
        filters.areaId ||
        filters.propertyType ||
        filters.websiteStatus ||
        (filters.demoFilter && filters.demoFilter !== 'all') ||
        filters.stageCode ||
        filters.tagId ||
        filters.sourceId ||
        filters.missingWebsite ||
        filters.missingPhone ||
        filters.noContactDays ||
        filters.includeDeleted,
    );

    const fetchLimit = hasClientFilters || searchNorm ? 1000 : pageSize + 1;

    let q;
    if (!hasClientFilters && !searchNorm && cursor) {
      q = query(
        col(ownerId, 'companies'),
        orderBy('updatedAt', 'desc'),
        startAfter(cursor),
        limit(fetchLimit),
      );
    } else {
      q = query(col(ownerId, 'companies'), orderBy('updatedAt', 'desc'), limit(fetchLimit));
    }

    const snap = await getDocs(q);
    const docs = snap.docs;
    let items = filterCompaniesList(
      docs.map((d) => mapCompany(d.id, d.data())),
      filters,
      refs,
    );

    items.sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));

    const hasMore = !hasClientFilters && !searchNorm && docs.length > pageSize;
    const sliced = items.slice(0, pageSize);
    const lastCursor =
      !hasClientFilters && !searchNorm && docs.length > 0
        ? docs[Math.min(docs.length - 1, pageSize - 1)]
        : null;

    return { items: sliced, lastCursor, hasMore };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/companies`);
  }
}

export async function findPotentialDuplicates(
  ownerId: string,
  name: string,
  countryId: string,
  phoneE164: string | null,
  excludeCompanyId?: string,
): Promise<Company[]> {
  try {
    const norm = normalizeArabicText(name);
    const results = new Map<string, Company>();

    if (norm) {
      const qName = query(
        col(ownerId, 'companies'),
        where('normalizedName', '==', norm),
        limit(10),
      );
      const snap = await getDocs(qName);
      for (const docSnap of snap.docs) {
        const c = mapCompany(docSnap.id, docSnap.data());
        if (!c.isDeleted && c.countryId === countryId && c.id !== excludeCompanyId) {
          results.set(c.id, c);
        }
      }
    }

    if (phoneE164) {
      const qPhone = query(
        col(ownerId, 'companies'),
        where('phoneE164', '==', phoneE164),
        limit(10),
      );
      const snap = await getDocs(qPhone);
      for (const docSnap of snap.docs) {
        const c = mapCompany(docSnap.id, docSnap.data());
        if (!c.isDeleted && c.id !== excludeCompanyId) {
          results.set(c.id, c);
        }
      }
    }

    return Array.from(results.values());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/companies/duplicates`);
  }
}

export interface CreateCompanyInput {
  nameAr?: string | null;
  nameEn?: string | null;
  sectorId: string;
  countryId: string;
  governorateId?: string | null;
  cityId?: string | null;
  areaId?: string | null;
  regionLabel?: string | null;
  propertyType?: string | null;
  roomCount?: number | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  demoUrl?: string | null;
  websiteStatus: WebsiteStatus;
  sourceId?: string | null;
  tagIds?: string[];
  currentStageCode?: string | null;
  nextAction?: string | null;
  nextActionDueAt?: Date | null;
  notes?: string | null;
  allowDuplicate?: boolean;
}

export async function createCompany(
  ownerId: string,
  actorLabel: string,
  input: CreateCompanyInput,
  refs: ReferenceDataBundle,
): Promise<string> {
  const parsed = companySchema.safeParse({
    ...input,
    nameAr: input.nameAr || null,
    nameEn: input.nameEn || null,
    email: input.email || null,
    tagIds: input.tagIds ?? [],
  });
  if (!parsed.success) {
    throw new ValidationAppError(
      'البيانات المدخلة للشركة غير صحيحة',
      parsed.error.issues[0]?.message ?? 'Invalid company data',
      String(parsed.error.issues[0]?.path[0] ?? 'nameAr'),
    );
  }

  const country = refs.countries.find((c) => c.id === parsed.data.countryId);
  const callingCode = country?.callingCode ?? '+20';
  const phoneRes = normalizePhoneNumber(parsed.data.phone, callingCode);

  const primaryName = parsed.data.nameAr || parsed.data.nameEn || '';
  const normalizedName = normalizeArabicText(primaryName);

  if (!input.allowDuplicate) {
    const dups = await findPotentialDuplicates(
      ownerId,
      primaryName,
      parsed.data.countryId,
      phoneRes.e164,
    );
    if (dups.length > 0) {
      throw new ConflictAppError(
        'توجد شركة مسجلة بنفس الاسم أو رقم الهاتف في هذه الدولة',
        'A company with the same name or phone already exists in this country',
        'nameAr',
      );
    }
  }

  const companyId = makeId();
  const resolvedLoc = inferLocationHierarchy(
    {
      countryId: parsed.data.countryId,
      governorateId: parsed.data.governorateId ?? null,
      cityId: parsed.data.cityId ?? null,
      areaId: parsed.data.areaId ?? null,
      regionLabel: parsed.data.regionLabel ?? null,
      address: parsed.data.address ?? null,
    },
    refs.regions,
  );
  const gov = refs.regions.find((r) => r.id === resolvedLoc.governorateId);
  const city = refs.regions.find((r) => r.id === resolvedLoc.cityId);
  const area = refs.regions.find((r) => r.id === resolvedLoc.areaId);
  const regionLabel =
    parsed.data.regionLabel ||
    [gov?.nameAr, city?.nameAr, area?.nameAr].filter(Boolean).join(' · ') ||
    null;

  const tagNames = (parsed.data.tagIds ?? [])
    .map((tid) => refs.tags.find((t) => t.id === tid))
    .filter(Boolean)
    .flatMap((t) => [t!.nameAr, t!.nameEn]);

  const searchParts = [
    parsed.data.nameAr,
    parsed.data.nameEn,
    parsed.data.propertyType,
    parsed.data.address,
    regionLabel,
    gov?.nameAr,
    gov?.nameEn,
    city?.nameAr,
    city?.nameEn,
    parsed.data.phone,
    phoneRes.e164,
    parsed.data.email,
    parsed.data.website,
    parsed.data.demoUrl,
    ...tagNames,
  ];

  const payload = {
    ownerId,
    nameAr: parsed.data.nameAr ?? null,
    nameEn: parsed.data.nameEn ?? null,
    normalizedName,
    sectorId: parsed.data.sectorId,
    countryId: parsed.data.countryId,
    governorateId: resolvedLoc.governorateId,
    cityId: resolvedLoc.cityId,
    areaId: resolvedLoc.areaId,
    regionLabel,
    propertyType: parsed.data.propertyType ?? null,
    roomCount: parsed.data.roomCount ?? null,
    address: parsed.data.address ?? null,
    phone: phoneRes.raw,
    phoneE164: phoneRes.e164,
    email: parsed.data.email || null,
    website: parsed.data.website ?? null,
    demoUrl: parsed.data.demoUrl || null,
    websiteStatus: parsed.data.websiteStatus,
    sourceId: parsed.data.sourceId ?? null,
    tagIds: parsed.data.tagIds ?? [],
    currentStageCode: parsed.data.currentStageCode ?? 'new',
    lastContactAt: null,
    nextAction: parsed.data.nextAction ?? null,
    nextActionDueAt: parsed.data.nextActionDueAt
      ? Timestamp.fromDate(parsed.data.nextActionDueAt)
      : null,
    notes: parsed.data.notes ?? null,
    searchTokens: buildSearchTokens(searchParts),
    searchText: buildSearchText(searchParts),
    importBatchId: null,
    isDeleted: false,
    deletedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(col(ownerId, 'companies'), companyId), payload);
    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'create',
      entity: 'company',
      entityId: companyId,
      previousValues: null,
      newValues: {
        nameAr: payload.nameAr,
        nameEn: payload.nameEn,
        sectorId: payload.sectorId,
        countryId: payload.countryId,
        phoneE164: payload.phoneE164,
      },
      changedFields: ['nameAr', 'nameEn', 'sectorId', 'countryId', 'phoneE164'],
    });
    await batch.commit();
    return companyId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/companies/${companyId}`);
  }
}

export async function quickAddCompany(
  ownerId: string,
  actorLabel: string,
  input: {
    companyName: string;
    sectorId: string;
    countryId: string;
    governorateId?: string | null;
    phone?: string | null;
    contactName?: string | null;
    websiteStatus?: WebsiteStatus;
    demoUrl?: string | null;
    note?: string | null;
    allowDuplicate?: boolean;
  },
  refs: ReferenceDataBundle,
): Promise<string> {
  const parsed = quickAddSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationAppError(
      'يرجى إدخال اسم الشركة والقطاع والدولة',
      parsed.error.issues[0]?.message ?? 'Invalid quick-add data',
    );
  }

  const country = refs.countries.find((c) => c.id === parsed.data.countryId);
  const phoneRes = normalizePhoneNumber(parsed.data.phone, country?.callingCode ?? '+20');
  const isArabic = /[\u0600-\u06FF]/.test(parsed.data.companyName);
  const nameAr = isArabic ? parsed.data.companyName : null;
  const nameEn = isArabic ? null : parsed.data.companyName;

  if (!input.allowDuplicate) {
    const dups = await findPotentialDuplicates(
      ownerId,
      parsed.data.companyName,
      parsed.data.countryId,
      phoneRes.e164,
    );
    if (dups.length > 0) {
      throw new ConflictAppError(
        'تم العثور على شركة مطابقة. راجع التكرار قبل الحفظ.',
        'Potential duplicate company detected.',
      );
    }
  }

  const gov = refs.regions.find((r) => r.id === parsed.data.governorateId);
  const regionLabel = gov ? gov.nameAr : null;
  const defaultStage =
    refs.pipelineStages.find((s) => s.sectorId === parsed.data.sectorId && s.position === 1) ??
    refs.pipelineStages.find((s) => s.sectorId === parsed.data.sectorId);

  const companyId = makeId();
  const oppId = makeId();
  const contactId = makeId();
  const activityId = makeId();
  const cleanContactName = input.contactName?.trim() || null;

  const searchParts = [
    nameAr,
    nameEn,
    regionLabel,
    gov?.nameEn,
    phoneRes.raw,
    phoneRes.e164,
    cleanContactName,
  ];

  const normName =
    normalizeArabicText(parsed.data.companyName) ||
    parsed.data.companyName.trim().toLowerCase().slice(0, 200) ||
    'company';

  try {
    const batch = writeBatch(db);
    batch.set(doc(col(ownerId, 'companies'), companyId), {
      ownerId,
      nameAr,
      nameEn,
      normalizedName: normName,
      sectorId: parsed.data.sectorId,
      countryId: parsed.data.countryId,
      governorateId: parsed.data.governorateId ?? null,
      cityId: null,
      areaId: null,
      regionLabel,
      propertyType: null,
      roomCount: null,
      address: null,
      phone: phoneRes.raw,
      phoneE164: phoneRes.e164,
      email: null,
      website: null,
      demoUrl: parsed.data.demoUrl || null,
      websiteStatus: input.websiteStatus ?? 'unknown',
      sourceId: null,
      tagIds: [],
      currentStageCode: defaultStage?.code ?? 'new',
      lastContactAt: parsed.data.note ? serverTimestamp() : null,
      nextAction: null,
      nextActionDueAt: null,
      notes: parsed.data.note ?? null,
      searchTokens: buildSearchTokens(searchParts),
      searchText: buildSearchText(searchParts),
      importBatchId: null,
      isDeleted: false,
      deletedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (cleanContactName) {
      batch.set(doc(col(ownerId, 'contacts'), contactId), {
        ownerId,
        companyId,
        fullName: cleanContactName.slice(0, 160),
        jobTitle: null,
        phone: phoneRes.raw,
        phoneE164: phoneRes.e164,
        email: null,
        hasWhatsapp: true,
        preferredLanguage: isArabic ? 'ar' : 'en',
        isPrimary: true,
        notes: null,
        isDeleted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(col(ownerId, 'opportunities'), oppId), {
      ownerId,
      companyId,
      companyName: parsed.data.companyName.slice(0, 200),
      sectorId: parsed.data.sectorId,
      title: `${parsed.data.companyName} — Opportunity`.slice(0, 200),
      stageCode: defaultStage?.code ?? 'new',
      stageId: defaultStage?.id ?? null,
      estimatedValue: null,
      currency: country?.currency ?? 'EGP',
      probability: 10,
      lostReason: null,
      deferredUntil: null,
      nextAction: null,
      nextActionDueAt: null,
      notes: parsed.data.note ?? null,
      status: 'open',
      importBatchId: null,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (parsed.data.note) {
      batch.set(doc(col(ownerId, 'activities'), activityId), {
        ownerId,
        companyId,
        companyName: parsed.data.companyName.slice(0, 200),
        contactId: cleanContactName ? contactId : null,
        opportunityId: oppId,
        type: 'note',
        summary: parsed.data.note.slice(0, 1000),
        outcome: null,
        nextStep: null,
        occurredAt: serverTimestamp(),
        dueAt: null,
        completedAt: serverTimestamp(),
        isCompleted: true,
        importBatchId: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'quick_add',
      entity: 'company',
      entityId: companyId,
      previousValues: null,
      newValues: {
        companyName: parsed.data.companyName,
        sectorId: parsed.data.sectorId,
        opportunityId: oppId,
        contactId: cleanContactName ? contactId : null,
      },
      changedFields: ['nameAr', 'nameEn', 'sectorId', 'countryId'],
    });

    await batch.commit();
    return companyId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${ownerId}/companies/${companyId}`);
  }
}

export interface CompanyWritePlan {
  ops: WireOp[];
  changedFields: string[];
}

/**
 * The company edit path, as a plan rather than a commit: the same validation, the same derived
 * fields (normalised name, phone, region label, search tokens and text) and the same audit row a
 * human edit writes. updateCompany commits it directly. Applying an approved proposal sends these
 * same operations to the server, which checks them against the proposal's own payload before
 * running them in one transaction with the proposal state and the field sources.
 * Returns null when nothing changed, which is what the edit form does: no write, no audit row.
 */
export function buildCompanyUpdatePlan(params: {
  ownerId: string;
  actorLabel: string;
  companyId: string;
  input: CreateCompanyInput;
  prev: Company;
  refs: ReferenceDataBundle;
  auditAction?: string;
  actorType?: 'user' | 'assistant';
}): CompanyWritePlan | null {
  const { ownerId, actorLabel, companyId, input, prev, refs } = params;
  const parsed = companySchema.safeParse({
    ...input,
    nameAr: input.nameAr || null,
    nameEn: input.nameEn || null,
    email: input.email || null,
    tagIds: input.tagIds ?? [],
  });
  if (!parsed.success) {
    throw new ValidationAppError(
      'البيانات المدخلة غير صالحة',
      parsed.error.issues[0]?.message ?? 'Invalid company data',
    );
  }

  const country = refs.countries.find((c) => c.id === parsed.data.countryId);
  const phoneRes = normalizePhoneNumber(parsed.data.phone, country?.callingCode ?? '+20');
  const primaryName = parsed.data.nameAr || parsed.data.nameEn || '';
  const resolvedLoc = inferLocationHierarchy(
    {
      countryId: parsed.data.countryId,
      governorateId: parsed.data.governorateId ?? null,
      cityId: parsed.data.cityId ?? null,
      areaId: parsed.data.areaId ?? null,
      regionLabel: parsed.data.regionLabel ?? null,
      address: parsed.data.address ?? null,
    },
    refs.regions,
  );
  const gov = refs.regions.find((r) => r.id === resolvedLoc.governorateId);
  const city = refs.regions.find((r) => r.id === resolvedLoc.cityId);
  const area = refs.regions.find((r) => r.id === resolvedLoc.areaId);
  const regionLabel =
    parsed.data.regionLabel ||
    [gov?.nameAr, city?.nameAr, area?.nameAr].filter(Boolean).join(' · ') ||
    null;

  const tagNames = (parsed.data.tagIds ?? [])
    .map((tid) => refs.tags.find((t) => t.id === tid))
    .filter(Boolean)
    .flatMap((t) => [t!.nameAr, t!.nameEn]);

  const searchParts = [
    parsed.data.nameAr,
    parsed.data.nameEn,
    parsed.data.propertyType,
    parsed.data.address,
    regionLabel,
    gov?.nameAr,
    gov?.nameEn,
    city?.nameAr,
    city?.nameEn,
    phoneRes.raw,
    phoneRes.e164,
    parsed.data.email,
    parsed.data.website,
    parsed.data.demoUrl,
    ...tagNames,
  ];

  const updateFields = {
    nameAr: parsed.data.nameAr ?? null,
    nameEn: parsed.data.nameEn ?? null,
    normalizedName: normalizeArabicText(primaryName),
    sectorId: parsed.data.sectorId,
    countryId: parsed.data.countryId,
    governorateId: resolvedLoc.governorateId,
    cityId: resolvedLoc.cityId,
    areaId: resolvedLoc.areaId,
    regionLabel,
    propertyType: parsed.data.propertyType ?? null,
    roomCount: parsed.data.roomCount ?? null,
    address: parsed.data.address ?? null,
    phone: phoneRes.raw,
    phoneE164: phoneRes.e164,
    email: parsed.data.email || null,
    website: parsed.data.website ?? null,
    demoUrl: parsed.data.demoUrl || null,
    websiteStatus: parsed.data.websiteStatus,
    sourceId: parsed.data.sourceId ?? null,
    tagIds: parsed.data.tagIds ?? [],
    currentStageCode: parsed.data.currentStageCode ?? prev.currentStageCode ?? 'new',
    nextAction: parsed.data.nextAction ?? null,
    nextActionDueAt: parsed.data.nextActionDueAt
      ? Timestamp.fromDate(parsed.data.nextActionDueAt)
      : null,
    notes: parsed.data.notes ?? null,
    searchTokens: buildSearchTokens(searchParts),
    searchText: buildSearchText(searchParts),
    updatedAt: serverTimestamp(),
  };

  // Only the fields that actually changed are written. A blank field that came from a
  // record the form could not resolve is therefore never written back as null, and an
  // empty value reaches the database only when the user cleared a field that had one.
  const { changed, derivedKeys } = buildCompanyUpdateDiff(
    updateFields,
    prev as unknown as Record<string, unknown>,
    {
      searchTokens: [
        'nameAr',
        'nameEn',
        'propertyType',
        'address',
        'regionLabel',
        'phone',
        'phoneE164',
        'email',
        'website',
        'demoUrl',
        'tagIds',
        'governorateId',
        'cityId',
      ],
      searchText: [
        'nameAr',
        'nameEn',
        'propertyType',
        'address',
        'regionLabel',
        'phone',
        'phoneE164',
        'email',
        'website',
        'demoUrl',
        'tagIds',
        'governorateId',
        'cityId',
      ],
      updatedAt: [],
    },
  );

  const changedKeys = Object.keys(changed);
  if (changedKeys.length === 0) {
    // Nothing changed, so nothing is written and the record keeps its updatedAt.
    return null;
  }

  const writeFields: Record<string, unknown> = { ...changed };
  for (const key of derivedKeys) {
    writeFields[key] = (updateFields as unknown as Record<string, unknown>)[key];
  }

  const batch = writeBatch(db);
  batch.update(doc(col(ownerId, 'companies'), companyId), writeFields);
  enqueueAuditLog(batch, ownerId, {
    actorLabel,
    actorType: params.actorType,
    action: params.auditAction ?? 'update',
    entity: 'company',
    entityId: companyId,
    previousValues: {
      nameAr: prev.nameAr,
      nameEn: prev.nameEn,
      phoneE164: prev.phoneE164,
      demoUrl: prev.demoUrl ?? null,
      websiteStatus: prev.websiteStatus,
      currentStageCode: prev.currentStageCode,
    },
    newValues: {
      nameAr: updateFields.nameAr,
      nameEn: updateFields.nameEn,
      phoneE164: updateFields.phoneE164,
      demoUrl: updateFields.demoUrl,
      websiteStatus: updateFields.websiteStatus,
      currentStageCode: updateFields.currentStageCode,
    },
    changedFields: changedKeys,
  });

  return { ops: batch.takeOps(), changedFields: changedKeys };
}

export async function updateCompany(
  ownerId: string,
  actorLabel: string,
  companyId: string,
  input: CreateCompanyInput,
  prev: Company,
  refs: ReferenceDataBundle,
): Promise<void> {
  const plan = buildCompanyUpdatePlan({ ownerId, actorLabel, companyId, input, prev, refs });
  if (!plan) return;
  try {
    await commitOps(plan.ops);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}/companies/${companyId}`);
  }
}

export async function updateCompanyDemoUrl(
  ownerId: string,
  actorLabel: string,
  companyId: string,
  demoUrl: string | null,
  prevDemoUrl: string | null,
): Promise<void> {
  const normalizedDemo = demoUrl?.trim().slice(0, 500) || null;
  try {
    const batch = writeBatch(db);
    batch.update(doc(col(ownerId, 'companies'), companyId), {
      demoUrl: normalizedDemo,
      updatedAt: serverTimestamp(),
    });
    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'update_demo_url',
      entity: 'company',
      entityId: companyId,
      previousValues: { demoUrl: prevDemoUrl },
      newValues: { demoUrl: normalizedDemo },
      changedFields: ['demoUrl'],
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}/companies/${companyId}`);
  }
}

/**
 * Mark a company as a demo project, or stop marking it.
 *
 * A demo is a company the owner made to show a client what a site would look like; it must never count as
 * a real prospect, which is why the flag lives on the row and the prospects list reads it. It is its own
 * write rather than a field on the company form, so a click is one small audit entry and nothing else.
 */
export async function setCompanyDemo(
  ownerId: string,
  actorLabel: string,
  companyId: string,
  isDemo: boolean,
  prevIsDemo: boolean,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(col(ownerId, 'companies'), companyId), {
      isDemo,
      updatedAt: serverTimestamp(),
    });
    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: isDemo ? 'mark_demo' : 'unmark_demo',
      entity: 'company',
      entityId: companyId,
      previousValues: { isDemo: prevIsDemo },
      newValues: { isDemo },
      changedFields: ['isDemo'],
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}/companies/${companyId}`);
  }
}

export async function softDeleteCompany(
  ownerId: string,
  actorLabel: string,
  companyId: string,
  companyName: string,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(col(ownerId, 'companies'), companyId), {
      isDeleted: true,
      deletedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'delete',
      entity: 'company',
      entityId: companyId,
      previousValues: { isDeleted: false, name: companyName },
      newValues: { isDeleted: true },
      changedFields: ['isDeleted', 'deletedAt'],
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}/companies/${companyId}`);
  }
}

export async function restoreCompany(
  ownerId: string,
  actorLabel: string,
  companyId: string,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(col(ownerId, 'companies'), companyId), {
      isDeleted: false,
      deletedAt: null,
      updatedAt: serverTimestamp(),
    });
    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'restore',
      entity: 'company',
      entityId: companyId,
      previousValues: { isDeleted: true },
      newValues: { isDeleted: false },
      changedFields: ['isDeleted', 'deletedAt'],
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}/companies/${companyId}`);
  }
}

export async function bulkArchiveCompanies(
  ownerId: string,
  actorLabel: string,
  companyIds: string[],
): Promise<void> {
  if (companyIds.length === 0) return;
  try {
    for (let i = 0; i < companyIds.length; i += 200) {
      const batch = writeBatch(db);
      for (const cid of companyIds.slice(i, i + 200)) {
        batch.update(doc(col(ownerId, 'companies'), cid), {
          isDeleted: true,
          deletedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        enqueueAuditLog(batch, ownerId, {
          actorLabel,
          action: 'bulk_delete',
          entity: 'company',
          entityId: cid,
          previousValues: { isDeleted: false },
          newValues: { isDeleted: true },
          changedFields: ['isDeleted'],
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}/companies/bulk`);
  }
}

export async function bulkUpdateCompanyStage(
  ownerId: string,
  actorLabel: string,
  companyIds: string[],
  stageCode: string,
): Promise<void> {
  if (companyIds.length === 0) return;
  try {
    for (let i = 0; i < companyIds.length; i += 200) {
      const batch = writeBatch(db);
      for (const cid of companyIds.slice(i, i + 200)) {
        batch.update(doc(col(ownerId, 'companies'), cid), {
          currentStageCode: stageCode,
          updatedAt: serverTimestamp(),
        });
        enqueueAuditLog(batch, ownerId, {
          actorLabel,
          action: 'bulk_stage_update',
          entity: 'company',
          entityId: cid,
          previousValues: null,
          newValues: { currentStageCode: stageCode },
          changedFields: ['currentStageCode'],
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}/companies/bulkStage`);
  }
}

// =============================================================================
// Company Workspace Detail Bundle
// =============================================================================
export interface CompanyDetailBundle {
  company: Company;
  contacts: Contact[];
  opportunities: Opportunity[];
  activities: Activity[];
  attachments: Attachment[];
  auditLogs: AuditLog[];
}

export async function fetchCompanyDetailBundle(
  ownerId: string,
  companyId: string,
  signal?: AbortSignal,
): Promise<CompanyDetailBundle | null> {
  try {
    const companySnap = await getDoc(doc(col(ownerId, 'companies'), companyId), { signal });
    if (!companySnap.exists()) return null;
    const company = mapCompany(companySnap.id, companySnap.data());

    const [contactsSnap, oppsSnap, actsSnap, attSnap, auditsSnap] = await Promise.all([
      getDocs(query(col(ownerId, 'contacts'), where('companyId', '==', companyId), limit(100)), { signal }),
      getDocs(query(col(ownerId, 'opportunities'), where('companyId', '==', companyId), limit(100)), { signal }),
      getDocs(query(col(ownerId, 'activities'), where('companyId', '==', companyId), limit(150)), { signal }),
      getDocs(query(col(ownerId, 'attachments'), where('companyId', '==', companyId), limit(100)), { signal }),
      getDocs(query(col(ownerId, 'auditLogs'), where('entityId', '==', companyId), limit(100)), { signal }),
    ]);

    const contacts = contactsSnap.docs
      .map((d) => mapContact(d.id, d.data()))
      .filter((c) => !c.isDeleted);

    const opportunities = oppsSnap.docs
      .map((d) => mapOpportunity(d.id, d.data()))
      .filter((o) => !o.isDeleted)
      .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));

    const activities = actsSnap.docs
      .map((d) => mapActivity(d.id, d.data()))
      .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());

    const attachments: Attachment[] = attSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        companyId: String(data.companyId),
        opportunityId: data.opportunityId ?? null,
        fileName: String(data.fileName),
        mimeType: String(data.mimeType),
        sizeBytes: Number(data.sizeBytes ?? 0),
        externalUrl: data.externalUrl ?? null,
        notes: data.notes ?? null,
        createdAt: toDate(data.createdAt),
      };
    });

    const auditLogs: AuditLog[] = auditsSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId),
          actorType: data.actorType,
          actorLabel: String(data.actorLabel),
          action: String(data.action),
          entity: String(data.entity),
          entityId: String(data.entityId),
          previousValues: data.previousValues ?? null,
          newValues: data.newValues ?? null,
          changedFields: Array.isArray(data.changedFields) ? data.changedFields.map(String) : [],
          userAgent: data.userAgent ?? null,
          createdAt: toDate(data.createdAt),
        };
      })
      .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));

    return { company, contacts, opportunities, activities, attachments, auditLogs };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `workspaces/${ownerId}/companies/${companyId}`);
  }
}

// =============================================================================
// Contacts CRUD
// =============================================================================
/**
 * How many contacts this workspace actually holds. The list loads a page, so its length is
 * the page size, not the size of the list; the header needs the count from the store.
 */
export async function countContacts(ownerId: string): Promise<number> {
  try {
    const snap = await getCountFromServer(
      query(col(ownerId, 'contacts'), where('isDeleted', '==', false)),
    );
    return snap.data().count;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/contacts`);
    return 0;
  }
}

export async function listContacts(ownerId: string, maxRows = 100): Promise<Contact[]> {
  try {
    const snap = await getDocs(
      query(col(ownerId, 'contacts'), orderBy('updatedAt', 'desc'), limit(maxRows)),
    );
    return snap.docs.map((d) => mapContact(d.id, d.data())).filter((c) => !c.isDeleted);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/contacts`);
  }
}


export interface ContactsPageParams {
  page: number;
  pageSize: number;
  search: string;
  langFilter: '' | 'ar' | 'en';
  whatsappOnly: boolean;
  primaryOnly: boolean;
  sortBy: 'updatedAt' | 'fullName' | 'companyName' | 'jobTitle';
  sortDir: 'asc' | 'desc';
  cursor?: { sortValue: string | null; id: string } | null;
}

export interface ContactsPageResult {
  items: Contact[];
  companyNames: Record<string, string>;
  totalCount: number;
  hasMore: boolean;
  nextCursor: { sortValue: string | null; id: string } | null;
}

export async function listContactsPage(
  ownerId: string,
  filters: ContactsPageParams,
  signal?: AbortSignal,
): Promise<ContactsPageResult> {
  try {
    const result = await callApi<{
      items: Array<{ id: string; data: DocumentData; companyName: string }>;
      totalCount: number;
      hasMore: boolean;
      nextCursor: { sortValue: string | null; id: string } | null;
    }>('contacts-page', {
      ...filters,
      search: normalizeArabicText(filters.search),
    }, signal);
    const companyNames: Record<string, string> = {};
    const items = result.items.map((item) => {
      if (item.companyName) companyNames[String(item.data.companyId ?? '')] = item.companyName;
      return mapContact(item.id, item.data);
    });
    return {
      items,
      companyNames,
      totalCount: Number(result.totalCount ?? 0),
      hasMore: Boolean(result.hasMore),
      nextCursor: result.nextCursor ?? null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/contacts`);
  }
}


/**
 * Resolve only companies referenced by the visible contacts instead of loading a
 * second, unrelated company dataset just to display company names.
 */
export async function listCompaniesByIds(ownerId: string, companyIds: string[]): Promise<Company[]> {
  const ids = Array.from(new Set(companyIds.filter(Boolean))).slice(0, 500);
  if (ids.length === 0) return [];

  try {
    const snap = await getDocs(
      query(col(ownerId, 'companies'), where('id', 'in', ids), limit(ids.length)),
    );
    return snap.docs.map((d) => mapCompany(d.id, d.data())).filter((company) => !company.isDeleted);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/companies`);
  }
}

export async function createContact(
  ownerId: string,
  actorLabel: string,
  input: {
    companyId: string;
    fullName: string;
    jobTitle?: string | null;
    phone?: string | null;
    email?: string | null;
    hasWhatsapp: boolean;
    preferredLanguage: 'ar' | 'en';
    isPrimary: boolean;
    notes?: string | null;
  },
  callingCode = '+20',
): Promise<string> {
  const parsed = contactSchema.safeParse({ ...input, email: input.email || null });
  if (!parsed.success) {
    throw new ValidationAppError(
      'بيانات جهة الاتصال غير صالحة',
      parsed.error.issues[0]?.message ?? 'Invalid contact data',
    );
  }

  const phoneRes = normalizePhoneNumber(parsed.data.phone, callingCode);
  const contactId = makeId();

  try {
    const batch = writeBatch(db);
    batch.set(doc(col(ownerId, 'contacts'), contactId), {
      ownerId,
      companyId: parsed.data.companyId,
      fullName: parsed.data.fullName,
      jobTitle: parsed.data.jobTitle ?? null,
      phone: phoneRes.raw,
      phoneE164: phoneRes.e164,
      email: parsed.data.email || null,
      hasWhatsapp: parsed.data.hasWhatsapp,
      preferredLanguage: parsed.data.preferredLanguage,
      isPrimary: parsed.data.isPrimary,
      notes: parsed.data.notes ?? null,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'create',
      entity: 'contact',
      entityId: parsed.data.companyId,
      previousValues: null,
      newValues: { contactId, fullName: parsed.data.fullName, phoneE164: phoneRes.e164 },
      changedFields: ['fullName', 'phoneE164'],
    });
    await batch.commit();
    return contactId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/contacts/${contactId}`);
  }
}

export async function softDeleteContact(
  ownerId: string,
  actorLabel: string,
  contact: Contact,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(col(ownerId, 'contacts'), contact.id), {
      isDeleted: true,
      updatedAt: serverTimestamp(),
    });
    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'delete',
      entity: 'contact',
      entityId: contact.companyId,
      previousValues: { contactId: contact.id, fullName: contact.fullName },
      newValues: { isDeleted: true },
      changedFields: ['isDeleted'],
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}/contacts/${contact.id}`);
  }
}

// =============================================================================
// Opportunities CRUD & Stage Transitions
// =============================================================================
export interface BoardBundle {
  opportunities: Opportunity[];
  companies: Array<{ id: string; governorateId: string | null; countryId: string | null }>;
  counts: {
    companies: number;
    openOpportunities: number;
    activitiesDue: number;
    pipelineValue: number;
  };
}

/**
 * Everything the board needs in one request: the opportunities, the company
 * fields it groups by, and the headline counts computed as SQL aggregates on
 * the server instead of shipping rows the browser would only count.
 */
export async function fetchBoardData(ownerId: string, signal?: AbortSignal): Promise<BoardBundle> {
  try {
    const response = await callApi<{
      opportunities: Array<{ id: string; data: DocumentData }>;
      companies: Array<{ id: string; data: DocumentData }>;
      counts: BoardBundle['counts'];
    }>('board', {}, signal);
    return {
      opportunities: response.opportunities.map((doc) => mapOpportunity(doc.id, doc.data)),
      companies: response.companies.map((doc) => ({
        id: doc.id,
        governorateId: (doc.data.governorateId as string | null) ?? null,
        countryId: (doc.data.countryId as string | null) ?? null,
      })),
      counts: response.counts,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/board`);
  }
}

export async function listOpportunities(ownerId: string, maxRows = 150): Promise<Opportunity[]> {
  try {
    const snap = await getDocs(
      query(col(ownerId, 'opportunities'), orderBy('updatedAt', 'desc'), limit(maxRows)),
    );
    return snap.docs.map((d) => mapOpportunity(d.id, d.data())).filter((o) => !o.isDeleted);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/opportunities`);
  }
}

export async function createOpportunity(
  ownerId: string,
  actorLabel: string,
  input: {
    companyId: string;
    companyName: string;
    sectorId: string;
    title: string;
    stageCode: string;
    stageId?: string | null;
    estimatedValue?: number | null;
    currency?: string | null;
    probability?: number | null;
    lostReason?: string | null;
    deferredUntil?: Date | null;
    nextAction?: string | null;
    nextActionDueAt?: Date | null;
    notes?: string | null;
    status: Opportunity['status'];
  },
): Promise<string> {
  const parsed = opportunitySchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationAppError(
      'بيانات الفرصة غير مكتملة أو غير صالحة',
      parsed.error.issues[0]?.message ?? 'Invalid opportunity data',
    );
  }

  const oppId = makeId();
  try {
    const batch = writeBatch(db);
    batch.set(doc(col(ownerId, 'opportunities'), oppId), {
      ownerId,
      companyId: parsed.data.companyId,
      companyName: parsed.data.companyName,
      sectorId: parsed.data.sectorId,
      title: parsed.data.title,
      stageCode: parsed.data.stageCode,
      stageId: parsed.data.stageId ?? null,
      estimatedValue: parsed.data.estimatedValue ?? null,
      currency: parsed.data.currency ?? 'EGP',
      probability: parsed.data.probability ?? null,
      lostReason: parsed.data.lostReason ?? null,
      deferredUntil: parsed.data.deferredUntil
        ? Timestamp.fromDate(parsed.data.deferredUntil)
        : null,
      nextAction: parsed.data.nextAction ?? null,
      nextActionDueAt: parsed.data.nextActionDueAt
        ? Timestamp.fromDate(parsed.data.nextActionDueAt)
        : null,
      notes: parsed.data.notes ?? null,
      status: parsed.data.status,
      importBatchId: null,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(col(ownerId, 'companies'), parsed.data.companyId), {
      currentStageCode: parsed.data.stageCode,
      updatedAt: serverTimestamp(),
    });
    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'create',
      entity: 'opportunity',
      entityId: parsed.data.companyId,
      previousValues: null,
      newValues: { oppId, title: parsed.data.title, stageCode: parsed.data.stageCode },
      changedFields: ['title', 'stageCode'],
    });
    await batch.commit();
    return oppId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/opportunities/${oppId}`);
  }
}

export async function transitionOpportunityStage(
  ownerId: string,
  actorLabel: string,
  opp: Opportunity,
  targetStage: PipelineStage,
  options?: { lostReason?: string | null; deferredUntil?: Date | null },
): Promise<void> {
  const nextStatus: Opportunity['status'] = targetStage.outcomeType;

  if (nextStatus === 'lost' && !options?.lostReason?.trim()) {
    throw new ValidationAppError(
      'يجب إدخال سبب الخسارة عند نقل الفرصة إلى مرحلة خسارة',
      'Lost reason is required when moving to a Lost stage',
      'lostReason',
    );
  }
  if (nextStatus === 'deferred' && !options?.deferredUntil) {
    throw new ValidationAppError(
      'يجب تحديد تاريخ العودة للمتابعة عند تأجيل الفرصة',
      'Return date is required when moving to a Deferred stage',
      'deferredUntil',
    );
  }

  const probMap: Record<string, number> = {
    new: 10,
    contacted: 20,
    qualified: 40,
    proposal_demo: 60,
    negotiation: 80,
    won: 100,
    lost: 0,
    deferred: 25,
  };

  const actId = makeId();
  try {
    const batch = writeBatch(db);
    batch.update(doc(col(ownerId, 'opportunities'), opp.id), {
      stageCode: targetStage.code,
      stageId: targetStage.id,
      status: nextStatus,
      lostReason: nextStatus === 'lost' ? (options?.lostReason?.trim() ?? null) : null,
      deferredUntil:
        nextStatus === 'deferred' && options?.deferredUntil
          ? Timestamp.fromDate(options.deferredUntil)
          : null,
      probability: probMap[targetStage.code] ?? opp.probability ?? 30,
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(col(ownerId, 'companies'), opp.companyId), {
      currentStageCode: targetStage.code,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(col(ownerId, 'activities'), actId), {
      ownerId,
      companyId: opp.companyId,
      companyName: opp.companyName,
      contactId: null,
      opportunityId: opp.id,
      type: 'stage_change',
      summary: `${opp.stageCode} → ${targetStage.code}`,
      outcome: options?.lostReason ?? null,
      nextStep: null,
      occurredAt: serverTimestamp(),
      dueAt:
        nextStatus === 'deferred' && options?.deferredUntil
          ? Timestamp.fromDate(options.deferredUntil)
          : null,
      completedAt: serverTimestamp(),
      isCompleted: true,
      importBatchId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'stage_change',
      entity: 'opportunity',
      entityId: opp.companyId,
      previousValues: { stageCode: opp.stageCode, status: opp.status },
      newValues: { stageCode: targetStage.code, status: nextStatus },
      changedFields: ['stageCode', 'status'],
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}/opportunities/${opp.id}`);
  }
}

// =============================================================================
// Activities & Follow-Ups
// =============================================================================
export async function listActivities(ownerId: string, maxRows = 150, signal?: AbortSignal): Promise<Activity[]> {
  try {
    const snap = await getDocs(
      query(col(ownerId, 'activities'), orderBy('occurredAt', 'desc'), limit(maxRows)),
      { signal },
    );
    return snap.docs.map((d) => mapActivity(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/activities`);
  }
}

export async function createActivity(
  ownerId: string,
  actorLabel: string,
  input: {
    companyId: string;
    companyName: string;
    contactId?: string | null;
    opportunityId?: string | null;
    type: Activity['type'];
    summary: string;
    outcome?: string | null;
    nextStep?: string | null;
    occurredAt: Date;
    dueAt?: Date | null;
    isCompleted: boolean;
  },
): Promise<string> {
  const parsed = activitySchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationAppError(
      'بيانات النشاط غير صالحة',
      parsed.error.issues[0]?.message ?? 'Invalid activity data',
    );
  }

  const activityId = makeId();
  try {
    const batch = writeBatch(db);
    batch.set(doc(col(ownerId, 'activities'), activityId), {
      ownerId,
      companyId: parsed.data.companyId,
      companyName: parsed.data.companyName,
      contactId: parsed.data.contactId ?? null,
      opportunityId: parsed.data.opportunityId ?? null,
      type: parsed.data.type,
      summary: parsed.data.summary,
      outcome: parsed.data.outcome ?? null,
      nextStep: parsed.data.nextStep ?? null,
      occurredAt: Timestamp.fromDate(parsed.data.occurredAt),
      dueAt: parsed.data.dueAt ? Timestamp.fromDate(parsed.data.dueAt) : null,
      completedAt: parsed.data.isCompleted ? serverTimestamp() : null,
      isCompleted: parsed.data.isCompleted,
      importBatchId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(col(ownerId, 'companies'), parsed.data.companyId), {
      lastContactAt: Timestamp.fromDate(parsed.data.occurredAt),
      nextAction: parsed.data.nextStep ?? null,
      nextActionDueAt: parsed.data.dueAt ? Timestamp.fromDate(parsed.data.dueAt) : null,
      updatedAt: serverTimestamp(),
    });

    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'create',
      entity: 'activity',
      entityId: parsed.data.companyId,
      previousValues: null,
      newValues: { activityId, type: parsed.data.type, summary: parsed.data.summary },
      changedFields: ['type', 'summary'],
    });

    await batch.commit();
    return activityId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/activities/${activityId}`);
  }
}

export async function completeFollowUpAndScheduleNext(
  ownerId: string,
  actorLabel: string,
  activity: Activity,
  outcome: string,
  nextFollowUp?: { summary: string; dueAt: Date; type: Activity['type'] } | null,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(col(ownerId, 'activities'), activity.id), {
      isCompleted: true,
      completedAt: serverTimestamp(),
      outcome: outcome || activity.outcome,
      nextStep: nextFollowUp?.summary ?? activity.nextStep,
      updatedAt: serverTimestamp(),
    });

    if (nextFollowUp) {
      const nextId = makeId();
      batch.set(doc(col(ownerId, 'activities'), nextId), {
        ownerId,
        companyId: activity.companyId,
        companyName: activity.companyName,
        contactId: activity.contactId,
        opportunityId: activity.opportunityId,
        type: nextFollowUp.type,
        summary: nextFollowUp.summary.slice(0, 1000),
        outcome: null,
        nextStep: null,
        occurredAt: serverTimestamp(),
        dueAt: Timestamp.fromDate(nextFollowUp.dueAt),
        completedAt: null,
        isCompleted: false,
        importBatchId: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(col(ownerId, 'companies'), activity.companyId), {
      lastContactAt: serverTimestamp(),
      nextAction: nextFollowUp ? nextFollowUp.summary.slice(0, 300) : null,
      nextActionDueAt: nextFollowUp ? Timestamp.fromDate(nextFollowUp.dueAt) : null,
      updatedAt: serverTimestamp(),
    });

    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'complete_followup',
      entity: 'activity',
      entityId: activity.companyId,
      previousValues: { isCompleted: false },
      newValues: { isCompleted: true, outcome },
      changedFields: ['isCompleted', 'outcome'],
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}/activities/${activity.id}`);
  }
}

// =============================================================================
// Attachments Metadata
// =============================================================================
export async function createAttachmentMetadata(
  ownerId: string,
  actorLabel: string,
  input: {
    companyId: string;
    opportunityId?: string | null;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    externalUrl?: string | null;
    notes?: string | null;
  },
): Promise<string> {
  const parsed = attachmentSchema.safeParse({
    ...input,
    externalUrl: input.externalUrl || null,
  });
  if (!parsed.success) {
    throw new ValidationAppError(
      'بيانات المرفق غير صالحة',
      parsed.error.issues[0]?.message ?? 'Invalid attachment metadata',
    );
  }
  const attId = makeId();
  try {
    const batch = writeBatch(db);
    batch.set(doc(col(ownerId, 'attachments'), attId), {
      ownerId,
      companyId: parsed.data.companyId,
      opportunityId: parsed.data.opportunityId ?? null,
      fileName: parsed.data.fileName,
      mimeType: parsed.data.mimeType,
      sizeBytes: parsed.data.sizeBytes,
      externalUrl: parsed.data.externalUrl || null,
      notes: parsed.data.notes ?? null,
      createdAt: serverTimestamp(),
    });
    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'create',
      entity: 'attachment',
      entityId: parsed.data.companyId,
      previousValues: null,
      newValues: { attId, fileName: parsed.data.fileName },
      changedFields: ['fileName'],
    });
    await batch.commit();
    return attId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/attachments/${attId}`);
  }
}

export async function deleteAttachmentMetadata(
  ownerId: string,
  attachmentId: string,
): Promise<void> {
  try {
    await deleteDoc(doc(col(ownerId, 'attachments'), attachmentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `workspaces/${ownerId}/attachments/${attachmentId}`);
  }
}

// =============================================================================
// Saved Views
// =============================================================================
export async function listSavedViews(ownerId: string): Promise<SavedView[]> {
  try {
    const snap = await getDocs(query(col(ownerId, 'savedViews'), limit(50)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        name: String(data.name),
        entity: data.entity,
        filters: (data.filters as Record<string, unknown>) ?? {},
        createdAt: toDate(data.createdAt),
        updatedAt: toDate(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/savedViews`);
  }
}

export async function createSavedView(
  ownerId: string,
  name: string,
  entity: SavedView['entity'],
  filters: Record<string, unknown>,
): Promise<string> {
  const viewId = makeId();
  const cleanFilters: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== '' && v !== false && v !== null) {
      cleanFilters[k] = v;
    }
  }
  try {
    await setDoc(doc(col(ownerId, 'savedViews'), viewId), {
      ownerId,
      name: name.trim().slice(0, 120),
      entity,
      filters: cleanFilters,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return viewId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/savedViews/${viewId}`);
  }
}

export async function deleteSavedView(ownerId: string, viewId: string): Promise<void> {
  try {
    await deleteDoc(doc(col(ownerId, 'savedViews'), viewId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `workspaces/${ownerId}/savedViews/${viewId}`);
  }
}

// =============================================================================
// Settings Reference Entities & Workspace Preferences
// =============================================================================
export async function updateWorkspacePreferences(
  ownerId: string,
  actorLabel: string,
  prefs: { locale: 'ar' | 'en'; timezone: string; pageSize: number; ownerName: string },
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', ownerId), {
      locale: prefs.locale,
      timezone: prefs.timezone.slice(0, 64),
      pageSize: Math.min(100, Math.max(10, prefs.pageSize)),
      ownerName: prefs.ownerName.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'update',
      entity: 'workspace',
      entityId: ownerId,
      previousValues: null,
      newValues: prefs,
      changedFields: ['locale', 'timezone', 'pageSize', 'ownerName'],
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}`);
  }
}

export async function createSector(
  ownerId: string,
  input: { code: string; nameAr: string; nameEn: string; sortOrder: number },
): Promise<void> {
  const parsed = sectorSchema.safeParse({ ...input, isActive: true });
  if (!parsed.success) throw new ValidationAppError('بيانات القطاع غير صالحة', 'Invalid sector');
  const id = `sec_${parsed.data.code}_${makeId().slice(0, 6)}`;
  try {
    await setDoc(doc(col(ownerId, 'sectors'), id), {
      ownerId,
      ...parsed.data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/sectors/${id}`);
  }
}

export async function createCountry(
  ownerId: string,
  input: { code: string; nameAr: string; nameEn: string; currency: string; callingCode: string; timezone: string },
): Promise<void> {
  const parsed = countrySchema.safeParse({ ...input, code: input.code.toUpperCase(), isActive: true });
  if (!parsed.success) throw new ValidationAppError('بيانات الدولة غير صالحة', 'Invalid country');
  const id = `ctr_${parsed.data.code.toLowerCase()}_${makeId().slice(0, 6)}`;
  try {
    await setDoc(doc(col(ownerId, 'countries'), id), {
      ownerId,
      ...parsed.data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/countries/${id}`);
  }
}

export async function createRegion(
  ownerId: string,
  input: { countryId: string; parentId?: string | null; level: Region['level']; nameAr: string; nameEn: string },
): Promise<void> {
  const parsed = regionSchema.safeParse({ ...input, isActive: true });
  if (!parsed.success) throw new ValidationAppError('بيانات المنطقة غير صالحة', 'Invalid region');
  const id = `reg_${makeId().slice(0, 12)}`;
  try {
    await setDoc(doc(col(ownerId, 'regions'), id), {
      ownerId,
      countryId: parsed.data.countryId,
      parentId: parsed.data.parentId ?? null,
      level: parsed.data.level,
      nameAr: parsed.data.nameAr,
      nameEn: parsed.data.nameEn,
      normalizedName: normalizeArabicText(`${parsed.data.nameAr} ${parsed.data.nameEn}`),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/regions/${id}`);
  }
}

export async function createPipelineStage(
  ownerId: string,
  input: { sectorId: string; code: string; nameAr: string; nameEn: string; position: number; outcomeType: StageOutcomeType },
): Promise<void> {
  const parsed = pipelineStageSchema.safeParse(input);
  if (!parsed.success) throw new ValidationAppError('بيانات المرحلة غير صالحة', 'Invalid stage');
  const id = `stg_${makeId().slice(0, 12)}`;
  try {
    await setDoc(doc(col(ownerId, 'pipelineStages'), id), {
      ownerId,
      ...parsed.data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/pipelineStages/${id}`);
  }
}

export async function createSource(
  ownerId: string,
  input: { code: string; nameAr: string; nameEn: string },
): Promise<void> {
  const id = `src_${makeId().slice(0, 10)}`;
  try {
    await setDoc(doc(col(ownerId, 'sources'), id), {
      ownerId,
      code: input.code.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 40),
      nameAr: input.nameAr.trim().slice(0, 100),
      nameEn: input.nameEn.trim().slice(0, 100),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/sources/${id}`);
  }
}

export async function createTag(
  ownerId: string,
  input: { nameAr: string; nameEn: string },
): Promise<void> {
  const id = `tag_${makeId().slice(0, 10)}`;
  try {
    await setDoc(doc(col(ownerId, 'tags'), id), {
      ownerId,
      nameAr: input.nameAr.trim().slice(0, 80),
      nameEn: input.nameEn.trim().slice(0, 80),
      normalizedName: normalizeArabicText(`${input.nameAr} ${input.nameEn}`),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/tags/${id}`);
  }
}

// =============================================================================
// API Tokens (Cryptographically Random + SHA-256 Hash Only)
// =============================================================================
export async function listApiTokens(ownerId: string): Promise<ApiToken[]> {
  try {
    const snap = await getDocs(
      query(col(ownerId, 'apiTokens'), orderBy('createdAt', 'desc'), limit(50)),
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        label: String(data.label),
        tokenPrefix: String(data.tokenPrefix),
        tokenHash: String(data.tokenHash),
        scopes: Array.isArray(data.scopes) ? (data.scopes as ApiScope[]) : ['read'],
        lastUsedAt: toDate(data.lastUsedAt),
        revokedAt: toDate(data.revokedAt),
        createdAt: toDate(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/apiTokens`);
  }
}

export async function createApiToken(
  ownerId: string,
  actorLabel: string,
  label: string,
  scopes: ApiScope[],
): Promise<{ tokenId: string; plaintextToken: string }> {
  const parsed = apiTokenCreateSchema.safeParse({ label, scopes });
  if (!parsed.success) {
    throw new ValidationAppError('بيانات رمز API غير صالحة', 'Invalid API token parameters');
  }

  const randomBytes = new Uint8Array(24);
  crypto.getRandomValues(randomBytes);
  const rawHex = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const plaintextToken = `aqc_${rawHex}`;
  const tokenPrefix = plaintextToken.slice(0, 12);
  const tokenHash = await sha256Hex(plaintextToken);
  const tokenId = makeId();

  try {
    const batch = writeBatch(db);
    batch.set(doc(col(ownerId, 'apiTokens'), tokenId), {
      ownerId,
      label: parsed.data.label,
      tokenPrefix,
      tokenHash,
      scopes: parsed.data.scopes,
      lastUsedAt: null,
      revokedAt: null,
      createdAt: serverTimestamp(),
    });
    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'create',
      entity: 'api_token',
      entityId: tokenId,
      previousValues: null,
      newValues: { label: parsed.data.label, scopes: parsed.data.scopes, tokenPrefix },
      changedFields: ['label', 'scopes'],
    });
    await batch.commit();
    return { tokenId, plaintextToken };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/apiTokens/${tokenId}`);
  }
}

export async function revokeApiToken(
  ownerId: string,
  actorLabel: string,
  tokenId: string,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(col(ownerId, 'apiTokens'), tokenId), {
      revokedAt: serverTimestamp(),
    });
    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'revoke',
      entity: 'api_token',
      entityId: tokenId,
      previousValues: { revokedAt: null },
      newValues: { revoked: true },
      changedFields: ['revokedAt'],
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}/apiTokens/${tokenId}`);
  }
}

// =============================================================================
// Audit Logs Query
// =============================================================================
export async function listAuditLogs(ownerId: string, maxRows = 100, signal?: AbortSignal): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(
      query(col(ownerId, 'auditLogs'), orderBy('createdAt', 'desc'), limit(maxRows)),
      { signal },
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        actorType: data.actorType,
        actorLabel: String(data.actorLabel),
        action: String(data.action),
        entity: String(data.entity),
        entityId: String(data.entityId),
        previousValues: data.previousValues ?? null,
        newValues: data.newValues ?? null,
        changedFields: Array.isArray(data.changedFields) ? data.changedFields.map(String) : [],
        userAgent: data.userAgent ?? null,
        createdAt: toDate(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/auditLogs`);
  }
}

export interface GlobalSearchResult {
  type: 'company' | 'contact' | 'opportunity';
  id: string;
  companyId: string | null;
  label: string;
  secondary: string | null;
}

export async function searchGlobalRecords(
  ownerId: string,
  queryText: string,
  signal?: AbortSignal,
): Promise<GlobalSearchResult[]> {
  try {
    const result = await callApi<{ results: GlobalSearchResult[] }>(
      'global-search',
      { query: queryText },
      signal,
    );
    return result.results ?? [];
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/global-search`);
  }
}

export interface NotificationSnapshot {
  overdueCount: number;
  dueTodayCount: number;
  upcomingCount: number;
  items: Activity[];
}

export async function fetchNotifications(
  ownerId: string,
  signal?: AbortSignal,
): Promise<NotificationSnapshot> {
  try {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const next7Days = new Date(endOfToday.getTime() + 7 * 86400000);
    const result = await callApi<{
      overdueCount: number;
      dueTodayCount: number;
      upcomingCount: number;
      items: Array<{ id: string; data: DocumentData }>;
    }>('notifications', {
      startOfToday: startOfToday.toISOString(),
      endOfToday: endOfToday.toISOString(),
      next7Days: next7Days.toISOString(),
    }, signal);
    return {
      overdueCount: Number(result.overdueCount ?? 0),
      dueTodayCount: Number(result.dueTodayCount ?? 0),
      upcomingCount: Number(result.upcomingCount ?? 0),
      items: (result.items ?? []).map((item) => mapActivity(item.id, item.data)),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/notifications`);
  }
}
