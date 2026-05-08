-- ============================================================================
-- Revalida — Etapa 1: profiles + auto-create trigger + streak fields
-- Cole este SQL no Supabase SQL Editor (https://supabase.com/dashboard) e rode.
-- Pode rodar várias vezes — é idempotente.
-- ============================================================================

-- 1) TABELA profiles ---------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  name text not null,
  display_name text,
  birth_date date,
  country text,
  city_uf text,
  phone text,
  is_admin boolean not null default false,
  xp_total integer not null default 0,
  nivel integer not null default 1,
  streak_atual integer not null default 0,
  last_login_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) RLS ---------------------------------------------------------------------
alter table public.profiles enable row level security;

-- Leitura pública (necessária para rankings exibirem nome/level dos pares).
-- Se quiser restringir mais tarde, troque por: "auth.uid() = id".
drop policy if exists "profiles_select_all" on public.profiles;
create policy "profiles_select_all" on public.profiles
  for select using (true);

-- Cada usuário só pode inserir/atualizar a própria linha.
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

-- 3) TRIGGER para criar profile automaticamente após signup ------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (
    id, email, name, display_name, birth_date, country, city_uf, phone, is_admin
  ) values (
    new.id,
    new.email,
    coalesce(
      nullif(new.raw_user_meta_data->>'name', ''),
      split_part(new.email, '@', 1)
    ),
    nullif(new.raw_user_meta_data->>'display_name', ''),
    nullif(new.raw_user_meta_data->>'birth_date', '')::date,
    nullif(new.raw_user_meta_data->>'country', ''),
    nullif(new.raw_user_meta_data->>'city_uf', ''),
    nullif(new.raw_user_meta_data->>'phone', ''),
    new.email = 'admin@revalida.com'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4) Função utilitária para set updated_at automático ------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ============================================================================
-- DEPOIS DE RODAR ESTE SQL, vá em Authentication → Providers → Email e:
--   • desative "Confirm email" (modo dev) OU
--   • mantenha ativado e oriente os médicos a confirmar pelo e-mail.
-- ============================================================================
