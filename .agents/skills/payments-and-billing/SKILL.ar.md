# المدفوعات والفوترة

ترجمة لـ[SKILL.md](SKILL.md). الإنجليزية هي المرجع عند اختلاف المعنى.

## الغرض والنطاق

تملك المال: تسليم الدفع إلى المزوّد، وcallback المزوّد، والسجل (ledger) الذي يوثّق ما خُصم وما استُرد، والوظيفة التي تثبت مطابقة السجل للمزوّد، وفصل مفاتيح التجربة عن الإنتاج، وحدّ بيانات البطاقة. ولا تملك قواعد المنتج للطلب (`domain-modeling`)، ولا عزل مساحة العمل لجداول الطلب (`tenant-boundaries`)، ولا آليات المخطط (`database-migrations`)، ولا سياسة تخزين الأسرار (`security-review`).

## متى تُستخدم

- أي عمل يضيف مزوّد دفع أو صفحة دفع أو callback أو استردادًا أو إيصالًا أو سعرًا يُخصم.
- أي تغيير في `api/webhooks/*` أو في SDK مزوّد أو في متغير بيئة يحمل اسم مزوّد.
- دفعة مسجّلة غير مدفوعة، أو مدفوعة غير مسجّلة، أو مدفوعة مرتين، أو مستردة مرتين.
- سؤال عمّا يراه العميل بينما الدفعة غير مؤكدة.

وليس لـ: قائمة الأسعار نفسها (`docs/domain/website-pricing.md`)، ولا فوترة عميل بتحويل بنكي، إذ لا callback فيها.

## الحالة الحالية، بتاريخ 2026-12-22

| الشيء | الحالة |
| --- | --- |
| تكامل بوابة دفع | **غير موجود.** لا SDK مزوّد، ولا `api/webhooks/paymob.ts` أو `kashier.ts`، ولا مفتاح في `.env.example`، ولا جدول دفع في `db/migrations` |
| ما يَعِد به المنتج | بوابة مصرية واحدة لكل مشروع متجر، «مربوطة بـwebhook موثّق» (`0017_website_pricing.sql`)؛ ونصوص المنتج تذكر Paymob أو Kashier أو Fawry بحسب السطح (`api/_lib/socialMarket.ts`) |
| المزوّدون الذين تغطيهم هذه المهارة | **Paymob وKashier وFawry**، وهي المجموعة التي حسمها المالك في 2026-12-22 (D-011). وPaymob وKashier تحملان قواعد أدناه لأن وثائقهما فُتحت؛ و**Fawry بوابة مدعومة بلا تكامل وبلا وثائق مفتوحة**، فتحمل ستة أسئلة تُجاب قبل الكود، لا قاعدة |
| النص الذي يَعِد ببوابة | بذرة الكتالوج (`0017_website_pricing.sql`) تقول «بيموب أو فوري»، وأحد أجوبة البيع كان يقول «Paymob أو كاشير»؛ والمجموعة الآن ثلاث. ونص الكود صُحّح في هذا الالتزام، وصف الكتالوج الحيّ تعديل بيانات عبر محرر الأسعار في `/websites/pricing`، لا إعادة كتابة migration مطبَّقة |
| ما هو موجود وتُعيد هذه المهارة استخدامه | `safeEqual` (`api/_lib/secretBox.ts`)، ونمط الجسم الخام في `api/webhooks/resend.ts`، ونمط المطالبة الشرطية في `api/_lib/socialPublish.ts`، وقاعدة صف التدقيق في المعاملة نفسها (`database-operations`) |

كل ما هو موسوم بـ**مقترح** أدناه ليس في الشجرة. وهو الشكل المطلوب بناؤه، ويحتاج بوابة الجدول الجديد في `database-schema-design` ومراجعة `tenant-boundaries` قبل أن يصبح migration.

## مبادئ الهندسة

- **المزوّد مصدر الحقيقة للمال، والسجل مصدر الحقيقة لما فعلناه به.** والاثنان يُطابَقان بوظيفة، لا بتعديل صف يدويًا.
- **تحقّق قبل أن تُحلّل.** فحص التوقيع يقرأ البايتات المستلمة بالضبط قبل تحليل أي JSON، لأن التحليل أولًا يعني أن حِمل المهاجم قد فُسِّر.
- **التسليم المكرر حركة عادية.** كل callback يُفتَح بمفتاح من المزوّد نفسه ويُدرَج تحت قيد فريد، فيكون الثاني بلا أثر مع 200.
- **إعادة التوجيه ليست دفعًا.** الصفحة التي يعود إليها العميل عرض، ولا يغيّر الحالة إلا callback من سيرفر إلى سيرفر أو مطابقة في وظيفة المطابقة.
- **المال عدد صحيح بالوحدات الصغرى.** لا float، ولا تقريب في السجل، ولا حساب يخلط عملتين.
- **بيانات البطاقة لا تصل إلى هذا الكود أبدًا.** هذا حدّ لا تفضيل، وهو الذي يقرر أي المسارات يُرفض.

## حدّ PCI، كقاعدة وبنتيجة

> بيانات البطاقة لا تلمس هذا الكود.

