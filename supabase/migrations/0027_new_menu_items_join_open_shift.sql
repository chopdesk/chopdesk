-- 0027: a menu item added during a shift joins that shift with 0 stock.
-- Safe to run before or after an app deploy: no app change is needed.
-- To undo: drop trigger menu_items_join_open_shift on public.menu_items;

create or replace function public.add_menu_item_to_open_shift()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.shift_stock (org_id, shift_id, item_id, item_name, unit, opening_qty, added_qty, quantity)
  select new.org_id, s.id, new.id, new.name, new.unit, 0, 0, 0
  from public.shifts s
  where s.org_id = new.org_id and s.closed_at is null
  on conflict (shift_id, item_id) do nothing;
  return new;
end;
$$;

revoke all on function public.add_menu_item_to_open_shift() from public, anon, authenticated;

drop trigger if exists menu_items_join_open_shift on public.menu_items;
create trigger menu_items_join_open_shift
  after insert or update of available on public.menu_items
  for each row when (new.available)
  execute function public.add_menu_item_to_open_shift();

-- Items already missing from a shift that is open right now
insert into public.shift_stock (org_id, shift_id, item_id, item_name, unit, opening_qty, added_qty, quantity)
select m.org_id, s.id, m.id, m.name, m.unit, 0, 0, 0
from public.shifts s
join public.menu_items m on m.org_id = s.org_id and m.available
where s.closed_at is null
on conflict (shift_id, item_id) do nothing;
