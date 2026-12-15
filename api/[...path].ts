// API consolidada em UMA única Serverless Function (catch-all).
//
// O plano Hobby da Vercel limita o número de Serverless Functions por
// deployment (12), e os 18 arquivos de endpoint estouravam esse limite,
// fazendo o deploy falhar após "Deploying outputs...". Aqui todas as
// rotas /api/* são atendidas por esta function, com roteamento interno
// por método + caminho e comportamento idêntico ao dos endpoints
// individuais: mesmos caminhos, métodos, formatos de resposta, auth por
// Bearer token do Supabase, validação whitelist e isolamento por user_id.

import { timingSafeEqual } from 'node:crypto';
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
  branchesConfig,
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
      // Ativas: tudo que não finalizou (status novo ou legado) nem cancelou.
      .not('status', 'in', '("Finalizado","Finalizada","Cancelada")'),
    supabase.from('supplies').select('quantity, min_stock').eq('user_id', user.id),
    supabase
      .from('production_orders')
      .select('quantity')
      .eq('user_id', user.id)
      .in('status', ['Finalizado', 'Finalizada']),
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

// Assinatura do usuário (base do paywall). Na primeira consulta cria o
// registro com 7 dias de teste (trial_ends_at vem do default da tabela).
// access = trial dentro do prazo OU assinatura ativa vigente. A escrita
// de status/plano é do webhook do provedor de pagamento (service role);
// aqui só lemos/criamos o trial.
const subscriptionHandler: ApiHandler = withErrorHandling(async (req, res) => {
  requireMethod(req, ['GET']);
  const user = await requireUser(req);
  const supabase = getAdminClient();

  // Dono/admin: e-mails em ADMIN_EMAILS (env da Vercel, separados por
  // vírgula) têm acesso ilimitado, sem trial nem assinatura.
  const adminEmails = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (user.email && adminEmails.includes(user.email.toLowerCase())) {
    sendJson(res, 200, {
      subscription: { status: 'active', plan: 'admin' },
      access: true,
      days_left: 0,
      admin: true,
    });
    return;
  }

  const { error: upsertError } = await supabase
    .from('subscriptions')
    .upsert({ user_id: user.id }, { onConflict: 'user_id', ignoreDuplicates: true });
  if (upsertError) throw new HttpError(500, 'Erro ao carregar a assinatura.');

  const { data: subscription, error } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('user_id', user.id)
    .single();
  if (error || !subscription) {
    throw new HttpError(500, 'Erro ao carregar a assinatura.');
  }

  const now = Date.now();
  const trialEndsAt = subscription.trial_ends_at
    ? new Date(subscription.trial_ends_at).getTime()
    : null;
  const periodEnd = subscription.current_period_end
    ? new Date(subscription.current_period_end).getTime()
    : null;

  const inTrial = subscription.status === 'trial' && trialEndsAt !== null && trialEndsAt > now;
  const active =
    subscription.status === 'active' && (periodEnd === null || periodEnd > now);
  const daysLeft = inTrial
    ? Math.max(0, Math.ceil((trialEndsAt - now) / (24 * 60 * 60 * 1000)))
    : 0;

  sendJson(res, 200, {
    subscription,
    access: inTrial || active,
    days_left: daysLeft,
  });
});

// ---------------------------------------------------------------------------
// Webhook da Hotmart (POST /api/webhooks/hotmart)
//
// Sem auth de usuário: a Hotmart autentica com o header x-hotmart-hottok,
// comparado em tempo constante com HOTMART_HOTTOK (env secreta da Vercel).
// O comprador é casado com a conta do app pelo e-mail da compra — por isso
// o e-mail usado na Hotmart precisa ser o mesmo do cadastro no FIBRALTEX.
// Erros transitórios (banco/Auth) retornam 500 para a Hotmart reenviar;
// casos definitivos (evento ignorado, usuário não encontrado) retornam 200
// para não travar a fila de webhooks.
// ---------------------------------------------------------------------------

type SubscriptionStatus = 'active' | 'past_due' | 'canceled' | 'expired';