بيانات البطاقة تعني رقم الحساب الأساسي، ورمز الأمان، والانتهاء الكامل، وبيانات المسار، أو أي شيء يعيد بناءها. والنتيجة، مكتوبة لتقرر تصميمًا لا لتُعجب بها:

| إذا احتاج مسار إلى... | إذًا |
| --- | --- |
| رقم بطاقة يُكتب في نموذج نعرضه نحن | **مرفوض.** استخدم صفحة المزوّد المستضافة أو صفحته المدمجة أو جلسة دفع يملكها، فينتقل الرقم من متصفح العميل إلى المزوّد ولا يمر عبر أصلنا ولا دالتنا ولا سجلاتنا ولا قاعدة بياناتنا |
| رمز الأمان | **مرفوض**، للسبب نفسه، حتى في خطوة «حوِّل إلى token» |
| تخزين بطاقة لخصم لاحق | **مرفوض.** وإن لزم خصم متكرر، يخزّن المزوّد الـtoken ونخزّن مرجعه فقط |
| رقم بطاقة في بيانات اختبار | **مرفوض.** أرقام الاختبار من وثائق sandbox الخاصة بالمزوّد، ولا رقم حقيقي في fixture أو لقطة شاشة أو سجل أو تذكرة |
| عرض البطاقة التي استخدمها العميل | مسموح من القيمة المقنّعة عند المزوّد فقط. حِمل Kashier يرسل `card.cardInfo.maskedCard`، وهي القيمة الوحيدة المخزَّنة |

ما يجوز أن يخزّنه السجل عن دفعة: اسم المزوّد، ومعرّفات المعاملة والطلب عنده، والمبلغ بالوحدات الصغرى، والعملة، والحالة، والنوع (خصم، استرداد، إلغاء)، والتواقيت، وعلامة البطاقة المقنّعة على الأكثر. ولا الجسم الكامل الذي أرسله المزوّد: فهو يحمل اسم العميل وبريده وهاتفه، وتلك مكانها جداول الـCRM باحتفاظها الخاص (`data-lifecycle-and-privacy`).

وإن احتاج طلب مستقبلي بيانات بطاقة داخل أنظمتنا فعلًا، فتلك أعمال أخرى بنطاق امتثال آخر. ليست ميزة تُضاف هنا، بل قرار للمالك، والجواب اليوم: لا.

**وهذا يسري على البوابات الثلاث.** Paymob وKashier وFawry ملزمة بالحدّ نفسه: مسار يحتاج رقم بطاقة في نموذج نعرضه نحن مرفوض، والرفض هو الجواب، مهما عرضت وثائق تلك البوابة. ولا شيء في مزوّد جديد يعيد فتح هذا.

## إرشادات التنفيذ

### الخطوة 1: تسليم الدفع

1. أنشئ صف الطلب أولًا، داخل مساحة العمل، بمبلغ يُحسب على السيرفر من الكتالوج. مبلغ يرسله العميل عيب: متصفح العميل يرسل ما يشاء.
2. أنشئ جلسة المزوّد من السيرفر بذلك المبلغ والعملة، وبمرجع طلبنا كمرجع طلب التاجر عند المزوّد (يسميه Paymob `special_reference` في الـintention، ويسميه Kashier `merchantOrderId`). هذا المرجع هو ما يجعل المطابقة ممكنة لاحقًا.
3. وجّه المتصفح إلى صفحة المزوّد المستضافة. لا شيء من البطاقة ملك لنا لنراه.
4. يبقى الطلب `pending` حتى يقول callback موثّق أو مطابقة غير ذلك.

### الخطوة 2: معالج الـcallback

الملفات: `api/webhooks/paymob.ts` و`api/webhooks/kashier.ts`، محوّلات رفيعة فوق `api/_lib/payments/*`، بنمط الجسم الخام في `api/webhooks/resend.ts`. والمعالج يفعل هذه الأشياء بهذا الترتيب ولا غيرها.

| # | الخطوة | جواب الفشل |
| --- | --- | --- |
| 1 | اقرأ الجسم الخام (محدود الحجم، كما يفعل `readRawBody` في `api/social/data-deletion.ts` و`api/webhooks/resend.ts`) | 400، ولا شيء يُخزَّن |
| 2 | تحقّق من التوقيع على تلك البايتات بالضبط | 401، ولا شيء يُخزَّن، ويُسجَّل المزوّد والسبب فقط |
| 3 | حلّل الشكل وتحقّق منه | 400 |
| 4 | أدرج مفتاح الحدث؛ وإن كان موجودًا فتوقف | 200، مكرر |
| 5 | في معاملة واحدة: أدرج صف السجل، وطبّق انتقال الطلب شرطيًا، واكتب صف التدقيق | 500، ليعيد المزوّد المحاولة |
| 6 | أجب 200 بعد التثبيت فقط | - |

### الخطوة 3: التحقق من التوقيع، بالحقل أو الترويسة التي يرسلها كل مزوّد فعلًا

