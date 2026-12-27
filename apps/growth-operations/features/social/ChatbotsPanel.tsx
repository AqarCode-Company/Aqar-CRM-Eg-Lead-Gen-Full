import { Alert } from '@aqar/ui/layout';
import { SectionCard, useConfirm } from '@aqar/ui/workspace';
import { useCallback, useEffect, useState } from 'react';
import { Button, Input, LabelledCheckbox, Select, Textarea } from '@aqar/ui/primitives';
import { Form } from '@aqar/ui/form';
import { useI18n } from '@aqar/i18n';
import { formatDateTime } from '@aqar/ui/formatting';
import {
  chatbotAnswerDelete,
  chatbotAnswerSave,
  chatbotDetails,
  chatbotList,
  chatbotResume,
  chatbotSave,
  chatbotStaffSend,
  chatbotTest,
  chatbotThread,
  chatbotWhatsappConnect,
  chatbotLinkMeta,
  chatbotTelegramConnect,
  type Bot,
  type BotAccount,
  type BotAnswer,
  type BotConversation,
  type BotMessage,
  type Channel,
  type MetaChatbotAccount,
  type TestDecision,
} from './chatbotService';
import { chatbotCopy } from './chatbotCopy';

const channels: Channel[] = ['whatsapp', 'messenger', 'instagram', 'telegram'];
type Copy = ReturnType<typeof chatbotCopy>;
function lookup(values: Record<string, string>, key: string | null | undefined) {
  return key && Object.hasOwn(values, key) ? values[key] : null;
}

export function ChatbotsPanel() {
  const { locale } = useI18n();
  const c = chatbotCopy(locale);
  const [bots, setBots] = useState<Bot[] | null>(null);
  const [accounts, setAccounts] = useState<BotAccount[]>([]);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [creating, setCreating] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [linking, setLinking] = useState(false);
  const [connectingTelegram, setConnectingTelegram] = useState(false);
  const [social, setSocial] = useState<MetaChatbotAccount[]>([]);
  const [newName, setNewName] = useState('');
  const [newChannel, setNewChannel] = useState<Channel>('whatsapp');
  const bot = bots?.find((item) => item.id === selected);
  const fail = useCallback(
    (e: unknown) => setError(e && typeof e === 'object' && 'code' in e ? String(e.code) : 'generic'),
    [],
  );
  useEffect(() => {
    const controller = new AbortController();
    chatbotList(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setBots(result.bots);
        setAccounts(result.accounts);
        setSocial(result.socialAccounts ?? []);
        setSelected((current) =>
          result.bots.some((item) => item.id === current) ? current : (result.bots[0]?.id ?? ''),
        );
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setBots((old) => old ?? []);
          fail(err);
        }
      });
    return () => controller.abort();
  }, [reload, fail]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }
  const refresh = () => setReload((r) => r + 1);
  return (
    <section className="crm-page-stack" aria-label={c.title}>
      {error && <Alert tone="error">{lookup(c.errors, error) ?? c.errors.generic}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      <SectionCard title={c.title}>
        <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">{c.intro}</p>
        <div className="crm-toolbar">
          {!!bots?.length && (
            <label className="min-w-0 grow text-sm">
              {c.pick}
              <Select
                aria-label={c.pick}
                className="w-full"
                disabled={busy}
                value={selected}
                onValueChange={setSelected}
              >
                {bots.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name} · {c.channels[row.channel]} ·{' '}
                    {row.enabled ? c.active : row.channel_account_id ? c.off : c.draft}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <Button variant="secondary" disabled={busy} onClick={() => setCreating((value) => !value)}>
            {creating ? c.cancel : c.newBot}
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            aria-expanded={connecting}
            onClick={() => setConnecting((v) => !v)}
          >
            {c.waTitle}
          </Button>
          <Button variant="secondary" disabled={busy} aria-expanded={linking} onClick={() => setLinking((v) => !v)}>
            {c.metaTitle}
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            aria-expanded={connectingTelegram}
            onClick={() => setConnectingTelegram((v) => !v)}
          >
            {c.tgTitle}
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setError('');
              refresh();
            }}
          >
            {c.reload}
          </Button>
        </div>
        {creating && (
          <Form
            className="crm-grid-3"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                const result = await chatbotSave({
                  name: newName,
                  channel: newChannel,
                  accountId: null,
                  enabled: false,
                });
                setCreating(false);
                setNewName('');
                setSelected(result.id);
                refresh();
              });
            }}
          >
            <label className="text-sm">
              {c.name}
              <Input required maxLength={80} value={newName} onChange={(event) => setNewName(event.target.value)} />
            </label>
            <label className="text-sm">
              {c.channel}
              <Select
                className="w-full"
                value={newChannel}
                aria-label={c.channel}
                onValueChange={(value) => setNewChannel(value as Channel)}
              >
                {channels.map((channel) => (
                  <option key={channel} value={channel}>
                    {c.channels[channel]}
                  </option>
                ))}
              </Select>
            </label>
            <Button type="submit" disabled={busy || !newName.trim()}>
              {c.save}
            </Button>
          </Form>
        )}
        {bots === null && (
          <p className="text-sm" role="status">
            {c.loading}
          </p>
        )}
        {bots?.length === 0 && !error && <p className="text-sm text-[var(--muted-foreground)]">{c.empty}</p>}
      </SectionCard>
      {connecting && <WhatsappSetup c={c} busy={busy} accounts={accounts} run={run} refresh={refresh} />}
      {linking && <MetaSetup c={c} busy={busy} social={social} accounts={accounts} run={run} refresh={refresh} />}
      {connectingTelegram && <TelegramSetup c={c} busy={busy} accounts={accounts} run={run} refresh={refresh} />}
      {bot && (
        <BotDetails
          key={bot.id}
          bot={bot}
          accounts={accounts}
          c={c}
          locale={locale}
          busy={busy}
          reload={reload}
          refresh={refresh}
          run={run}
          fail={fail}
          setNotice={setNotice}
        />
      )}
    </section>
  );
}

