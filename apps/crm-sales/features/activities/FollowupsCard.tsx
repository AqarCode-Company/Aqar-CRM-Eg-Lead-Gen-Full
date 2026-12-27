import { useEffect, useState } from 'react';
import { fetchCompanyCard } from '@aqar/api-client';
import { ClientName } from '@aqar/ui/shell';
import { Button, EmptyState, ErrorState, LoadingState, StatusText } from '@aqar/ui/primitives';
import { useScope } from '@aqar/ui/shell/scope';
import { Table } from '@aqar/ui/controls';
import { Stat } from '@aqar/ui/layout';
import { SectionCard } from '@aqar/ui/workspace';
import { formatDateOnly } from '@aqar/ui/formatting';
import { useI18n } from '@aqar/i18n';
import { MessageCircle } from 'lucide-react';
import { socialErrorText } from '../social/socialErrors';
import { setProspectStage } from '../prospects/prospectService';
import {
  fetchFollowups,
  restartFollowup,
  type FollowupRow,
  type Followups,
  type FollowupState,
} from './followupService';

const STATE_TONE: Record<FollowupState, 'success' | 'warning' | 'info' | 'neutral'> = {
  replied: 'success',
  decide: 'warning',
  due: 'info',
  waiting: 'neutral',
};
const STATES = Object.keys(STATE_TONE) as FollowupState[];

interface FollowupsCardProps {
  timezone: string;
  /** Counts the changes made anywhere in the application, so this list is read again after one. */
  revision: number;
  onSelectCompany: (companyId: string) => void;
  /** A client was put off here, so whatever else the screen shows about it is out of date. */
  onMoved: () => void;
}

/**
 * Who to write to today: the clients who answered, the ones whose round is used up and wait for a
 * decision, and the ones whose week has passed. It reads the logged conversation and sends nothing.
 */
export function FollowupsCard({ timezone, revision, onSelectCompany, onMoved }: FollowupsCardProps) {
  const { t, locale } = useI18n();
  const scope = useScope();
  const [data, setData] = useState<Followups | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    fetchFollowups(scope).then(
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

  const text = (key: string) => t(`activities.rounds.${key}`);

  const decide = async (row: FollowupRow, again: boolean) => {
    setBusy(row.id);
    try {
      if (again) {
        await restartFollowup(row.id);
        setAttempt((count) => count + 1);
      } else {
        await setProspectStage(row.id, 'deferred');
        onMoved();
      }
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setBusy(null);
    }
  };

  const body = () => {
    if (error) return <ErrorState message={error} onRetry={() => setAttempt((count) => count + 1)} />;
    if (!data) return <LoadingState rows={3} />;
    if (data.items.length === 0)
      return <EmptyState icon={MessageCircle} title={t('common.noData')} description={text('empty')} />;
    const total = STATES.reduce((sum, state) => sum + data.counts[state], 0);
    return (
      <>
        <div className="crm-grid-4">
          {STATES.map((state) => (
            <Stat
              key={state}
              label={text(`states.${state}`)}
              value={data.counts[state].toLocaleString('en-US')}
              tone={STATE_TONE[state]}
            />
          ))}
        </div>
        <Table className="crm-cell-pad" scroll="compact">
          <thead>
            <tr className="text-xs text-[var(--muted-foreground)]">
              <th scope="col" className="text-start font-medium">
                {text('client')}
              </th>
              <th scope="col" className="text-start font-medium">
                {text('state')}
              </th>
              <th scope="col" className="text-start font-medium">
                {text('attempt')}
              </th>
              <th scope="col" className="hidden text-start font-medium md:table-cell">
                {text('last')}
              </th>
              <th scope="col" className="hidden text-start font-medium sm:table-cell">
                {text('next')}
              </th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((row) => (
              <tr key={row.id} className="border-t border-[var(--border)]">
                <td>
                  <ClientName
                    companyId={row.id}
                    name={row.name}
                    load={fetchCompanyCard}
                    onOpen={onSelectCompany}
                    className="text-start text-[var(--accent-text)] hover:underline cursor-pointer"
                  />
                </td>
                <td>
                  <StatusText tone={STATE_TONE[row.state]}>{text(`states.${row.state}`)}</StatusText>
                  {row.state === 'decide' && (
                    <div className="flex flex-wrap gap-[var(--space-2)]">
                      <Button
                        size="sm"
                        disabled={busy === row.id}
                        onClick={() => void decide(row, true)}
                        aria-label={`${text('restart')} ${row.name}`}
                      >
                        {text('restart')}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === row.id}
                        onClick={() => void decide(row, false)}
                        aria-label={`${text('stop')} ${row.name}`}
                      >
                        {text('stop')}
                      </Button>
                    </div>
                  )}
                </td>
                <td className="whitespace-nowrap">
                  <bdi dir="ltr">{row.state === 'replied' ? '—' : `${row.attempts}/${data.attemptsPerRound}`}</bdi>
                </td>
                <td className="hidden text-[var(--muted-foreground)] md:table-cell">{row.lastSaid || '—'}</td>
                <td className="hidden whitespace-nowrap sm:table-cell">
                  {row.state === 'due' || row.state === 'waiting'
                    ? formatDateOnly(row.nextAt ? new Date(row.nextAt) : null, locale, timezone)
                    : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
        {total > data.items.length && (
          <p className="text-xs text-[var(--muted-foreground)]">
            {text('more')
              .replace('{shown}', String(data.items.length))
              .replace('{total}', total.toLocaleString('en-US'))}
          </p>
        )}
      </>
    );
  };

  return (
    <SectionCard
      title={text('title')}
      description={
        data && data.items.length > 0 ? text('hint').replace('{max}', String(data.attemptsPerRound)) : undefined
      }
    >
      {body()}
    </SectionCard>
  );
}
