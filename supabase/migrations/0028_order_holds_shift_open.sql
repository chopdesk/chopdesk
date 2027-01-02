-- 0028: an order holds its shift open until it is saved, so a close has to wait
do $$
declare
  v_def text := pg_get_functiondef('public.place_order(uuid,uuid,jsonb,text,numeric,numeric,numeric,numeric)'::regprocedure);
  v_old text := 's.id = p_shift_id and s.closed_at is null;';
  v_new text := 's.id = p_shift_id and s.closed_at is null for share;';
begin
  if position(v_new in v_def) > 0 then
    raise notice 'Already applied';
  elsif position(v_old in v_def) = 0 then
    raise exception 'place_order is different from expected. Nothing changed.';
  else
    execute replace(v_def, v_old, v_new);
  end if;
end $$;
