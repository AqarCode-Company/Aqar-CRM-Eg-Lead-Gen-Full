-- This catalogue is global to the AqarCode marketing site, not workspace data.
-- Only the dedicated admin handlers can write it; the generic collection API does not expose it.
create table crm.website_pricing_plans (
  id text primary key check (id in ('design', 'start', 'dashboard', 'store')),
  name_en text not null check (char_length(btrim(name_en)) between 1 and 120),
  name_ar text not null check (char_length(btrim(name_ar)) between 1 and 120),
  price_egp integer not null check (price_egp between 1 and 100000000),
  delivery_days integer not null check (delivery_days between 1 and 365),
  includes_en text[] not null check (cardinality(includes_en) between 1 and 12),
  includes_ar text[] not null check (cardinality(includes_ar) between 1 and 12),
  version integer not null default 1 check (version > 0)
);

create table crm.website_pricing_history (
  plan_id text not null references crm.website_pricing_plans(id),
  version integer not null check (version > 1),
  actor_uid text not null,
  actor_email text,
  changed_at timestamptz not null default clock_timestamp(),
  before_values jsonb not null,
  after_values jsonb not null,
  primary key (plan_id, version)
);

-- One-time seed: both language versions of all four live pages on 2026-12-17.
-- Keep the current public EGP amount and business-day estimate unchanged.
insert into crm.website_pricing_plans
  (id, name_en, name_ar, price_egp, delivery_days, includes_en, includes_ar)
values
  ('design', 'Design only', 'تصميم بس — من غير بناء', 8500, 10, array['Five to six pages designed: home, about, services, work, contact, and one more if you need it', 'A mobile layout for every page', 'A design system: colours, type, spacing and a reusable component library', 'The source design file (Figma), ready to hand to any developer', 'A handover document: sizes, fonts, button states and how each component behaves', 'Two rounds of design revisions'], array['تصميم ٥ لـ٦ صفحات: الرئيسية، من نحن، الخدمات، الأعمال، تواصل، وصفحة زيادة لو محتاجة', 'نسخة موبايل لكل صفحة', 'نظام تصميم: ألوان، خطوط، مسافات، ومكتبة مكوّنات قابلة لإعادة الاستخدام', 'ملف التصميم المصدر (Figma) قابل للتسليم لأي مطوّر', 'مستند تسليم: مقاسات، خطوط، حالات الأزرار، وسلوك المكوّنات', 'جولتين تعديل على التصميم']),
  ('start', 'Starter site', 'موقع بداية', 12900, 14, array['Five to six pages: home, about, services, work, testimonials or FAQ, contact', 'A custom design built on a component system, not a ready-made template', 'Arabic right-to-left throughout, with the English version as an addition', 'A WhatsApp button and a contact form that lands in your inbox or a sheet', 'Basic SEO: titles and descriptions per page, sitemap, robots, OG, Search Console', 'Analytics: GA4 or an alternative, with one event per important action', 'Speed: the page under 2.5 seconds on 4G, with images in modern formats', 'Two rounds of design revisions and one on the final copy', 'Code handed over in a repository in your name, plus 30 days of bug support'], array['٥ لـ٦ صفحات: الرئيسية، من نحن، الخدمات، الأعمال، آراء أو أسئلة، تواصل', 'تصميم مخصص مبني على نظام مكوّنات، مش قالب جاهز', 'عربي RTL بالكامل، والنسخة الإنجليزية إضافة', 'زر واتساب ونموذج تواصل يوصل على إيميل أو شيت', 'سيو أساسي: عناوين ووصف لكل صفحة، sitemap، robots، OG، ربط Search Console', 'تحليلات: GA4 أو بديل، وحدث واحد لكل إجراء مهم (ضغط واتساب، إرسال فورم)', 'سرعة: الصفحة تحت ٢.٥ ثانية على ٤G، وصور محسّنة بصيغ حديثة', 'جولتين تعديل على التصميم، وجولة على النص النهائي', 'تسليم الكود على مستودع باسم العميل + ٣٠ يوم دعم للأخطاء']),
  ('dashboard', 'Site with admin dashboard', 'موقع بلوحة تحكم', 34000, 28, array['Eight to ten public pages', 'A dashboard: sign-in, content management for text and images, and the project''s main records', 'A database with a written schema and migrations kept in the repository', 'Up to three user roles, with access rules written and tested on every table', 'File and image upload with size and type limits', 'Basic SEO, analytics and a daily backup', 'Staging and production, with the environment variables documented in the README', 'Two rounds of design revisions and one on behaviour after testing', 'Code plus a runbook: how to deploy, how to roll back, who holds which role', '60 days of bug support after handover'], array['٨ لـ١٠ صفحات للواجهة العامة', 'لوحة تحكم: دخول، إدارة المحتوى (نصوص وصور)، وإدارة الكيانات الأساسية في المشروع', 'داتابيز بمخطط مكتوب وmigrations محفوظة في المستودع', '٣ أدوار مستخدمين كحد أقصى، وكل جدول عليه قواعد وصول (RLS) مكتوبة ومختبرة', 'رفع ملفات وصور مع حدود حجم ونوع', 'سيو أساسي + تحليلات + نسخ احتياطي يومي', 'بيئات: تجربة وإنتاج، ومتغيرات بيئة موثقة في README', 'جولتين تعديل على التصميم، وجولة على السلوك بعد التجربة', 'تسليم الكود + مستند تشغيل (إزاي تنشر، إزاي ترجع نسخة، مين الأدوار)', '٦٠ يوم دعم للأخطاء بعد التسليم']),
  ('store', 'Store with payments and accounts', 'متجر بحسابات ودفع', 72000, 45, array['A full store: catalogue, cart, checkout, orders, customer accounts', 'One Egyptian payment gateway (Paymob or Fawry), wired with a verified webhook', 'Customer accounts: sign-up, sign-in, password reset, my orders', 'Admin: products, stock, orders, coupons, shipping', 'Notifications: an order confirmation email and an optional WhatsApp message', 'Store SEO: product structured data, sitemap, category pages', 'Access rules on every table, tested with two customers who cannot see each other''s data', 'Staging and production, with payment keys in a secret store rather than the code', 'Code, a runbook, and an hour of admin training', '90 days of bug support after handover'], array['متجر كامل: كتالوج، سلة، دفع، طلبات، حسابات عملاء', 'بوابة دفع مصرية واحدة (بيموب أو فوري) مربوطة بالكامل مع webhook موثّق', 'حسابات عملاء: تسجيل، دخول، استعادة كلمة سر، طلباتي', 'إدارة: منتجات، مخزون، طلبات، كوبونات، شحن', 'إشعارات: إيميل تأكيد الطلب ورسالة واتساب اختيارية', 'سيو متجر: بيانات منظمة للمنتجات، sitemap، صفحات تصنيف', 'قواعد وصول (RLS) على كل جدول، واختبار بعميلين إن كل واحد مش شايف داتا التاني', 'بيئات تجربة وإنتاج، ومفاتيح الدفع في بيئة آمنة مش في الكود', 'تسليم الكود + مستند تشغيل + تدريب ساعة على الإدارة', '٩٠ يوم دعم للأخطاء بعد التسليم']);
