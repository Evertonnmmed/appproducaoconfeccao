import {
  HttpError,
  readId,
  requireMethod,
  sendJson,
  withErrorHandling,
} from '../../_lib/http.js';
import { getAdminClient, requireUser } from '../../_lib/supabase.js';

export default withErrorHandling(async (req, res) => {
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
