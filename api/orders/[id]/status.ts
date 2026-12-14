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
import { ORDER_STATUSES } from '../../_lib/resources.js';

export default withErrorHandling(async (req, res) => {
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
