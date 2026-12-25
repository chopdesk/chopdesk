-- 0026: paying during the trial no longer loses the remaining free days
create or replace function public.apply_payment(
  p_org uuid,
  p_reference text,
  p_amount_kobo integer,
  p_currency text,
  p_customer_code text
)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_base timestamptz;
  v_expected integer;
  v_launch_number integer;
  v_launch_amount integer;
begin
  perform pg_advisory_xact_lock(hashtext('chopdesk_launch_slots'));

  select o.plan_amount_kobo, o.launch_number into v_expected, v_launch_number
  from public.organizations o
  where o.id = p_org
  for update;
  if not found then
    return 'no_org';
  end if;

  if p_currency is distinct from 'NGN' then
    return 'currency_mismatch';
  end if;

  if p_amount_kobo <> v_expected then
    return 'amount_mismatch';
  end if;

  insert into public.billing_payments (org_id, reference, amount_kobo, currency)
  values (p_org, p_reference, p_amount_kobo, p_currency)
  on conflict (reference) do nothing;
  if not found then
    return 'duplicate';
  end if;

  select c.launch_amount_kobo into v_launch_amount from public.billing_config c where c.id;
  if v_launch_number is null and v_expected = v_launch_amount then
    update public.organizations
    set launch_number = (select coalesce(max(x.launch_number), 0) + 1 from public.organizations x),
        launch_rate_ends_at = now() + interval '12 months',
        launch_hold_until = null
    where id = p_org;
  end if;

  -- first payment: keep the unused trial days
  select greatest(now(), coalesce(o.paid_until, o.trial_ends_at)) into v_base
  from public.organizations o
  where o.id = p_org;

  update public.organizations
  set subscription_status = 'active',
      paid_until = v_base + interval '1 month',
      paystack_customer_code = coalesce(p_customer_code, paystack_customer_code)
  where id = p_org;

  return 'applied';
end;
$$;

revoke all on function public.apply_payment(uuid, text, integer, text, text)
  from public, anon, authenticated;
grant execute on function public.apply_payment(uuid, text, integer, text, text)
  to service_role;

select proname from pg_proc where proname = 'apply_payment';
