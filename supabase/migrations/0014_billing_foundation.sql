-- 0014: billing foundation (billing step 1)
-- Safe to run at any time. It only adds columns and a limit on people.
-- Nothing is locked yet. Lock rules come in the next migration.
-- Note: until the app shows a nicer message, a 6th person who tries to join
-- will see the plain error text below.

alter table public.organizations
  add column trial_ends_at timestamptz not null default (now() + interval '7 days'),
  add column subscription_status text not null default 'trialing'
    check (subscription_status in ('trialing', 'active', 'past_due', 'canceled')),
  add column paid_until timestamptz,
  add column is_founding boolean not null default false,
  add column max_people integer not null default 5 check (max_people >= 1);

-- limit on active people per business (owner included)
create function public.enforce_member_limit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_max integer;
  v_count integer;
begin
  if new.status <> 'active' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'active' then
    return new;
  end if;

  -- lock the business row so two people cannot join at the same moment
  select max_people into v_max
  from public.organizations
  where id = new.org_id
  for update;

  if v_max is null then
    return new;
  end if;

  select count(*) into v_count
  from public.memberships
  where org_id = new.org_id
    and status = 'active'
    and user_id <> new.user_id;

  if v_count >= v_max then
    raise exception 'This business has reached its limit of % people. Remove someone first.', v_max;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_member_limit() from public, anon, authenticated;

create trigger memberships_enforce_limit
  before insert or update of status on public.memberships
  for each row execute function public.enforce_member_limit();

-- show every business so we can mark the founding customer next
select o.name, o.slug, o.subscription_status, o.trial_ends_at, o.is_founding, o.max_people,
  (select count(*) from public.memberships m where m.org_id = o.id and m.status = 'active') as active_people
from public.organizations o
order by o.created_at;