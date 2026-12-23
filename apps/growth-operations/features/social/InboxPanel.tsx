import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Send, Sparkles } from 'lucide-react';
import { Button, Card, CardContent, CardHeader, CardTitle, FormField, Select, StatusText, Textarea } from '@aqar/ui/primitives';
import { useI18n } from '@aqar/i18n';
import { formatDateTime } from '@aqar/ui/formatting';
import {
  draftReply,
  fetchAccounts,
  fetchReplies,
  ignoreReply,
  saveReplyDraft,
  sendReply,
  syncReplies,
  type SocialAccount,
  type SocialReply,
} from './socialService';
import { socialErrorText } from './socialErrors';
import { SocialNotice } from './SocialNotice';

/**
 * The inbox: a comment on a post, or a message in the Direct inbox.
 *
 * A draft is written by the assistant and stored as a draft. Sending is a separate press, on that
 * exact text, because a reply that goes out as the hotel is a reply the hotel has to stand behind.
 */
export function InboxPanel({ onOpenTemplates }: { onOpenTemplates?: () => void } = {}) {
  const { t, locale } = useI18n();
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [accountId, setAccountId] = useState('');
  const [replies, setReplies] = useState<SocialReply[]>([]);
  const [counts, setCounts] = useState<Array<{ status: string; count: number }>>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // A WhatsApp conversation carries a 24-hour service window, renewed by every inbound message.
  // Inside it a free-form reply is allowed; outside it only an approved template is, and the banner
  // says which of the two applies before he writes a word.
  const windowState = (reply: SocialReply): 'open' | 'closed' | null => {
    if (reply.channel !== 'whatsapp') return null;
    if (!reply.window_expires_at) return 'closed';
    return new Date(reply.window_expires_at).getTime() > Date.now() ? 'open' : 'closed';
  };

  const load = useCallback(async () => {
    try {
      const response = await fetchReplies();
      setReplies(response.replies);
      setCounts(response.counts);
      setDrafts(
        Object.fromEntries(response.replies.filter((reply) => reply.draft).map((reply) => [reply.id, reply.draft ?? ''])),
      );
    } catch (err) {
      setError(socialErrorText(t, err));
    }
  }, [t]);

  // A workspace with nothing connected has no inbox to read, so it is not asked for one: the tab says
  // that plainly instead of showing the generic empty state or a failure the owner cannot act on.
  useEffect(() => {
    fetchAccounts()
      .then((response) => {
        setAccounts(response.accounts);
        setAccountsLoaded(true);
        if (response.accounts[0]) setAccountId(response.accounts[0].id);
      })
      .catch(() => {
        setAccounts([]);
        setAccountsLoaded(true);
      });
  }, []);

  const hasConnectedAccount = accounts.some((account) => account.status === 'connected');

  useEffect(() => {
    if (!accountsLoaded || !hasConnectedAccount) return;
    void load();
  }, [accountsLoaded, hasConnectedAccount, load]);

  const sync = async () => {
    if (!accountId) return;
    setBusy('sync');
    setError(null);
    setNotice(null);
    try {
      const result = await syncReplies(accountId);
      setNotice(`${t('social.inbox.synced')}: ${result.added}`);
      await load();
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setBusy(null);
    }
  };

  const draft = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      const response = await draftReply(id);
      setDrafts((current) => ({ ...current, [id]: response.draft }));
      await load();
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setBusy(null);
    }
  };

  const save = async (id: string) => {
    setBusy(id);
    try {
      await saveReplyDraft(id, drafts[id] ?? '');
      await load();
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setBusy(null);
    }
  };

  const send = async (id: string) => {
    setBusy(id);
    setError(null);
    setNotice(null);
    try {
      await sendReply(id, drafts[id]);
      setNotice(t('social.inbox.sent'));
      await load();
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setBusy(null);
    }
  };

  const ignore = async (id: string) => {
    setBusy(id);
    try {
      await ignoreReply(id);
      await load();
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="section-stack">
      {error && <SocialNotice tone="error">{error}</SocialNotice>}
      {notice && <SocialNotice tone="success">{notice}</SocialNotice>}

      <Card className="crm-panel">
        <CardHeader>
          <CardTitle>{t('social.inbox.title')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-[var(--space-3)]">
          <FormField label={t('social.calendar.account')}>
            <Select value={accountId} onValueChange={setAccountId}>
              <option value="">{t('common.none')}</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.displayName ?? account.externalId ?? account.id}
                </option>
              ))}
            </Select>
          </FormField>
          <Button variant="secondary" loading={busy === 'sync'} onClick={() => void sync()} disabled={!accountId}>
            <RefreshCw className="w-4 h-4" />
            {t('social.inbox.sync')}
          </Button>
          <div className="flex flex-wrap gap-[var(--space-3)] text-xs text-[var(--muted-foreground)]">
            {counts.map((entry) => (
              <span key={entry.status}>
                {t(`social.status.${entry.status}`)}: {entry.count}
              </span>
            ))}
          </div>
        </CardContent>
      </Card>

      {accountsLoaded && !hasConnectedAccount ? (
        <Card className="crm-panel">
          <CardContent className="p-[var(--space-6)] text-sm text-[var(--muted-foreground)]">{t('social.inbox.noAccount')}</CardContent>
        </Card>
      ) : replies.length === 0 ? (
        <Card className="crm-panel">
          <CardContent className="p-[var(--space-6)] text-sm text-[var(--muted-foreground)]">{t('social.inbox.empty')}</CardContent>
        </Card>
      ) : (
        replies.map((reply) => (
          <Card key={reply.id} className="card-anatomy">
            <CardHeader>
              <CardTitle>
                {reply.channel === 'whatsapp'
                  ? t('social.inbox.kindWhatsapp')
                  : reply.kind === 'dm'
                    ? t('social.inbox.kindDm')
                    : t('social.inbox.kindComment')}{' '}
                · {reply.author_name ?? reply.author_external_id ?? ''}
              </CardTitle>
            </CardHeader>
            <CardContent className="card-rows">
              <div className="text-xs text-[var(--muted-foreground)]">
                {formatDateTime(new Date(reply.received_at), locale)} · {t(`social.status.${reply.status}`)}
                {reply.display_name ? ` · ${reply.display_name}` : ''}
              </div>
              <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--canvas)] p-[var(--space-3)] text-sm leading-relaxed">
                {reply.body}
              </p>
              {reply.permalink && (
                <a className="text-xs underline" href={reply.permalink} target="_blank" rel="noreferrer">
                  {t('social.inbox.open')}
                </a>
              )}
              {reply.error && <StatusText tone="error" wrap>{reply.error}</StatusText>}
              {windowState(reply) === 'closed' && (
                <SocialNotice tone="warning">
                  {t('social.inbox.windowClosed')}
                  {onOpenTemplates && (
                    <>
                      {' '}
                      <button type="button" className="underline" onClick={onOpenTemplates}>
                        {t('social.inbox.openTemplates')}
                      </button>
                    </>
                  )}
                </SocialNotice>
              )}
              {windowState(reply) === 'open' && reply.window_expires_at && (
                <div className="text-xs text-[var(--muted-foreground)]">
                  {t('social.inbox.windowOpen')}: {formatDateTime(new Date(reply.window_expires_at), locale)}
                </div>
              )}
              {reply.status !== 'sent' && reply.status !== 'ignored' && (
                <>
                  <FormField label={t('social.inbox.reply')}>
                    <Textarea
                      rows={3}
                      value={drafts[reply.id] ?? ''}
                      onChange={(event) => setDrafts((current) => ({ ...current, [reply.id]: event.target.value }))}
                    />
                  </FormField>
                  <div className="flex flex-wrap gap-[var(--space-2)]">
                    <Button size="sm" variant="secondary" loading={busy === reply.id} onClick={() => void draft(reply.id)}>
                      <Sparkles className="w-4 h-4" />
                      {t('social.inbox.draft')}
                    </Button>
                    <Button size="sm" variant="ghost" loading={busy === reply.id} onClick={() => void save(reply.id)}>
                      {t('common.save')}
                    </Button>
                    <Button
                      size="sm"
                      loading={busy === reply.id}
                      onClick={() => void send(reply.id)}
                      disabled={!drafts[reply.id] || windowState(reply) === 'closed'}
                    >
                      <Send className="w-4 h-4" />
                      {t('social.inbox.send')}
                    </Button>
                    <Button size="sm" variant="ghost" loading={busy === reply.id} onClick={() => void ignore(reply.id)}>
                      {t('social.inbox.ignore')}
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
