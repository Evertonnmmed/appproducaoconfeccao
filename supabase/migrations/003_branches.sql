-- FIBRALTEX — filiais (portado do appminhaconfeccao)
-- Rode este arquivo no SQL Editor do seu projeto Supabase (ou via Supabase CLI),
-- depois do 001_schema.sql e do 002_subscriptions.sql.
--
-- Cadastro de filiais/unidades da confecção (nome, logo, endereço, gerente).
-- Ordens de produção podem apontar para uma filial (branch_id); o campo
-- texto production_orders.filial é mantido por compatibilidade com os
-- filtros e relatórios existentes.
--
-- Segurança: RLS habilitado com policies por auth.uid(), igual às demais
-- tabelas. As Vercel Functions usam a service role e filtram por user_id
-- do token validado.

create table if not exists public.branches (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  logo_url text,
  address text,
  manager text,
  created_at timestamptz not null default now()
);

alter table public.production_orders
  add column if not exists branch_id bigint
  references public.branches (id) on delete set null;

create index if not exists idx_branches_user on public.branches (user_id);
create index if not exists idx_orders_branch on public.production_orders (branch_id);

alter table public.branches enable row level security;

drop policy if exists branches_select_own on public.branches;
drop policy if exists branches_insert_own on public.branches;
drop policy if exists branches_update_own on public.branches;
drop policy if exists branches_delete_own on public.branches;

create policy branches_select_own on public.branches
  for select using (auth.uid() = user_id);
create policy branches_insert_own on public.branches
  for insert with check (auth.uid() = user_id);
create policy branches_update_own on public.branches
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy branches_delete_own on public.branches
  for delete using (auth.uid() = user_id);
