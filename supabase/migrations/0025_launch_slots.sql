-- 0025: launch slots (billing)
-- Standard price 10,000 NGN. Launch price 6,000 NGN for the first N businesses (default 10),
-- locked for 12 months. A slot is held for a short time at checkout and claimed when the
-- first launch-price payment lands. Plan codes live in billing_config (they differ between
-- Paystack test and live), so set them after applying this migration.

create table public.billing_config (
  id boolean primary key default true check (id),
  launch_slots integer not null default 10 check (launch_slots >= 0),
  launch_amount_kobo integer not null default 600000 check (launch_amount_kobo > 0),
  launch_plan_code text,
  standard_amount_kobo integer not null default 1000000 check (standard_amount_kobo > 0),
  standard_plan_code text,
  hold_minutes integer not null default 30 check (hold_minutes > 0)
);
insert into public.billing_config (id) values (true);
alter table public.billing_config enable row level security;
revoke all on public.billing_config from public, anon, authenticated;

alter table public.organizations
  add column launch_number integer unique check (launch_number > 0),
  add column launch_hold_until timestamptz,
  add column launch_rate_ends_at timestamptz;

-- Picks the price and Paystack plan for a checkout and holds a launch slot if one is free.
-- Only the Edge Functions (service role) can call it.
create or replace function public.reserve_checkout_price(p_org uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  c public.billing_config%rowtype;
  o public.organizations%rowtype;
  v_claimed integer;
  v_held integer;
  v_launch boolean;
begin
  perform pg_advisory_xact_lock(hashtext('chopdesk_launch_slots'));

  select * into c from public.billing_config where id;
  if c.launch_plan_code is null or c.standard_plan_code is null then
    raise exception 'billing_config plan codes are not set';
  end if;

  select * into o from public.organizations where id = p_org for update;
  if not found then
    return null;
  end if;

  if o.launch_number is not null then
    v_launch := o.launch_rate_ends_at > now();
  else
    select count(*) into v_claimed from public.organizations x
      where x.launch_number is not null;
    select count(*) into v_held from public.organizations x
      where x.launch_number is null and x.launch_hold_until > now() and x.id <> p_org;
    v_launch := (v_claimed + v_held) < c.launch_slots;
  end if;

  update public.organizations
  set plan_amount_kobo = case when v_launch then c.launch_amount_kobo else c.standard_amount_kobo end,
      paystack_plan_code = case when v_launch then c.launch_plan_code else c.standard_plan_code end,
      launch_hold_until = case when v_launch and o.launch_number is null
        then now() + make_interval(mins => c.hold_minutes) else null end
  where id = p_org;

  return jsonb_build_object(
    'amount_kobo', case when v_launch then c.launch_amount_kobo else c.standard_amount_kobo end,
    'plan_code', case when v_launch then c.launch_plan_code else c.standard_plan_code end,
    'is_launch', v_launch
  );
end;
$$;

revoke all on function public.reserve_checkout_price(uuid) from public, anon, authenticated;
grant execute on function public.reserve_checkout_price(uuid) to service_role;

-- What the Subscription screen shows: price, slots left, and which number the business would be.
create or replace function public.my_launch_offer(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  c public.billing_config%rowtype;
  o public.organizations%rowtype;
  v_claimed integer;
  v_held integer;
  v_left integer;
  v_launch boolean;
begin
  if (select auth.uid()) is null or not public.is_org_member(p_org) then
    return null;
  end if;

  select * into c from public.billing_config where id;
  select * into o from public.organizations where id = p_org;
  if not found then
    return null;
  end if;

  select count(*) into v_claimed from public.organizations x
    where x.launch_number is not null;
  select count(*) into v_held from public.organizations x
    where x.launch_number is null and x.launch_hold_until > now() and x.id <> p_org;
  v_left := greatest(0, c.launch_slots - v_claimed - v_held);

  if o.launch_number is not null then
    v_launch := o.launch_rate_ends_at > now();
    return jsonb_build_object(
      'is_launch', v_launch,
      'amount_kobo', case when v_launch then c.launch_amount_kobo else c.standard_amount_kobo end,
      'slots_total', c.launch_slots,
      'slots_left', v_left,
      'your_number', o.launch_number,
      'rate_ends_at', o.launch_rate_ends_at
    );
  end if;

  return jsonb_build_object(
    'is_launch', v_left > 0,
    'amount_kobo', case when v_left > 0 then c.launch_amount_kobo else c.standard_amount_kobo end,
    'slots_total', c.launch_slots,
    'slots_left', v_left,
    'your_number', case when v_left > 0 then v_claimed + 1 else null end,
    'rate_ends_at', null
  );
end;
$$;

revoke all on function public.my_launch_offer(uuid) from public, anon;
grant execute on function public.my_launch_offer(uuid) to authenticated, service_role;

-- apply_payment: same checks as 0023, plus claiming the launch number on the first launch payment.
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

select proname from pg_proc where proname in ('reserve_checkout_price', 'my_launch_offer', 'apply_payment');