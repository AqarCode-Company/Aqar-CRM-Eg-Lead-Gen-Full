/**
 * The rules that stop a write from destroying data it was not asked to touch.
 *
 * Every helper here is pure so a regression test can drive it directly. Each one exists because a
 * review found the matching defect in the data layer: a contact date moved backwards by a
 * backdated activity, dashboard totals that added different currencies together, and a workspace
 * created with an owner name invented from an email address.
 */

/**
 * The later of the stored contact date and the one an activity reports.
 *
 * `lastContactAt` was written as the activity's own timestamp, so logging a call from the 1st on a
 * company last contacted on the 20th moved the date backwards and the company then showed up in
 * the "no contact in N days" filter it had just been taken out of.
 */
export function laterContactAt(stored: Date | null | undefined, candidate: Date): Date {
  if (!stored) return candidate;
  return stored.getTime() >= candidate.getTime() ? stored : candidate;
}

export function ownsPendingFollowUpSummary(input: {
  activityNextAction: string | null | undefined;
  activityDueAt: Date | null | undefined;
  companyNextAction: string | null | undefined;
  companyNextActionDueAt: Date | null | undefined;
  hasOtherPendingFollowUp: boolean;
}): boolean {
  if (input.hasOtherPendingFollowUp || input.companyNextAction !== input.activityNextAction) return false;
  if (!input.activityDueAt || !input.companyNextActionDueAt) return false;
  return input.activityDueAt.getTime() === input.companyNextActionDueAt.getTime();
}

export interface CurrencyCountRow {
  currency: string | null;
  count: number;
}

/**
 * The currency the dashboard's single headline totals are labelled with.
 *
 * The aggregate returns one row per stage, sector and currency, and the totals used to add every
 * row's value whatever its currency: EGP and SAR were summed into one number under one label.
 * Totals are computed for this currency alone, so the label states what the number is.
 */
export function pickPrimaryCurrency(rows: readonly CurrencyCountRow[], fallback = 'EGP'): string {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!row.currency) continue;
    const count = Number.isFinite(row.count) ? row.count : 0;
    counts.set(row.currency, (counts.get(row.currency) ?? 0) + count);
  }
  let primary = fallback;
  let hits = 0;
  for (const [currency, count] of counts) {
    if (count > hits) {
      hits = count;
      primary = currency;
    }
  }
  return primary;
}

export interface WorkspaceCreateFields {
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
  locale: 'ar';
  timezone: string;
  pageSize: number;
  seededVersion: number;
}

/**
 * The workspace fields written when a workspace is created for the first time.
 *
 * The seeder used to invent an owner name from the email address when the caller had none, and a
 * second initializer racing the first wrote that invention over the real display name Settings had
 * just stored. An absent name is written empty, and every reader falls back on its own.
 */
export function workspaceCreateFields(params: {
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
}): WorkspaceCreateFields {
  return {
    ownerId: params.ownerId,
    ownerEmail: params.ownerEmail,
    ownerName: params.ownerName.trim(),
    locale: 'ar',
    timezone: 'Africa/Cairo',
    pageSize: 50,
    seededVersion: 0,
  };
}

/** Match the value written to the company when a follow-up was scheduled. */
export function followUpAction(activity: { nextStep: string | null | undefined; summary: string }): string {
  return activity.nextStep ?? activity.summary.slice(0, 300);
}
