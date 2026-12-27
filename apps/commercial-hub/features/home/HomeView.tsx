'use client';
import Link from 'next/link';
import { BadgeCheck, Banknote, FileText, Globe, Send, Tags } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { formatNumber } from '@aqar/ui/formatting';
import { useHomeFigures, WorkspaceHome } from '@aqar/ui/workspace';
import { proposalClient, type Proposal } from '../proposals/proposalService';

const readProposals = async (): Promise<Proposal[]> => (await proposalClient.list({ limit: 100 })).proposals;

/**
 * The Commercial Hub's front page, behind the session gate.
 *
 * It reads the workspace's proposals from the API rather than describing the app, so the first thing
 * a reader sees is the work: what is a draft, what waits on a client, and what was accepted and for
 * how much. The layout is the shared `WorkspaceHome`.
 */
export function CommercialHomeView() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const proposals = useHomeFigures(readProposals);
  const inStatus = (status: Proposal['status']) => (proposals ?? []).filter((proposal) => proposal.status === status);
  const count = (status: Proposal['status']) => (proposals ? inStatus(status).length : '—');
  const accepted = inStatus('accepted').reduce((sum, proposal) => sum + proposal.total, 0);

  return (
    <WorkspaceHome
      title={ar ? 'التجاري' : 'Commercial'}
      subtitle={ar
        ? 'الباقات والأسعار المنشورة، وعروض السعر اللي اتبعتت للعملاء.'
        : 'The published catalogue and prices, and the proposals clients were sent.'}
      linkComponent={Link}
      summary={[
        { label: ar ? 'مسودات' : 'Drafts', value: count('draft'), icon: FileText },
        { label: ar ? 'مستنية رد العميل' : 'Waiting on the client', value: count('issued'), icon: Send, tone: 'info' },
        { label: ar ? 'عروض مقبولة' : 'Accepted proposals', value: count('accepted'), icon: BadgeCheck, tone: 'success' },
        { label: ar ? 'قيمة المقبول (EGP)' : 'Accepted value (EGP)', value: proposals ? formatNumber(accepted) : '—', icon: Banknote, tone: 'success' },
      ]}
      destinationsLabel={ar ? 'الشاشات' : 'Screens'}
      destinations={[
        {
          href: '/proposals',
          title: ar ? 'عروض الأسعار' : 'Proposals',
          description: ar ? 'اعمل عرض وابعته للعميل وتابع رده.' : 'Build an offer, send it and follow the answer.',
          icon: FileText,
        },
        {
          href: '/websites',
          title: ar ? 'كيت المواقع' : 'Websites kit',
          description: ar ? 'التخصصات والباقات والبوابات وكيت التسليم.' : 'Disciplines, tiers, gates and the delivery kit.',
          icon: Globe,
        },
        {
          href: '/websites/pricing',
          title: ar ? 'أسعار الموقع' : 'Website pricing',
          description: ar ? 'الأسعار المنشورة للعملاء وسجل تغييرها.' : 'The public price list and its change history.',
          icon: Tags,
        },
      ]}
    />
  );
}
