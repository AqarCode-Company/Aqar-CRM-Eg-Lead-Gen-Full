import { useMemo } from 'react';
import type { Quote } from './pricing';
import { buildProposal, lineLabel, type ProposalDoc } from './proposal';
import { KIT, addonUnitSuffix } from './websitesData';

/**
 * The proposal the client actually reads, in Arabic or English.
 *
 * It is a document, not a screen: light paper, one column, every figure traced back to the quote. The
 * reference is issued, never computed here: a proposal that has been recorded prints the number the
 * database gave it, and one that has not says it is a draft, because a number nobody issued is a number
 * no one can look up. The discount prints with its reason and the name of whoever gave it, because a
 * client who sees a deduction with no explanation asks about it.
 */
type Lang = 'ar' | 'en';

const COPY: Record<Lang, Record<string, string>> = {
  ar: {
    documentTitle: 'عرض سعر',
    preparedFor: 'مُقدَّم إلى',
    number: 'رقم العرض',
    issued: 'تاريخ الإصدار',
    validUntil: 'ساري حتى',
    scope: 'نطاق العمل',
    price: 'السعر',
    subtotal: 'الإجمالي قبل الخصم',
    discount: 'خصم',
    total: 'إجمالي المشروع (مرة واحدة)', monthly: 'الإجمالي الشهري', yearly: 'الإجمالي السنوي', hourly: 'أسعار الساعة خارج الإجماليات.',
    payment: 'الدفع',
    vat: 'الأسعار غير شاملة ضريبة القيمة المضافة (14%). مفيش رقم تسجيل ضريبي معلن، فمفيش ضريبة مضافة على العرض.',
    notes: 'ملاحظات',
    validity: 'العرض ساري حتى',
    currency: 'ج.م',
    pages: 'الصفحات',
    timeline: 'المدة',
    revisions: 'جولات التعديل',
    days: 'يوم',
    rounds: 'جولات',
    stageContract: 'عند التعاقد',
    stageReview: 'عند نسخة المراجعة',
    stageLaunch: 'عند الإطلاق',
    stageDelivery: 'عند التسليم',
    noClient: 'العميل',
    draftBadge: 'مسودة — لم يصدر بعد',
    draftNote: 'العرض ده مسودة. الرقم بيتصدر لما العرض يتسجل، ومش بيظهر قبل ده.',
    prepared: 'أُعِدّ في',
  },
  en: {
    documentTitle: 'Proposal',
    preparedFor: 'Prepared for',
    number: 'Reference',
    issued: 'Issued',
    validUntil: 'Valid until',
    scope: 'Scope',
    price: 'Price',
    subtotal: 'Subtotal',
    discount: 'Discount',
    total: 'One-time project total', monthly: 'Monthly total', yearly: 'Yearly total', hourly: 'Hourly rates are excluded from totals.',
    payment: 'Payment',
    vat: 'Prices exclude VAT (14%). No tax registration number is published, so no VAT is added to this proposal.',
    notes: 'Notes',
    validity: 'This proposal is valid until',
    currency: 'EGP',
    pages: 'Pages',
    timeline: 'Timeline',
    revisions: 'Revisions',
    days: 'days',
    rounds: 'rounds',
    stageContract: 'On signing',
    stageReview: 'On the review build',
    stageLaunch: 'On launch',
    stageDelivery: 'On delivery',
    noClient: 'Client',
    draftBadge: 'Draft — not issued',
    draftNote: 'This is a draft. A reference is issued when the proposal is saved, and none is printed before that.',
    prepared: 'Prepared',
  },
};

const STAGE_LABEL: Record<string, string> = {
  contract: 'stageContract',
  review: 'stageReview',
  launch: 'stageLaunch',
  delivery: 'stageDelivery',
};

/**
 * Kit bullets are written in the owner's shorthand, "٥ لـ٦ صفحات". At document size the lam-tatweel
 * before the digit reads as "لا", so a thin space goes in after the tatweel. The words are unchanged.
 */
const readableArabic = (text: string): string => text.replace(/\u0640(?=[\u0660-\u0669\u06F0-\u06F9\d])/g, '\u0640\u2009');

const money = (amount: number): string => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(amount);

/**
 * The document prints the civil date buildProposal computed, not an instant.
 *
 * `${iso}T12:00:00` is parsed in the browser's own zone, so on a machine far enough west (Hawaii) local
 * noon is already the next day in Cairo, and the sheet printed a different date from the one in
 * `doc.issuedOn`. Anchoring the parse and the format to UTC makes the printed date the civil date
 * itself, in every browser.
 */
export const formatProposalDate = (iso: string, lang: Lang): string =>
  new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB-u-nu-latn', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T12:00:00.000Z`));

const formatDate = formatProposalDate;

