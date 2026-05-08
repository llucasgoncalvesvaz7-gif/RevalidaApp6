-- ============================================================
-- 10_chat_global.sql
-- Chat messages table with RLS and Realtime enabled
-- ============================================================

create table if not exists public.chat_messages (
  id              uuid        primary key default gen_random_uuid(),
  user_id         uuid        not null references auth.users(id) on delete cascade,
  room_type       text        not null,
  room_id         text        not null,
  message         text        not null,
  sender_name     text        not null default '',
  sender_avatar_url text      null,
  created_at      timestamptz not null default now()
);

-- Indexes
create index if not exists chat_messages_created_at_idx
  on public.chat_messages (created_at);

create index if not exists chat_messages_room_idx
  on public.chat_messages (room_type, room_id);

-- RLS
alter table public.chat_messages enable row level security;

create policy "authenticated users can read chat messages"
  on public.chat_messages
  for select
  to authenticated
  using (true);

create policy "authenticated users can insert own chat messages"
  on public.chat_messages
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- Enable Realtime
alter publication supabase_realtime add table public.chat_messages;
