'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { WebsiteLink } from '@aqar/ui';
import { useI18n } from '@aqar/i18n';
import { bareDomain, formatAppError } from '@aqar/shared-utils';
import { formatDateOnly, formatNumber } from '@aqar/ui/formatting';
import { useToast } from '@aqar/ui/toast';
import { Button } from '@aqar/ui/primitives';
import { RecordItem, RecordList, SectionCard } from '@aqar/ui/workspace';
import { listPageChanges, reviewPageChange, type ChangedPage } from './evidenceService';

const COPY = {
  en: {
    title: 'Pages that changed',
    hint: 'Cited pages are opened again every day. These show other prices or percentages than when you last looked. Nothing was changed in your records.',
    was: 'Was on the page',
    now: 'Now on the page',
    seen: 'Noticed',
    prices: 'Recorded prices of',
    reviewed: 'I checked it',
    done: 'Noted. You will hear about the next change only.',
    failed: 'The changed pages could not be loaded.',
    retry: 'Try again',
    more: (count: number) => `and ${count} more`,
  },
  ar: {
    title: 'صفحات اتغيرت',
    hint: 'الصفحات المسجلة عندك بتتفتح تاني كل يوم. دي ظهر فيها أسعار أو نسب غير اللي كانت لما بصيت آخر مرة. ومفيش حاجة اتغيرت في سجلاتك.',
    was: 'كان في الصفحة',
    now: 'دلوقتي في الصفحة',
    seen: 'لاحظناه يوم',
    prices: 'أسعار مسجلة لـ',
    reviewed: 'راجعته',
    done: 'تمام. هنقولك على التغيير الجاي بس.',
    failed: 'الصفحات اللي اتغيرت ماتحمّلتش.',
    retry: 'حاول تاني',
    more: (count: number) => `و${count} كمان`,
  },
};

/** The most figures of one side that are written out; a price list can swap dozens at once. */
const SHOWN = 6;

/** A stored figure, "14500 EGP" or "5%", with its thousands apart. */
const written = (figure: string) => figure.replace(/^[\d.]+/, (amount) => formatNumber(Number(amount)));

/**
 * The cited pages whose figures moved since a person last looked, each with what left and what came.
 *
 * It draws nothing while there is none, so the library stays a library on an ordinary day.
 */
export function PageChangesCard({ onReviewed }: { onReviewed: () => void }) {
  const { locale } = useI18n();
  const copy = COPY[locale];
  const { showToast } = useToast();
  const [pages, setPages] = useState<ChangedPage[]>([]);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let current = true;
    listPageChanges().then(
      (next) => {
        if (!current) return;
        setPages(next);
        setFailed(false);
      },
      () => {
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [reload]);

  if (failed) {
    return (
      <SectionCard title={copy.title}>
        <div className="crm-row" data-justify="between">
          <p className="text-sm text-[var(--muted-foreground)]">{copy.failed}</p>
          <Button size="sm" variant="secondary" onClick={() => setReload((count) => count + 1)}>
            {copy.retry}
          </Button>
        </div>
      </SectionCard>
    );
  }
  if (!pages.length) return null;

  const review = async (url: string) => {
    setSaving(url);
    try {
      await reviewPageChange(url);
      setPages((held) => held.filter((page) => page.url !== url));
      showToast(copy.done, 'success');
      onReviewed();
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setSaving(null);
    }
  };

  const side = (label: string, figures: string[]) =>
    figures.length > 0 && (
      <p>
        {label}: <bdi dir="ltr">{figures.slice(0, SHOWN).map(written).join(', ')}</bdi>
        {figures.length > SHOWN && ` ${copy.more(figures.length - SHOWN)}`}
      </p>
    );

  return (
    <SectionCard title={copy.title} description={copy.hint}>
      <RecordList label={copy.title}>
        {pages.map((page) => {
          const source = page.records.find((record) => record.kind === 'source');
          const prices = page.records.filter((record) => record.kind === 'price');
          return (
            <RecordItem
              key={page.url}
              title={<WebsiteLink url={page.url} label={source?.name || bareDomain(page.url) || page.url} showDomain={Boolean(source?.name)} />}
              detail={
                <>
                  {side(copy.was, page.before)}
                  {side(copy.now, page.now)}
                  {prices.length > 0 && (
                    <p>
                      {copy.prices}{' '}
                      {prices.map((price, index) => (
                        <span key={`${price.competitorId}-${price.name}`}>
                          {index > 0 && ', '}
                          <Link href={`/competitors/${encodeURIComponent(price.competitorId ?? '')}`} dir="auto">{price.name}</Link>
                        </span>
                      ))}
                    </p>
                  )}
                  <p>
                    {copy.seen} {formatDateOnly(new Date(page.changedAt), locale)}
                  </p>
                </>
              }
              actions={
                <Button size="sm" variant="secondary" loading={saving === page.url} disabled={saving !== null} onClick={() => void review(page.url)}>
                  {copy.reviewed}
                </Button>
              }
            />
          );
        })}
      </RecordList>
    </SectionCard>
  );
}