**Paymob** يرسل التوقيع كـ**معامل استعلام اسمه `hmac`**، لا كترويسة. وهو HMAC-SHA512 على عشرين حقلًا تُجمَع بترتيب موثّق ثابت دون فواصل، بمفتاح الـHMAC السري من لوحة التحكم. والترتيب يختلف بين نوعي الـcallback: المعالَج يستخدم `obj.id` و`order.id`، والاستجابة تستخدم `id` و`order_id`. اقرأ `https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac/hmac-transaction-callback` قبل كتابة باني النص، واكتبه مصفوفةً مرتّبة صريحة حتى لا يعيد ترتيبها إعادة هيكلة صامتة:

```ts
// The order is the documentation's, not ours. Do not sort, do not join with a separator.
const FIELDS = ['amount_cents','created_at','currency','error_occured','has_parent_transaction',
  'obj.id','integration_id','is_3d_secure','is_auth','is_capture','is_refunded',
  'is_standalone_payment','is_voided','order.id','owner','pending','source_data.pan',
  'source_data.sub_type','source_data.type','success'] as const;
const payload = FIELDS.map((f) => readPath(body, f) ?? '').join('');
const expected = createHmac('sha512', hmacSecret).update(payload).digest('hex');
if (!safeEqual(expected, String(query.hmac ?? ''))) return unauthorized();
```

**Kashier** يرسل التوقيع في ترويسة **`x-kashier-signature`**. وهو HMAC-SHA256 على مصفوفة `data.signatureKeys` مرتّبة أبجديًا، كل زوج مكتوب `key=urlEncoded(value)` ومجموع بـ`&`، بمفتاح **Payment API Key الخاص بالوضع**. وقارن الـdigest الست عشري دون حساسية لحالة الأحرف بـ`safeEqual`.

```ts
const keys = [...body.data.signatureKeys].sort();
const payload = keys.map((k) => `${k}=${encodeURIComponent(String(body.data[k] ?? ''))}`).join('&');
const expected = createHmac('sha256', paymentApiKeyForMode).update(payload).digest('hex');
if (!safeEqual(expected, String(headers['x-kashier-signature'] ?? '').toLowerCase())) return unauthorized();
```

السريان من البيئة ولا افتراضي لأحدهما: سرّ غائب يجيب 503 ولا يقبل شيئًا، كما يرفض `handleSocialCron` حين يكون `CRON_SECRET` غير مضبوط.

### الخطوة 4: جدول منع التكرار والإدراج الذي يجعل الإعادة غير ضارة

```sql
-- proposed: needs the new-table gate, tenant review, and a migration number from the ledger
create table crm.payment_events (
  id                      text primary key,
  workspace_id            text not null references crm.workspaces(id) on delete cascade,
  provider                text not null check (provider in ('paymob','kashier')),
  provider_transaction_id text not null,
  kind                    text not null check (kind in ('pay','authorize','capture','refund','void','reversal','reject')),
  amount_minor            bigint not null check (amount_minor >= 0),
  currency                char(3) not null,
  order_id                text not null,
  received_at             timestamptz not null default now(),
  unique (provider, provider_transaction_id, kind)
);
```

الإدراج هو آلية منع التكرار كلها، و`rowCount` يقرر النتيجة:

```sql
insert into crm.payment_events
  (id, workspace_id, provider, provider_transaction_id, kind, amount_minor, currency, order_id)
values ($1,$2,$3,$4,$5,$6,$7,$8)
on conflict (provider, provider_transaction_id, kind) do nothing
returning id;
```

صفر صفوف يعني أن هذا الحدث عُولج سابقًا: ثبّت، وأجب 200، واخرج. والمفتاح هو معرّف المعاملة عند المزوّد مع النوع، لأن الاسترداد يصل معاملةً خاصة به (Paymob يرسل معاملة ابنًا وcallback على الأب؛ وKashier يرسل `refund` أو `partial_refund` حدثًا مستقلًا). ولا تُفتح المفتاح على طابع زمني أبدًا: إرشاد Stripe نفسه أن أحداثًا مختلفة قد تتشارك قيمة `created`، فلا يصلح الطابع الزمني للحكم على المعالجة.

### الخطوة 5: السجل

```sql
-- proposed, same gate as above
create table crm.payments (
  id                      text primary key,
  workspace_id            text not null references crm.workspaces(id) on delete cascade,
  order_id                text not null,
  provider                text not null check (provider in ('paymob','kashier')),
  provider_transaction_id text not null,
  parent_transaction_id   text,
  kind                    text not null check (kind in ('charge','refund')),
  amount_minor            bigint not null check (amount_minor > 0),
  currency                char(3) not null,
  status                  text not null check (status in ('pending','paid','failed','refunded','partially_refunded','voided')),
  occurred_at             timestamptz not null,
  unique (provider, provider_transaction_id, kind)
);
```

