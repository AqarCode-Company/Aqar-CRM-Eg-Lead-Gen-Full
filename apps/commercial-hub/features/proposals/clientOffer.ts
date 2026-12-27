import type { StoredProposal } from '../websites/proposalSnapshot';

/** What the API lets a client read. The list is made in api/_lib/commercialProposalLinks.ts. */
export type ClientOffer = StoredProposal & {
  timeZone: string;
  status: 'issued' | 'accepted' | 'declined';
  decidedAt: string | null;
  decidedBy: string | null;
};

export type OfferDecision = { decision: 'accepted' | 'declined'; name: string; reason?: string };

/** `link_unavailable` when the link no longer opens anything; anything else is worth another try. */
export class OfferError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/**
 * The two calls a client makes. They do not go through `callApi`, which asks for a signed-in user's
 * token: here the link is the only credential.
 */
async function post(action: 'proposal-link-open' | 'proposal-link-decide', body: object): Promise<ClientOffer> {
  const response = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL || '/api/db'}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  const payload = (await response.json().catch(() => null)) as { proposal?: ClientOffer; code?: string } | null;
  if (!response.ok || !payload?.proposal) throw new OfferError(payload?.code ?? 'unexpected');
  return payload.proposal;
}

export const openOffer = (token: string) => post('proposal-link-open', { token });
export const decideOffer = (token: string, decision: OfferDecision) => post('proposal-link-decide', { token, ...decision });

/** The address to send. The secret goes after `#`, which browsers keep to themselves. */
export const offerAddress = (origin: string, token: string) => `${origin}/offer#${token}`;
