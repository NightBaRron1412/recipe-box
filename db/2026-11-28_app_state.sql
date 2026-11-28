-- Applied 2026-11-28. Additive: per-key JSON state (meal plan, shopping list,
-- pantry, cooking history) synced across the owner's devices.
create table if not exists public.app_state (
  key text primary key check (key in ('plan','shopping','pantry','staples','history')),
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_state enable row level security;
-- No policies on purpose: only the service role (behind the edit key) can read or write.
revoke all on public.app_state from anon, authenticated;
