-- Tabela de notas pessoais por usuário
create table if not exists public.notes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  title      text not null default '',
  content    text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Índice para buscas por usuário
create index if not exists notes_user_id_idx on public.notes (user_id);

-- Row Level Security
alter table public.notes enable row level security;

-- Policy: usuário acessa somente as próprias notas
create policy "notes: owner full access"
  on public.notes
  for all
  using  (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Trigger para atualizar updated_at automaticamente
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger notes_updated_at
  before update on public.notes
  for each row execute function public.set_updated_at();
