import { LegalContact, LegalSection, LegalShell } from './LegalShell';
import { LEGAL } from './legalConfig';

/**
 * How a person gets their data deleted, and what actually happens to it.
 *
 * Two routes, because Meta requires the first one to exist: removing the app in Facebook sends us a
 * signed request that we record and act on. The second route is for anyone who no longer has the
 * app installed and still wants their data gone.
 */
export function DataDeletion() {
  return (
    <LegalShell title="حذف البيانات">
      <LegalSection title="الطريقة الأولى: من داخل فيسبوك">
        <p>
          افتح إعدادات حسابك في فيسبوك، ثم «التطبيقات والمواقع»، ثم اختر {LEGAL.product} واضغط «إزالة».
          عند الإزالة ترسل فيسبوك إلينا طلبًا موقّعًا، ونسجّله ونحذف ما يخصّ حسابك، ونعطيك رمز تأكيد
          يظهر في صفحة التأكيد التي تفتح بعد الطلب.
        </p>
      </LegalSection>

      <LegalSection title="الطريقة الثانية: طلب مباشر">
        <p>
          أرسل طلبًا يذكر اسم الحساب أو البريد المستخدم في النظام وصفحة فيسبوك أو حساب إنستجرام المرتبط،
          وسنؤكد الاستلام ثم ننفّذ الحذف. الطلب لا يحتاج تسجيل دخول.
        </p>
        {LEGAL.supportEmail ? (
          <p>
            عنوان الطلبات:{' '}
            <a className="text-[var(--accent-text)]" href={`mailto:${LEGAL.supportEmail}`}>
              {LEGAL.supportEmail}
            </a>
          </p>
        ) : (
          <p>
            عنوان استقبال الطلبات لم يُضبط بعد على هذه النسخة، ولن نضع عنوانًا غير حقيقي. حتى يُضبط،
            استخدم الطريقة الأولى من داخل فيسبوك.
          </p>
        )}
      </LegalSection>

      <LegalSection title="ما يُحذف">
        <p>
          الحساب المرتبط (صفحة فيسبوك أو حساب إنستجرام) ورموز الوصول المشفّرة الخاصة به، والرسائل
          والتعليقات التي سُحبت منه إلى صندوق الردود، وبيانات المنشورات والإحصاءات المسجّلة له.
        </p>
      </LegalSection>

      <LegalSection title="ما يبقى">
        <p>
          ما لا يخصّ حسابك المحذوف: بيانات عملاء أدخلتها بنفسك وتبقى في مساحة عمل مستقلة، وسجلات
          محاسبية أو قانونية يلزمنا الاحتفاظ بها. نوضّح لك عند الطلب ما سيبقى بالتحديد.
        </p>
      </LegalSection>

      <LegalSection title="المدة">
        <p>
          ننفّذ الطلب ونؤكده خلال 30 يومًا كحد أقصى من استلامه، ونرجع إلى نفس وسيلة التواصل التي جاء
          منها الطلب.
        </p>
      </LegalSection>

      <LegalContact />
    </LegalShell>
  );
}
