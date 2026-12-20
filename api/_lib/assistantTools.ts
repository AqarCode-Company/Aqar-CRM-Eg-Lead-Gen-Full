/**
 * The tool registry and the permission engine.
 *
 * Every tool the assistant can invoke is declared here, once, with its schema and its permission.
 * The permission is the rule the owner set: the assistant proposes, the owner approves, and the
 * assistant never applies. There is no `apply` permission in this file on purpose — the type has no
 * member for it, so a tool cannot be declared with one, and the chat handler refuses any tool call
 * whose name is not in this registry.
 *
 * A proposal is a validated payload plus a sentence the owner reads before deciding. Validation
 * happens here, before anything is stored, so a proposal the owner sees is always well formed and
 * never carries a field the tool does not define.
 */
import { z } from 'zod';

export type ToolPermission = 'propose';

export interface AssistantTool {
  name: string;
  description: string;
  permission: ToolPermission;
  /** JSON Schema handed to the model. Derived from the same zod schema that validates the payload. */
  parameters: Record<string, unknown>;
  schema: z.ZodTypeAny;
  /** True when only the server may create this proposal. It is never offered to the model. */
  serverOnly?: boolean;
  /** One sentence for the proposal card. Built from the validated payload only. */
  summarise: (value: Record<string, unknown>) => string;
}

const idLike = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_-]+$/, 'Identifier must be letters, digits, dash or underscore');

const text = (max: number) => z.string().trim().min(1).max(max);

export const ASSISTANT_TOOLS: AssistantTool[] = [
  {
    name: 'create_company',
    description:
      'Propose adding a company to the CRM. The owner approves before anything is written.',
    permission: 'propose',
    schema: z.object({
      nameAr: text(200),
      city: z.string().trim().max(120).optional(),
      phone: z.string().trim().max(40).optional(),
      website: z.string().trim().max(300).optional(),
      notes: z.string().trim().max(2000).optional(),
    }),
    parameters: {
      type: 'object',
      properties: {
        nameAr: { type: 'string', description: 'Company name in Arabic' },
        city: { type: 'string' },
        phone: { type: 'string' },
        website: { type: 'string' },
        notes: { type: 'string' },
      },
      required: ['nameAr'],
      additionalProperties: false,
    },
    summarise: (value) =>
      `إضافة شركة: ${String(value.nameAr)}${value.city ? ` — ${String(value.city)}` : ''}`,
  },
  {
    name: 'update_company',
    description: 'Propose changing fields on an existing company. The owner approves the change.',
    permission: 'propose',
    schema: z.object({
      companyId: idLike,
      nameAr: z.string().trim().min(1).max(200).optional(),
      city: z.string().trim().max(120).optional(),
      phone: z.string().trim().max(40).optional(),
      website: z.string().trim().max(300).optional(),
      notes: z.string().trim().max(2000).optional(),
    }),
    parameters: {
      type: 'object',
      properties: {
        companyId: { type: 'string' },
        nameAr: { type: 'string' },
        city: { type: 'string' },
        phone: { type: 'string' },
        website: { type: 'string' },
        notes: { type: 'string' },
      },
      required: ['companyId'],
      additionalProperties: false,
    },
    summarise: (value) => `تعديل بيانات شركة (${String(value.companyId)})`,
  },
  {
    name: 'create_contact',
    description: 'Propose adding a contact, optionally linked to a company.',
    permission: 'propose',
    schema: z.object({
      name: text(200),
      phone: z.string().trim().max(40).optional(),
      email: z.string().trim().email().max(200).optional(),
      companyId: idLike.optional(),
      title: z.string().trim().max(120).optional(),
    }),
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        phone: { type: 'string' },
        email: { type: 'string' },
        companyId: { type: 'string' },
        title: { type: 'string' },
      },
      required: ['name'],
      additionalProperties: false,
    },
    summarise: (value) => `إضافة جهة اتصال: ${String(value.name)}`,
  },
  {
    name: 'create_opportunity',
    description:
      'Propose a new opportunity for a company. Nothing is created until the owner approves.',
    permission: 'propose',
    schema: z.object({
      companyId: idLike,
      title: text(200),
      value: z.number().nonnegative().max(1_000_000_000).optional(),
      stageId: idLike.optional(),
      notes: z.string().trim().max(2000).optional(),
    }),
    parameters: {
      type: 'object',
      properties: {
        companyId: { type: 'string' },
        title: { type: 'string' },
        value: { type: 'number' },
        stageId: { type: 'string' },
        notes: { type: 'string' },
      },
      required: ['companyId', 'title'],
      additionalProperties: false,
    },
    summarise: (value) => `فرصة جديدة: ${String(value.title)}`,
  },
  {
    name: 'log_activity',
    description: 'Propose logging an activity (call, meeting, note) against a company.',
    permission: 'propose',
    schema: z.object({
      companyId: idLike.optional(),
      type: z.enum(['call', 'meeting', 'note', 'email', 'task']),
      note: text(2000),
      happenedAt: z.string().trim().max(40).optional(),
    }),
    parameters: {
      type: 'object',
      properties: {
        companyId: { type: 'string' },
        type: { type: 'string', enum: ['call', 'meeting', 'note', 'email', 'task'] },
        note: { type: 'string' },
        happenedAt: { type: 'string' },
      },
      required: ['type', 'note'],
      additionalProperties: false,
    },
    summarise: (value) => `تسجيل نشاط (${String(value.type)})`,
  },
  {
    name: 'enrich_company',
    description: 'Server-side only: fields read from a company website, each with its quote, source and time.',
    permission: 'propose',
    serverOnly: true,
    schema: z.object({
      companyId: idLike,
      website: z.string().trim().max(300),
      fields: z
        .record(
          z.string().max(30),
          z.object({
            value: z.string().trim().min(1).max(300),
            quote: z.string().trim().min(1).max(400),
            sourceUrl: z.string().trim().url().max(500),
            observedAt: z.string().trim().max(40),
          }),
        )
        .refine((fields) => Object.keys(fields).length > 0, 'No field was found on the site.'),
    }),
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    summarise: (value) =>
      `بيانات من موقع الشركة (${String(value.website)}): ${Object.keys(value.fields as object).join('، ')}`,
  },
  {
    name: 'draft_email',
    description:
      'Propose an email draft for the owner to review and send himself. The assistant never sends.',
    permission: 'propose',
    schema: z.object({
      to: z.string().trim().email().max(200),
      subject: text(200),
      body: text(6000),
      companyId: idLike.optional(),
    }),
    parameters: {
      type: 'object',
      properties: {
        to: { type: 'string' },
        subject: { type: 'string' },
        body: { type: 'string' },
        companyId: { type: 'string' },
      },
      required: ['to', 'subject', 'body'],
      additionalProperties: false,
    },
    summarise: (value) => `مسودة بريد إلى ${String(value.to)}: ${String(value.subject)}`,
  },
];

