import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import { formatDateOnly, formatDateTime } from '../../lib/formatting';
import { completeFollowUpAndScheduleNext, listActivities } from '../../services/crmService';
import type { Activity } from '../../types/crm';
import { useToast } from '../../components/feedback/ToastContext';
import {
  Button,
  Card,
  DatePicker,
  Dialog,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  SegmentedControl,
  Select,
  StatusText,
  Textarea,
} from '../../components/ui/Primitives';

interface ActivitiesViewProps {
  mode: 'activities' | 'follow-ups';
  timezone: string;
  onSelectCompany: (companyId: string) => void;
  onDataChanged: () => void;
  refreshTick: number;
}

type FollowUpBucket = 'overdue' | 'today' | 'tomorrow' | 'week';

export function ActivitiesView({
  mode,
  timezone,
  onSelectCompany,
  onDataChanged,
  refreshTick,
}: ActivitiesViewProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bucket, setBucket] = useState<FollowUpBucket>('today');

  const [completing, setCompleting] = useState<Activity | null>(null);
  const [outcome, setOutcome] = useState('');
  const [nextSummary, setNextSummary] = useState('');
  const [nextDue, setNextDue] = useState('');
  const [nextType, setNextType] = useState<Activity['type']>('call');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const items = await listActivities(user.uid, 200);
      setActivities(items);
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [user?.uid, refreshTick]);

  const followUpsByBucket = useMemo(() => {
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const endTomorrow = new Date(endToday.getTime() + 24 * 60 * 60 * 1000);
    const endWeek = new Date(endToday.getTime() + 7 * 24 * 60 * 60 * 1000);

    const pending = activities.filter((a) => !a.isCompleted && a.dueAt !== null);

    return {
      overdue: pending.filter((a) => a.dueAt! < startToday),
      today: pending.filter((a) => a.dueAt! >= startToday && a.dueAt! <= endToday),
      tomorrow: pending.filter((a) => a.dueAt! > endToday && a.dueAt! <= endTomorrow),
      week: pending.filter((a) => a.dueAt! >= startToday && a.dueAt! <= endWeek),
    };
  }, [activities]);

  const displayedList = mode === 'follow-ups' ? followUpsByBucket[bucket] : activities;

  const handleCompleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !completing) return;
    setBusy(true);
    try {
      const nextFollowUp =
        nextSummary.trim() && nextDue
          ? {
              summary: nextSummary.trim(),
              dueAt: new Date(`${nextDue}T10:00:00`),
              type: nextType,
            }
          : null;

      await completeFollowUpAndScheduleNext(
        user.uid,
        user.email || user.uid,
        completing,
        outcome.trim(),
        nextFollowUp,
      );
      setCompleting(null);
      setOutcome('');
      setNextSummary('');
      setNextDue('');
      showToast(locale === 'ar' ? 'تم إكمال المتابعة' : 'Follow-up completed');
      onDataChanged();
      await load();
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--foreground)]">
            {mode === 'follow-ups' ? t('activities.followUpsTitle') : t('activities.title')}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            {t('activities.subtitle')}
          </p>
        </div>

        {mode === 'follow-ups' && (
          <SegmentedControl
            value={bucket}
            onChange={setBucket}
            options={[
              { value: 'overdue', label: `${t('common.overdue')} (${followUpsByBucket.overdue.length})` },
              { value: 'today', label: `${t('common.today')} (${followUpsByBucket.today.length})` },
              { value: 'tomorrow', label: `${t('common.tomorrow')} (${followUpsByBucket.tomorrow.length})` },
              { value: 'week', label: `${t('common.thisWeek')} (${followUpsByBucket.week.length})` },
            ]}
          />
        )}
      </div>

      {loading ? (
        <LoadingState rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />
      ) : displayedList.length === 0 ? (
        <EmptyState icon={CalendarClock} title={t('common.noData')} />
      ) : (
        <Card className="divide-y divide-[var(--border)]">
          {displayedList.map((act) => (
            <div
              key={act.id}
              className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-[var(--surface-muted)] transition-colors duration-150"
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => onSelectCompany(act.companyId)}
                    className="font-semibold text-[var(--foreground)] hover:text-[var(--accent)] cursor-pointer"
                  >
                    {act.companyName}
                  </button>
                  <span className="text-[var(--muted-foreground)]">·</span>
                  <span className="text-[var(--accent)]">{t(`activities.types.${act.type}`)}</span>
                  <span className="text-[var(--muted-foreground)]">·</span>
                  <StatusText tone={act.isCompleted ? 'success' : 'warning'}>
                    {act.isCompleted ? t('common.completed') : t('common.open')}
                  </StatusText>
                </div>
                <div className="text-sm text-[var(--foreground)]">{act.summary}</div>
                <div className="text-xs font-mono-tech tabular-nums text-[var(--muted-foreground)] flex flex-wrap gap-3">
                  <span>{formatDateTime(act.occurredAt, locale, timezone)}</span>
                  {act.dueAt && (
                    <span className="text-[var(--warning)]">
                      {t('activities.dueAt')}: {formatDateOnly(act.dueAt, locale, timezone)}
                    </span>
                  )}
                </div>
              </div>

              {!act.isCompleted && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setCompleting(act);
                    setOutcome(act.outcome ?? '');
                    setNextSummary('');
                    setNextDue('');
                  }}
                >
                  <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                  <span>{t('activities.completeAction')}</span>
                </Button>
              )}
            </div>
          ))}
        </Card>
      )}

      <Dialog
        open={Boolean(completing)}
        onClose={() => setCompleting(null)}
        title={t('activities.completeAction')}
        subtitle={completing?.companyName}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleCompleteSubmit(e)} className="space-y-4">
          <FormField label={t('activities.outcome')}>
            <Textarea
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              placeholder={locale === 'ar' ? 'ماذا تم في هذا التواصل؟' : 'What was the outcome?'}
            />
          </FormField>

          <div className="border-t border-[var(--border)] pt-3 space-y-3">
            <div className="text-xs font-semibold text-[var(--foreground)]">
              {t('activities.scheduleNext')}
            </div>
            <FormField label={t('activities.type')}>
              <Select
                value={nextType}
                onChange={(e) => setNextType(e.target.value as Activity['type'])}
              >
                {(['call', 'whatsapp', 'email', 'meeting', 'visit', 'task'] as Activity['type'][]).map(
                  (tp) => (
                    <option key={tp} value={tp}>
                      {t(`activities.types.${tp}`)}
                    </option>
                  ),
                )}
              </Select>
            </FormField>
            <FormField label={t('activities.nextStep')}>
              <Input
                value={nextSummary}
                onChange={(e) => setNextSummary(e.target.value)}
                placeholder={locale === 'ar' ? 'اتصال متابعة لإرسال العرض' : 'Follow-up call for proposal'}
              />
            </FormField>
            <FormField label={t('activities.dueAt')}>
              <DatePicker
                value={nextDue}
                onChange={setNextDue}
              />
            </FormField>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" type="button" onClick={() => setCompleting(null)}>
              {t('common.cancel')}
            </Button>
            <Button size="sm" type="submit" loading={busy}>
              {t('common.confirm')}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
