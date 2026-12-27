import { useCallback, useEffect, useRef, useState } from 'react';
import { formatAppError } from '@aqar/shared-utils';
import { BookOpen, FlaskConical } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { Badge } from '@aqar/ui/controls';
import { Button, Card, FormField, Input, Progress, Select, Switch, Textarea } from '@aqar/ui/primitives';
import { Inset } from '@aqar/ui/layout';
import {
  deleteAssistantSkill,
  fetchSkillEvalHistory,
  getAssistantSkill,
  importAssistantSkill,
  listAssistantSkills,
  saveAssistantSkill,
  setAssistantSkillEnabled,
  startSkillEval,
  stepSkillEval,
  type AssistantCatalogue,
  type AssistantSkill,
  type EvalRun,
  type SkillJob,
} from '../crm/assistantService';

interface Draft {
  id?: string;
  slug: string;
  title: string;
  job: string;
  triggers: string;
  body: string;
  changeNote: string;
}

const EMPTY: Draft = { slug: '', title: '', job: 'any', triggers: '', body: '', changeNote: '' };
const percent = (value: number, locale: string) => `${Math.round(value * 100)}${locale === 'ar' ? '٪' : '%'}`;

const VERDICT_TONE = { helps: 'success', hurts: 'danger', no_difference: 'neutral', not_enough_data: 'warning' } as const;
const VERDICT_KEY = {
  helps: 'assistant.evalHelps',
  hurts: 'assistant.evalHurts',
  no_difference: 'assistant.evalNoDiff',
  not_enough_data: 'assistant.evalNotEnough',
} as const;

/**
 * Skills and their measurement. A skill is only called useful by a run that compared it with the
 * same model without it; the verdict, the scores and the error log all come from stored results.
 */
