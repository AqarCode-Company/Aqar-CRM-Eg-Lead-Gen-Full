import { KIT } from './websitesData';

/**
 * Six starting points, not six products.
 *
 * A preset only fills the form: the tier, the add-ons and the extra pages. It never writes a price, and it
 * is checked against the price list by the test beside it, so a preset that names a tier or an add-on the
 * list does not carry fails the suite instead of quietly producing an empty quote.
 */
export interface QuotePreset {
  id: string;
  name_ar: string;
  name_en: string;
  /** Why this combination exists, in the owner's words. */
  why_ar: string;
  tierId: string;
  addonIds: string[];
  extraPages: number;
}

export const PRESETS: QuotePreset[] = [
  {
    id: 'preset:brochure',
    name_ar: 'موقع تعريفي',
    name_en: 'Brochure site',
    why_ar: 'أكتر طلب: 5–6 صفحات، من غير إضافات، والتسليم في أسبوعين.',
    tierId: 'tier:t1-start',
    addonIds: [],
    extraPages: 0,
  },
  {
    id: 'preset:brochure-brand',
    name_ar: 'موقع + هوية',
    name_en: 'Site with identity',
    why_ar: 'عميل ملوش لوجو أو عنده لوجو قديم: الموقع والهوية بيتسلّموا مع بعض.',
    tierId: 'tier:t1-start',
    addonIds: ['addon:branding'],
    extraPages: 0,
  },
  {
    id: 'preset:brochure-copy',
    name_ar: 'موقع + كتابة محتوى',
    name_en: 'Site with copywriting',
    why_ar: 'عميل عنده شغل بس مش عنده كلام: النص بيتكتب من الصفر.',
    tierId: 'tier:t1-start',
    addonIds: ['addon:copywriting'],
    extraPages: 0,
  },
  {
    id: 'preset:multilingual',
    name_ar: 'موقع بلغتين',
    name_en: 'Bilingual site',
    why_ar: 'عربي وإنجليزي: النسخة التانية إضافة، مش ضمن السعر.',
    tierId: 'tier:t1-start',
    addonIds: ['addon:multilang'],
    extraPages: 0,
  },
  {
    id: 'preset:dashboard',
    name_ar: 'موقع بلوحة تحكم',
    name_en: 'Site with a dashboard',
    why_ar: 'محتوى بيتغيّر كل أسبوع: لوحة تحكم بدل تعديل كود.',
    tierId: 'tier:t2-dashboard',
    addonIds: [],
    extraPages: 0,
  },
  {
    id: 'preset:design-only',
    name_ar: 'تصميم بس',
    name_en: 'Design only',
    why_ar: 'العميل عنده مبرمج: بنسلّم التصميم والملفات، من غير بناء ولا نشر.',
    tierId: 'tier:t0-design',
    addonIds: [],
    extraPages: 0,
  },
];
