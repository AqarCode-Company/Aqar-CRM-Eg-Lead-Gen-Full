/** Optional starting points for research. These are candidates, not verified needs or offers. */
export const HOSPITALITY_SYSTEMS = {
  pms: { nameAr: 'نظام إدارة الفندق', nameEn: 'Property management system', category: 'operations' },
  booking: { nameAr: 'محرك الحجز المباشر', nameEn: 'Direct booking engine', category: 'direct_sales' },
  channels: { nameAr: 'إدارة قنوات الحجز', nameEn: 'Channel management', category: 'channels' },
  pos: { nameAr: 'نقاط البيع للضيافة', nameEn: 'Hospitality point of sale', category: 'operations' },
  erp: { nameAr: 'تخطيط موارد الضيافة', nameEn: 'Hospitality ERP', category: 'operations' },
  website: { nameAr: 'موقع الفندق', nameEn: 'Hotel website', category: 'visibility' },
} as const;

export type HospitalitySystemKey = keyof typeof HOSPITALITY_SYSTEMS;
export const isHospitalitySystemKey = (key: unknown): key is HospitalitySystemKey =>
  typeof key === 'string' && Object.prototype.hasOwnProperty.call(HOSPITALITY_SYSTEMS, key);
