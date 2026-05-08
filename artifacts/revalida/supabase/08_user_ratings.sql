-- ─────────────────────────────────────────────────────────────────────────────
-- 08_user_ratings.sql
-- Tabela de avaliações por sessão + colunas denormalizadas em profiles.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Tabela principal de avaliações ─────────────────────────────────────────

create table if not exists public.session_ratings (
  id         uuid        primary key default gen_random_uuid(),
  session_id text        not null,
  rater_id   uuid        not null references auth.users(id) on delete cascade,
  rated_id   uuid        not null references auth.users(id) on delete cascade,
  rating     smallint    not null check (rating >= 0 and rating <= 5),
  created_at timestamptz not null default now(),

  -- Cada avaliador pode avaliar uma única vez por sessão
  unique (session_id, rater_id)
);

-- 2. Row Level Security ───────────────────────────────────────────────────────

alter table public.session_ratings enable row level security;

-- Usuários autenticados podem inserir/atualizar suas próprias avaliações
create policy "session_ratings_insert_own"
  on public.session_ratings
  for insert
  with check (auth.uid() = rater_id);

create policy "session_ratings_update_own"
  on public.session_ratings
  for update
  using (auth.uid() = rater_id);

-- Qualquer usuário autenticado pode ler todas as avaliações (para calcular médias)
create policy "session_ratings_select_all"
  on public.session_ratings
  for select
  using (auth.role() = 'authenticated');

-- 3. Índices úteis ─────────────────────────────────────────────────────────────

create index if not exists idx_session_ratings_rated_id  on public.session_ratings(rated_id);
create index if not exists idx_session_ratings_rater_id  on public.session_ratings(rater_id);
create index if not exists idx_session_ratings_session_id on public.session_ratings(session_id);

-- 4. Colunas denormalizadas em profiles ──────────────────────────────────────
-- avg_rating e rating_count são atualizados pelo cliente após cada avaliação
-- (ver ratingService.ts → submitRating).

alter table public.profiles
  add column if not exists avg_rating    numeric(3, 2) default null,
  add column if not exists rating_count  integer       not null default 0;
