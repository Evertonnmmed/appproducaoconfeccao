// API consolidada em UMA única Serverless Function (catch-all).
//
// O plano Hobby da Vercel limita o número de Serverless Functions por
// deployment (12), e os 18 arquivos de endpoint estouravam esse limite,
// fazendo o deploy falhar após "Deploying outputs...". Aqui todas as
// rotas /api/* são atendidas por esta function, com roteamento interno
// por método + caminho e comportamento idêntico ao dos endpoints
// individuais: mesmos caminhos, métodos, formatos de resposta, auth por
// Bearer token do Supabase, validação whitelist e isolamento por user_id.

import {
  HttpError,
  readBody,
  readId,
  requireMethod,
  sendJson,
  withErrorHandling,
  type ApiHandler,
  type ApiRequest,
} from './_lib/http.js';
import { getAdminClient, requireUser } from './_lib/supabase.js';
import { pickFields } from './_lib/validate.js';
import { assertReferencesOwned, collectionHandler, itemHandler } from './_lib/crud.js';
import {
  LOG_STATUSES,
  ORDER_STATUSES,
  operationsConfig,
  ordersConfig,
  productionLogsConfig,
  productsConfig,
  suppliesConfig,
  teamConfig,
} from './_lib/resources.js';

// ---------------------------------------------------------------------------
// Handlers que antes eram arquivos próprios em api/
// ---------------------------------------------------------------------------

const dashboardHandler: ApiHandler = withErrorHandling(async (req, res) => {
  requireMethod(req, ['GET']);
  const user = await requireUser(req);
  const supabase = getAdminClient();

  const [active, supplies, finished] = await Promise.all([
    supabase
      .from('production_orders')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .neq('status', 'Finalizado'),
    supabase.from('supplies').select('quantity, min_stock').eq('user_id', user.id),
    supabase
      .from('production_orders')
      .select('quantity')
      .eq('user_id', user.id)
      .eq('status', 'Finalizado'),
  ]);

  if (active.error || supplies.error || finished.error) {
    throw new HttpError(500, 'Erro ao consultar o dashboard.');
  }

  const lowStockAlerts = (supplies.data ?? []).filter(
    (s) => Number(s.quantity) <= Number(s.min_stock),
  ).length;
  const totalProduced = (finished.data ?? []).reduce(
    (sum, o) => sum + Number(o.quantity || 0),
    0,
  );

  sendJson(res, 200, {
    activeOrders: active.count ?? 0,
    lowStockAlerts,
    totalProduced,
    efficiency: 85,
  });
});

// Retorna empresa + perfil do usuário autenticado, criando os registros
// padrão na primeira vez (mesmo comportamento do antigo server.ts).
const settingsHandler: ApiHandler = withErrorHandling(async (req, res) => {
  requireMethod(req, ['GET']);
  const user = await requireUser(req);
  const supabase = getAdminClient();

  const [companyUpsert, profileUpsert] = await Promise.all([
    supabase
      .from('company_info')
      .upsert(
        { user_id: user.id, name: 'Minha Confecção' },
        { onConflict: 'user_id', ignoreDuplicates: true },
      ),
    supabase.from('user_profile').upsert(
      {
        user_id: user.id,
        name: 'Administrador',
        email: user.email,
        role: 'Gerente',
      },
      { onConflict: 'user_id', ignoreDuplicates: true },
    ),
  ]);
  if (companyUpsert.error || profileUpsert.error) {
    throw new HttpError(500, 'Erro ao carregar as configurações.');
  }

  const [company, profile] = await Promise.all([
    supabase.from('company_info').select('*').eq('user_id', user.id).single(),
    supabase.from('user_profile').select('*').eq('user_id', user.id).single(),
  ]);
  if (company.error || profile.error) {
    throw new HttpError(500, 'Erro ao carregar as configurações.');
  }

  sendJson(res, 200, { company: company.data, user: profile.data });
});