- الإضافة فقط. الاسترداد صف جديد، لا تعديل على الخصم. و`refunded_minor` في الطلب مجموع مشتق يُعاد حسابه في المعاملة نفسها، ولا يتجاوز الخصم.
- انتقالات شرطية، بالشكل نفسه الذي تستخدمه مطالبة النشر: `update ... where id = $1 and workspace_id = $2 and status = $3 returning id`، فلا يطمس `pay` متأخر استردادًا.
- قارن المبلغ والعملة بالطلب قبل الكتابة. عدم التطابق رفض وتنبيه، لا تعديل: `amount_cents` عند Paymob موثّق بالوحدات الصغرى، وحقل Kashier هو `amount` ووحدته يجب تأكيدها من وثائق Kashier نفسها قبل كتابة المقارنة. وإلى أن تُؤكَّد، خزّن ما أرسله المزوّد وقارنه في اختبار على خصم معروف، بدل أن تفترض.
- حالات الطلب التي يستخدمها هذا المستودع: `pending` ← `paid` عند خصم موثّق؛ و`paid` ← `partially_refunded` أو `refunded` من مجموع الاستردادات؛ و`pending` ← `failed` عند فشل قاطع. وحالة `PENDING` من Kashier ليست فشلًا ولا نجاحًا: تُبقي الطلب مكانه، وتحلّها وظيفة المطابقة.

### الخطوة 6: وظيفة المطابقة، والاستعلام الذي يثبت السجل

مُدخل `schedules` يومي (انظر `background-jobs-and-queues`) على نافذة تبدأ من `covered_until` لآخر تشغيل، فيلحق التشغيل المتخطى. وهي idempotent ولا تكتب مالًا.

جهة السجل، لكل مساحة عمل ونافذة:

```sql
select p.order_id, p.provider, p.provider_transaction_id, p.kind,
       p.amount_minor, p.currency, p.status
  from crm.payments p
 where p.workspace_id = $1
   and p.occurred_at >= $2 and p.occurred_at < $3
 order by p.order_id, p.occurred_at;
```

والاتجاه الآخر، وهو الذي يجد الـcallback المفقود: طلب يقول إنه مدفوع وليس خلفه خصم.

```sql
select o.id, o.status, o.total_minor, o.provider_order_reference
  from crm.website_orders o
 where o.workspace_id = $1
   and o.status in ('paid','partially_refunded','refunded')
   and not exists (
     select 1 from crm.payments p
      where p.workspace_id = o.workspace_id and p.order_id = o.id
        and p.kind = 'charge' and p.status in ('paid','partially_refunded','refunded'));
```

(`crm.website_orders` مقترح مع عمل المدفوعات؛ ولا يوجد جدول طلبات في هذا المستودع اليوم.)

وجهة المزوّد، لكل معرّف طلب في النافذة:

| المزوّد | النداء | ما يثبت التطابق |
| --- | --- | --- |
| Kashier | `GET https://api.kashier.io/v3/payment/orders?search=<merchantOrderId>&startDate=...&endDate=...` (live)، و`test-api.kashier.io` في التجربة، مع `Authorization: <secret key>` | `transactions[].reconcilation` و`transactions[].merchantWebhookReconciliation`، وكل منهما `OK` أو `Failed` أو `Not_Exists` أو `NA`. و`OK` يعني أن السجلين متفقان، لا أن المال نجح: اقرأ `status` الخاص بالمعاملة لذلك |
| Paymob | استعلام المعاملة بمعرّف الطلب أو مرجع طلب التاجر (`special_reference`)، أو بمعرّف المعاملة، مع `auth_token` من Authentication Request | `amount_cents` و`success` و`is_refunded` و`refunded_amount_cents` و`is_voided` مقارنةً حقلًا بحقل بصف السجل |

مخرَج الوظيفة تقرير، والتقرير يُخزَّن ليكون «طابقنا» استعلامًا لا ادعاءً:

```sql
-- proposed
insert into crm.reconciliation_runs
  (id, workspace_id, provider, covered_from, covered_until, checked, matched, mismatched, missing_locally, missing_at_provider, ran_at)
values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now());
```

قواعد الوظيفة: عدم التطابق حادث بمالك مسمّى، لا تصحيح تلقائي؛ وفشل الوظيفة نفسها ظاهر (مقياس أو تنبيه، `observability`)؛ ولا تُسجَّل مبالغ بجوار اسم عميل.

### الخطوة 7: ماذا يحدث حين يضيع webhook

callback لم يصل وcallback وصل متأخرًا يجب أن ينتهيا إلى الموضع نفسه: الطلب يُحلّ بالمطابقة، لا بالأمل.

| المزوّد | إعادة المحاولة عنده | الاسترجاع عندنا | ما يراه العميل في الأثناء |
| --- | --- | --- | --- |
| Kashier | سجلات التسليم تُظهر `pending` و`delivered` و`retrying` و`failed` مع `attempts` واستجابات كل محاولة، ونقطة إعادة إرسال لكل سجل (محدودة المعدل، 429 عند التكرار) | اقرأ سجل التسليم، أو أعد إرساله، أو طابق الطلب | «بانتظار التأكيد»، لا «مدفوع» |
| Paymob | صفحات الـcallback المفتوحة في 2026-12-22 توثّق الـcallbacks والـHMAC ولا تذكر سياسة إعادة محاولة ولا واجهة سجلات تسليم | استعلام المعاملة بمعرّف الطلب، ولهذا وظيفة المطابقة هي الكاشف الوحيد | «بانتظار التأكيد» |
| Stripe (المرجع للسلوك الصحيح، وغير مستخدم هنا) | يعيد محاولة الأحداث غير المسلَّمة حتى ثلاثة أيام؛ وواجهة List Events مع `delivery_success=false` تعيد تشغيل تراكم داخل نافذة 30 يومًا | إعادة التشغيل من قائمة الأحداث ثم المطابقة | «بانتظار التأكيد» |

