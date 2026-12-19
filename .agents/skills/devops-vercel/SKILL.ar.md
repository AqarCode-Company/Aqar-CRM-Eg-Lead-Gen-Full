# DevOps وCI/CD وإدارة الإصدارات والتشغيل

ترجمة ومرجع تطبيقي لـ[SKILL.md](SKILL.md). الملف الإنجليزي هو المرجع الأساسي، ويجب الحفاظ على تطابق النطاق والقواعد بينهما.

## الهدف
تعامل مع الريبو كمنصة CRM إنتاجية، وليس مجموعة ملفات YAML منفصلة. ابنِ دورة تسليم مترابطة وآمنة من استقبال الـPR والتصنيف والمراجعة، مرورًا بالاختبارات والإصدار والنشر، وحتى المراقبة والاستعادة. الأولوية للتكرار الآمن، وإمكانية تتبع كل إصدار، وأقل صلاحيات، وتقليل العمل اليدوي.

## الاستكشاف الإلزامي قبل التعديل
راجع:
- كل ملفات `.github/workflows/**`، وملفات labeler، وقوالب Issues/PR، وCODEOWNERS، والـlabels، وBranch protection/rulesets.
- `package.json` و`bun.lock` وإصدارات Runtime وأوامر البناء والاختبارات ومداخل الخادم وإعدادات Vercel والـcron.
- Dockerfiles وCompose و`.dockerignore` وملفات النشر و`ops/**` وسكربتات النسخ الاحتياطي والاستعادة وفحوص الصحة.
- المهارات و`AGENTS.md` وسياسة الإصدارات وسجل التغييرات والـtags وGitHub Releases.
- نتائج تشغيل CI الحالية والوظائف الفاشلة أو المتخطاة إن أمكن.

أنشئ سجلًا بالأدلة يوضح: القدرة، التنفيذ الحالي، Trigger، الصلاحيات والأسرار، دليل التحقق، الفجوة، المخاطر، التوصية، والاعتماديات. وجود اسم ملف لا يثبت أن الوظيفة تعمل. صنّف كل قدرة إلى غائبة أو جزئية أو معطلة أو مكررة أو يديرها المزود أو تم التحقق منها.

## دورة التسليم
صمّم Workflows مستقلة وواضحة:
1. تحقق PR: تثبيت Frozen Lockfile، وفحص TypeScript للعميل والخادم، وLint/Style، واختبارات Unit/Contract، واختبارات PostgreSQL والمهاجرات وعزل الـWorkspace، وبناء الإنتاج، وفحص API Contracts والملفات المولدة.
2. جودة موسعة: E2E وAccessibility وPerformance Budgets وفحوص الاعتماديات والأمن. اجعل الاختبارات المكلفة مجدولة أو يدوية عندما يكون ذلك مبررًا، ولا تحذف بوابة PR أساسية بصمت.
3. الدمج على main: أعد تشغيل البوابات المطلوبة على Commit الدمج نفسه، واحتفظ بأدلة الاختبارات دون أسرار.
4. Preview/Production: استخدم تكامل Vercel مع Git ما لم يوجد سبب مثبت للنشر من CI. امنع تكرار النشر. افصل Preview عن Production، واحمِ بيئة الإنتاج بالموافقات عند الحاجة، ولا تنشر إلا Commit تم التحقق منه.
5. بعد النشر: Smoke/Health checks، واختبارات رحلة CRM/API الأساسية، وحالة المهاجرات، ومراقبة الأخطاء وخطة Rollback.

لا تضعف اختبارًا ناجحًا لمجرد جعل CI أخضر. اكشف الاختبارات المتخطاة وتقارير الاختبار المفقودة والملفات المولدة القديمة والنجاح الوهمي.