function WhatsappSetup({
  c,
  busy,
  accounts,
  run,
  refresh,
}: {
  c: Copy;
  busy: boolean;
  accounts: BotAccount[];
  run: (action: () => Promise<void>) => Promise<void>;
  refresh: () => void;
}) {
  const visible = accounts.filter((item) => item.channel === 'whatsapp');
  return (
    <SectionCard title={c.waTitle}>
      <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">{c.waIntro}</p>
      <Form
        className="crm-grid-4"
        onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const tokenInput = event.currentTarget.elements.namedItem('accessToken') as HTMLInputElement | null;
          const accessToken = String(fields.get('accessToken') ?? '');
          if (tokenInput) tokenInput.value = '';
          void run(async () => {
            await chatbotWhatsappConnect({
              phoneNumberId: String(fields.get('phoneNumberId') ?? ''),
              wabaId: String(fields.get('wabaId') ?? ''),
              accessToken,
            });
            refresh();
          });
        }}
      >
        <label className="min-w-0 text-sm">
          {c.waPhone}
          <Input required name="phoneNumberId" aria-label={c.waPhone} dir="ltr" inputMode="numeric" maxLength={30} />
        </label>
        <label className="min-w-0 text-sm">
          {c.waWaba}
          <Input required name="wabaId" aria-label={c.waWaba} dir="ltr" inputMode="numeric" maxLength={30} />
        </label>
        <label className="min-w-0 text-sm">
          {c.waToken}
          <Input
            required
            type="password"
            name="accessToken"
            aria-label={c.waToken}
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            maxLength={4000}
          />
        </label>
        <Button type="submit" loading={busy}>
          {c.waVerify}
        </Button>
      </Form>
      {visible.length > 0 && (
        <ul className="divide-y divide-[var(--border)]">
          {visible.map((item) => (
            <li key={item.id} className="crm-stack text-sm" data-space="tight">
              <p className="crm-toolbar">
                <bdi className="break-all font-medium">{item.display_name ?? c.channels.whatsapp}</bdi>
                {item.display_number && <bdi dir="ltr">{item.display_number}</bdi>}
                <span className="text-[var(--muted-foreground)]">
                  {item.status === 'connected'
                    ? c.waConnected
                    : item.status === 'restricted'
                      ? c.waRestricted
                      : item.status === 'pending'
                        ? c.waPending
                        : c.off}
                </span>
              </p>
              {item.onboarding_state === 'awaiting_webhook' && (
                <p className="max-w-3xl leading-relaxed text-[var(--muted-foreground)]">{c.waAwait}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function MetaSetup({
  c,
  busy,
  social,
  accounts,
  run,
  refresh,
}: {
  c: Copy;
  busy: boolean;
  social: MetaChatbotAccount[];
  accounts: BotAccount[];
  run: (action: () => Promise<void>) => Promise<void>;
  refresh: () => void;
}) {
  const [selected, setSelected] = useState('');
  const choice = social.find((item) => item.id === selected);
  return (
    <SectionCard title={c.metaTitle}>
      <p className="text-sm text-[var(--muted-foreground)]">{c.metaIntro}</p>
      {social.length ? (
        <Form
          className="crm-toolbar"
          onSubmit={(event) => {
            event.preventDefault();
            if (choice)
              void run(async () => {
                await chatbotLinkMeta(choice.channel, choice.id);
                refresh();
              });
          }}
        >
          <label className="min-w-0 grow text-sm">
            {c.metaPick}
            <Select aria-label={c.metaPick} value={selected} onValueChange={setSelected}>
              <option value="">{c.metaPick}</option>
              {social.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.display_name ?? c.channels[item.channel]} · {c.channels[item.channel]}
                </option>
              ))}
            </Select>
          </label>
          <Button type="submit" disabled={busy || !choice}>
            {c.metaLink}
          </Button>
        </Form>
      ) : (
        <p className="text-sm">{c.metaNo}</p>
      )}
      <ul className="divide-y divide-[var(--border)]">
        {accounts
          .filter((item) => item.channel === 'messenger' || item.channel === 'instagram')
          .map((item) => (
            <li key={item.id} className="crm-stack text-sm" data-space="tight">
              <p>
                {item.display_name ?? c.channels[item.channel]} · {c.channels[item.channel]} ·{' '}
                {item.status === 'connected' ? c.waConnected : item.status === 'pending' ? c.waPending : c.off}
              </p>
              {item.status === 'pending' && <p className="text-[var(--muted-foreground)]">{c.metaAwait}</p>}
            </li>
          ))}
      </ul>
    </SectionCard>
  );
}

function TelegramSetup({
  c,
  busy,
  accounts,
  run,
  refresh,
}: {
  c: Copy;
  busy: boolean;
  accounts: BotAccount[];
  run: (action: () => Promise<void>) => Promise<void>;
  refresh: () => void;
}) {
  return (
    <SectionCard title={c.tgTitle}>
      <p className="text-sm text-[var(--muted-foreground)]">{c.tgIntro}</p>
      <Form
        className="crm-toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          const field = event.currentTarget.elements.namedItem('token') as HTMLInputElement | null;
          const token = field?.value ?? '';
          if (field) field.value = '';
          void run(async () => {
            await chatbotTelegramConnect(token);
            refresh();
          });
        }}
      >
        <label className="min-w-0 grow text-sm">
          {c.tgToken}
          <Input
            name="token"
            aria-label={c.tgToken}
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            type="password"
            required
            maxLength={145}
          />
        </label>
        <Button type="submit" loading={busy}>
          {c.tgConnect}
        </Button>
      </Form>
      <ul className="divide-y divide-[var(--border)]">
        {accounts
          .filter((item) => item.channel === 'telegram')
          .map((item) => (
            <li key={item.id} className="crm-stack text-sm" data-space="tight">
              <p>
                <bdi>{item.display_name ?? c.channels.telegram}</bdi> ·{' '}
                {item.status === 'connected' ? c.waConnected : item.status === 'pending' ? c.waPending : c.off}
              </p>
              {item.status === 'pending' && <p className="text-[var(--muted-foreground)]">{c.tgAwait}</p>}
            </li>
          ))}
      </ul>
    </SectionCard>
  );
}

function BotDetails({
  bot,
  accounts,
  c,
  locale,
  busy,
  reload,
  refresh,
  run,
  fail,
  setNotice,
}: {
  bot: Bot;
  accounts: BotAccount[];
  c: Copy;
  locale: string;
  busy: boolean;
  reload: number;
  refresh: () => void;
  run: (action: () => Promise<void>) => Promise<void>;
  fail: (err: unknown) => void;
  setNotice: (s: string) => void;
}) {
  const { confirm, confirmation } = useConfirm();
  const [name, setName] = useState(bot.name);
  const [account, setAccount] = useState(bot.channel_account_id ?? '');
  const [detail, setDetail] = useState<{ answers: BotAnswer[]; conversations: BotConversation[] } | null>(null);
  const [faq, setFaq] = useState({ id: '', question: '', answer: '' });
  const [query, setQuery] = useState('');
  const [previous, setPrevious] = useState(false);
  const [result, setResult] = useState<TestDecision | null>(null);
  const [conversationId, setConversationId] = useState('');
  const thread = detail?.conversations.find((cv) => cv.id === conversationId);
  const accountReady = accounts.some((a) => a.id === account && a.channel === bot.channel && a.status === 'connected');
  useEffect(() => {
    const controller = new AbortController();
    chatbotDetails(bot.id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setDetail(data);
      })
      .catch((err) => {
        if (!controller.signal.aborted) fail(err);
      });
    return () => controller.abort();
  }, [bot.id, reload, fail]);
  return (
    <>
      <SectionCard title={c.editBot}>
        <p className="text-sm text-[var(--muted-foreground)]">
          {c.channels[bot.channel]} · {bot.enabled ? c.active : bot.channel_account_id ? c.off : c.draft}
        </p>
        <p className="text-sm text-[var(--muted-foreground)]">
          {bot.channel === 'whatsapp' ? c.supported : c.unsupported}
        </p>
        <Form
          className="crm-grid-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await chatbotSave({
                id: bot.id,
                name,
                channel: bot.channel,
                accountId: account || null,
                enabled: bot.enabled,
              });
              refresh();
            });
          }}
        >
          <label className="text-sm">
            {c.name}
            <Input required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="text-sm">
            {c.account}
            <Select
              className="w-full"
              value={account}
              disabled={Boolean(bot.channel_account_id)}
              aria-label={c.account}
              onValueChange={setAccount}
            >
              <option value="">{c.none}</option>
              {accounts
                .filter((item) => item.channel === bot.channel)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.display_name ?? c.channels[item.channel]}
                  </option>
                ))}
            </Select>
          </label>
          <Button
            variant="secondary"
            type="submit"
            disabled={busy || !name.trim() || (name === bot.name && account === (bot.channel_account_id ?? ''))}
          >
            {c.update}
          </Button>
        </Form>
        <Button
          variant={bot.enabled ? 'secondary' : 'primary'}
          disabled={
            busy || (!bot.enabled && (!accountReady || account !== bot.channel_account_id || !detail?.answers.length))
          }
          onClick={() =>
            void run(async () => {
              await chatbotSave({
                id: bot.id,
                name: bot.name,
                channel: bot.channel,
                accountId: bot.channel_account_id,
                enabled: !bot.enabled,
              });
              refresh();
            })
          }
        >
          {bot.enabled ? c.disable : c.enable}
        </Button>
      </SectionCard>
      <div className="crm-grid-2 min-w-0">
        <SectionCard title={c.answers}>
          <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">{c.faqIntro}</p>
          <Form
            className="crm-stack"
            data-space="tight"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                await chatbotAnswerSave({ ...faq, botId: bot.id, id: faq.id || undefined });
                setFaq({ id: '', question: '', answer: '' });
                setResult(null);
                refresh();
              });
            }}
          >
            <label className="block text-sm">
              {c.question}
              <Input
                dir="auto"
                required
                maxLength={200}
                value={faq.question}
                onChange={(event) => setFaq({ ...faq, question: event.target.value })}
              />
            </label>
            <label className="block text-sm">
              {c.answer}
              <Textarea
                dir="auto"
                required
                maxLength={1000}
                value={faq.answer}
                onChange={(event) => setFaq({ ...faq, answer: event.target.value })}
              />
            </label>
            <div className="crm-toolbar">
              <Button type="submit" disabled={busy || !faq.question.trim() || !faq.answer.trim()}>
                {faq.id ? c.update : c.add}
              </Button>
              {faq.id && (
                <Button type="button" variant="ghost" onClick={() => setFaq({ id: '', question: '', answer: '' })}>
                  {c.cancel}
                </Button>
              )}
            </div>
          </Form>
          {!detail ? (
            <p role="status" className="text-sm">
              {c.loading}
            </p>
          ) : detail.answers.length === 0 ? (
            <p className="text-sm text-[var(--muted-foreground)]">{c.noAnswers}</p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {detail.answers.map((item) => (
                <li key={item.id} className="crm-stack" data-space="tight">
                  <p className="break-words text-sm font-medium" dir="auto">
                    {item.question}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-sm text-[var(--muted-foreground)]" dir="auto">
                    {item.answer}
                  </p>
                  <div className="crm-toolbar">
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => setFaq(item)}>
                      {c.edit}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={async () => {
                        if (await confirm({ title: c.remove, description: c.confirmRemove, confirmLabel: c.remove }))
                          void run(async () => {
                            await chatbotAnswerDelete(bot.id, item.id);
                            setResult(null);
                            if (item.id === faq.id) setFaq({ id: '', question: '', answer: '' });
                            refresh();
                          });
                      }}
                    >
                      {c.remove}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
        <SectionCard title={c.test}>
          <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">{c.testIntro}</p>
          <Form
            className="crm-stack"
            data-space="tight"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                setResult(null);
                setResult((await chatbotTest(bot.id, query, previous ? 1 : 0)).decision);
              });
            }}
          >
            <label className="block text-sm">
              {c.testQuestion}
              <Textarea
                dir="auto"
                required
                maxLength={4000}
                value={query}
                onChange={(event) => {
                  setResult(null);
                  setQuery(event.target.value);
                }}
              />
            </label>
            <LabelledCheckbox
              label={c.previous}
              checked={previous}
              onCheckedChange={(value) => {
                setPrevious(value);
                setResult(null);
              }}
            />
            <Button type="submit" disabled={busy || !query.trim()}>
              {c.testRun}
            </Button>
          </Form>
          {result && (
            <div role="status" className="crm-inset crm-stack text-sm" data-space="tight">
              <p className="font-medium">{c.status[result.kind]}</p>
              {result.reply && (
                <p className="whitespace-pre-wrap break-words" dir="auto">
                  {result.reply}
                </p>
              )}
              {result.reason && <p>{lookup(c.reasons, result.reason)}</p>}
            </div>
          )}
        </SectionCard>
      </div>
      <SectionCard title={c.conversations}>
        {!detail ? (
          <p className="text-sm">{c.loading}</p>
        ) : !detail.conversations.length ? (
          <p className="text-sm text-[var(--muted-foreground)]">{c.noThreads}</p>
        ) : (
          <ul className="crm-toolbar">
            {detail.conversations.map((cv) => (
              <li key={cv.id} className="max-w-full">
                <Button
                  variant={thread?.id === cv.id ? 'primary' : 'secondary'}
                  aria-pressed={thread?.id === cv.id}
                  disabled={busy}
                  onClick={() => setConversationId(cv.id)}
                >
                  <bdi className="max-w-60 truncate">{cv.display_name ?? cv.external_contact}</bdi>
                  {cv.needs_human ? ` · ${c.needsHuman}` : ''}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {thread && (
          <ConversationLog
            key={thread.id}
            bot={bot}
            thread={thread}
            c={c}
            locale={locale}
            busy={busy}
            reload={reload}
            refresh={refresh}
            run={run}
            fail={fail}
            setNotice={setNotice}
          />
        )}
      </SectionCard>
      {confirmation}
    </>
  );
}

function ConversationLog({
  bot,
  thread,
  c,
  locale,
  busy,
  reload,
  refresh,
  run,
  fail,
  setNotice,
}: {
  bot: Bot;
  thread: BotConversation;
  c: Copy;
  locale: string;
  busy: boolean;
  reload: number;
  refresh: () => void;
  run: (action: () => Promise<void>) => Promise<void>;
  fail: (err: unknown) => void;
  setNotice: (s: string) => void;
}) {
  const { confirm, confirmation } = useConfirm();
  const [items, setItems] = useState<BotMessage[] | null>(null);
  const [reply, setReply] = useState('');
  const [requestId, setRequestId] = useState('');
  const open =
    bot.channel === 'telegram' ||
    (thread.window_expires_at && new Date(thread.window_expires_at).getTime() > Date.now());
  useEffect(() => {
    const controller = new AbortController();
    chatbotThread(bot.id, thread.id, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) setItems(response.messages);
      })
      .catch((err) => {
        if (!controller.signal.aborted) fail(err);
      });
    return () => controller.abort();
  }, [bot.id, thread.id, reload, fail]);
  return (
    <div className="crm-inset crm-stack" data-space="tight">
      <h3 className="text-sm font-semibold">{c.thread}</h3>
      {thread.bot_paused && (
        <p className="text-sm">
          {c.paused}
          {thread.reason ? ` · ${lookup(c.reasons, thread.reason) ?? c.needsHuman}` : ''}
        </p>
      )}
      {!items ? (
        <p className="text-sm">{c.loading}</p>
      ) : !items.length ? (
        <p className="text-sm">{c.noMessages}</p>
      ) : (
        <ol className="crm-stack max-h-96 overflow-auto" data-space="tight">
          {items.map((message) => (
            <li key={message.id} className="crm-inset text-sm" data-surface="muted">
              <p className="text-xs text-[var(--muted-foreground)]">
                {message.direction === 'in' ? c.inbound : c.outbound} ·{' '}
                {formatDateTime(new Date(message.received_at), locale === 'ar' ? 'ar' : 'en')}
              </p>
              <p className="whitespace-pre-wrap break-words" dir="auto">
                {message.body ?? ''}
              </p>
              {[
                message.provider_identity_missing ? c.missingId : null,
                lookup(c.status, message.decision),
                lookup(c.reasons, message.reason),
                lookup(c.status, message.delivery ?? message.delivery_status),
              ]
                .filter(Boolean)
                .join(' · ')}
            </li>
          ))}
        </ol>
      )}
      {open && (
        <Form
          className="crm-stack"
          data-space="tight"
          onSubmit={(event) => {
            event.preventDefault();
            const key = requestId || crypto.randomUUID();
            setRequestId(key);
            void run(async () => {
              await chatbotStaffSend(bot.id, thread.id, key, reply.trim());
              setReply('');
              setRequestId('');
              setNotice(c.sent);
              refresh();
            });
          }}
        >
          <label className="block text-sm">
            {c.reply}
            <Textarea
              dir="auto"
              required
              maxLength={1000}
              value={reply}
              onChange={(event) => {
                setReply(event.target.value);
                setRequestId('');
              }}
            />
          </label>
          <Button type="submit" disabled={busy || !reply.trim()}>
            {c.send}
          </Button>
        </Form>
      )}
      {!open && bot.channel !== 'telegram' && <p className="text-sm text-[var(--muted-foreground)]">{c.sendWarning}</p>}
      {(thread.bot_paused || thread.needs_human) && (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            if (await confirm({ title: c.resume, description: c.confirmResume, confirmLabel: c.resume, danger: false }))
              void run(async () => {
                await chatbotResume(bot.id, thread.id);
                refresh();
              });
          }}
        >
          {c.resume}
        </Button>
      )}
      {confirmation}
    </div>
  );
}
