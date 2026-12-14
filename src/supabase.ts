import { createClient } from '@supabase/supabase-js';

// Somente a URL pública e a anon key (protegida por RLS) vão para o navegador.
// Nenhum fallback hardcoded: se as variáveis faltarem, o erro é explícito.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Configuração ausente: defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY ' +
      'nas variáveis de ambiente (veja .env.example / README).',
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
