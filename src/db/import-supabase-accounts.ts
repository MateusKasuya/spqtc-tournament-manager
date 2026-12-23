// Importação das Contas do Supabase (#197, ADR 0008), feita uma vez na virada.
// Lê auth.users do Supabase (id, e-mail e hash bcrypt) numa transação read only
// e grava a credencial de e-mail e senha de cada Conta de `users` com o mesmo id,
// no formato do Better Auth (src/lib/auth): todos entram com a senha de antes.
// Idempotente: Conta que já tem credencial fica como está, então rodar de novo
// não duplica nem desfaz uma senha trocada depois da virada.

import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { credentials, users } from "@/db/schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ImportConnection = PgDatabase<PgQueryResultHKT, any>;

type SupabaseUser = { id: string; email: string | null; encrypted_password: string | null };

export type ImportResult = {
  // Credenciais gravadas nesta rodada.
  imported: number;
  // Contas que já tinham credencial (rodada anterior ou senha trocada no app).
  alreadyImported: number;
  // Ids de auth.users sem Conta em `users` com o mesmo id.
  unmatched: string[];
  // Ids de auth.users sem hash de senha (nada a importar).
  withoutPassword: string[];
};

const PROVIDER_ID = "credential";

async function readSupabaseUsers(source: ImportConnection): Promise<SupabaseUser[]> {
  return source.transaction(
    async (tx) => {
      const result: unknown = await tx.execute(
        sql`SELECT id::text AS id, email, encrypted_password FROM auth.users ORDER BY id`
      );
      // postgres-js devolve as linhas; o pglite, { rows }.
      return (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows) as SupabaseUser[];
    },
    { accessMode: "read only" }
  );
}

export async function importSupabaseAccounts(
  source: ImportConnection,
  target: ImportConnection
): Promise<ImportResult> {
  const supabaseUsers = await readSupabaseUsers(source);
  const withoutPassword = supabaseUsers.filter((u) => !u.encrypted_password).map((u) => u.id);
  const withPassword = supabaseUsers.filter((u) => u.encrypted_password);
  if (withPassword.length === 0) {
    return { imported: 0, alreadyImported: 0, unmatched: [], withoutPassword };
  }

  return target.transaction(async (tx) => {
    const ids = withPassword.map((u) => u.id);
    const accounts = await tx.select({ id: users.id }).from(users).where(inArray(users.id, ids));
    const accountIds = new Set(accounts.map((a) => a.id));
    const existing = await tx
      .select({ userId: credentials.userId })
      .from(credentials)
      .where(and(inArray(credentials.userId, ids), eq(credentials.providerId, PROVIDER_ID)));
    const withCredential = new Set(existing.map((c) => c.userId));

    const unmatched = withPassword.filter((u) => !accountIds.has(u.id)).map((u) => u.id);
    const toImport = withPassword.filter((u) => accountIds.has(u.id) && !withCredential.has(u.id));
    if (toImport.length > 0) {
      await tx.insert(credentials).values(
        toImport.map((u) => ({
          id: randomUUID(),
          userId: u.id,
          accountId: u.id,
          providerId: PROVIDER_ID,
          password: u.encrypted_password,
        }))
      );
    }

    return {
      imported: toImport.length,
      alreadyImported: withCredential.size,
      unmatched,
      withoutPassword,
    };
  });
}
