'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRightCircle, Eye, Lightbulb, Pencil, Plus } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { PageHeader } from '@aqar/ui/layout';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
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
import { listOpportunitiesForConversion } from './opportunities';
import {
  IDEA_NEXT_TRANSITIONS,
  IDEA_ORIGINS,
  IDEA_STATUSES,
  convertIdea,
  listIdeas,
  saveIdea,
  transitionIdea,
  type Idea,
  type IdeaOrigin,
  type IdeaStatus,
} from './ideaService';

const EMPTY_FORM = {
  title: '',
  summary: '',
  problemStatement: '',
  hypothesis: '',
  targetAudience: '',
  expectedValue: '',
  origin: 'user' as IdeaOrigin,
  priority: '0',
};

type FormState = typeof EMPTY_FORM;

/** Mirrors the server's clamp in api/_lib/ideas.ts and the CHECK on crm.ideas.priority. */
const PRIORITY_MIN = 0;
const PRIORITY_MAX = 100;

function priorityOf(value: string): { value: number; valid: boolean } {
  if (value.trim() === '') return { value: PRIORITY_MIN, valid: true };
  const parsed = Number(value);
  const valid =
    Number.isFinite(parsed) && Number.isInteger(parsed) && parsed >= PRIORITY_MIN && parsed <= PRIORITY_MAX;
  return { value: valid ? parsed : PRIORITY_MIN, valid };
}

function toneOf(status: IdeaStatus): 'success' | 'error' | 'warning' | 'info' | 'neutral' {
  if (status === 'validated' || status === 'converted') return 'success';
  if (status === 'rejected') return 'error';
  if (status === 'parked') return 'warning';
  if (status === 'under_review' || status === 'submitted') return 'info';
  return 'neutral';
}

