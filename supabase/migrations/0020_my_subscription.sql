-- 0020: my_subscription (billing step 3, Subscription page)
-- Safe to run at any time. It only adds a function that nothing calls yet.
-- Run it BEFORE the Subscription page goes live.
--
-- Gives the owner's Subscription page what it needs, and nothing more.
-- Paystack codes are never returned, only whether a card plan exists.
-- Only the OWNER of that business gets an answer. Everyone else gets null.

create function public.my_subscription(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  o public.organizations%rowtype;
begin
  if (select auth.uid()) is null or not public.is_org_owner(p_org) then
    return null;
  end if;

  select * into o from public.organizations where id = p_org;
  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'status', o.subscription_status,
    'is_founding', o.is_founding,
    'trial_ends_at', o.trial_ends_at,
    'paid_until', o.paid_until,
    'has_card_plan', o.paystack_subscription_code is not null,
    'max_people', o.max_people
  );
end;
$$;

revoke all on function public.my_subscription(uuid) from public, anon;
grant execute on function public.my_subscription(uuid) to authenticated, service_role;

select proname from pg_proc where proname = 'my_subscription';
