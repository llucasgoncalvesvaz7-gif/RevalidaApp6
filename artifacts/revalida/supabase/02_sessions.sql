-- ============================================================================
-- Revalida — Etapa 2: sessions (estações de treinamento)
-- Cole no Supabase SQL Editor e rode.
-- Se a tabela já existe com colunas diferentes, veja os ALTER TABLE no final.
-- ============================================================================

-- 1) TABELA sessions ---------------------------------------------------------
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  parceiro_nome text not null,
  checklist_nome text not null,
  area text,
  papel text not null check (papel in ('medico', 'paciente')),
  nota numeric(5,2) not null default 0,
  ended_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 2) RLS ---------------------------------------------------------------------
alter table public.sessions enable row level security;

-- Cada usuário lê apenas suas próprias sessões.
drop policy if exists "sessions_select_own" on public.sessions;
create policy "sessions_select_own" on public.sessions
  for select using (auth.uid() = user_id);

-- Cada usuário insere apenas em seu próprio user_id.
drop policy if exists "sessions_insert_own" on public.sessions;
create policy "sessions_insert_own" on public.sessions
  for insert with check (auth.uid() = user_id);

-- Upsert (necessário para a lógica de insert-or-replace).
drop policy if exists "sessions_update_own" on public.sessions;
create policy "sessions_update_own" on public.sessions
  for update using (auth.uid() = user_id);

-- 3) Índice de performance ---------------------------------------------------
create index if not exists sessions_user_ended_at_idx
  on public.sessions (user_id, ended_at desc);

-- ============================================================================
-- SE A TABELA JÁ EXISTIA sem a coluna ended_at, rode apenas este bloco:
-- ============================================================================
-- alter table public.sessions
--   add column if not exists ended_at timestamptz not null default now();
-- ============================================================================
