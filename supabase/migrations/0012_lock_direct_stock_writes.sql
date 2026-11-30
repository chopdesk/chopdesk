-- 0012: shift_stock can only be changed through functions
--
-- RUN ONLY AFTER the app that calls open_shift is live on Vercel (commit d62f29e
-- or later). The old Start Shift page inserted into shift_stock directly and stops
-- working the moment this runs.
--
-- After this, staff cannot edit the expected remaining quantity or add stock rows
-- through the API, which would hide a shortage from the blind count.
-- Opening stock goes through open_shift(). Top-ups go through increment_stock().
-- Sales go through place_order(). All three run as the database, with their own checks.

revoke insert on public.shift_stock from authenticated;
revoke update on public.shift_stock from authenticated;

drop policy if exists "members add stock rows" on public.shift_stock;
drop policy if exists "members update stock while open" on public.shift_stock;

-- decrement_stock needed direct update rights, so it can no longer work for staff.
-- place_order does its own deduction inside the transaction.
revoke execute on function public.decrement_stock(uuid, integer) from authenticated;
