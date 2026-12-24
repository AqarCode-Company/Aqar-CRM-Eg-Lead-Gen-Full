-- What the tax line said when the proposal was issued.
--
-- The printable document used to print the tax wording of the moment: a sentence baked into the
-- component, and the rate read from the price kit at render time. A proposal issued under one
-- registration and reprinted after a change showed numbers the issued row does not hold.
--
-- These three columns are the snapshot. They are written once, when the proposal is issued, and the
-- document reads them rather than the kit. Null means the proposal has never been issued.
alter table crm.commercial_proposals
  add column if not exists vat_rate_percent numeric(5, 2)
    check (vat_rate_percent is null or (vat_rate_percent >= 0 and vat_rate_percent <= 100)),
  add column if not exists vat_line_applies boolean,
  add column if not exists vat_registration_number text;
