-- Disposable databases only. This removes all recorded business profiles.
alter table crm.companies drop column if exists business_profile;
