# AqarCode CRM

A multi-sector, bilingual (Arabic RTL default / English LTR) B2B Lead & Customer Relationship Management web application built with **React**, **TypeScript**, **Tailwind CSS**, **Express**, and **Firebase (Cloud Firestore + Google Authentication)**.

## Core Capabilities

- **Multi-Sector Pipeline & Reference Architecture**:
  - Pre-seeded reference dataset (no fabricated leads): 6 sectors (Hotels & Hospitality, Real Estate, Travel & Tourism, Services, Decoration & Interior, Maintenance), Egypt's 27 governorates + key cities, Saudi Arabia's 13 provinces + key cities, 8 pipeline stages per sector, sources, and tags.
  - Configurable pipeline stages, regions, sectors, and tags from Settings.
- **Arabic-Normalized Search & Filtering**:
  - Normalizes `أ / إ / آ / ٱ -> ا`, `ى -> ي`, `ة -> ه`, removes diacritics/tatweel, converts Arabic-Indic digits (`٠-٩`) to Latin (`0-9`), and matches with or without the `ال` prefix (e.g., searching `اقصر`, `الاقصر`, or `الأقصر`).
  - Saved filter views, bulk stage/tag/soft-delete actions, and UTF-8 BOM CSV / XLSX exports with spreadsheet formula-injection neutralization.
- **Company Workspace, Contacts, Opportunities & Follow-ups**:
  - 6-tab Company Detail Workspace (Overview, Contacts, Opportunities, Activities, Attachments, Audit Log).
  - Direct `tel:` and `https://wa.me/...` E.164 deep links for contacts and companies.
  - Sales Pipeline Kanban (drag-and-drop) and Table views enforcing `lostReason` for lost deals and `deferredUntil` for deferred deals.
  - Follow-ups & Activities queue grouped by Overdue, Today, Tomorrow, and This Week, plus complete-and-schedule-next workflow.
- **5-Step Spreadsheet Import Wizard & Safe Undo**:
  - Supports `.xlsx` (with multi-sheet picker), `.csv`, and public Google Sheets URLs via a safe server-side proxy (`/api/sheets/fetch`).
  - Bilingual column auto-mapping, reusable mapping templates, duplicate detection & resolution (`skip`, `update`, `insert_new`), batched imports, error CSV export, and safe batch Undo.
- **Security, Audit Logs & OpenAPI**:
  - Hardened `firestore.rules` scoped per authenticated, email-verified workspace owner (`/workspaces/{ownerId}/...`), immutable append-only `auditLogs`, SHA-256 hashed API tokens, and OpenAPI 3.1 spec served at `/api/v1/openapi.json`.

## Scripts

```bash
# Start full-stack dev server (Express + Vite on port 3000)
npm run dev

# Build production client bundle
npm run build

# Start production server
npm start

# TypeScript typecheck
npm run lint

# Run unit & security contract tests
npm test

# Lint Firestore security rules
npx eslint firestore.rules
```

## Environment Variables

Copy `.env.example` to `.env` and fill in the Firebase web app values (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`). `.env` is git-ignored. Set `VITE_FIREBASE_FIRESTORE_DATABASE_ID` only when the app should use a named Firestore database instead of `(default)`. Server-side options: `GEMINI_API_KEY`, `APP_URL`, `RESEND_API_KEY`, `EMAIL_FROM`.
