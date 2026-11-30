-- 0015: billing lock rule (billing step 2)
-- Safe to run before the app changes. It only blocks NEW orders and NEW shifts
-- for a business whose trial or payment has run out. Founding customers are
-- never locked. Closing a shift and reading reports are never blocked.

create function public.org_is_locked(p_org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case
      when o.is_founding then false
      when o.subscription_status = 'trialing' then now() > o.trial_ends_at
      when o.subscription_status = 'active' then
        o.paid_until is not null and now() > o.paid_until + interval '3 days'
      else coalesce(now() > o.paid_until + interval '3 days', true)
    end
    from public.organizations o
    where o.id = p_org
  ), false);
$$;

revoke all on function public.org_is_locked(uuid) from public, anon, authenticated;
grant execute on function public.org_is_locked(uuid) to service_role;

create function public.block_when_locked()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if public.org_is_locked(new.org_id) then
    raise exception 'This business subscription has ended. Ask the owner to renew.';
  end if;
  return new;
end;
$$;

revoke all on function public.block_when_locked() from public, anon, authenticated;

create trigger orders_block_when_locked
  before insert on public.orders
  for each row execute function public.block_when_locked();

create trigger shifts_block_when_locked
  before insert on public.shifts
  for each row execute function public.block_when_locked();

-- show the lock state of every business
select o.name, o.is_founding, o.subscription_status, o.trial_ends_at,
  public.org_is_locked(o.id) as locked
from public.organizations o
order by o.created_at;