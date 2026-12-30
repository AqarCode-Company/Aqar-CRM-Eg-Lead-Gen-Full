import type { Locale } from '@aqar/i18n';

/** Editable questions, not assertions about a hotel or published market data. */
const questions: Record<Locale, readonly string[]> = {
  en: [
    'Which property types and locations are in scope, and how are segments defined?',
    'How many properties and rooms can be verified in each segment, and by which sources?',
    'Who operates the property, who makes purchasing decisions, and who pays?',
    'Which reservation, reception or housekeeping problems do operators report?',
    'Which PMS, booking, channel and point-of-sale systems are in use?',
    'How do distribution channels, seasonality and direct bookings vary by segment?',
    'Which competitors offer relevant systems, and what evidence supports their coverage?',
    'What prices, billing units, dates and inclusions can be verified for competing offers?',
    'Which integrations, operating constraints or regulations need confirmation?',
    'Which problems merit a pilot, and what evidence would demonstrate value?',
  ],
  ar: [
    'إيه أنواع المنشآت والمواقع اللي بنبحثها، وإزاي بنحدد كل شريحة؟',
    'كام منشأة وغرفة نقدر نتحقق منها في كل شريحة، وإيه مصادرنا؟',
    'مين بيشغّل المنشأة، ومين بياخد قرار الشراء، ومين بيدفع؟',
    'إيه مشاكل الحجز أو الاستقبال أو التدبير الفندقي اللي بيذكرها المشغّلون؟',
    'إيه أنظمة إدارة الفندق والحجز والقنوات ونقاط البيع المستخدمة حاليًا؟',
    'إزاي قنوات التوزيع والموسمية والحجز المباشر بتختلف بين الشرائح؟',
    'مين المنافسين اللي بيقدموا أنظمة مناسبة، وإيه الدليل على تغطيتها؟',
    'إيه الأسعار ووحدات الفوترة والتواريخ والمشمولات اللي نقدر نتحقق منها؟',
    'إيه التكاملات وقيود التشغيل أو القواعد اللي محتاجين نتأكد منها؟',
    'إيه المشاكل المناسبة لتجربة أولية، وإيه الدليل اللي يثبت قيمتها؟',
  ],
};

export function hospitalityQuestions(locale: Locale): string[] {
  return [...questions[locale]];
}
