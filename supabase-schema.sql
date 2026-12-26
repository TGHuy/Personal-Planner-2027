-- ============================================================================
-- 2027 Personal Planner — Single-User Cloud Sync Schema (Supabase Postgres)
-- Paste this entire file into Supabase Dashboard -> SQL Editor -> Run.
-- ============================================================================

create table if not exists public.planner_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

-- Enable Row-Level Security (required for safe frontend anon key usage)
alter table public.planner_state enable row level security;

-- Explicit table permissions: allow signed-in users (filtered by RLS below), block anon
revoke all on table public.planner_state from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.planner_state to authenticated;

-- Drop existing policies if re-running this script
drop policy if exists "planner_state_select_own" on public.planner_state;
drop policy if exists "planner_state_insert_own" on public.planner_state;
drop policy if exists "planner_state_update_own" on public.planner_state;
drop policy if exists "planner_state_delete_own" on public.planner_state;

-- Strict single-user RLS: each signed-in user can ONLY access their own row
create policy "planner_state_select_own"
  on public.planner_state
  for select
  using (auth.uid() = user_id);

create policy "planner_state_insert_own"
  on public.planner_state
  for insert
  with check (auth.uid() = user_id);

create policy "planner_state_update_own"
  on public.planner_state
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "planner_state_delete_own"
  on public.planner_state
  for delete
  using (auth.uid() = user_id);
