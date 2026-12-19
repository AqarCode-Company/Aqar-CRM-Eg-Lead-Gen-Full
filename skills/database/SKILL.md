# الداتابيز (Database)

المسؤول عن الجداول والعلاقات وسياسات الوصول والـmigrations والنسخ الاحتياطي. الملف ده هو محتوى المهارة اللي التطبيق بيعرض مسارها، فمفيش حاجة فيه غير اللي في الكيت.

المسار: `skills/database/SKILL.md`

ينطبق على: نكست + سوبابيز · نكست + سوبابيز + بيموب.

## المسؤول عنه

- مخطط الجداول والعلاقات والمفاتيح
- سياسات RLS وقواعد الوصول لكل جدول
- الـmigrations والـseed
- الفهارس والاستعلامات البطيئة
- النسخ الاحتياطي وتجربة الاسترجاع

## مش مسؤول عنه

- شكل الـAPI (تخصص backend)
- الواجهة (تخصص frontend)
- إعداد السيرفر والاستضافة (تخصص devops)

## القواعد

- RLS مفعّلة على كل جدول، وسياسة لكل إجراء، وWITH CHECK على الإدخال والتعديل
- ممنوع مفتاح service_role في أي كود بيوصل للمتصفح أو اللوج
- اختبار إجباري بمستخدمين اتنين: كل واحد بيحاول يقرا ويكتب داتا التاني، وكل المحاولات بتفشل
- كل migration قابلة للتراجع، ومفيش تعديل مباشر على قاعدة الإنتاج
- فهرس لكل مفتاح أجنبي بيتفلتر بيه، وقيود unique على مفاتيح العمل
- نسخة احتياطية واحدة على الأقل متجرّبة باسترجاع فعلي على بيئة تجربة

## التسليم

التخصص ده مبيتسلّمش غير بالحاجات دي معاه:

- ملفات الـmigrations بالترتيب
- جدول السياسات: الجدول · الإجراء · من ينفّذه
- نتيجة اختبار المستخدمين الاتنين

## الأخطاء المعروفة (5)

كل خطأ هنا ليه حاجز بيتنفّذ، مش نصيحة: البرومبت بيدخل الحاجز ده على الأداة قبل ما تبدأ، والمراجعة بتقيسه بعد الشغل. الخطأ اللي مش مكتوب هنا مش مسموح يتكرر.

### 1. RLS مقفولة أو مفتوحة للكل

- **الخطورة:** risk
- **مصدره:** لوفابل
- **العَرَض:** أي حد عنده الرابط يقدر يقرا داتا مستخدمين تانيين، أو يشوف كل الصفوف وهو مش مسجّل دخول.
- **السبب:** المتصفح بيكلم الداتابيز مباشرة بمفتاح عام، فقواعد RLS هي الحاجز الوحيد. أكتر سبب متكرر في تحليل ٢٦٤ بلاغ: قواعد الوصول متقفلة أو مفتوحة للكل. والجداول اللي بتتعمل بـSQL أو migrations لازم RLS يتفتح عليها صريح.
- **الإصلاح:** لكل جدول: enable row level security، وقاعدة لكل عملية على حدة، وWITH CHECK في insert وupdate. وممنوع using (true) على anon. والصلاحيات في عمود أو جدول مش في user_metadata (المستخدم بيقدر يعدّله).
- **الحاجز:** `For every table, enable row level security and write one policy per action with WITH CHECK on insert and update; never use `using (true)` for anon, and never base access on user_metadata.`
- **المصادر:** https://supabase.com/docs/guides/database/postgres/row-level-security · https://tusharbhendarkar.com/blog/lovable-supabase-integration

### 2. RLS اتفتحت من غير قواعد: كل حاجة بتقف

