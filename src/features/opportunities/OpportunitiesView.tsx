import React, { useEffect, useMemo, useState } from 'react';
import { GitBranch } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import { formatNumber } from '../../lib/formatting';
import { listOpportunities, transitionOpportunityStage } from '../../services/crmService';
import type { Opportunity, PipelineStage, ReferenceDataBundle } from '../../types/crm';
import { useToast } from '../../components/feedback/ToastContext';
import {
  Button,
  Card,
  DatePicker,
  Dialog,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  SegmentedControl,
  Select,
  StatusText,
  Textarea,
} from '../../components/ui/Primitives';

interface OpportunitiesViewProps {
  refs: ReferenceDataBundle;
  onSelectCompany: (companyId: string) => void;
  onDataChanged: () => void;
  refreshTick: number;
}

export function OpportunitiesView({
  refs,
  onSelectCompany,
  onDataChanged,
  refreshTick,
}: OpportunitiesViewProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [sectorFilter, setSectorFilter] = useState(refs.sectors[0]?.id ?? '');

  const [draggedOppId, setDraggedOppId] = useState<string | null>(null);
  const [stagePrompt, setStagePrompt] = useState<{
    opp: Opportunity;
    targetStage: PipelineStage;
  } | null>(null);
  const [lostReason, setLostReason] = useState('');
  const [deferredUntil, setDeferredUntil] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const items = await listOpportunities(user.uid, 200);
      setOpportunities(items);
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [user?.uid, refreshTick]);

  useEffect(() => {
    if (!sectorFilter && refs.sectors[0]) {
      setSectorFilter(refs.sectors[0].id);
    }
  }, [refs.sectors, sectorFilter]);

  const activeStages = useMemo(
    () =>
      refs.pipelineStages
        .filter((s) => !sectorFilter || s.sectorId === sectorFilter)
        .sort((a, b) => a.position - b.position),
    [refs.pipelineStages, sectorFilter],
  );

  const filteredOpps = useMemo(
    () => opportunities.filter((o) => !sectorFilter || o.sectorId === sectorFilter),
    [opportunities, sectorFilter],
  );

  const moveOpportunityToStage = async (opp: Opportunity, targetStage: PipelineStage) => {
    if (!user || opp.stageCode === targetStage.code) return;
    if (targetStage.outcomeType === 'lost' || targetStage.outcomeType === 'deferred') {
      setStagePrompt({ opp, targetStage });
      setLostReason('');
      setDeferredUntil('');
      return;
    }
    try {
      await transitionOpportunityStage(user.uid, user.email || user.uid, opp, targetStage);
      showToast(locale === 'ar' ? 'تم تحديث المرحلة وتسجيل النشاط' : 'Stage transitioned');
      onDataChanged();
      await load();
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    }
  };

  const confirmStagePrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !stagePrompt) return;
    setBusy(true);
    try {
      await transitionOpportunityStage(
        user.uid,
        user.email || user.uid,
        stagePrompt.opp,
        stagePrompt.targetStage,
        {
          lostReason: lostReason.trim() || null,
          deferredUntil: deferredUntil ? new Date(`${deferredUntil}T09:00:00`) : null,
        },
      );
      setStagePrompt(null);
      showToast(locale === 'ar' ? 'تم تحديث المرحلة' : 'Stage updated');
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
            {t('opportunities.title')}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            {t('opportunities.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Select
            className="w-48"
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
          >
            {refs.sectors.map((s) => (
              <option key={s.id} value={s.id}>
                {locale === 'ar' ? s.nameAr : s.nameEn}
              </option>
            ))}
          </Select>

          <SegmentedControl
            value={viewMode}
            onChange={setViewMode}
            options={[
              { value: 'kanban', label: t('opportunities.kanbanView') },
              { value: 'table', label: t('opportunities.tableView') },
            ]}
          />
        </div>
      </div>

      {loading ? (
        <LoadingState rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />
      ) : filteredOpps.length === 0 && viewMode === 'table' ? (
        <EmptyState icon={GitBranch} title={t('common.noData')} />
      ) : viewMode === 'kanban' ? (
        <div className="flex gap-3 overflow-x-auto pb-3">
          {activeStages.map((stage) => {
            const stageOpps = filteredOpps.filter((o) => o.stageCode === stage.code);
            return (
              <div
                key={stage.id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (!draggedOppId) return;
                  const opp = filteredOpps.find((o) => o.id === draggedOppId);
                  setDraggedOppId(null);
                  if (opp) void moveOpportunityToStage(opp, stage);
                }}
                className="w-72 shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)] flex flex-col max-h-[72vh]"
              >
                <div className="flex items-center justify-between border-b border-[var(--border)] px-3.5 py-2.5">
                  <span className="text-xs font-semibold text-[var(--foreground)]">
                    {locale === 'ar' ? stage.nameAr : stage.nameEn}
                  </span>
                  <span className="text-xs font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                    {stageOpps.length}
                  </span>
                </div>

                <div className="p-2.5 space-y-2 overflow-y-auto flex-1">
                  {stageOpps.length === 0 ? (
                    <div className="py-6 text-center text-[11px] text-[var(--muted-foreground)]">
                      {t('common.noData')}
                    </div>
                  ) : (
                    stageOpps.map((opp) => (
                      <div
                        key={opp.id}
                        draggable
                        onDragStart={() => setDraggedOppId(opp.id)}
                        className="rounded-lg border border-[var(--border)] bg-[var(--canvas)] p-3 space-y-2 cursor-grab active:cursor-grabbing hover:border-[var(--accent)]/50 transition-colors duration-150"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectCompany(opp.companyId)}
                          className="text-start text-xs font-semibold text-[var(--foreground)] hover:text-[var(--accent)] cursor-pointer block"
                        >
                          {opp.companyName}
                        </button>
                        <div className="text-xs text-[var(--muted-foreground)] truncate">
                          {opp.title}
                        </div>
                        {opp.estimatedValue !== null && (
                          <div className="text-xs font-mono-tech tabular-nums text-[var(--accent)]">
                            {formatNumber(opp.estimatedValue)} {opp.currency || 'EGP'}
                          </div>
                        )}
                        <Select
                          className="h-8 text-[11px]"
                          value={opp.stageCode}
                          onChange={(e) => {
                            const next = activeStages.find((s) => s.code === e.target.value);
                            if (next) void moveOpportunityToStage(opp, next);
                          }}
                        >
                          {activeStages.map((s) => (
                            <option key={s.id} value={s.code}>
                              {locale === 'ar' ? s.nameAr : s.nameEn}
                            </option>
                          ))}
                        </Select>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-start border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                <th className="py-2.5 px-3 text-start font-medium">{locale === 'ar' ? 'الشركة' : 'Company'}</th>
                <th className="py-2.5 px-3 text-start font-medium">{t('opportunities.opportunityTitle')}</th>
                <th className="py-2.5 px-3 text-start font-medium">{t('opportunities.stage')}</th>
                <th className="py-2.5 px-3 text-start font-medium">{t('opportunities.status')}</th>
                <th className="py-2.5 px-3 text-end font-medium">{t('opportunities.estimatedValue')}</th>
                <th className="py-2.5 px-3 text-start font-medium">{t('opportunities.moveStage')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filteredOpps.map((opp) => {
                const st = activeStages.find((s) => s.code === opp.stageCode);
                return (
                  <tr key={opp.id} className="hover:bg-[var(--surface-muted)]">
                    <td className="py-2.5 px-3 font-medium">
                      <button
                        type="button"
                        onClick={() => onSelectCompany(opp.companyId)}
                        className="hover:text-[var(--accent)] cursor-pointer"
                      >
                        {opp.companyName}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-[var(--muted-foreground)]">{opp.title}</td>
                    <td className="py-2.5 px-3">
                      {st ? (locale === 'ar' ? st.nameAr : st.nameEn) : opp.stageCode}
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusText
                        tone={
                          opp.status === 'won'
                            ? 'success'
                            : opp.status === 'lost'
                              ? 'error'
                              : opp.status === 'deferred'
                                ? 'warning'
                                : 'info'
                        }
                      >
                        {t(`opportunities.statuses.${opp.status}`)}
                      </StatusText>
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-tech tabular-nums">
                      {opp.estimatedValue !== null
                        ? `${formatNumber(opp.estimatedValue)} ${opp.currency || ''}`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3">
                      <Select
                        className="h-8 w-40 text-xs"
                        value={opp.stageCode}
                        onChange={(e) => {
                          const next = activeStages.find((s) => s.code === e.target.value);
                          if (next) void moveOpportunityToStage(opp, next);
                        }}
                      >
                        {activeStages.map((s) => (
                          <option key={s.id} value={s.code}>
                            {locale === 'ar' ? s.nameAr : s.nameEn}
                          </option>
                        ))}
                      </Select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <Dialog
        open={Boolean(stagePrompt)}
        onClose={() => setStagePrompt(null)}
        title={
          stagePrompt
            ? locale === 'ar'
              ? stagePrompt.targetStage.nameAr
              : stagePrompt.targetStage.nameEn
            : ''
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void confirmStagePrompt(e)} className="space-y-4">
          {stagePrompt?.targetStage.outcomeType === 'lost' && (
            <FormField label={t('opportunities.lostReason')} required>
              <Textarea
                autoFocus
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
                required
              />
            </FormField>
          )}
          {stagePrompt?.targetStage.outcomeType === 'deferred' && (
            <FormField label={t('opportunities.deferredUntil')} required>
              <DatePicker
                value={deferredUntil}
                onChange={setDeferredUntil}
                required
              />
            </FormField>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" type="button" onClick={() => setStagePrompt(null)}>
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
