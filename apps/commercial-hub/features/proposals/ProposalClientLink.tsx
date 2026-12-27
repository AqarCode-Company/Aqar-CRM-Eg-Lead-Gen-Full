'use client';
import { useState } from 'react';
import { useI18n } from '@aqar/i18n';
import { Button, Input, StatusText } from '@aqar/ui/primitives';
import { offerAddress } from './clientOffer';
import type { Proposal, ProposalClient } from './proposalService';

/**
 * The client's private link on an issued proposal.
 *
 * The address is shown once, right after it is made: only its hash is stored, so a lost link is
 * replaced and not looked up. Making a new one ends the old one, and the row says so first.
 */
export function ProposalClientLink({ proposal, client }: { proposal: Proposal; client: ProposalClient }) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [link, setLink] = useState(proposal.clientLink ?? null);
  const [address, setAddress] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (cause) {
      setError((cause as { code?: string }).code === 'proposal_expired'
        ? (ar ? 'صلاحية العرض خلصت. اعمل مراجعة وأصدرها الأول.' : 'The proposal is past its validity. Issue a revision first.')
        : (ar ? 'الإجراء اترفض.' : 'The action was refused.'));
    } finally {
      setBusy(false);
    }
  };

  const create = () => run(async () => {
    const made = await client.createLink(proposal.id);
    setLink(made.link);
    setAddress(offerAddress(window.location.origin, made.token));
    setCopied(false);
  });
  const revoke = () => run(async () => {
    await client.revokeLink(proposal.id);
    setLink(null);
    setAddress(null);
  });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address ?? '');
      setCopied(true);
    } catch {
      setError(ar ? 'النسخ متاحش هنا. حدّد الرابط وانسخه بإيدك.' : 'Copying is not allowed here. Select the link and copy it.');
    }
  };
  const day = (iso: string) => new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long' })
    // The link ends at midnight, so the last day it works is the one before.
    .format(new Date(new Date(iso).getTime() - 1));

  return (
    <div className="crm-stack">
      <div className="flex flex-wrap items-center gap-[var(--space-2)]">
        <Button size="sm" variant="secondary" disabled={busy} onClick={create}>
          {link ? (ar ? 'رابط جديد بدل القديم' : 'Replace the client link') : (ar ? 'رابط للعميل' : 'Client link')}
        </Button>
        {link && <Button size="sm" variant="outline" disabled={busy} onClick={revoke}>{ar ? 'إلغاء الرابط' : 'Revoke the link'}</Button>}
        {link && (
          <span className="text-xs text-[var(--muted-foreground)]">
            {ar ? `شغال لحد ${day(link.expiresAt)}` : `Works until ${day(link.expiresAt)}`}
            {' · '}
            {link.firstOpenedAt ? (ar ? 'العميل فتحه' : 'Opened by the client') : (ar ? 'لسه ما اتفتحش' : 'Not opened yet')}
          </span>
        )}
      </div>
      {address && (
        <>
          <div className="flex flex-wrap items-center gap-[var(--space-2)]">
            <Input readOnly dir="ltr" value={address} aria-label={ar ? 'رابط العميل' : 'Client link address'} onFocus={(event) => event.target.select()} />
            <Button size="sm" onClick={copy}>{copied ? (ar ? 'اتنسخ' : 'Copied') : (ar ? 'نسخ' : 'Copy')}</Button>
          </div>
          <p className="text-xs text-[var(--muted-foreground)]">{ar
            ? 'انسخه دلوقتي، مش هيظهر تاني. أي حد معاه الرابط يقدر يشوف العرض ويقرر.'
            : 'Copy it now, it is not shown again. Anyone with the link can read the proposal and decide.'}</p>
        </>
      )}
      {error && <StatusText wrap tone="error">{error}</StatusText>}
    </div>
  );
}