export function SkillsPanel({ catalogue }: { catalogue: AssistantCatalogue | null }) {
  const { t, locale } = useI18n();
  const pct = (value: number | null) => (value === null ? '—' : percent(value, locale));
  const [jobs, setJobs] = useState<SkillJob[]>([]);
  const [skills, setSkills] = useState<AssistantSkill[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [importUrl, setImportUrl] = useState('');
  const [evalFor, setEvalFor] = useState<string | null>(null);
  const [runs, setRuns] = useState<EvalRun[]>([]);
  const evalRequestId = useRef(0);
  const [model, setModel] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await listAssistantSkills();
      setJobs(result.jobs);
      setSkills(result.skills);
    } catch (err) {
      setError(formatAppError(err, locale, t('assistant.loadFailed')));
    }
  }, [locale, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const jobLabel = (id: string) => {
    const job = jobs.find((entry) => entry.id === id);
    return job ? (locale === 'ar' ? job.labelAr : job.labelEn) : t('assistant.skillJobAny');
  };
  const originLabel = { authored: 'assistant.skillOriginAuthored', imported: 'assistant.skillOriginImported', adapted: 'assistant.skillOriginAdapted' } as const;

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      await load();
    } catch (err) {
      setError(formatAppError(err, locale, t('assistant.saveFailed')));
    } finally {
      setBusy(false);
    }
  };

  const edit = async (skill: AssistantSkill) => {
    setError(null);
    let detail;
    try {
      detail = await getAssistantSkill(skill.id);
    } catch (err) {
      // The caller fires this with `void`, so a rejection here was silent: no draft, no message.
      setError(formatAppError(err, locale, t('assistant.loadFailed')));
      return;
    }
    setDraft({
      id: skill.id,
      slug: skill.slug,
      title: detail.skill.title,
      job: skill.job,
      triggers: skill.triggers.join('، '),
      body: detail.skill.body,
      changeNote: '',
    });
  };

  const save = () =>
    run(async () => {
      if (!draft) return;
      await saveAssistantSkill({
        id: draft.id,
        slug: draft.slug,
        title: draft.title,
        job: draft.job,
        triggers: draft.triggers.split(/[,،]/).map((word) => word.trim()).filter(Boolean),
        body: draft.body,
        changeNote: draft.changeNote,
      });
      setDraft(null);
    });

  const openEval = async (id: string) => {
    const requestId = ++evalRequestId.current;
    setEvalFor(id);
    setRuns([]);
    setError(null);
    try {
      const result = await fetchSkillEvalHistory(id);
      // A slower response for a previously selected skill must never replace the active skill's runs.
      if (requestId === evalRequestId.current) setRuns(result.runs);
    } catch (err) {
      if (requestId !== evalRequestId.current) return;
      setError(formatAppError(err, locale, t('assistant.loadFailed')));
      setEvalFor(null);
    }
  };

  const verified = (catalogue?.groups ?? []).flatMap((group) =>
    group.models.filter((entry) => entry.probe?.status === 'ok').map((entry) => ({ ...entry, group })),
  );

  const runEval = async (skill: AssistantSkill) => {
    const [providerId, modelId] = model.split('::');
    if (!providerId || !modelId) return;
    setBusy(true);
    setError(null);
    try {
      const plan = await startSkillEval({ skillId: skill.id, providerId, modelId, job: skill.job === 'any' ? 'email_draft' : undefined });
      setProgress({ done: 0, total: plan.steps.length });
      for (const [index, step] of plan.steps.entries()) {
        await stepSkillEval({ runId: plan.runId, ...step });
        setProgress({ done: index + 1, total: plan.steps.length });
      }
      setRuns((await fetchSkillEvalHistory(skill.id)).runs);
      await load();
    } catch (err) {
      setError(formatAppError(err, locale, t('assistant.saveFailed')));
    } finally {
      setProgress(null);
      setBusy(false);
    }
  };

  return (
    <Card className="crm-panel">
      <div className="crm-row" data-wrap="false">
        <BookOpen className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
        <h2 className="text-sm font-semibold">{t('assistant.skillsTitle')}</h2>
      </div>
      <p className="mt-[var(--space-1)] text-xs text-[var(--muted-foreground)]">{t('assistant.skillsBody')}</p>
      {error && (
        <p role="alert" className="mt-[var(--space-2)] text-xs text-[var(--error-text)]">
          {error}
        </p>
      )}

      <div className="mt-[var(--space-3)] flex flex-wrap items-end gap-[var(--space-2)]">
        <FormField label={t('assistant.skillImportUrl')} className="min-w-[var(--control-min-width)] flex-1">
          <Input value={importUrl} onChange={(event) => setImportUrl(event.target.value)} dir="ltr" placeholder="https://" />
        </FormField>
        <Button
          variant="secondary"
          disabled={!importUrl.trim() || busy}
          onClick={() => void run(async () => { await importAssistantSkill(importUrl.trim()); setImportUrl(''); })}
        >
          {t('assistant.skillImport')}
        </Button>
        <Button onClick={() => setDraft({ ...EMPTY })} disabled={busy}>
          {t('assistant.skillNew')}
        </Button>
      </div>

      <ul className="mt-[var(--space-3)] flex flex-col gap-[var(--space-2)]">
        {skills.map((skill) => (
          <li key={skill.id} className="crm-inset">
            <div className="crm-toolbar">
              <span className="text-sm font-medium">{skill.title}</span>
              <Badge>{jobLabel(skill.job)}</Badge>
              <Badge tone={skill.origin === 'imported' ? 'warning' : 'neutral'}>{t(originLabel[skill.origin])}</Badge>
              <span className="text-2xs text-[var(--muted-foreground)]">
                {`${t('assistant.skillVersion')} ${skill.version} · ${skill.tokens} ${t('assistant.skillTokens')}`}
              </span>
              <span data-toolbar-end className="flex items-center gap-[var(--space-2)]">
                <Switch
                  checked={skill.enabled}
                  onCheckedChange={(next) => void run(() => setAssistantSkillEnabled(skill.id, next))}
                  aria-label={skill.title}
                />
                <span className="text-xs">{skill.enabled ? t('assistant.skillEnabled') : t('assistant.skillOff')}</span>
              </span>
            </div>
            {skill.sourceUrl && (
              <p className="mt-[var(--space-1)] break-all text-2xs text-[var(--muted-foreground)]" dir="ltr">
                {`${t('assistant.skillSource')}: ${skill.sourceUrl}${skill.sourceFetchedAt ? ` · ${t('assistant.skillFetched')} ${skill.sourceFetchedAt.slice(0, 10)}` : ''}`}
              </p>
            )}
            <div className="mt-[var(--space-2)] flex flex-wrap gap-[var(--space-2)]">
              <Button
                size="sm"
                variant="secondary"
                aria-label={`${t('assistant.skillEdit')} · ${skill.title}`}
                onClick={() => void edit(skill)}
              >
                {t('assistant.skillEdit')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                aria-label={`${t('assistant.evalTitle')} · ${skill.title}`}
                onClick={() => void openEval(skill.id)}
              >
                <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                {t('assistant.evalTitle')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`${t('assistant.skillDelete')} · ${skill.title}`}
                onClick={() => void run(() => deleteAssistantSkill(skill.id))}
              >
                {t('assistant.skillDelete')}
              </Button>
            </div>

            {evalFor === skill.id && (
              <div className="mt-[var(--space-3)] border-t border-[var(--border)] pt-[var(--space-3)]">
                <p className="text-xs text-[var(--muted-foreground)]">{t('assistant.evalBody')}</p>
                <div className="mt-[var(--space-2)] flex flex-wrap items-end gap-[var(--space-2)]">
                  <FormField label={t('assistant.evalModel')} className="min-w-[var(--control-min-width)]">
                    <Select value={model} onChange={(event) => setModel(String(event.target.value))} placeholder={t('assistant.evalPickModel')}>
                      <option value="">{t('assistant.evalPickModel')}</option>
                      {verified.map((entry) => (
                        <option key={`${entry.group.providerId}::${entry.id}`} value={`${entry.group.providerId}::${entry.id}`}>
                          {`${entry.name} · ${entry.group.providerLabel}`}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <Button onClick={() => void runEval(skill)} loading={busy && progress !== null} disabled={!model || busy}>
                    {`${t('assistant.evalRun')} (6 ${t('assistant.evalCalls')})`}
                  </Button>
                </div>
                {progress && (
                  <div className="mt-[var(--space-2)]">
                    <Progress value={progress.done} max={progress.total} label={t('assistant.evalProgress')} />
                    <p className="mt-[var(--space-1)] text-2xs text-[var(--muted-foreground)]">{`${t('assistant.evalProgress')} ${progress.done} / ${progress.total}`}</p>
                  </div>
                )}
                {runs.length === 0 && !progress && <p className="mt-[var(--space-2)] text-xs text-[var(--muted-foreground)]">{t('assistant.evalNone')}</p>}
                {runs.map((entry) => (
                  <div key={entry.id} className="mt-[var(--space-3)] rounded-[var(--radius)] bg-[var(--muted)]/40 p-[var(--space-2)]">
                    <div className="crm-row text-xs">
                      <Badge tone={VERDICT_TONE[entry.summary.verdict]}>{t(VERDICT_KEY[entry.summary.verdict])}</Badge>
                      <span>{`${t('assistant.skillVersion')} ${entry.version} · ${entry.modelId} · ${entry.at.slice(0, 16).replace('T', ' ')}`}</span>
                    </div>
                    <p className="mt-[var(--space-1)] text-xs">
                      {`${t('assistant.evalWith')}: ${pct(entry.summary.withSkill.mean)} · ${t('assistant.evalWithout')}: ${pct(entry.summary.baseline.mean)} · ${t('assistant.evalDelta')}: ${entry.summary.delta === null ? '—' : `${entry.summary.delta > 0 ? '+' : ''}${percent(entry.summary.delta, locale)}`}`}
                      {entry.summary.withSkill.errors + entry.summary.baseline.errors > 0
                        ? ` · ${entry.summary.withSkill.errors + entry.summary.baseline.errors} ${t('assistant.evalErrors')}`
                        : ''}
                      {` · ${t('assistant.evalCost')}: $${entry.totalCostUsd.toFixed(4)}`}
                    </p>
                    {entry.problems.length > 0 && (
                      <details className="mt-[var(--space-1)]">
                        <summary className="cursor-pointer text-xs">{`${t('assistant.evalProblems')} (${entry.problems.length})`}</summary>
                        <ul className="mt-[var(--space-1)] flex flex-col gap-[var(--space-1)] text-2xs">
                          {entry.problems.map((problem) => (
                            <li key={`${problem.caseId}-${problem.arm}`}>
                              <strong>{problem.caseLabel}</strong>
                              {` (${problem.arm === 'with_skill' ? t('assistant.evalArmWith') : t('assistant.evalArmWithout')}): `}
                              {problem.error ?? problem.failedChecks.join('، ')}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>

      {draft && (
        <Inset tone="accent" className="mt-[var(--space-3)]">
          <div className="crm-grid-2">
            <FormField label={t('assistant.skillTitle')}>
              <Input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
            </FormField>
            <FormField label={t('assistant.skillSlug')}>
              <Input value={draft.slug} disabled={Boolean(draft.id)} dir="ltr" onChange={(event) => setDraft({ ...draft, slug: event.target.value })} />
            </FormField>
            <FormField label={t('assistant.skillJob')}>
              <Select value={draft.job} onChange={(event) => setDraft({ ...draft, job: String(event.target.value) })}>
                <option value="any">{t('assistant.skillJobAny')}</option>
                {jobs.map((job) => (
                  <option key={job.id} value={job.id}>{locale === 'ar' ? job.labelAr : job.labelEn}</option>
                ))}
              </Select>
            </FormField>
            <FormField label={t('assistant.skillTriggers')}>
              <Input value={draft.triggers} onChange={(event) => setDraft({ ...draft, triggers: event.target.value })} />
            </FormField>
          </div>
          <FormField label={t('assistant.skillBody')}>
            <Textarea rows={7} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} />
          </FormField>
          {draft.id && (
            <FormField label={t('assistant.skillChangeNote')}>
              <Input value={draft.changeNote} onChange={(event) => setDraft({ ...draft, changeNote: event.target.value })} />
            </FormField>
          )}
          <div className="crm-row" data-wrap="false" data-align="stretch">
            <Button onClick={() => void save()} loading={busy} disabled={!draft.title.trim() || !draft.slug.trim() || draft.body.trim().length < 20}>
              {t('assistant.skillSave')}
            </Button>
            <Button variant="secondary" onClick={() => setDraft(null)}>{t('assistant.skillCancel')}</Button>
          </div>
        </Inset>
      )}
    </Card>
  );
}
