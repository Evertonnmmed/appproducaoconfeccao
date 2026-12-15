export interface CompanyInfo {
  id: number;
  name: string;
  cnpj: string;
  address: string;
  phone: string;
  email: string;
  logo: string;
}

export interface UserProfile {
  id: number;
  name: string;
  email: string;
  role: string;
  photo?: string;
}

export interface Branch {
  id: number;
  name: string;
  logo_url?: string;
  address?: string;
  manager?: string;
}

export interface Supply {
  id: number;
  name: string;
  quantity: number;
  unit: string;
  min_stock: number;
  initial_quantity: number;
}

// Resumo de uma OP vinculada ao produto (GET /api/products).
export interface ProductOrderSummary {
  id: number;
  code?: string;
  status: string;
  quantity: number;
  delivery_date?: string;
}

export interface Product {
  id: number;
  code: string;
  name: string;
  description: string;
  unit_cost: number;
  color?: string;
  photo?: string;
  // OPs vinculadas (só na listagem de produtos).
  orders_count?: number;
  orders?: ProductOrderSummary[];
}

export interface Operation {
  id: number;
  code: string;
  description: string;
  status: string;
}

export interface TeamMember {
  id: number;
  name: string;
  role: string;
  avatar?: string;
}

// Linha de grade (tamanho ou cor/estampa) e de aviamento da OP.
export interface OrderGradeRow {
  label: string;
  quantity: number;
}

export interface OrderFabric {
  code?: string;
  color?: string;
  lot?: string;
  consumption?: string;
}

// Campos ampliados da OP, gravados na coluna details (jsonb, migration 004).
// Todos opcionais: OPs antigas têm details vazio e abrem normalmente.
export interface OrderDetails {
  production_type?: string;
  responsible?: string;
  // Colaborador cadastrado (team) escolhido como responsável; o nome em
  // `responsible` continua sendo a fonte de exibição.
  responsible_id?: number | null;
  sku?: string;
  product_description?: string;
  collection?: string;
  size_grade?: OrderGradeRow[];
  color_grade?: OrderGradeRow[];
  tech_sheet?: string;
  main_fabric?: OrderFabric;
  secondary_fabric?: OrderFabric;
  trims?: OrderGradeRow[];
  supplies_status?: string;
  steps?: string[];
  workshop?: string;
  estimated_cost?: number | null;
  actual_cost?: number | null;
  produced_quantity?: number | null;
  approved_quantity?: number | null;
  waste_quantity?: number | null;
  notes?: string;
}

export interface ProductionOrder {
  id: number;
  code: string;
  product_id: number;
  product_name?: string;
  product_code?: string;
  quantity: number;
  entry_date: string;
  delivery_date: string;
  // Novas: Normal/Urgente/Reposição. Legadas: Baixa/Média/Alta.
  priority: string;
  // Novos: Rascunho/Aberta/Em Costura/Acabamento/Finalizada/Cancelada.
  // Legados: Planejado/Em Produção/Finalizado e 'Em Corte' (etapa removida).
  status: string;
  filial?: string;
  branch_id?: number | null;
  branch_name?: string;
  details?: OrderDetails | null;
}

export interface ProductionLog {
  id: number;
  order_id: number;
  order_code?: string;
  product_name?: string;
  operator_id: number;
  operator_name?: string;
  operation_id: number;
  operation_name?: string;
  start_time: string;
  end_time?: string;
  status: string;
  filial?: string;
}

export interface DashboardData {
  activeOrders: number;
  lowStockAlerts: number;
  totalProduced: number;
  efficiency: number;
}
