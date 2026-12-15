-- FIBRALTEX — detalhes ampliados da Ordem de Produção (OP)
-- Rode este arquivo no SQL Editor do seu projeto Supabase (ou via Supabase CLI),
-- depois do 001_schema.sql, 002_subscriptions.sql e 003_branches.sql.
--
-- Adiciona a coluna details (jsonb) em production_orders para guardar os
-- campos ampliados do cadastro da OP sem criar dezenas de colunas:
-- identificação (tipo de produção, responsável), produto e grade
-- (SKU, descrição, coleção, grade de tamanhos/cores, ficha técnica),
-- materiais (tecidos, aviamentos, status de suprimentos) e execução
-- (roteiro de etapas, facção/setor, custos, quantidades, observações).
-- OPs antigas ficam com '{}' e abrem normalmente no formulário.
--
-- Idempotente: pode rodar mais de uma vez sem erro.
-- Segurança: a tabela já tem RLS com policies por auth.uid(); a coluna nova
-- herda as mesmas policies. A API valida que details é um objeto JSON
-- com tamanho limitado antes de gravar.

alter table public.production_orders
  add column if not exists details jsonb not null default '{}'::jsonb;
