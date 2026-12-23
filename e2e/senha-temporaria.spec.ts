import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import postgres from "postgres";
import { localDb } from "./support/local-db";
import { E2E_USERS } from "./support/users";

// Conta própria, ligada a um Jogador: trocar a senha do jogador do setup
// encerraria a sessão salva dele, que os outros specs usam.
const OLD_PASSWORD = "senha-e2e-esquecida";

type Account = { email: string; playerName: string };

let account: Account;

test.beforeAll(async () => {
  account = await createAccountWithPlayer();
});

test.use({ storageState: E2E_USERS.admin.storageState });

test("Admin gera a Senha temporaria, a Conta entra com ela e a senha antiga e recusada", async ({
  page,
  browser,
}) => {
  await page.goto("/jogadores");
  await page
    .getByRole("button", { name: `Gerar senha temporaria para ${account.playerName}` })
    .click();
  await page.getByRole("button", { name: "Gerar senha", exact: true }).click();

  const shown = page.getByLabel("Senha temporaria gerada");
  await expect(shown).toHaveText(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
  const temporaryPassword = (await shown.textContent())!;
  await page.getByRole("button", { name: "Fechar", exact: true }).click();

  // Aparece uma única vez: ao recarregar, não está mais na tela.
  await page.reload();
  await expect(page.getByText(account.playerName)).toBeVisible();
  await expect(page.getByText(temporaryPassword)).toHaveCount(0);

  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const accountPage = await context.newPage();
  try {
    await login(accountPage, OLD_PASSWORD);
    await expect(accountPage.getByText("Email ou senha incorretos")).toBeVisible();
    await expect(accountPage).toHaveURL(/\/login$/);

    await login(accountPage, temporaryPassword);
    await expect(accountPage).toHaveURL(/\/dashboard$/);
  } finally {
    await context.close();
  }
});

async function login(page: Page, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

// A Conta, a credencial (bcrypt, como o Better Auth grava) e o Jogador ligado a
// ela, direto no banco.
async function createAccountWithPlayer(): Promise<Account> {
  const suffix = Date.now();
  const id = randomUUID();
  const created = { email: `esqueceu-${suffix}@e2e.test`, playerName: `Esqueceu E2E ${suffix}` };
  const sql = postgres(localDb().appEnv.DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      INSERT INTO public.users (id, email, name, role)
      VALUES (${id}, ${created.email}, ${created.playerName}, 'player')`;
    await sql`
      INSERT INTO public.credentials (id, user_id, account_id, provider_id, password)
      VALUES (${randomUUID()}, ${id}, ${id}, 'credential', ${await bcrypt.hash(OLD_PASSWORD, 10)})`;
    await sql`INSERT INTO public.players (name, user_id) VALUES (${created.playerName}, ${id})`;
    return created;
  } finally {
    await sql.end();
  }
}
