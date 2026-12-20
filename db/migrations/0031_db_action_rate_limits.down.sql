-- Counter rows for DB actions have no meaning once the limit is removed, and they would violate
-- the original constraint, so they are cleared deliberately.
delete from crm.api_rate_limits where action not in ('email-send', 'sheets-fetch');

alter table crm.api_rate_limits drop constraint if exists api_rate_limits_action_check;
alter table crm.api_rate_limits add constraint api_rate_limits_action_check
  check (action in ('email-send', 'sheets-fetch'));
