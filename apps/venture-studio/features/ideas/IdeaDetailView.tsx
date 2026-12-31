'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CircleDot, FileText, Flag, Gauge, History, Layers, Paperclip } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { FormGrid, Grid, Inset, Page } from '@aqar/ui/layout';
import { DataCard, FactsGrid, RecordItem, RecordList, SectionCard, SummaryCard, SummaryGrid } from '@aqar/ui/workspace';
import { formatDateTime } from '@aqar/ui/formatting';
import { FilePicker } from '@aqar/ui/file-picker';
import { TabNav } from '@aqar/ui/tab-nav';
import {
  Button,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  Select,
  StatusText,
  Textarea,
} from '@aqar/ui/primitives';
import { useToast } from '@aqar/ui/toast';
import { getIdea, listSectors, evaluateIdea, type Idea, type SectorRef } from './ideaService';
import { describeChanges, listIdeaHistory, type AuditEntry, type HistoryValueKind } from './ideaHistory';
import { IdeaResearchCard } from './IdeaResearchCard';
import { listIdeaAttachments, uploadIdeaAttachment, type IdeaAttachment } from './ideaAttachments';

/**
 * One idea, read in full: what was decided about it (evaluation), what happened to it (audit
 * history) and what was attached to it.
 *
 * The three are tabs on one route because they are three readings of one record, not three records.
 * The evaluation is scored against the sector taxonomy: the sector is shown next to the score and
 * stored with it, so a score given in one sector is never read as a score in another.
 */
type Tab = 'evaluation' | 'history' | 'attachments';

const CRITERIA = [1, 2, 3, 4, 5] as const;

function toneOf(status: string): 'success' | 'error' | 'warning' | 'info' | 'neutral' {
  if (status === 'validated' || status === 'converted') return 'success';
  if (status === 'rejected') return 'error';
  if (status === 'parked') return 'warning';
  if (status === 'under_review' || status === 'submitted') return 'info';
  return 'neutral';
}

/** A stored value as one line. Objects are the jsonb the audit row carries; they print as JSON. */
function describeValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

export function IdeaDetailView({ ideaId }: { ideaId: string }) {
  return <IdeaDetailSession key={ideaId} ideaId={ideaId} />;
}

