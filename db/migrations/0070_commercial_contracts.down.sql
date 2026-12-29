-- Disposable databases only. This removes contract versions and scope decisions.
drop table if exists crm.contract_change_requests;
drop table if exists crm.commercial_contract_versions;
drop table if exists crm.commercial_contracts;
