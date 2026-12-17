import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Send, Sparkles } from 'lucide-react';
import { Button, Card, CardContent, CardHeader, CardTitle, FormField, Select, StatusText, Textarea } from '../../components/ui/Primitives';
import { useI18n } from '../../i18n/I18nContext';
import { formatDateTime } from '../../lib/formatting';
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
} from '../../services/socialService';

/**
 * The inbox: a comment on a post, or a message in the Direct inbox.
 *
 * A draft is written by the assistant and stored as a draft. Sending is a separate press, on that
 * exact text, because a reply that goes out as the hotel is a reply the hotel has to stand behind.
 */
export function InboxPanel() {
  const { t, locale } = useI18n();
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [accountId, setAccountId] = useState('');
  const [replies, setReplies] = useState<SocialReply[]>([]);
  const [counts, setCounts] = useState<Array<{ status: string; count: number }>>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetchReplies();
      setReplies(response.replies);
      setCounts(response.counts);
      setDrafts(
        Object.fromEntries(response.replies.filter((reply) => reply.draft).map((reply) => [reply.id, reply.draft ?? ''])),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t('social.errors.generic'));
    }
  }, [t]);

  useEffect(() => {
    void load();
    fetchAccounts()
      .then((response) => {
        setAccounts(response.accounts);
        if (response.accounts[0]) setAccountId(response.accounts[0].id);
      })
      .catch(() => setAccounts([]));
  }, [load]);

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
      setError(err instanceof Error ? err.message : t('social.errors.generic'));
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
      setError(err instanceof Error ? err.message : t('social.errors.generic'));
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
      setError(err instanceof Error ? err.message : t('social.errors.generic'));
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
      setError(err instanceof Error ? err.message : t('social.errors.generic'));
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
      setError(err instanceof Error ? err.message : t('social.errors.generic'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      {error && <StatusText tone="error" wrap>{error}</StatusText>}
      {notice && <StatusText tone="success">{notice}</StatusText>}

      <Card>
        <CardHeader>
          <CardTitle>{t('social.inbox.title')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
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
          <div className="flex flex-wrap gap-3 text-xs text-[var(--muted-foreground)]">
            {counts.map((entry) => (
              <span key={entry.status}>
                {t(`social.status.${entry.status}`)}: {entry.count}
              </span>
            ))}
          </div>
        </CardContent>
      </Card>

      {replies.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-[var(--muted-foreground)]">{t('social.inbox.empty')}</CardContent>
        </Card>
      ) : (
        replies.map((reply) => (
          <Card key={reply.id}>
            <CardHeader>
              <CardTitle>
                {reply.kind === 'dm' ? t('social.inbox.kindDm') : t('social.inbox.kindComment')} ·{' '}
                {reply.author_name ?? reply.author_external_id ?? ''}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="text-xs text-[var(--muted-foreground)]">
                {formatDateTime(new Date(reply.received_at), locale)} · {t(`social.status.${reply.status}`)}
                {reply.display_name ? ` · ${reply.display_name}` : ''}
              </div>
              <p className="rounded-lg border border-[var(--border)] bg-[var(--canvas)] p-3 text-sm leading-6">
                {reply.body}
              </p>
              {reply.permalink && (
                <a className="text-xs underline" href={reply.permalink} target="_blank" rel="noreferrer">
                  {t('social.inbox.open')}
                </a>
              )}
              {reply.error && <StatusText tone="error" wrap>{reply.error}</StatusText>}
              {reply.status !== 'sent' && reply.status !== 'ignored' && (
                <>
                  <FormField label={t('social.inbox.reply')}>
                    <Textarea
                      rows={3}
                      value={drafts[reply.id] ?? ''}
                      onChange={(event) => setDrafts((current) => ({ ...current, [reply.id]: event.target.value }))}
                    />
                  </FormField>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" loading={busy === reply.id} onClick={() => void draft(reply.id)}>
                      <Sparkles className="w-4 h-4" />
                      {t('social.inbox.draft')}
                    </Button>
                    <Button size="sm" variant="ghost" loading={busy === reply.id} onClick={() => void save(reply.id)}>
                      {t('common.save')}
                    </Button>
                    <Button size="sm" loading={busy === reply.id} onClick={() => void send(reply.id)} disabled={!drafts[reply.id]}>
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
