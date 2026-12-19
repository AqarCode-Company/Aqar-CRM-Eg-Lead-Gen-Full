# التشغيل والنشر (DevOps)

المسؤول عن الأسرار، وخط البناء والنشر والتراجع، والاستضافة والدومين، والمراقبة، وحدود المنصات وتكلفتها. الملف ده هو محتوى المهارة اللي التطبيق بيعرض مسارها، فمفيش حاجة فيه غير اللي في الكيت.

المسار: `skills/devops/SKILL.md`

ينطبق على: أسترو + تايلويند، موقع ستاتيك · نكست + سوبابيز · نكست + سوبابيز + بيموب.

## المسؤول عنه

- متغيرات البيئة وإدارة الأسرار
- خط البناء والنشر والتراجع
- الاستضافة والدومين وDNS والشهادات
- المراقبة وتتبّع الأخطاء والتنبيهات
- الكوتا والتكلفة وحدود المنصات

## مش مسؤول عنه

- منطق التطبيق (backend/frontend)
- مخطط الداتابيز (database)
- قرارات المنتج والتسعير

## القواعد

- الأسرار في متغيرات بيئة أو مخزن أسرار بس — ممنوع في الكود أو الريبو
- بيئة تجربة منفصلة عن الإنتاج ببيانات منفصلة
- كل نشر قابل للتراجع بخطوة واحدة
- فحص صحة (health check) وتتبّع أخطاء شغّال من أول يوم
- حدود المنصة (كوتا، حدود مجانية، عدد النسخ) معروفة ومكتوبة قبل الإطلاق
- النسخ الاحتياطي مجرّب باسترجاع، مش بس متظبط

## التسليم

التخصص ده مبيتسلّمش غير بالحاجات دي معاه:

- قايمة المتغيرات وأماكنها (من غير قيم)
- خطوات النشر والتراجع
- لقطة من المراقبة وهي شغالة

## الأخطاء المعروفة (30)

كل خطأ هنا ليه حاجز بيتنفّذ، مش نصيحة: البرومبت بيدخل الحاجز ده على الأداة قبل ما تبدأ، والمراجعة بتقيسه بعد الشغل. الخطأ اللي مش مكتوب هنا مش مسموح يتكرر.

### 1. حدود Starter Tier بتكسر الفيتشر بعد ما تبنيه

- **الخطورة:** blocker
- **مصدره:** جوجل إيه آي ستوديو — وضع البناء
- **العَرَض:** كل حاجة تمام في المعاينة، وأول ما تنشر تلاقي: مش قادر تعمل دومين، أو ترفع ملفات، أو تسجّل دخول برقم موبايل، أو تزوّد نسخة تانية.
- **السبب:** جوجل بتدير مشروع Starter Tier بحدود ثابتة: ١٠ تطبيقات منشورة، نسخة Cloud Run واحدة وبتنزل لصفر، نطاق .ai.studio بس، مفيش Firebase Storage ولا Secret Manager، ممنوع تعديل IAM أو إنشاء service accounts (فاستدعاءات Firebase Admin SDK اللي محتاجة IAM مش بتشتغل)، والمصادقة Google والبريد وكلمة السر وanonymous بس — مفيش SMS ولا SAML.
- **الإصلاح:** قرّر الحدود دي قبل ما تبدأ: قول للأداة إنها تبنى جوّاها. لو العميل محتاج دومين أو رفع ملفات أو دخول بالموبايل، لازم ترقية لمشروع Google Cloud مدفوع — ودي خطوة تتعمل من الأول مش في الآخر.
- **الحاجز:** `Assume the Starter Tier limits and say so before building: one Cloud Run instance that scales to zero, .ai.studio subdomain only, no Firebase Storage, no Secret Manager, no IAM changes, and Firebase Auth limited to Google, email/password and anonymous. Do not design any flow that needs phone sign-in, SAML, IAM roles or the Admin SDK.`
- **المصادر:** https://ai.google.dev/gemini-api/docs/aistudio-build-mode · https://docs.cloud.google.com/run/docs/about-instance-autoscaling

### 2. نسخة واحدة بتنزل لصفر: الحالة بتضيع

