/**
 * The reference regions a new workspace starts with, in the order they are written.
 *
 * `crm.regions` enforces a strict one-level chain: a governorate has no parent, a city's parent is a
 * governorate, and an area's parent is a city, always inside the same country. The order matters as
 * well: the seed writes the list as one ordered batch, so a parent has to appear before its children.
 * `tests/seed-regions.test.ts` holds both rules, because a row that breaks them makes the whole
 * first-login bootstrap fail with a 400 and leaves the user on the error screen.
 */
import type { RegionDirection, RegionLevel } from './types';

export interface SeedRegion {
  id: string;
  countryId: string;
  parentId: string | null;
  level: RegionLevel;
  /** On a governorate only. `0058_governorate_directions.sql` gives existing workspaces the same split. */
  direction?: RegionDirection;
  nameAr: string;
  nameEn: string;
}

const EGYPT_GOVERNORATES: Array<{ id: string; ar: string; en: string; direction: RegionDirection }> = [
  { id: 'eg_gov_cairo', ar: 'القاهرة', en: 'Cairo', direction: 'north' },
  { id: 'eg_gov_giza', ar: 'الجيزة', en: 'Giza', direction: 'north' },
  { id: 'eg_gov_alexandria', ar: 'الإسكندرية', en: 'Alexandria', direction: 'north' },
  { id: 'eg_gov_red_sea', ar: 'البحر الأحمر', en: 'Red Sea', direction: 'east' },
  { id: 'eg_gov_south_sinai', ar: 'جنوب سيناء', en: 'South Sinai', direction: 'east' },
  { id: 'eg_gov_north_sinai', ar: 'شمال سيناء', en: 'North Sinai', direction: 'east' },
  { id: 'eg_gov_luxor', ar: 'الأقصر', en: 'Luxor', direction: 'south' },
  { id: 'eg_gov_aswan', ar: 'أسوان', en: 'Aswan', direction: 'south' },
  { id: 'eg_gov_matrouh', ar: 'مطروح', en: 'Matrouh', direction: 'west' },
  { id: 'eg_gov_qalyubia', ar: 'القليوبية', en: 'Qalyubia', direction: 'north' },
  { id: 'eg_gov_sharqia', ar: 'الشرقية', en: 'Sharqia', direction: 'north' },
  { id: 'eg_gov_dakahlia', ar: 'الدقهلية', en: 'Dakahlia', direction: 'north' },
  { id: 'eg_gov_beheira', ar: 'البحيرة', en: 'Beheira', direction: 'north' },
  { id: 'eg_gov_gharbia', ar: 'الغربية', en: 'Gharbia', direction: 'north' },
  { id: 'eg_gov_menoufia', ar: 'المنوفية', en: 'Menoufia', direction: 'north' },
  { id: 'eg_gov_kafr_el_sheikh', ar: 'كفر الشيخ', en: 'Kafr El Sheikh', direction: 'north' },
  { id: 'eg_gov_damietta', ar: 'دمياط', en: 'Damietta', direction: 'north' },
  { id: 'eg_gov_port_said', ar: 'بورسعيد', en: 'Port Said', direction: 'east' },
  { id: 'eg_gov_ismailia', ar: 'الإسماعيلية', en: 'Ismailia', direction: 'east' },
  { id: 'eg_gov_suez', ar: 'السويس', en: 'Suez', direction: 'east' },
  { id: 'eg_gov_fayoum', ar: 'الفيوم', en: 'Fayoum', direction: 'south' },
  { id: 'eg_gov_beni_suef', ar: 'بني سويف', en: 'Beni Suef', direction: 'south' },
  { id: 'eg_gov_minya', ar: 'المنيا', en: 'Minya', direction: 'south' },
  { id: 'eg_gov_assiut', ar: 'أسيوط', en: 'Assiut', direction: 'south' },
  { id: 'eg_gov_sohag', ar: 'سوهاج', en: 'Sohag', direction: 'south' },
  { id: 'eg_gov_qena', ar: 'قنا', en: 'Qena', direction: 'south' },
  { id: 'eg_gov_new_valley', ar: 'الوادي الجديد', en: 'New Valley', direction: 'west' },
];

