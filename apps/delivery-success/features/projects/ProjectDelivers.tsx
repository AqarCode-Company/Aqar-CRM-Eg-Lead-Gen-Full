'use client';
import { useEffect, useState } from 'react';
import { DEFAULT_APP_URLS } from '@aqar/ui/shell';
import { Button, Select } from '@aqar/ui/primitives';
import { RecordItem, RecordList, SectionCard } from '@aqar/ui/workspace';
import type { Locale } from '@aqar/i18n';
import { PROJECT_COPY } from './projectCopy';
import { fetchChecklist, linkProject, saveChecklistItem, type ProjectDelivers as Delivers } from './projectService';

/**
 * What the project delivers, inherited from the client's proposal (BR-70), and a press that turns
 * each system into an acceptance criterion the project is not yet held to.
 */
export function ProjectDelivers({
  projectId,
  delivers,
  locale,
  onCriteriaAdded,
}: {
  projectId: string;
  delivers: Delivers;
  locale: Locale;
  onCriteriaAdded: () => void;
}) {
  const copy = PROJECT_COPY[locale];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<number | null>(null);
  const [selection, setSelection] = useState(delivers.selectedProposalId ?? '');
  useEffect(() => setSelection(delivers.selectedProposalId ?? ''), [projectId, delivers.selectedProposalId]);
  const name = (system: Delivers['systems'][number]) => (locale === 'ar' ? system.nameAr : system.nameEn);

  const addCriteria = async () => {
    setBusy(true);
    setError(null);
    try {
      // Read the criteria as they are now, so a second press adds nothing twice.
      const held = new Set((await fetchChecklist(projectId, 'qualification')).map((item) => item.label));
      const missing = delivers.systems
        .map((system) => copy.deliversCriterion(name(system)))
        .filter((label) => !held.has(label));
      for (const label of missing) await saveChecklistItem({ projectId, kind: 'qualification', label });
      setAdded(missing.length);
      onCriteriaAdded();
    } catch {
      setError(copy.deliversFailed);
    } finally {
      setBusy(false);
    }
  };

  const { proposal, systems } = delivers;
  const saveSelection = async () => {
    setBusy(true);
    setError(null);
    try {
      await linkProject({ id: projectId, selectedProposalId: selection || null });
      setAdded(null);
      onCriteriaAdded();
    } catch {
      setError(copy.proposalFailed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <SectionCard title={copy.delivers}>
      {!!delivers.proposalOptions?.length && <div className="crm-stack">
        <label htmlFor="delivery-proposal">{copy.selectProposal}</label>
        <Select id="delivery-proposal" value={selection} onChange={event => setSelection(event.target.value)}>
          <option value="">{delivers.selectedProposalId ? copy.clearProposal : copy.chooseProposal}</option>
          {delivers.proposalOptions.map(option => <option key={option.id} value={option.id}>{option.reference ?? option.id}</option>)}
        </Select>
        <Button size="sm" variant="secondary" loading={busy} disabled={selection === (delivers.selectedProposalId ?? '')}
          onClick={() => void saveSelection()}>{copy.saveProposal}</Button>
      </div>}
      {error && <p role="alert" className="text-xs text-[var(--error-text)]">{error}</p>}
      {!proposal ? (
        <p className="text-xs text-[var(--muted-foreground)]">
          {delivers.ambiguous
            ? locale === 'ar'
              ? 'في أكتر من عرض بنفس الحالة للفرصة. راجع العروض المرتبطة قبل اعتماد نطاق التسليم.'
              : 'Multiple proposals share the preferred status for this opportunity. Review the linked offers before using a delivery scope.'
            : copy.deliversNoProposal}
        </p>
      ) : (
        <>
          <p className="text-xs text-[var(--muted-foreground)]">
            {delivers.selectedProposalId ? copy.selectProposal : proposal.status === 'accepted' ? copy.deliversAccepted : copy.deliversIssued}{' '}
            <a href={`${DEFAULT_APP_URLS['commercial-hub']}/proposals?proposal=${encodeURIComponent(proposal.id)}`}>
              <bdi>{proposal.reference ?? proposal.id}</bdi>
            </a>
          </p>
          {systems.length ? (
            <RecordList label={copy.delivers}>
              {systems.map((system) => (
                <RecordItem key={system.id} title={<span dir="auto">{name(system)}</span>} />
              ))}
            </RecordList>
          ) : (
            <p className="text-xs text-[var(--muted-foreground)]">{copy.deliversNoSystems}</p>
          )}
          {systems.length > 0 && (
            <Button size="sm" variant="secondary" loading={busy} onClick={() => void addCriteria()}>
              {copy.deliversAdd}
            </Button>
          )}
          {added !== null && <p className="text-xs">{copy.deliversAdded(added)}</p>}
        </>
      )}
    </SectionCard>
  );
}
