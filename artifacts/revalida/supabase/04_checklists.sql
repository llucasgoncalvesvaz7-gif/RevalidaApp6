-- Tabela de checklists de estações OSCE
create table if not exists public.checklists (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  title            text not null default '',
  grande_area      text not null default '',
  subarea          text not null default '',
  cenario_atuacao  text not null default '',
  descricao_caso   text not null default '',
  tarefas          text not null default '',
  impressos        jsonb not null default '[]'::jsonb,
  roteiro_paciente text not null default '',
  pep_blocks       jsonb not null default '[]'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists checklists_user_id_idx on public.checklists (user_id);

-- Row Level Security
alter table public.checklists enable row level security;

-- Leitura: qualquer usuário autenticado pode ver todos os checklists (para uso no treino)
create policy "checklists: authenticated users can read"
  on public.checklists
  for select
  using (auth.uid() is not null);

-- Escrita: somente o dono pode criar, editar e excluir
create policy "checklists: owner can insert"
  on public.checklists
  for insert
  with check (auth.uid() = user_id);

create policy "checklists: owner can update"
  on public.checklists
  for update
  using  (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "checklists: owner can delete"
  on public.checklists
  for delete
  using (auth.uid() = user_id);

-- Trigger para updated_at automático
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger checklists_updated_at
  before update on public.checklists
  for each row execute function public.set_updated_at();