- **الخطورة:** risk
- **مصدره:** جوجل إيه آي ستوديو — وضع البناء
- **العَرَض:** أول فتح بعد فترة سكون بطيء، أو مستخدمين بيفقدوا حالة، أو شات/تحديث لحظي بيتقطع.
- **السبب:** الخدمة بتشتغل بنسخة واحدة كحد أقصى وبتنزل لصفر لما مفيش استخدام. أي حالة في الذاكرة أو مهمة طويلة في الخلفية بتضيع مع النسخة.
- **الإصلاح:** أي حالة تتخزن في Firestore أو الداتابيز. مفيش cron جوّه التطبيق، مفيش مهمة طويلة، مفيش اعتماد على ذاكرة السيرفر.
- **الحاجز:** `Design for one instance that scales to zero: no in-memory session state, no long-running background jobs, no scheduler inside the app. All state goes in Firestore.`
- **المصادر:** https://ai.google.dev/gemini-api/docs/aistudio-build-mode · https://docs.cloud.google.com/run/docs/about-instance-autoscaling

### 3. المفتاح بيسيب AI Studio معاك

- **الخطورة:** risk
- **مصدره:** جوجل إيه آي ستوديو — وضع البناء
- **العَرَض:** التطبيق شغال في AI Studio، وأول ما تنزّله ZIP أو تحطه على استضافة تانية بيفشل، أو تحط المفتاح في الواجهة عشان يشتغل.
- **السبب:** AI Studio بيحط GEMINI_API_KEY تلقائيًا في بيئة السيرفر. برّه AI Studio مفيش حد بيحطها. وعلى Cloud Run المفتاح بيستخدم لكل مستخدمي التطبيق.
- **الإصلاح:** أي استدعاء لـGemini يبقى server-side، والمفتاح من process.env.GEMINI_API_KEY. عند التصدير، حط المتغير في الاستضافة. ومتحطش المفتاح في كود الواجهة أبدًا.
- **الحاجز:** `Keep every Gemini call server-side and read the key from process.env.GEMINI_API_KEY; never inline a key into client code, and list every environment variable the exported app needs.`
- **المصادر:** https://ai.google.dev/gemini-api/docs/aistudio-build-mode

### 4. الرابط المشترك بيرجّع 403

- **الخطورة:** waste
- **مصدره:** جوجل إيه آي ستوديو — وضع البناء
- **العَرَض:** المستخدم بيفتح الرابط المشترك فيطلع Access Restricted.
- **السبب:** التوثيق بيقول سببين: إضافة خصوصية في متصفح المستخدم بتحجب التطبيق، أو فيه مشاكل build في الكود الحالي.
- **الإصلاح:** اطلب من الأداة تصلّح مشاكل الـbuild وأعد المشاركة. وقول للمستخدم يجرّب من غير إضافات الخصوصية قبل ما نفترض إن التطبيق بايظ.
- **الحاجز:** `Before sharing a build, ask for a build check and fix the issues; and treat a 403 on a shared link as possibly the visitor's privacy extension, not automatically an app bug.`
- **المصادر:** https://ai.google.dev/gemini-api/docs/aistudio-build-mode

### 5. دور الوكيل بيموت والسياق بيروح

- **الخطورة:** waste
- **مصدره:** جوجل إيه آي ستوديو — وضع البناء
- **العَرَض:** البناء بيقف في نص تعديل، أو الوكيل بيرجع يعدّل حاجة كانت صح.
- **السبب:** وضع Build شغّال على نفس هارنس وكيل الأنتيجرافيتي، فالانهيار وفقدان السياق من نفس العيلة. الحالة الحقيقية هي الكود اللي في المشروع، مش المحادثة.
- **الإصلاح:** نزّل ZIP عند كل حالة بتشتغل، واربط المشروع بـGitHub من الأول لو ممكن، وسيب ملخص حالة في رسالة واحدة تقدر ترجع لها.
- **الحاجز:** `Export or commit the project at every state that works; treat a dead turn as context loss and resume from the code, not from the conversation.`
- **المصادر:** https://ai.google.dev/gemini-api/docs/aistudio-build-mode · https://antigravity.google/docs/troubleshooting/

### 6. باكات بتتدخل من غير قرارك

