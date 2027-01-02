import { GHARBIA_HOSPITALITY_LEADS_TSV } from './gharbiaHospitalityLeads';
import { GHARBIA_TRAVEL_LEADS_TSV } from './gharbiaTravelLeads';
import { GHARBIA_VENUES_LEADS_TSV } from './gharbiaVenuesLeads';
import { GHARBIA_REAL_ESTATE_LEADS_ROWS } from './gharbiaRealEstateLeads';

export type GharbiaClientSector = 'accommodation' | 'travel' | 'real_estate' | 'venues_events';
export type SourceKind = 'map' | 'booking' | 'directory' | 'social' | 'official_website' | 'other';
export type SourceScope = 'entity_profile' | 'category_directory' | 'generic_search' | 'unknown';
export type OpportunityPriority = 'high' | 'medium' | 'discovery';
export type OpportunityConfidence = 'observed_gap' | 'needs_discovery';

export interface ClientSourceReference {
  platform: string;
  url: string | null;
  kind: SourceKind;
  scope: SourceScope;
  checkedAt: string | null;
}

export interface ClientOpportunity {
  code: string;
  titleAr: string;
  rationaleAr: string;
  priority: OpportunityPriority;
  confidence: OpportunityConfidence;
  evidence: string[];
}

export interface SystemDiscoveryItem {
  system: string;
  status: 'needs_discovery';
  reason: string;
}

export interface GharbiaClientOpportunityProfile {
  clientName: string;
  sector: GharbiaClientSector;
  niche: string;
  locality: string;
  verificationStatus: string;
  sourceReferences: ClientSourceReference[];
  sourceNotes: string;
  observedServices: string[];
  observedDigitalAssets: string[];
  primaryEvidenceGap: string | null;
  systemsToDiscover: SystemDiscoveryItem[];
  missingSourcePlatforms: string[];
  evidenceGaps: string[];
  opportunities: ClientOpportunity[];
}

const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;
const KNOWN_PLATFORMS: Array<{ test: RegExp; platform: string; kind: SourceKind }> = [
  { test: /(?:^|\.)google\.[^/]+|maps\.app\.goo\.gl/i, platform: 'Google Maps', kind: 'map' },
  { test: /booking\.com/i, platform: 'Booking.com', kind: 'booking' },
  { test: /agoda\./i, platform: 'Agoda', kind: 'booking' },
  { test: /expedia\./i, platform: 'Expedia', kind: 'booking' },
  { test: /trip\.com/i, platform: 'Trip.com', kind: 'booking' },
  { test: /tripadvisor\./i, platform: 'Tripadvisor', kind: 'booking' },
  { test: /hostelz\./i, platform: 'Hostelz', kind: 'booking' },
  { test: /yellowpages\.com\.eg/i, platform: 'Yellow Pages Egypt', kind: 'directory' },
  { test: /egyptyello\.com/i, platform: 'Egypt Yellow Pages', kind: 'directory' },
  { test: /cybo\.com/i, platform: 'Cybo', kind: 'directory' },
  { test: /140online\.com/i, platform: '140online', kind: 'directory' },
  { test: /waze\.com/i, platform: 'Waze', kind: 'map' },
  { test: /facebook\.com/i, platform: 'Facebook', kind: 'social' },
  { test: /instagram\.com/i, platform: 'Instagram', kind: 'social' },
];

function cleanUrl(value: string): string {
  return value.replace(/[.,;،؛·)\]}]+$/g, '');
}

