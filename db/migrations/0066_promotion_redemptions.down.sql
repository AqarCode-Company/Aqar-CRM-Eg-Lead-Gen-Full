-- Disposable databases only. This removes the historical promotion redemption ledger.
drop trigger if exists commercial_proposal_redemption on crm.commercial_proposals;
drop function if exists crm.record_promotion_redemption();
drop table if exists crm.promotion_redemptions;
drop index if exists crm.commercial_proposals_ws_id_uidx;