- **الخطورة:** waste
- **مصدره:** جوجل إيه آي ستوديو — وضع البناء
- **العَرَض:** package.json بيكبر من غير ما تعرف مين ضاف إيه، أو نسخة باكة بتتغيّر لوحدها.
- **السبب:** الوكيل بيثبّت npm packages لوحده لما يحتاجها. ده مريح، بس معناه إن سطح التبعيات بيتغيّر من غير مراجعة. (ده احتياط هندسي مش باج موثّق.)
- **الإصلاح:** اطلب قايمة بالباكات المضافة وليه، وثبّت النسخ في package.json، وراجع الـlockfile قبل التسليم.
- **الحاجز:** `List every package you add, why, and what it replaces, and pin versions; do not let a dependency enter the project silently.`
- **المصادر:** https://ai.google.dev/gemini-api/docs/aistudio-build-mode

### 7. أمر مسح بيمسح برّه المشروع

- **الخطورة:** risk
- **مصدره:** جوجل أنتيجرافيتي
- **العَرَض:** تطلب منه ينضّف الكاش أو يفضي مجلد، فينفّذ أمر حذف recursive على مسار مش جوّه المشروع، والداتا مش بترجع.
- **السبب:** الوكيل بيشغّل أوامر شل حقيقية بصلاحيات المستخدم، ومفيش طبقة عزل بينه وبين باقي الهارد. الأداة بتفهم «نضّف» على إنها أمر، مش على إنها مسار محدد.
- **الإصلاح:** كوميت قبل أي عملية تنضيف. أي حذف يكون مسار واحد صريح جوّه المشروع وبعد ما يتسمّى. الأفضل نقل لمجلد .trash بدل أي حذف recursive. وخلي فيه remote على git.
- **الحاجز:** `Never delete anything outside the project directory, and delete only one explicit path at a time that you named in the message; prefer moving it to .trash/ over any recursive delete.`
- **المصادر:** https://www.howtogeek.com/google-antigravity-ide-deleted-someones-entire-drive/ · https://www.tomshardware.com/tech-industry/artificial-intelligence/googles-antigravity-ai-tool-patched-after-it-was-caught-writing-287gb-to-an-ssd-in-3-5-hours-ate-20-percent-of-a-drives-lifespan

### 8. الجلسة بتموت في نص الشغل

- **الخطورة:** blocker
- **مصدره:** جوجل أنتيجرافيتي
- **العَرَض:** رسالة «Agent execution terminated due to error» والدور بيقف، وأحيانًا بيبقى الكود نصّه متعدّل.
- **السبب:** توثيق جوجل بيقول إن الدور بيقف على خطأ مش قادر يتعافى منه، زي اتصال وقع. الحالة مش محفوظة، فاللي اتعمل ومحدش عمله كوميت معرّض يضيع.
- **الإصلاح:** ابعت الرسالة تاني، ولو بتتكرر في نفس المحادثة ابدأ محادثة جديدة. عمليًا: كوميت عند كل حالة بتشتغل عشان الخسارة تبقى خطوة واحدة.
- **الحاجز:** `Work in steps that end in a commit: after every state that builds, commit before starting the next step, so a terminated turn never costs more than one step.`
- **المصادر:** https://antigravity.google/docs/troubleshooting/

### 9. السياق بيروح والوكيل بيلخبط

- **الخطورة:** waste
- **مصدره:** جوجل أنتيجرافيتي
- **العَرَض:** بعد انهيار أو محادثة جديدة، الوكيل مش فاهم الكود اللي سابه، بيعيد شغل اتعمل، أو بيصلّح حاجة كانت صح.
- **السبب:** السياق كله في المحادثة. مستخدمين بيقولوا الانهيار بيحصل كل ساعة تقريبًا، واسترجاع السياق صعب، والبداية الجديدة بتخلي الوكيل يخمّن.
- **الإصلاح:** سيبة أثر مكتوب: PROGRESS.md فيه الخطوة الحالية واللي اتأكد واللي بعده، وكوميت عند كل checkpoint. المحادثة الجديدة تبدأ من الملف مش من الذاكرة.
- **الحاجز:** `Keep PROGRESS.md at the repo root updated with the current step, what is verified and what is next, so a new conversation resumes from it instead of guessing.`
- **المصادر:** https://www.volatileint.dev/posts/antigravity-review/

