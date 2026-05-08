-- Tabela de resumos teóricos
create table if not exists public.resumos (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  titulo     text not null default '',
  area       text not null default '',
  subarea    text not null default '',
  blocks     jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists resumos_user_id_idx on public.resumos (user_id);
create index if not exists resumos_area_idx   on public.resumos (area);

-- Row Level Security
alter table public.resumos enable row level security;

-- Leitura: qualquer usuário autenticado pode ler todos os resumos
create policy "resumos: authenticated users can read"
  on public.resumos
  for select
  using (auth.uid() is not null);

-- Escrita: somente o dono pode criar, editar e excluir
create policy "resumos: owner can insert"
  on public.resumos
  for insert
  with check (auth.uid() = user_id);

create policy "resumos: owner can update"
  on public.resumos
  for update
  using  (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "resumos: owner can delete"
  on public.resumos
  for delete
  using (auth.uid() = user_id);

-- Trigger para updated_at automático (reutiliza a função criada nas migrações anteriores)
create trigger resumos_updated_at
  before update on public.resumos
  for each row execute function public.set_updated_at();
