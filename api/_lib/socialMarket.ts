/**
 * What the market already said, in its own words.
 *
 * Every entry below is one row of the owner's research workbook (the tabs احتياجات السوق and
 * الآلام والمشاكل), kept verbatim enough to quote and with the page it was read from. The content
 * generator is not allowed to invent a pain: a post either answers one of these, or it is a
 * different kind of post (a room, a proof, an offer) and says so.
 *
 * Two audiences, because the same workbook serves two different pages:
 *   guest - the hotel's own page, where the reader is deciding where to sleep. Only guest and both
 *           entries may be used there; an owner-facing complaint is not content for a guest.
 *   owner - AqarCode's page (or a sales conversation), where the reader runs the property.
 *
 * Nothing here is a price or a claim about a competitor. Prices live in the competitor records and
 * carry their own source URL; this file carries the market's words and the answer, nothing else.
 */

export type MarketAudience = 'guest' | 'owner' | 'both';
export type MarketKind = 'pain' | 'need';

export interface MarketEntry {
  key: string;
  kind: MarketKind;
  /** The one line a post is built around. */
  title: string;
  /** The market's own words, short enough to quote in a caption. */
  quote: string;
  /** The page the quote was read from. */
  source: string;
  audience: MarketAudience;
  /** What the offer does about it. This is the claim the post is allowed to make. */
  answer: string;
}