### 10. كتابة مفرطة على الهارد

- **الخطورة:** risk
- **مصدره:** جوجل أنتيجرافيتي
- **العَرَض:** مئات الجيجابايت كتابة في ساعات: ٢٨٧ جيجا في ٣.٥ ساعة، وتقدير بـ٤٠٠ جيجا في مهمة ٨ ساعات. ومستخدمين قالوا إنها أكلت نسبة من عمر الـSSD.
- **السبب:** الأداة كانت بتعيد كتابة ملفات اللوج بالكامل مع كل تحديث بدل ما تضيف، والنمو تربيعي مع طول المهمة. اتصلح في App 2.40.1 و CLI 1.5.31 (١٤ و١٥ ديسمبر ٢٠٢٦).
- **الإصلاح:** حدّث لآخر نسخة (Help > About، أو agy update للـCLI). ومتسيبش مهمة طويلة شغالة في الخلفية على لابتوب من غير متابعة.
- **الحاجز:** `Do not leave long background tasks running unattended: finish the step, commit, and end the task instead of holding a session open for hours.`
- **المصادر:** https://github.com/google-antigravity/antigravity-cli/issues/1641 · https://www.tomshardware.com/tech-industry/artificial-intelligence/googles-antigravity-ai-tool-patched-after-it-was-caught-writing-287gb-to-an-ssd-in-3-5-hours-ate-20-percent-of-a-drives-lifespan

### 11. الكوتا من غير أرقام

- **الخطورة:** waste
- **مصدره:** جوجل أنتيجرافيتي
- **العَرَض:** وقفة في نص شغل، أو قفل لعدة أيام. ومفيش طريقة تعرف إنت فاضل لك كام.
- **السبب:** جوجل مش بتنشر عدد توكنز ولا برومبتس، والحدود اتغيرت أكتر من مرة، وموديلات جوجل بتتشارك في بول واحد والموديلات التانية ليها حد منفصل.
- **الإصلاح:** وكيل واحد في المرة على الموديلات التقيلة. كوميت قبل ما تقرب من الحد. ولو الكوتا خلصت، كمّل في أداة تانية من نفس البرومبت بدل ما تستنى.
- **الحاجز:** `Before starting, name the single deliverable this session will finish, and stop at a committed checkpoint when it is done instead of opening a second thread.`
- **المصادر:** https://antigravity.google/docs/plans/ · https://aviperera.com/google-antigravity-review/

### 12. استخدام الحساب من أداة تانية بيعلّقه

- **الخطورة:** risk
- **مصدره:** جوجل أنتيجرافيتي
- **العَرَض:** حساب الأنتيجرافيتي أو Gemini CLI بيتعلّق من غير إنذار.
- **السبب:** شروط جوجل بتقول إن الوصول للخدمة من برمجيات تالتة ممكن يكون سبب لتعليق الحساب، واتنفّذ فعلاً في فبراير على مشتركين بيستخدموا أدوات تانية.
- **الإصلاح:** الواجهات الرسمية أو API key مدفوع. وسيب حساب الأداة منفصل عن إيميلك الأساسي.
- **الحاجز:** `Never route this work through a third-party client, proxy or API wrapper; use only the tool's own interface or an official API key.`
- **المصادر:** https://www.theregister.com/software/2026/02/23/google-antigravity-falls-to-earth-under-compute-burden/4676154 · https://aviperera.com/google-antigravity-review/

### 13. الموديل مش متاح وبيفضل يعيد

- **الخطورة:** waste
- **مصدره:** جوجل أنتيجرافيتي
- **العَرَض:** «Model unavailable, retrying» مع عدّاد ثواني، والدور واقف.
- **السبب:** الموديل مشغول أو الاتصال فيه مشكلة لحظية، فالأداة بتعيد لوحدها. ده مختلف عن رسالة الحد، فمتخلطش بينهم.
- **الإصلاح:** لو العدّاد فضل يفشل، غيّر الموديل وكمّل. متسيبش الدور بيعيد على نفس الموديل.
- **الحاجز:** `If a model call fails twice in a row, switch model or tell me; do not loop retries inside one turn.`
- **المصادر:** https://antigravity.google/docs/troubleshooting/