const EGYPT_CITIES: SeedRegion[] = [
  { id: 'eg_city_downtown', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'وسط البلد', nameEn: 'Downtown Cairo' },
  { id: 'eg_city_abdeen', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'عابدين', nameEn: 'Abdeen' },
  { id: 'eg_city_qasr_el_nil', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'قصر النيل', nameEn: 'Qasr El Nil' },
  { id: 'eg_city_talaat_harb', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'طلعت حرب', nameEn: 'Talaat Harb' },
  { id: 'eg_city_bab_el_louk', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'باب اللوق', nameEn: 'Bab El Louk' },
  { id: 'eg_city_garden_city', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'جاردن سيتي', nameEn: 'Garden City' },
  { id: 'eg_city_azbakeya', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'الأزبكية', nameEn: 'El Azbakeya' },
  { id: 'eg_city_ramses', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'رمسيس', nameEn: 'Ramses' },
  { id: 'eg_city_bulaq', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'بولاق', nameEn: 'Bulaq' },
  { id: 'eg_city_manial', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'منيل الروضة', nameEn: 'El Manial' },
  { id: 'eg_city_old_cairo', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'مصر القديمة', nameEn: 'Old Cairo' },
  { id: 'eg_city_heliopolis', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'مصر الجديدة', nameEn: 'Heliopolis' },
  { id: 'eg_city_shorouk', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'الشروق', nameEn: 'El Shorouk' },
  { id: 'eg_city_badr', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'بدر', nameEn: 'Badr City' },
  { id: 'eg_city_new_cairo', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'القاهرة الجديدة', nameEn: 'New Cairo' },
  { id: 'eg_city_nasr_city', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'مدينة نصر', nameEn: 'Nasr City' },
  { id: 'eg_city_maadi', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'المعادي', nameEn: 'Maadi' },
  { id: 'eg_city_zamalek', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'الزمالك', nameEn: 'Zamalek' },
  { id: 'eg_city_pyramids', countryId: 'ctr_eg', parentId: 'eg_gov_giza', level: 'city', nameAr: 'الهرم / نزلة السمان', nameEn: 'Pyramids / Nazlet El Samman' },
  { id: 'eg_city_dokki', countryId: 'ctr_eg', parentId: 'eg_gov_giza', level: 'city', nameAr: 'الدقي', nameEn: 'Dokki' },
  { id: 'eg_city_mohandessin', countryId: 'ctr_eg', parentId: 'eg_gov_giza', level: 'city', nameAr: 'المهندسين', nameEn: 'Mohandessin' },
  { id: 'eg_city_agouza', countryId: 'ctr_eg', parentId: 'eg_gov_giza', level: 'city', nameAr: 'العجوزة', nameEn: 'Agouza' },
  { id: 'eg_city_october', countryId: 'ctr_eg', parentId: 'eg_gov_giza', level: 'city', nameAr: '6 أكتوبر', nameEn: '6th of October' },
  { id: 'eg_city_sheikh_zayed', countryId: 'ctr_eg', parentId: 'eg_gov_giza', level: 'city', nameAr: 'الشيخ زايد', nameEn: 'Sheikh Zayed' },
  { id: 'eg_city_10th_ramadan', countryId: 'ctr_eg', parentId: 'eg_gov_sharqia', level: 'city', nameAr: 'العاشر من رمضان', nameEn: '10th of Ramadan' },
  { id: 'eg_city_hurghada', countryId: 'ctr_eg', parentId: 'eg_gov_red_sea', level: 'city', nameAr: 'الغردقة', nameEn: 'Hurghada' },
  { id: 'eg_city_el_gouna', countryId: 'ctr_eg', parentId: 'eg_city_hurghada', level: 'area', nameAr: 'الجونة', nameEn: 'El Gouna' },
  { id: 'eg_city_sahl_hasheesh', countryId: 'ctr_eg', parentId: 'eg_city_hurghada', level: 'area', nameAr: 'سهل حشيش', nameEn: 'Sahl Hasheesh' },
  { id: 'eg_city_marsa_alam', countryId: 'ctr_eg', parentId: 'eg_gov_red_sea', level: 'city', nameAr: 'مرسى علم', nameEn: 'Marsa Alam' },
  { id: 'eg_city_sharm', countryId: 'ctr_eg', parentId: 'eg_gov_south_sinai', level: 'city', nameAr: 'شرم الشيخ', nameEn: 'Sharm El Sheikh' },
  { id: 'eg_city_dahab', countryId: 'ctr_eg', parentId: 'eg_gov_south_sinai', level: 'city', nameAr: 'دهب', nameEn: 'Dahab' },
  { id: 'eg_city_alamein', countryId: 'ctr_eg', parentId: 'eg_gov_matrouh', level: 'city', nameAr: 'العلمين الجديدة', nameEn: 'New Alamein' },
  { id: 'eg_city_north_coast', countryId: 'ctr_eg', parentId: 'eg_city_alamein', level: 'area', nameAr: 'الساحل الشمالي', nameEn: 'North Coast' },
];

