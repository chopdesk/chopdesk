-- 0019: apply_billing_event (billing step 3)
-- Safe to run at any time. It only adds a function that nothing calls yet.
-- Run it BEFORE the updated paystack-webhook is deployed.
--
-- Handles the Paystack events that change status but do not take money:
--   subscription.create        stores the Paystack codes on the business
--   invoice.payment_failed     active becomes past_due (the 3 grace days then apply)
--   subscription.disable and subscription.not_renew   becomes canceled
-- It never changes paid_until. Only apply_payment does that.
-- The business is found by the given org id, else the subscription code,
-- else the customer code (only when exactly one business matches).
-- Returns: updated | ignored | no_org
-- Only the Edge Functions (service role) can call it.

create function public.apply_billing_event(
  p_event text,
  p_org uuid,
  p_customer_code text,
  p_subscription_code text
)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid := p_org;
  v_count integer;
begin
  if v_org is null and p_subscription_code is not null then
    select count(*) into v_count
    from public.organizations
    where paystack_subscription_code = p_subscription_code;
    if v_count = 1 then
      select id into v_org from public.organizations
      where paystack_subscription_code = p_subscription_code;
    end if;
  end if;

  if v_org is null and p_customer_code is not null then
    select count(*) into v_count
    from public.organizations
    where paystack_customer_code = p_customer_code;
    if v_count = 1 then
      select id into v_org from public.organizations
      where paystack_customer_code = p_customer_code;
    end if;
  end if;

  if v_org is null then
    return 'no_org';
  end if;

  -- lock the business row so events for it run one after the other
  perform 1 from public.organizations where id = v_org for update;
  if not found then
    return 'no_org';
  end if;

  if p_event = 'subscription.create' then
    update public.organizations
    set paystack_subscription_code = coalesce(p_subscription_code, paystack_subscription_code),
        paystack_customer_code = coalesce(p_customer_code, paystack_customer_code)
    where id = v_org;
  elsif p_event = 'invoice.payment_failed' then
    update public.organizations
    set subscription_status = 'past_due'
    where id = v_org and subscription_status = 'active';
  elsif p_event in ('subscription.disable', 'subscription.not_renew') then
    update public.organizations
    set subscription_status = 'canceled'
    where id = v_org;
  else
    return 'ignored';
  end if;

  return 'updated';
end;
$$;

revoke all on function public.apply_billing_event(text, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.apply_billing_event(text, uuid, text, text)
  to service_role;

select proname from pg_proc where proname = 'apply_billing_event';
