import { MENOUFIA_VENUES_LEADS_TSV } from './menoufiaVenuesLeads';

// These businesses already appear in the travel batch. Retain the research rows as evidence.
const TRAVEL_RECORDS = new Set(['بلو مون للسياحة', 'ماونتن ترافيل']);

export function buildMenoufiaVenuesImport(tsv = MENOUFIA_VENUES_LEADS_TSV): string {
  const [header, ...rows] = tsv.split('\n');
  return [header, ...rows.filter((row) => {
    const [name, , type] = row.split('\t');
    return type !== 'وكالات سفر وسياحة' || !TRAVEL_RECORDS.has(name ?? '');
  })].join('\n');
}