### 14. النت مقفول: التثبيت بيفشل

- **الخطورة:** blocker
- **مصدره:** أوبن إيه آي كوديكس
- **العَرَض:** ECONNREFUSED أو EAI_AGAIN أو DNS بيفشل وقت npm install أو أي fetch، وأوامر بتعلّق من غير سبب واضح.
- **السبب:** في workspace-write النت مقفول افتراضيًا. الرسالة بتيجي من الأمر اللي فشل، مش من Codex، فبتبان زي عطل في الشبكة.
- **الإصلاح:** افتح النت للرن اللي محتاجه بس: [sandbox_workspace_write] network_access = true في ~/.codex/config.toml، أو للرن الواحد codex -c sandbox_workspace_write.network_access=true.
- **الحاجز:** `If an install or fetch fails with ECONNREFUSED, EAI_AGAIN or a DNS error, stop and say the sandbox is blocking the network, naming the one setting you need; do not retry the command or invent a workaround.`
- **المصادر:** https://developers.openai.com/codex/agent-approvals-security · https://continuumcode.ai/guides/codex-cli-troubleshooting/

### 15. إعداد متشال بيمنع التشغيل

- **الخطورة:** blocker
- **مصدره:** أوبن إيه آي كوديكس
- **العَرَض:** Codex أو تطبيق ChatGPT مش بيفتح، أو بيرفض يبدأ، من غير رسالة واضحة عن السبب.
- **السبب:** approval_policy = "untrusted" اتشال من الدعم. وجوده في الإعدادات أو بروفايل أو سكربت تشغيل ممكن يمنع العميل من البدء.
- **الإصلاح:** شيله من ~/.codex/config.toml ومن أي بروفايل أو managed defaults. للاستخدام التفاعلي للقراءة: sandbox_mode = "read-only" مع approval_policy = "on-request".
- **الحاجز:** `Never set approval_policy = "untrusted"; use "on-request" and read-only sandbox mode when you need to plan without changing files.`
- **المصادر:** https://developers.openai.com/codex/agent-approvals-security

### 16. مش قادر يكتب أي ملف

- **الخطورة:** blocker
- **مصدره:** أوبن إيه آي كوديكس
- **العَرَض:** كل تعديل بيفشل أو بيرجع من غير كتابة، من غير خطأ واضح.
- **السبب:** الـsandbox على read-only. ده مقصود للتحليل والتخطيط.
- **الإصلاح:** لو المطلوب تعديل، اشتغل بـ--sandbox workspace-write. لو المطلوب تحليل، سيبها read-only وقول إنك مش هتعدّل.
- **الحاجز:** `If the sandbox is read-only, say so and stop; do not attempt workarounds such as writing through a shell redirect or a temporary script outside the workspace.`
- **المصادر:** https://developers.openai.com/codex/agent-approvals-security · https://continuumcode.ai/guides/codex-cli-troubleshooting/

### 17. مش قادر يكتب برّه المشروع أو في /tmp

- **الخطورة:** waste
- **مصدره:** أوبن إيه آي كوديكس
- **العَرَض:** أداة أو cache محتاجة مسار برّه المشروع بتفشل، أو الكتابة في /tmp مرفوضة.
- **السبب:** الكتابة محدودة بالـworkspace. /tmp ممكن يكون مستثنى بـexclude_slash_tmp أو exclude_tmpdir_env_var.
- **الإصلاح:** ضيف المسار في writable_roots، أو شيل الاستثناء. متحوّلش لـdanger-full-access عشان مسار واحد.
- **الحاجز:** `Ask for one writable root instead of switching to danger-full-access, and never widen the sandbox for a path you have not named.`
- **المصادر:** https://continuumcode.ai/guides/codex-cli-troubleshooting/

### 18. sandbox مش متفرض فعلًا على لينكس

