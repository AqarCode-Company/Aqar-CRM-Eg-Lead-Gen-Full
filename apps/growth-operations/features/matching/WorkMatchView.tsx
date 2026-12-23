import { useEffect, useMemo, useState } from 'react';
import { BriefcaseBusiness, ClipboardPaste, Flag, Plus, ShieldAlert, Sparkles, Trash2 } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { useToast } from '@aqar/ui/toast';
import { Form } from '@aqar/ui/form';
import { formatAppError } from '@aqar/shared-utils';
import { formatDateTime } from '@aqar/ui/formatting';
import { createAbortableRequestController, createRequestSequenceGuard } from '@aqar/shared-utils';
import {
  addWorkPost,
  fetchWorkMatching,
  removeWorkPost,
  saveSkillProfile,
  setWorkPostStatus,
  type PostStatus,
  type ScoredPost,
  type Skill,
  type Verdict,
  type WorkMatchingOverview,
} from './workMatchingService';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  Progress,
  SegmentedControl,
  Select,
  StatusText,
  Textarea,
} from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';

const VERDICT_TONE: Record<Verdict, 'success' | 'warning' | 'error'> = {
  take: 'success',
  ask: 'warning',
  pass: 'error',
};

const WEIGHT_LABEL: Record<1 | 2 | 3, string> = {
  1: 'workMatch.weightNice',
  2: 'workMatch.weightGood',
  3: 'workMatch.weightCore',
};

