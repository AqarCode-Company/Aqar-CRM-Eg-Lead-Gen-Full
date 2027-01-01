/**
 * Beheira travel & tourism leads (91 rows): travel agencies, Hajj & Umrah, visa
 * services, airline ticketing, car rental and religious tourism across the
 * governorate's 31 coverage units (15 markaz centres, 15 capital cities and
 * New Nubaria). Unit list follows the CAPMAS administrative-units guide
 * (January 2023 edition).
 *
 * Sources, in the order the lane used them: the ETAA member index filtered to
 * Beheira with each company's licence page (phones, email, address), the Ministry
 * of Tourism's Beheira registry, and Google Maps category search per city. Same
 * conventions as cairoHospitalityLeads.ts: typed TSV, fifteenth column carries the
 * documentation status; the 14-column JSON folds it into the notes column.
 */
import { BEHEIRA_TRAVEL_LEADS_PART_1 } from './beheiraTravelLeads-1';
import { BEHEIRA_TRAVEL_LEADS_PART_2 } from './beheiraTravelLeads-2';
import { BEHEIRA_TRAVEL_LEADS_PART_3 } from './beheiraTravelLeads-3';

export const BEHEIRA_TRAVEL_LEADS_TSV = [BEHEIRA_TRAVEL_LEADS_PART_1, BEHEIRA_TRAVEL_LEADS_PART_2, BEHEIRA_TRAVEL_LEADS_PART_3].join('\n');
