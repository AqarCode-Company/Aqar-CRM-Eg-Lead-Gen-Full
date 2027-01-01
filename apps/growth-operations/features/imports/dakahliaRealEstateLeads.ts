/**
 * Dakahlia real-estate and contracting leads across the 38 coverage units
 * (18 markaz + 20 cities, per the CAPMAS unit guide of January 2023).
 *
 * A row is verified when it has a live Maps place page and a full published phone
 * (11-digit mobile starting 01, or a landline on the 050 governorate code); a partial
 * number stays a candidate and never closes a cell. Rows outside the governorate box
 * (lat 30.5-31.6, lon 31.1-32.0) were dropped. Cell states live in
 * dakahliaRealEstateCoverage.ts.
 *
 * Rows are arrays joined with a tab built from its code point, because the GitHub web
 * editor collapses literal tab characters.
 */

const TAB = String.fromCharCode(9);

import { DAKAHLIA_REAL_ESTATE_LEADS_PART_1 } from './dakahliaRealEstateLeads-1';
import { DAKAHLIA_REAL_ESTATE_LEADS_PART_2 } from './dakahliaRealEstateLeads-2';
import { DAKAHLIA_REAL_ESTATE_LEADS_PART_3 } from './dakahliaRealEstateLeads-3';
import { DAKAHLIA_REAL_ESTATE_LEADS_PART_4 } from './dakahliaRealEstateLeads-4';
import { DAKAHLIA_REAL_ESTATE_LEADS_PART_5 } from './dakahliaRealEstateLeads-5';
import { DAKAHLIA_REAL_ESTATE_LEADS_PART_6 } from './dakahliaRealEstateLeads-6';
import { DAKAHLIA_REAL_ESTATE_LEADS_PART_7 } from './dakahliaRealEstateLeads-7';
import { DAKAHLIA_REAL_ESTATE_LEADS_PART_8 } from './dakahliaRealEstateLeads-8';
import { DAKAHLIA_REAL_ESTATE_LEADS_PART_9 } from './dakahliaRealEstateLeads-9';
import { DAKAHLIA_REAL_ESTATE_LEADS_PART_10 } from './dakahliaRealEstateLeads-10';
import { DAKAHLIA_REAL_ESTATE_LEADS_PART_11 } from './dakahliaRealEstateLeads-11';
import { DAKAHLIA_REAL_ESTATE_LEADS_PART_12 } from './dakahliaRealEstateLeads-12';

const LF = String.fromCharCode(10);

export const DAKAHLIA_REAL_ESTATE_LEADS: string[][] = [DAKAHLIA_REAL_ESTATE_LEADS_PART_1, DAKAHLIA_REAL_ESTATE_LEADS_PART_2, DAKAHLIA_REAL_ESTATE_LEADS_PART_3, DAKAHLIA_REAL_ESTATE_LEADS_PART_4, DAKAHLIA_REAL_ESTATE_LEADS_PART_5, DAKAHLIA_REAL_ESTATE_LEADS_PART_6, DAKAHLIA_REAL_ESTATE_LEADS_PART_7, DAKAHLIA_REAL_ESTATE_LEADS_PART_8, DAKAHLIA_REAL_ESTATE_LEADS_PART_9, DAKAHLIA_REAL_ESTATE_LEADS_PART_10, DAKAHLIA_REAL_ESTATE_LEADS_PART_11, DAKAHLIA_REAL_ESTATE_LEADS_PART_12];

export const DAKAHLIA_REAL_ESTATE_LEADS_TSV = DAKAHLIA_REAL_ESTATE_LEADS.map((r) => r.join('\t')).join(LF);
