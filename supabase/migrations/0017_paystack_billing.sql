-- 0017: Paystack billing tables (billing step 3)
-- Safe to run at any time. It only adds columns and a new table.
-- Run it BEFORE the Edge Functions are deployed.
--
-- organizations gets the two Paystack codes, so renewals can be matched to a business.
-- billing_payments keeps one row per successful Paystack payment. The unique
-- reference means the same payment can never extend paid_until twice, even if
-- Paystack sends the same event more than once.
-- Only the Edge Functions (service role) write to it. Owners can read their own rows.

alter table public.organizations
  add column paystack_customer_code text,
  add column paystack_subscription_code text;

create unique index organizations_paystack_subscription_code_key
  on public.organizations (paystack_subscription_code)
  where paystack_subscription_code is not null;

create table public.billing_payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  reference text not null unique,
  amount_kobo integer not null check (amount_kobo >= 0),
  currency text not null default 'NGN',
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index billing_payments_org_id_idx on public.billing_payments (org_id, paid_at desc);

alter table public.billing_payments enable row level security;

create policy "owners view their payments" on public.billing_payments
  for select to authenticated
  using (public.is_org_owner(org_id));

revoke all on public.billing_payments from public, anon, authenticated;
grant select on public.billing_payments to authenticated;
grant all on public.billing_payments to service_role;

-- check: the new columns and table exist
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'organizations'
      and column_name in ('paystack_customer_code', 'paystack_subscription_code')) as new_columns,
  (select count(*) from information_schema.tables
    where table_schema = 'public' and table_name = 'billing_payments') as payments_table;
