import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { DURATION, EASE_OUT } from '@aqar/ui';
import { formatAppError } from '@aqar/shared-utils';
import { MessageSquare, Send, Sparkles, X } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { useAuth } from '@aqar/auth';
import { Button, Card, Select, Switch, Textarea } from '@aqar/ui/primitives';
import {
  AUTO_FREE_MODEL,
  AssistantError,
  decideAssistantProposal,
  fetchAssistantModels,
  fetchAssistantSettings,
  sendAssistantMessage,
  updateAssistantSettings,
  type AssistantCatalogue,
  type AssistantModel,
  type AssistantProposal,
  type AssistantSettings,
  type RateLimit,
} from '../crm/assistantService';
import { applyApprovedProposal } from '../crm/proposalApplyService';

interface Turn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  error?: boolean;
  proposals?: AssistantProposal[];
}

/**
 * The server refuses with a code and an English sentence for the logs. The card says it in the
 * owner's language; an unknown code falls back to the generic sentence rather than leaking English.
 */
function applyErrorText(t: (key: string) => string, code: string | null | undefined): string {
  const key = `assistant.applyError.${code ?? 'generic'}`;
  const text = t(key);
  return text === key ? t('assistant.applyError.generic') : text;
}

/** Wrap a latin/numeric run so it reads left-to-right inside an Arabic sentence. */
function ltr(value: string): string {
  return `\u2066${value}\u2069`;
}

function formatPrice(value: number): string {
  if (value === 0) return '0';
  if (value < 0.01) return value.toFixed(4);
  if (value < 1) return value.toFixed(3);
  return value.toFixed(2);
}

function formatContext(tokens: number): string {
  if (tokens >= 1_000_000) return `${Math.round(tokens / 100_000) / 10}M`;
  if (tokens >= 1000) return `${Math.round(tokens / 1000)}K`;
  return String(tokens);
}

/**
 * The assistant panel.
 *
 * Three things this widget is careful about:
 *
 *   - The model list is whatever the catalogue returned, grouped free and paid by price, with the
 *     price per million tokens and the context window shown beside each paid model.
 *   - The switch is a real stop: it writes `enabled` on the server, and the server refuses a chat
 *     when it is off, so closing the panel is not the only thing standing between the assistant and
 *     a request.
 *   - The assistant never applies anything. The card offers اعتماد or رفض; the owner's approval is
 *     what lets the change be written, and it is written by the same code a human edit uses, in one
 *     transaction on the server, which checks it against the proposal the owner approved.
 */
const ASSISTANT_JOBS = [
  { id: 'email_draft', ar: 'مسودة رسالة لعميل', en: 'Customer email draft' },
  { id: 'support_reply', ar: 'رد دعم', en: 'Support reply' },
  { id: 'lead_work', ar: 'عمل على العملاء المحتملين', en: 'Lead work' },
  { id: 'dev_help', ar: 'مساعدة تطويرية', en: 'Development help' },
  { id: 'search', ar: 'بحث داخل النظام', en: 'Search' },
] as const;