export function ProposalSheet({
  quote,
  tierId,
  addonIds,
  extraPages,
  clientName,
  lang,
  workspaceId,
}: {
  quote: Quote;
  tierId: string;
  addonIds: string[];
  extraPages: number;
  clientName: string;
  lang: Lang;
  /** The workspace the quote belongs to; it is part of the reference, so two workspaces never share one. */
  workspaceId?: string;
}) {
  const copy = COPY[lang];
  const tier = KIT.tiers.find((entry) => entry.id === tierId);
  const doc: ProposalDoc = useMemo(
    () =>
      buildProposal({
        quote,
        tierId,
        addonIds,
        extraPages,
        issuedOn: new Date(),
        clientKey: clientName.trim() || 'unknown-client',
        ...(workspaceId ? { workspaceId } : {}),
      }),
    // Number is stable for the same client + quote shape on the same day, inside this workspace.
    [quote, tierId, addonIds, extraPages, clientName, workspaceId],
  );
  const currency = copy.currency;
  // The published tier line carries the scope the owner actually sells - including edits made in the
  // price list - in both languages. The kit's own tier is only the fallback for a tier the published
  // catalogue has not got; before this, English proposals printed no scope at all and Arabic printed
  // the kit's bullets even when the published tier said something else.
  const tierLine = quote.lines.find((line) => line.kind === 'tier');
  const scope: string[] = (lang === 'ar'
    ? tierLine?.includesAr ?? tier?.includes_ar
    : tierLine?.includesEn ?? tier?.includes_en) ?? [];

  return (
    <article
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="proposal-paper mx-auto w-full max-w-[var(--proposal-width)] rounded-xl border border-neutral-300 bg-white p-[var(--space-6)] text-neutral-900 shadow-sm"
      aria-label={copy.documentTitle}
    >
      <header className="flex flex-wrap items-start justify-between gap-[var(--space-4)] border-b border-neutral-200 pb-[var(--space-4)]">
        <div>
          <div className="text-lg font-semibold tracking-tight">AqarCode</div>
          <div className="text-sm text-neutral-500">{copy.documentTitle}</div>
        </div>
        {doc.number ? (
          <dl className="crm-fact-pairs text-xs">
            <dt className="text-neutral-500">{copy.number}</dt>
            <dd className="font-mono tabular-nums text-neutral-900">{doc.number}</dd>
            <dt className="text-neutral-500">{copy.issued}</dt>
            <dd className="tabular-nums text-neutral-900">{formatDate(doc.issuedOn, lang)}</dd>
            <dt className="text-neutral-500">{copy.validUntil}</dt>
            <dd className="tabular-nums text-neutral-900">{formatDate(doc.validUntil, lang)}</dd>
          </dl>
        ) : (
          // A proposal that has not been issued has no reference, so it says it is a draft instead of
          // printing a number nobody issued. The dates stay, because the quote still has a validity
          // window; only the issue date becomes the date it was prepared.
          <div className="flex flex-col items-end gap-[var(--space-1)]">
            <span className="rounded border border-neutral-400 px-[var(--space-2)] py-[var(--space-1)] text-3xs font-semibold uppercase tracking-wide text-neutral-700">
              {copy.draftBadge}
            </span>
            <dl className="crm-fact-pairs text-xs">
              <dt className="text-neutral-500">{copy.prepared}</dt>
              <dd className="tabular-nums text-neutral-900">{formatDate(doc.issuedOn, lang)}</dd>
              <dt className="text-neutral-500">{copy.validUntil}</dt>
              <dd className="tabular-nums text-neutral-900">{formatDate(doc.validUntil, lang)}</dd>
            </dl>
            <p className="max-w-sm text-end text-3xs text-neutral-500">{copy.draftNote}</p>
          </div>
        )}
      </header>

      <section className="mt-[var(--space-4)]">
        <div className="text-xs text-neutral-500">{copy.preparedFor}</div>
        <div className="text-base font-medium">{clientName.trim() || copy.noClient}</div>
      </section>

      <section className="mt-[var(--space-5)]">
        <h3 className="text-sm font-semibold text-neutral-900">{copy.scope}</h3>
        <div className="mt-[var(--space-1)] text-sm text-neutral-700">{lang === 'ar' ? tier?.name_ar ?? tier?.name : tier?.name ?? tier?.name_ar}</div>
        {scope.length ? (
          <ul className="mt-[var(--space-2)] list-disc space-y-[var(--space-1)] ps-[var(--space-6)] text-sm text-neutral-700">
            {scope.map((item) => (
              <li key={item}>{readableArabic(item)}</li>
            ))}
          </ul>
        ) : (
          <ul className="mt-[var(--space-2)] list-disc space-y-[var(--space-1)] ps-[var(--space-6)] text-sm text-neutral-700">
            {tier?.pages ? <li>{`${copy.pages}: ${tier.pages.min ?? 0}–${tier.pages.max ?? 0}`}</li> : null}
            {tier?.timeline_days ? <li>{`${copy.timeline}: ${tier.timeline_days} ${copy.days}`}</li> : null}
            {tier?.revisions ? <li>{`${copy.revisions}: ${tier.revisions} ${copy.rounds}`}</li> : null}
            {quote.lines
              .filter((line) => line.kind === 'addon')
              .map((line) => (
                <li key={line.id}>{`${lineLabel(line, lang)} — ${money(line.amount)} ${currency} ${addonUnitSuffix(line.unit, lang)}`}</li>
              ))}
            {quote.lines
              .filter((line) => line.kind === 'pages')
              .map((line) => (
                <li key={line.id}>{`${lineLabel(line, lang)} — ${money(line.amount)} ${currency} ${addonUnitSuffix(line.unit, lang)}`}</li>
              ))}
          </ul>
        )}
      </section>

      {quote.lines.some((line) => line.kind === 'addon' && (lang === 'ar' ? line.includesAr : line.includesEn)?.length) && (
        <section className="crm-stack mt-[var(--space-5)]">
          <h3 className="text-sm font-semibold text-neutral-900">{lang === 'ar' ? 'نطاق الإضافات' : 'Add-on scope'}</h3>
          {quote.lines
            .filter((line) => line.kind === 'addon')
            .map((line) => {
              const includes = lang === 'ar' ? line.includesAr : line.includesEn;
              return includes?.length ? (
                <div key={line.id}>
                  <h4 className="text-sm font-medium">{lineLabel(line, lang)}</h4>
                  <ul className="list-disc ps-[var(--space-6)] text-sm text-neutral-700">
                    {includes.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null;
            })}
        </section>
      )}

      <section className="mt-[var(--space-5)]">
        <h3 className="text-sm font-semibold text-neutral-900">{copy.price}</h3>
        <dl className="crm-fact-list mt-[var(--space-2)] text-sm">
          {quote.lines.map((line) => (
            <div key={line.id} className="crm-fact-row border-b border-neutral-100 py-[var(--space-1)]">
              <dt className="text-neutral-700">{lineLabel(line, lang)}</dt>
              <dd className="font-mono tabular-nums text-neutral-900">{`${money(line.amount)} ${currency} ${addonUnitSuffix(line.unit, lang)}`}</dd>
            </div>
          ))}
          <div className="crm-fact-row pt-[var(--space-2)]">
            <dt className="text-neutral-500">{copy.subtotal}</dt>
            <dd className="font-mono tabular-nums text-neutral-700">{`${money(quote.subtotal)} ${currency}`}</dd>
          </div>
          {quote.discount ? (
            <div className="crm-fact-row py-[var(--space-1)]">
              <dt className="text-neutral-700">{`${copy.discount} — ${quote.discount.reason} — ${quote.discount.actor}`}</dt>
              <dd className="font-mono tabular-nums text-neutral-900">{`− ${money(quote.discount.amount)} ${currency}`}</dd>
            </div>
          ) : null}
          <div className="crm-fact-row border-t border-neutral-300 pt-[var(--space-2)]">
            <dt className="text-base font-semibold">{copy.total}</dt>
            <dd className="font-mono text-base font-semibold tabular-nums">{`${money(quote.total)} ${currency}`}</dd>
          </div>
          {!!quote.monthlyTotal && (
            <div className="crm-fact-row pt-[var(--space-2)] font-semibold">
              <dt>{copy.monthly}</dt>
              <dd>{`${money(quote.monthlyTotal)} ${currency} ${addonUnitSuffix('per_month', lang)}`}</dd>
            </div>
          )}
          {!!quote.yearlyTotal && (
            <div className="crm-fact-row pt-[var(--space-2)] font-semibold">
              <dt>{copy.yearly}</dt>
              <dd>{`${money(quote.yearlyTotal)} ${currency} ${addonUnitSuffix('per_year', lang)}`}</dd>
            </div>
          )}
        </dl>
        {quote.lines.some((line) => line.unit === 'per_hour') && (
          <p className="mt-[var(--space-2)] text-xs text-neutral-500">{copy.hourly}</p>
        )}
        <p className="mt-[var(--space-2)] text-xs text-neutral-500">{`${copy.validity} ${formatDate(doc.validUntil, lang)}`}</p>
      </section>

      <section className="mt-[var(--space-5)]">
        <h3 className="text-sm font-semibold text-neutral-900">{copy.payment}</h3>
        <ul className="mt-[var(--space-1)] space-y-[var(--space-1)] text-sm text-neutral-700">
          {doc.paymentStages.map((stage) => (
            <li key={stage.stage}>{`${stage.percent}% ${copy[STAGE_LABEL[stage.stage] ?? 'stageLaunch']}`}</li>
          ))}
        </ul>
      </section>

      <footer className="mt-[var(--space-5)] border-t border-neutral-200 pt-[var(--space-3)] text-xs text-neutral-500">
        <p>{copy.vat}</p>
        {quote.notes.length ? (
          <div className="mt-[var(--space-2)]">
            <div className="font-medium text-neutral-700">{copy.notes}</div>
            <ul className="mt-[var(--space-1)] list-disc space-y-[var(--space-1)] ps-[var(--space-6)]">
              {quote.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </footer>
    </article>
  );
}
