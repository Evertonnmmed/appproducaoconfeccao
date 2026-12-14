import { HttpError, requireMethod, sendJson, withErrorHandling } from './_lib/http.js';
import { getAdminClient, requireUser } from './_lib/supabase.js';

export default withErrorHandling(async (req, res) => {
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