export function findTool(name: unknown): AssistantTool | null {
  if (typeof name !== 'string') return null;
  return ASSISTANT_TOOLS.find((tool) => tool.name === name) ?? null;
}

/**
 * A tool the model or an API token may turn into a proposal.
 *
 * Server-only tools are executed by the server itself (website enrichment) and must never enter
 * through proposal ingestion: a proposal carrying caller-chosen provenance would otherwise be
 * approvable as if the server had gathered it.
 */
export function findProposableTool(name: unknown): AssistantTool | null {
  const tool = findTool(name);
  return tool && !tool.serverOnly ? tool : null;
}

export type ToolValidation =
  | { ok: true; value: Record<string, unknown>; summary: string }
  | { ok: false; error: string };

/** Validate a tool call payload against the registry. An unknown tool is a refusal, not a guess. */
export function validateToolCall(name: unknown, payload: unknown): ToolValidation {
  const tool = findTool(name);
  if (!tool) return { ok: false, error: `Unknown tool: ${String(name)}` };
  const parsed = tool.schema.safeParse(payload ?? {});
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      error: first ? `${first.path.join('.') || 'payload'}: ${first.message}` : 'Invalid payload',
    };
  }
  const value = parsed.data as Record<string, unknown>;
  return { ok: true, value, summary: tool.summarise(value) };
}

/** The tool schemas in the shape a chat completion request expects. */
export function toolSchemas(only?: readonly string[]): Array<{
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}> {
  return ASSISTANT_TOOLS.filter((tool) => !tool.serverOnly && (!only || only.includes(tool.name))).map((tool) => ({
    type: 'function' as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }));
}

/** Every permission the registry can grant. Read by the settings screen so the rule is visible. */
export function permissionSummary(): { proposeOnly: true; tools: string[] } {
  return { proposeOnly: true, tools: ASSISTANT_TOOLS.map((tool) => tool.name) };
}