function IdeaDetailSession({ ideaId }: { ideaId: string }) {
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [idea, setIdea] = useState<Idea | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('evaluation');

  const [sectors, setSectors] = useState<SectorRef[]>([]);
  const [impact, setImpact] = useState('3');
  const [confidence, setConfidence] = useState('3');
  const [effort, setEffort] = useState('3');
  const [notes, setNotes] = useState('');
  const [sectorId, setSectorId] = useState('');
  const [saving, setSaving] = useState(false);

  const [history, setHistory] = useState<AuditEntry[]>([]);
  const [historyState, setHistoryState] = useState<'idle' | 'loading' | 'error' | 'ready'>('idle');

  const [attachments, setAttachments] = useState<IdeaAttachment[]>([]);
  const [maxBytes, setMaxBytes] = useState(5 * 1024 * 1024);
  const [attachmentsState, setAttachmentsState] = useState<'idle' | 'loading' | 'error' | 'ready'>('idle');
  const [uploading, setUploading] = useState(false);

  const loadIdea = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { idea: loaded } = await getIdea(ideaId);
      setIdea(loaded);
      // The form starts from what is stored, so re-scoring edits the existing judgement rather than
      // silently replacing it with the default.
      setImpact(String(loaded.evaluation?.impact ?? 3));
      setConfidence(String(loaded.evaluation?.confidence ?? 3));
      setEffort(String(loaded.evaluation?.effort ?? 3));
      setNotes(loaded.evaluation?.notes ?? '');
      setSectorId(loaded.evaluation?.sectorId ?? loaded.sectorId ?? '');
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setLoading(false);
    }
  }, [ideaId, locale]);

  const loadHistory = useCallback(async () => {
    setHistoryState('loading');
    try {
      const page = await listIdeaHistory({ entityId: ideaId, limit: 100 });
      setHistory(page.entries);
      setHistoryState('ready');
    } catch {
      setHistoryState('error');
    }
  }, [ideaId]);

  const loadAttachments = useCallback(async () => {
    setAttachmentsState('loading');
    try {
      const page = await listIdeaAttachments({ entityId: ideaId });
      setAttachments(page.attachments);
      setMaxBytes(page.maxBytes);
      setAttachmentsState('ready');
    } catch {
      setAttachmentsState('error');
    }
  }, [ideaId]);

  useEffect(() => {
    void loadIdea();
    void loadHistory();
    void loadAttachments();
    listSectors()
      .then(setSectors)
      .catch(() => setSectors([]));
  }, [loadIdea, loadHistory, loadAttachments]);

  const sectorName = (sector: SectorRef | null): string =>
    sector ? (locale === 'ar' ? sector.nameAr : sector.nameEn) : t('ideas.evaluation.noSector');

  const score = ((): number | null => {
    const i = Number(impact);
    const c = Number(confidence);
    const e = Number(effort);
    if (![i, c, e].every((value) => Number.isInteger(value) && value >= 1 && value <= 5)) return null;
    return Math.round(((i * c * (6 - e)) / 125) * 1000) / 10;
  })();

  const saveEvaluation = async () => {
    if (!idea) return;
    setSaving(true);
    try {
      await evaluateIdea({
        id: idea.id,
        impact: Number(impact),
        confidence: Number(confidence),
        effort: Number(effort),
        notes: notes.trim() || undefined,
        sectorId: sectorId || null,
      });
      showToast(t('ideas.evaluation.saved'));
      await Promise.all([loadIdea(), loadHistory()]);
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setSaving(false);
    }
  };

  const upload = async (file: File) => {
    if (file.size > maxBytes) {
      showToast(t('ideas.attachments.tooLarge'), 'error');
      return;
    }
    setUploading(true);
    try {
      await uploadIdeaAttachment({ entityId: ideaId, file });
      showToast(t('ideas.attachments.uploaded'));
      // The upload writes its own audit row, so the history is stale the moment it lands.
      await Promise.all([loadAttachments(), loadHistory()]);
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setUploading(false);
    }
  };

  /** A known action is translated; one this screen has not met is shown as the server wrote it. */
  const actionLabel = (action: string): string => {
    const key = `ideas.history.actions.${action}`;
    const label = t(key);
    return label === key ? action : label;
  };

  /** A recorded value in the reader's language; one that has no translation prints as it was stored. */
  const historyValue = (kind: HistoryValueKind, value: unknown): string => {
    if (typeof value !== 'string' || !value) return describeValue(value);
    if (kind === 'sector') {
      const sector = sectors.find((row) => row.id === value);
      return sector ? (locale === 'ar' ? sector.nameAr : sector.nameEn) || value : value;
    }
    if (kind === 'text') return value;
    const key = kind === 'status' ? `ideas.statuses.${value}` : `ideas.history.convertedTypes.${value}`;
    const label = t(key);
    return label === key ? value : label;
  };

  if (loading) return <LoadingState rows={6} />;
  if (error) return <ErrorState message={error} onRetry={() => void loadIdea()} retryLabel={t('common.retry')} />;
  if (!idea) return <EmptyState icon={FileText} title={t('ideas.detail.notFound')} headingLevel={2} />;

  const evaluation = idea.evaluation;
  const verdict = !evaluation
    ? null
    : evaluation.score >= 60
      ? { tone: 'success' as const, label: t('ideas.evaluation.verdictHigh') }
      : evaluation.score >= 30
        ? { tone: 'info' as const, label: t('ideas.evaluation.verdictMid') }
        : { tone: 'warning' as const, label: t('ideas.evaluation.verdictLow') };
  const criterion = (label: string, value: string, onChange: (next: string) => void) => (
    <FormField label={label} required>
      <Select value={value} onValueChange={onChange}>
        {CRITERIA.map((step) => (
          <option key={step} value={String(step)}>
            {step}
          </option>
        ))}
      </Select>
    </FormField>
  );

  return (
    <Page
      title={idea.title}
      subtitle={idea.summary ?? t('ideas.detail.subtitle')}
      badge={<StatusText tone={toneOf(idea.status)}>{t(`ideas.statuses.${idea.status}`)}</StatusText>}
      back={{ label: t('ideas.detail.back'), href: '/ideas', linkComponent: Link }}
    >
      <SummaryGrid label={t('ideas.detail.summary')}>
        <SummaryCard
          icon={Gauge}
          label={t('ideas.evaluation.current')}
          value={evaluation?.score ?? '—'}
          unit={evaluation ? '/ 100' : undefined}
          tone={verdict?.tone}
          hint={verdict?.label}
        />
        <SummaryCard icon={Flag} label={t('ideas.priority')} value={idea.priority} />
        <SummaryCard icon={CircleDot} label={t('ideas.origin')} value={t(`ideas.origins.${idea.origin}`)} />
        <SummaryCard icon={Layers} label={t('ideas.evaluation.sector')} value={sectorName(idea.sector)} />
      </SummaryGrid>

      <IdeaResearchCard idea={idea} />

      <TabNav
        tabs={[
          { id: 'evaluation', label: t('ideas.evaluation.tab'), icon: Gauge },
          { id: 'history', label: t('ideas.history.tab'), icon: History, badge: history.length },
          { id: 'attachments', label: t('ideas.attachments.tab'), icon: Paperclip, badge: attachments.length },
        ]}
        activeTab={tab}
        onChange={(id) => setTab(id as Tab)}
        ariaLabel={t('ideas.detail.sections')}
      />

      {tab === 'evaluation' && (
        <Grid columns={2}>
          <SectionCard title={t('ideas.evaluation.score')} description={t('ideas.evaluation.formula')}>
            <FormGrid columns={3}>
              {criterion(t('ideas.evaluation.impact'), impact, setImpact)}
              {criterion(t('ideas.evaluation.confidence'), confidence, setConfidence)}
              {criterion(t('ideas.evaluation.effort'), effort, setEffort)}
            </FormGrid>
            <FormField label={t('ideas.evaluation.sector')}>
              <Select value={sectorId} onValueChange={setSectorId}>
                <option value="">{t('ideas.evaluation.noSector')}</option>
                {sectors.map((sector) => (
                  <option key={sector.id} value={sector.id}>
                    {locale === 'ar' ? sector.nameAr : sector.nameEn}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label={t('ideas.evaluation.notes')}>
              <Textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
            </FormField>
            <div className="crm-row" data-justify="between">
              <span className="text-sm text-[var(--muted-foreground)]">
                {t('ideas.evaluation.preview')}:{' '}
                <output className="font-semibold tabular-nums text-[var(--foreground)]">{score ?? '—'}</output>
              </span>
              <Button size="sm" loading={saving} disabled={score === null} onClick={() => void saveEvaluation()}>
                {t('ideas.evaluation.save')}
              </Button>
            </div>
          </SectionCard>

          <SectionCard title={t('ideas.evaluation.current')}>
            {evaluation ? (
              <>
                <FactsGrid
                  items={[
                    { label: t('ideas.evaluation.impact'), value: `${evaluation.impact} / 5` },
                    { label: t('ideas.evaluation.confidence'), value: `${evaluation.confidence} / 5` },
                    { label: t('ideas.evaluation.effort'), value: `${evaluation.effort} / 5` },
                    { label: t('ideas.evaluation.scoredAgainst'), value: sectorName(idea.evaluationSector) },
                  ]}
                />
                {evaluation.notes && <Inset><p className="text-sm" dir="auto">{evaluation.notes}</p></Inset>}
                <p className="text-2xs text-[var(--muted-foreground)]">
                  {evaluation.evaluatedBy ?? '—'} ·{' '}
                  {formatDateTime(evaluation.evaluatedAt ? new Date(evaluation.evaluatedAt) : null, locale)}
                </p>
              </>
            ) : (
              <p className="text-sm text-[var(--muted-foreground)]">{t('ideas.evaluation.none')}</p>
            )}
          </SectionCard>
        </Grid>
      )}

      {tab === 'history' && (
        <DataCard
          title={t('ideas.history.tab')}
          loading={historyState === 'loading'}
          error={historyState === 'error' ? t('ideas.history.failed') : null}
          onRetry={() => void loadHistory()}
          empty={history.length === 0 ? <EmptyState icon={History} title={t('ideas.history.empty')} headingLevel={2} /> : null}
        >
          <RecordList label={t('ideas.history.tab')}>
            {history.map((entry) => (
              <RecordItem
                key={entry.id}
                title={actionLabel(entry.action)}
                detail={
                  <>
                    <p>
                      {t('ideas.history.by')}: {entry.actorLabel || entry.actorType}
                    </p>
                    <ul>
                      {describeChanges(entry).map((change) => (
                        <li key={change.field}>
                          {change.label ? t(`ideas.history.fields.${change.label}`) : change.field}:{' '}
                          <span className="text-[var(--foreground)]">
                            {change.previous === null || change.previous === undefined || change.previous === ''
                              ? historyValue(change.kind, change.next)
                              : t('ideas.history.change')
                                  .replace('{from}', () => historyValue(change.kind, change.previous))
                                  .replace('{to}', () => historyValue(change.kind, change.next))}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                }
                status={
                  <time dateTime={entry.createdAt} className="text-2xs tabular-nums text-[var(--muted-foreground)]">
                    {formatDateTime(new Date(entry.createdAt), locale)}
                  </time>
                }
              />
            ))}
          </RecordList>
        </DataCard>
      )}

      {tab === 'attachments' && (
        <>
          <SectionCard title={t('ideas.attachments.upload')}>
            <FilePicker
              title={t('ideas.attachments.choose')}
              hint={t('ideas.attachments.hint').replace('{size}', formatBytes(maxBytes))}
              onFile={(file) => void upload(file)}
              disabled={uploading}
              icon={<Paperclip />}
            />
            {uploading && <p className="text-2xs text-[var(--muted-foreground)]">{t('ideas.attachments.uploading')}</p>}
          </SectionCard>

          <DataCard
            title={t('ideas.attachments.tab')}
            loading={attachmentsState === 'loading'}
            loadingRows={3}
            error={attachmentsState === 'error' ? t('ideas.attachments.failed') : null}
            onRetry={() => void loadAttachments()}
            empty={
              attachments.length === 0 ? (
                <EmptyState icon={Paperclip} title={t('ideas.attachments.empty')} headingLevel={2} />
              ) : null
            }
          >
            <RecordList label={t('ideas.attachments.tab')}>
              {attachments.map((attachment) => (
                <RecordItem
                  key={attachment.id}
                  title={<bdi>{attachment.fileName}</bdi>}
                  detail={
                    <>
                      <bdi>{attachment.mimeType}</bdi> · <bdi>{formatBytes(attachment.sizeBytes)}</bdi> ·{' '}
                      {formatDateTime(new Date(attachment.createdAt), locale)}
                      {attachment.uploadedBy ? ` · ${attachment.uploadedBy}` : ''}
                    </>
                  }
                  actions={
                    attachment.downloadUrl ? (
                      <a href={attachment.downloadUrl} target="_blank" rel="noopener noreferrer" className="crm-tile">
                        <FileText aria-hidden="true" />
                        <span>{t('ideas.attachments.open')}</span>
                      </a>
                    ) : (
                      <span className="text-2xs text-[var(--muted-foreground)]">{t('ideas.attachments.unavailable')}</span>
                    )
                  }
                />
              ))}
            </RecordList>
          </DataCard>
        </>
      )}
    </Page>
  );
}
