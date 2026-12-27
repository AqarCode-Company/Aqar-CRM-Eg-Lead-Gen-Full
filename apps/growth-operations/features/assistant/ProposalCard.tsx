import { useI18n } from '@aqar/i18n';
import { DEFAULT_APP_URLS } from '@aqar/ui/shell';
import { Button, StatusText } from '@aqar/ui/primitives';
import type { AssistantProposal } from '../crm/assistantService';
import { applyErrorText, assistantCopy } from './assistantCopy';

interface Change {
  field: string;
  before: string | null;
  after: string;
  sourceUrl: string;
}

/** The values a proposal carries, each beside the one it would replace. */
export function proposalChanges(proposal: AssistantProposal): Change[] {
  const before = proposal.target?.before ?? {};
  const read = proposal.payload?.fields;
  if (read && typeof read === 'object') {
    return Object.entries(read as Record<string, { value?: unknown; sourceUrl?: unknown }>).map(([field, entry]) => ({
      field,
      before: before[field] ?? null,
      after: String(entry?.value ?? ''),
      sourceUrl: typeof entry?.sourceUrl === 'string' ? entry.sourceUrl : '',
    }));
  }
  return Object.entries(proposal.payload ?? {})
    .filter(([field, value]) => !field.endsWith('Id') && (typeof value === 'string' || typeof value === 'number') && value !== '')
    .map(([field, value]) => ({ field, before: before[field] ?? null, after: String(value), sourceUrl: '' }));
}

/** One proposal: what it is about, what would change, and the owner's decision. */
export function ProposalCard({
  proposal,
  busy,
  onDecide,
  onApply,
}: {
  proposal: AssistantProposal;
  busy: boolean;
  onDecide: (proposal: AssistantProposal, decision: 'approved' | 'rejected') => void;
  onApply: (proposal: AssistantProposal) => void;
}) {
  const { t, locale } = useI18n();
  const copy = assistantCopy(locale);
  const target = proposal.target;
  const updates = target?.mode === 'update';
  const waitingWrite = proposal.status === 'approved' && updates;

  return (
    <li aria-label={proposal.summary} className="crm-stack rounded-[var(--radius)] border border-[var(--border)] p-[var(--space-3)] text-xs">
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)]">
        <span className="font-semibold">{proposal.summary}</span>
        <StatusText tone={proposal.status === 'applied' ? 'success' : proposal.status === 'proposed' ? 'warning' : 'neutral'}>
          {t(`assistant.status.${proposal.status}`)}
        </StatusText>
      </div>
      {target && (
        <p className="text-[var(--muted-foreground)]">
          {`${t('assistant.target')}: `}
          {target.mode === 'new' ? (
            t('assistant.targetNew')
          ) : target.href ? (
            <a className="text-[var(--accent-text)] underline" href={`${DEFAULT_APP_URLS['crm-sales']}${target.href}`}>
              {target.name ?? target.id}
            </a>
          ) : (
            (target.name ?? target.id ?? '—')
          )}
        </p>
      )}
      <dl className="crm-stack" data-space="tight">
        {proposalChanges(proposal).map((change) => (
          <div key={change.field}>
            <dt className="text-2xs text-[var(--muted-foreground)]">{copy.fields[change.field] ?? change.field}</dt>
            <dd className="break-words">
              {updates && change.field in (target?.before ?? {}) && (
                <>
                  <span className="text-[var(--muted-foreground)]">{`${copy.from}: `}</span>
                  <bdi>{change.before || copy.empty}</bdi>
                  <span className="text-[var(--muted-foreground)]">{` · ${copy.to}: `}</span>
                </>
              )}
              <bdi className="font-medium">{change.after}</bdi>
              {/^https?:\/\//i.test(change.sourceUrl) && (
                <a className="ms-[var(--space-2)] text-[var(--accent-text)] underline" href={change.sourceUrl} target="_blank" rel="noreferrer">
                  {copy.source}
                </a>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {proposal.tool === 'enrich_company' && <p className="text-[var(--warning-text)]">{t('assistant.enrichWarn')}</p>}
      {proposal.status === 'approved' && !updates && <p>{copy.manual}</p>}
      {proposal.errorCode && (
        <p role="alert" className="text-[var(--error-text)]">
          {applyErrorText(t, proposal.errorCode)}
        </p>
      )}
      {proposal.status === 'proposed' && (
        <div className="crm-row">
          <Button size="sm" aria-label={copy.approveLabel(proposal.summary)} loading={busy} onClick={() => onDecide(proposal, 'approved')}>
            {t('assistant.approve')}
          </Button>
          <Button size="sm" variant="outline" aria-label={copy.rejectLabel(proposal.summary)} disabled={busy} onClick={() => onDecide(proposal, 'rejected')}>
            {t('assistant.reject')}
          </Button>
        </div>
      )}
      {waitingWrite && (
        <div className="crm-row">
          <Button size="sm" variant="secondary" loading={busy} onClick={() => onApply(proposal)}>
            {copy.applyAgain}
          </Button>
        </div>
      )}
    </li>
  );
}
