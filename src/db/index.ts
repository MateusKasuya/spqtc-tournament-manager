import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL!;

// Na Vercel (Fluid Compute) a instancia e suspensa entre requests e o socket do
// pool pode voltar morto: a query nunca recebe resposta e o request fica preso
// ate o limite da funcao, e os proximos requests caem na mesma instancia. Por
// isso todo acesso ao banco passa por um cliente com prazo, que troca o pool
// inteiro quando ele trava ou ficou ocioso, e repete as leituras.
const QUERY_TIMEOUT_MS = Number(process.env.DB_QUERY_TIMEOUT_MS ?? 8_000);
const TRANSACTION_TIMEOUT_MS = Number(process.env.DB_TRANSACTION_TIMEOUT_MS ?? 15_000);
const STALE_AFTER_MS = 10_000;
const SLOW_QUERY_MS = 1_500;

type Sql = ReturnType<typeof postgres>;

// Tipos de data e json que o drizzle serializa por conta propria: ele registra
// isso nas options do cliente ao construir o banco, entao cada pool novo precisa
// receber o mesmo registro.
const drizzleTypes = { parsers: {}, serializers: {} } as Pick<Sql["options"], "parsers" | "serializers">;

function createSql(): Sql {
  // Variavel a parte: `max_pipeline` existe no postgres.js mas nao esta nos tipos dele.
  const options = {
    prepare: false,
    // O pooler do Supabase em modo transacao (porta 6543) devolve a conexao do
    // banco ao pool na primeira resposta: se o postgres.js enfileira outra query
    // no mesmo socket (pipelining, o padrao para query sem parametro), a resposta
    // dela se perde e a query fica presa para sempre. Uma query por vez por socket.
    max_pipeline: 0,
    max: 5,
    idle_timeout: 10,
    max_lifetime: 60 * 5,
    connect_timeout: 8,
  };
  const sql = postgres(connectionString, options);
  Object.assign(sql.options.parsers, drizzleTypes.parsers);
  Object.assign(sql.options.serializers, drizzleTypes.serializers);
  return sql;
}

type PoolState = { sql: Sql; lastUsedAt: number; inFlight: number };

class DbTimeoutError extends Error {
  code = "DB_TIMEOUT";
}

const CONNECTION_FAILURES = new Set([
  "DB_TIMEOUT",
  "CONNECTION_CLOSED",
  "CONNECTION_ENDED",
  "CONNECTION_DESTROYED",
  "CONNECT_TIMEOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "EPIPE",
  "ETIMEDOUT",
  "EAI_AGAIN",
]);

function isConnectionFailure(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && CONNECTION_FAILURES.has(code);
}

// So leitura pura e repetida: escrita e transacao podem ter chegado ao banco.
function isReadOnly(query: string) {
  return /^\s*select\b/i.test(query) && !/\bfor\s+(no\s+key\s+)?(key\s+)?(update|share)\b/i.test(query);
}

// Troca o pool e derruba o antigo sem esperar: as queries presas nele sao
// rejeitadas na hora, em vez de segurarem o request.
function recycle(broken: Sql, reason: string) {
  if (pool.sql !== broken) return;
  pool.sql = createSql();
  console.warn(`[db] pool trocado: ${reason}`);
  void broken.end({ timeout: 0 }).catch(() => {});
}

function acquire(): Sql {
  const now = Date.now();
  const idleMs = now - pool.lastUsedAt;
  // Relogio de parede: timers nao andam com a instancia suspensa, entao o
  // idle_timeout do pool nao protege contra socket morto na volta.
  if (pool.inFlight === 0 && idleMs > STALE_AFTER_MS) recycle(pool.sql, `ocioso ha ${idleMs}ms`);
  pool.inFlight++;
  pool.lastUsedAt = now;
  return pool.sql;
}

function release() {
  pool.inFlight--;
  pool.lastUsedAt = Date.now();
}

function withDeadline<T>(work: PromiseLike<T>, ms: number, sql: Sql, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      recycle(sql, `${what} sem resposta em ${ms}ms`);
      reject(new DbTimeoutError(`Banco nao respondeu em ${ms}ms (${what})`));
    }, ms);
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

async function runQuery(query: string, params: unknown[], asValues: boolean, attempt: number): Promise<unknown> {
  const sql = acquire();
  const startedAt = Date.now();
  try {
    const pending = sql.unsafe(query, params as never[]);
    return await withDeadline(asValues ? pending.values() : pending, QUERY_TIMEOUT_MS, sql, "query");
  } catch (error) {
    if (attempt === 0 && isReadOnly(query) && isConnectionFailure(error)) {
      console.warn(`[db] leitura repetida apos falha de conexao: ${(error as Error).message}`);
      return runQuery(query, params, asValues, 1);
    }
    throw error;
  } finally {
    release();
    const elapsed = Date.now() - startedAt;
    if (elapsed > SLOW_QUERY_MS) console.warn(`[db] query lenta ${elapsed}ms: ${query.slice(0, 80)}`);
  }
}

// O que o drizzle usa do cliente postgres.js (session.js do driver postgres-js):
// `unsafe(...)` aguardado direto ou com `.values()`, `begin(...)` e as options.
const client = {
  options: drizzleTypes,
  unsafe(query: string, params: unknown[] = []) {
    return {
      then<A, B>(onFulfilled?: (rows: unknown) => A, onRejected?: (error: unknown) => B) {
        return runQuery(query, params, false, 0).then(onFulfilled, onRejected);
      },
      values() {
        return runQuery(query, params, true, 0);
      },
    };
  },
  begin(...args: unknown[]) {
    const sql = acquire();
    const work = (sql.begin as (...a: unknown[]) => Promise<unknown>)(...args);
    return withDeadline(work, TRANSACTION_TIMEOUT_MS, sql, "transacao").finally(release);
  },
};

export const db = drizzle(client as unknown as Sql, { schema });

// Singleton global para evitar multiplas conexoes em dev (HMR do Next.js).
// Criado depois do drizzle: e a construcao dele que preenche `drizzleTypes`.
const globalForDb = globalThis as unknown as { dbPool: PoolState | undefined };

const pool: PoolState = globalForDb.dbPool ?? { sql: createSql(), lastUsedAt: Date.now(), inFlight: 0 };

if (process.env.NODE_ENV !== "production") {
  globalForDb.dbPool = pool;
}