وتتبع ثلاث قواعد: لا يُحلّ callback مفقود بالثقة في المتصفح؛ ولا يُعلَّم طلب مدفوعًا بتعديل بشري لصف، بل بتشغيل مطابقة يسجّل السبب؛ وحالة الانتظار يجب أن تكون حالة شاشة حقيقية، لأنها الحالة التي سيكون فيها العميل حين يختل شيء.

### الخطوة 8: الاسترداد والاسترداد الجزئي

- الاسترداد صف سجل خاص به، بمعرّف معاملة عند المزوّد، ولا يُعدَّل صف الخصم أبدًا.
- الاستردادات الجزئية تراكمية حتى استنفاد الخصم: مجموع صفوف الاسترداد يساوي الخصم ولا يتجاوزه. ويوثّق Paymob أن الاسترداد لا يتجاوز الأصل وأن الجزئي ممكن حتى المبلغ الكامل، وأن واجهته تأخذ `transaction_id` و`amount_cents`.
- يرسل Paymob callbacks على معاملة الأب مع `is_refunded: true`، وتحمل معاملة الاسترداد `parent_transaction`، فـ`parent_transaction_id` في السجل هو الرابط.
- يرسل Kashier `refund` و`partial_refund` حدثين منفصلين، وتحذّر وثائقه أن اشتراك webhook على `refund` لا يسلّم `partial_refund`. اشترك في الاثنين، ولا تفرّع على اسم الحدث وحده: اقرأ `data.status`.
- الاسترداد يُنفَّذ من السيرفر بمفتاح idempotency خاص بنا (المعرّف الداخلي للاسترداد)، فلا يستردّ نقرة مزدوجة مرتين.
- الاسترداد الكامل لا يحذف الطلب. ينقله إلى `refunded`، ويبقى التاريخ.

### الخطوة 9: التجربة مقابل الإنتاج، كقاعدة بيئة

| القاعدة | Kashier | Paymob |
| --- | --- | --- |
| المفاتيح مرتبطة بالوضع | أربعة مفاتيح: Payment API Key وSecret Key للتجربة، والزوج نفسه للإنتاج؛ مفاتيح التجربة بادئتها `ksk_test_`، ومفاتيح الإنتاج `ksk_live_` وتُعرض مرة واحدة | Secret Key وPublic Key خاصان بالوضع (مفتاح تبديل live/test يغيّر القيمة والبادئة)؛ **وAPI Key هو نفسه في الوضعين** |
| المضيفون يختلفون | `test-api.kashier.io` و`test-fep.kashier.io` مقابل `api.kashier.io` و`fep.kashier.io`؛ وصفحة الدفع على المضيف نفسه مع معامل `mode` | الواجهة نفسها في الوضعين؛ والوضع يأتي من المفتاح |
| مفتاح التوقيع يتبع الوضع | توقيعات إعادة التوجيه والـwebhook تُحسب بـPayment API Key الخاص بالوضع | سرّ الـHMAC لكل تكامل ولكل وضع |
| النتيجة هنا | لأن API Key عند Paymob مشترك، **الوضع يُثبَّت بقيمة إعداد صريحة مع مجموعة المفاتيح، ولا يُستنتج من شكل المفتاح** | كذلك |

- مفتاح إنتاج لا يوجد إلا في بيئة الإنتاج. النشرات التجريبية والتطوير المحلي تأخذ مفاتيح تجربة أو لا شيء (`security-review`: المعاينة ليست الإنتاج).
- خصم بوضع التجربة في الإنتاج عيب؛ وخصم حقيقي أثناء اختبار حادث يشمل استردادًا وتقريرًا.
- تحقّق من كل وسيلة دفع مرة واحدة، حقيقيًا، بأصغر مبلغ تقبله الوسيلة، ثم استردّه فورًا. توصي قائمة Kashier للانتقال للإنتاج بهذا بالضبط، لأن وسائل الـsandbox تختلف عن الحقيقية وبعض النتائج لا يمكن إنتاجها في التجربة.
- الوضع يُسجَّل على كل صف سجل (عمود `mode` أو قيمة مزوّد مستقلة)، فلا يخلط تقرير بين مال تجربة ومال إنتاج.

## Fawry: مدعوم وغير مدمج

حسم المالك مجموعة البوابات: Paymob وKashier وFawry، في 2026-12-22. فـFawry بوابة يبيعها المنتج ولا يدمجها بعد، وحالتها الصادقة: **لا كود، ولا وثائق مفتوحة، ولا قاعدة مذكورة هنا.** وما يلي ما يجب الإجابة عنه من وثائق Fawry الحالية قبل كتابة سطر كود واحد، ومالك كل إجابة هو من يملك عمل المدفوعات.

