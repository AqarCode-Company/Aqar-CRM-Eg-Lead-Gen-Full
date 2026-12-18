import { LegalSection, LegalShell } from './LegalShell';
import { LEGAL } from './legalConfig';

/**
 * Where Meta's confirmation URL lands. It shows the code back so the person can keep it, and says
 * what happens next without claiming the deletion is already done.
 */
export function DataDeletionConfirmed() {
  const code = new URLSearchParams(window.location.search).get('code') ?? '';
  return (
    <LegalShell title="تم استلام طلب حذف البيانات">
      <LegalSection title="رمز التأكيد">
        {code ? (
          <p>
            رمز طلبك هو <span className="font-mono text-[var(--foreground)]">{code}</span>. احتفظ به
            للرجوع إليه.
          </p>
        ) : (
          <p>لم يصل رمز مع هذا الرابط. إن وصلك رمز في صفحة سابقة فاستخدمه عند التواصل معنا.</p>
        )}
      </LegalSection>

      <LegalSection title="ما يحدث بعد ذلك">
        <p>
          نحذف الحساب المرتبط ورموز الوصول الخاصة به والرسائل والتعليقات المسحوبة منه وبيانات منشوراته،
          وننفّذ ذلك خلال 30 يومًا كحد أقصى. لن نستطيع استرجاع ما حُذف بعد تنفيذ الطلب.
        </p>
      </LegalSection>

      <LegalSection title="ملاحظة">
        <p>
          إزالة التطبيق من فيسبوك لا تحذف حسابك في {LEGAL.product} إن كان لديك حساب مستقل؛ لحذف
          الحساب نفسه استخدم صفحة{' '}
          <a className="text-[var(--accent-text)]" href="/data-deletion">
            حذف البيانات
          </a>
          .
        </p>
      </LegalSection>
    </LegalShell>
  );
}
