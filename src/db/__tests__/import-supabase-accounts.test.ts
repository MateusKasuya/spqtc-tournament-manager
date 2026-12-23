import { describe, it, expect, beforeEach } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import bcrypt from "bcryptjs";
import { testDb } from "@/test/db";
import { credentials, users } from "@/db/schema";
import { importSupabaseAccounts } from "@/db/import-supabase-accounts";
import { auth } from "@/lib/auth/better-auth";

// Origem: um pglite com auth.users no formato do Supabase (id, email,
// encrypted_password em bcrypt $2a$, como o GoTrue grava). Destino: o banco de
// teste do app, onde o login do Better Auth (bcrypt) roda de verdade.
const ANA = "11111111-1111-4111-8111-111111111111";
const BIA = "22222222-2222-4222-8222-222222222222";
const SEM_PAR = "33333333-3333-4333-8333-333333333333";

// O GoTrue grava $2a$; o bcryptjs gera $2b$, o mesmo algoritmo com outro prefixo.
const supabaseHash = (password: string) => bcrypt.hashSync(password, 4).replace(/^\$2b\$/, "$2a$");

let source: PGlite;

beforeEach(async () => {
  source = new PGlite();
  await source.exec(`
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, encrypted_password text);
  `);
});

async function supabaseUser(id: string, email: string, password: string | null) {
  await source.query(
    `INSERT INTO auth.users (id, email, encrypted_password) VALUES ($1, $2, $3)`,
    [id, email, password === null ? null : supabaseHash(password)]
  );
}

async function account(id: string, email: string) {
  await testDb.insert(users).values({ id, email, name: email.split("@")[0] });
}

const signIn = (email: string, password: string) =>
  auth.api.signInEmail({ body: { email, password } }).then(
    (r) => r.user.id,
    () => null
  );

describe("importação das Contas do Supabase", () => {
  it("a Conta entra com a senha de antes, ligada ao mesmo id", async () => {
    await supabaseUser(ANA, "ana@t.com", "senha-da-ana");
    await account(ANA, "ana@t.com");

    const result = await importSupabaseAccounts(drizzle(source), testDb);

    expect(result.imported).toBe(1);
    expect(await signIn("ana@t.com", "senha-da-ana")).toBe(ANA);
    expect(await signIn("ana@t.com", "outra")).toBeNull();
  });

  it("rodar duas vezes não duplica nada", async () => {
    await supabaseUser(ANA, "ana@t.com", "senha-da-ana");
    await supabaseUser(BIA, "bia@t.com", "senha-da-bia");
    await account(ANA, "ana@t.com");
    await account(BIA, "bia@t.com");

    await importSupabaseAccounts(drizzle(source), testDb);
    const second = await importSupabaseAccounts(drizzle(source), testDb);

    expect(second).toMatchObject({ imported: 0, alreadyImported: 2 });
    const rows = await testDb.select({ userId: credentials.userId }).from(credentials);
    expect(rows.map((r) => r.userId).sort()).toEqual([ANA, BIA]);
    expect(await signIn("bia@t.com", "senha-da-bia")).toBe(BIA);
  });

  it("não sobrescreve a senha trocada no app depois da virada", async () => {
    await supabaseUser(ANA, "ana@t.com", "senha-antiga");
    await account(ANA, "ana@t.com");
    await importSupabaseAccounts(drizzle(source), testDb);
    await testDb.update(credentials).set({ password: bcrypt.hashSync("senha-nova", 4) });

    await importSupabaseAccounts(drizzle(source), testDb);

    expect(await signIn("ana@t.com", "senha-nova")).toBe(ANA);
    expect(await signIn("ana@t.com", "senha-antiga")).toBeNull();
  });

  it("relata as Contas sem par em users e as sem senha", async () => {
    await supabaseUser(ANA, "ana@t.com", "senha-da-ana");
    await supabaseUser(SEM_PAR, "orfa@t.com", "qualquer");
    await supabaseUser(BIA, "bia@t.com", null);
    await account(ANA, "ana@t.com");
    await account(BIA, "bia@t.com");

    const result = await importSupabaseAccounts(drizzle(source), testDb);

    expect(result).toEqual({
      imported: 1, alreadyImported: 0, unmatched: [SEM_PAR], withoutPassword: [BIA],
    });
    expect(await signIn("bia@t.com", "")).toBeNull();
  });

  it("lê o Supabase numa transação read only", async () => {
    // auth.users vira uma view que anota o modo da transação de quem a lê
    // (set_config é permitido em transação read only).
    await source.exec(`
      ALTER TABLE auth.users RENAME TO users_data;
      CREATE VIEW auth.users AS SELECT * FROM auth.users_data
        WHERE set_config('test.read_only', current_setting('transaction_read_only'), false) IS NOT NULL;
    `);
    await source.query(
      `INSERT INTO auth.users_data (id, email, encrypted_password) VALUES ($1, $2, $3)`,
      [ANA, "ana@t.com", supabaseHash("senha-da-ana")]
    );
    await account(ANA, "ana@t.com");

    expect((await importSupabaseAccounts(drizzle(source), testDb)).imported).toBe(1);

    const { rows } = await source.query<{ mode: string }>(
      `SELECT current_setting('test.read_only') AS mode`
    );
    expect(rows[0].mode).toBe("on");
  });
});