function classifySource(url: string): ClientSourceReference {
  const matched = KNOWN_PLATFORMS.find(({ test }) => test.test(url));
  let platform = matched?.platform ?? 'موقع خارجي';
  let kind: SourceKind = matched?.kind ?? 'other';
  let scope: SourceScope = 'unknown';

  if (kind === 'map') {
    scope = /maps\.app\.goo\.gl|\/maps\/place\//i.test(url)
      ? 'entity_profile'
      : /\/maps\/search|\/maps\?q=|\/maps\/search\?/i.test(url)
        ? 'generic_search'
        : 'unknown';
  } else if (kind === 'booking') {
    scope = /booking\.com|agoda\.|expedia\.|trip\.com|tripadvisor\.|hostelz\./i.test(url)
      ? 'entity_profile'
      : 'unknown';
  } else if (kind === 'directory') {
    scope = /\/(?:profile|company|business|listing|place|hotel)\//i.test(url)
      || /\/(?:[0-9]{4,})(?:\/|$|\?)/i.test(url)
      ? 'entity_profile'
      : 'category_directory';
  } else if (kind === 'social') {
    scope = /facebook\.com\/(?!search|groups|events|watch|marketplace)[^/?#]+|instagram\.com\/(?!p\/|reel\/)[^/?#]+/i.test(url)
      ? 'entity_profile'
      : 'unknown';
  } else if (kind === 'other') {
    try {
      const host = new URL(url).hostname.replace(/^www\./, '');
      platform = host;
      scope = 'unknown';
      if (!/(google\.|booking\.|agoda\.|expedia\.|tripadvisor\.|yellowpages\.|egyptyello\.|cybo\.|facebook\.|instagram\.|waze\.)/i.test(host)) {
        kind = 'official_website';
      }
    } catch {
      platform = 'رابط غير قابل للتحليل';
    }
  }

  return { platform, url, kind, scope };
}

function extractSourceReferences(values: string[], sourceLabelText: string): ClientSourceReference[] {
  const urls = values.flatMap((value) => (value.match(URL_PATTERN) ?? []).map(cleanUrl));
  const unique = [...new Set(urls)].filter((url) => {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  });
  const normalizedSourceText = sourceLabelText.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));\n  const checkedAt = normalizedSourceText.match(/20\d{2}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]20\d{2}|\d{1,2}\s+(?:يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر)\s+20\d{2}/i)?.[0] ?? null;
  const references: ClientSourceReference[] = unique.map((url) => ({ ...classifySource(url), checkedAt }));
  const labels: Array<{ pattern: RegExp; platform: string; kind: SourceKind }> = [
    { pattern: /خرائط جوجل|Google Maps/i, platform: 'Google Maps', kind: 'map' },
    { pattern: /Booking\.com/i, platform: 'Booking.com', kind: 'booking' },
    { pattern: /Agoda/i, platform: 'Agoda', kind: 'booking' },
    { pattern: /Expedia/i, platform: 'Expedia', kind: 'booking' },
    { pattern: /Trip\.com/i, platform: 'Trip.com', kind: 'booking' },
    { pattern: /Tripadvisor/i, platform: 'Tripadvisor', kind: 'booking' },
    { pattern: /Hostelz/i, platform: 'Hostelz', kind: 'booking' },
    { pattern: /bedandbreakfast\.eu/i, platform: 'bedandbreakfast.eu', kind: 'booking' },
    { pattern: /HotelsCombined/i, platform: 'HotelsCombined', kind: 'booking' },
    { pattern: /يلوبيدجز|Yellow Pages/i, platform: 'Yellow Pages Egypt', kind: 'directory' },
    { pattern: /Cybo/i, platform: 'Cybo', kind: 'directory' },
    { pattern: /140online/i, platform: '140online', kind: 'directory' },
    { pattern: /4safar/i, platform: '4safar', kind: 'directory' },
    { pattern: /Waze/i, platform: 'Waze', kind: 'map' },
    { pattern: /Facebook/i, platform: 'Facebook', kind: 'social' },
    { pattern: /Instagram/i, platform: 'Instagram', kind: 'social' },
    { pattern: /وزارة السياحة|سجل المنشآت الفندقية|سجل شركات السياحة/i, platform: 'سجل وزارة السياحة', kind: 'directory' },
    { pattern: /Waffari/i, platform: 'Waffari', kind: 'directory' },
    { pattern: /Hawalaik/i, platform: 'Hawalaik', kind: 'directory' },
    { pattern: /Wikimapia/i, platform: 'Wikimapia', kind: 'directory' },
    { pattern: /Wikivoyage/i, platform: 'Wikivoyage', kind: 'directory' },
    { pattern: /VYMaps|vymaps/i, platform: 'VYMaps', kind: 'directory' },
    { pattern: /Hotels1000/i, platform: 'Hotels1000', kind: 'directory' },
    { pattern: /Wanderboat/i, platform: 'Wanderboat', kind: 'directory' },
  ];
  for (const label of labels) {
    if (label.pattern.test(sourceLabelText) && !references.some((reference) => reference.platform === label.platform)) {
      references.push({ platform: label.platform, url: null, kind: label.kind, scope: 'unknown', checkedAt });
    }
  }
  return references;
}

function parseTsv(value: string): string[][] {
  return value.split('\n').filter((line) => line.trim().length > 0).map((line) => line.split('\t'));
}

function addOpportunity(
  opportunities: ClientOpportunity[],
  opportunity: ClientOpportunity,
): void {
  if (!opportunities.some((item) => item.code === opportunity.code)) opportunities.push(opportunity);
}

