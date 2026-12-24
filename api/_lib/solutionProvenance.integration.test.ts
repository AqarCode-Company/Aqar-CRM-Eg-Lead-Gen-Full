import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * The brief-to-proposal link against a real PostgreSQL, including the constraints migration 0045
 * adds.
 *
 * The handler tests prove what the API answers. The last two tests go around the API on purpose and
 * try to break the database itself: a brief pointing at another workspace's proposal, and two briefs
 * claiming one proposal. If either insert succeeds, the API's refusals are decoration.
 */
const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)('brief to proposal link (PostgreSQL)', () => {
  const wsA = `provenance-a-${randomUUID()}`;
  const wsB = `provenance-b-${randomUUID()}`;
  const userA = { uid: wsA, email: `${wsA}@example.invalid`, emailVerified: true };
  const userB = { uid: wsB, email: `${wsB}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let provenance: typeof import('./solutionProvenance');
  let briefId = '';
  let secondBriefId = '';
  let proposalId = '';
  let foreignProposalId = '';

  async function insertProposal(workspaceId: string): Promise<string> {
    const id = randomUUID();
    await pool.query(
      `insert into crm.commercial_proposals
         (id, workspace_id, client_name, tier_id, subtotal_egp, discount_egp, total_egp, quote, created_by)
       values ($1, $2, 'Client', 'tier-basic', 0, 0, 0, '{}'::jsonb, $2)`,
      [id, workspaceId],
    );
    return id;
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    pool = db.getDbPool();
    provenance = await import('./solutionProvenance');
    await pool.query(
      'insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2), ($3,$3,$4)',
      [wsA, userA.email, wsB, userB.email],
    );
    const brief = await pool.query<{ id: string }>(
      `insert into crm.solution_briefs (workspace_id, title, created_by_uid) values ($1, 'Booking solution', $1) returning id`,
      [wsA],
    );
    briefId = brief.rows[0].id;
    const second = await pool.query<{ id: string }>(
      `insert into crm.solution_briefs (workspace_id, title, created_by_uid) values ($1, 'Second solution', $1) returning id`,
      [wsA],
    );
    secondBriefId = second.rows[0].id;
    proposalId = await insertProposal(wsA);
    foreignProposalId = await insertProposal(wsB);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[wsA, wsB]]);
      await (await import('./db')).closeDbPool();
    }
  });

  it('links a brief to the proposal it produced and writes the audit row with it', async () => {
    const linked = await provenance.solutionBriefLinkProposal(userA, { briefId, proposalId });
    expect(linked.status).toBe(200);
    const body = linked.body as {
      linked: boolean;
      provenance: { producedProposalId: string; proposal: { clientName: string; status: string } | null };
    };
    expect(body.linked).toBe(true);
    expect(body.provenance.producedProposalId).toBe(proposalId);
    expect(body.provenance.proposal).toMatchObject({ clientName: 'Client', status: 'draft' });

    const audit = await pool.query(
      `select previous_values, new_values, changed_fields from crm.audit_logs
        where workspace_id = $1 and action = 'solution_brief_link_proposal' order by created_at`,
      [wsA],
    );
    expect(audit.rowCount).toBe(1);
    expect(audit.rows[0].previous_values).toEqual({ producedProposalId: null });
    expect(audit.rows[0].new_values).toEqual({ producedProposalId: proposalId });
    expect(audit.rows[0].changed_fields).toEqual(['produced_proposal_id']);
  });

  it('reads the provenance back, and says so when a brief has produced nothing', async () => {
    const found = await provenance.solutionBriefProvenance(userA, { briefId });
    expect(found.status).toBe(200);
    expect((found.body as { provenance: { producedProposalId: string } }).provenance.producedProposalId).toBe(proposalId);

    const empty = await provenance.solutionBriefProvenance(userA, { briefId: secondBriefId });
    expect(empty.status).toBe(200);
    expect(empty.body).toMatchObject({ provenance: { producedProposalId: null, proposal: null } });

    expect((await provenance.solutionBriefProvenance(userB, { briefId })).status).toBe(404);
  });

  it('refuses a proposal from another workspace', async () => {
    const refused = await provenance.solutionBriefLinkProposal(userA, { briefId: secondBriefId, proposalId: foreignProposalId });
    expect(refused.status).toBe(400);
    expect((refused.body as { code: string }).code).toBe('unknown_proposal');
  });

  it('refuses a second brief claiming a proposal that already has one', async () => {
    const refused = await provenance.solutionBriefLinkProposal(userA, { briefId: secondBriefId, proposalId });
    expect(refused.status).toBe(409);
    expect((refused.body as { code: string }).code).toBe('proposal_claimed');
  });

  it('clears the link, keeping the brief, and records what it pointed at', async () => {
    const cleared = await provenance.solutionBriefLinkProposal(userA, { briefId, proposalId: '' });
    expect(cleared.status).toBe(200);
    expect((cleared.body as { linked: boolean }).linked).toBe(false);
    const row = await pool.query('select produced_proposal_id from crm.solution_briefs where id = $1', [briefId]);
    expect(row.rows[0].produced_proposal_id).toBeNull();

    const audit = await pool.query(
      `select previous_values, new_values from crm.audit_logs
        where workspace_id = $1 and action = 'solution_brief_link_proposal' order by created_at desc limit 1`,
      [wsA],
    );
    expect(audit.rows[0].previous_values).toEqual({ producedProposalId: proposalId });
    expect(audit.rows[0].new_values).toEqual({ producedProposalId: null });
  });

  it('cannot be made to cross a workspace by writing the row directly', async () => {
    await expect(
      pool.query('update crm.solution_briefs set produced_proposal_id = $1 where id = $2 and workspace_id = $3', [
        foreignProposalId,
        briefId,
        wsA,
      ]),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('cannot be made to give one proposal two briefs by writing the rows directly', async () => {
    await pool.query('update crm.solution_briefs set produced_proposal_id = $1 where id = $2', [proposalId, briefId]);
    await expect(
      pool.query('update crm.solution_briefs set produced_proposal_id = $1 where id = $2', [proposalId, secondBriefId]),
    ).rejects.toMatchObject({ code: '23505' });
    await pool.query('update crm.solution_briefs set produced_proposal_id = null where id = $1', [briefId]);
  });

  it('clears the link when the proposal is deleted, and keeps the brief', async () => {
    await pool.query('update crm.solution_briefs set produced_proposal_id = $1 where id = $2', [proposalId, briefId]);
    await pool.query('delete from crm.commercial_proposals where id = $1', [proposalId]);
    const row = await pool.query('select produced_proposal_id from crm.solution_briefs where id = $1', [briefId]);
    expect(row.rows[0].produced_proposal_id).toBeNull();
    const brief = await pool.query('select count(*)::int as count from crm.solution_briefs where workspace_id = $1', [wsA]);
    expect(brief.rows[0].count).toBe(2);
  });
});
