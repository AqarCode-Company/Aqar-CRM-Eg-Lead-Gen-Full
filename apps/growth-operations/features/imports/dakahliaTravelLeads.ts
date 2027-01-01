/**
 * Dakahlia travel & tourism leads (241 rows): travel agencies, Hajj & Umrah, visa
 * services, airline ticketing, car rental and religious tourism across the
 * governorate's 38 coverage units (18 markaz centres, 17 capital cities and the
 * three non-capital cities Kardy, Gamasa and New Mansoura).
 *
 * Sources: the ETAA member index filtered to Dakahlia with each company's licence
 * page (phones, email, address), the Ministry of Tourism's registry, and Google Maps
 * category search per city. Same conventions as cairoHospitalityLeads.ts: typed TSV,
 * fifteenth column carries documentation status; the 14-column JSON folds it into
 * the notes column.
 */
import { DAKAHLIA_TRAVEL_LEADS_PART_1 } from './dakahliaTravelLeads-1';
import { DAKAHLIA_TRAVEL_LEADS_PART_2 } from './dakahliaTravelLeads-2';
import { DAKAHLIA_TRAVEL_LEADS_PART_3 } from './dakahliaTravelLeads-3';
import { DAKAHLIA_TRAVEL_LEADS_PART_4 } from './dakahliaTravelLeads-4';
import { DAKAHLIA_TRAVEL_LEADS_PART_5 } from './dakahliaTravelLeads-5';
import { DAKAHLIA_TRAVEL_LEADS_PART_6 } from './dakahliaTravelLeads-6';
import { DAKAHLIA_TRAVEL_LEADS_PART_7 } from './dakahliaTravelLeads-7';
import { DAKAHLIA_TRAVEL_LEADS_PART_8 } from './dakahliaTravelLeads-8';

export const DAKAHLIA_TRAVEL_LEADS_TSV = [DAKAHLIA_TRAVEL_LEADS_PART_1, DAKAHLIA_TRAVEL_LEADS_PART_2, DAKAHLIA_TRAVEL_LEADS_PART_3, DAKAHLIA_TRAVEL_LEADS_PART_4, DAKAHLIA_TRAVEL_LEADS_PART_5, DAKAHLIA_TRAVEL_LEADS_PART_6, DAKAHLIA_TRAVEL_LEADS_PART_7, DAKAHLIA_TRAVEL_LEADS_PART_8].join('\n');
