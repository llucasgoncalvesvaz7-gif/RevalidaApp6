-- ─────────────────────────────────────────────────────────────────────────────
-- 09_admin_user_management.sql
-- Suspensão de usuários + advertências + policies de acesso admin.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Campos de suspensão em profiles ─────────────────────────────────────────
alter table public.profiles
  add column if not exists is_suspended      boolean     not null default false,
  add column if not exists suspended_until   timestamptz default null,
  add column if not exists suspension_reason text        default null;

-- 2. Tabela de advertências ───────────────────────────────────────────────────
create table if not exists public.user_warnings (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users(id) on delete cascade,
  admin_id   uuid        not null references auth.users(id),
  reason     text        not null,
  created_at timestamptz not null default now()
);

alter table public.user_warnings enable row level security;

-- Admin pode ler todas as advertências
create policy "user_warnings_admin_select"
  on public.user_warnings
  for select
  using (
    exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

-- Admin pode inserir advertências
create policy "user_warnings_admin_insert"
  on public.user_warnings
  for insert
  with check (
    auth.uid() = admin_id
    and exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

-- 3. Admin pode atualizar qualquer perfil ─────────────────────────────────────
-- (a policy original profiles_update_own continua — as policies são OR'd)
create policy "profiles_admin_update_any"
  on public.profiles
  for update
  using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)
  )
  with check (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)
  );

-- 4. Admin pode ler todas as sessões ──────────────────────────────────────────
-- (a policy original sessions_select_own continua — OR'd)
create policy "sessions_admin_select_all"
  on public.sessions
  for select
  using (
    exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

-- 5. Admin pode deletar sessões de qualquer usuário (para resetar métricas) ──
create policy "sessions_admin_delete_any"
  on public.sessions
  for delete
  using (
    exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

-- 6. Admin pode deletar avaliações de qualquer usuário (para resetar métricas)
create policy "session_ratings_admin_delete"
  on public.session_ratings
  for delete
  using (
    exists (select 1 from public.profiles where id = auth.uid() and is_admin = true)
  );

-- 7. Índice para buscas de advertências ───────────────────────────────────────
create index if not exists idx_user_warnings_user_id on public.user_warnings(user_id);
create index if not exists idx_profiles_is_suspended on public.profiles(is_suspended) where is_suspended = true;
