import {
  HttpError,
  readBody,
  requireMethod,
  sendJson,
  withErrorHandling,
} from '../_lib/http.js';
import { getAdminClient, requireUser } from '../_lib/supabase.js';
import { pickFields } from '../_lib/validate.js';
import { productionLogsConfig } from '../_lib/resources.js';
import { assertReferencesOwned } from '../_lib/crud.js';

// Cria um apontamento já "Em Produção" e avança a ordem se estava "Planejado".
export default withErrorHandling(async (req, res) => {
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
