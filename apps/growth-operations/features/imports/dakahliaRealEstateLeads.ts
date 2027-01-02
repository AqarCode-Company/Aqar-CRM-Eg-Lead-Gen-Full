/**
 * Dakahlia real-estate & contracting leads — reader.
 *
 * The data lives in dakahliaRealEstateLeads-1.tsv .. dakahliaRealEstateLeads-16.tsv as plain
 * text (split so no file in this folder goes over 40 KB). Each part opens with a
 * "الجزء X من Y" title line; the rows carry no header, so the reader drops only that title.
 * Nothing here is a TypeScript literal: the files are read from disk, so there are no type
 * signatures to drift from the data.
 *
 * Same pattern as dakahliaVenues-1.tsv / dakahliaVenues-2.tsv and their test.
 */

import { readFileSync } from 'node:fs';

const PARTS = [
  'dakahliaRealEstateLeads-1.tsv',
  'dakahliaRealEstateLeads-2.tsv',
  'dakahliaRealEstateLeads-3.tsv',
  'dakahliaRealEstateLeads-4.tsv',
  'dakahliaRealEstateLeads-5.tsv',
  'dakahliaRealEstateLeads-6.tsv',
  'dakahliaRealEstateLeads-7.tsv',
  'dakahliaRealEstateLeads-8.tsv',
  'dakahliaRealEstateLeads-9.tsv',
  'dakahliaRealEstateLeads-10.tsv',
  'dakahliaRealEstateLeads-11.tsv',
  'dakahliaRealEstateLeads-12.tsv',
  'dakahliaRealEstateLeads-13.tsv',
  'dakahliaRealEstateLeads-14.tsv',
  'dakahliaRealEstateLeads-15.tsv',
  'dakahliaRealEstateLeads-16.tsv',
];

const read = (name: string): string[] =>
  readFileSync(new URL(name, import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);

/** Every data line across the parts, with the part title lines dropped. */
export const DAKAHLIA_REAL_ESTATE_LEADS: string[] = PARTS.flatMap((name) =>
  read(name).slice(1),
);

/** The same rows as one tab-separated document. */
export const DAKAHLIA_REAL_ESTATE_LEADS_TSV = DAKAHLIA_REAL_ESTATE_LEADS.join('\n');
