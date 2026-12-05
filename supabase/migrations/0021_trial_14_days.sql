-- 0021: free trial becomes 14 days for NEW businesses
-- Safe to run at any time. It only changes the default for businesses
-- created after it runs. Existing businesses keep their current trial_ends_at.

alter table public.organizations
  alter column trial_ends_at set default (now() + interval '14 days');

-- check: shows the new default
select column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'organizations'
  and column_name = 'trial_ends_at';
