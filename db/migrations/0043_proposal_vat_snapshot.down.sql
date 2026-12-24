alter table crm.commercial_proposals
  drop column if exists vat_rate_percent,
  drop column if exists vat_line_applies,
  drop column if exists vat_registration_number;
