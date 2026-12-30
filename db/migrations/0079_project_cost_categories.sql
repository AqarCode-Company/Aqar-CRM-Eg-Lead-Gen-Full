-- Existing costs remain explicitly uncategorized.
alter table crm.delivery_project_costs add column category text not null default 'uncategorized'
  check (category in ('labor','contractor','infrastructure','licenses','other','uncategorized'));
