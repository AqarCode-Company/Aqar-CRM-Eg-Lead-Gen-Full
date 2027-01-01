/**
 * Dakahlia travel & tourism leads (394 rows): travel agencies, Hajj & Umrah, visa
 * services, airline ticketing, car rental and religious tourism across all 38
 * Dakahlia coverage units (18 markaz centres, 17 capital cities and the three
 * non-capital cities Kardy, Gamasa and New Mansoura).
 *
 * Sources: the ETAA member index filtered to Dakahlia with each company's licence
 * page (phones, email, address), the Ministry of Tourism's registry, and Google Maps
 * category search per unit (city plus markaz town) and a village-level sweep
 * (one Maps query per village) for مركز السنبلاوين and مركز المنصورة. Markaz cells that closed as zeros
 * carry the note that only the markaz town was searched and the village sweep from
 * dakahliaVillages-1..5.tsv is still outstanding. Same conventions as
 * cairoHospitalityLeads.ts: typed TSV, fifteenth column carries documentation status.
 */

import { DAKAHLIA_TRAVEL_LEADS_PART_1 } from './dakahliaTravelLeads-1';
import { DAKAHLIA_TRAVEL_LEADS_PART_2 } from './dakahliaTravelLeads-2';
import { DAKAHLIA_TRAVEL_LEADS_PART_3 } from './dakahliaTravelLeads-3';
import { DAKAHLIA_TRAVEL_LEADS_PART_4 } from './dakahliaTravelLeads-4';
import { DAKAHLIA_TRAVEL_LEADS_PART_5 } from './dakahliaTravelLeads-5';
import { DAKAHLIA_TRAVEL_LEADS_PART_6 } from './dakahliaTravelLeads-6';
import { DAKAHLIA_TRAVEL_LEADS_PART_7 } from './dakahliaTravelLeads-7';
import { DAKAHLIA_TRAVEL_LEADS_PART_8 } from './dakahliaTravelLeads-8';
import { DAKAHLIA_TRAVEL_LEADS_PART_9 } from './dakahliaTravelLeads-9';

import { DAKAHLIA_TRAVEL_LEADS_PART_1 } from './dakahliaTravelLeads-1';
import { DAKAHLIA_TRAVEL_LEADS_PART_2 } from './dakahliaTravelLeads-2';
import { DAKAHLIA_TRAVEL_LEADS_PART_3 } from './dakahliaTravelLeads-3';
import { DAKAHLIA_TRAVEL_LEADS_PART_4 } from './dakahliaTravelLeads-4';
import { DAKAHLIA_TRAVEL_LEADS_PART_5 } from './dakahliaTravelLeads-5';
import { DAKAHLIA_TRAVEL_LEADS_PART_6 } from './dakahliaTravelLeads-6';
import { DAKAHLIA_TRAVEL_LEADS_PART_7 } from './dakahliaTravelLeads-7';
import { DAKAHLIA_TRAVEL_LEADS_PART_8 } from './dakahliaTravelLeads-8';
import { DAKAHLIA_TRAVEL_LEADS_PART_9 } from './dakahliaTravelLeads-9';
import { DAKAHLIA_TRAVEL_LEADS_PART_10 } from './dakahliaTravelLeads-10';
import { DAKAHLIA_TRAVEL_LEADS_PART_11 } from './dakahliaTravelLeads-11';

export const DAKAHLIA_TRAVEL_LEADS_TSV = [DAKAHLIA_TRAVEL_LEADS_PART_1, DAKAHLIA_TRAVEL_LEADS_PART_2, DAKAHLIA_TRAVEL_LEADS_PART_3, DAKAHLIA_TRAVEL_LEADS_PART_4, DAKAHLIA_TRAVEL_LEADS_PART_5, DAKAHLIA_TRAVEL_LEADS_PART_6, DAKAHLIA_TRAVEL_LEADS_PART_7, DAKAHLIA_TRAVEL_LEADS_PART_8, DAKAHLIA_TRAVEL_LEADS_PART_9, DAKAHLIA_TRAVEL_LEADS_PART_10, DAKAHLIA_TRAVEL_LEADS_PART_11].join('\n');
