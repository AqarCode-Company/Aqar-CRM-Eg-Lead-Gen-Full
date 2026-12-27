'use client';
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useI18n } from '@aqar/i18n';
import { Button, Checkbox, Dialog, FormField, Input, Select, Textarea } from '@aqar/ui/primitives';
import { useToast } from '@aqar/ui/toast';
import { fetchEvidenceLibrary } from '../evidence/evidenceService';
import { researchCopy, researchError } from './researchCopy';
import {
  removeRecord,
  saveFinding,
  saveItem,
  saveValidation,
  type Certainty,
  type FindingSource,
  type ItemKind,
  type Outcome,
  type ResearchFinding,
  type ResearchItem,
} from './researchService';

/** The states a reader sets by hand. A hypothesis moves by a recorded test, a conclusion has none. */
const HAND_STATES: Partial<Record<ItemKind, string[]>> = {
  objective: ['open', 'met', 'dropped'],
  question: ['open', 'answered', 'dropped'],
};
const CERTAINTIES: Certainty[] = ['verified', 'estimate', 'assumption'];
const OUTCOMES: Outcome[] = ['supported', 'refuted', 'inconclusive'];

interface DialogProps {
  projectId: string;
  onClose: () => void;
  onSaved: () => void;
}

/** One dialog with a save that reports its refusal in place, so what was typed is not lost. */
function RecordDialog({
  title,
  ready,
  action,
  danger = false,
  done,
  save,
  onClose,
  onSaved,
  children,
}: {
  title: string;
  ready: boolean;
  action: string;
  danger?: boolean;
  done: string;
  save: () => Promise<unknown>;
  onClose: () => void;
  onSaved: () => void;
  children: ReactNode;
}) {
  const { locale } = useI18n();
  const copy = researchCopy(locale);
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await save();
      showToast(done, 'success');
      onSaved();
    } catch (err) {
      setError(researchError(err, locale));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      closeLabel={copy.close}
      footer={
        <div className="crm-row" data-justify="end">
          <Button variant="ghost" onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={busy} disabled={!ready} onClick={() => void submit()}>
            {action}
          </Button>
        </div>
      }
    >
      <div className="crm-stack" data-space="loose">
        {children}
        {error && (
          <p role="alert" className="text-xs text-[var(--error-text)]">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/** An objective, a question, a hypothesis or a conclusion. */
export function ItemDialog({ projectId, kind, item, ...rest }: DialogProps & { kind: ItemKind; item: ResearchItem | null }) {
  const { locale } = useI18n();
  const copy = researchCopy(locale);
  const [body, setBody] = useState(item?.body ?? '');
  const [note, setNote] = useState(item?.note ?? '');
  const [state, setState] = useState(item?.state ?? '');
  const states = HAND_STATES[kind];
  return (
    <RecordDialog
      {...rest}
      title={copy.kinds[kind].one}
      ready={Boolean(body.trim())}
      action={copy.save}
      done={copy.saved}
      save={() =>
        saveItem({
          projectId,
          ...(item ? { id: item.id } : {}),
          kind,
          body: body.trim(),
          note: note.trim(),
          ...(states && state ? { state } : {}),
        })
      }
    >
      <FormField label={copy.text} required>
        <Textarea value={body} maxLength={1000} rows={3} onChange={(event) => setBody(event.target.value)} />
      </FormField>
      {item && states && (
        <FormField label={copy.state}>
          <Select value={state} onChange={(event) => setState(event.target.value)}>
            {states.map((option) => (
              <option key={option} value={option}>
                {copy.states[option]}
              </option>
            ))}
          </Select>
        </FormField>
      )}
      <FormField label={kind === 'question' ? copy.answer : copy.note}>
        <Textarea value={note} maxLength={2000} rows={2} onChange={(event) => setNote(event.target.value)} />
      </FormField>
    </RecordDialog>
  );
}

/** A finding, how certain it is, and the sources of the evidence library it rests on. */
export function FindingDialog({
  projectId,
  finding,
  questions,
  ...rest
}: DialogProps & { finding: ResearchFinding | null; questions: ResearchItem[] }) {
  const { locale } = useI18n();
  const copy = researchCopy(locale);
  const [body, setBody] = useState(finding?.body ?? '');
  const [certainty, setCertainty] = useState<Certainty>(finding?.certainty ?? 'assumption');
  const [questionId, setQuestionId] = useState(finding?.questionId ?? '');
  const [cited, setCited] = useState<FindingSource[]>(finding?.sources ?? []);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<FindingSource[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      fetchEvidenceLibrary({ search: search.trim() })
        .then(({ sources }) => {
          if (!current) return;
          setSearchError(null);
          setFound(sources.slice(0, 20).map(({ id, title, url, publisher }) => ({ id, title: title || url, url, publisher })));
        })
        .catch((err) => {
          if (current) setSearchError(researchError(err, locale));
        });
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [search, locale]);

  // What is cited stays in view whatever the search returns, so a citation is never dropped unseen.
  const listed = [...cited, ...(found ?? []).filter((source) => !cited.some((held) => held.id === source.id))];
  return (
    <RecordDialog
      {...rest}
      title={copy.findingText}
      ready={Boolean(body.trim()) && (certainty !== 'verified' || cited.length > 0)}
      action={copy.save}
      done={copy.saved}
      save={() =>
        saveFinding({
          projectId,
          ...(finding ? { id: finding.id } : {}),
          body: body.trim(),
          certainty,
          questionId: questionId || null,
          sourceIds: cited.map((source) => source.id),
        })
      }
    >
      <FormField label={copy.findingText} required>
        <Textarea value={body} maxLength={2000} rows={3} onChange={(event) => setBody(event.target.value)} />
      </FormField>
      <FormField label={copy.certaintyLabel}>
        <Select value={certainty} onChange={(event) => setCertainty(event.target.value as Certainty)}>
          {CERTAINTIES.map((option) => (
            <option key={option} value={option}>
              {copy.certainties[option]}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField label={copy.question}>
        <Select value={questionId} onChange={(event) => setQuestionId(event.target.value)}>
          <option value="">{copy.noQuestion}</option>
          {questions.map((question) => (
            <option key={question.id} value={question.id}>
              {question.body}
            </option>
          ))}
        </Select>
      </FormField>
      <fieldset className="crm-stack">
        <legend className="text-xs font-medium">{copy.sources}</legend>
        {certainty === 'verified' && !cited.length && (
          <StatusLine>{copy.sourceNeeded}</StatusLine>
        )}
        <Input
          value={search}
          placeholder={copy.sourceSearch}
          aria-label={copy.sourceSearch}
          onChange={(event) => setSearch(event.target.value)}
        />
        {searchError && (
          <p role="alert" className="text-xs text-[var(--error-text)]">
            {searchError}
          </p>
        )}
        {listed.map((source) => {
          const checked = cited.some((held) => held.id === source.id);
          return (
            <div key={source.id} className="crm-row" data-wrap="false">
              <Checkbox
                checked={checked}
                aria-label={source.title}
                onCheckedChange={(next) =>
                  setCited((held) => (next ? [...held, source] : held.filter((entry) => entry.id !== source.id)))
                }
              />
              <span className="min-w-0 break-words text-xs" dir="auto">
                {source.title}
              </span>
            </div>
          );
        })}
        {found && !listed.length && <StatusLine>{copy.noSources}</StatusLine>}
        <Link href="/evidence" className="text-xs underline">
          {copy.evidenceLink}
        </Link>
      </fieldset>
    </RecordDialog>
  );
}

function StatusLine({ children }: { children: ReactNode }) {
  return <p className="text-xs text-[var(--muted-foreground)]">{children}</p>;
}

/** One test of a hypothesis. Tests are kept as a history, so a new one never rewrites the last. */
export function TestDialog({
  projectId,
  hypothesis,
  findings,
  ...rest
}: DialogProps & { hypothesis: ResearchItem; findings: ResearchFinding[] }) {
  const { locale } = useI18n();
  const copy = researchCopy(locale);
  const [outcome, setOutcome] = useState<Outcome>('inconclusive');
  const [findingId, setFindingId] = useState('');
  const [note, setNote] = useState('');
  return (
    <RecordDialog
      {...rest}
      title={copy.test}
      ready={Boolean(note.trim())}
      action={copy.save}
      done={copy.saved}
      save={() =>
        saveValidation({ projectId, hypothesisId: hypothesis.id, findingId: findingId || null, outcome, note: note.trim() })
      }
    >
      <p className="text-sm" dir="auto">
        {hypothesis.body}
      </p>
      <FormField label={copy.outcome}>
        <Select value={outcome} onChange={(event) => setOutcome(event.target.value as Outcome)}>
          {OUTCOMES.map((option) => (
            <option key={option} value={option}>
              {copy.states[option]}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField label={copy.basedOn}>
        <Select value={findingId} onChange={(event) => setFindingId(event.target.value)}>
          <option value="">{copy.noFinding}</option>
          {findings.map((finding) => (
            <option key={finding.id} value={finding.id}>
              {finding.body}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField label={copy.testNote} required>
        <Textarea value={note} maxLength={2000} rows={3} onChange={(event) => setNote(event.target.value)} />
      </FormField>
    </RecordDialog>
  );
}

/** Deleting is final, so it names what goes. */
export function RemoveDialog({
  projectId,
  id,
  what,
  body,
  ...rest
}: DialogProps & { id: string; what: 'item' | 'finding'; body: string }) {
  const { locale } = useI18n();
  const copy = researchCopy(locale);
  return (
    <RecordDialog
      {...rest}
      title={copy.removeTitle}
      ready
      danger
      action={copy.remove}
      done={copy.removed}
      save={() => removeRecord(projectId, id, what)}
    >
      <p className="text-sm" dir="auto">
        {body}
      </p>
    </RecordDialog>
  );
}