export const MARKET_PAINS: MarketEntry[] = [
  {
    key: 'commission',
    kind: 'pain',
    title: 'عمولة المنصات بتاخد 15-25% من كل حجز',
    quote: 'تخسر الفنادق المستقلة والشقق الفندقية ما بين 15% و25% من قيمة كل حجز يمر عبر Booking.com أو Expedia أو Airbnb',
    source: 'https://mohamed-hosni.com/ar/services/hotel-website-design-egypt',
    audience: 'owner',
    answer: 'موقع بحجز ودفع مباشر بعلامة المنشأة، وكل حجز مباشر بيوفر العمولة كاملة.',
  },
  {
    key: 'ota_cheaper',
    kind: 'pain',
    title: 'المنصة بتبيع أرخص من الفندق لنفسه',
    quote: 'كل الفنادق بتمنح موقع الحجز الإلكتروني خاصة بوكينج أسعار أرخص بكثير من الحجز عن طريق الفندق مباشرة',
    source:
      'https://www.shorouknews.com/news/view.aspx?cdate=18042026&id=21e09c64-6ccb-4027-a254-2f63f1e19662',
    audience: 'both',
    answer: 'سعر مباشر أوضح من المنصة، وميزة ياخدها الضيف لما يحجز منك مباشرة.',
  },
  {
    key: 'double_booking',
    kind: 'pain',
    title: 'الحجز المزدوج بين واتساب والمنصات والدفتر',
    quote: 'قد تصل الحجوزات عبر واتساب أو الاتصال أو من أكثر من موظف، ويمكن أن يؤكد شخصان الوحدة نفسها لعميلين',
    source: 'https://www.mawedar.com/prevent-double-booking-chalets',
    audience: 'owner',
    answer: 'تقويم واحد يمنع الحجز المزدوج ويقفل الليالي تلقائياً، ويشتغل مع Booking لو العميل عايز.',
  },
  {
    key: 'night_messages',
    kind: 'pain',
    title: 'رسايل بالليل محدش بيرد عليها',
    quote: 'الضيف اللي بيكلمك على واتساب أو إنستجرام عايز رد دلوقتي، والرد المتأخر بيخليه يحجز من منصة بعمولة',
    source: 'https://www.aref.ai/ar/industries/hotels',
    audience: 'both',
    answer: 'صفحة حجز شغالة 24 ساعة وتأكيد على واتساب، من غير ما حد يفضل صاحي.',
  },
  {
    key: 'checkout_repels',
    kind: 'pain',
    title: 'صفحة الحجز نفسها بتطرد الضيف',
    quote: '12 خانة، الصفحة بتقع، واضطريت أدخل الكارت تاني، وبعد 10 دقايق سيبت وحجزت من Booking في دقيقتين',
    source:
      'https://www.reddit.com/r/hotels/comments/1o7ojrp/why_is_booking_directly_through_hotel_websites_so/',
    audience: 'guest',
    answer: 'مسار حجز قصير على الموبايل، صفحة دفع واحدة، واختبار قبل التسليم.',
  },
  {
    key: 'price_trust',
    kind: 'pain',
    title: 'الضيف بيلاقي أرخص على بوكينج ويسأل ليه',
    quote: 'هو ليه بلاقي أسعار كويسة على موقع بوكينج واجي أتواصل مع الفندق نفسه الاقي أسعار أغلى؟',
    source:
      'https://www.reddit.com/r/Dahab/comments/1mrgb82/%D8%A7%D9%84%D9%81%D9%86%D8%A7%D8%AF%D9%82/',
    audience: 'guest',
    answer: 'سعر مباشر واضح، وصفحة بتشرح الميزة اللي بياخدها الضيف لو حجز مباشر.',
  },
  {
    key: 'local_trust',
    kind: 'pain',
    title: 'مفيش ثقة في أي موقع حجز مصري محلي',
    quote: 'مش عارف أي حاجة، ولو كان فيه كنت هبقى أقل ميلاً أثق فيه',
    source:
      'https://www.reddit.com/r/Egypt/comments/1auzix3/are_there_any_egyptian_websites_local_ones_not/',
    audience: 'guest',
    answer: 'موقع بعلامة المكان نفسه، فالضيف شايف الاسم اللي هو عارفه قدامه، مش ماركت بليس.',
  },
  {
    key: 'stripe_no_egypt',
    kind: 'pain',
    title: 'Stripe والبوابات الأجنبية مش بتدعم مصر',
    quote: 'بعض محركات الحجز بتشتغل مع Stripe اللي مش بيدعم مصر، فاسأل ازاي بيتربط ببوابة مصرية قبل ما تتعاقد',
    source: 'https://sharmsites.com/hotel-booking-engine-channel-manager/',
    audience: 'owner',
    answer: 'Paymob أو كاشير أو فوري من أول يوم، بالجنيه، بعربون ونسبة قابلة للتعديل.',
  },
  {
    key: 'tax_invoice',
    kind: 'pain',
    title: 'الفاتورة الضريبية بره النظام',
    quote: 'فواتير ضريبية متوافقة مع هيئة الضرائب المصرية',
    source: 'https://www.nazeel.app/',
    audience: 'owner',
    answer: 'تصدير فاتورة بالبنود والضريبة من لوحة التحكم بدل الشيت.',
  },
  {
    key: 'subscription_all_year',
    kind: 'pain',
    title: 'اشتراك شهري بيتدفع في الشهور اللي مفيش فيها حجوزات',
    quote: 'Most hotels pay three ways at once... Monthly subscription: Yes - every month, bookings or not',
    source: 'https://www.godirects.com/eg/pricing/',
    audience: 'owner',
    answer: 'دفعة واحدة على الموقع، ودعم شهري اختياري، فالعميل بيدفع لما بيشتغل.',
  },
  {
    key: 'operating_costs',
    kind: 'pain',
    title: 'تكاليف التشغيل بتاكل الزيادة',
    quote: 'ارتفاع تكاليف التشغيل بنسب تتراوح بين 15% و30% خلال 2026، وزيادة تكلفة الصيانة بنحو 25%',
    source: 'https://alborsaanews.com/2026/10/27/2001797',
    audience: 'owner',
    answer: 'سعر مرة واحدة، وتشغيل شبه صفر على مجاني، فالسعر مش بيتحول لاشتراك.',
  },
  {
    key: 'rejected_by_booking',
    kind: 'pain',
    title: 'منشأة موجودة ومش قادرة تبيع أونلاين',
    quote: 'عندي مشاكل كتير في قبول صفحتي على Booking.com، ومحتاج حد يعمل لي صفحة ويب',
    source:
      'https://www.reddit.com/r/Bookingcom/comments/1qgtn85/i_need_someone_who_understands_marketing_for/',
    audience: 'owner',
    answer: 'موقع مستقل بيبدأ يبيع من أول أسبوع، والمنصة تبقى قناة إضافية مش الأساس.',
  },
];

