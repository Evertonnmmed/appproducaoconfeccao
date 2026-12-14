import { HttpError, requireMethod, sendJson, withErrorHandling } from './_lib/http.js';
import { getAdminClient, requireUser } from './_lib/supabase.js';

// Retorna empresa + perfil do usuário autenticado, criando os registros
// padrão na primeira vez (mesmo comportamento do antigo server.ts).
export default withErrorHandling(async (req, res) => {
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
