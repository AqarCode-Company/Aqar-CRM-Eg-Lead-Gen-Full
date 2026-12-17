-- One-time seed from the delivery kit export c8ac5ce07bf5ce51.
-- Kit price_low is a floor, not a substitute for a missing published price.
create table crm.website_pricing_addons (
  id text primary key,
  name_en text not null check (char_length(btrim(name_en)) between 1 and 120),
  name_ar text not null check (char_length(btrim(name_ar)) between 1 and 120),
  unit text not null check (unit in ('per_project','per_page','per_year','per_integration','per_month','per_session','per_hour')),
  floor_egp integer check (floor_egp between 1 and 100000000),
  high_egp integer check (high_egp between 1 and 100000000),
  price_egp integer check (price_egp between 1 and 100000000 and (floor_egp is null or price_egp >= floor_egp)),
  includes_en text[] not null check (cardinality(includes_en) <= 20),
  includes_ar text[] not null check (cardinality(includes_ar) <= 20),
  version integer not null default 1 check (version > 0)
);
create table crm.website_pricing_addon_history (
  addon_id text not null references crm.website_pricing_addons(id),
  version integer not null check (version > 1),
  actor_uid text not null,
  actor_email text,
  changed_at timestamptz not null default clock_timestamp(),
  before_values jsonb not null,
  after_values jsonb not null,
  primary key (addon_id, version)
);
insert into crm.website_pricing_addons
  (id, name_en, name_ar, unit, floor_egp, high_egp, price_egp, includes_en, includes_ar)