## استقبال PR والتصنيفات والملكية
- أضف Auto-labeler مع ملف `.github/labeler.yml` يعكس مسارات الريبو.
- استخدم Labels موجودة أو عرّف Taxonomy موحدة وموثقة قبل تطبيقها.
- غطِّ Frontend وBackend/API وDatabase/Migrations وSecurity وTests وDocs وDevOps وAccessibility وPerformance وIntegrations وRelease.
- أضف Size labels فقط بسياسة موثوقة لعدد الأسطر، ولا تجعلها بديلًا للمراجعة.
- افحص Conventional Commit/PR title إذا كانت أتمتة الإصدار تعتمد عليها.
- حسّن قوالب PR لتشمل السياق والمخاطر والاختبارات والمهاجرات وخطة Rollout/Rollback.
- لا تخترع CODEOWNERS أو Reviewers. اجعل أتمتة إغلاق العناصر القديمة حذرة وتستثني Security وRelease والعناصر النشطة أو المحجوبة.

## Releases وChangelog وSemantic Versioning وTags
- اعتمد سياسة Versioning واحدة. لهذا التطبيق الخاص، الأفضل GitHub Release مع Tag معلّم مثل `vMAJOR.MINOR.PATCH` وChangelog؛ لا تنشر التطبيق على npm.
- استخدم Conventional Commits مع Release-please أو أداة واحدة فقط بعد فحص تاريخ الـCommits وتحديد مصدر الإصدار.
- يجب أن يكون الإصدار Idempotent ومحميًا ومبنيًا على Commit ناجح من main. تحقق من صيغة Tag وامنع استبدال Tags موجودة.
- ولّد Release Notes من PRs/Labels أو Conventional Commits، مع ملاحظات المهاجرات والتغييرات الكاسرة والتشغيل والقيود المعروفة.
- وضّح هل الإصدار Source فقط أم نشر Vercel أم OCI Image. إنشاء Tag لا يعني أن Production تم نشره.
- لا تنشئ Tag أو Release داخل Workflow فحص PR.

## Docker وContainers
Docker قرار مشروط وليس بندًا شكليًا:
- حدّد أولًا هل يحل مشكلة حقيقية. يظل Vercel مسار النشر الأساسي ما لم توجد حاجة مثبتة لاستضافة Express منفصلًا أو Self-hosting أو OCI Artifact.
- عند الحاجة، أنشئ Multi-stage Production Image لبيئة Express الفعلية، مع Runtime مدعوم ومثبت، واعتماديات Production فقط، ومستخدم غير Root، وBase Image صغيرة، وHealthcheck، وGraceful Shutdown، وربط PORT صحيح و`.dockerignore` صارم.
- لا تضع أسرارًا أو ملفات `.env` أو Firebase Credentials أو Database URLs في Image أو Build Args؛ استخدم حقن الأسرار وقت التشغيل.
- استخدم Compose فقط للاعتماديات المحلية المفيدة مثل PostgreSQL وFirebase Auth Emulator، مع Healthchecks وVolumes وشبكات معزولة وبيانات غير إنتاجية.
- اختبر Build وتشغيل Image وHealth endpoint والإيقاف السليم وSmoke test. ثبّت Base Images بإصدارات أو Digests تمت مراجعتها وافحص Image.
- لا تنشر إلى GHCR إلا عند وجود مسار استخدام فعلي. استخدم SHA tags غير قابلة للالتباس مع SemVer، ولا تعتمد على `latest` وحده. أضف SBOM/Provenance وImage signing عند ملاءمتها.
- لا تحوّل Vercel Serverless Functions إلى Containers لمجرد إكمال Checklist.

## أمن سلسلة التوريد
- ثبّت GitHub Actions إلى Full Commit SHA موثوق مع تعليق يوضح Release Tag.
- استخدم أقل صلاحيات ممكنة على مستوى Workflow وJob، واجعل `persist-credentials: false` ما لم توجد حاجة موثقة للكتابة.
- تعامل مع كود PR والـArtifacts والنصوص الخارجية كمدخلات غير موثوقة. لا تكشف الأسرار لفروع Fork ولا تشغّل كودًا غير موثوق عبر `pull_request_target`.
- استخدم Dependabot لـBun وGitHub Actions مع Limits/Groups معقولة، وراجع التحديثات بدل Auto-merge غير المختبر.
- أضف CodeQL أو فحصًا مكافئًا، وفحص الاعتماديات والأسرار وسلامة Lockfile حسب دعم الريبو.
- استخدم GitHub Environments المحمية وOIDC قصير العمر عند دعم المزود بدل مفاتيح سحابية طويلة العمر.
- لا تحفظ في Logs أو Artifacts أسرارًا أو Tokens أو بيانات عملاء أو نسخًا من الإنتاج.

