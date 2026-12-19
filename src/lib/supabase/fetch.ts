// As chamadas HTTP ao Supabase (Auth, PostgREST) saem do fetch global, que nao
// tem prazo: na Vercel um socket keep-alive morto segura o request ate o limite
// da funcao. Aqui toda chamada tem prazo, e leitura (GET) e repetida uma vez.
const TIMEOUT_MS = 5_000;

export const fetchWithTimeout: typeof fetch = async (input, init) => {
  const attempt = () => {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    return fetch(input, { ...init, signal });
  };

  const isRequest = typeof Request !== "undefined" && input instanceof Request;
  const method = (init?.method ?? (isRequest ? input.method : "GET")).toUpperCase();
  if (method !== "GET" || isRequest) return attempt();

  try {
    return await attempt();
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    console.warn(`[supabase] GET repetido apos falha: ${(error as Error).message}`);
    return attempt();
  }
};