const settingsCompanyHandler: ApiHandler = withErrorHandling(async (req, res) => {
  requireMethod(req, ['POST']);
  const user = await requireUser(req);
  const values = pickFields(
    readBody(req),
    {
      name: { type: 'string', maxLength: 200 },
      cnpj: { type: 'string', maxLength: 30 },
      address: { type: 'string', maxLength: 500 },
      phone: { type: 'string', maxLength: 30 },
      email: { type: 'string', maxLength: 200 },
      logo: { type: 'image' },
    },
    { partial: true },
  );

  const supabase = getAdminClient();
  const { error } = await supabase
    .from('company_info')
    .upsert({ ...values, user_id: user.id }, { onConflict: 'user_id' });
  if (error) throw new HttpError(500, 'Erro ao salvar os dados da empresa.');
  sendJson(res, 200, { success: true });
});

const settingsProfileHandler: ApiHandler = withErrorHandling(async (req, res) => {
  requireMethod(req, ['POST']);
  const user = await requireUser(req);
  const values = pickFields(
    readBody(req),
    {
      name: { type: 'string', maxLength: 200 },
      email: { type: 'string', maxLength: 200 },
      role: { type: 'string', maxLength: 100 },
      photo: { type: 'image' },
    },
    { partial: true },
  );

  const supabase = getAdminClient();
  const { error } = await supabase
    .from('user_profile')
    .upsert({ ...values, user_id: user.id }, { onConflict: 'user_id' });
  if (error) throw new HttpError(500, 'Erro ao salvar o perfil.');
  sendJson(res, 200, { success: true });
});

const orderStatusHandler: ApiHandler = withErrorHandling(async (req, res) => {
  requireMethod(req, ['PATCH']);
  const user = await requireUser(req);
  const id = readId(req);
  const { status } = pickFields(readBody(req), {
    status: { type: 'string', required: true, enum: ORDER_STATUSES },
  });

  const supabase = getAdminClient();
  const { error } = await supabase
    .from('production_orders')
    .update({ status })
    .eq('id', id)
    .eq('user_id', user.id);
  if (error) throw new HttpError(500, 'Erro ao atualizar o status da ordem.');
  sendJson(res, 200, { success: true });
});

// Cria um apontamento já "Em Produção" e avança a ordem se estava "Planejado".
const productionLogStartHandler: ApiHandler = withErrorHandling(async (req, res) => {
  requireMethod(req, ['POST']);
  const user = await requireUser(req);
  const values = pickFields(readBody(req), productionLogsConfig.createFields);
  await assertReferencesOwned(productionLogsConfig, values, user.id);
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from('production_logs')
    .insert({
      ...values,
      user_id: user.id,
      start_time: new Date().toISOString(),
      status: 'Em Produção',
    })
    .select('id')
    .single();
  if (error || !data) throw new HttpError(500, 'Erro ao iniciar o apontamento.');

  await supabase
    .from('production_orders')
    .update({ status: 'Em Produção' })
    .eq('id', values.order_id as number)
    .eq('user_id', user.id)
    .eq('status', 'Planejado');

  sendJson(res, 201, { id: data.id });
});

const productionLogFinishHandler: ApiHandler = withErrorHandling(async (req, res) => {
  requireMethod(req, ['POST']);
  const user = await requireUser(req);
  const id = readId(req);

  const supabase = getAdminClient();
  const { error } = await supabase
    .from('production_logs')
    .update({ end_time: new Date().toISOString(), status: 'Finalizado' })
    .eq('id', id)
    .eq('user_id', user.id);
  if (error) throw new HttpError(500, 'Erro ao finalizar o apontamento.');
  sendJson(res, 200, { success: true });
});

