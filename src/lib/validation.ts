import { z } from 'zod';

const idRegex = /^[a-zA-Z0-9_-]+$/;
const codeRegex = /^[a-z0-9_-]+$/;

export const companySchema = z
  .object({
    nameAr: z.string().trim().max(200).nullable().optional(),
    nameEn: z.string().trim().max(200).nullable().optional(),
    sectorId: z.string().min(1).max(128).regex(idRegex),
    countryId: z.string().min(1).max(128).regex(idRegex),
    governorateId: z.string().max(128).regex(idRegex).nullable().optional(),
    cityId: z.string().max(128).regex(idRegex).nullable().optional(),
    areaId: z.string().max(128).regex(idRegex).nullable().optional(),
    regionLabel: z.string().trim().max(180).nullable().optional(),
    propertyType: z.string().trim().max(100).nullable().optional(),
    roomCount: z.number().int().min(0).max(50000).nullable().optional(),
    address: z.string().trim().max(400).nullable().optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    email: z.string().trim().email().max(254).nullable().optional().or(z.literal('')),
    website: z.string().trim().max(400).nullable().optional(),
    demoUrl: z.string().trim().max(500).nullable().optional(),
    websiteStatus: z.enum(['none', 'outdated', 'active', 'ota_only', 'unknown']),
    sourceId: z.string().max(128).regex(idRegex).nullable().optional(),
    tagIds: z.array(z.string().max(128)).max(20).default([]),
    currentStageCode: z.string().max(40).nullable().optional(),
    nextAction: z.string().trim().max(300).nullable().optional(),
    nextActionDueAt: z.date().nullable().optional(),
    notes: z.string().trim().max(4000).nullable().optional(),
  })
  .refine((data) => Boolean(data.nameAr?.trim() || data.nameEn?.trim()), {
    message: 'Company name in Arabic or English is required',
    path: ['nameAr'],
  });

export const quickAddSchema = z.object({
  companyName: z.string().trim().min(1).max(200),
  sectorId: z.string().min(1).max(128).regex(idRegex),
  countryId: z.string().min(1).max(128).regex(idRegex),
  governorateId: z.string().max(128).regex(idRegex).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  demoUrl: z.string().trim().max(500).nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
});

export const contactSchema = z.object({
  companyId: z.string().min(1).max(128).regex(idRegex),
  fullName: z.string().trim().min(1).max(160),
  jobTitle: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().email().max(254).nullable().optional().or(z.literal('')),
  hasWhatsapp: z.boolean().default(true),
  preferredLanguage: z.enum(['ar', 'en']).default('ar'),
  isPrimary: z.boolean().default(false),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const opportunitySchema = z
  .object({
    companyId: z.string().min(1).max(128).regex(idRegex),
    companyName: z.string().trim().min(1).max(200),
    sectorId: z.string().min(1).max(128).regex(idRegex),
    title: z.string().trim().min(1).max(200),
    stageCode: z.string().min(1).max(40),
    stageId: z.string().max(128).regex(idRegex).nullable().optional(),
    estimatedValue: z.number().min(0).max(1000000000).nullable().optional(),
    currency: z.string().trim().max(10).nullable().optional(),
    probability: z.number().int().min(0).max(100).nullable().optional(),
    lostReason: z.string().trim().max(500).nullable().optional(),
    deferredUntil: z.date().nullable().optional(),
    nextAction: z.string().trim().max(300).nullable().optional(),
    nextActionDueAt: z.date().nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    status: z.enum(['open', 'won', 'lost', 'deferred']),
  })
  .refine((data) => data.status !== 'lost' || Boolean(data.lostReason?.trim()), {
    message: 'Lost reason is required when closing as lost',
    path: ['lostReason'],
  })
  .refine((data) => data.status !== 'deferred' || Boolean(data.deferredUntil), {
    message: 'Return date is required when deferring an opportunity',
    path: ['deferredUntil'],
  });

export const activitySchema = z.object({
  companyId: z.string().min(1).max(128).regex(idRegex),
  companyName: z.string().trim().min(1).max(200),
  contactId: z.string().max(128).regex(idRegex).nullable().optional(),
  opportunityId: z.string().max(128).regex(idRegex).nullable().optional(),
  type: z.enum(['call', 'whatsapp', 'email', 'meeting', 'visit', 'note', 'task', 'stage_change']),
  summary: z.string().trim().min(1).max(1000),
  outcome: z.string().trim().max(1000).nullable().optional(),
  nextStep: z.string().trim().max(500).nullable().optional(),
  occurredAt: z.date(),
  dueAt: z.date().nullable().optional(),
  isCompleted: z.boolean().default(false),
});

export const attachmentSchema = z.object({
  companyId: z.string().min(1).max(128).regex(idRegex),
  opportunityId: z.string().max(128).regex(idRegex).nullable().optional(),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().min(0).max(52428800),
  externalUrl: z.string().trim().url().max(500).nullable().optional().or(z.literal('')),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const sectorSchema = z.object({
  code: z.string().trim().min(1).max(40).regex(codeRegex),
  nameAr: z.string().trim().min(1).max(100),
  nameEn: z.string().trim().min(1).max(100),
  sortOrder: z.number().int().min(0).max(1000),
  isActive: z.boolean().default(true),
});

export const countrySchema = z.object({
  code: z.string().trim().min(2).max(8).regex(/^[A-Z]{2,4}$/),
  nameAr: z.string().trim().min(1).max(100),
  nameEn: z.string().trim().min(1).max(100),
  currency: z.string().trim().min(2).max(10),
  callingCode: z.string().trim().min(2).max(10),
  timezone: z.string().trim().min(1).max(64),
  isActive: z.boolean().default(true),
});

export const regionSchema = z.object({
  countryId: z.string().min(1).max(128).regex(idRegex),
  parentId: z.string().max(128).regex(idRegex).nullable().optional(),
  level: z.enum(['governorate', 'city', 'area']),
  nameAr: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120),
  isActive: z.boolean().default(true),
});

export const pipelineStageSchema = z.object({
  sectorId: z.string().min(1).max(128).regex(idRegex),
  code: z.string().trim().min(1).max(40).regex(codeRegex),
  nameAr: z.string().trim().min(1).max(100),
  nameEn: z.string().trim().min(1).max(100),
  position: z.number().int().min(0).max(100),
  outcomeType: z.enum(['open', 'won', 'lost', 'deferred']),
});

export const apiTokenCreateSchema = z.object({
  label: z.string().trim().min(1).max(120),
  scopes: z.array(z.enum(['read', 'write', 'admin'])).min(1).max(3),
});
