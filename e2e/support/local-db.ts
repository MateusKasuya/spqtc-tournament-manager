// O que o app (next dev/build/start e drizzle-kit) precisa para rodar no e2e,
// contra o Postgres 17 local em Docker (e2e/docker-compose.yml, ou o serviço
// postgres do job e2e no CI).
export type LocalAppEnv = {
  DATABASE_URL: string;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
};

export const E2E_PORT = 3100;
const DEFAULT_DATABASE_URL = "postgres://postgres:postgres@127.0.0.1:55432/postgres";
// Valor de teste, não é segredo: só assina as sessões do app do e2e.
const E2E_AUTH_SECRET = "e2e-segredo-de-teste-nao-usar-fora-do-e2e-0123456789";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

// O setup do e2e apaga tabelas: nunca pode apontar para produção. Por isso a URL
// vem só de E2E_DATABASE_URL (ou do padrão local), nunca do .env.local.
function assertLocal(name: string, url: string) {
  const host = new URL(url).hostname;
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(`${name} aponta para ${host}; o e2e so roda contra o Postgres local.`);
  }
}

export function localDb(): { appEnv: LocalAppEnv } {
  const databaseUrl = process.env.E2E_DATABASE_URL || DEFAULT_DATABASE_URL;
  assertLocal("E2E_DATABASE_URL", databaseUrl);
  return {
    appEnv: {
      DATABASE_URL: databaseUrl,
      BETTER_AUTH_SECRET: E2E_AUTH_SECRET,
      BETTER_AUTH_URL: `http://localhost:${E2E_PORT}`,
    },
  };
}
