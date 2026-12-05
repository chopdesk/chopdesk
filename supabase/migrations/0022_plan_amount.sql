-- 0022: expected monthly price per business (billing)
-- Safe to run at any time. It only adds two columns. Nothing reads them yet.
--
-- plan_amount_kobo: what this business must pay each month, in kobo.
--   NGN 10,000 = 1000000 kobo. Every existing business gets the standard price.
--   A launch-rate business is set to 600000 later, by hand.
-- paystack_plan_code: the Paystack plan this business is on.
--   NULL means the standard plan.
-- Owners cannot change these two columns. Owners can only update
-- name, brand_color and logo_url on their business.

alter table public.organizations
  add column plan_amount_kobo integer not null default 1000000
    check (plan_amount_kobo > 0),
  add column paystack_plan_code text;

-- check: shows the price each business is expected to pay
select name, is_founding, plan_amount_kobo, paystack_plan_code
from public.organizations
order by created_at;
