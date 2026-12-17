-- Optional destructive rollback. Retain audit history for ordinary code rollback.
drop table crm.website_pricing_addon_history;
drop table crm.website_pricing_addons;
