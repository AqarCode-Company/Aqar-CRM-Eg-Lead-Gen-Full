import { z } from 'zod';

const idRegex = /^[a-zA-Z0-9_-]+$/;
const codeRegex = /^[a-zA-Z0-9_-]+$/;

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