const HOTMART_EVENT_STATUS: Record<string, SubscriptionStatus> = {
  PURCHASE_APPROVED: 'active',
  PURCHASE_COMPLETE: 'active',
  PURCHASE_DELAYED: 'past_due',
  PURCHASE_PROTEST: 'past_due',
  SUBSCRIPTION_CANCELLATION: 'canceled',
  PURCHASE_CANCELED: 'canceled',
  PURCHASE_REFUNDED: 'expired',
  PURCHASE_CHARGEBACK: 'expired',
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** Comparação em tempo constante (tamanhos diferentes já reprovam). */
function tokenMatches(received: string | null, expected: string): boolean {
  if (!received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Acha o usuário do Supabase Auth pelo e-mail (case-insensitive). */
async function findUserIdByEmail(email: string): Promise<string | null> {
  const supabase = getAdminClient();
  const target = email.toLowerCase();
  const perPage = 1000;
  // Teto de páginas só como trava de segurança contra loop infinito.
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) throw new HttpError(500, 'Erro interno do servidor.');
    const users = data?.users ?? [];
    const found = users.find((u) => u.email?.trim().toLowerCase() === target);
    if (found) return found.id;
    if (users.length < perPage) return null;
  }
  return null;
}

const hotmartWebhookHandler: ApiHandler = withErrorHandling(async (req, res) => {
  requireMethod(req, ['POST']);

  const expectedToken = process.env.HOTMART_HOTTOK;
  if (!expectedToken) {
    // Sem o segredo configurado não dá para confiar em nenhum payload.
    console.error('HOTMART_HOTTOK não configurado; webhook recusado.');
    throw new HttpError(500, 'Erro interno do servidor.');
  }
  const header = req.headers['x-hotmart-hottok'] ?? req.headers['X-Hotmart-Hottok'];
  const receivedToken = asString(Array.isArray(header) ? header[0] : header);
  if (!tokenMatches(receivedToken, expectedToken)) {
    throw new HttpError(401, 'Não autorizado.');
  }

  const body = readBody(req);
  const event = asString(body['event']) ?? '';
  const status = HOTMART_EVENT_STATUS[event];
  if (!status) {
    sendJson(res, 200, { ok: true, ignored: 'event' });
    return;
  }

  const data = asRecord(body['data']);
  const buyer = asRecord(data['buyer']);
  const subscriber = asRecord(data['subscriber']);
  const subscription = asRecord(data['subscription']);
  const subscriptionSubscriber = asRecord(subscription['subscriber']);
  const purchase = asRecord(data['purchase']);

  const email =
    asString(buyer['email']) ??
    asString(subscriber['email']) ??
    asString(subscriptionSubscriber['email']);
  if (!email) {
    console.warn(`Webhook Hotmart ${event} sem e-mail do comprador; ignorado.`);
    sendJson(res, 200, { ok: true, ignored: 'missing_email' });
    return;
  }

  const userId = await findUserIdByEmail(email);
  if (!userId) {
    // Compra com e-mail diferente do cadastro (ou conta ainda não criada).
    // 200 para a Hotmart não reenviar; log só com o domínio, sem o e-mail.
    const domain = email.split('@')[1] ?? 'desconhecido';
    console.warn(`Webhook Hotmart ${event}: usuário não encontrado (domínio ${domain}).`);
    sendJson(res, 200, { ok: true, ignored: 'user_not_found' });
    return;
  }

  const supabase = getAdminClient();
  const now = new Date();
  const providerSubscriptionId =
    asString(subscriptionSubscriber['code']) ??
    asString(subscriber['code']) ??
    asString(purchase['transaction']);
  const providerCustomerId = asString(buyer['code']) ?? asString(subscriber['code']);
  const planName = asString(asRecord(subscription['plan'])['name']);

  if (status === 'active') {
    // 35 dias: margem sobre o mês da assinatura; cada renovação aprovada
    // (novo PURCHASE_APPROVED) empurra o vencimento para frente.
    const periodEnd = new Date(now.getTime() + 35 * 24 * 60 * 60 * 1000);
    const { error } = await supabase.from('subscriptions').upsert(
      {
        user_id: userId,
        status,
        provider: 'hotmart',
        ...(providerSubscriptionId
          ? { provider_subscription_id: providerSubscriptionId }
          : {}),
        ...(providerCustomerId ? { provider_customer_id: providerCustomerId } : {}),
        ...(planName ? { plan: planName } : {}),
        current_period_end: periodEnd.toISOString(),
        updated_at: now.toISOString(),
      },
      { onConflict: 'user_id' },
    );
    if (error) throw new HttpError(500, 'Erro interno do servidor.');
  } else {
    const { data: existing, error: selectError } = await supabase
      .from('subscriptions')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (selectError) throw new HttpError(500, 'Erro interno do servidor.');

    if (existing) {
      const { error } = await supabase
        .from('subscriptions')
        .update({
          status,
          provider: 'hotmart',
          ...(providerSubscriptionId
            ? { provider_subscription_id: providerSubscriptionId }
            : {}),
          updated_at: now.toISOString(),
        })
        .eq('user_id', userId);
      if (error) throw new HttpError(500, 'Erro interno do servidor.');
    } else {
      // Sem linha prévia: cria já no status final e com o trial vencido,
      // para o GET /api/subscription não liberar 7 dias grátis depois.
      const { error } = await supabase.from('subscriptions').insert({
        user_id: userId,
        status,
        provider: 'hotmart',
        ...(providerSubscriptionId
          ? { provider_subscription_id: providerSubscriptionId }
          : {}),
        ...(providerCustomerId ? { provider_customer_id: providerCustomerId } : {}),
        ...(planName ? { plan: planName } : {}),
        trial_ends_at: now.toISOString(),
        updated_at: now.toISOString(),
      });
      if (error) throw new HttpError(500, 'Erro interno do servidor.');
    }
  }

  sendJson(res, 200, { ok: true });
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
  branches: {
    collection: collectionHandler(branchesConfig),
    item: itemHandler(branchesConfig),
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
  if (segments.length === 1 && resource === 'subscription') {
    return subscriptionHandler(req, res);
  }
  if (segments.length === 2 && resource === 'webhooks' && second === 'hotmart') {
    return hotmartWebhookHandler(req, res);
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
