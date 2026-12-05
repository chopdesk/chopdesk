-- 0023: apply_payment checks the exact expected amount (billing, fix F-03 part 1)
-- Apply AFTER 0022. Safe to run before the webhook is updated, as long as
-- no business has a launch rate set yet (every business is still at 1000000).
--
-- Replaces apply_payment. A payment now extends a business only when:
--   the currency is NGN, and
--   the amount equals that business's plan_amount_kobo exactly.
-- Otherwise nothing changes and it returns a clear reason.
-- Returns: applied | duplicate | no_org | currency_mismatch | amount_mismatch
-- Only the Edge Functions (service role) can call it.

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
begin
  -- lock the business row so two events for it run one after the other
  select o.plan_amount_kobo into v_expected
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