export function AssistantWidget() {
  const { t, locale } = useI18n();
  const canAnimateTurns = useReducedMotion() === false;
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<AssistantSettings | null>(null);
  const [catalogue, setCatalogue] = useState<AssistantCatalogue | null>(null);
  const [catalogueError, setCatalogueError] = useState<string | null>(null);
  /** The selection is providerId::modelId, so two providers can offer the same model id. */
  const [selection, setSelection] = useState('');
  const [answeredBy, setAnsweredBy] = useState<string | null>(null);
  const [job, setJob] = useState('');
  // null = automatic: details are open on an empty chat and fold away once a conversation starts.
  const [detailsOpen, setDetailsOpen] = useState<boolean | null>(null);
  const [skillsUsed, setSkillsUsed] = useState<string[]>([]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [rateLimit, setRateLimit] = useState<RateLimit | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();
  const ownerId = user?.uid ?? '';
  const actorLabel = user?.displayName || user?.email || 'assistant';
  const conversationId = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [nextSettings, nextCatalogue] = await Promise.all([
        fetchAssistantSettings(),
        fetchAssistantModels().catch((err: unknown) => {
          setCatalogueError(formatAppError(err, locale, t('assistant.catalogueFailed')));
          return null;
        }),
      ]);
      setSettings(nextSettings);
      if (nextCatalogue) setCatalogue(nextCatalogue);
      // A free-first default: the router alias picks whichever free model is available, so a
      // congested model does not look like a broken assistant on first use.
      const firstGroup = nextCatalogue?.groups[0];
      const preferred =
        nextSettings.providerId && nextSettings.modelId
          ? `${nextSettings.providerId}::${nextSettings.modelId}`
          : firstGroup
            ? `${firstGroup.providerId}::${firstGroup.models[0]?.id ?? ''}`
            : '';
      setSelection((current) => current || preferred);
    } catch (err) {
      setError(formatAppError(err, locale, t('assistant.loadFailed')));
    }
  }, [t]);

  useEffect(() => {
    if (open && !settings) void load();
  }, [open, settings, load]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [turns]);

  // Only a model that answered a probe is offered. The automatic free target is a routing alias,
  // not a model, so it is offered as-is.
  const models = useMemo(() => {
    if (!catalogue) return [] as AssistantModel[];
    return catalogue.groups
      .flatMap((group) => group.models)
      .filter((model) => model.probe?.status === 'ok' || model.id === AUTO_FREE_MODEL);
  }, [catalogue]);
  const [providerId, modelId] = selection.split('::');

  const toggleEnabled = async (next: boolean) => {
    if (!settings) return;
    const previous = settings;
    setSettings({ ...settings, enabled: next });
    try {
      const updated = await updateAssistantSettings({ enabled: next });
      setSettings(updated);
    } catch (err) {
      setSettings(previous);
      setError(formatAppError(err, locale, t('assistant.saveFailed')));
    }
  };

  const send = async () => {
    const content = draft.trim();
    if (!content || sending || !modelId || !providerId) return;
    if (settings && !settings.enabled) return;
    setDraft('');
    setError(null);
    const userTurn: Turn = { id: `u-${Date.now()}`, role: 'user', content };
    const history = [...turns, userTurn];
    setTurns(history);
    setSending(true);
    try {
      const reply = await sendAssistantMessage({
        conversationId: conversationId.current,
        providerId,
        modelId,
        job: job || null,
        messages: history.map((turn) => ({ role: turn.role, content: turn.content })),
      });
      conversationId.current = reply.conversationId;
      setSkillsUsed((reply.skillsUsed ?? []).map((skill) => `${skill.title} v${skill.version}`));
      setRateLimit(reply.rateLimit);
      setTruncated(reply.finishReason === 'length');
      if (reply.answeredBy) {
        const answered = `${reply.answeredBy.providerLabel} · ${reply.answeredBy.modelName}`;
        setAnsweredBy(
          reply.fellBackFrom ? `${t('assistant.fellBack')} ${answered}` : answered,
        );
      }
      if (reply.account) setSettings((current) => (current ? { ...current, account: reply.account } : current));
      setTurns((current) => [
        ...current,
        {
          id: reply.messageId,
          role: 'assistant',
          content: reply.text || t('assistant.emptyReply'),
          proposals: reply.proposals,
        },
      ]);
    } catch (err) {
      const assistantError = err instanceof AssistantError ? err : null;
      if (assistantError?.rateLimit) setRateLimit(assistantError.rateLimit);
      const message = formatAppError(err, locale, t('assistant.sendFailed'));
      setTurns((current) => [
        ...current,
        { id: `e-${Date.now()}`, role: 'assistant', content: message, error: true },
      ]);
    } finally {
      setSending(false);
    }
  };

  const decide = async (proposal: AssistantProposal, decision: 'approved' | 'rejected') => {
    setError(null);
    try {
      await decideAssistantProposal(proposal.id, decision);
      setTurns((current) =>
        current.map((turn) => ({
          ...turn,
          proposals: turn.proposals?.map((entry) =>
            entry.id === proposal.id ? { ...entry, status: decision } : entry,
          ),
        })),
      );
      if (decision !== 'approved' || proposal.target?.mode !== 'update') return;
      // Approved: the change goes through the same write a human edit makes, in one transaction
      // on the server. A failure leaves the proposal approved and shows why on the card.
      const outcome = await applyApprovedProposal(ownerId, actorLabel, proposal);
      setTurns((current) =>
        current.map((turn) => ({
          ...turn,
          proposals: turn.proposals?.map((entry) =>
            entry.id === proposal.id
              ? {
                  ...entry,
                  status: outcome.status === 'applied' ? 'applied' : entry.status,
                  error: outcome.status === 'applied' ? undefined : outcome.message,
                  errorCode: outcome.status === 'applied' ? undefined : outcome.code,
                }
              : entry,
          ),
        })),
      );
    } catch (err) {
      const message = formatAppError(err, locale, t('assistant.saveFailed'));
      setError(message);
      setTurns((current) =>
        current.map((turn) => ({
          ...turn,
          proposals: turn.proposals?.map((entry) =>
            entry.id === proposal.id
              ? { ...entry, error: message, errorCode: (err as { code?: string }).code ?? 'generic' }
              : entry,
          ),
        })),
      );
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('assistant.open')}
        className="crm-launcher fixed end-[calc(var(--space-4)+var(--space-1))] z-40 flex items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        <Sparkles className="h-5 w-5" aria-hidden="true" />
      </button>
    );
  }

  const disabled = settings ? !settings.enabled : false;
  const noKey = settings ? !settings.hasKey : false;

  return (
    <Card className="fixed bottom-[calc(var(--space-4)+var(--space-1))] end-[calc(var(--space-4)+var(--space-1))] z-40 flex h-[var(--assistant-panel-block)] w-[var(--assistant-panel-inline)] flex-col overflow-hidden p-[var(--space-0)] shadow-xl">
      <div className="crm-row border-b border-[var(--border)] px-[var(--space-3)] py-[var(--space-2)]" data-wrap="false" data-justify="between">
        <div className="crm-row" data-wrap="false">
          <MessageSquare className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <span className="text-sm font-semibold">{t('assistant.title')}</span>
        </div>
        <div className="crm-row" data-wrap="false">
          <Switch
            checked={settings?.enabled ?? false}
            onCheckedChange={toggleEnabled}
            aria-label={t('assistant.toggle')}
            disabled={!settings}
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t('assistant.close')}
            className="rounded-md p-[var(--space-1)] text-[var(--muted-foreground)] hover:bg-[var(--surface-muted)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="border-b border-[var(--border)] px-[var(--space-3)] py-[var(--space-2)]">
        <label className="block text-2xs text-[var(--muted-foreground)]" htmlFor="assistant-model">
          {t('assistant.model')}
        </label>
        <Select
          id="assistant-model"
          value={selection}
          onChange={(event) => {
            const next = event.target.value;
            setSelection(next);
            const [nextProvider, nextModel] = next.split('::');
            void updateAssistantSettings({ providerId: nextProvider, modelId: nextModel }).catch(() => {
              /* the choice still applies to this session */
            });
          }}
          disabled={disabled || models.length === 0}
          className="mt-[var(--space-1)] w-full"
        >
          {models.length === 0 && <option value="">{t('assistant.noModels')}</option>}
          {catalogue?.groups.map((group) => (
            <optgroup key={group.providerId} label={group.providerLabel}>
              {group.models
                .filter((model) => model.probe?.status === 'ok' || model.id === AUTO_FREE_MODEL)
                .map((model) => (
                <option key={`${group.providerId}::${model.id}`} value={`${group.providerId}::${model.id}`}>
                  {`${model.probe?.status === 'ok' ? `✓ ${t('assistant.verifiedAt')} ${model.probe.at.slice(11, 16)} · ` : ''}`}{model.priceKnown && !model.free && model.promptPricePerMTok !== null
                    ? `${model.name} · ${formatContext(model.contextLength)} · ${t('assistant.paidMarker')} ${ltr(
                        `$${formatPrice(model.promptPricePerMTok)}/M in · $${formatPrice(
                          model.completionPricePerMTok ?? 0,
                        )}/M out`,
                      )}`
                    : `${model.name} · ${formatContext(model.contextLength)} · ${
                        model.priceKnown ? t('assistant.free') : t('assistant.priceUnknown')
                      }`}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
        {answeredBy && answeredBy.startsWith(t('assistant.fellBack')) && (
          <p className="mt-[var(--space-1)] text-2xs text-[var(--warning-text)]">{`${t('assistant.answeredBy')} ${answeredBy}`}</p>
        )}
        <button
          type="button"
          className="mt-[var(--space-1)] text-2xs text-[var(--accent-text)] hover:underline"
          aria-expanded={detailsOpen ?? turns.length === 0}
          onClick={() => setDetailsOpen(!(detailsOpen ?? turns.length === 0))}
        >
          {t('assistant.details')}
        </button>
        {(detailsOpen ?? turns.length === 0) && (
          <div>
        {catalogue && (
          <p className="mt-[var(--space-1)] text-2xs text-[var(--muted-foreground)]">
            {`${t('assistant.catalogueLine')} ${catalogue.counts.total} · ${catalogue.counts.free} ${t('assistant.free')} · ${catalogue.counts.paid} ${t('assistant.paid')}`}
          </p>
        )}
        {catalogueError && <p className="mt-[var(--space-1)] text-2xs text-[var(--error-text)]">{catalogueError}</p>}
        <p className="mt-[var(--space-2)] text-2xs leading-relaxed text-[var(--muted-foreground)]">
          {t('assistant.privacyNote')}
        </p>
        <label className="mt-[var(--space-2)] block text-2xs text-[var(--muted-foreground)]" htmlFor="assistant-job">
          {t('assistant.jobLabel')}
        </label>
        <Select id="assistant-job" value={job} onChange={(event) => setJob(String(event.target.value))} className="mt-[var(--space-1)] w-full">
          <option value="">{t('assistant.jobNone')}</option>
          {ASSISTANT_JOBS.map((entry) => (
            <option key={entry.id} value={entry.id}>{locale === 'ar' ? entry.ar : entry.en}</option>
          ))}
        </Select>
        {answeredBy && (
          <p className="mt-[var(--space-1)] text-2xs text-[var(--muted-foreground)]">
            {`${t('assistant.answeredBy')} ${answeredBy}`}
            {skillsUsed.length > 0 ? ` · ${t('assistant.skillsUsed')}: ${skillsUsed.join('، ')}` : ''}
          </p>
        )}
          </div>
        )}
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-[var(--space-3)] overflow-y-auto px-[var(--space-3)] py-[var(--space-3)]">
        {turns.length === 0 && (
          <p className="text-xs text-[var(--muted-foreground)]">{t('assistant.intro')}</p>
        )}
        <AnimatePresence initial={false}>
        {turns.map((turn) => (
          <motion.div
            key={turn.id}
            initial={{ opacity: 0, y: canAnimateTurns ? 6 : 0 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: canAnimateTurns ? DURATION.ui : 0, ease: EASE_OUT }}
            className={turn.role === 'user' ? 'text-end' : 'text-start'}
          >
            <div
              className={[
                'inline-block max-w-[var(--bubble-max-inline)] whitespace-pre-wrap rounded-lg px-3 py-2 text-xs',
                turn.role === 'user'
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                  : turn.error
                    ? 'border border-[var(--error)] text-[var(--error-text)]'
                    : 'bg-[var(--surface-muted)]',
              ].join(' ')}
            >
              {turn.content}
            </div>
            {turn.proposals && turn.proposals.length > 0 && (
              <div className="crm-stack mt-[var(--space-2)]">
                {turn.proposals.map((proposal) => (
                  <div
                    key={proposal.id}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-[var(--space-2)]"
                  >
                    <p className="text-2xs font-semibold">{t('assistant.proposal')}</p>
                    <p className="mt-[var(--space-1)] text-xs">{proposal.summary}</p>
                    {proposal.target && (
                      <div className="mt-[var(--space-1)] text-2xs text-[var(--muted-foreground)]">
                        {proposal.target.mode === 'new' ? (
                          <p>{`${t('assistant.target')}: ${t('assistant.targetNew')}`}</p>
                        ) : (
                          <p>
                            {`${t('assistant.target')}: `}
                            {proposal.target.href ? (
                              <a className="text-[var(--accent-text)] underline" href={proposal.target.href}>
                                {proposal.target.name ?? proposal.target.id}
                              </a>
                            ) : (
                              (proposal.target.name ?? proposal.target.id)
                            )}
                          </p>
                        )}
                        {Object.entries(
                          ((proposal.payload.fields as Record<string, { value: string; sourceUrl: string }> | undefined) ??
                            Object.fromEntries(
                              Object.entries(proposal.payload)
                                .filter(([key]) => key in (proposal.target?.before ?? {}))
                                .map(([key, value]) => [key, { value: String(value), sourceUrl: '' }]),
                            )),
                        ).map(([field, entry]) => (
                          <p key={field} dir="ltr" className="text-start">
                            {`${field}: ${proposal.target?.before[field] ?? '—'} → ${entry.value}${entry.sourceUrl ? ` (${entry.sourceUrl})` : ''}`}
                          </p>
                        ))}
                        {proposal.tool === 'enrich_company' && (
                          <p className="text-[var(--warning-text)]">{t('assistant.enrichWarn')}</p>
                        )}
                      </div>
                    )}
                    {proposal.error && (
                      <p className="mt-[var(--space-1)] text-2xs text-[var(--error-text)]">
                        {applyErrorText(t, proposal.errorCode)}
                      </p>
                    )}
                    <div className="mt-[var(--space-2)] flex items-center gap-[var(--space-2)]">
                      <Button
                        size="sm"
                        onClick={() => decide(proposal, 'approved')}
                        disabled={proposal.status !== 'proposed'}
                      >
                        {t('assistant.approve')}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => decide(proposal, 'rejected')}
                        disabled={proposal.status !== 'proposed'}
                      >
                        {t('assistant.reject')}
                      </Button>
                      <span className="text-2xs text-[var(--muted-foreground)]">
                        {t(`assistant.status.${proposal.status}`)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        ))}
        </AnimatePresence>
        {truncated && !sending && (
          <p className="text-2xs text-[var(--warning-text)]">{t('assistant.truncated')}</p>
        )}
        {sending && (
          <p className="text-xs text-[var(--muted-foreground)]">{t('assistant.thinking')}</p>
        )}
      </div>

      {(rateLimit || error || noKey || disabled) && (
        <div className="border-t border-[var(--border)] px-[var(--space-3)] py-[var(--space-2)] text-2xs">
          {noKey && <p className="text-[var(--warning-text)]">{t('assistant.noKey')}</p>}
          {disabled && <p className="text-[var(--muted-foreground)]">{t('assistant.off')}</p>}
          {error && <p className="text-[var(--error-text)]">{error}</p>}
          {settings?.account?.freeModelDaily.limit !== null &&
            settings?.account?.freeModelDaily.limit !== undefined && (
              <p className="text-[var(--muted-foreground)]">
                {`${t('assistant.quotaUsed')} ${settings.account.freeModelDaily.used ?? 0} / ${settings.account.freeModelDaily.limit} ${t('assistant.quotaPerDay')}`}
              </p>
            )}
          {rateLimit && (rateLimit.remaining !== null || rateLimit.limit !== null) && (
            <p className="text-[var(--muted-foreground)]">
              {`${t('assistant.remaining')} ${rateLimit.remaining ?? '—'} / ${rateLimit.limit ?? '—'}`}
              {rateLimit.resetAt
                ? ` · ${t('assistant.resets')} ${new Date(rateLimit.resetAt).toLocaleTimeString('en-GB-u-nu-latn')}`
                : ''}
            </p>
          )}
        </div>
      )}

      <div className="border-t border-[var(--border)] p-[var(--space-2)]">
        <div className="crm-row" data-wrap="false" data-align="end">
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
            rows={2}
            placeholder={t('assistant.placeholder')}
            aria-label={t('assistant.placeholder')}
            disabled={disabled || noKey}
            className="min-h-[var(--composer-min-block)] flex-1 resize-none"
          />
          <Button
            onClick={() => void send()}
            loading={sending}
            disabled={disabled || noKey || !draft.trim() || !modelId || !providerId}
            aria-label={t('assistant.send')}
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
        <p className="mt-[var(--space-1)] text-3xs text-[var(--muted-foreground)]">{t('assistant.proposeNote')}</p>
      </div>
    </Card>
  );
}
