import { useEffect, useState } from 'react';
import { EmptyState, ErrorState, FormField, Input, LoadingState, Progress, StatusText } from '@aqar/ui/primitives';
import { setScope, useScope } from '@aqar/ui/shell/scope';
import { Table } from '@aqar/ui/controls';
import { Stat } from '@aqar/ui/layout';
import { SectionCard } from '@aqar/ui/workspace';
import { useI18n } from '@aqar/i18n';
import { MapPin } from 'lucide-react';
import { socialErrorText } from '../social/socialErrors';
import { daysTo, leftTo, readPace, sharePercent, writePace } from './coverage';
import { fetchProspectCoverage, type CoveragePart, type ProspectCoverage } from './prospectService';

/**
 * How much of the place in the header has been worked, how many working days half of it and all of it
 * still need, and which part of it to open next. Opening a part moves the header to it, so the list
 * under this card becomes that part's list.
 */
export function CoverageCard({ revision }: { revision: number }) {
  const { t, locale } = useI18n();
  const scope = useScope();
  const [data, setData] = useState<ProspectCoverage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pace, setPace] = useState(readPace);

  useEffect(() => {
    let active = true;
    setError(null);
    fetchProspectCoverage(scope).then(
      (next) => {
        if (active) setData(next);
      },
      (err: unknown) => {
        if (active) setError(socialErrorText(t, err));
      },
    );
    return () => {
      active = false;
    };
  }, [scope, revision, attempt, t]);

  const text = (key: string) => t(`prospects.coverage.${key}`);
  const perDay = Number(pace);
  const days = (row: { total: number; contacted: number }, target: number) => {
    const left = daysTo(row, target, perDay);
    return left === 0 ? text('reached') : (left?.toLocaleString('en-US') ?? '—');
  };
  const nameOf = (part: CoveragePart) => {
    const name = locale === 'ar' ? part.nameAr : part.nameEn;
    if (!part.direction) return name ?? text('unplaced');
    return [t(`scope.directions.${part.direction}`), name].filter(Boolean).join(' · ');
  };

  const body = () => {
    if (error) return <ErrorState message={error} onRetry={() => setAttempt((count) => count + 1)} />;
    if (!data) return <LoadingState rows={3} />;
    if (data.total === 0) return <EmptyState icon={MapPin} title={t('common.noData')} description={text('empty')} />;
    const first = data.parts.find((part) => part.ready > 0 && leftTo(part, 50) > 0);
    // The smallest place has no parts of its own, so its one row would repeat the figures above it.
    const divided = data.parts.length > 1 || Boolean(data.parts[0]?.place);
    return (
      <>
        <Progress value={data.contacted} max={data.total} label={text('title')} />
        <div className="crm-grid-4">
          <Stat label={text('half')} value={leftTo(data, 50).toLocaleString('en-US')} />
          <Stat label={text('daysToHalf')} value={days(data, 50)} />
          <Stat label={text('daysToAll')} value={days(data, 100)} />
          <FormField label={text('pace')}>
            <Input
              dir="ltr"
              type="number"
              min={1}
              max={500}
              value={pace}
              onChange={(event) => {
                setPace(event.target.value);
                writePace(event.target.value);
              }}
            />
          </FormField>
        </div>
        {divided && (
          <Table className="crm-cell-pad" scroll="compact">
            <thead>
              <tr className="text-xs text-[var(--muted-foreground)]">
                <th scope="col" className="text-start font-medium">{text('part')}</th>
                <th scope="col" className="text-start font-medium">{text('score')}</th>
                <th scope="col" className="text-start font-medium">{text('share')}</th>
                <th scope="col" className="text-start font-medium">{text('ready')}</th>
                <th scope="col" className="hidden text-start font-medium md:table-cell">{text('need')}</th>
                <th scope="col" className="hidden text-start font-medium md:table-cell">{text('competitors')}</th>
                <th scope="col" className="hidden text-start font-medium sm:table-cell">{text('days')}</th>
              </tr>
            </thead>
            <tbody>
              {data.parts.map((part) => {
                const { place } = part;
                const name = nameOf(part);
                return (
                  <tr key={`${place ?? ''}|${name}`} className="border-t border-[var(--border)]">
                    <td>
                      {place && place !== scope.place ? (
                        <button
                          type="button"
                          onClick={() => setScope({ ...scope, place })}
                          aria-label={`${text('open')} ${name}`}
                          className="text-start text-[var(--accent-text)] hover:underline cursor-pointer"
                        >
                          {name}
                        </button>
                      ) : (
                        name
                      )}
                      {part === first && (
                        <div>
                          <StatusText tone="success">{text('start')}</StatusText>
                        </div>
                      )}
                    </td>
                    <td className="font-medium">{part.score}</td>
                    <td className="whitespace-nowrap">
                      {sharePercent(part)}%{' '}
                      <span className="hidden text-xs text-[var(--muted-foreground)] sm:inline">
                        ({part.contacted.toLocaleString('en-US')}/{part.total.toLocaleString('en-US')})
                      </span>
                    </td>
                    <td>{part.ready.toLocaleString('en-US')}</td>
                    <td className="hidden md:table-cell">
                      {sharePercent({ total: part.total, contacted: part.need })}%
                    </td>
                    <td className="hidden md:table-cell">{part.competitors?.toLocaleString('en-US') ?? '—'}</td>
                    <td className="hidden sm:table-cell">{days(part, 50)}</td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </>
    );
  };

  return (
    <SectionCard
      title={text('title')}
      description={data && data.total > 0 ? text('readyHint') : undefined}
      actions={
        data && data.total > 0 ? (
          <span className="text-xs text-[var(--muted-foreground)]">
            {text('contacted')
              .replace('{done}', data.contacted.toLocaleString('en-US'))
              .replace('{total}', data.total.toLocaleString('en-US'))}{' '}
            ({sharePercent(data)}%)
          </span>
        ) : undefined
      }
    >
      {body()}
    </SectionCard>
  );
}
