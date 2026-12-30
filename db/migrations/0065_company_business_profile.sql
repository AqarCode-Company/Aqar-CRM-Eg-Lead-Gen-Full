-- Structured commercial discovery for an existing company. Names, sector and website
-- remain on the company. Existing companies have no profile until someone records one.
-- Rollback: 0065_company_business_profile.down.sql (disposable databases only).
alter table crm.companies add column if not exists business_profile jsonb;