- **الخطورة:** blocker
- **مصدره:** لوفابل
- **العَرَض:** بعد ما تشغّل RLS، التطبيق بيسيب يحمّل أي داتا، أو القوايم فاضية.
- **السبب:** RLS من غير أي policy معناها منع كل الوصول عبر الـAPI، بما فيهم المستخدم المسجّل.
- **الإصلاح:** اكتب القواعد اللي التطبيق محتاجها فعلًا لكل عملية. ولو محتاج تشخيص، اختبر بـservice role في السيرفر مش في المتصفح.
- **الحاجز:** `Never enable row level security without the policies the app needs in the same change; if data stops loading after enabling it, fix the policies instead of disabling RLS.`
- **المصادر:** https://supabase.github.io/splinter/0008_rls_enabled_no_policy/ · https://supabase.com/docs/guides/database/postgres/row-level-security

### 3. تعارض قواعد: 42P17 infinite recursion

- **الخطورة:** waste
- **مصدره:** لوفابل
- **العَرَض:** كل استعلام بيرجّع خطأ 42P17، خصوصًا في فيتشرز المشاركة بين المستخدمين.
- **السبب:** قاعدتين على جدولين بيقروا من بعض، فالتحقق بيلف على نفسه. شائع في جداول العضويات والمشاركة.
- **الإصلاح:** انقل الفحص لدالة helper في schema خاص (private) بـsecurity definer، والقاعدة تنادي الدالة بدل ما تقرا الجدول التاني.
- **الحاجز:** `If two policies read each other's table, move the check into a helper function in a private schema instead of writing a policy that queries the other table.`
- **المصادر:** https://supabase.com/docs/guides/database/postgres/row-level-security · https://www.guardlayer.io/blog/supabase-rls-infinite-recursion

### 4. حاجات بتعدّي RLS خالص

- **الخطورة:** risk
- **مصدره:** لوفابل
- **العَرَض:** القواعد متظبطة والبيانات برضه مكشوفة، أو ملفات مرفوعة أي حد يقدر ينزّلها.
- **السبب:** المفتاح السري (service_role) بيتخطى كل القواعد. ودوال SECURITY DEFINER وviews بتشتغل بصلاحية صاحبها. والتخزين ليه قواعده الخاصة على storage.objects.
- **الإصلاح:** المفتاح السري في edge functions بس، ومعاه فحص صلاحيات مكتوب بإيدك. الـviews بـsecurity_invoker = true. وقواعد منفصلة على storage.objects لكل bucket.
- **الحاجز:** `Never use the secret/service_role key in client code, and treat SECURITY DEFINER functions, views and storage buckets as their own access surface that needs its own rules.`
- **المصادر:** https://supabase.com/docs/guides/database/postgres/row-level-security

### 5. جدول جديد بيرجّع 42501

- **الخطورة:** blocker
- **مصدره:** لوفابل
- **العَرَض:** جدول جديد شغّال والقواعد صح، وبرضه «permission denied for table».
- **السبب:** Supabase أعلنتها breaking change: الجداول الجديدة في schema الـpublic مبقتش تتعرض للـData API تلقائيًا، ولازم grant صريح قبل ما الـAPI تشوفها. اختيار «متعرضش الجداول تلقائيًا» بقى الافتراضي في المشاريع الجديدة من ٣٠ مايو ٢٠٢٦، والتطبيق على المشاريع القائمة بيتم على مراحل — فالتاريخ بيختلف من مشروع لمشروع. الـRLS مالوش علاقة: grant طبقة تانية خالص.
- **الإصلاح:** اعمل grant صريح للدور المطلوب على الجدول الجديد، وبعدها اتأكد من RLS. رسالة 42501 بتيجي ومعاها hint فيه الـGRANT المطلوب بالحرف — ابدأ منه. ولو ظهر 42501، أول حاجة تشوفها الـgrant مش القاعدة.
- **الحاجز:** `After creating a table, grant access to the roles that need it explicitly, then check RLS; a 42501 error means a missing grant, not a wrong policy.`
- **المصادر:** https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically · https://tusharbhendarkar.com/blog/lovable-supabase-integration