| # | السؤال الذي يجب أن يُجاب أولًا | لماذا يمنع الكود |
| --- | --- | --- |
| 1 | ما الذي يوقّع الـcallback، بأي خوارزمية وسرّ، وهل يصل في ترويسة أم معامل استعلام؟ وما اسم ذلك السرّ في لوحتهم؟ | الخطوة الأولى في المعالج لا تُكتب بلا هذا. ومخطط مخمَّن إما يقبل تزويرًا أو يرفض مدفوعات حقيقية، وكلاهما أسوأ من عدم الإطلاق |
| 2 | إن كان التوقيع يغطي تسلسلًا، فبأي ترتيب حقول، وبأي فاصل، وكيف تُرمَّز القيم الغائبة؟ | ترتيب Paymob ثابت ويختلف بين نوعي callback عنده. وترتيب مخمَّن لا يتحقق من شيء، ويظهر فشله كأن «كل callback مزوّر» |
| 3 | أي قيم حالة تعني بالضبط: مدفوع، فاشل، معلّق، مسترد، مسترد جزئيًا، ملغى؟ | انتقالات السجل الشرطية وحالات الطلب تحتاج القيم الحرفية. و`PENDING` يُقرأ مدفوعًا مال لم نقبضه |
| 4 | هل الاسترداد معاملة منفصلة بمعرّفها، أم حقل على الخصم؟ وهل الاسترداد الجزئي حدث مستقل؟ | يقرر مفتاح منع التكرار في `crm.payment_events`، وهل callback الاسترداد يحدّث صف الأب أم يدرج صفه |
| 5 | ما الذي يحدد callback معادًا: معرّف معاملة، أم معرّف حدث، أم مرجع قدمناه نحن عند الدفع؟ | القيد الفريد على `payment_events`. وبلا هذا يكون الإعادة خصمًا ثانيًا في السجل |
| 6 | أي مضيفات وأي مفاتيح تفصل التجربة عن الإنتاج، وهل مفتاح التوقيع مرتبط بالوضع؟ | قاعدة البيئة. وAPI Key المشترك عند Paymob هو الدليل على أن هذا لا يُفترض من شكل المفتاح |

وإلى أن تُجاب تلك الستة وتُسجَّل هنا، فالحالة:

- Fawry يظهر في جدول المزوّدين دون مسار كود يختاره.
- صفحة دفع تطلب Fawry تُرفض برمز خطأ ثابت، ولا يخدمها مزوّد آخر بصمت. وخصم شخص عبر بوابة لم يخترها أسوأ من رفض الطلب.
- لا يُكتب أي اسم حقل أو حالة أو ترويسة خاصة بـFawry في السجل أو جدول الأحداث أو المعالج «لاحقًا». والعنصر النائب الذي يشبه القرار هو كيف ينجو مخطط خاطئ من المراجعة.
- الأسئلة الستة، حين تُحصَّل، تصل مع رابط وثيقتها وتاريخ فتحها، كما تفعل كل دعوى مزوّد أخرى في هذه المهارة.

## أنماط مرفوضة

- تعليم طلب مدفوعًا من إعادة التوجيه التي يعود عليها العميل.
- التحقق من التوقيع بعد تحليل الجسم، أو التحقق من جسم أعيد تسلسله بدل البايتات المستلمة.
- الثقة بـ`event` أو حقل «success» بدل حقل الحالة الموثّق.
- فتح مفتاح منع التكرار على طابع زمني أو بريد عميل أو مبلغ.
- استرداد يعدّل صف الخصم، أو «إصلاح» يحدّث مبلغًا في السجل مكانه.
- إعادة محاولة خصم نتيجته غير مؤكدة بدل مطابقته.
- تخزين حِمل المزوّد كاملًا لأنه مريح، ومعه اسم العميل وبريده وهاتفه.
- افتراض أن `amount` عند Kashier و`amount_cents` عند Paymob بالوحدة نفسها.
- مفتاح تبديل تجربة/إنتاج منفَّذ كـ«تذكّر تغيير متغير البيئة».
- وظيفة مطابقة تصحّح المال تلقائيًا، أو وظيفة لا يرى أحد فشلها.
- اسم حقل أو حالة أو ترويسة خاصة بـFawry يُكتب في الكود أو جدول أو fixture قبل فتح وثائقها والإجابة عن الأسئلة الستة.

## اعتبارات أمنية

- الـcallback نقطة عامة غير موثّقة تغيّر المال. التوقيع أولًا، ومساحة العمل من مرجع الطلب، لا من حقل مساحة عمل داخل الحِمل.
- سرّا المزوّدين على السيرفر فقط، في بيئة المنصة، ولا في متغير `VITE_` أو `NEXT_PUBLIC_`، ولا في حزمة عميل، ولا في سطر سجل أو تذكرة.
- مقارنة الـHMAC بزمن ثابت (`safeEqual`)؛ و`===` على سرّ ملاحظة أمنية.
- حِمل الـcallback مدخل غير موثوق حتى بعد نجاح التوقيع: تحقّق من الشكل باصطلاحات Zod في المشروع وارفض الأنواع المجهولة.
- المبالغ وأقنعة البطاقات وأسماء العملاء لا تدخل تسميات المقاييس. وقاعدة `observability` في التسميات المحدودة تنطبق والمال في اللعبة.
- الاسترداد حركة مال ويحتاج سلطة المالك كأي حركة أخرى: الوكيل يجهّز، والمالك يوافق، والسجل يوثّق من طلب.
- لا تُجرِ خصمًا حقيقيًا «لتجربة إن كان يعمل». الـsandbox موجود، وأصغر مبلغ حقيقي للتحقق من الوسيلة فقط.

