-- Record each issued proposal's promotion and discount as an historical fact.
-- Existing proposal statuses still determine whether a redemption consumes capacity.
create unique index if not exists commercial_proposals_ws_id_uidx
  on crm.commercial_proposals (workspace_id, id);

create table if not exists crm.promotion_redemptions (
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  proposal_id text not null,
  promotion_id text not null,
  proposal_discount_egp numeric(14, 2) not null check (proposal_discount_egp >= 0),
  redeemed_at timestamptz not null,
  primary key (workspace_id, proposal_id),
  foreign key (workspace_id, proposal_id) references crm.commercial_proposals(workspace_id, id) on delete cascade,
  foreign key (workspace_id, promotion_id) references crm.price_promotions(workspace_id, id)
);
create index if not exists promotion_redemptions_ws_promotion_idx
  on crm.promotion_redemptions (workspace_id, promotion_id);

insert into crm.promotion_redemptions (workspace_id, proposal_id, promotion_id, proposal_discount_egp, redeemed_at)
select workspace_id, id, promotion_id, discount_egp, issued_at
  from crm.commercial_proposals
 where promotion_id is not null and issued_at is not null
on conflict (workspace_id, proposal_id) do nothing;

-- Capture issuance even while an older application version is still running.
create or replace function crm.record_promotion_redemption() returns trigger
language plpgsql as $$
begin
  if new.status = 'issued' and new.promotion_id is not null and new.issued_at is not null then
    insert into crm.promotion_redemptions (workspace_id, proposal_id, promotion_id, proposal_discount_egp, redeemed_at)
    values (new.workspace_id, new.id, new.promotion_id, new.discount_egp, new.issued_at)
    on conflict (workspace_id, proposal_id) do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists commercial_proposal_redemption on crm.commercial_proposals;
create trigger commercial_proposal_redemption
  after insert or update of status on crm.commercial_proposals
  for each row execute function crm.record_promotion_redemption();