export function WorkMatchView({ timezone }: { timezone: string }) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const [data, setData] = useState<WorkMatchingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | Verdict | 'shortlisted'>('all');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [budget, setBudget] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');

  const [draftSkills, setDraftSkills] = useState<Skill[]>([]);
  const [newSkill, setNewSkill] = useState('');

  const [requestGuard] = useState(createRequestSequenceGuard);
  const [requestAbort] = useState(createAbortableRequestController);

  const load = async (quiet = false) => {
    const signal = requestAbort.begin();
    if (!user) {
      setProfileReady(false);
      setLoading(false);
      return;
    }
    const requestId = requestGuard.begin();
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const next = await fetchWorkMatching(signal);
      if (!requestGuard.isCurrent(requestId)) return;
      setData(next);
      setProfileReady(true);
      if (!profileOpen) setDraftSkills(next.skills);
    } catch (err) {
      if (requestGuard.isCurrent(requestId)) setError(formatAppError(err, locale));
    } finally {
      if (requestGuard.isCurrent(requestId)) setLoading(false);
    }
  };

  useEffect(() => {
    setProfileReady(false);
    void load();
    return () => {
      requestAbort.abort();
      requestGuard.invalidate();
    };
  }, [user?.uid]);

  const posts = data?.posts ?? [];
  const visible = useMemo(() => {
    if (filter === 'all') return posts;
    if (filter === 'shortlisted') return posts.filter((post) => post.status === 'shortlisted');
    return posts.filter((post) => post.verdict === filter);
  }, [posts, filter]);

  const submitPost = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const result = await addWorkPost({ title, body, budget: budget || null, sourceUrl: sourceUrl || null });
      showToast(`${t('workMatch.scored')} ${result.score}%`, 'success');
      setPasteOpen(false);
      setTitle('');
      setBody('');
      setBudget('');
      setSourceUrl('');
      await load(true);
    } catch (err) {
      setFormError(formatAppError(err, locale));
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (post: ScoredPost, status: PostStatus) => {
    setBusyId(post.id);
    try {
      await setWorkPostStatus(post.id, status);
      showToast(t(`workMatch.status.${status}`), 'success');
      await load(true);
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (post: ScoredPost) => {
    if (!window.confirm(t('workMatch.confirmRemove'))) return;
    setBusyId(post.id);
    try {
      await removeWorkPost(post.id);
      await load(true);
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const addSkill = () => {
    const name = newSkill.trim();
    if (name.length < 2) return;
    setDraftSkills((current) => [...current, { name, aliases: [name.toLowerCase()], weight: 2 }]);
    setNewSkill('');
  };

  const saveProfile = async () => {
    if (!profileReady) return;
    setSaving(true);
    setFormError(null);
    try {
      await saveSkillProfile(draftSkills);
      showToast(t('workMatch.profileSaved'), 'success');
      setProfileOpen(false);
      await load(true);
    } catch (err) {
      setFormError(formatAppError(err, locale));
    } finally {
      setSaving(false);
    }
  };

  const verdictChip = (verdict: Verdict) => (
    <StatusText tone={VERDICT_TONE[verdict]}>{t(`workMatch.verdict.${verdict}`)}</StatusText>
  );

  return (
    <div className="crm-page-stack">
      <PageHeader
        title={t('workMatch.title')}
        subtitle={t('workMatch.subtitle')}
        actions={
          <PageHeaderActions
            secondary={
              <Button
                variant="secondary"
                disabled={!profileReady || loading}
                onClick={() => {
                  if (!profileReady || !data) return;
                  setDraftSkills(data.skills);
                  setProfileOpen(true);
                }}
              >
                <Sparkles className="me-[calc(var(--space-1)+var(--space-px)+var(--space-px))] h-4 w-4" />
                {t('workMatch.editProfile')}
              </Button>
            }
            primary={
              <Button onClick={() => setPasteOpen(true)}>
                <Plus className="me-[calc(var(--space-1)+var(--space-px)+var(--space-px))] h-4 w-4" />
                {t('workMatch.pastePost')}
              </Button>
            }
          />
        }
      />

      {loading && <LoadingState rows={5} />}
      {!loading && error && <ErrorState message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />}

      {!loading && !error && data && (
        <>
          <div className="crm-grid-4">
            {[
              { label: t('workMatch.statPosts'), value: String(data.counts.total) },
              { label: t('workMatch.statTake'), value: String(data.counts.take), tone: 'success' },
              { label: t('workMatch.statAsk'), value: String(data.counts.ask), tone: 'warning' },
              { label: t('workMatch.statShortlisted'), value: String(data.counts.shortlisted) },
            ].map((stat) => (
              <Card key={stat.label}>
                <CardContent className="py-[calc(var(--space-2)+var(--space-px)+var(--space-px))]">
                  <div className="text-2xs leading-snug text-[var(--muted-foreground)]">{stat.label}</div>
                  <div
                    className={`mt-[calc(var(--space-1)/2)] text-sm font-semibold tabular-nums leading-tight sm:text-base ${
                      stat.tone === 'success'
                        ? 'text-[var(--success-text)]'
                        : stat.tone === 'warning'
                          ? 'text-[var(--warning-text)]'
                          : 'text-[var(--foreground)]'
                    }`}
                  >
                    {stat.value}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)]">
            <SegmentedControl
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: t('workMatch.filterAll') },
                { value: 'take', label: t('workMatch.verdict.take') },
                { value: 'ask', label: t('workMatch.verdict.ask') },
                { value: 'pass', label: t('workMatch.verdict.pass') },
                { value: 'shortlisted', label: t('workMatch.filterShortlisted') },
              ]}
            />
            <div className="text-2xs text-[var(--muted-foreground)]">
              {t('workMatch.profileCount')} {data.skills.length}
            </div>
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={ClipboardPaste}
              headingLevel={2}
              title={t('workMatch.empty')}
              description={t('workMatch.emptyDesc')}
              action={
                <Button variant="secondary" onClick={() => setPasteOpen(true)}>
                  {t('workMatch.pastePost')}
                </Button>
              }
            />
          ) : (
            <ul className="space-y-[calc(var(--space-2)+var(--space-px)+var(--space-px))]">
              {visible.map((post) => (
                <li key={post.id}>
                  <Card>
                    <CardContent className="space-y-[var(--space-3)] py-[var(--space-3)]">
                      <div className="flex flex-wrap items-start justify-between gap-[var(--space-3)]">
                        <div className="min-w-0">
                          <div className="crm-row">
                            <h2 className="text-sm font-semibold text-[var(--foreground)]">{post.title}</h2>
                            {verdictChip(post.verdict)}
                            {post.status !== 'new' && (
                              <span className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-secondary)] px-[calc(var(--space-1)+var(--space-px)+var(--space-px))] py-[calc(var(--space-1)/2)] text-2xs text-[var(--muted-foreground)]">
                                {t(`workMatch.status.${post.status}`)}
                              </span>
                            )}
                          </div>
                          <div className="mt-[var(--space-1)] flex flex-wrap items-center gap-x-[var(--space-3)] gap-y-[var(--space-1)] text-2xs text-[var(--muted-foreground)]">
                            {post.budget && <span>{post.budget}</span>}
                            <span>{formatDateTime(new Date(post.createdAt), locale, timezone)}</span>
                            {post.sourceUrl && (
                              <span dir="ltr" className="font-mono-tech">
                                {post.sourceUrl.replace(/^https?:\/\//, '').slice(0, 40)}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="crm-fact-row min-w-[var(--control-compact-width)]">
                          <span className="text-3xs text-[var(--muted-foreground)]">{t('workMatch.fit')}</span>
                          <span dir="ltr" className="text-lg font-semibold tabular-nums text-[var(--foreground)]">
                            {post.score}%
                          </span>
                        </div>
                      </div>

                      <Progress value={post.score} label={`${t('workMatch.fit')} ${post.score}%`} />

                      <div className="flex flex-wrap items-center gap-[calc(var(--space-1)+var(--space-px)+var(--space-px))]">
                        {post.matched.map((skill) => (
                          <span
                            key={skill}
                            className="rounded-[var(--radius)] border border-[var(--success)]/35 bg-[var(--success-muted)] px-[calc(var(--space-1)+var(--space-px)+var(--space-px))] py-[calc(var(--space-1)/2)] text-2xs text-[var(--success-text)]"
                          >
                            {skill}
                          </span>
                        ))}
                        {post.missingCore.map((skill) => (
                          <span
                            key={skill}
                            className="rounded-[var(--radius)] border border-[var(--warning)]/35 bg-[var(--warning-muted)] px-[calc(var(--space-1)+var(--space-px)+var(--space-px))] py-[calc(var(--space-1)/2)] text-2xs text-[var(--warning-text)]"
                          >
                            {t('workMatch.missing')} {skill}
                          </span>
                        ))}
                      </div>

                      {post.redFlags.length > 0 && (
                        <div className="rounded-[var(--radius)] border border-[var(--error)]/40 bg-[var(--error-muted)] p-[calc(var(--space-2)+var(--space-px)+var(--space-px))]">
                          <div className="mb-[var(--space-1)] flex items-center gap-[calc(var(--space-1)+var(--space-px)+var(--space-px))] text-2xs font-semibold text-[var(--error-text)]">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            {t('workMatch.redFlags')}
                          </div>
                          <ul className="space-y-[calc(var(--space-1)/2)]">
                            {post.redFlags.map((flag) => (
                              <li key={flag.code} className="flex items-center gap-[calc(var(--space-1)+var(--space-px)+var(--space-px))] text-2xs text-[var(--error-text)]">
                                <Flag className="h-3 w-3" />
                                {flag.detail}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-[calc(var(--space-1)+var(--space-px)+var(--space-px))]">
                        <Button
                          size="sm"
                          variant="outline"
                          loading={busyId === post.id}
                          onClick={() => void changeStatus(post, post.status === 'shortlisted' ? 'new' : 'shortlisted')}
                        >
                          <BriefcaseBusiness className="me-[calc(var(--space-1)+var(--space-px)+var(--space-px))] h-3.5 w-3.5" />
                          {post.status === 'shortlisted' ? t('workMatch.unshortlist') : t('workMatch.shortlist')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busyId === post.id}
                          onClick={() => void changeStatus(post, 'applied')}
                        >
                          {t('workMatch.markApplied')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busyId === post.id}
                          onClick={() => void changeStatus(post, 'dropped')}
                        >
                          {t('workMatch.markDropped')}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={t('workMatch.remove')}
                          disabled={busyId === post.id}
                          onClick={() => void remove(post)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <Dialog
        open={pasteOpen}
        onClose={() => setPasteOpen(false)}
        title={t('workMatch.pasteTitle')}
        subtitle={t('workMatch.pasteSubtitle')}
        footer={
          <div className="crm-row" data-wrap="false" data-justify="end">
            <Button variant="ghost" onClick={() => setPasteOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" form="work-post-form" loading={saving}>
              {t('workMatch.score')}
            </Button>
          </div>
        }
      >
        <Form id="work-post-form" className="crm-form-rows" onSubmit={(event) => void submitPost(event)}>
          <FormField label={t('workMatch.fieldTitle')}>
            <Input value={title} onChange={(event) => setTitle(event.target.value)} required />
          </FormField>
          <FormField label={t('workMatch.fieldBody')}>
            <Textarea
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={7}
              required
              placeholder={t('workMatch.fieldBodyPlaceholder')}
            />
          </FormField>
          <FormField label={t('workMatch.fieldBudget')}>
            <Input value={budget} onChange={(event) => setBudget(event.target.value)} />
          </FormField>
          <FormField label={t('workMatch.fieldSource')}>
            <Input dir="ltr" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} />
          </FormField>
          {formError && (
            <div role="alert" className="rounded-[var(--radius)] border border-[var(--error)]/40 bg-[var(--error-muted)] p-[calc(var(--space-2)+var(--space-px)+var(--space-px))] text-xs text-[var(--error-text)]">
              {formError}
            </div>
          )}
        </Form>
      </Dialog>

      <Dialog
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title={t('workMatch.profileTitle')}
        subtitle={t('workMatch.profileSubtitle')}
        footer={
          <div className="crm-row" data-wrap="false" data-justify="end">
            <Button variant="ghost" onClick={() => setProfileOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={saving} disabled={!profileReady} onClick={() => void saveProfile()}>
              {t('workMatch.saveProfile')}
            </Button>
          </div>
        }
      >
        <div className="crm-fact-list">
          {draftSkills.map((skill, index) => (
            <div
              key={`${skill.name}-${index}`}
              className="crm-row rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-secondary)] p-[var(--space-2)]"
            >
              <span className="flex-1 text-sm text-[var(--foreground)]">{skill.name}</span>
              <div className="w-36">
                <Select
                  aria-label={`${skill.name} · ${t(WEIGHT_LABEL[skill.weight])}`}
                  value={String(skill.weight)}
                  onValueChange={(value) =>
                    setDraftSkills((current) =>
                      current.map((entry, position) =>
                        position === index ? { ...entry, weight: Number(value) as 1 | 2 | 3 } : entry,
                      ),
                    )
                  }
                >
                  {([1, 2, 3] as const).map((weight) => (
                    <option key={weight} value={weight}>
                      {t(WEIGHT_LABEL[weight])}
                    </option>
                  ))}
                </Select>
              </div>
              <Button
                size="icon"
                variant="ghost"
                aria-label={t('workMatch.removeSkill')}
                onClick={() => setDraftSkills((current) => current.filter((_, position) => position !== index))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}

          <div className="crm-row" data-wrap="false" data-align="end">
            <div className="flex-1">
              <FormField label={t('workMatch.addSkill')}>
                <Input
                  value={newSkill}
                  onChange={(event) => setNewSkill(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addSkill();
                    }
                  }}
                />
              </FormField>
            </div>
            <Button variant="secondary" onClick={addSkill}>
              {t('workMatch.add')}
            </Button>
          </div>
          {formError && (
            <div role="alert" className="rounded-[var(--radius)] border border-[var(--error)]/40 bg-[var(--error-muted)] p-[calc(var(--space-2)+var(--space-px)+var(--space-px))] text-xs text-[var(--error-text)]">
              {formError}
            </div>
          )}
        </div>
      </Dialog>
    </div>
  );
}