## الاختبار والتحقق

| الادعاء | الدليل |
| --- | --- |
| الإعادة غير ضارة | أرسل الحِمل الموقّع نفسه مرتين؛ وأثبت صفًا واحدًا في `payment_events` وصفًا واحدًا في السجل و200 في المرتين |
| الحِمل المزوّر مرفوض | أرسل بـHMAC خاطئ أو ترويسة خاطئة؛ وأثبت 401 وصفر صفوف |
| الجسم المعدَّل مرفوض | غيّر حقلًا بعد التوقيع؛ وأثبت 401 |
| التسليم غير المرتّب لا يفسد الحالة | أرسل callback الاسترداد قبل callback الخصم؛ وأثبت أن الانتقال الشرطي يرفض وأن السجل يحمل الصفين |
| عدم تطابق المبلغ مرفوض | أرسل callback بمبلغ يختلف عن الطلب؛ وأثبت رفضًا وسجلًا يستحق تنبيهًا، لا تعديلًا |
| الـcallback المفقود يُكتشف | ازرع طلبًا مدفوعًا بلا صف سجل، وشغّل استعلام المطابقة، وأثبت ظهوره في تقرير عدم التطابق |
| التجربة والإنتاج لا يختلطان | أثبت غياب مفتاح الإنتاج عن بيئة المعاينة، وأن صف وضع التجربة موسوم كذلك |

شغّل `pnpm run test` و`pnpm run typecheck`، ولأي شيء يمس المخطط `pnpm run db:migrate:dry`. ونداءات الـsandbox تُجرى على مضيفي الاختبار عند المزوّدين فقط؛ ويذكر التقرير أي النداءات أُجريت وأيها لم يُجرَ.

## تعريف الإنجاز

- [ ] لا بيانات بطاقة تصل إلى هذا الكود عبر المسار، والمسار سطح مستضاف أو مملوك للمزوّد.
- [ ] التوقيع يُتحقق على البايتات الخام قبل التحليل، بالحقل أو الترويسة التي يرسلها المزوّد فعلًا، وبمقارنة زمن ثابت.
- [ ] كل callback يُدرَج تحت مفتاح فريد عند المزوّد، والمكرر يعيد 200 دون أثر ثانٍ.
- [ ] السجل إضافة فقط، والمبالغ أعداد صحيحة بالوحدات الصغرى، والعملة مخزَّنة ومقارَنة.
- [ ] الاسترداد صف خاص به، والجزئي مجموعه لا يتجاوز الخصم، والخصم لا يُعدَّل.
- [ ] وظيفة المطابقة موجودة وidempotent وتلحق من نافذتها الأخيرة وتخزّن تقريرها ولا تغيّر مالًا.
- [ ] الـwebhook المفقود له مسار استرجاع مذكور لكل مزوّد، وشاشة العميل تقول «بانتظار التأكيد» حتى يُحلّ.
- [ ] مفاتيح التجربة والإنتاج مفصولة بالإعداد، ومسجّلة على كل صف، وغائبة عن المعاينة.
- [ ] انتقال الطلب شرطي ومُختبَر ضد تسليم غير مرتّب.
- [ ] Fawry إما غائب عن الكود، أو أسئلته الستة مجابة برابط وثيقة وتاريخ ومسجّلة في هذه المهارة.

## مراجع خارجية

فُتحت في 2026-12-22. والتاريخ بين قوسين هو «Last Updated Date» المذكور في الصفحة نفسها حيث تذكره.

