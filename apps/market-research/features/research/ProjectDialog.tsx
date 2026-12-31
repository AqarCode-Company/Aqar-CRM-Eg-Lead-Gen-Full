'use client';
import { useEffect, useState } from 'react';
import { fetchScopeOptions } from '@aqar/api-client';
import { useI18n } from '@aqar/i18n';
import { Button, Checkbox, DatePicker, Dialog, FormField, Input, Select, Textarea } from '@aqar/ui/primitives';
import { ScopeFields, type ScopeOptions } from '@aqar/ui/shell';
import { useScope } from '@aqar/ui/shell/scope';
import { useToast } from '@aqar/ui/toast';
import { searchResearchCompanies } from '../competitors/researchCrm';
import { hospitalityQuestions } from './hospitalityQuestions';
import { researchCopy, researchError } from './researchCopy';
import { listIdeas, saveProject, type NamedRecord, type ResearchProject } from './researchService';

/** Create a research project, or edit the one it is given. Mounted while open, so it starts clean. */
export function ProjectDialog({
  project,
  startFrom = '',
  onClose,
  onSaved,
}: {
  project: ResearchProject | null;
  /** The idea a new project starts from. */
  startFrom?: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { locale } = useI18n();
  const copy = researchCopy(locale);
  const { showToast } = useToast();
  const [title, setTitle] = useState(project?.title ?? '');
  const [summary, setSummary] = useState(project?.summary ?? '');
  const [scope, setScope] = useState<'internal' | 'client'>(project?.scope ?? 'internal');
  // A new study starts on the market and place already picked in the header.
  const header = useScope();
  const [studied, setStudied] = useState(project ? { market: project.market ?? '', place: project.place ?? '' } : header);
  const [options, setOptions] = useState<ScopeOptions | null>(null);
  const [optionsFailed, setOptionsFailed] = useState(false);
  const [companyId, setCompanyId] = useState(project?.companyId ?? '');
  const [ideaId, setIdeaId] = useState(project?.ideaId ?? startFrom);
  const [starter, setStarter] = useState(true);
  const [hospitalityStarter, setHospitalityStarter] = useState(false);
  const [startsOn, setStartsOn] = useState(project?.startsOn ?? '');
  const [dueOn, setDueOn] = useState(project?.dueOn ?? '');
  const [companySearch, setCompanySearch] = useState('');
  const [companies, setCompanies] = useState<NamedRecord[]>(
    project?.companyId ? [{ id: project.companyId, title: project.companyName || project.companyId }] : [],
  );
  const [ideas, setIdeas] = useState<NamedRecord[]>(
    project?.ideaId ? [{ id: project.ideaId, title: project.ideaTitle || project.ideaId }] : [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The idea is optional, so a list that cannot be read leaves the field as it is.
  useEffect(() => {
    let current = true;
    listIdeas()
      .then((next) => {
        if (current) setIdeas((held) => [...held.filter((idea) => !next.some((row) => row.id === idea.id)), ...next]);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    let current = true;
    fetchScopeOptions().then(
      (next) => {
        if (current) setOptions(next);
      },
      () => {
        if (current) setOptionsFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    const term = companySearch.trim();
    if (scope !== 'client' || !term) return;
    let current = true;
    const timer = setTimeout(() => {
      searchResearchCompanies(term)
        .then((found) => {
          if (!current) return;
          setCompanies(found.map((company) => ({ id: company.id, title: company.nameAr || company.nameEn || company.id })));
          setCompanyId((held) => (found.some((company) => company.id === held) ? held : ''));
        })
        .catch((err) => {
          if (current) setError(researchError(err, locale));
        });
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [companySearch, scope, locale]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const { id } = await saveProject({
        ...(project ? { id: project.id } : {}),
        title: title.trim(),
        summary: summary.trim(),
        scope,
        companyId: scope === 'client' ? companyId || null : null,
        ideaId: ideaId || null,
        startsOn: startsOn || null,
        dueOn: dueOn || null,
        ...studied,
        ...(!project && hospitalityStarter ? { questions: hospitalityQuestions(locale) }
          : !project && starter ? { questions: copy.starterQuestions } : {}),
      });
      showToast(copy.saved, 'success');
      onSaved(id);
    } catch (err) {
      setError(researchError(err, locale));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={project ? copy.edit : copy.create}
      closeLabel={copy.close}
      footer={
        <div className="crm-row" data-justify="end">
          <Button variant="ghost" onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button loading={busy} disabled={!title.trim() || (scope === 'client' && !companyId)} onClick={() => void submit()}>
            {copy.save}
          </Button>
        </div>
      }
    >
      <div className="crm-stack" data-space="loose">
        <FormField label={copy.name} required>
          <Input value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} />
        </FormField>
        <FormField label={copy.summary}>
          <Textarea value={summary} maxLength={4000} rows={3} onChange={(event) => setSummary(event.target.value)} />
        </FormField>
        {options && <ScopeFields options={options} value={studied} onChange={setStudied} />}
        {optionsFailed && <p className="text-xs text-[var(--muted-foreground)]">{copy.scopeFailed}</p>}
        <FormField label={copy.scope}>
          <Select value={scope} onChange={(event) => setScope(event.target.value as 'internal' | 'client')}>
            <option value="internal">{copy.internal}</option>
            <option value="client">{copy.client}</option>
          </Select>
        </FormField>
        {scope === 'client' && (
          <>
            <Input
              value={companySearch}
              placeholder={copy.companySearch}
              aria-label={copy.companySearch}
              onChange={(event) => setCompanySearch(event.target.value)}
            />
            <FormField label={copy.company} required>
              <Select value={companyId} onChange={(event) => setCompanyId(event.target.value)}>
                <option value="">{companySearch.trim() && !companies.length ? copy.companyNone : copy.companyChoose}</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.title}
                  </option>
                ))}
              </Select>
            </FormField>
          </>
        )}
        <FormField label={copy.idea}>
          <Select value={ideaId} onChange={(event) => setIdeaId(event.target.value)}>
            <option value="">{copy.noIdea}</option>
            {ideas.map((idea) => (
              <option key={idea.id} value={idea.id}>
                {idea.title}
              </option>
            ))}
          </Select>
        </FormField>
        {!project && (
          <div className="crm-stack">
            <div className="crm-row">
              <Checkbox checked={starter} onCheckedChange={(checked) => {
                setStarter(checked);
                if (checked) setHospitalityStarter(false);
              }} aria-label={copy.starter} />
              <div>
                <p className="text-sm">{copy.starter}</p>
                <p className="text-xs text-[var(--muted-foreground)]">{copy.starterHint}</p>
              </div>
            </div>
            <div className="crm-row">
              <Checkbox checked={hospitalityStarter} onCheckedChange={(checked) => {
                setHospitalityStarter(checked);
                if (checked) setStarter(false);
              }} aria-label={copy.hospitalityStarter} />
              <div>
                <p className="text-sm">{copy.hospitalityStarter}</p>
                <p className="text-xs text-[var(--muted-foreground)]">{copy.hospitalityHint}</p>
              </div>
            </div>
          </div>
        )}
        <div className="crm-grid-2">
          <FormField label={copy.startsOn}>
            <DatePicker value={startsOn} onChange={setStartsOn} />
          </FormField>
          <FormField label={copy.dueOn}>
            <DatePicker value={dueOn} onChange={setDueOn} />
          </FormField>
        </div>
        {error && (
          <p role="alert" className="text-xs text-[var(--error-text)]">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
