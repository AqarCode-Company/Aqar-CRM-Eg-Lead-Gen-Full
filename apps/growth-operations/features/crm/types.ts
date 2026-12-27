export type WebsiteStatus = 'none' | 'outdated' | 'active' | 'ota_only' | 'unknown';
export type RegionLevel = 'governorate' | 'city' | 'area';
/** The first cut of a country. Only a governorate has one. */
export type RegionDirection = 'north' | 'east' | 'south' | 'west' | 'center';
export type MarketLevel = 'business' | 'niche' | 'type';
export type StageOutcomeType = 'open' | 'won' | 'lost' | 'deferred';
export type OpportunityStatus = 'open' | 'won' | 'lost' | 'deferred';
export type ActivityType =
  | 'call'
  | 'whatsapp'
  | 'email'
  | 'meeting'
  | 'visit'
  | 'note'
  | 'task'
  | 'stage_change';
export type ImportSourceType = 'xlsx' | 'csv' | 'google_sheets';
export type ImportBatchStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'undone';
export type ImportRowStatus = 'created' | 'updated' | 'skipped' | 'error' | 'undone';
export type ActorType = 'user' | 'api' | 'assistant' | 'system';

/**
 * Transitional re-export: the workspace type moved to `@aqar/tenant-context`, which also provides
 * the React context. Remove this line and update the imports once every consumer migrates.
 */
export type { Workspace } from '@aqar/tenant-context';

export interface Sector {
  id: string;
  ownerId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

/** One row of the market tree: a business holds niches, a niche holds types. */
export interface MarketEntry extends Sector {
  level: MarketLevel;
  parentId: string | null;
}

export interface Country {
  id: string;
  ownerId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  currency: string;
  callingCode: string;
  timezone: string;
  isActive: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface Region {
  id: string;
  ownerId: string;
  countryId: string;
  parentId: string | null;
  level: RegionLevel;
  direction?: RegionDirection | null;
  nameAr: string;
  nameEn: string;
  normalizedName: string;
  isActive: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface PipelineStage {
  id: string;
  ownerId: string;
  sectorId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  position: number;
  outcomeType: StageOutcomeType;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface Source {
  id: string;
  ownerId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  isActive: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface Tag {
  id: string;
  ownerId: string;
  nameAr: string;
  nameEn: string;
  normalizedName: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface Company {
  id: string;
  ownerId: string;
  nameAr: string | null;
  nameEn: string | null;
  normalizedName: string;
  sectorId: string;
  countryId: string;
  governorateId: string | null;
  cityId: string | null;
  areaId: string | null;
  regionLabel: string | null;
  propertyType: string | null;
  roomCount: number | null;
  address: string | null;
  phone: string | null;
  phoneE164: string | null;
  email: string | null;
  website: string | null;
  demoUrl: string | null;
  /** A demo project the owner built to show a client, never counted as a real prospect. */
  isDemo: boolean;
  websiteStatus: WebsiteStatus;
  sourceId: string | null;
  tagIds: string[];
  currentStageCode: string | null;
  lastContactAt: Date | null;
  nextAction: string | null;
  nextActionDueAt: Date | null;
  notes: string | null;
  searchTokens: string[];
  searchText: string;
  importBatchId: string | null;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface Contact {
  id: string;
  ownerId: string;
  companyId: string;
  fullName: string;
  jobTitle: string | null;
  phone: string | null;
  phoneE164: string | null;
  email: string | null;
  hasWhatsapp: boolean;
  preferredLanguage: 'ar' | 'en';
  isPrimary: boolean;
  notes: string | null;
  isDeleted: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface Opportunity {
  id: string;
  ownerId: string;
  companyId: string;
  companyName: string;
  sectorId: string;
  title: string;
  stageCode: string;
  stageId: string | null;
  estimatedValue: number | null;
  currency: string | null;
  probability: number | null;
  lostReason: string | null;
  deferredUntil: Date | null;
  nextAction: string | null;
  nextActionDueAt: Date | null;
  notes: string | null;
  status: OpportunityStatus;
  importBatchId: string | null;
  isDeleted: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface Activity {
  id: string;
  ownerId: string;
  companyId: string;
  companyName: string;
  contactId: string | null;
  opportunityId: string | null;
  type: ActivityType;
  summary: string;
  outcome: string | null;
  nextStep: string | null;
  occurredAt: Date;
  dueAt: Date | null;
  completedAt: Date | null;
  isCompleted: boolean;
  importBatchId: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface Attachment {
  id: string;
  ownerId: string;
  companyId: string;
  opportunityId: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  externalUrl: string | null;
  notes: string | null;
  createdAt: Date | null;
}

export interface ImportBatch {
  id: string;
  ownerId: string;
  sourceType: ImportSourceType;
  fileName: string;
  fileHash: string;
  sheetName: string | null;
  defaultSectorId: string | null;
  defaultCountryId: string | null;
  defaultRegionId: string | null;
  status: ImportBatchStatus;
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  errorCount: number;
  undoneAt: Date | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface ImportRow {
  id: string;
  ownerId: string;
  batchId: string;
  rowIndex: number;
  status: ImportRowStatus;
  companyId: string | null;
  companyName: string | null;
  /** The contact this row created, so an undo can remove it with the company. */
  contactId?: string | null;
  actionTaken: string;
  previousSnapshot: Record<string, unknown> | null;
  errorMessage: string | null;
  warningMessage: string | null;
  createdAt: Date | null;
}

export interface MappingTemplate {
  id: string;
  ownerId: string;
  name: string;
  mapping: Record<string, string>;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface SavedView {
  id: string;
  ownerId: string;
  name: string;
  entity: 'companies' | 'opportunities' | 'activities';
  filters: Record<string, unknown>;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface AuditLog {
  id: string;
  ownerId: string;
  actorType: ActorType;
  actorLabel: string;
  action: string;
  entity: string;
  entityId: string;
  previousValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  changedFields: string[];
  userAgent: string | null;
  createdAt: Date | null;
}

export interface ReferenceDataBundle {
  /** The types only: what a company, an opportunity or a stage is filed under. */
  sectors: Sector[];
  /** The whole market tree, types included. */
  markets: MarketEntry[];
  countries: Country[];
  regions: Region[];
  pipelineStages: PipelineStage[];
  sources: Source[];
  tags: Tag[];
}

export interface CompanyFilterParams {
  search?: string;
  sectorId?: string;
  countryId?: string;
  governorateId?: string;
  cityId?: string;
  areaId?: string;
  propertyType?: string;
  websiteStatus?: WebsiteStatus | '';
  demoFilter?: 'all' | 'with_demo' | 'without_demo';
  stageCode?: string;
  tagId?: string;
  sourceId?: string;
  missingWebsite?: boolean;
  missingPhone?: boolean;
  noContactDays?: number | null;
  includeDeleted?: boolean;
}