// Transições de status do apontamento, com os mesmos efeitos colaterais
// do antigo server.ts (start_time/end_time e status da ordem).
const productionLogStatusHandler: ApiHandler = withErrorHandling(async (req, res) => {
  requireMethod(req, ['PATCH']);
  const user = await requireUser(req);
  const id = readId(req);
  const { status } = pickFields(readBody(req), {
    status: { type: 'string', required: true, enum: LOG_STATUSES },
  }) as { status: string };

  const supabase = getAdminClient();
  const now = new Date().toISOString();

  const { data: log, error: fetchError } = await supabase
    .from('production_logs')
    .select('order_id, start_time')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();
  if (fetchError) throw new HttpError(500, 'Erro ao consultar o apontamento.');
  if (!log) throw new HttpError(404, 'Apontamento não encontrado.');

  const updates: Record<string, unknown> = { status };
  if (status === 'Em Produção') {
    if (!log.start_time) updates.start_time = now;
    updates.end_time = null;
  } else if (status === 'Finalizado') {
    updates.end_time = now;
  } else if (status === 'Aguardando') {
    updates.start_time = null;
    updates.end_time = null;
  }

  const { error } = await supabase
    .from('production_logs')
    .update(updates)
    .eq('id', id)
    .eq('user_id', user.id);
  if (error) throw new HttpError(500, 'Erro ao atualizar o apontamento.');

  if (status === 'Em Produção') {
    await supabase
      .from('production_orders')
      .update({ status: 'Em Produção' })
      .eq('id', log.order_id)
      .eq('user_id', user.id)
      .eq('status', 'Planejado');
  }

  sendJson(res, 200, { success: true });
});

// ---------------------------------------------------------------------------
// Roteamento
// ---------------------------------------------------------------------------

const collections: Record<string, { collection: ApiHandler; item: ApiHandler }> = {
  supplies: {
    collection: collectionHandler(suppliesConfig),
    item: itemHandler(suppliesConfig),
  },
  products: {
    collection: collectionHandler(productsConfig),
    item: itemHandler(productsConfig),
  },
  team: { collection: collectionHandler(teamConfig), item: itemHandler(teamConfig) },
  operations: {
    collection: collectionHandler(operationsConfig),
    item: itemHandler(operationsConfig),
  },
  orders: { collection: collectionHandler(ordersConfig), item: itemHandler(ordersConfig) },
  'production-logs': {
    collection: collectionHandler(productionLogsConfig),
    item: itemHandler(productionLogsConfig),
  },
};

/** Segmentos do caminho após /api/, ex.: ['orders', '12', 'status']. */
function pathSegments(req: ApiRequest): string[] {
  const fromQuery = req.query['path'];
  if (Array.isArray(fromQuery) && fromQuery.length > 0) {
    return fromQuery.flatMap((segment) => segment.split('/')).filter(Boolean);
  }
  if (typeof fromQuery === 'string' && fromQuery !== '') {
    return fromQuery.split('/').filter(Boolean);
  }
  // Fallback: deriva da URL (a Vercel sempre popula query.path no
  // catch-all, mas isso mantém o handler testável fora dela).
  const pathname = (req.url ?? '').split('?')[0];
  const segments = pathname.split('/').filter(Boolean).map(decodeURIComponent);
  return segments[0] === 'api' ? segments.slice(1) : segments;
}

export default withErrorHandling(async (req, res) => {
  const segments = pathSegments(req);
  const [resource, second, third] = segments;

  if (segments.length === 1 && resource === 'dashboard') {
    return dashboardHandler(req, res);
  }
  if (segments.length === 1 && resource === 'settings') {
    return settingsHandler(req, res);
  }
  if (segments.length === 2 && resource === 'settings' && second === 'company') {
    return settingsCompanyHandler(req, res);
  }
  if (segments.length === 2 && resource === 'settings' && second === 'profile') {
    return settingsProfileHandler(req, res);
  }

  const handlers = resource ? collections[resource] : undefined;
  if (handlers) {
    if (segments.length === 1) {
      return handlers.collection(req, res);
    }
    // Sub-rotas nomeadas antes do :id (ex.: production-logs/start não é id).
    if (resource === 'production-logs' && segments.length === 2 && second === 'start') {
      return productionLogStartHandler(req, res);
    }
    if (segments.length === 2) {
      req.query['id'] = second;
      return handlers.item(req, res);
    }
    if (segments.length === 3 && resource === 'orders' && third === 'status') {
      req.query['id'] = second;
      return orderStatusHandler(req, res);
    }
    if (segments.length === 3 && resource === 'production-logs' && third === 'finish') {
      req.query['id'] = second;
      return productionLogFinishHandler(req, res);
    }
    if (segments.length === 3 && resource === 'production-logs' && third === 'status') {
      req.query['id'] = second;
      return productionLogStatusHandler(req, res);
    }
  }

  throw new HttpError(404, 'Rota não encontrada.');
});