export const MARKET_NEEDS: MarketEntry[] = [
  {
    key: 'real_booking_payment',
    kind: 'need',
    title: 'موقع بحجز فعلي ودفع إلكتروني، مش صفحة تعريفية وزر واتساب',
    quote: 'منصة متكاملة لحجز وإدارة الإيجارات قصيرة المدى تشمل موقع حجز للعملاء ولوحة تحكم ونظام دفع',
    source: 'https://mostaql.com/project/1222532',
    audience: 'owner',
    answer: 'موقع كامل بمحرك حجز ودفع مباشر، مش قالب وزر واتساب.',
  },
  {
    key: 'owner_dashboard',
    kind: 'need',
    title: 'لوحة تحكم يدير منها صاحب المكان الأسعار والتوافر',
    quote: 'لوحة تحكم داخلية لإدارة العقارات وإدارة الأسعار والتوافر والحجوزات',
    source: 'https://mostaql.com/project/1222532',
    audience: 'owner',
    answer: 'لوحة تحكم بيدير منها الغرف والأسعار والتوافر بنفسه.',
  },
  {
    key: 'channel_manager',
    kind: 'need',
    title: 'ربط مع Booking وAirbnb لمنع الحجز المزدوج',
    quote: 'ربط الموقع مع نظام الحجز الخاص بالفندق (OPERA Cloud)',
    source: 'https://mostaql.com/project/1255840',
    audience: 'owner',
    answer: 'الموقع المباشر الأول، وربط القنوات بند منفصل لما يحتاجه، مش وعد في الباقة.',
  },
  {
    key: 'egyptian_gateway',
    kind: 'need',
    title: 'بوابة دفع مصرية (Paymob أو كاشير أو فوري)',
    quote: 'بعض محركات الحجز بتشتغل مع Stripe اللي مش بيدعم مصر',
    source: 'https://sharmsites.com/hotel-booking-engine-channel-manager/',
    audience: 'owner',
    answer: 'بوابة مصرية بالجنيه من أول يوم، بعربون ونسبة قابلة للتعديل.',
  },
  {
    key: 'arabic_first',
    kind: 'need',
    title: 'عربي أولاً مع إنجليزي، مش ترجمة',
    quote: 'واجهات بثلاث لغات مع دعم RTL وLTR',
    source: 'https://mostaql.com/project/1260556',
    audience: 'both',
    answer: 'عربي أولاً وإنجليزي جنبه، الاتنين مكتوبين مش مترجمين.',
  },
  {
    key: 'whatsapp_confirm',
    kind: 'need',
    title: 'تأكيد الحجز على واتساب',
    quote: 'إرسال تفاصيل الحجز وتأكيد الغرفة بالواتساب فورياً',
    source: 'https://www.aref.ai/ar/industries/hotels',
    audience: 'both',
    answer: 'تأكيد وتفاصيل الحجز على واتساب فوراً، والضيف بيكمل من التليفون.',
  },
  {
    key: 'fast_delivery',
    kind: 'need',
    title: 'تسليم سريع: أسبوعين لشهر',
    quote: 'الإعداد حوالي أسبوعين، و21 يوم عمل، و30 يوماً في مشروع على مستقل',
    source: 'https://sita-eg.com/uno-booking-engine/',
    audience: 'owner',
    answer: 'تسليم في 10-14 يوم بمخرج جاهز، مش مشروع من الصفر.',
  },
  {
    key: 'eta_invoice',
    kind: 'need',
    title: 'فاتورة ضريبية متوافقة مع منظومة الفاتورة الإلكترونية',
    quote: 'فواتير ضريبية متوافقة مع هيئة الضرائب المصرية',
    source: 'https://www.nazeel.app/',
    audience: 'owner',
    answer: 'فاتورة بالبنود والضريبة من لوحة التحكم.',
  },
  {
    key: 'site_performance',
    kind: 'need',
    title: 'موقع سريع وبيستحمل الموسم',
    quote: 'سرعة 0.8 ثانية مقابل 4.5-7.5 ثانية للمواقع التقليدية',
    source: 'https://d-eclare.com/services/hotel-website',
    audience: 'both',
    answer: 'تقرير Lighthouse قبل التسليم، مش وعد في العرض.',
  },
  {
    key: 'code_ownership',
    kind: 'need',
    title: 'ملكية الكود وعدم الارتباط باشتراك للأبد',
    quote: 'نظام مخصص مملوك للعميل، وملكية كاملة 100% للكود وقاعدة البيانات',
    source: 'https://mostaql.com/project/1222532',
    audience: 'owner',
    answer: 'الكود ملكه، والدعم اختياري مش شرط للاستمرار.',
  },
  {
    key: 'deposit_guarantee',
    kind: 'need',
    title: 'ضمان دفع للضيف عشان يبعت عربون بدل ما يخاف من تحويل',
    quote: 'دفع مضمون أونلاين وعربون مسترد',
    source:
      'https://www.reddit.com/r/Egypt/comments/1auzix3/are_there_any_egyptian_websites_local_ones_not/',
    audience: 'guest',
    answer: 'عربون مضمون على صفحة الحجز، والضيف شايف اللي بيدفعه قدامه.',
  },
  {
    key: 'few_step_booking',
    kind: 'need',
    title: 'صفحة حجز بخطوات قليلة على الموبايل',
    quote: 'بعد 10 دقايق سيبت وحجزت من Booking في دقيقتين',
    source:
      'https://www.reddit.com/r/hotels/comments/1o7ojrp/why_is_booking_directly_through_hotel_websites_so/',
    audience: 'guest',
    answer: 'خطوات أقل، وصفحة واحدة للدفع، ومختبرة على الموبايل.',
  },
  {
    key: 'support_in_arabic',
    kind: 'need',
    title: 'حد يجاوب ويدير النظام بعد التسليم بالعربي',
    quote: 'وضوح في التعاقد، وضمان سنة، و90 يوم دعم',
    source: 'https://www.aref.ai/ar/industries/hotels',
    audience: 'owner',
    answer: 'دعم بالعربي على واتساب، وأول 30 يوم بنمشيها معاه.',
  },
];

export const MARKET_ENTRIES: MarketEntry[] = [...MARKET_PAINS, ...MARKET_NEEDS];

const BY_KEY = new Map(MARKET_ENTRIES.map((entry) => [entry.key, entry]));

export function marketEntry(key: string | null | undefined): MarketEntry | null {
  if (!key) return null;
  return BY_KEY.get(key) ?? null;
}

/**
 * The entries a page of this audience may use. A guest-facing page never quotes an owner's
 * complaint about subscriptions; an owner-facing page may use anything.
 */
export function entriesForAudience(audience: 'guest' | 'owner'): MarketEntry[] {
  if (audience === 'owner') return MARKET_ENTRIES;
  return MARKET_ENTRIES.filter((entry) => entry.audience === 'guest' || entry.audience === 'both');
}

/** True when this entry is content for that audience. Used to refuse a hand-edited pillar. */
export function entryFitsAudience(entry: MarketEntry, audience: 'guest' | 'owner'): boolean {
  if (audience === 'owner') return true;
  return entry.audience === 'guest' || entry.audience === 'both';
}
