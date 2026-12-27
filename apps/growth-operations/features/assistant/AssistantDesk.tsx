import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Button, Card, FormField, Select, Textarea } from '@aqar/ui/primitives';
import { formatDateTime } from '@aqar/ui/formatting';
import {
  AUTO_FREE_MODEL,
  AssistantError,
  decideAssistantProposal,
  listAssistantProposals,
  sendAssistantMessage,
  type AssistantCatalogue,
  type AssistantProposal,
  type AssistantSettings,
  type ChatReply,
  type RateLimit,
} from '../crm/assistantService';
import { assistantCopy } from './assistantCopy';
import { applyApprovedProposal, needsOwner } from './proposalApply';
import { ProposalCard } from './ProposalCard';

interface Turn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  failed?: boolean;
  proposalIds?: string[];
}

/**
 * The conversation, and the proposals waiting for the owner.
 *
 * The two share one list of proposals, because the same proposal can be on screen twice: under the
 * answer that suggested it and among the waiting ones. A decision on either changes both.
 *
 * The assistant never writes. An approved change to a company is written by the same code a human
 * edit uses, in one transaction on the server, which checks it against the approved proposal.
 */
export function AssistantDesk({
  settings,
  catalogue,
  timezone,
}: {
  settings: AssistantSettings | null;
  catalogue: AssistantCatalogue | null;
  timezone: string;
}) {
  const { t, locale } = useI18n();
  const copy = assistantCopy(locale);
  const { user } = useAuth();
  const [proposals, setProposals] = useState<AssistantProposal[]>([]);
  const [proposalsFailed, setProposalsFailed] = useState(false);
  const [deciding, setDeciding] = useState<string | null>(null);
  // A proposal settled on this visit stays in the list with its result instead of vanishing.
  const [settledHere, setSettledHere] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const [selection, setSelection] = useState('');
  const [job, setJob] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [lastReply, setLastReply] = useState<ChatReply | null>(null);
  const [rateLimit, setRateLimit] = useState<RateLimit | null>(null);
  const conversationId = useRef<string | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);

  const loadProposals = useCallback(async () => {
    try {
      const response = await listAssistantProposals();
      setProposals(response.proposals);
      setProposalsFailed(false);
    } catch {
      setProposalsFailed(true);
    }
  }, []);

  useEffect(() => {
    void loadProposals();
  }, [loadProposals]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [turns, sending]);

  // Only a model that answered a check is offered. The free router is an alias, not a model.
  const groups = (catalogue?.groups ?? [])
    .map((group) => ({
      ...group,
      models: group.models.filter((model) => model.probe?.status === 'ok' || model.id === AUTO_FREE_MODEL),
    }))
    .filter((group) => group.models.length > 0);
  const choices = groups.flatMap((group) => group.models.map((model) => `${group.providerId}::${model.id}`));
  const saved = settings?.providerId && settings.modelId ? `${settings.providerId}::${settings.modelId}` : '';
  const chosen = [selection, saved].find((value) => choices.includes(value)) ?? choices[0] ?? '';
  const blocked = !settings?.enabled || !settings.hasKey;

  const patchProposal = (id: string, patch: Partial<AssistantProposal>) => {
    setProposals((current) => current.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)));
    setSettledHere((current) => new Set(current).add(id));
  };

  const apply = async (proposal: AssistantProposal) => {
    if (!user) return;
    setDeciding(proposal.id);
    try {
      const outcome = await applyApprovedProposal(user.uid, user.displayName || user.email || user.uid, proposal);
      patchProposal(
        proposal.id,
        outcome.status === 'applied'
          ? { status: 'applied', errorCode: null }
          : { status: 'approved', errorCode: outcome.code ?? 'generic' },
      );
    } catch (err) {
      patchProposal(proposal.id, { status: 'approved', errorCode: (err as { code?: string }).code ?? 'generic' });
    } finally {
      setDeciding(null);
    }
  };

  const decide = async (proposal: AssistantProposal, decision: 'approved' | 'rejected') => {
    setError(null);
    setDeciding(proposal.id);
    try {
      await decideAssistantProposal(proposal.id, decision);
      patchProposal(proposal.id, { status: decision, errorCode: null });
    } catch (err) {
      setError((err as { status?: number }).status === 404 ? t('assistant.applyError.proposal_missing') : t('assistant.saveFailed'));
      await loadProposals();
      return;
    } finally {
      setDeciding(null);
    }
    if (decision === 'approved' && proposal.target?.mode === 'update') await apply(proposal);
  };

  const send = async () => {
    const content = draft.trim();
    const [providerId, modelId] = chosen.split('::');
    if (!content || sending || blocked || !providerId || !modelId) return;
    setDraft('');
    const history: Turn[] = [...turns, { id: crypto.randomUUID(), role: 'user', content }];
    setTurns(history);
    setSending(true);
    try {
      const reply = await sendAssistantMessage({
        conversationId: conversationId.current,
        providerId,
        modelId,
        job: job || null,
        // A failed turn is this screen's own sentence, not something the assistant said.
        messages: history.filter((turn) => !turn.failed).map((turn) => ({ role: turn.role, content: turn.content })),
      });
      conversationId.current = reply.conversationId;
      setLastReply(reply);
      setRateLimit(reply.rateLimit);
      // A suggestion the server refused comes back without a payload, and there is nothing to decide.
      const fresh = reply.proposals.filter((proposal) => proposal.status === 'proposed');
      setProposals((current) => [...fresh, ...current]);
      setTurns((current) => [
        ...current,
        {
          id: reply.messageId,
          role: 'assistant',
          content: reply.text || (fresh.length ? t('assistant.proposal') : t('assistant.emptyReply')),
          proposalIds: fresh.map((proposal) => proposal.id),
        },
      ]);
    } catch (err) {
      if (err instanceof AssistantError && err.rateLimit) setRateLimit(err.rateLimit);
      const limited = err instanceof AssistantError && err.status === 429;
      const said = formatAppError(err, locale, t('assistant.sendFailed'));
      // Some refusals are worded in Arabic by the server and the rest in English for the logs. An
      // Arabic screen shows the first as it is and its own sentence instead of the second.
      const readable = locale === 'en' || /[\u0600-\u06FF]/.test(said);
      const text = limited ? copy.rateLimited : readable ? said : t('assistant.sendFailed');
      setTurns((current) => [...current, { id: crypto.randomUUID(), role: 'assistant', content: text, failed: true }]);
      // What was typed is put back, so a refusal does not cost the owner the question.
      setDraft((current) => current || content);
    } finally {
      setSending(false);
    }
  };

  const shownInChat = new Set(turns.flatMap((turn) => turn.proposalIds ?? []));
  const waiting = proposals.filter(
    (proposal) => !shownInChat.has(proposal.id) && (needsOwner(proposal) || settledHere.has(proposal.id)),
  );
  const cards = (list: AssistantProposal[]) =>
    list.map((proposal) => (
      <ProposalCard
        key={proposal.id}
        proposal={proposal}
        busy={deciding === proposal.id}
        onDecide={(entry, decision) => void decide(entry, decision)}
        onApply={(entry) => void apply(entry)}
      />
    ));

  return (
    <>
      {error && (
        <p role="alert" className="text-xs text-[var(--error-text)]">
          {error}
        </p>
      )}

      <Card className="crm-panel">
        <h2 className="text-sm font-semibold">{copy.chatTitle}</h2>
        <div className="crm-grid-2">
          <FormField label={t('assistant.model')}>
            <Select value={chosen} onValueChange={setSelection} disabled={blocked || choices.length === 0}>
              {choices.length === 0 && <option value="">{t('assistant.noModels')}</option>}
              {groups.map((group) => (
                <optgroup key={group.providerId} label={group.providerLabel}>
                  {group.models.map((model) => (
                    <option key={model.id} value={`${group.providerId}::${model.id}`}>
                      {`${model.name} · ${model.priceKnown ? t(model.free ? 'assistant.free' : 'assistant.paid') : t('assistant.priceUnknown')}`}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </FormField>
          <FormField label={t('assistant.jobLabel')}>
            <Select value={job} onValueChange={setJob} disabled={blocked}>
              <option value="">{t('assistant.jobNone')}</option>
              {Object.entries(copy.jobs).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <div ref={logRef} role="log" aria-label={copy.chatTitle} aria-live="polite" className="crm-stack max-h-96 overflow-y-auto" data-space="loose">
          {turns.length === 0 && <p className="text-xs text-[var(--muted-foreground)]">{t('assistant.intro')}</p>}
          {turns.map((turn) => (
            <div key={turn.id} className="crm-stack" data-space="tight">
              <span className="text-2xs text-[var(--muted-foreground)]">{turn.role === 'user' ? copy.you : copy.assistant}</span>
              <p
                dir="auto"
                className={`whitespace-pre-wrap break-words rounded-[var(--radius)] px-[var(--space-3)] py-[var(--space-2)] text-xs ${
                  turn.failed ? 'border border-[var(--error)] text-[var(--error-text)]' : 'bg-[var(--surface-muted)]'
                }`}
              >
                {turn.content}
              </p>
              {turn.proposalIds && turn.proposalIds.length > 0 && (
                <ul className="crm-stack">{cards(proposals.filter((entry) => turn.proposalIds?.includes(entry.id)))}</ul>
              )}
            </div>
          ))}
          {sending && <p className="text-xs text-[var(--muted-foreground)]">{t('assistant.thinking')}</p>}
        </div>

        {lastReply?.finishReason === 'length' && !sending && (
          <p className="text-2xs text-[var(--warning-text)]">{t('assistant.truncated')}</p>
        )}
        {lastReply?.answeredBy && (
          <p className="text-2xs text-[var(--muted-foreground)]">
            {`${t('assistant.answeredBy')} ${lastReply.fellBackFrom ? `${t('assistant.fellBack')} ` : ''}${lastReply.answeredBy.providerLabel} · ${lastReply.answeredBy.modelName}`}
          </p>
        )}
        {rateLimit && rateLimit.remaining !== null && (
          <p className="text-2xs text-[var(--muted-foreground)]">
            {`${t('assistant.remaining')} ${rateLimit.remaining}${rateLimit.limit === null ? '' : ` / ${rateLimit.limit}`}`}
            {rateLimit.resetAt ? ` · ${t('assistant.resets')} ${formatDateTime(new Date(rateLimit.resetAt), locale, timezone)}` : ''}
          </p>
        )}
        {settings && !settings.hasKey && <p className="text-xs text-[var(--warning-text)]">{t('assistant.noKey')}</p>}
        {settings && !settings.enabled && <p className="text-xs text-[var(--warning-text)]">{t('assistant.off')}</p>}
        {!blocked && choices.length === 0 && <p className="text-xs text-[var(--warning-text)]">{copy.noVerifiedModel}</p>}

        <Textarea
          rows={3}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            // While an input method is composing, Enter belongs to it.
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
          }}
          placeholder={t('assistant.placeholder')}
          aria-label={t('assistant.placeholder')}
          disabled={blocked || !chosen}
        />
        <div className="crm-row" data-justify="between">
          <span className="text-2xs text-[var(--muted-foreground)]">{`${t('assistant.proposeNote')} ${t('assistant.privacyNote')}`}</span>
          <Button size="sm" onClick={() => void send()} loading={sending} disabled={blocked || !chosen || !draft.trim()}>
            {t('assistant.send')}
          </Button>
        </div>
      </Card>

      <Card className="crm-panel">
        <h2 className="text-sm font-semibold">{copy.proposalsTitle}</h2>
        <p className="text-xs text-[var(--muted-foreground)]">{copy.proposalsBody}</p>
        {proposalsFailed ? (
          <div role="alert" className="flex flex-wrap items-center gap-[var(--space-2)] text-xs text-[var(--error-text)]">
            <span>{copy.proposalsFailed}</span>
            <Button size="sm" variant="secondary" onClick={() => void loadProposals()}>
              {t('common.retry')}
            </Button>
          </div>
        ) : waiting.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)]">{copy.proposalsEmpty}</p>
        ) : (
          <ul aria-label={copy.proposalsTitle} className="crm-stack">{cards(waiting)}</ul>
        )}
      </Card>
    </>
  );
}