function buildOpportunities(input: {
  sector: GharbiaClientSector;
  niche: string;
  websitePresent: boolean;
  mapPresent: boolean;
  bookingPresent: boolean;
  socialPresent: boolean;
  hasContact: boolean;
  rating: number | null;
  notes: string;
}): ClientOpportunity[] {
  const opportunities: ClientOpportunity[] = [];
  const evidence = (value: string) => [value];

  if (!input.websitePresent) {
    addOpportunity(opportunities, {
      code: 'official-website',
      titleAr: 'إنشاء أو تطوير الموقع الرسمي',
      rationaleAr: 'لم يظهر رابط موقع رسمي مستقل ضمن المصادر المسجلة؛ يلزم التأكد من العميل قبل اعتبارها فجوة نهائية.',
      priority: 'high',
      confidence: 'observed_gap',
      evidence: evidence('لا يوجد رابط موقع رسمي مستقل في سجل المصادر الحالي.'),
    });
  }

  if (!input.mapPresent) {
    addOpportunity(opportunities, {
      code: 'google-business-profile',
      titleAr: 'إنشاء أو المطالبة بملف Google Business Profile',
      rationaleAr: 'لا توجد صفحة خرائط محددة موثقة في سجل العميل. تُراجع أهلية النشاط والعنوان أولًا، ثم تُنشأ أو تُطالب بالملكية.',
      priority: 'high',
      confidence: 'observed_gap',
      evidence: evidence('لم يُعثر على رابط Google Maps خاص بالمنشأة في السجل الحالي.'),
    });
  }

  if (!input.hasContact) {
    addOpportunity(opportunities, {
      code: 'contact-data-enrichment',
      titleAr: 'استكمال بيانات التواصل والتحويل',
      rationaleAr: 'بيانات الهاتف أو الموبايل غير مكتملة؛ يلزم التحقق من رقم العمل وقناة التواصل الرسمية.',
      priority: 'high',
      confidence: 'observed_gap',
      evidence: evidence('لا يوجد رقم هاتف/موبايل منشور قابل للاستخدام في سجل العميل.'),
    });
  }

  if (input.sector === 'accommodation') {
    if (!input.bookingPresent) {
      addOpportunity(opportunities, {
        code: 'ota-presence',
        titleAr: 'إضافة المنشأة إلى منصات الحجز المناسبة',
        rationaleAr: 'لا توجد صفحة حجز معروفة في المصادر الحالية؛ تُراجع أهلية المنشأة ونوع الإقامة وسياسة التشغيل قبل اختيار المنصة.',
        priority: 'high',
        confidence: 'observed_gap',
        evidence: evidence('لا توجد روابط Booking/Agoda/Expedia/Trip.com/Tripadvisor/Hostelz مسجلة لهذا العميل.'),
      });
    }
    if (/ريزورت|منتجع|resort/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'resort-guest-services', titleAr: 'إدارة باقات المنتجع والأنشطة والمطاعم والخدمات الإضافية', rationaleAr: 'تجميع الباقات والمرافق والأنشطة والمواعيد والحجوزات الإضافية وربطها بإقامة النزيل.', priority: 'medium', confidence: 'needs_discovery', evidence: evidence('تصنيف النشاط منتجع؛ المرافق والأنشطة والخدمات الإضافية غير موثقة في سجل العميل.') });
    }
    addOpportunity(opportunities, {
      code: 'hotel-direct-booking',
      titleAr: 'محرك حجز مباشر وربطه بالموقع',
      rationaleAr: 'فرصة لفحص إمكانية استقبال حجوزات مباشرة وتقليل الاعتماد على الوسطاء؛ وجود المحرك الحالي يحتاج تحققًا من العميل.',
      priority: 'medium',
      confidence: 'needs_discovery',
      evidence: evidence('لم يُحسم وجود أو تكامل محرك حجز مباشر من البيانات العامة.'),
    });
    addOpportunity(opportunities, {
      code: 'hotel-pms-channel-rms',
      titleAr: 'تقييم PMS وChannel Manager وإدارة الإيرادات',
      rationaleAr: 'فحص دورة الحجوزات والغرف والأسعار ومزامنة القنوات قبل اقتراح شراء أو استبدال أي نظام.',
      priority: 'discovery',
      confidence: 'needs_discovery',
      evidence: evidence('أنظمة التشغيل الداخلية لا يمكن إثبات وجودها أو غيابها من صفحات الويب العامة وحدها.'),
    });
    if (/هوستل|hostel/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'hostel-lightweight-operations', titleAr: 'نظام خفيف لإدارة الأسرّة والحجوزات والنزلاء', rationaleAr: 'اكتشاف إدارة الأسرّة المشتركة وتبديل النزلاء وتسجيل الوصول والمغادرة والتنظيف؛ لا يُفترض غياب نظام قائم.', priority: 'medium', confidence: 'needs_discovery', evidence: evidence('نوع الإقامة المسجل هو هوستل؛ حجم الأسرّة وآلية التشغيل غير موثقين.') });
    } else if (/جيست هاوس|بيت ضيافة|guest house/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'guesthouse-booking-ops', titleAr: 'إدارة مبسطة للحجوزات والإشغال وخدمة النزلاء', rationaleAr: 'حل مناسب لحجم المنشآت الصغيرة إذا كانت الحجوزات والمتابعة تُدار يدويًا؛ يجب التحقق من حجم التشغيل.', priority: 'medium', confidence: 'needs_discovery', evidence: evidence('نوع الإقامة المسجل بيت ضيافة؛ حجم التشغيل والنظام الحالي يحتاجان مقابلة.') });
    } else if (/شقق فندقية|شقق مفروشة|apartment/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'serviced-apartment-ops', titleAr: 'إدارة الوحدات والإقامات والتنظيف والصيانة', rationaleAr: 'إدارة توافر كل وحدة ومدد الإقامة والتسليم والتنظيف والصيانة والمدفوعات.', priority: 'medium', confidence: 'needs_discovery', evidence: evidence('نوع النشاط المسجل شقق فندقية/مفروشة؛ عدد الوحدات ونموذج التشغيل يحتاجان تحققًا.') });
    }
    addOpportunity(opportunities, {
      code: 'hotel-guest-crm',
      titleAr: 'CRM لإدارة استفسارات النزلاء والعملاء المتكررين',
      rationaleAr: 'فحص طريقة استقبال استفسارات WhatsApp والهاتف والحجوزات والمتابعة بعد الإقامة.',
      priority: 'medium',
      confidence: 'needs_discovery',
      evidence: evidence('لا توجد بيانات عامة كافية لتأكيد وجود نظام موحد لإدارة علاقات النزلاء.'),
    });
  } else if (input.sector === 'travel') {
    addOpportunity(opportunities, {
      code: 'travel-lead-crm',
      titleAr: 'CRM لإدارة العملاء وطلبات السفر',
      rationaleAr: 'تنظيم الاستفسارات والعروض والمتابعات وتقسيم العملاء حسب الخدمة والوجهة.',
      priority: 'medium',
      confidence: 'needs_discovery',
      evidence: evidence('يلزم اكتشاف طريقة إدارة طلبات العملاء الحالية قبل وصفها كمشكلة.'),
    });
    addOpportunity(opportunities, {
      code: 'travel-operations',
      titleAr: 'نظام تشغيل طلبات السفر والتأشيرات والحجوزات',
      rationaleAr: 'يمكن تصميم سير عمل حسب الخدمات الفعلية: تذاكر، تأشيرات، حج وعمرة، ترجمة أو نقل؛ لا يُفترض أن كل وكالة تقدم جميع الخدمات.',
      priority: 'discovery',
      confidence: 'needs_discovery',
      evidence: evidence('نوع النشاط المسجل هو نقطة البداية؛ تفاصيل الخدمات والتشغيل تحتاج تحققًا مباشرًا.'),
    });
    if (/تأشيرات|فيزا|visa/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'visa-case-tracking', titleAr: 'نظام ملفات التأشيرات وتتبع المستندات والحالات', rationaleAr: 'استلام المستندات بقائمة تحقق، متابعة النواقص والمواعيد والحالة وإشعار العميل دون وعود بنتيجة التأشيرة.', priority: 'high', confidence: 'needs_discovery', evidence: evidence('تصنيف النشاط يشير إلى خدمات التأشيرات؛ أنواع التأشيرات والإجراءات الفعلية تحتاج تحققًا.') });
    } else if (/حج|عمرة|hajj|umrah/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'hajj-umrah-operations', titleAr: 'نظام إدارة مجموعات الحج والعمرة والرحلات', rationaleAr: 'إدارة بيانات المسافرين والوثائق والغرف والنقل والجداول والتحصيل والتواصل مع المجموعة.', priority: 'high', confidence: 'needs_discovery', evidence: evidence('تصنيف النشاط يشير إلى الحج أو العمرة؛ حجم المجموعات والخدمات المقدمة يحتاج تحققًا.') });
    } else if (/تذاكر|طيران|ticket|airline/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'ticketing-workflow', titleAr: 'إدارة طلبات تذاكر الطيران والتعديلات والاسترداد', rationaleAr: 'تتبع عروض الأسعار والحجوزات وإصدار التذاكر والتغييرات والإلغاءات والمبالغ المستردة.', priority: 'medium', confidence: 'needs_discovery', evidence: evidence('تصنيف النشاط يشير إلى التذاكر أو الطيران؛ مزودو الحجز وآلية الإصدار تحتاج تحققًا.') });
    } else if (/سيارات|تأجير|car rental/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'car-rental-fleet', titleAr: 'نظام إدارة أسطول السيارات والحجوزات والعقود', rationaleAr: 'متابعة توافر السيارات ومواعيد التسليم والاستلام والعقود والتأمين والصيانة.', priority: 'medium', confidence: 'needs_discovery', evidence: evidence('تصنيف النشاط يشير إلى تأجير السيارات؛ حجم الأسطول وآلية التشغيل يحتاجان تحققًا.') });
    }
    if (/سياحة دينية/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'religious-tour-operations', titleAr: 'إدارة برامج السياحة الدينية والرحلات الجماعية', rationaleAr: 'تنظيم البرامج والمواعيد والمجموعات والإقامة والنقل والوثائق والتحصيل والتواصل مع المسافرين.', priority: 'medium', confidence: 'needs_discovery', evidence: evidence('تصنيف النشاط سياحة دينية؛ الوجهات والبرامج وطريقة التشغيل تحتاج تحققًا.') });
    }
    if (!input.websitePresent) {
      addOpportunity(opportunities, {
        code: 'travel-service-catalog',
        titleAr: 'موقع تعريفي وكتالوج خدمات مع طلب عرض سعر',
        rationaleAr: 'عرض الخدمات والوجهات والمتطلبات ونموذج طلب منظم بدل الاعتماد على بيانات الدليل فقط.',
        priority: 'high',
        confidence: 'observed_gap',
        evidence: evidence('لا يوجد موقع رسمي مستقل مسجل.'),
      });
    }
  } else if (input.sector === 'real_estate') {
    addOpportunity(opportunities, {
      code: 'real-estate-lead-crm',
      titleAr: 'CRM عقاري لإدارة العملاء والفرص',
      rationaleAr: 'تجميع استفسارات المشترين والمستأجرين وتوزيعها ومتابعة مراحل البيع والتأجير.',
      priority: 'medium',
      confidence: 'needs_discovery',
      evidence: evidence('يلزم اكتشاف نظام إدارة العملاء الحالي وحجم الاستفسارات.'),
    });
    if (/مطور|development|developer/i.test(input.niche)) {
      addOpportunity(opportunities, {
        code: 'developer-project-portal',
        titleAr: 'موقع مشروعات وبوابة وحدات للمطور العقاري',
        rationaleAr: 'عرض المشروعات والوحدات والأسعار والمخططات وطلبات المعاينة مع تحديث التوافر.',
        priority: 'medium',
        confidence: 'needs_discovery',
        evidence: evidence('تصنيف المنشأة كمطور عقاري؛ عدد المشروعات والوحدات المتاحة يحتاج تحققًا.'),
      });
    } else if (/مقاول|contractor|construction/i.test(input.niche)) {
      addOpportunity(opportunities, {
        code: 'contractor-operations',
        titleAr: 'نظام متابعة المشروعات والمقايسات والتوريدات',
        rationaleAr: 'إدارة طلبات عروض الأسعار والمواقع والمهام والمشتريات والتكاليف حسب طبيعة أعمال المقاولات.',
        priority: 'medium',
        confidence: 'needs_discovery',
        evidence: evidence('تصنيف المنشأة كمقاولات؛ العمليات الداخلية لم تُفحص بعد.'),
      });
    } else if (/إدارة أملاك|إدارة عقارات|property management/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'property-management-operations', titleAr: 'نظام إدارة الأملاك والإيجارات والتحصيل والصيانة', rationaleAr: 'إدارة العقود والوحدات والمستأجرين والتحصيل ومواعيد الصيانة وطلبات الخدمة.', priority: 'medium', confidence: 'needs_discovery', evidence: evidence('تصنيف المنشأة إدارة أملاك؛ عدد الوحدات والعقود والعمليات يحتاج تحققًا.') });
    } else if (/وسيط|معرض عقاري|تسويق عقاري/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'broker-listing-lead-ops', titleAr: 'إدارة قوائم العقارات وتوزيع العملاء ومواعيد المعاينة', rationaleAr: 'توحيد بيانات الوحدات والأسعار والصور وحالة التوافر، ومطابقة طلبات العملاء وتوزيعها على الوسطاء ومتابعة المعاينات.', priority: 'medium', confidence: 'needs_discovery', evidence: evidence('تصنيف النشاط وسيط/تسويق عقاري؛ حجم قوائم العقارات وفريق المبيعات يحتاجان تحققًا.') });
    } else {
      addOpportunity(opportunities, {
        code: 'property-listing-management',
        titleAr: 'نظام إدارة العقارات والوحدات والإعلانات',
        rationaleAr: 'تنظيم الوحدات والصور والأسعار والحالة والتفويضات وطلبات العملاء في مكان واحد.',
        priority: 'medium',
        confidence: 'needs_discovery',
        evidence: evidence('نوع النشاط العقاري مسجل؛ حجم المخزون وطريقة إدارته يحتاجان اكتشافًا.'),
      });
    }
  } else {
    addOpportunity(opportunities, {
      code: 'venue-booking-workflow',
      titleAr: 'نظام إدارة الحجوزات والمواعيد والعروض',
      rationaleAr: 'إدارة تواريخ المناسبات والتوافر والعروض والعقود والعربون والمتابعة من طلب العميل حتى إتمام الحجز.',
      priority: 'high',
      confidence: 'needs_discovery',
      evidence: evidence('نوع المنشأة ضمن الوجهات والفعاليات؛ آلية الحجز الحالية تحتاج تحققًا.'),
    });
    addOpportunity(opportunities, {
      code: 'venue-gallery-marketing',
      titleAr: 'موقع أو صفحة عرض احترافية للقاعة/النادي/الوجهة',
      rationaleAr: 'عرض الصور والسعة والمرافق والموقع والباقات وطلب المعاينة أو الحجز.',
      priority: 'medium',
      confidence: 'needs_discovery',
      evidence: evidence('يلزم التحقق من وجود موقع مخصص ومحتوى عرض محدث.'),
    });
    if (/قاعات|قاعة|wedding|conference/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'hall-event-sales', titleAr: 'إدارة حجوزات القاعات والعقود والعربون والباقات', rationaleAr: 'جدول توافر القاعة والباقات وعروض الأسعار والعقود والمدفوعات ومتابعة العملاء قبل المناسبة.', priority: 'high', confidence: 'needs_discovery', evidence: evidence('تصنيف النشاط قاعات مناسبات؛ إجراءات الحجز والتسعير تحتاج تحققًا.') });
    } else if (/نوادي|بيتش|club|beach/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'club-membership-pos', titleAr: 'إدارة العضويات والدخول والحجوزات ونقاط البيع', rationaleAr: 'إدارة العضويات والتذاكر اليومية والمرافق والحجوزات والمبيعات حسب نموذج النادي.', priority: 'medium', confidence: 'needs_discovery', evidence: evidence('تصنيف النشاط نوادٍ/بيتشات؛ نموذج العضوية والدخول والمبيعات يحتاج تحققًا.') });
    } else if (/عائمات|مراكب|نيلية|boats|nile/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'nile-boat-operations', titleAr: 'نظام تشغيل الرحلات النيلية والحجوزات والسعة', rationaleAr: 'تنظيم مواعيد الرحلات والطاقة الاستيعابية وقوائم الركاب والباقات والتجهيزات والتحصيل.', priority: 'medium', confidence: 'needs_discovery', evidence: evidence('تصنيف النشاط مراكب/عائمات؛ الجداول والسعة والخدمات الإضافية تحتاج تحققًا.') });
    }
    if (/مكاتب بيع وحجز/i.test(input.niche)) {
      addOpportunity(opportunities, { code: 'booking-desk-management', titleAr: 'نظام إدارة مكتب الحجز والتذاكر والمقاعد والعمولات', rationaleAr: 'تتبع طلبات الحجز والتوافر والتأكيد والإلغاء والتحصيل والعمولات وربط المكتب بالموردين أو مشغلي الرحلات.', priority: 'medium', confidence: 'needs_discovery', evidence: evidence('تصنيف النشاط مكتب بيع/حجز؛ نوع المنتجات والموردين ودورة التسوية تحتاج تحققًا.') });
    }
    addOpportunity(opportunities, {
      code: 'venue-operations',
      titleAr: 'نظام إدارة الفعاليات والتشغيل',
      rationaleAr: 'تنظيم جدول الفعاليات والموظفين والتجهيزات والموردين والمدفوعات وفق حجم التشغيل.',
      priority: 'discovery',
      confidence: 'needs_discovery',
      evidence: evidence('لا توجد بيانات عامة كافية لتقييم أنظمة التشغيل الداخلية.'),
    });
  }

  if (!input.socialPresent) {
    addOpportunity(opportunities, {
      code: 'social-presence',
      titleAr: 'تأسيس أو توحيد الحضور على الشبكات الاجتماعية',
      rationaleAr: 'لا توجد صفحة اجتماعية رسمية ضمن الروابط المسجلة؛ يجب التأكد من وجودها خارج مصادر البحث قبل التنفيذ.',
      priority: 'medium',
      confidence: 'observed_gap',
      evidence: evidence('لا يوجد رابط Facebook أو Instagram مسجل في سجل المصادر الحالي.'),
    });
  }

  if (input.rating !== null && input.rating > 0
    && input.rating < (input.sector === 'accommodation' ? 7.5 : 3.8)) {
    addOpportunity(opportunities, {
      code: 'reputation-review',
      titleAr: 'مراجعة تجربة العملاء وإدارة السمعة والتقييمات',
      rationaleAr: 'التقييم المسجل منخفض نسبيًا ويستحق تحليل أسباب الشكاوى وتحسين الخدمة والرد المهني؛ لا يُقترح شراء أو تصنيع تقييمات.',
      priority: 'high',
      confidence: 'observed_gap',
      evidence: evidence(`التقييم المسجل ${input.rating} يحتاج مراجعة مع التأكد من منصة القياس ومقياسها وعدد المراجعات.`),
    });
  }

  addOpportunity(opportunities, {
    code: 'local-seo-citations',
    titleAr: 'خدمة Local SEO وإدارة الأدلة والملفات التجارية',
    rationaleAr: 'مراجعة اتساق الاسم والعنوان والهاتف والتصنيف والروابط، ثم إنشاء أو المطالبة بالملفات المؤهلة فقط على المنصات الملائمة للنشاط.',
    priority: 'medium',
    confidence: 'needs_discovery',
    evidence: evidence('تُبنى خطة الإدراج على المنصات التي لم تُرصد في المصادر الحالية، بعد التحقق من الأهلية وعدم وجود ملف مكرر.'),
  });

  return opportunities;
}

