-- 0018: apply_payment (billing step 3)
-- Safe to run at any time. It only adds a function that nothing calls yet.
-- Run it BEFORE the paystack-webhook function is deployed.
--
-- One all-or-nothing step: save the payment AND extend the business.
-- The same Paystack reference can never count twice.
-- Returns: applied | duplicate | no_org
-- Only the Edge Functions (service role) can call it.

create function public.apply_payment(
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
begin
  -- lock the business row so two events for it run one after the other
  perform 1 from public.organizations where id = p_org for update;
  if not found then
    return 'no_org';
  end if;

  insert into public.billing_payments (org_id, reference, amount_kobo, currency)
  values (p_org, p_reference, p_amount_kobo, p_currency)
  on conflict (reference) do nothing;
  if not found then
    return 'duplicate';
  end if;

  -- one month after the later of now and the current paid_until
  select greatest(now(), coalesce(o.paid_until, now())) into v_base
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
