// Camada Supabase (opcional).
// Se VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY estiverem definidas no .env,
// o app pode sincronizar a família na nuvem. Sem elas, tudo funciona 100%
// em modo local (localStorage) — nunca quebra.
//
// O schema completo está em supabase/schema.sql.
// A sincronização remota (sync bidirecional) é o próximo passo do roadmap
// (ver README.md); esta camada já expõe a detecção de configuração e o
// cliente, sem acoplar o restante do app a ela.

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export const SUPABASE_TABLES = [
  'households',
  'members',
  'categories',
  'transactions',
  'cards',
  'goals',
] as const;
