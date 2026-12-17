-- Reverting the code does not require dropping the tables. Export audit history first if removing them.
drop table crm.website_pricing_history;
drop table crm.website_pricing_plans;
