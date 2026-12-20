import { describe, expect, it } from 'vitest';
import {
  ASSISTANT_TOOLS,
  findProposableTool,
  findTool,
  permissionSummary,
  toolSchemas,
  validateToolCall,
} from './assistantTools.js';

describe('the assistant permission engine', () => {
  it('grants no permission that applies a change', () => {
    for (const tool of ASSISTANT_TOOLS) {
      expect(tool.permission).toBe('propose');
    }
    expect(permissionSummary().proposeOnly).toBe(true);
    // Nothing in the registry can write, send or delete.
    const names = ASSISTANT_TOOLS.map((tool) => tool.name);
    expect(names).not.toContain('apply_proposal');
    expect(names).not.toContain('send_email');
    expect(names).not.toContain('delete_company');
  });

  it('refuses a tool it does not know', () => {
    const result = validateToolCall('delete_everything', {});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Unknown tool');
  });

  it('never lets a server-only tool be proposed', () => {
    const serverOnly = ASSISTANT_TOOLS.filter((tool) => tool.serverOnly);
    expect(serverOnly.length).toBeGreaterThan(0);
    for (const tool of serverOnly) {
      // The registry still knows it (the server executes it), but ingestion must not.
      expect(findTool(tool.name)).not.toBeNull();
      expect(findProposableTool(tool.name)).toBeNull();
    }
    expect(findProposableTool('create_company')).not.toBeNull();
    expect(findProposableTool('delete_everything')).toBeNull();
  });

  it('refuses a payload that does not match the tool schema', () => {
    const missing = validateToolCall('create_company', { city: 'القاهرة' });
    expect(missing.ok).toBe(false);
    const badEmail = validateToolCall('draft_email', { to: 'not-an-email', subject: 'x', body: 'y' });
    expect(badEmail.ok).toBe(false);
  });

  it('accepts a valid payload and builds the sentence the owner reads', () => {
    const result = validateToolCall('create_company', { nameAr: 'فندق النيل', city: 'الأقصر' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({ nameAr: 'فندق النيل', city: 'الأقصر' });
      expect(result.summary).toContain('فندق النيل');
    }
  });

  it('drops fields the tool does not define', () => {
    const result = validateToolCall('create_company', { nameAr: 'شركة', ownerId: 'someone-else' });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).not.toHaveProperty('ownerId');
  });

  it('hands the model the same schemas it validates against', () => {
    const schemas = toolSchemas();
    // Server-only tools (enrich_company) are validated but never offered to the model.
    expect(schemas).toHaveLength(ASSISTANT_TOOLS.filter((tool) => !tool.serverOnly).length);
    for (const schema of schemas) {
      expect(schema.type).toBe('function');
      expect(schema.function.parameters).toHaveProperty('properties');
      expect(findTool(schema.function.name)).not.toBeNull();
    }
  });
});
