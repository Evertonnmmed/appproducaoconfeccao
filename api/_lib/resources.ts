import type { CollectionConfig } from './crud.js';

// Definição dos recursos da API: tabela + campos permitidos (whitelist).
// Espelha as colunas do antigo server.ts (SQLite), agora no Postgres.

// Status novos do cadastro ampliado da OP + legados ('Planejado',
// 'Em Produção', 'Finalizado' e 'Em Corte' — etapa de corte removida do
// app, mas o valor segue aceito para OPs antigas abrirem/salvarem).
export const ORDER_STATUSES = [
  'Rascunho',
  'Aberta',
  'Em Costura',
  'Acabamento',
  'Finalizada',
  'Cancelada',
  'Em Corte',
  'Planejado',
  'Em Produção',
  'Finalizado',
];
export const LOG_STATUSES = ['Aguardando', 'Em Produção', 'Finalizado'];
// Prioridades novas + legadas (Baixa/Média/Alta) de OPs antigas.
export const PRIORITIES = ['Normal', 'Urgente', 'Reposição', 'Baixa', 'Média', 'Alta'];

export const suppliesConfig: CollectionConfig = {
  table: 'supplies',
  createFields: {
    name: { type: 'string', required: true, maxLength: 200 },
    quantity: { type: 'number', min: 0, max: 1_000_000_000, default: 0 },
    unit: { type: 'string', maxLength: 50, default: 'peças' },
    min_stock: { type: 'number', min: 0, max: 1_000_000_000, default: 0 },
    initial_quantity: { type: 'number', min: 0, max: 1_000_000_000, default: 0 },
  },
  updateFields: {
    name: { type: 'string', maxLength: 200 },
    quantity: { type: 'number', min: 0, max: 1_000_000_000 },
    unit: { type: 'string', maxLength: 50 },
    min_stock: { type: 'number', min: 0, max: 1_000_000_000 },
    initial_quantity: { type: 'number', min: 0, max: 1_000_000_000 },
  },
};

export const productsConfig: CollectionConfig = {
  table: 'products',
  // Traz as OPs vinculadas (production_orders.product_id) para a tela de
  // Produtos mostrar quantas/quais OPs cada produto tem. As OPs embutidas
  // são as do próprio produto, que já é filtrado por user_id na listagem.
  listSelect: '*, orders:production_orders(id, code, status, quantity, delivery_date)',
  mapRow: (row) => {
    const { orders, ...rest } = row;
    const linked = Array.isArray(orders) ? orders : [];
    return {
      ...rest,
      orders_count: linked.length,
      orders: linked,
    };
  },
  createFields: {
    code: { type: 'string', maxLength: 100 },
    name: { type: 'string', required: true, maxLength: 200 },
    description: { type: 'string', maxLength: 2000 },
    unit_cost: { type: 'number', min: 0, max: 1_000_000_000, default: 0 },
    color: { type: 'string', maxLength: 50 },
    photo: { type: 'image' },
  },
};

export const teamConfig: CollectionConfig = {
  table: 'team',
  createFields: {
    name: { type: 'string', required: true, maxLength: 200 },
    role: { type: 'string', required: true, maxLength: 100 },
    avatar: { type: 'image' },
  },
};

export const operationsConfig: CollectionConfig = {
  table: 'operations',
  createFields: {
    code: { type: 'string', maxLength: 100 },
    description: { type: 'string', required: true, maxLength: 500 },
    status: { type: 'string', maxLength: 50, default: 'Aguardando' },
  },
};

export const branchesConfig: CollectionConfig = {
  table: 'branches',
  createFields: {
    name: { type: 'string', required: true, maxLength: 200 },
    logo_url: { type: 'image' },
    address: { type: 'string', maxLength: 500 },
    manager: { type: 'string', maxLength: 200 },
  },
};

export const ordersConfig: CollectionConfig = {
  table: 'production_orders',
  references: { product_id: 'products', branch_id: 'branches' },
  listSelect: '*, product:products(name, code), branch:branches(name)',
  mapRow: (row) => {
    const { product, branch, ...rest } = row;
    return {
      ...rest,
      product_name: product?.name ?? null,
      product_code: product?.code ?? null,
      branch_name: branch?.name ?? null,
    };
  },
  createFields: {
    code: { type: 'string', maxLength: 100 },
    product_id: { type: 'integer', required: true, min: 1 },
    quantity: { type: 'integer', required: true, min: 1, max: 1_000_000 },
    entry_date: { type: 'date' },
    delivery_date: { type: 'date' },
    priority: { type: 'string', enum: PRIORITIES, default: 'Normal' },
    status: { type: 'string', enum: ORDER_STATUSES, default: 'Aberta' },
    filial: { type: 'string', maxLength: 100 },
    branch_id: { type: 'integer', min: 1 },
    // Campos ampliados da OP (migration 004): objeto JSON com limite de 64 KB.
    details: { type: 'json', default: {} },
  },
  updateFields: {
    code: { type: 'string', maxLength: 100 },
    product_id: { type: 'integer', min: 1 },
    quantity: { type: 'integer', min: 1, max: 1_000_000 },
    entry_date: { type: 'date' },
    delivery_date: { type: 'date' },
    priority: { type: 'string', enum: PRIORITIES },
    status: { type: 'string', enum: ORDER_STATUSES },
    filial: { type: 'string', maxLength: 100 },
    branch_id: { type: 'integer', min: 1 },
    details: { type: 'json' },
  },
};

export const productionLogsConfig: CollectionConfig = {
  table: 'production_logs',
  references: {
    order_id: 'production_orders',
    operator_id: 'team',
    operation_id: 'operations',
  },
  listSelect:
    '*, order:production_orders(code, filial, product:products(name)), operator:team(name), operation:operations(description)',
  mapRow: (row) => {
    const { order, operator, operation, ...rest } = row;
    return {
      ...rest,
      order_code: order?.code ?? null,
      filial: order?.filial ?? null,
      product_name: order?.product?.name ?? null,
      operator_name: operator?.name ?? null,
      operation_name: operation?.description ?? null,
    };
  },
  createFields: {
    order_id: { type: 'integer', required: true, min: 1 },
    operator_id: { type: 'integer', required: true, min: 1 },
    operation_id: { type: 'integer', required: true, min: 1 },
  },
  updateFields: {
    order_id: { type: 'integer', min: 1 },
    operator_id: { type: 'integer', min: 1 },
    operation_id: { type: 'integer', min: 1 },
    status: { type: 'string', enum: LOG_STATUSES },
    start_time: { type: 'datetime' },
    end_time: { type: 'datetime' },
  },
};
