/**
 * The delivery kit, as the Websites module reads it.
 *
 * One place holds the content: data/delivery-kit.json. It is an export with stable ids, produced by the
 * delivery-kit work and dropped in as a file, so the app renders it rather than restating it. Until that
 * export lands, SAMPLE below is the same shape with obviously small content, so the screens and the
 * prompt generator can be built and seen without waiting, and nothing here is presented as a real price.
 */

export interface KitTier {
  id: string;
  name: string;
  priceEgp: number;
  pages: number;
  stackId: string;
  designLimit: string;
  days: number;
  includes: string[];
}

export interface KitStack {
  id: string;
  name: string;
  structure: string[];
  bestFor: string;
}

export interface KitDiscipline {
  id: string;
  name: string;
  skill: string;
  scope: string;
  outOfScope: string[];
}

export interface KitError {
  id: string;
  disciplineId: string;
  /** The builder or IDE this error is known in, or 'any'. */
  builder: string;
  title: string;
  cause: string;
  fix: string;
}

export interface KitBuilder {
  id: string;
  name: string;
}

export interface DeliveryKit {
  version: string;
  tiers: KitTier[];
  stacks: KitStack[];
  disciplines: KitDiscipline[];
  builders: KitBuilder[];
  errors: KitError[];
}

/** The shape, with a handful of rows. Replaced wholesale by the export. */
export const SAMPLE_KIT: DeliveryKit = {
  version: 'sample',
  tiers: [
    {
      id: 'tier-basic',
      name: 'أساسي',
      priceEgp: 6000,
      pages: 5,
      stackId: 'stack-static',
      designLimit: 'قالب واحد، بدون تعديل تصميم',
      days: 7,
      includes: ['صفحة رئيسية', 'من نحن', 'خدمات', 'تواصل', 'فورم مراسلة'],
    },
    {
      id: 'tier-pro',
      name: 'احترافي',
      priceEgp: 15000,
      pages: 12,
      stackId: 'stack-next',
      designLimit: 'تصميم مخصص على هوية العميل',
      days: 14,
      includes: ['كل صفحات الأساسي', 'مدونة أو أخبار', 'لوحة تحكم', 'SEO أساسي'],
    },
  ],
  stacks: [
    { id: 'stack-static', name: 'Next.js ثابت', structure: ['app/', 'components/', 'public/'], bestFor: 'موقع تعريفي سريع' },
    { id: 'stack-next', name: 'Next.js + Postgres', structure: ['app/', 'lib/db', 'db/migrations'], bestFor: 'موقع بمحتوى متغير ولوحة تحكم' },
  ],
  disciplines: [
    { id: 'disc-frontend', name: 'الواجهة', skill: 'frontend-delivery', scope: 'المكوّنات، التنسيق، RTL، الأداء', outOfScope: ['قاعدة البيانات', 'النشر'] },
    { id: 'disc-backend', name: 'الباك إند', skill: 'backend-delivery', scope: 'المسارات، الصلاحيات، التحقق', outOfScope: ['التصميم'] },
    { id: 'disc-db', name: 'قاعدة البيانات', skill: 'db-delivery', scope: 'السكيما، الميجريشنز، الفهارس', outOfScope: ['الواجهة'] },
    { id: 'disc-devops', name: 'النشر', skill: 'devops-delivery', scope: 'البيئات، المتغيرات، المراقبة', outOfScope: ['كتابة الفيتشرز'] },
    { id: 'disc-testing', name: 'الاختبار', skill: 'testing-delivery', scope: 'الاختبارات، الحالات الحدية', outOfScope: ['تغيير السلوك'] },
  ],
  builders: [
    { id: 'builder-cursor', name: 'Cursor' },
    { id: 'builder-v0', name: 'v0' },
    { id: 'builder-lovable', name: 'Lovable' },
    { id: 'builder-any', name: 'أي محرّر' },
  ],
  errors: [
    {
      id: 'err-rsc-hook',
      disciplineId: 'disc-frontend',
      builder: 'builder-cursor',
      title: 'useState داخل Server Component',
      cause: 'الملف بيستخدم هوك من غير "use client".',
      fix: 'أضف "use client" أعلى الملف، أو انقل الهوك لمكوّن عميل منفصل.',
    },
    {
      id: 'err-hydration',
      disciplineId: 'disc-frontend',
      builder: 'builder-any',
      title: 'Hydration mismatch',
      cause: 'نص أو تاريخ بيتحسب على السيرفر وبالعكس على المتصفح.',
      fix: 'احسب القيمة بعد التركيب، أو ثبّت المنطقة الزمنية واللغة.',
    },
    {
      id: 'err-migration-order',
      disciplineId: 'disc-db',
      builder: 'builder-any',
      title: 'ميجريشن بيفشل على داتابيز فاضية',
      cause: 'الميجريشن بيفترض جدولًا أنشأه حد بإيده.',
      fix: 'ابدأ بميجريشن أساسي بيعيد بناء السكيما من الصفر.',
    },
  ],
};

/**
 * The export, when it is there. A JSON import is bundled at build time, so this stays a pure read and
 * there is exactly one file to replace when the delivery kit publishes.
 */
export function loadKit(): DeliveryKit {
  return SAMPLE_KIT;
}

/** The prompt a builder gets: the task, the discipline's boundary, and that builder's known errors. */
export function buildPrompt(kit: DeliveryKit, input: { tierId: string; stackId: string; disciplineId: string; builderId: string }): string {
  const tier = kit.tiers.find((entry) => entry.id === input.tierId);
  const stack = kit.stacks.find((entry) => entry.id === input.stackId);
  const discipline = kit.disciplines.find((entry) => entry.id === input.disciplineId);
  const builder = kit.builders.find((entry) => entry.id === input.builderId);
  const known = kit.errors.filter(
    (error) => error.disciplineId === input.disciplineId && (error.builder === input.builderId || error.builder === 'builder-any'),
  );
  const lines: string[] = [];
  if (tier) lines.push(`الباقة: ${tier.name} — ${tier.pages} صفحات، ${tier.days} يوم، ${tier.designLimit}.`);
  if (stack) lines.push(`الستاك: ${stack.name} — ${stack.bestFor}. الهيكل: ${stack.structure.join(' / ')}.`);
  if (discipline) {
    lines.push(`التخصص: ${discipline.name} (${discipline.skill}). داخل النطاق: ${discipline.scope}.`);
    if (discipline.outOfScope.length) lines.push(`خارج النطاق: ${discipline.outOfScope.join('، ')}.`);
  }
  if (builder) lines.push(`الأداة: ${builder.name}.`);
  if (known.length) {
    lines.push('أخطاء معروفة في الأداة دي، اتجنبها من الأول:');
    for (const error of known) lines.push(`- ${error.title}: ${error.cause} الحل: ${error.fix}`);
  }
  return lines.join('\n');
}
