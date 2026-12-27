'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, FileText, Gauge, History, Paperclip } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { PageHeader } from '@aqar/ui/layout';
import { formatDateTime } from '@aqar/ui/formatting';
import { FilePicker } from '@aqar/ui/file-picker';
import { TabNav } from '@aqar/ui/tab-nav';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  Select,
  StatusText,
  Textarea,
} from '@aqar/ui/primitives';
import { useToast } from '@aqar/ui/toast';
import { getIdea, listSectors, evaluateIdea, type Idea, type SectorRef } from './ideaService';
import { describeChanges, listIdeaHistory, type AuditEntry, type HistoryValueKind } from './ideaHistory';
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

  return (
    <div className="crm-page-stack">
      <PageHeader
        title={idea.title}
        description={idea.summary ?? t('ideas.detail.subtitle')}
        actions={
          <Link href="/ideas" className="crm-tile">
            <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
            <span>{t('ideas.detail.back')}</span>
          </Link>
        }
      />

      <div className="crm-row" data-wrap="true">
        <StatusText tone={toneOf(idea.status)}>{t(`ideas.statuses.${idea.status}`)}</StatusText>
        <span className="text-2xs text-[var(--muted-foreground)]">
          {t('ideas.origin')}: {t(`ideas.origins.${idea.origin}`)} · {t('ideas.priority')}: {idea.priority}
        </span>
        <span className="text-2xs text-[var(--muted-foreground)]">
          {t('ideas.evaluation.sector')}: {sectorName(idea.sector)}
        </span>
      </div>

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
        <div className="crm-grid-2">
          <Card className="crm-panel">
            <CardHeader>
              <CardTitle>{t('ideas.evaluation.current')}</CardTitle>
            </CardHeader>
            <CardContent className="crm-stack">
              {idea.evaluation ? (
                <>
                  <div className="crm-row" data-wrap="false" data-justify="between">
                    <span className="text-2xl font-semibold tabular-nums text-[var(--foreground)]">
                      {idea.evaluation.score}
                      <span className="text-sm text-[var(--muted-foreground)]"> / 100</span>
                    </span>
                    <StatusText tone={idea.evaluation.score >= 60 ? 'success' : idea.evaluation.score >= 30 ? 'info' : 'warning'}>
                      {idea.evaluation.score >= 60
                        ? t('ideas.evaluation.verdictHigh')
                        : idea.evaluation.score >= 30
                          ? t('ideas.evaluation.verdictMid')
                          : t('ideas.evaluation.verdictLow')}
                    </StatusText>
                  </div>
                  <dl className="crm-stack" data-space="tight">
                    <div className="crm-row" data-wrap="false" data-justify="between">
                      <dt className="text-xs text-[var(--muted-foreground)]">{t('ideas.evaluation.impact')}</dt>
                      <dd className="text-xs tabular-nums">{idea.evaluation.impact} / 5</dd>
                    </div>
                    <div className="crm-row" data-wrap="false" data-justify="between">
                      <dt className="text-xs text-[var(--muted-foreground)]">{t('ideas.evaluation.confidence')}</dt>
                      <dd className="text-xs tabular-nums">{idea.evaluation.confidence} / 5</dd>
                    </div>
                    <div className="crm-row" data-wrap="false" data-justify="between">
                      <dt className="text-xs text-[var(--muted-foreground)]">{t('ideas.evaluation.effort')}</dt>
                      <dd className="text-xs tabular-nums">{idea.evaluation.effort} / 5</dd>
                    </div>
                    <div className="crm-row" data-wrap="false" data-justify="between">
                      <dt className="text-xs text-[var(--muted-foreground)]">{t('ideas.evaluation.scoredAgainst')}</dt>
                      <dd className="text-xs">{sectorName(idea.evaluationSector)}</dd>
                    </div>
                  </dl>
                  {idea.evaluation.notes && (
                    <p className="text-xs text-[var(--muted-foreground)]">{idea.evaluation.notes}</p>
                  )}
                  <div className="text-2xs text-[var(--muted-foreground)]">
                    {idea.evaluation.evaluatedBy ?? '—'} ·{' '}
                    {formatDateTime(idea.evaluation.evaluatedAt ? new Date(idea.evaluation.evaluatedAt) : null, locale)}
                  </div>
                </>
              ) : (
                <p className="text-xs text-[var(--muted-foreground)]">{t('ideas.evaluation.none')}</p>
              )}
            </CardContent>
          </Card>

          <Card className="crm-panel">
            <CardHeader>
              <CardTitle>{t('ideas.evaluation.score')}</CardTitle>
            </CardHeader>
            <CardContent className="crm-stack">
              <FormField label={t('ideas.evaluation.impact')} required>
                <Select value={impact} onValueChange={setImpact}>
                  {CRITERIA.map((value) => (
                    <option key={value} value={String(value)}>
                      {value}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label={t('ideas.evaluation.confidence')} required>
                <Select value={confidence} onValueChange={setConfidence}>
                  {CRITERIA.map((value) => (
                    <option key={value} value={String(value)}>
                      {value}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label={t('ideas.evaluation.effort')} required>
                <Select value={effort} onValueChange={setEffort}>
                  {CRITERIA.map((value) => (
                    <option key={value} value={String(value)}>
                      {value}
                    </option>
                  ))}
                </Select>
              </FormField>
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
              <Input readOnly value={score === null ? '—' : String(score)} aria-label={t('ideas.evaluation.preview')} />
              <p className="text-2xs text-[var(--muted-foreground)]">{t('ideas.evaluation.formula')}</p>
              <div className="crm-row" data-wrap="false">
                <Button loading={saving} disabled={score === null} onClick={() => void saveEvaluation()}>
                  {t('ideas.evaluation.save')}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'history' && (
        <Card className="divide-y divide-[var(--border)]">
          {historyState === 'loading' ? (
            <LoadingState rows={4} />
          ) : historyState === 'error' ? (
            <div className="p-[var(--space-4)]">
              <ErrorState
                message={t('ideas.history.failed')}
                onRetry={() => void loadHistory()}
                retryLabel={t('common.retry')}
              />
            </div>
          ) : history.length === 0 ? (
            <div className="p-[var(--space-6)]">
              <EmptyState icon={History} title={t('ideas.history.empty')} headingLevel={2} />
            </div>
          ) : (
            history.map((entry) => (
              <div key={entry.id} className="crm-stack p-[var(--space-4)]" data-space="tight">
                <div className="crm-row" data-wrap="false" data-justify="between">
                  <span className="text-xs font-semibold text-[var(--foreground)]">{actionLabel(entry.action)}</span>
                  <span className="font-mono-tech text-2xs tabular-nums text-[var(--muted-foreground)]">
                    {formatDateTime(new Date(entry.createdAt), locale)}
                  </span>
                </div>
                <div className="text-2xs text-[var(--muted-foreground)]">
                  {t('ideas.history.by')}: {entry.actorLabel || entry.actorType}
                </div>
                {describeChanges(entry).length > 0 && (
                  <ul className="crm-stack" data-space="tight">
                    {describeChanges(entry).map((change) => (
                      <li key={change.field} className="text-2xs">
                        <span className="text-[var(--muted-foreground)]">
                          {change.label ? t(`ideas.history.fields.${change.label}`) : change.field}:
                        </span>{' '}
                        <span>
                          {change.previous === null || change.previous === undefined || change.previous === ''
                            ? historyValue(change.kind, change.next)
                            : t('ideas.history.change')
                                .replace('{from}', () => historyValue(change.kind, change.previous))
                                .replace('{to}', () => historyValue(change.kind, change.next))}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))
          )}
        </Card>
      )}

      {tab === 'attachments' && (
        <div className="crm-stack">
          <Card className="crm-panel">
            <CardHeader>
              <CardTitle>{t('ideas.attachments.upload')}</CardTitle>
            </CardHeader>
            <CardContent className="crm-stack">
              <FilePicker
                title={t('ideas.attachments.choose')}
                hint={t('ideas.attachments.hint').replace('{size}', formatBytes(maxBytes))}
                onFile={(file) => void upload(file)}
                disabled={uploading}
                icon={<Paperclip className="w-5 h-5" />}
              />
              {uploading && <p className="text-2xs text-[var(--muted-foreground)]">{t('ideas.attachments.uploading')}</p>}
            </CardContent>
          </Card>

          <Card className="divide-y divide-[var(--border)]">
            {attachmentsState === 'loading' ? (
              <LoadingState rows={3} />
            ) : attachmentsState === 'error' ? (
              <div className="p-[var(--space-4)]">
                <ErrorState
                  message={t('ideas.attachments.failed')}
                  onRetry={() => void loadAttachments()}
                  retryLabel={t('common.retry')}
                />
              </div>
            ) : attachments.length === 0 ? (
              <div className="p-[var(--space-6)]">
                <EmptyState icon={Paperclip} title={t('ideas.attachments.empty')} headingLevel={2} />
              </div>
            ) : (
              attachments.map((attachment) => (
                <div key={attachment.id} className="crm-row p-[var(--space-4)]" data-wrap="true" data-justify="between">
                  <div className="crm-stack" data-space="tight">
                    <span className="text-xs font-semibold text-[var(--foreground)]">{attachment.fileName}</span>
                    <span className="text-2xs text-[var(--muted-foreground)]">
                      {attachment.mimeType} · {formatBytes(attachment.sizeBytes)} ·{' '}
                      {formatDateTime(new Date(attachment.createdAt), locale)}
                      {attachment.uploadedBy ? ` · ${attachment.uploadedBy}` : ''}
                    </span>
                  </div>
                  {attachment.downloadUrl ? (
                    <a
                      href={attachment.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="crm-tile"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{t('ideas.attachments.open')}</span>
                    </a>
                  ) : (
                    <span className="text-2xs text-[var(--muted-foreground)]">{t('ideas.attachments.unavailable')}</span>
                  )}
                </div>
              ))
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
