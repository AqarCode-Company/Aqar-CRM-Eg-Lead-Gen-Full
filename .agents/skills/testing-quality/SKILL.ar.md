# الاختبار والجودة

ترجمة لـ[SKILL.md](SKILL.md). استخدم Bun و`bun run` لأن المشروع يحتفظ بـ`bun.lock`، مع Vitest واختبارات PostgreSQL المعزولة وPuppeteer E2E وaxe وTypeScript. لا تضف Playwright دون اعتماد انتقال.

ضع الاختبارات في `tests/` أو `src/` أو `api/_lib/` أو `e2e/`، ولا تضع ملفات اختبار مؤقتة في الجذر. اختر أضيق فحص مفيد واستخدم بيانات اصطناعية وقاعدة معزولة. تغييرات العزل تحتاج حالات PostgreSQL سلبية؛ تغييرات الواجهة تراجع التحميل والفراغ والخطأ ولوحة المفاتيح وRTL/LTR والاستجابة.

أوامر: `bun run test` و`bun run test:postgres` و`bun run test:e2e` و`bun run audit:a11y` و`bun run typecheck` و`bun run typecheck:server` و`bun run check:docs` و`bun run build`. اذكر ما شُغّل وما تعذر، ولا تستخدم بيانات الإنتاج.
