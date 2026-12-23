/**
 * Importação das Contas do Supabase (#197, ADR 0008), de uso único na virada.
 * Lê auth.users do banco de SUPABASE_DATABASE_URL numa transação read only e grava
 * as credenciais bcrypt no banco de NEON_DATABASE_URL, para as Contas de `users`
 * com o mesmo id. Idempotente. A regra mora em src/db/import-supabase-accounts.ts.
 *
 * Run (as duas URLs só no ambiente do comando, nunca no .env.local):
 *   SUPABASE_DATABASE_URL=... NEON_DATABASE_URL=... pnpm contas:importar
 * Exit 0 com tudo importado, 1 se houver Conta sem par, 2 se não conseguiu importar.
 */

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { importSupabaseAccounts } from "../src/db/import-supabase-accounts";

function connect(name: string) {
  const url = process.env[name];
  if (!url) throw new Error(`${name} nao definida`);
  return postgres(url, { prepare: false, max: 1, onnotice: () => {} });
}

async function main() {
  let source: postgres.Sql | undefined;
  let target: postgres.Sql | undefined;
  try {
    source = connect("SUPABASE_DATABASE_URL");
    target = connect("NEON_DATABASE_URL");
    const result = await importSupabaseAccounts(drizzle(source), drizzle(target));

    console.log(`Credenciais importadas: ${result.imported}`);
    console.log(`Ja tinham credencial: ${result.alreadyImported}`);
    console.log(`Sem senha no Supabase (ignoradas): ${result.withoutPassword.length}`);
    for (const id of result.withoutPassword) console.log(`  ${id}`);
    console.log(`Sem par em users: ${result.unmatched.length}`);
    for (const id of result.unmatched) console.log(`  ${id}`);
    process.exitCode = result.unmatched.length === 0 ? 0 : 1;
  } catch (error) {
    console.error("Nao foi possivel importar:", error instanceof Error ? error.message : error);
    process.exitCode = 2;
  } finally {
    await Promise.all([source?.end(), target?.end()]);
  }
}

void main();