function getObservedServices(
  sector: GharbiaClientSector,
  niche: string,
  allValues: string[],
): string[] {
  const text = allValues.join(' ');
  const base: Record<GharbiaClientSector, string> = {
    accommodation: 'خدمات إقامة وضيافة',
    travel: 'خدمات سفر وسياحة',
    real_estate: 'خدمات عقارية / مقاولات',
    venues_events: 'خدمات وجهات وفعاليات',
  };
  const services = [base[sector], niche];
  const signals: Array<{ pattern: RegExp; label: string }> = [
    { pattern: /مطعم|restaurant/i, label: 'مطعم / خدمة طعام' },
    { pattern: /كافيه|مقهى|cafe/i, label: 'كافيه' },
    { pattern: /قاعات أفراح|قاعة مناسبات|wedding hall/i, label: 'استضافة مناسبات وأفراح' },
    { pattern: /قاعات مؤتمرات|مؤتمرات|conference/i, label: 'استضافة مؤتمرات واجتماعات' },
    { pattern: /مسبح|حمام سباحة|pool/i, label: 'مرافق سباحة' },
    { pattern: /شاطئ|بيتش|beach/i, label: 'خدمات شاطئية' },
    { pattern: /مراكب نيلية|عائمات|nile boat/i, label: 'رحلات نيلية' },
    { pattern: /تأشيرات|فيزا|visa/i, label: 'خدمات تأشيرات' },
    { pattern: /حج|عمرة|hajj|umrah/i, label: 'حج وعمرة' },
    { pattern: /تذاكر طيران|طيران|airline ticket/i, label: 'تذاكر طيران' },
    { pattern: /تأجير سيارات|car rental/i, label: 'تأجير سيارات' },
    { pattern: /ترجمة|translation/i, label: 'خدمات ترجمة' },
    { pattern: /إدارة أملاك|إدارة عقارات|property management/i, label: 'إدارة أملاك' },
    { pattern: /تطوير عقاري|مطور عقاري|development/i, label: 'تطوير عقاري' },
    { pattern: /مقاولات|contracting/i, label: 'مقاولات وتوريدات' },
  ];
  for (const signal of signals) {
    const match = signal.pattern.exec(text);
    if (!match || services.includes(signal.label)) continue;
    const segmentStart = Math.max(text.lastIndexOf('،', match.index), text.lastIndexOf(';', match.index), text.lastIndexOf('.', match.index), text.lastIndexOf('\n', match.index)) + 1;
    const precedingContext = text.slice(segmentStart, match.index);
    const explicitlyNegated = /(?:لا يوجد|لا تتوفر|لا يتوفر|بدون|غير متاح|لم يتم العثور على|not available|without)\s*$/i.test(precedingContext.trim());
    if (!explicitlyNegated) services.push(signal.label);
  }
  return [...new Set(services.filter((item) => item.trim().length > 0))];
}

