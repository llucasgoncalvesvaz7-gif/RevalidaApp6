-- ============================================================================
-- Revalida — Etapa 6: Ranking real (views + trigger de XP)
-- ============================================================================

-- 0) Garantir que a coluna ended_at existe na tabela sessions
--    (pode não existir se a tabela foi criada antes desta coluna ser adicionada)
alter table public.sessions
  add column if not exists ended_at timestamptz not null default now();

-- 1) Abrir sessions SELECT para todos usuários autenticados
--    (necessário para as views de ranking cruzarem dados de múltiplos usuários)
drop policy if exists "sessions_select_own"  on public.sessions;
drop policy if exists "sessions_select_auth" on public.sessions;
create policy "sessions_select_auth"
  on public.sessions
  for select
  using (auth.uid() is not null);

-- 2) Função + trigger para manter profiles.xp_total atualizado após inserção/update de sessão
--    Fórmula: 25 XP base por estação + round(nota * 5) XP pelo desempenho (nota 0-10)
create or replace function public.update_profile_xp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update profiles
  set xp_total = (
    select coalesce(sum(25 + round(nota * 5)::integer), 0)
    from sessions
    where user_id = new.user_id
  )
  where id = new.user_id;
  return new;
end;
$$;

drop trigger if exists sessions_update_xp on public.sessions;
create trigger sessions_update_xp
  after insert or update on public.sessions
  for each row execute function public.update_profile_xp();

-- 3) Backfill: recalcular xp_total para sessões já existentes
update profiles p
set xp_total = (
  select coalesce(sum(25 + round(s.nota * 5)::integer), 0)
  from sessions s
  where s.user_id = p.id
);

-- 4) View: ranking global por XP total
create or replace view public.ranking_global as
select
  p.id,
  p.name,
  p.xp_total,
  p.nivel,
  count(s.id)::integer as total_estacoes
from profiles p
left join sessions s on s.user_id = p.id
group by p.id, p.name, p.xp_total, p.nivel
having p.xp_total > 0 or count(s.id) > 0
order by p.xp_total desc;

-- 5) View: ranking por área (média de nota por área, escala 0-10)
create or replace view public.ranking_by_area as
select
  p.id,
  p.name,
  p.nivel,
  s.area,
  count(s.id)::integer        as total_estacoes,
  round(avg(s.nota)::numeric, 1)::float as media_nota
from profiles p
join sessions s on s.user_id = p.id
where s.area is not null
group by p.id, p.name, p.nivel, s.area
order by media_nota desc;

-- 6) View: ranking da semana (últimos 7 dias)
create or replace view public.ranking_semana as
select
  p.id,
  p.name,
  p.nivel,
  count(s.id)::integer as estacoes_semana
from profiles p
join sessions s on s.user_id = p.id
where coalesce(s.ended_at, s.created_at) >= (now() - interval '7 days')
group by p.id, p.name, p.nivel
order by estacoes_semana desc;
