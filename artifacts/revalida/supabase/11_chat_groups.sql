-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 11 — Chat Groups
-- Run manually in the Supabase SQL Editor.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Groups table
create table if not exists public.chat_groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_by  uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);

-- 2. Members table
create table if not exists public.chat_group_members (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.chat_groups(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (group_id, user_id)
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────
create index if not exists idx_chat_group_members_group_id on public.chat_group_members(group_id);
create index if not exists idx_chat_group_members_user_id  on public.chat_group_members(user_id);

-- ─── RLS ──────────────────────────────────────────────────────────────────────
alter table public.chat_groups        enable row level security;
alter table public.chat_group_members enable row level security;

-- chat_groups: authenticated users can read groups they belong to
create policy "member can read own groups"
  on public.chat_groups for select
  using (
    exists (
      select 1 from public.chat_group_members
      where group_id = chat_groups.id
        and user_id  = auth.uid()
    )
  );

-- chat_groups: authenticated users can create a group
create policy "authenticated can create group"
  on public.chat_groups for insert
  with check (auth.uid() = created_by);

-- chat_group_members: member can read all memberships of their groups
create policy "member can read group members"
  on public.chat_group_members for select
  using (
    exists (
      select 1 from public.chat_group_members m2
      where m2.group_id = chat_group_members.group_id
        and m2.user_id  = auth.uid()
    )
  );

-- chat_group_members: group creator (or member) can add members in same transaction
create policy "authenticated can insert membership"
  on public.chat_group_members for insert
  with check (auth.uid() is not null);

-- chat_messages already has RLS; no new changes needed — groups use the same
-- table with room_type = 'group', room_id = group UUID.
