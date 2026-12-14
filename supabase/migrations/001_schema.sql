-- FIBRALTEX — schema multiusuário (Supabase Postgres)
-- Rode este arquivo no SQL Editor do seu projeto Supabase (ou via Supabase CLI).
--
-- Cada linha pertence a um usuário (user_id = auth.users.id).
-- RLS habilitado com policies por auth.uid(): mesmo que alguém use a
-- anon key direto no PostgREST, só enxerga os próprios dados.
-- As Vercel Functions usam a service role e filtram por user_id do token.

create extension if not exists pgcrypto;

-- Empresa do usuário -------------------------------------------------------
create table if not exists public.company_info (
  id bigint generated always as identity primary key,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  name text,
  cnpj text,
  address text,
  phone text,
  email text,
  logo text,
  created_at timestamptz not null default now()
);

-- Perfil do usuário --------------------------------------------------------
create table if not exists public.user_profile (
  id bigint generated always as identity primary key,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  name text,
  email text,
  role text,
  photo text,
  created_at timestamptz not null default now()
);

-- Estoque de insumos -------------------------------------------------------
create table if not exists public.supplies (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  quantity numeric not null default 0,
  unit text not null default 'peças',
  min_stock numeric not null default 0,
  initial_quantity numeric not null default 0,
  created_at timestamptz not null default now()
);

-- Produtos -----------------------------------------------------------------
create table if not exists public.products (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  code text,
  name text not null,
  description text,
  unit_cost numeric not null default 0,
  color text,
  photo text,
  created_at timestamptz not null default now()
);

-- Operações (cadastro de OPs) ----------------------------------------------
create table if not exists public.operations (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  code text,
  description text not null,
  status text not null default 'Aguardando',
  created_at timestamptz not null default now()
);

-- Equipe -------------------------------------------------------------------
create table if not exists public.team (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  role text not null,
  avatar text,
  created_at timestamptz not null default now()
);

-- Ordens de produção --------------------------------------------------------
create table if not exists public.production_orders (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  code text,
  product_id bigint references public.products (id) on delete cascade,
  quantity integer not null,
  entry_date date,
  delivery_date date,
  priority text not null default 'Média',
  status text not null default 'Planejado',
  filial text,
  created_at timestamptz not null default now()
);

-- Apontamentos de produção --------------------------------------------------
create table if not exists public.production_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  order_id bigint references public.production_orders (id) on delete cascade,
  operator_id bigint references public.team (id) on delete cascade,
  operation_id bigint references public.operations (id) on delete cascade,
  start_time timestamptz,
  end_time timestamptz,
  status text not null default 'Aguardando',
  created_at timestamptz not null default now()
);

-- Índices por usuário (consultas da API sempre filtram por user_id) ---------
create index if not exists idx_supplies_user on public.supplies (user_id);
create index if not exists idx_products_user on public.products (user_id);
create index if not exists idx_operations_user on public.operations (user_id);
create index if not exists idx_team_user on public.team (user_id);
create index if not exists idx_orders_user on public.production_orders (user_id);
create index if not exists idx_orders_user_status on public.production_orders (user_id, status);
create index if not exists idx_logs_user on public.production_logs (user_id);

-- Row Level Security ---------------------------------------------------------
alter table public.company_info enable row level security;
alter table public.user_profile enable row level security;
alter table public.supplies enable row level security;
alter table public.products enable row level security;
alter table public.operations enable row level security;
alter table public.team enable row level security;
alter table public.production_orders enable row level security;
alter table public.production_logs enable row level security;

-- Policies: cada usuário só acessa as próprias linhas.
do $$
declare
  t text;
begin
  foreach t in array array[
    'company_info', 'user_profile', 'supplies', 'products',
    'operations', 'team', 'production_orders', 'production_logs'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', t || '_select_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_own', t);

    execute format(
      'create policy %I on public.%I for select using (auth.uid() = user_id)',
      t || '_select_own', t
    );
    execute format(
      'create policy %I on public.%I for insert with check (auth.uid() = user_id)',
      t || '_insert_own', t
    );
    execute format(
      'create policy %I on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id)',
      t || '_update_own', t
    );
    execute format(
      'create policy %I on public.%I for delete using (auth.uid() = user_id)',
      t || '_delete_own', t
    );
  end loop;
end $$;