function getSystemsToDiscover(sector: GharbiaClientSector): SystemDiscoveryItem[] {
  const systems: Record<GharbiaClientSector, string[]> = {
    accommodation: ['PMS لإدارة الفندق والغرف', 'Channel Manager لمزامنة منصات الحجز', 'محرك حجز مباشر', 'CRM للنزلاء والاستفسارات', 'POS للمطاعم والخدمات الإضافية', 'إدارة التدبير الفندقي والصيانة', 'Revenue Management للتسعير والإشغال'],
    travel: ['CRM لعملاء وطلبات السفر', 'نظام حجوزات وتذاكر وموردين', 'إدارة ملفات التأشيرات والمستندات', 'إدارة مجموعات الرحلات والحج والعمرة', 'التحصيل والتسويات المالية'],
    real_estate: ['CRM للمبيعات والعملاء العقاريين', 'إدارة مخزون الوحدات والإعلانات', 'إدارة الأملاك والعقود والتحصيل', 'إدارة المشروعات والمقايسات والمشتريات'],
    venues_events: ['تقويم حجوزات وإتاحة المواعيد', 'إدارة عروض الأسعار والعقود والعربون', 'POS والتذاكر والمدفوعات', 'إدارة العضويات والدخول عند انطباقها', 'إدارة تشغيل الفعاليات والموردين'],
  };
  return systems[sector].map((system): SystemDiscoveryItem => ({
    system,
    status: 'needs_discovery',
    reason: 'لم يثبت وجود النظام أو غيابه من البيانات العامة؛ يجب سؤاله وفحص سير العمل قبل تقديم عرض أو اقتراح استبدال.',
  }));
}

