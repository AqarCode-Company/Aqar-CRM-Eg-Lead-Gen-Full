import { z } from 'zod';

const idRegex = /^[a-zA-Z0-9_-]+$/;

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

