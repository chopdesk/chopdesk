-- 0013: staff can delete only the expenses they added
--
-- RUN ONLY AFTER the Expenses page from commit bb43fff is live on Vercel.
-- Until then the old page shows a delete button on every row, and the
-- database would refuse the ones that belong to someone else.
--
-- Before: any member could delete any expense while the shift was open.
-- After: a member can delete only their own expenses. Owners can delete any.
-- Deleting is still only allowed while the shift is open.

drop policy if exists "members delete expenses while open" on public.expenses;

create policy "members delete own expenses while open" on public.expenses
  for delete to authenticated
  using (
    public.is_org_member(org_id)
    and public.shift_is_open(shift_id)
    and (staff_id = (select auth.uid()) or public.is_org_owner(org_id))
  );