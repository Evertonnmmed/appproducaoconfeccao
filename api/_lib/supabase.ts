import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { HttpError, type ApiRequest } from './http.js';

// Cliente administrativo (service role). A chave fica SOMENTE no servidor
// (variável de ambiente da Vercel) e nunca é enviada ao navegador.
// Como a service role ignora o RLS, TODA query das functions filtra
// explicitamente por user_id obtido do token validado.
let adminClient: SupabaseClient | null = null;

export function getAdminClient(): SupabaseClient {
  if (adminClient) return adminClient;
  // Nomes FIBRALTEX_* têm prioridade: as variáveis SUPABASE_* deste projeto
  // na Vercel pertencem a uma integração antiga (outro projeto Supabase).
  const url =
    process.env.FIBRALTEX_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL;
  const serviceRoleKey =
    process.env.FIBRALTEX_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new HttpError(
      500,
      'Servidor sem configuração do Supabase (FIBRALTEX_SUPABASE_URL / FIBRALTEX_SERVICE_ROLE_KEY).',
    );
  }
  adminClient = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return adminClient;
}

export interface AuthenticatedUser {
  id: string;
  email: string | null;
}

/**
 * Valida o JWT do Supabase enviado em `Authorization: Bearer <access_token>`.
 * O user_id vem exclusivamente do token — nunca de header customizado ou body.
 */
export async function requireUser(req: ApiRequest): Promise<AuthenticatedUser> {
  const header = req.headers['authorization'] ?? req.headers['Authorization'];
  const value = Array.isArray(header) ? header[0] : header;
  const match = value?.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    throw new HttpError(401, 'Não autenticado. Faça login para continuar.');
  }
  const supabase = getAdminClient();
  const { data, error } = await supabase.auth.getUser(match[1].trim());
  if (error || !data.user) {
    throw new HttpError(401, 'Sessão inválida ou expirada. Faça login novamente.');
  }
  return { id: data.user.id, email: data.user.email ?? null };
}
