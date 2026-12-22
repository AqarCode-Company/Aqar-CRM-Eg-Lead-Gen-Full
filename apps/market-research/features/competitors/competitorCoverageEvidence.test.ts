import { describe, expect, it, vi } from 'vitest';

const callApi = vi.hoisted(() => vi.fn());

vi.mock('@aqar/api-client', () => ({
  callApi: (...args: unknown[]) => callApi(...args),
  collection: (...args: unknown[]) => args,
  doc: (...args: unknown[]) => args,
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  limit: vi.fn(),
  orderBy: vi.fn(),
  query: vi.fn(),
  serverTimestamp: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  where: vi.fn(),
  writeBatch: vi.fn(),
}));
vi.mock('./competitorAudit', () => ({ enqueueCompetitorAudit: () => {} }));
vi.mock('./firestoreHelpers', () => ({ makeId: () => 'generated-id', toDate: () => null }));
vi.mock('@aqar/shared-utils', () => ({ normalizeArabicText: (value: string) => value.normalize('NFKC').trim().toLowerCase() }));

const { getCapabilityCoverage } = await import('./competitorService');
const { detectFindings } = await import('./competitorFindings');

/**
 * The whole path the review asked about, minus the database: the endpoint's rows come back from the
 * API client, and the finding built from them must carry the source records. Drop the ids in the
 * service, in the coverage row, or in `detectFindings`, and the finding here either disappears or
 * arrives with nothing to point at.
 */
describe('a capability finding and its evidence', () => {
  it('arrives with the source records the endpoint sent', async () => {
    callApi.mockResolvedValue({
      capabilities: [{
        capability: 'online-payment',
        yes: 0,
        partial: 1,
        no: 4,
        unknown: 2,
        total: 7,
        evidenceSourceIds: ['evidence-a', 'evidence-b'],
      }],
    });

    const coverage = await getCapabilityCoverage('workspace-1');
    const findings = detectFindings({ needs: [], pains: [], coverage, competitorNames: [] });

    expect(callApi).toHaveBeenCalledWith('competitor-capability-coverage', { ownerId: 'workspace-1' });
    expect(findings.map((finding) => finding.evidenceSourceIds)).toEqual([['evidence-a', 'evidence-b']]);
  });

  it('produces nothing when the endpoint sends counts with no records behind them', async () => {
    callApi.mockResolvedValue({
      capabilities: [{ capability: 'online-payment', yes: 0, partial: 1, no: 4, unknown: 2, total: 7 }],
    });

    const coverage = await getCapabilityCoverage('workspace-1');
    const findings = detectFindings({ needs: [], pains: [], coverage, competitorNames: [] });

    expect(findings).toEqual([]);
  });
});
