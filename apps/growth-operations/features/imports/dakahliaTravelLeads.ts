/**
 * Dakahlia travel & tourism leads (394 rows): travel agencies, Hajj & Umrah, visa services,
 * airline ticketing, car rental and religious tourism across all 38 Dakahlia coverage units
 * (18 markaz centres, 17 capital cities and the three non-capital cities Kardy, Gamasa and
 * New Mansoura).
 *
 * Sources: the ETAA member index filtered to Dakahlia with each company's licence page
 * (phones, email, address), the Ministry of Tourism's registry, and Google Maps category
 * search per unit (city plus markaz town) and a village-level sweep for مركز السنبلاوين and
 * مركز المنصورة. Markaz cells that closed as zeros carry the note that only the markaz town
 * was searched.
 *
 * The data lives in dakahliaTravelLeads-1.tsv .. dakahliaTravelLeads-11.tsv as plain text
 * (split so no file in this folder goes over 40 KB). Each part opens with a "الجزء X من Y"
 * title line and repeats the header, so a part can be read on its own. Same disk-read
 * pattern as dakahliaVenues-1.tsv and its test: no TypeScript literals, so no type
 * signatures can drift from the data.
 */

import { readFileSync } from 'node:fs';

const PARTS = [
  'dakahliaTravelLeads-1.tsv',
  'dakahliaTravelLeads-2.tsv',
  'dakahliaTravelLeads-3.tsv',
  'dakahliaTravelLeads-4.tsv',
  'dakahliaTravelLeads-5.tsv',
  'dakahliaTravelLeads-6.tsv',
  'dakahliaTravelLeads-7.tsv',
  'dakahliaTravelLeads-8.tsv',
  'dakahliaTravelLeads-9.tsv',
  'dakahliaTravelLeads-10.tsv',
  'dakahliaTravelLeads-11.tsv',
];

const read = (name: string): string[] =>
  readFileSync(new URL(name, import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);

const blocks = PARTS.map(read);

/** One header, then every data line across the parts (part title lines dropped). */
export const DAKAHLIA_TRAVEL_LEADS: string[] = [
  blocks[0]?.[1] ?? '',
  ...blocks.flatMap((lines) => lines.slice(2)),
].filter((line) => line.length > 0);

/** The same rows as one tab-separated document. */
export const DAKAHLIA_TRAVEL_LEADS_TSV = DAKAHLIA_TRAVEL_LEADS.join('\n');
