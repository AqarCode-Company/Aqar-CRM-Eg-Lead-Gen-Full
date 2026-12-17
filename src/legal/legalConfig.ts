/**
 * The facts the public pages are built from, in one place.
 *
 * The brand name is the one the app itself carries (the page title, the assistant prompt, the
 * user agent on every outbound request). The contact address is deliberately empty: no support
 * address exists anywhere in this repository or in the app's configuration, and a public privacy
 * policy with an invented address is worse than one without a contact line. Set it here, once, and
 * every page that offers a way to reach us picks it up.
 */
export const LEGAL = {
  brand: 'AqarCode',
  product: 'AqarCode CRM',
  /** Empty until a real support address is set. Pages render the contact block only when set. */
  supportEmail: '',
  updated: '17 ديسمبر 2026',
  appUrl: 'https://aqar-crm-pink.vercel.app',
} as const;

export const LEGAL_LINKS = [
  { href: '/privacy-policy', label: 'سياسة الخصوصية' },
  { href: '/terms', label: 'شروط الاستخدام' },
  { href: '/data-deletion', label: 'حذف البيانات' },
] as const;
