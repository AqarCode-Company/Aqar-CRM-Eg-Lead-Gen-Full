/** Default forecast weights for the built-in sales stages. Custom stages have no assumed weight. */
const STAGE_PROBABILITY = {
  new: 10,
  contacted: 20,
  qualified: 40,
  proposal_demo: 60,
  negotiation: 80,
  won: 100,
  lost: 0,
  deferred: 25,
} as const;

export function stageProbability(code: string, fallback: number | null = null): number | null {
  return Object.prototype.hasOwnProperty.call(STAGE_PROBABILITY, code)
    ? STAGE_PROBABILITY[code as keyof typeof STAGE_PROBABILITY]
    : fallback;
}
