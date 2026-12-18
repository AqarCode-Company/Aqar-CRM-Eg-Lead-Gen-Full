import { lazy, Suspense, useState } from 'react';
import { SegmentedControl } from '../../components/ui/Primitives';
import { chatbotCopy } from './chatbotCopy';
import { useI18n } from '../../i18n/I18nContext';
import { PageHeader } from '../../components/ui/Layout';

const AccountsPanel = lazy(() => import('./AccountsPanel').then((module) => ({ default: module.AccountsPanel })));
const CalendarPanel = lazy(() => import('./CalendarPanel').then((module) => ({ default: module.CalendarPanel })));
const ApprovalPanel = lazy(() => import('./ApprovalPanel').then((module) => ({ default: module.ApprovalPanel })));
const InboxPanel = lazy(() => import('./InboxPanel').then((module) => ({ default: module.InboxPanel })));
const TemplatesPanel = lazy(() =>
  import('./TemplatesPanel').then((module) => ({ default: module.TemplatesPanel })),
);
const ChatbotsPanel = lazy(() => import('./ChatbotsPanel').then((module) => ({ default: module.ChatbotsPanel })));
const ReportPanel = lazy(() => import('./ReportPanel').then((module) => ({ default: module.ReportPanel })));

type SocialTab = 'accounts' | 'calendar' | 'approval' | 'inbox' | 'templates' | 'report' | 'chatbots';

/**
 * The social service, as one screen with five doors.
 *
 * Accounts: the client's page, its token, and the voice the writing is done in.
 * Calendar: a month of slots, then the words for them, written in small batches.
 * Approval: what is waiting for his eye, with the edit, the approve and the reject.
 * Inbox: comments and messages, each with a drafted answer he approves before it goes.
 * Templates: the WhatsApp templates Meta has approved, which are the only thing sendable outside
 * the 24-hour window.
 * Report: what the month did, and what it does not know.
 *
 * The parts that need Meta are visibly separate from the parts that do not: a month can be planned
 * and written with no connection at all, and only the publish and reply buttons ask for one.
 */
export function SocialView() {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<SocialTab>('accounts');

  return (
    <div className="crm-page-stack">
      <PageHeader title={t('social.title')} description={t('social.subtitle')} />

      <div className="min-w-0 [&>div]:h-auto [&>div]:max-w-full [&>div]:flex-wrap">
        <SegmentedControl<SocialTab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'accounts', label: t('social.tabs.accounts') },
            { value: 'calendar', label: t('social.tabs.calendar') },
            { value: 'approval', label: t('social.tabs.approval') },
            { value: 'inbox', label: t('social.tabs.inbox') },
            { value: 'templates', label: t('social.tabs.templates') },
            { value: 'chatbots', label: chatbotCopy(locale).title },
            { value: 'report', label: t('social.tabs.report') },
          ]}
        />
      </div>

      <Suspense fallback={<div className="text-sm text-[var(--muted-foreground)]">{t('common.loading')}</div>}>
        {tab === 'accounts' && <AccountsPanel />}
        {tab === 'calendar' && <CalendarPanel />}
        {tab === 'approval' && <ApprovalPanel />}
        {tab === 'inbox' && <InboxPanel onOpenTemplates={() => setTab('templates')} />}
        {tab === 'templates' && <TemplatesPanel />}
        {tab === 'report' && <ReportPanel />}
        {tab === 'chatbots' && <ChatbotsPanel />}
      </Suspense>
    </div>
  );
}
