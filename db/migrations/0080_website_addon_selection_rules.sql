-- Global published catalogue rules. No existing selection or price is changed.
create table if not exists crm.website_addon_selection_rules (
  addon_id text not null,
  related_addon_id text not null,
  rule_kind text not null,
  constraint website_addon_selection_rules_pk primary key (addon_id, related_addon_id),
  constraint website_addon_selection_rules_addon_fk foreign key (addon_id) references crm.website_pricing_addons(id),
  constraint website_addon_selection_rules_related_fk foreign key (related_addon_id) references crm.website_pricing_addons(id),
  constraint website_addon_selection_rules_kind_check check (rule_kind in ('requires', 'excludes')),
  constraint website_addon_selection_rules_distinct_check check (addon_id <> related_addon_id)
);
-- Rollback: disposable databases only after explicitly clearing all configured rules.