const SAUDI_REGIONS: SeedRegion[] = [
  { id: 'sa_gov_riyadh', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة الرياض', nameEn: 'Riyadh Province', direction: 'center' },
  { id: 'sa_gov_makkah', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة مكة المكرمة', nameEn: 'Makkah Province', direction: 'west' },
  { id: 'sa_gov_madinah', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة المدينة المنورة', nameEn: 'Madinah Province', direction: 'west' },
  { id: 'sa_gov_eastern', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'المنطقة الشرقية', nameEn: 'Eastern Province', direction: 'east' },
  { id: 'sa_gov_asir', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة عسير', nameEn: 'Asir Province', direction: 'south' },
  { id: 'sa_gov_tabuk', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة تبوك', nameEn: 'Tabuk Province', direction: 'north' },
  { id: 'sa_gov_qassim', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة القصيم', nameEn: 'Qassim Province', direction: 'center' },
  { id: 'sa_gov_hail', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة حائل', nameEn: 'Hail Province', direction: 'north' },
  { id: 'sa_gov_jazan', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة جازان', nameEn: 'Jazan Province', direction: 'south' },
  { id: 'sa_gov_najran', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة نجران', nameEn: 'Najran Province', direction: 'south' },
  { id: 'sa_gov_baha', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة الباحة', nameEn: 'Al Bahah Province', direction: 'south' },
  { id: 'sa_gov_jouf', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة الجوف', nameEn: 'Al Jouf Province', direction: 'north' },
  { id: 'sa_gov_northern', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة الحدود الشمالية', nameEn: 'Northern Borders', direction: 'north' },
  { id: 'sa_city_riyadh', countryId: 'ctr_sa', parentId: 'sa_gov_riyadh', level: 'city', nameAr: 'الرياض', nameEn: 'Riyadh' },
  { id: 'sa_city_jeddah', countryId: 'ctr_sa', parentId: 'sa_gov_makkah', level: 'city', nameAr: 'جدة', nameEn: 'Jeddah' },
  { id: 'sa_city_makkah', countryId: 'ctr_sa', parentId: 'sa_gov_makkah', level: 'city', nameAr: 'مكة المكرمة', nameEn: 'Makkah' },
  { id: 'sa_city_taif', countryId: 'ctr_sa', parentId: 'sa_gov_makkah', level: 'city', nameAr: 'الطائف', nameEn: 'Taif' },
  { id: 'sa_city_madinah', countryId: 'ctr_sa', parentId: 'sa_gov_madinah', level: 'city', nameAr: 'المدينة المنورة', nameEn: 'Madinah' },
  { id: 'sa_city_alula', countryId: 'ctr_sa', parentId: 'sa_gov_madinah', level: 'city', nameAr: 'العلا', nameEn: 'AlUla' },
  { id: 'sa_city_dammam', countryId: 'ctr_sa', parentId: 'sa_gov_eastern', level: 'city', nameAr: 'الدمام', nameEn: 'Dammam' },
  { id: 'sa_city_khobar', countryId: 'ctr_sa', parentId: 'sa_gov_eastern', level: 'city', nameAr: 'الخبر', nameEn: 'Al Khobar' },
  { id: 'sa_city_abha', countryId: 'ctr_sa', parentId: 'sa_gov_asir', level: 'city', nameAr: 'أبها', nameEn: 'Abha' },
];


/** Every region a new workspace is seeded with, in insert order. */
export const SEED_REGIONS: SeedRegion[] = [
  ...EGYPT_GOVERNORATES.map((g) => ({
    id: g.id,
    countryId: 'ctr_eg',
    parentId: null,
    level: 'governorate' as RegionLevel,
    direction: g.direction,
    nameAr: g.ar,
    nameEn: g.en,
  })),
  ...EGYPT_CITIES,
  ...SAUDI_REGIONS,
];