## المهام المجدولة والاعتمادية
- احصر كل Cron في `vercel.json` وGitHub Schedules والـHandlers. وثّق المنطقة الزمنية والتكرار والمصادقة وIdempotency والـRetries والمهلة والمراقبة والمالك.
- امنع التداخل عندما يكون خطرًا، واستخدم Database Claims/Leases دائمة للمهام التي قد تعمل على أكثر من Instance.
- اجعل Retries محدودة وآمنة وقابلة للتتبع، ولا تضع أسرار Cron في Query String.
- أطلق تنبيهات عند تكرار الفشل أو تفويت التشغيل أو نمو Backlog. نجاح HTTP وحده لا يثبت اكتمال المهمة تجاريًا.

## Observability والنسخ الاحتياطي والتعافي
- عرّف Structured Logs مع Correlation IDs وRedaction، وتابع أخطاء وLatency الـAPI وصحة DB Pool ونتائج Cron وفشل Webhooks وعمر Queue وصحة النشر وأخطاء Frontend.
- افصل Liveness عن Readiness دون تسريب تفاصيل البنية التحتية.
- وثّق جدول النسخ والاحتفاظ والتشفير والصلاحيات وإجراء الاستعادة وRPO/RTO وآخر Restore Drill.
- اختبر الاستعادة على قواعد مؤقتة ومعزولة فقط. لا تستخدم بيانات أو Credentials الإنتاج في CI.
- وثّق Incident Triage وRollback وتعطيل Feature وتوافق المهاجرات ومسؤولية التعافي.

## سياسة المستودع والحوكمة
- وثّق فحوص الحالة المطلوبة وتوصيات حماية الفروع أو rulesets؛ لا تغيّر إعدادات GitHub إلا بتفويض صريح ومع تكامل يدعم ذلك.
- احمِ `main`، واشترط مراجعة PR والفحوص المطلوبة، وامنع force-push والحذف، واستخدم commits/tags موقعة إذا كانت إعدادات الفريق الفعلية تدعمها.
- اجعل مخرجات الإصدارات والتقارير المولدة قابلة لإعادة الإنتاج. لا تودع runtime output أو أسرارًا أو caches أو ملفات binaries مولدة إلا إذا كان الريبو يتطلبها صراحة.

## الانضباط أثناء التنفيذ
1. ابدأ بجرد موثق وفجوات مرتبة حسب المخاطر، وحافظ على السلوك الحالي.
2. افصل تعديلات الريبو عن إعدادات الحساب والأسرار والمزود.
3. نفّذ في PRs صغيرة قابلة للمراجعة. لا تغيّر هدف النشر أو قاعدة الإنتاج دون موافقة صريحة.
4. اختبر YAML وAction SHAs وLabel rules وRelease dry-run وIdempotency وDocker عند الحاجة وكل Trigger.
5. تحقق من Checks على Commit نفسه. اذكر Run IDs والنتائج الفعلية. إذا منع Rate Limit أو Secret ناقص النشر، أكمل الأعمال المستقلة وسجّل الجزء المحجوب فقط.
6. حدّث Runbooks وهذه المهارة ونسختها العربية والفهرس عند تغير قاعدة تشغيلية دائمة.
7. سلّم Capability Matrix: منفذ، تم التحقق منه، تحقق جزئي، محجوب، غير منطبق عمدًا، مع الدليل والمالك التالي.

## حدود الأمان
لا تنشر أو تعمل Promote/Rollback أو تغير إعدادات الإنتاج أو الأسرار أو DNS أو حماية المستودع، ولا تنشر Image/Release ولا تنفذ Restore مدمرًا دون تفويض صريح. لا تدمج PR لمجرد أن CI أخضر. لا تخترع أسرارًا أو ملاكًا أو إصدارات أو Registry أو متطلبات استضافة.