- Paymob، [HMAC](https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac) [2026-06-01]: الـcallback يحمل معامل استعلام اسمه HMAC؛ أعِد حسابه بالبيانات المستلمة وسرّ الـHMAC وقارن. مصدر قاعدة «معامل استعلام لا ترويسة».
- Paymob، [HMAC Transaction Callback](https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac/hmac-transaction-callback) [2026-06-01]: الحقول العشرون وترتيبها الثابت، وفرق `obj.id`/`order.id` مقابل `id`/`order_id`، وSHA-512. مصدر قائمة الحقول أعلاه.
- Paymob، [Overview](https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac) و[Transaction callbacks](https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/transaction-callbacks) [2026-06-01]: المعالَج مقابل الاستجابة، والحقول `id` و`success` و`order.id` و`is_refunded` و`refunded_amount_cents` و`is_voided` و`is_captured`، وعدم تحديث الطلب من callback الاستجابة لأن العميل قد لا يكمل إعادة التوجيه. مصدر قاعدة «إعادة التوجيه ليست دفعًا».
- Paymob، [Refund](https://developers.paymob.com/paymob-docs/payments-and-features/managing-payments/refund) [2026-06-01] و[Refund API](https://developers.paymob.com/paymob-docs/developers/manage-payment-apis/refund) [2026-06-28]: استرداد كامل وجزئي، والمبلغ لا يتجاوز الأصل، والجزئي حتى الكامل، و`transaction_id` مع `amount_cents`، وcallbacks على معاملة الأب مع `is_refunded`، و`parent_transaction` على الاسترداد. مصدر قواعد الاسترداد.
- Paymob، [Getting integration credentials](https://developers.paymob.com/paymob-docs/need-help/setup-guides/getting-integration-credentials): المفتاحان السري والعام خاصان بالوضع ببادئتي live/test، و**API Key نفسه في البيئتين**. مصدر قاعدة تثبيت الوضع.
- Paymob، [Transaction inquiry by order id or reference](https://developers.paymob.com/paymob-docs/developers/transaction-inquiry-apis/transaction-inquiry/by-order-id-or-reference) [2026-06-28]: استرجاع آخر معاملة بمعرّف الطلب أو مرجع طلب التاجر مع auth token، وإرجاع `amount_cents` و`success` و`is_refunded` و`is_voided`. مصدر جهة Paymob في المطابقة. **ولم تُوجد سياسة إعادة محاولة ولا واجهة سجلات تسليم في صفحات Paymob المفتوحة**، ولهذا تُذكر وظيفة المطابقة كاشفًا وحيدًا.
- Kashier، [Webhooks](https://developers.kashier.io/docs/webhooks): كائن الحدث، والتوجيه بـ`data.status` لا بـ`event`، والتوقيع على `data.signatureKeys` بـPayment API Key مقارنةً بـ`x-kashier-signature`. مصدر اسم الترويسة وقاعدة الحالة.
- Kashier، [Webhook payloads](https://developers.kashier.io/docs/webhooks/payloads): أنواع الأحداث الثمانية ومنها `refund` و`partial_refund`، وشكل الحِمل، و`signatureKeys`، و`card.cardInfo.maskedCard`. مصدر قاعدة البطاقة المقنّعة وحدها.
- Kashier، [Webhook management](https://developers.kashier.io/docs/webhooks/manage): سجلات تسليم بحالات `pending` و`delivered` و`retrying` و`failed` و`attempts` واستجابات كل محاولة؛ ونقطة إعادة إرسال بحد 429؛ واشتراك `refund` لا يغطي `partial_refund`. مصدر مسار استرجاع الـwebhook المفقود وقاعدة الاشتراك في الاثنين.
- Kashier، [Going live](https://developers.kashier.io/docs/get-started/going-live): أربعة مفاتيح مرتبطة بالوضع، و`ksk_test_`/`ksk_live_`، ومضيفا التجربة والإنتاج، وعرض مفاتيح الإنتاج مرة واحدة مع قائمة IP، ومفتاح التوقيع يتبع الوضع، والنصيحة بالتحقق من كل وسيلة حقيقيًا بأصغر مبلغ ثم استرداده. مصدر جدول التجربة/الإنتاج.
- Kashier، [Order reconciliation](https://developers.kashier.io/docs/accept-payments/order-reconciliation): واجهة الطلبات للتجربة والإنتاج، وحكما `reconcilation` و`merchantWebhookReconciliation` بالقيم `OK` و`Failed` و`Not_Exists` و`NA`، مع تحذير أن `OK` يعني الاتفاق لا النجاح. مصدر المقارنة وكتابة الحقل.
- Stripe، [Idempotent requests](https://docs.stripe.com/api/idempotent_requests): مفتاح يولّده العميل حتى 255 حرفًا، والنتائج تُحفظ 24 ساعة على الأقل في API v1، والمفتاح المعاد بعد الحذف يُعامل جديدًا. مصدر قاعدة أن المفتاح يُخزَّن بنافذة احتفاظ لا يُفترض.
- Stripe، [Webhook best practices](https://docs.stripe.com/webhooks/best-practices): لا ضمان للترتيب، و`created` بالثواني لا يقرر الترتيب ولا المعالجة السابقة، ومعرّفات الأحداث المعالجة هي وسيلة تمييز المكرر. مصدر قاعدة «لا مفتاح على طابع زمني».
- Stripe، [Manage webhook endpoints](https://docs.stripe.com/webhooks/signature): إعادة المحاولة حتى ثلاثة أيام، وواجهة List Events مع `delivery_success=false` لمعالجة التراكم داخل نافذة 30 يومًا. مصدر السلوك المرجعي في جدول الـwebhook المفقود.

## مهارات مرتبطة

`background-jobs-and-queues` لجدول المطابقة وقواعد إعادة المحاولة، و`database-operations` لصف التدقيق في المعاملة ومسار الاستعادة، و`security-review` لحدّ الثقة والتعامل مع الأسرار، و`tenant-boundaries` لشرط مساحة العمل في كل عبارة على السجل، و`observability` للإشارة التي يُنتجها عدم التطابق، و`data-lifecycle-and-privacy` لمدة الاحتفاظ بالسجل ومفاتيح الأحداث، و`decision-records` حين يحسم المالك مزوّدًا أو مدة احتفاظ.
