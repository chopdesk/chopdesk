-- 0016: billing state for the app (billing step 2)
-- Safe to run before the new app is live: it only adds a function that
-- nothing calls yet. The new app screens call it. Run this BEFORE pushing them.
--
-- Returns the billing state of one business as seen by the server clock.
-- phase: founding | trial | trial_ended | active | grace | expired
-- Only members of that business can read it.

create function public.my_billing(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  o public.organizations%rowtype;
  v_phase text;
  v_ends timestamptz;
begin
  if (select auth.uid()) is null or not public.is_org_member(p_org) then
    return null;
  end if;

  select * into o from public.organizations where id = p_org;
  if not found then
    return null;
  end if;

  if o.is_founding then
    v_phase := 'founding';
  elsif o.subscription_status = 'trialing' then
    v_ends := o.trial_ends_at;
    v_phase := case when now() <= o.trial_ends_at then 'trial' else 'trial_ended' end;
  elsif o.paid_until is null then
    v_phase := case when o.subscription_status = 'active' then 'active' else 'expired' end;
  else
    v_ends := o.paid_until;
    v_phase := case
      when now() <= o.paid_until then 'active'
      when now() <= o.paid_until + interval '3 days' then 'grace'
      else 'expired'
    end;
    if v_phase = 'grace' then
      v_ends := o.paid_until + interval '3 days';
    end if;
  end if;

  return jsonb_build_object(
    'phase', v_phase,
    'locked', public.org_is_locked(p_org),
    'ends_at', v_ends,
    'days_left', case when v_ends is null then null
      else greatest(0, ceil(extract(epoch from (v_ends - now())) / 86400))::int end
  );
end;
$$;

revoke all on function public.my_billing(uuid) from public, anon;
grant execute on function public.my_billing(uuid) to authenticated, service_role;

select proname from pg_proc where proname = 'my_billing';