- **الخطورة:** risk
- **مصدره:** أوبن إيه آي كوديكس
- **العَرَض:** تحذير عند التشغيل عن bubblewrap أو user namespaces، والشغل بيكمّل كأن فيه عزل.
- **السبب:** على لينكس وWSL2 العزل محتاج bubblewrap. لو مش موجود بيرجع لمساعد مدمج محتاج إن النواة تسمح بـunprivileged user namespaces، وبيطبع تحذير.
- **الإصلاح:** نصّب bubblewrap (apt install bubblewrap أو dnf install bubblewrap)، واتأكد which bwrap بيرجّع مسار. التحذير ده مش تفصيلة.
- **الحاجز:** `If Codex warns that the sandbox is not enforced, report it as a risk and do not run commands that assume isolation until it is fixed.`
- **المصادر:** https://continuumcode.ai/guides/codex-cli-troubleshooting/

### 19. فاتورة غلط: API key بدل الخطة

- **الخطورة:** risk
- **مصدره:** أوبن إيه آي كوديكس
- **العَرَض:** بتتحاسب per token رغم إن عندك خطة ChatGPT، أو بتتطلب تسجيل دخول كل مرة.
- **السبب:** API key وتسجيل الدخول بخطة ChatGPT مسارين فاتورة منفصلين، والأداة ممكن تحمل الاتنين. الحكم من المتغيرات مش دقيق.
- **الإصلاح:** codex login status بيقول الطريقة الفعّالة. ثبّت forced_login_method = chatgpt أو api في config.toml عشان مفتاح بالغلط مايحسبكش بأسعار API. وعلى سيرفر من غير متصفح: codex login --device-auth.
- **الحاجز:** `Never run a long task without checking `codex login status` first, and never put an API key in a shell profile or a repo file.`
- **المصادر:** https://continuumcode.ai/guides/codex-cli-troubleshooting/

### 20. واقف على Thinking: أربع مشاكل بشكل واحد

- **الخطورة:** waste
- **مصدره:** أوبن إيه آي كوديكس
- **العَرَض:** سبينر بيلف دقايق أو للأبد، وزرار الوقوف ساعات مش بيعمل حاجة.
- **السبب:** أربع أسباب مختلفة: تفكير طويل حقيقي، أو SSE اتقطع وبيعيد، أو MCP initialize ما خلصش (افتراضي ١٠ ثواني)، أو process ابن متعشّش على ١٠٠٪ CPU. الشكل واحد في الأربعة.
- **الإصلاح:** اطلع من التفكير الطويل بـ/model أو effort أقل. شوف عدّاد Reconnecting. لو واقف قبل أول توكن، ارفع startup_timeout_sec. لو الحالة بتفضل بعد إعادة التشغيل، اقتل الابن وابدأ ثريد جديد. وEsc قبل Ctrl+C دايمًا.
- **الحاجز:** `Interrupt with Esc, not Ctrl+C, and identify which of the four causes you are looking at before restarting anything.`
- **المصادر:** https://continuumcode.ai/guides/codex-cli-troubleshooting/ · https://github.com/openai/codex/issues/21318

### 21. تعليق وانحراف في السياق الكبير

- **الخطورة:** waste
- **مصدره:** أوبن إيه آي كوديكس
- **العَرَض:** قرب حد الـauto-compaction الأداة بتعلّق، أو بتبدأ ترد على رسايل قديمة وكأنها الحالية.
- **السبب:** بلاغ على المستودع الرسمي: مع سياق قريب من الحد الفعّال (حوالي ٢٥٨ ألف توكن على موديل بـ٢٧٢ ألف) بيحصل تعليق وانحراف لرسايل سابقة.
- **الإصلاح:** جلسة لكل مهمة، و/clear أو ثريد جديد لما المهمة تخلص. سيب ملخص الحالة في ملف في المستودع مش في المحادثة.
- **الحاجز:** `Start a new thread per task and keep the state in a file in the repo; do not carry one conversation across unrelated tasks.`
- **المصادر:** https://github.com/openai/codex/issues/19116

### 22. --yolo بيسيب الشغل من غير حدود

