import { randomUUID } from "node:crypto";
import { expect, test as setup, type Browser } from "@playwright/test";
import bcrypt from "bcryptjs";
import postgres from "postgres";
import { localDb } from "./support/local-db";
import { E2E_USERS } from "./support/users";

type E2EUser = (typeof E2E_USERS)[keyof typeof E2E_USERS];

// Infraestrutura, não asserção: zera o Postgres local e prepara os usuários de
// teste. Roda uma vez por run, antes de qualquer teste (projeto "setup").
setup("zera o banco, cria admin e jogador e salva as sessoes", async ({ browser }) => {
  const { appEnv } = localDb();
  const sql = postgres(appEnv.DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      DO $$ DECLARE r RECORD;
      BEGIN
        FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public') LOOP
          EXECUTE format('TRUNCATE TABLE public.%I RESTART IDENTITY CASCADE', r.tablename);
        END LOOP;
      END $$`;

    // A Conta e a credencial como o Better Auth as grava (senha em bcrypt), direto
    // no banco: o papel Admin não se ganha pelo cadastro.
    for (const [key, user] of Object.entries(E2E_USERS)) {
      const id = randomUUID();
      const role = key === "admin" ? "admin" : "player";
      await sql`
        INSERT INTO public.users (id, email, name, role)
        VALUES (${id}, ${user.email}, ${user.name}, ${role})`;
      await sql`
        INSERT INTO public.credentials (id, user_id, account_id, provider_id, password)
        VALUES (${randomUUID()}, ${id}, ${id}, 'credential', ${await bcrypt.hash(user.password, 10)})`;
    }
  } finally {
    await sql.end();
  }

  for (const user of Object.values(E2E_USERS)) {
    await loginAndSaveSession(browser, user);
  }
});

async function loginAndSaveSession(browser: Browser, user: E2EUser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Senha").fill(user.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await context.storageState({ path: user.storageState });
  await context.close();
}
