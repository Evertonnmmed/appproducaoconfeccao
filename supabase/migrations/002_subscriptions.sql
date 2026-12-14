-- FIBRALTEX — assinaturas (base do paywall, agnóstica de provedor)
-- Rode este arquivo no SQL Editor do seu projeto Supabase (ou via Supabase CLI),
-- depois do 001_schema.sql.
--
-- Uma assinatura por usuário. Todo cadastro novo ganha 7 dias de teste
-- (status 'trial'); quando o provedor de pagamento (Hotmart, Stripe etc.)
-- confirmar a assinatura, um webhook no servidor atualiza status/plano/
-- current_period_end usando a service role.
--
-- Segurança: RLS habilitado com policy de SELECT apenas — o usuário lê a
-- própria assinatura, mas ninguém escreve via anon key. Toda escrita é
-- feita pelas Vercel Functions com a service role (que ignora o RLS) e
-- filtrando por user_id do token validado.

create table if not exists public.subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  status text not null default 'trial'
    check (status in ('trial', 'active', 'past_due', 'canceled', 'expired')),
  plan text not null default 'mensal',
  provider text,
  provider_customer_id text,
  provider_subscription_id text,
  current_period_end timestamptz,
  trial_ends_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Row Level Security ---------------------------------------------------------
alter table public.subscriptions enable row level security;

-- Policy: o usuário só LÊ a própria assinatura. Sem policies de
-- insert/update/delete de propósito: escrita só via service role.
drop policy if exists subscriptions_select_own on public.subscriptions;
create policy subscriptions_select_own on public.subscriptions
  for select using (auth.uid() = user_id);
