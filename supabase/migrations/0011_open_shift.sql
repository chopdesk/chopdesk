-- 0011: open_shift, and a safe increment_stock
--
-- Safe to run BEFORE the new app is live: nothing is locked here.
-- Direct writes to shift_stock are locked later in 0012, only after the app
-- that calls open_shift is live on Vercel.
--
-- open_shift creates the shift, its stock rows and the opener's join record in
-- ONE transaction (all or nothing). Item names and units come from the menu,
-- never from the browser.
--
-- p_stock looks like: [{ "item_id": "...", "qty": 30 }, ...]
-- Menu items that are not listed open with 0.

create function public.open_shift(p_location_id uuid, p_stock jsonb)
returns public.shifts
language plpgsql security definer set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_org   uuid;
  v_shift public.shifts;
begin
  if v_user is null then
    raise exception 'You must be signed in';
  end if;

  select l.org_id into v_org from public.locations l where l.id = p_location_id;
  if v_org is null or not public.is_org_member(v_org) then
    raise exception 'Location not found';
  end if;

  if p_stock is null then
    p_stock := '[]'::jsonb;
  end if;
  if jsonb_typeof(p_stock) is distinct from 'array' then
    raise exception 'The opening stock is missing';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_stock) e
    where coalesce(e->>'item_id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       or coalesce(e->>'qty', '') !~ '^[0-9]{1,6}$'
  ) then
    raise exception 'Every opening quantity must be a whole number, 0 or more';
  end if;

  if (select count(*) from jsonb_array_elements(p_stock))
     <> (select count(distinct lower(e->>'item_id')) from jsonb_array_elements(p_stock) e) then
    raise exception 'An item was listed twice';
  end if;

  -- every listed item must be an available item on this business's menu
  if exists (
    select 1 from jsonb_array_elements(p_stock) e
    where not exists (
      select 1 from public.menu_items m
      where m.id = (e->>'item_id')::uuid and m.org_id = v_org and m.available
    )
  ) then
    raise exception 'The menu changed. Reload the page and try again';
  end if;

  begin
    insert into public.shifts (org_id, location_id, opened_by)
    values (v_org, p_location_id, v_user)
    returning * into v_shift;
  exception when unique_violation then
    raise exception 'A shift is already open';
  end;

  insert into public.shift_stock (org_id, shift_id, item_id, item_name, unit, opening_qty, added_qty, quantity)
  select v_org, v_shift.id, m.id, m.name, m.unit, coalesce(s.qty, 0), 0, coalesce(s.qty, 0)
  from public.menu_items m
  left join (
    select (e->>'item_id')::uuid as item_id, (e->>'qty')::integer as qty
    from jsonb_array_elements(p_stock) e
  ) s on s.item_id = m.id
  where m.org_id = v_org and m.available;

  insert into public.shift_assignments (org_id, shift_id, user_id)
  values (v_org, v_shift.id, v_user);

  return v_shift;
end;
$$;

revoke all on function public.open_shift(uuid, jsonb) from public, anon;
grant execute on function public.open_shift(uuid, jsonb) to authenticated, service_role;

-- Same name and same result shape as before, so the Orders page does not change.
-- It now runs with checks of its own instead of relying on direct update rights.
create or replace function public.increment_stock(p_stock_id uuid, p_quantity integer)
returns setof public.shift_stock
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_org  uuid;
begin
  if v_user is null then
    raise exception 'You must be signed in';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 100000 then
    raise exception 'Enter a whole number from 1 to 100000';
  end if;

  select ss.org_id into v_org
  from public.shift_stock ss
  where ss.id = p_stock_id and public.shift_is_open(ss.shift_id);
  if v_org is null or not public.is_org_member(v_org) then
    raise exception 'This shift is closed or the item was not found';
  end if;

  return query
    update public.shift_stock
       set quantity = quantity + p_quantity,
           added_qty = added_qty + p_quantity
     where id = p_stock_id
    returning *;
end;
$$;
