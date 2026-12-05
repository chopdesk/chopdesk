-- Billing test: apply_payment (staging only). Creates a throwaway business, tests it, deletes it.
create temp table t_results (step text, expected text, actual text);

do $$
declare
  v_org uuid;
  v_r text;
  v_paid timestamptz;
  v_paid2 timestamptz;
  v_count int;
begin
  insert into public.organizations (name, slug)
  values ('ZZ Billing Test', 'zz-billing-test') returning id into v_org;

  v_r := public.apply_payment(v_org, 'T-USD', 1000000, 'USD', null);
  insert into t_results values ('01 wrong currency', 'currency_mismatch', v_r);

  v_r := public.apply_payment(v_org, 'T-LOW', 600000, 'NGN', null);
  insert into t_results values ('02 amount too low', 'amount_mismatch', v_r);

  v_r := public.apply_payment(v_org, 'T-HIGH', 1500000, 'NGN', null);
  insert into t_results values ('03 amount too high', 'amount_mismatch', v_r);

  select paid_until into v_paid from public.organizations where id = v_org;
  insert into t_results values ('04 rejects changed nothing', 'null', coalesce(v_paid::text, 'null'));

  v_r := public.apply_payment(v_org, 'T-OK', 1000000, 'NGN', 'CUS_test');
  insert into t_results values ('05 exact amount', 'applied', v_r);

  select paid_until into v_paid from public.organizations where id = v_org;
  insert into t_results values ('06 about one month added', 'true',
    (v_paid is not null and v_paid > now() + interval '27 days' and v_paid < now() + interval '32 days')::text);

  v_r := public.apply_payment(v_org, 'T-OK', 1000000, 'NGN', 'CUS_test');
  insert into t_results values ('07 same payment again', 'duplicate', v_r);

  select paid_until into v_paid2 from public.organizations where id = v_org;
  insert into t_results values ('08 repeat did not extend', 'true', (v_paid2 = v_paid)::text);

  v_r := public.apply_payment('00000000-0000-0000-0000-000000000000', 'T-NOORG', 1000000, 'NGN', null);
  insert into t_results values ('09 unknown business', 'no_org', v_r);

  update public.organizations set plan_amount_kobo = 600000 where id = v_org;

  v_r := public.apply_payment(v_org, 'T-LAUNCH', 600000, 'NGN', null);
  insert into t_results values ('10 launch rate exact amount', 'applied', v_r);

  v_r := public.apply_payment(v_org, 'T-LAUNCH-STD', 1000000, 'NGN', null);
  insert into t_results values ('11 standard price on launch rate', 'amount_mismatch', v_r);

  select count(*) into v_count from public.billing_payments where org_id = v_org;
  insert into t_results values ('12 payments saved', '2', v_count::text);

  delete from public.organizations where id = v_org;
end $$;

select step, expected, actual,
  case when expected = actual then 'PASS' else 'FAIL' end as result
from t_results order by step;