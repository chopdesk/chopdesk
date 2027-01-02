-- 0029: messages for the Home strip. Added from the Supabase dashboard only.
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  message text not null check (char_length(message) between 1 and 80),
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
create policy "signed in users read announcements" on public.announcements
  for select to authenticated using (true);
grant select on public.announcements to authenticated;
