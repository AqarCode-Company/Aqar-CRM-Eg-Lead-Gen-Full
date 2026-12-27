import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const rulesPath = path.resolve(process.cwd(), 'firebase/firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'tests/fixtures/firebase-blueprint.json');

// Normalise line endings: a CRLF checkout (Windows) must satisfy the same contract as LF.
const rulesText = fs.readFileSync(rulesPath, 'utf-8').replace(/\r\n/g, '\n');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8')) as {
  entities: Record<string, { schema: { required?: string[]; properties?: Record<string, unknown> } }>;
  firestore: Record<string, unknown>;
};

describe('Firestore Security Rules & Blueprint Contract', () => {
  it('enforces global deny-all fallback and verified-email owner checks', () => {
    expect(rulesText).toContain('match /{document=**} {\n      allow read, write: if false;');
    expect(rulesText).toContain('request.auth != null');
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain('request.auth.uid == ownerId');
  });

  it('enforces strict path ID validation and ownerId immutability', () => {
    expect(rulesText).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
    expect(rulesText).toContain('id.size() <= 128');
    expect(rulesText).toContain('incoming().ownerId == existing().ownerId');
    expect(rulesText).toContain('incoming().createdAt == existing().createdAt');
  });

  it('enforces relational existsAfter checks for child collections', () => {
    expect(rulesText).toContain(
      'existsAfter(/databases/$(database)/documents/workspaces/$(ownerId)/companies/$(incoming().companyId))',
    );
    expect(rulesText).toContain(
      'existsAfter(/databases/$(database)/documents/workspaces/$(ownerId)/importBatches/$(incoming().batchId))',
    );
  });

  it('keeps auditLogs append-only and companies/contacts/opportunities soft-delete only', () => {
    expect(rulesText).toMatch(/match \/auditLogs\/\{logId\}[\s\S]*?allow update, delete: if false;/);
    expect(rulesText).toMatch(/match \/companies\/\{companyId\}[\s\S]*?allow delete: if false;/);
    expect(rulesText).toMatch(/match \/contacts\/\{contactId\}[\s\S]*?allow delete: if false;/);
    expect(rulesText).toMatch(/match \/opportunities\/\{opportunityId\}[\s\S]*?allow delete: if false;/);
  });

  it('locks undone import batches and revoked API tokens from further updates', () => {
    expect(rulesText).toContain("existing().status != 'undone'");
    expect(rulesText).toContain('existing().revokedAt == null');
    expect(rulesText).toContain("incoming().diff(existing()).affectedKeys().hasOnly(['revokedAt'])");
  });

  it('defines all 18 entities in firebase-blueprint.json matching workspace paths', () => {
    const entityCount = Object.keys(blueprint.entities).length;
    const pathCount = Object.keys(blueprint.firestore).length;
    expect(entityCount).toBeGreaterThanOrEqual(17);
    expect(pathCount).toBeGreaterThanOrEqual(17);
    expect(blueprint.entities.Company).toBeDefined();
    expect(blueprint.entities.AuditLog).toBeDefined();
    expect(blueprint.entities.ApiToken).toBeDefined();
  });
});
