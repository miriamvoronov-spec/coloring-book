-- Daily usage counter for the "ai" Edge Function (OpenAI through the server).
-- Run once in Supabase: SQL Editor → New query → paste → Run. Safe to run again.
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default current_date,
  images int not null default 0,
  texts int not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;
-- Each person may read only her own counter; only the server writes.
drop policy if exists "ai_usage own" on public.ai_usage;
create policy "ai_usage own" on public.ai_usage for select using (auth.uid() = user_id);
grant select on public.ai_usage to authenticated;
grant all on public.ai_usage to service_role;

-- Add one to today's counter and return the new value (called by the server only).
create or replace function public.ai_count(p_user uuid, p_kind text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.ai_usage (user_id, day) values (p_user, current_date) on conflict do nothing;
  if p_kind = 'images' then
    update public.ai_usage set images = images + 1 where user_id = p_user and day = current_date returning images into n;
  else
    update public.ai_usage set texts = texts + 1 where user_id = p_user and day = current_date returning texts into n;
  end if;
  return n;
end $$;
revoke all on function public.ai_count(uuid, text) from public, anon, authenticated;
grant execute on function public.ai_count(uuid, text) to service_role;

-- The same counter for the Cloudflare Worker, which calls it with the person's own session.
create or replace function public.ai_count_me(p_kind text) returns int
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  return public.ai_count(auth.uid(), case when p_kind = 'images' then 'images' else 'texts' end);
end $$;
revoke all on function public.ai_count_me(text) from public, anon;
grant execute on function public.ai_count_me(text) to authenticated;