values
  ('addon:animation', 'Animation and motion', 'أنيميشن وحركة على الموقع', 'per_project', 3500, 7000, 5000, array[]::text[], array['حركة دخول للسكاشن عند التمرير، وانتقالات بين الصفحات', 'تفاعل على الأزرار والكروت (hover وfocus) موحّد على كل الموقع', 'شريط أرقام أو عدّاد متحرك لو في الصفحة أرقام', 'احترام prefers-reduced-motion، وحركة مش بتأخر ظهور المحتوى']::text[]),
  ('addon:branding', 'Brand and visual identity (light)', 'هوية بصرية خفيفة', 'per_project', 12000, 24000, 15000, array[]::text[], array['لوجو: ٣ اتجاهات، واتجاه واحد يتنفّذ بملفات مفتوحة (SVG وPNG وملف المصدر)', 'نظام ألوان (٣ ألوان + محايدين) وخطين بترخيص تجاري', 'دليل هوية مختصر ٦–٨ صفحات: الاستخدام الصح والغلط، المسافات، أمثلة تطبيق', 'تطبيق الهوية على الموقع نفسه (ستايل جاهز للمطوّر)']::text[]),
  ('addon:copywriting', 'Copywriting', 'كتابة المحتوى', 'per_page', 400, 800, 600, array[]::text[], array['نص كل صفحة مبني على هيكل الصفحة (عنوان، مقدمة، سكاشن، دعوة لإجراء)', 'مقابلة نص ساعة مع العميل أو نموذج أسئلة، ونص أول للمراجعة', 'جولة تعديل واحدة على النص لكل صفحة', 'تسليم النص في ملف منفصل قبل التصميم النهائي']::text[]),
  ('addon:extra-page', 'Extra page', 'صفحة زيادة', 'per_page', 900, 1800, 1200, array[]::text[], array['صفحة كاملة على نفس نظام التصميم (مش تصميم جديد)', 'نص من العميل أو من إضافة الكتابة', 'ربطها في القائمة والفوتر والـsitemap']::text[]),
  ('addon:geo', 'GEO — appearing in AI answers', 'الظهور في إجابات الذكاء الاصطناعي (GEO)', 'per_project', 5000, 12000, 8000, array[]::text[], array['خط أساس مكتوب: بنسأل ٥ مساعدين (ChatGPT، Gemini، Perplexity، Copilot، Claude) ٢٠ سؤال حقيقي من أسئلة العميل، ونسجّل مين بيتذكر ومين لأ', 'بناء صفحات أسئلة/أجوبة بصيغة قابلة للاقتباس — سؤال واضح وجواب قصير ومصدر', 'بيانات منظمة: LocalBusiness وFAQPage وOffer، وتعريف الكيان (اسم، عنوان، خدمة، أسعار) بشكل موحّد', 'قرار robots صريح: بنسمح لزواحف المساعدين (GPTBot، OAI-SearchBot، ClaudeBot، PerplexityBot) — أو نمنعهم، والقرار بيتكتب', 'ملف llms.txt — مقترح مفتوح مش معيار معتمد، وبنقولها للعميل كده', 'توحيد الاسم والعنوان والرقم في كل مكان: الموقع، ملف نشاط جوجل، الدلائل، السوشيال', 'قياس تاني بعد ٦ أسابيع، وتقرير قبل/بعد بنفس الـ٢٠ سؤال']::text[]),
  ('addon:hosting-domain', 'Hosting and domain (managed)', 'استضافة ودومين بإدارة', 'per_year', 3500, 6000, 3900, array[]::text[], array['دومين .com باسم العميل، والتجديد متابع', 'استضافة مناسبة للتير: مشتركة للتير الأول، وسيرفر تطبيقات أو VPS للتاني والتالت', 'شهادة SSL وتجديدها أوتوماتيك', 'إيميل احترافي واحد على الدومين (اختياري)', 'نقل الموقع لو غيّر الاستضافة، مرة في السنة']::text[]),
  ('addon:integrations', 'Third-party integrations', 'ربط مع أنظمة خارجية', 'per_integration', 3000, 8000, 5000, array[]::text[], array['قراءة الـAPI الرسمي للطرف التاني وتوثيق اللي محتاجينه منه', 'ربط فعلي + مفاتيح في متغيرات بيئة + اختبار على بيئة تجربة', 'معالجة الأخطاء: لو الطرف التاني وقع، الموقع بيكمّل إزاي', 'مستند صفحة واحدة: الربط بيعمل إيه، وإيه اللي محتاج من العميل']::text[]),
  ('addon:maintenance', 'Maintenance and support retainer', 'صيانة ودعم شهري', 'per_month', 490, 1500, 750, array[]::text[], array['نسخة احتياطية شهرية بتتجرب إنها بترجع فعلًا', 'تحديثات أمنية للتبعيات، ومتابعة تنبيهات الأخطاء', 'تجديد الدومين والاستضافة قبل الميعاد', 'ساعتين شغل تعديلات صغيرة في الشهر (نص أو صورة أو رقم)', 'تقرير شهري صفحة واحدة: الزيارات، الطلبات أو الفورمات، وأي حاجة واقفة']::text[]),
  ('addon:multilang', 'Second language', 'لغة تانية (إنجليزي عادةً)', 'per_project', 4000, 6000, 5000, array[]::text[], array['نسخة إنجليزية كاملة لكل الصفحات، مش ترجمة آلية', 'تبديل لغة ظاهر في كل الصفحات وبيتحفظ في الرابط', 'خطوط إنجليزية مناسبة، ومراجعة الاتجاهين (RTL وLTR)', 'بيانات منظمة (hreflang) عشان جوجل يفهم النسختين']::text[]),
  ('addon:photography', 'Product and content photography', 'تصوير منتجات ومحتوى بصري', 'per_session', 4000, 10000, 4000, array[]::text[], array['جلسة ٣٠ صورة معدّلة (الحد الأدنى)، أو ١٠٠ صورة للسعر الأعلى', 'تصوير على خلفية بيضا للمنتجات، وصور أجواء لو المكان', 'تعديل أساسي: قص، ألوان، إزالة عيوب واضحة', 'ملفات بجودة الويب + ملفات أعلى جودة للسوشيال']::text[]),
  ('addon:seo-monthly', 'Monthly SEO retainer', 'سيو شهري (اشتراك)', 'per_month', 2900, 9900, 5900, array[]::text[], array['٣ مستويات اشتراك شهري، بحد أدنى ٣ شهور.', '٦ أو ١٤ أو ٢٤ ساعة شغل شهريًا، وسجل ساعات بيتسلّم مع التقرير', 'تقرير شهري: Search Console، الكلمات اللي اتحركت، الصفحات اللي كسبت وخسرت، اللي اتصلح، وخطة الشهر الجاي', 'الحسابات كلها باسم العميل: Search Console، Analytics، ملف نشاط جوجل', 'مفيش وعد بترتيب ولا زيارات ولا مبيعات — جوجل نفسها بتقول مفيش حد يقدر يضمن المركز الأول', 'زيادة عن الساعات بتتسعّر بالساعة، بموافقة مكتوبة قبل الشغل']::text[]),
  ('addon:seo-onpage', 'On-page SEO at build time', 'سيو تقني على الموقع عند البناء', 'per_project', 3000, 6000, 4000, array[]::text[], array['بحث كلمات مفتاحية للصفحات (١٠–١٥ كلمة) وتوزيعها على الصفحات', 'عنوان ووصف وH1 لكل صفحة، وبيانات منظمة للمحتوى اللي يستاهل', 'سرعة ومؤشرات Core Web Vitals، وتحسين الصور والخطوط', 'Search Console وGA4 متركّبين ومتأكد إنهم بيسجلوا', 'ملف واحد فيه الكلمات والصفحات وخطة أول ٣ شهور — للعميل أو لوكالة سيو']::text[]),
  ('addon:social-monthly', 'Monthly social media management', 'إدارة سوشيال ميديا شهرية', 'per_month', 8000, 25000, 15000, array[]::text[], array['٣ مستويات اشتراك شهري، بحد أدنى ٣ شهور.', 'ميزانية الإعلانات مش داخلة في السعر في التلات مستويات. بتدفعها للفيسبوك أو إنستجرام من حسابك، وإحنا بندير الحملة بس', 'التصميم والنشر والرد والتقرير شغلنا. التصوير جلسة واحدة في «نمو» وجلستين في «كامل»، ولو محتاج أكتر بيتحسب جلسة إضافية', 'المونتاج: الريلز اللي بنعملها إحنا، ولو المستوى بيطلب أكتر من قدرة الفريق بيتعمل بمونتير متعاقد عليه وبيتكتب في التقرير', 'الأكاونت والحسابات باسمك: بيدج فيسبوك، إنستجرام، بزنس مانجر. إحنا بنشتغل من غير ما نبقى مالكين أي حساب', 'تقرير شهري: اللي اتنشر، اللي اشتغل، اللي الناس ردت عليه، والأرقام من إنستجرام وفيسبوك نفسهم']::text[]);