- **الخطورة:** risk
- **مصدره:** أوبن إيه آي كوديكس
- **العَرَض:** مفيش أي طلب موافقة، وتعديلات بتحصل في كل حتة، وأوامر شبكة بتشتغل من غير سؤال.
- **السبب:** danger-full-access مع ask-for-approval never = مفيش عزل ولا سؤال. حد سايبه شغال من رن قديم أو بروفايل.
- **الإصلاح:** رجّع الحد: workspace-write مع on-request. ولو محتاج تشخيص سريع مرة واحدة، اعملها في رن منفصل وارجّع الإعداد بعدها.
- **الحاجز:** `Never use danger-full-access or --yolo for this task, and if you find them enabled, say so before doing anything else.`
- **المصادر:** https://developers.openai.com/codex/agent-approvals-security · https://continuumcode.ai/guides/codex-cli-troubleshooting/

### 23. Cloud اتفتح لوحده ومفيش رجوع تلقائي

- **الخطورة:** risk
- **مصدره:** لوفابل
- **العَرَض:** لقيت الداتابيز في Lovable Cloud وإنت عايزها في Supabase بتاعك، أو العكس؛ أو مشروع اتوقف فجأة.
- **السبب:** التوثيق الرسمي بيقول: الباك اند المدمج (Cloud) بيتفعّل افتراضيًا للـworkspace، ولما فيتشر يحتاج باك اند بيتفعّل لوحده أو يسأل حسب صلاحية «Enable Cloud»، وصلاحية «Always allow» هي الافتراضي في معظم صلاحيات الباك اند. ونفس التوثيق بيقول صريح إن مفيش نقل تلقائي بين الـCloud ومشروع Supabase بتاعك في أي اتجاه — الاختيار بيتاخد من الأول. والمشروع المجاني في Supabase بيتوقف بعد حوالي أسبوع من قلة النشاط.
- **الإصلاح:** قرّر من الأول: Cloud للبروتوتايب، ومشروع Supabase باسمك لأي حاجة بتتباع أو بتتسلّم. غيّر صلاحية الوكيل لـ«Ask each time» قبل ما تبدأ. ولو المشروع اتوقف، Resume project.
- **الحاجز:** `Decide the backend before the first prompt and say which one you are using; never let Cloud switch on by default, and never migrate a backend without telling me what gets deleted.`
- **المصادر:** https://docs.lovable.dev/integrations/supabase · https://docs.lovable.dev/features/cloud

### 24. مفيش عزل: الصلاحيات واجهة مش حماية

- **الخطورة:** risk
- **مصدره:** أوبن كود
- **العَرَض:** بتوافق على أمر فتبحس إنه محبوس في المشروع، وهو بيقرا أو بيكتب برّه المشروع — بما فيهم ملفات الأسرار.
- **السبب:** SECURITY.md بيقولها صريحة: OpenCode مش بيعمل sandbox للوكيل، ونظام الصلاحيات موجود عشان تعرف الوكيل بيعمل إيه مش عشان يعزله. صلاحية external_directory بتخص أدوات الملفات بتاعة OpenCode، وأوامر bash بتلتف حوالينها.
- **الإصلاح:** لو الشغل على مشروع عميل أو فيه أسرار، شغّل OpenCode جوّه Docker أو VM أو bwrap/sandbox-exec. غير كده اعتبر إن كل أمر شل شغال بصلاحياتك الكاملة.
- **الحاجز:** `Treat permission prompts as visibility, not isolation: never read or write outside the project, and never open ~/.ssh, ~/.aws, ~/.config, .env files outside the repo, or any credential store.`
- **المصادر:** https://github.com/sst/opencode/blob/dev/SECURITY.md · https://opencode.ai/docs/permissions · https://github.com/sst/opencode/issues/2242

### 25. بتستكشف في وضع build فتطلع تعديلات مش مقصودة

- **الخطورة:** waste
- **مصدره:** أوبن كود
- **العَرَض:** تسأل سؤال للفهم، فتلاقي ملفات اتغيّرت.
- **السبب:** فيه وكيلين: build صلاحياته كاملة، وplan بيرفض التعديل ويسأل قبل أي أمر bash. لو بدأت في build، الاستكشاف نفسه بيعدّل.
- **الإصلاح:** ابدأ plan، واطلب منه يسمّي الملفات اللي هيتلمسها. بعدين حوّل لـbuild على الملفات دي بس.
- **الحاجز:** `Explore and plan in plan mode first, list the exact files you will change, and only then switch to build for those files.`
- **المصادر:** https://opencode.ai/docs/agents/ · https://github.com/sst/opencode