export function IdeasView() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Which idea and transition is in flight: a shared flag put a spinner on every button in the list.
  const [pending, setPending] = useState<{ id: string; transition: string } | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Idea | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);

  const [reasonFor, setReasonFor] = useState<{ idea: Idea; transition: string; requires: 'reason' | 'validationNotes' } | null>(null);
  const [reason, setReason] = useState('');

  const [converting, setConverting] = useState<Idea | null>(null);
  const [opportunities, setOpportunities] = useState<Array<{ id: string; title: string }>>([]);
  const [opportunitiesState, setOpportunitiesState] = useState<'idle' | 'loading' | 'error' | 'ready'>('idle');
  const [convertTarget, setConvertTarget] = useState('');
  const [cursor, setCursor] = useState<{ updatedAt: string; id: string } | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Each load supersedes the one before it: a slow answer for an earlier filter must not replace, or
  // be appended to, the list the current filter shows.
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++latestRequest.current;
    // The page in flight, if any, belongs to the list being replaced.
    setLoadingMore(false);
    setLoading(true);
    setError(null);
    try {
      const page = await listIdeas({ status: filter === 'all' ? undefined : filter, limit: 50 });
      if (latestRequest.current !== requestId) return;
      setIdeas(page.ideas);
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (err) {
      if (latestRequest.current === requestId) setError(formatAppError(err, locale));
    } finally {
      if (latestRequest.current === requestId) setLoading(false);
    }
  }, [filter, locale]);

  useEffect(() => {
    void load();
    return () => {
      latestRequest.current += 1;
    };
  }, [load]);

  /** The list is paged: without this, a workspace with more than 50 matching ideas hides the rest. */
  const loadMore = async () => {
    if (!cursor) return;
    const requestId = latestRequest.current;
    setLoadingMore(true);
    try {
      const page = await listIdeas({ status: filter === 'all' ? undefined : filter, limit: 50, cursor });
      if (latestRequest.current !== requestId) return;
      setIdeas((current) => [...current, ...page.ideas]);
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (err) {
      if (latestRequest.current === requestId) showToast(formatAppError(err, locale), 'error');
    } finally {
      if (latestRequest.current === requestId) setLoadingMore(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setEditorOpen(true);
  };

  const openEdit = (idea: Idea) => {
    setEditing(idea);
    setForm({
      title: idea.title,
      summary: idea.summary ?? '',
      problemStatement: idea.problemStatement ?? '',
      hypothesis: idea.hypothesis ?? '',
      targetAudience: idea.targetAudience ?? '',
      expectedValue: idea.expectedValue ?? '',
      origin: idea.origin,
      priority: String(idea.priority),
    });
    setEditorOpen(true);
  };

  const priority = priorityOf(form.priority);

  const save = async () => {
    if (!form.title.trim() || !priority.valid) return;
    setBusy(true);
    try {
      await saveIdea({
        ...(editing ? { id: editing.id } : {}),
        title: form.title,
        summary: form.summary,
        problemStatement: form.problemStatement,
        hypothesis: form.hypothesis,
        targetAudience: form.targetAudience,
        expectedValue: form.expectedValue,
        origin: form.origin,
        priority: priority.value,
      });
      setEditorOpen(false);
      showToast(t('ideas.saved'));
      await load();
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  const act = async (idea: Idea, transition: string, requires: 'reason' | 'validationNotes' | null) => {
    if (requires) {
      setReason('');
      setReasonFor({ idea, transition, requires });
      return;
    }
    await runTransition(idea, transition, {});
  };

  const runTransition = async (
    idea: Idea,
    transition: string,
    extra: { reason?: string; validationNotes?: string },
  ) => {
    setPending({ id: idea.id, transition });
    try {
      await transitionIdea(idea.id, transition, extra);
      setReasonFor(null);
      showToast(t('ideas.moved'));
      await load();
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setPending(null);
    }
  };

  const loadOpportunities = async () => {
    setOpportunitiesState('loading');
    try {
      const rows = await listOpportunitiesForConversion(150);
      setOpportunities(rows.map((row) => ({ id: row.id, title: row.title })));
      setOpportunitiesState('ready');
    } catch {
      setOpportunities([]);
      setOpportunitiesState('error');
    }
  };

  const openConvert = async (idea: Idea) => {
    setConverting(idea);
    setConvertTarget('');
    if (!user) return;
    await loadOpportunities();
  };

  const convert = async () => {
    if (!converting || !convertTarget) return;
    setBusy(true);
    try {
      await convertIdea(converting.id, 'opportunity', convertTarget);
      setConverting(null);
      showToast(t('ideas.converted'));
      await load();
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="crm-page-stack">
      <PageHeader
        title={t('ideas.title')}
        description={t('ideas.subtitle')}
        actions={
          <PageHeaderActions
            primary={
              <Button size="sm" onClick={openCreate}>
                <Plus className="w-4 h-4" />
                <span>{t('ideas.new')}</span>
              </Button>
            }
          />
        }
      />

      <div className="crm-row" data-wrap="false">
        <Select value={filter} onValueChange={setFilter} aria-label={t('ideas.status')}>
          <option value="all">{t('ideas.allStatuses')}</option>
          {IDEA_STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(`ideas.statuses.${status}`)}
            </option>
          ))}
        </Select>
      </div>

      {loading ? (
        <LoadingState rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />
      ) : ideas.length === 0 ? (
        <EmptyState
          icon={Lightbulb}
          title={t('ideas.empty')}
          description={t('ideas.emptyBody')}
          // The page's only content when there are no ideas, so this is the h2 under the
          // header's h1 rather than an h3 with nothing above it.
          headingLevel={2}
          action={
            <Button size="sm" onClick={openCreate}>
              <Plus className="w-4 h-4" />
              <span>{t('ideas.new')}</span>
            </Button>
          }
        />
      ) : (
        <div className="crm-grid-2">
          {ideas.map((idea) => (
            <Card key={idea.id} className="crm-panel">
              <CardHeader>
                <div className="crm-row" data-wrap="false">
                  <CardTitle>{idea.title}</CardTitle>
                  <StatusText tone={toneOf(idea.status)}>{t(`ideas.statuses.${idea.status}`)}</StatusText>
                </div>
              </CardHeader>
              <CardContent className="crm-stack">
                {idea.summary && <p className="text-xs text-[var(--muted-foreground)]">{idea.summary}</p>}
                <div className="text-2xs text-[var(--muted-foreground)]">
                  {t(`ideas.origins.${idea.origin}`)} · {t('ideas.priority')}: {idea.priority}
                  {idea.convertedId
                    ? ` · ${t('ideas.convertedTo')}: ${idea.convertedTitle ?? idea.convertedId}`
                    : ''}
                </div>
                <div className="crm-row" data-wrap="true">
                  {/* The record's own screen: its evaluation, its audit history and its attachments. */}
                  <Link href={`/ideas/${encodeURIComponent(idea.id)}`} className="crm-tile">
                    <Eye className="w-3.5 h-3.5" />
                    <span>{t('ideas.detail.open')}</span>
                  </Link>
                  <Button variant="secondary" size="sm" onClick={() => openEdit(idea)}>
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{t('common.edit')}</span>
                  </Button>
                  {IDEA_NEXT_TRANSITIONS[idea.status].map((entry) => (
                    <Button
                      key={entry.transition}
                      variant={entry.transition === 'reject' ? 'danger' : 'ghost'}
                      size="sm"
                      loading={pending?.id === idea.id && pending.transition === entry.transition}
                      disabled={pending !== null && !(pending.id === idea.id && pending.transition === entry.transition)}
                      onClick={() => void act(idea, entry.transition, entry.requires)}
                    >
                      {t(`ideas.transitions.${entry.transition}`)}
                    </Button>
                  ))}
                  {idea.status === 'validated' && (
                    <Button size="sm" onClick={() => void openConvert(idea)}>
                      <ArrowRightCircle className="w-3.5 h-3.5 rtl:rotate-180" />
                      <span>{t('ideas.convert')}</span>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
          {hasMore && (
            <div className="crm-row" data-wrap="true">
              <Button variant="secondary" size="sm" loading={loadingMore} onClick={() => void loadMore()}>
                {t('ideas.loadMore')}
              </Button>
            </div>
          )}
        </div>
      )}

      <Dialog
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? t('ideas.edit') : t('ideas.new')}
        closeLabel={t('common.close')}
        maxWidthClass="max-w-lg"
      >
        <div className="crm-stack">
          <FormField label={t('ideas.fields.title')} required>
            <Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          </FormField>
          <FormField label={t('ideas.fields.summary')}>
            <Textarea rows={2} value={form.summary} onChange={(event) => setForm({ ...form, summary: event.target.value })} />
          </FormField>
          <FormField label={t('ideas.fields.problem')}>
            <Textarea rows={2} value={form.problemStatement} onChange={(event) => setForm({ ...form, problemStatement: event.target.value })} />
          </FormField>
          <FormField label={t('ideas.fields.hypothesis')}>
            <Textarea rows={2} value={form.hypothesis} onChange={(event) => setForm({ ...form, hypothesis: event.target.value })} />
          </FormField>
          <FormField label={t('ideas.fields.audience')}>
            <Input value={form.targetAudience} onChange={(event) => setForm({ ...form, targetAudience: event.target.value })} />
          </FormField>
          <FormField label={t('ideas.fields.value')}>
            <Textarea rows={2} value={form.expectedValue} onChange={(event) => setForm({ ...form, expectedValue: event.target.value })} />
          </FormField>
          <FormField label={t('ideas.origin')}>
            <Select value={form.origin} onValueChange={(value) => setForm({ ...form, origin: value as IdeaOrigin })}>
              {IDEA_ORIGINS.map((origin) => (
                <option key={origin} value={origin}>
                  {t(`ideas.origins.${origin}`)}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label={t('ideas.priority')} error={priority.valid ? null : t('ideas.priorityRange')}>
            <Input
              type="number"
              min={PRIORITY_MIN}
              max={PRIORITY_MAX}
              step={1}
              value={form.priority}
              onChange={(event) => setForm({ ...form, priority: event.target.value })}
            />
          </FormField>
          <div className="crm-row" data-wrap="false">
            <Button loading={busy} onClick={() => void save()} disabled={!form.title.trim() || !priority.valid}>
              {t('common.save')}
            </Button>
            <Button variant="ghost" onClick={() => setEditorOpen(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(reasonFor)}
        onClose={() => setReasonFor(null)}
        title={reasonFor ? t(`ideas.transitions.${reasonFor.transition}`) : ''}
        closeLabel={t('common.close')}
        maxWidthClass="max-w-md"
      >
        <div className="crm-stack">
          <FormField label={reasonFor?.requires === 'reason' ? t('ideas.reason') : t('ideas.validationNotes')} required>
            <Textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} />
          </FormField>
          <div className="crm-row" data-wrap="false">
            <Button
              loading={pending !== null}
              disabled={!reason.trim() || pending !== null}
              onClick={() =>
                reasonFor &&
                void runTransition(
                  reasonFor.idea,
                  reasonFor.transition,
                  reasonFor.requires === 'reason'
                    ? { reason: reason.trim() }
                    : { validationNotes: reason.trim() },
                )
              }
            >
              {t('common.confirm')}
            </Button>
            <Button variant="ghost" onClick={() => setReasonFor(null)}>
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(converting)}
        onClose={() => setConverting(null)}
        title={t('ideas.convert')}
        closeLabel={t('common.close')}
        maxWidthClass="max-w-md"
      >
        <div className="crm-stack">
          {opportunitiesState === 'loading' ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('common.loading')}</p>
          ) : opportunitiesState === 'error' ? (
            <div className="crm-row" data-wrap="true">
              <p className="text-xs text-[var(--danger)]">{t('ideas.opportunitiesFailed')}</p>
              <Button variant="ghost" size="sm" onClick={() => void loadOpportunities()}>
                {t('common.retry')}
              </Button>
            </div>
          ) : opportunities.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('ideas.noOpportunities')}</p>
          ) : (
            <FormField label={t('ideas.convertTarget')} required>
              <Select value={convertTarget} onValueChange={setConvertTarget}>
                <option value="">{t('ideas.chooseOpportunity')}</option>
                {opportunities.map((opportunity) => (
                  <option key={opportunity.id} value={opportunity.id}>
                    {opportunity.title}
                  </option>
                ))}
              </Select>
            </FormField>
          )}
          <div className="crm-row" data-wrap="false">
            <Button loading={busy} disabled={!convertTarget} onClick={() => void convert()}>
              {t('common.confirm')}
            </Button>
            <Button variant="ghost" onClick={() => setConverting(null)}>
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
