import { expect, test, type Page } from "@playwright/test";

// Conta própria, criada pelo cadastro: trocar a senha do admin ou do jogador do
// setup quebraria o login deles, e sair encerraria a sessão salva que os outros
// specs usam.
test("Minha conta troca a propria senha e a nova passa a valer no login", async ({ page }) => {
  const email = `minha-conta-${Date.now()}@e2e.test`;
  await signUp(page, email, "senha-antiga");

  await page.getByRole("link", { name: "Minha conta" }).click();
  await expect(page).toHaveURL(/\/minha-conta$/);
  await expect(page.getByRole("heading", { name: "Minha conta" })).toBeVisible();

  // Senha atual errada: aviso claro e nada muda.
  await page.getByLabel("Senha atual").fill("senha-errada");
  await page.getByLabel("Nova senha").fill("senha-nova");
  await page.getByRole("button", { name: "Trocar senha" }).click();
  await expect(page.getByText("Senha atual incorreta")).toBeVisible();

  // Nova senha curta demais: aviso claro e nada muda.
  await page.getByLabel("Senha atual").fill("senha-antiga");
  await page.getByLabel("Nova senha").fill("12345");
  await page.getByRole("button", { name: "Trocar senha" }).click();
  await expect(page.getByText("Senha deve ter pelo menos 6 caracteres")).toBeVisible();

  await page.getByLabel("Senha atual").fill("senha-antiga");
  await page.getByLabel("Nova senha").fill("senha-nova");
  await page.getByRole("button", { name: "Trocar senha" }).click();
  await expect(page.getByText("Senha alterada")).toBeVisible();

  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/login$/);

  // A senha antiga deixou de valer; a nova entra.
  await logIn(page, email, "senha-antiga");
  await expect(page.getByText("Email ou senha incorretos")).toBeVisible();

  await logIn(page, email, "senha-nova");
  await expect(page).toHaveURL(/\/dashboard$/);
});

async function signUp(page: Page, email: string, password: string) {
  await page.goto("/cadastro");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function logIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}