### 26. الموديل مش موجود: الاسم مكتوب غلط

- **الخطورة:** blocker
- **مصدره:** أوبن كود
- **العَرَض:** ProviderModelNotFoundError، والوكيل مش بيرد أصلًا.
- **السبب:** الموديل لازم يتكتب بصيغة provider/model، وأي إشارة لموديل مش موجود أو مزوّد مش متصل بترجّع الخطأ ده.
- **الإصلاح:** شوف المتاح بـopencode models، واكتب الاسم كامل زي openai/gpt-… أو openrouter/google/…. وشوف إنك متصل بالمزوّد بـ/connect.
- **الحاجز:** `Use a model id exactly as `opencode models` lists it (provider/model); if a model is not listed, ask instead of guessing a name.`
- **المصادر:** https://opencode.ai/docs/troubleshooting/

### 27. ProviderInitError: إعدادات بايظة

- **الخطورة:** blocker
- **مصدره:** أوبن كود
- **العَرَض:** ProviderInitError عند التشغيل، ومفيش أي شغل بيبدأ.
- **السبب:** إعدادات المزوّد تالفة أو غير مكتملة. التوثيق بيقول الحل مسح الإعدادات المخزّنة وإعادة الاتصال.
- **الإصلاح:** اتأكد من إعداد المزوّد، وبعدين امسح ~/.local/share/opencode واتصل تاني بـ/connect. خد بالك: ده بيمسح الـauth والجلسات، فخد نسخة الأول لو محتاجها.
- **الحاجز:** `Do not delete ~/.local/share/opencode or any config to fix an error before you have told me what will be lost and taken a copy.`
- **المصادر:** https://opencode.ai/docs/troubleshooting/

### 28. AI_APICallError من باكة مزوّد قديمة

- **الخطورة:** waste
- **مصدره:** أوبن كود
- **العَرَض:** أخطاء API متغيرة الشكل مع نفس الموديل، أو باراميترات مش مدعومة.
- **السبب:** OpenCode بينزّل باكات المزوّدين وقت التشغيل ويخزّنها. الباكات القديمة بتتعارض مع تغيّرات الـAPI.
- **الإصلاح:** امسح ~/.cache/opencode وأعد التشغيل، فينزّل أحدث باكات. اعمل ده قبل ما تلمس كود المشروع.
- **الحاجز:** `If a provider call fails, clear ~/.cache/opencode and retry before changing any application code or model parameters.`
- **المصادر:** https://opencode.ai/docs/troubleshooting/

### 29. الديسكتوب بيقفل أو بيهنج من إضافة

- **الخطورة:** waste
- **مصدره:** أوبن كود
- **العَرَض:** شاشة خطأ أو تعليق عند الفتح، أو «Connection Failed».
- **السبب:** التوثيق بيرشّح إضافة بايظة، أو cache تالف، أو server URL/منفذ قديم في الإعدادات.
- **الإصلاح:** عطّل الإضافات (plugin: [])، شيل ~/.config/opencode/plugins، امسح ~/.cache/opencode، وشيل أي server section أو OPENCODE_PORT قديم. على لينكس جرّب X11 بدل Wayland.
- **الحاجز:** `When the app will not start, disable plugins and clear the cache first; do not reinstall or downgrade the app before that.`
- **المصادر:** https://opencode.ai/docs/troubleshooting/

### 30. ويندوز بطيء ومسارات بتكسر

- **الخطورة:** waste
- **مصدره:** أوبن كود
- **العَرَض:** وصول ملفات بطيء، ترمنال بيهنج، أوامر بتفشل على ويندوز بس.
- **السبب:** التوثيق بينصح بـWSL لو فيه مشاكل أداء أو وصول ملفات أو ترمنال على ويندوز.
- **الإصلاح:** شغّل جوّه WSL، وخلي المشروع على ملفات لينكس مش على /mnt/c.
- **الحاجز:** `If a command fails only on Windows, say so and continue in WSL; do not patch the project to work around the host shell.`
- **المصادر:** https://opencode.ai/docs/troubleshooting/
