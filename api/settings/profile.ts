import {
  HttpError,
  readBody,
  requireMethod,
  sendJson,
  withErrorHandling,
} from '../_lib/http.js';
import { getAdminClient, requireUser } from '../_lib/supabase.js';
import { pickFields } from '../_lib/validate.js';

export default withErrorHandling(async (req, res) => {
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
