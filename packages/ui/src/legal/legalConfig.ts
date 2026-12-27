/**
 * The facts the public pages are built from, in one place.
 *
 * The brand name is the one the app itself carries (the page title, the assistant prompt, the user
 * agent on every outbound request). The contact address is the owner's, chosen by him: every page
 * that offers a way to reach us reads it from here, so the three legal pages cannot disagree about
 * where a deletion request goes.
 */
export const LEGAL = {
  brand: 'AqarCode',
  product: 'AqarCode CRM',
  /** His address. Meta review asks for a reachable contact on each page, and this is the one he chose. */
  supportEmail: 'aqarcodecompany@gmail.com',
  updated: '17 ديسمبر 2026',
  appUrl: 'https://aqar-crm-pink.vercel.app',
} as const;

export const LEGAL_LINKS = [
  { href: '/privacy-policy', label: 'سياسة الخصوصية', labelEn: 'Privacy policy' },
  { href: '/terms', label: 'شروط الاستخدام', labelEn: 'Terms of use' },
  { href: '/data-deletion', label: 'حذف البيانات', labelEn: 'Data deletion' },
] as const;
