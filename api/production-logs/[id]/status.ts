import {
  HttpError,
  readBody,
  readId,
  requireMethod,
  sendJson,
  withErrorHandling,
} from '../../_lib/http.js';
import { getAdminClient, requireUser } from '../../_lib/supabase.js';
import { pickFields } from '../../_lib/validate.js';
import { LOG_STATUSES } from '../../_lib/resources.js';

// Transições de status do apontamento, com os mesmos efeitos colaterais
// do antigo server.ts (start_time/end_time e status da ordem).
export default withErrorHandling(async (req, res) => {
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
