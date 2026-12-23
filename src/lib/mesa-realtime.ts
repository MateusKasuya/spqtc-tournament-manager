// Tabelas que a Mesa ao vivo assinava pelo Realtime do Supabase. A mesa agora
// pergunta a versão (ADR 0008, `src/lib/mesa-sync.ts`); a lista fica só para o
// `pnpm db:check` conferir a publicação `supabase_realtime` enquanto o banco estiver
// no Supabase (sai com a ida para o Neon, #200).
export const MESA_REALTIME_TABLES = ["tournaments", "participants", "blind_structures", "prize_structures"] as const;
