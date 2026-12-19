> **Archived planning document:** This Phase 0 Firestore specification describes a historical data model. The active CRM persistence and authorization model is PostgreSQL through the authenticated server API. Do not use this file as current authorization guidance; consult `docs/architecture/api-action-catalogue-and-authorization.md`, `docs/database/relational-ownership-and-integrity-map.md`, and the current migrations instead.

# AqarCode CRM — Firestore Security Specification (Phase 0)

## 1. Data Invariants

1. **Zero Cross-Tenant / Unauthenticated Access**: Every workspace document and subcollection under `/workspaces/{ownerId}/...` requires `request.auth != null`, `request.auth.token.email_verified == true`, and `request.auth.uid == ownerId`.
2. **Owner Identity Binding**: Every document created or updated inside `/workspaces/{ownerId}/...` must carry `ownerId == request.auth.uid` and `ownerId` is immutable after creation.
3. **Path Variable Hardening**: All document IDs (`ownerId`, `companyId`, `contactId`, `opportunityId`, etc.) must satisfy `^[a-zA-Z0-9_-]+$` and `size() <= 128`.
4. **Relational Integrity**:
   - A `Contact`, `Opportunity`, `Activity`, or `Attachment` must reference an existing (or same-batch-created via `existsAfter`) `Company` inside the same workspace.
   - An `ImportRow` must reference an existing (or same-batch-created via `existsAfter`) `ImportBatch` inside the same workspace.
5. **Immutable Audit Trail**: `/workspaces/{ownerId}/auditLogs/{logId}` supports `read` and `create` only; `update` and `delete` are unconditionally denied (`if false`).
6. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on creation; `createdAt` is immutable on update and `updatedAt == request.time` on update.
7. **Strict Key & Size Limits**: Every `create` checks `keys().hasAll(...) && keys().hasOnly(...)`; every `update` uses `affectedKeys().hasOnly(...)` combined with `isValid[Entity](incoming())`; every string and array has bounded size.
8. **Terminal State Locking**: Once an `ImportBatch` reaches `status == 'undone'`, no further updates are permitted.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Read**: `GET /workspaces/owner1/companies/c1` with `auth = null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `CREATE /workspaces/owner1` with `auth.uid = 'owner1'`, `auth.token.email_verified = false` -> `PERMISSION_DENIED`.
3. **Cross-Owner Access**: `LIST /workspaces/owner1/companies` with `auth.uid = 'attacker'` -> `PERMISSION_DENIED`.
4. **Owner Spoofing on Create**: `CREATE /workspaces/owner1/companies/c1` with `data.ownerId = 'other_user'` -> `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: `CREATE /workspaces/owner1/companies/c1` including extra field `isAdmin: true` -> `PERMISSION_DENIED`.
6. **ID Poisoning (>128 chars or slash/dots)**: `CREATE /workspaces/owner1/companies/${'a'.repeat(200)}` -> `PERMISSION_DENIED`.
7. **Orphan Contact Create**: `CREATE /workspaces/owner1/contacts/ct1` referencing non-existent `companyId: 'missing_co'` -> `PERMISSION_DENIED`.
8. **Unbounded Array / Tag Flooding**: `CREATE /workspaces/owner1/companies/c1` with `tagIds` array of 100 items -> `PERMISSION_DENIED`.
9. **Audit Log Tampering**: `UPDATE` or `DELETE /workspaces/owner1/auditLogs/log1` -> `PERMISSION_DENIED`.
10. **Client-Forged Timestamp**: `CREATE /workspaces/owner1/companies/c1` with `createdAt` set to a past string instead of `serverTimestamp()` (`request.time`) -> `PERMISSION_DENIED`.
11. **Undone Import Batch Mutation**: `UPDATE /workspaces/owner1/importBatches/b1` when existing `status == 'undone'` -> `PERMISSION_DENIED`.
12. **Plaintext Token Leakage / Invalid Scope Array**: `CREATE /workspaces/owner1/apiTokens/t1` with invalid `scopes` or missing `tokenHash` -> `PERMISSION_DENIED`.
