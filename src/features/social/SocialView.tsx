import { lazy, Suspense, useState } from 'react';
import { SegmentedControl } from '../../components/ui/Primitives';
import { useI18n } from '../../i18n/I18nContext';

const AccountsPanel = lazy(() => import('./AccountsPanel').then((module) => ({ default: module.AccountsPanel })));
const CalendarPanel = lazy(() => import('./CalendarPanel').then((module) => ({ default: module.CalendarPanel })));
const ApprovalPanel = lazy(() => import('./ApprovalPanel').then((module) => ({ default: module.ApprovalPanel })));
const InboxPanel = lazy(() => import('./InboxPanel').then((module) => ({ default: module.InboxPanel })));
const TemplatesPanel = lazy(() =>
  import('./TemplatesPanel').then((module) => ({ default: module.TemplatesPanel })),
);
const ReportPanel = lazy(() => import('./ReportPanel').then((module) => ({ default: module.ReportPanel })));

type SocialTab = 'accounts' | 'calendar' | 'approval' | 'inbox' | 'templates' | 'report';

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
  const { t } = useI18n();
  const [tab, setTab] = useState<SocialTab>('accounts');

  return (
    <div className="crm-page-stack">
      <header className="crm-page-header">
        <div className="space-y-[var(--space-1)]">
          <h1 className="text-xl font-semibold text-[var(--foreground)]">{t('social.title')}</h1>
          <p className="text-sm text-[var(--muted-foreground)]">{t('social.subtitle')}</p>
        </div>
      </header>

      <SegmentedControl<SocialTab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'accounts', label: t('social.tabs.accounts') },
          { value: 'calendar', label: t('social.tabs.calendar') },
          { value: 'approval', label: t('social.tabs.approval') },
          { value: 'inbox', label: t('social.tabs.inbox') },
          { value: 'templates', label: t('social.tabs.templates') },
          { value: 'report', label: t('social.tabs.report') },
        ]}
      />

      <Suspense fallback={<div className="text-sm text-[var(--muted-foreground)]">{t('common.loading')}</div>}>
        {tab === 'accounts' && <AccountsPanel />}
        {tab === 'calendar' && <CalendarPanel />}
        {tab === 'approval' && <ApprovalPanel />}
        {tab === 'inbox' && <InboxPanel onOpenTemplates={() => setTab('templates')} />}
        {tab === 'templates' && <TemplatesPanel />}
        {tab === 'report' && <ReportPanel />}
      </Suspense>
    </div>
  );
}