function createProfile(input: {
  name: string;
  sector: GharbiaClientSector;
  niche: string;
  locality: string;
  status: string;
  phone: string;
  mobile: string;
  rating: string;
  sourceValues: string[];
  allValues: string[];
}): GharbiaClientOpportunityProfile {
  const sourceReferences = extractSourceReferences(input.allValues, input.sourceValues.join(' '));
  const officialWebsiteMentioned = /موقع رسمي|الموقع الرسمي|official website/i.test(input.allValues.join(' '));
  const hasWebsite = sourceReferences.some((source) => source.kind === 'official_website') || officialWebsiteMentioned;
  const mapMentioned = sourceReferences.some((source) => source.kind === 'map');
  const bookingMentioned = sourceReferences.some((source) => source.kind === 'booking');
  const directoryMentioned = sourceReferences.some((source) => source.kind === 'directory');
  const socialMentioned = sourceReferences.some((source) => source.kind === 'social');
  const hasMap = sourceReferences.some((source) => source.kind === 'map' && source.url !== null && source.scope === 'entity_profile');
  const hasBooking = sourceReferences.some((source) => source.kind === 'booking' && source.url !== null && source.scope === 'entity_profile');
  const hasSocial = sourceReferences.some((source) => source.kind === 'social' && source.url !== null && source.scope === 'entity_profile');
  const hasDirectoryUrl = sourceReferences.some((source) => source.kind === 'directory' && source.url !== null && source.scope === 'entity_profile');
  const ratingValue = Number(input.rating);
  const rating = Number.isFinite(ratingValue) && input.rating.trim() !== '' && input.rating !== '—'
    ? ratingValue
    : null;
  const hasContact = /\d{7,}/.test(`${input.phone} ${input.mobile}`);
  const missingSourcePlatforms = [
    ...(!hasMap ? [mapMentioned ? 'رابط صفحة Google Maps المباشر غير محفوظ' : 'Google Maps / Business Profile'] : []),
    ...(!hasWebsite ? ['الموقع الرسمي'] : []),
    ...(officialWebsiteMentioned && !sourceReferences.some((source) => source.kind === 'official_website') ? ['ذُكر موقع رسمي في الملاحظات لكن لم يُحفظ رابطه المباشر'] : []),
    ...(!hasSocial ? [socialMentioned ? 'رابط صفحة Facebook / Instagram المباشر غير محفوظ' : 'Facebook / Instagram'] : []),
    ...(!hasDirectoryUrl ? [directoryMentioned ? 'تم رصد دليل لكن رابط صفحة المنشأة المحددة غير محفوظ' : 'الأدلة المحلية المصرية المناسبة (Yellow Pages Egypt / 140online / Cybo)'] : []),
    ...(input.sector === 'accommodation' && !hasBooking ? [bookingMentioned ? 'رابط صفحة منصة الحجز المباشر غير محفوظ' : 'Booking.com / Agoda / Expedia / Trip.com / Tripadvisor / Hostelz بحسب نوع الإقامة'] : []),
    ...(input.sector === 'travel' && !sourceReferences.some((source) => /4safar/i.test(source.platform)) ? ['دليل شركات السياحة المرخصة / 4safar'] : []),
    ...(input.sector === 'real_estate' ? ['منصات عرض العقارات المناسبة لنوع النشاط'] : []),
    ...(input.sector === 'venues_events' ? ['أدلة القاعات والوجهات والفعاليات المحلية'] : []),
  ];
  const evidenceGaps = [
    ...(!hasContact ? ['رقم تواصل منشور غير متاح أو غير مكتمل'] : []),
    ...(!hasWebsite ? ['لم يُسجل رابط موقع رسمي مستقل'] : []),
    ...(officialWebsiteMentioned && !sourceReferences.some((source) => source.kind === 'official_website') ? ['الموقع الرسمي مذكور نصيًا لكن رابط URL غير محفوظ؛ يلزم استعادته والتحقق منه'] : []),
    ...(!hasMap ? [mapMentioned ? 'المصدر يذكر Google Maps لكن رابط صفحة المنشأة المباشر غير محفوظ' : 'لم يُسجل رابط صفحة خرائط خاصة بالمنشأة'] : []),
    ...(input.sector === 'accommodation' && !hasBooking ? [bookingMentioned ? 'منصة حجز مذكورة دون رابط صفحة المنشأة المباشر' : 'لم تُسجل صفحة حجز مباشرة على منصة إقامة'] : []),
    ...(input.status === 'candidate' ? ['المنشأة ما زالت مرشحة وتحتاج استكمال شروط التحقق قبل اعتمادها كعميل مؤكد'] : []),
  ];
  const observedServices = getObservedServices(input.sector, input.niche, input.allValues);
  const observedDigitalAssets = sourceReferences.map((source) =>
    source.url
      ? `${source.platform}: ${source.scope === 'entity_profile' ? 'صفحة منشأة مباشرة' : source.scope === 'category_directory' ? 'صفحة دليل تصنيفية' : source.scope === 'generic_search' ? 'بحث عام' : 'رابط غير مصنف'}`
      : `${source.platform}: مذكور في المصدر دون رابط مباشر محفوظ`,
  );
  if (officialWebsiteMentioned && !sourceReferences.some((source) => source.kind === 'official_website')) {
    observedDigitalAssets.push('الموقع الرسمي: مذكور نصيًا دون رابط مباشر محفوظ');
  }
  const systemsToDiscover = getSystemsToDiscover(input.sector);
  const opportunities = buildOpportunities({
    sector: input.sector,
    niche: input.niche,
    websitePresent: hasWebsite,
    mapPresent: hasMap,
    bookingPresent: hasBooking,
    socialPresent: hasSocial,
    hasContact,
    rating,
    notes: input.allValues.join(' '),
  });

  return {
    clientName: input.name,
    sector: input.sector,
    niche: input.niche,
    locality: input.locality,
    verificationStatus: input.status,
    sourceReferences,
    sourceNotes: input.sourceValues.join(' '),
    observedServices,
    observedDigitalAssets: [...new Set(observedDigitalAssets)],
    primaryEvidenceGap: evidenceGaps[0] ?? null,
    systemsToDiscover,
    missingSourcePlatforms,
    evidenceGaps,
    opportunities,
  };
}

