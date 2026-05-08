-- ============================================================================
-- Revalida — Etapa 7: multiplayer_sessions (sessões resilientes)
-- Persiste estado completo de cada sessão multiplayer para:
--   • Recuperação automática após refresh/desconexão
--   • Heartbeat e detecção de abandono
--   • Histórico e observabilidade
-- Cole no Supabase SQL Editor e rode.
-- ============================================================================

-- 1) TABELA multiplayer_sessions ----------------------------------------------

create table if not exists public.multiplayer_sessions (
  id               uuid    primary key default gen_random_uuid(),
  session_code     text    not null unique,

  status           text    not null default 'waiting_roles'
    check (status in (
      'waiting_roles',
      'configuring_station',
      'waiting_start',
      'running',
      'paused_disconnect',
      'finished',
      'abandoned'
    )),

  host_user_id     uuid    not null references auth.users(id) on delete cascade,
  guest_user_id    uuid    references auth.users(id) on delete set null,

  host_role        text    check (host_role in ('medico', 'paciente')),
  guest_role       text    check (guest_role in ('medico', 'paciente')),

  specialty        text,
  checklist_id     text,
  checklist_title  text,
  duration_minutes integer,

  started_at       timestamptz,
  ended_at         timestamptz,

  current_phase    text    not null default 'waiting_roles',
  timer_started_at timestamptz,
  timer_remaining_seconds integer,

  host_connected   boolean not null default true,
  guest_connected  boolean not null default true,

  last_event       jsonb,

  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- 2) RLS ---------------------------------------------------------------------

alter table public.multiplayer_sessions enable row level security;

-- Ambos os participantes podem ver sua sessão
drop policy if exists "mp_sessions_select" on public.multiplayer_sessions;
create policy "mp_sessions_select" on public.multiplayer_sessions
  for select using (
    auth.uid() = host_user_id or auth.uid() = guest_user_id
  );

-- Ambos podem inserir (host cria, guest pode tentar via ON CONFLICT)
drop policy if exists "mp_sessions_insert" on public.multiplayer_sessions;
create policy "mp_sessions_insert" on public.multiplayer_sessions
  for insert with check (
    auth.uid() = host_user_id or auth.uid() = guest_user_id
  );

-- Ambos podem atualizar (heartbeat, fase, encerramento)
drop policy if exists "mp_sessions_update" on public.multiplayer_sessions;
create policy "mp_sessions_update" on public.multiplayer_sessions
  for update using (
    auth.uid() = host_user_id or auth.uid() = guest_user_id
  );

-- 3) Trigger updated_at ------------------------------------------------------

drop trigger if exists mp_sessions_set_updated_at on public.multiplayer_sessions;
create trigger mp_sessions_set_updated_at
  before update on public.multiplayer_sessions
  for each row execute function public.set_updated_at();

-- 4) Índices -----------------------------------------------------------------

create index if not exists mp_sessions_host_status_idx
  on public.multiplayer_sessions (host_user_id, status, updated_at desc);

create index if not exists mp_sessions_guest_status_idx
  on public.multiplayer_sessions (guest_user_id, status, updated_at desc);

create index if not exists mp_sessions_code_idx
  on public.multiplayer_sessions (session_code);

-- ============================================================================