function fromTsv(
  value: string,
  sector: GharbiaClientSector,
  indexes: { name: number; locality: number; niche: number; phone: number; mobile: number; rating: number; source: number; status: number },
): GharbiaClientOpportunityProfile[] {
  return parseTsv(value).slice(1).filter((row) => row[indexes.name]?.trim()).map((row) => createProfile({
    name: row[indexes.name] ?? '',
    sector,
    niche: row[indexes.niche] ?? 'غير محدد',
    locality: row[indexes.locality] ?? 'غير محدد',
    status: row[indexes.status] ?? 'unknown',
    phone: row[indexes.phone] ?? '',
    mobile: row[indexes.mobile] ?? '',
    rating: row[indexes.rating] ?? '',
    sourceValues: [row[indexes.source] ?? ''],
    allValues: row,
  }));
}

const accommodationProfiles = fromTsv(GHARBIA_HOSPITALITY_LEADS_TSV, 'accommodation', {
  name: 0, locality: 1, niche: 2, phone: 4, mobile: 5, rating: 9, source: 13, status: 14,
});
const travelProfiles = fromTsv(GHARBIA_TRAVEL_LEADS_TSV, 'travel', {
  name: 0, locality: 1, niche: 2, phone: 4, mobile: 5, rating: 9, source: 13, status: 14,
});
const venueProfiles = fromTsv(GHARBIA_VENUES_LEADS_TSV, 'venues_events', {
  name: 0, locality: 1, niche: 2, phone: 4, mobile: 5, rating: 9, source: 13, status: 14,
});

const realEstateProfiles = GHARBIA_REAL_ESTATE_LEADS_ROWS.slice(1).filter((row) => row[0]?.trim()).map((row) => createProfile({
  name: row[0] ?? '',
  sector: 'real_estate',
  niche: row[1] ?? 'غير محدد',
  locality: [row[3], row[4]].filter(Boolean).join(' / ') || 'غير محدد',
  status: row[9] ?? 'unknown',
  phone: row[5] ?? '',
  mobile: '',
  rating: row[7] ?? '',
  sourceValues: [row[10] ?? ''],
  allValues: row,
}));

export const GHARBIA_CLIENT_OPPORTUNITY_PROFILES: GharbiaClientOpportunityProfile[] = [
  ...accommodationProfiles,
  ...travelProfiles,
  ...realEstateProfiles,
  ...venueProfiles,
];

export function getGharbiaClientOpportunityProfiles(): GharbiaClientOpportunityProfile[] {
  return GHARBIA_CLIENT_OPPORTUNITY_PROFILES;
}
