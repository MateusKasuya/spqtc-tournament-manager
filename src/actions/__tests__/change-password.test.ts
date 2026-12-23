import { describe, it, expect, vi, beforeEach } from "vitest";

// Minha conta: a action passa pelo módulo de autenticação de verdade, sobre o
// banco de teste, para conferir que a senha nova vale no login. Mocka-se só a
// borda dos cookies do Next (um pote em memória, como o navegador da pessoa).
vi.unmock("@/lib/auth");

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; ") }),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string, options?: { maxAge?: number }) => {
      if (options?.maxAge !== undefined && options.maxAge <= 0) jar.delete(name);
      else jar.set(name, value);
    },
    delete: (name: string) => jar.delete(name),
  }),
}));

const { requireLogin, signIn, signOut, signUp } = await import("@/lib/auth");
const { auth } = await import("@/lib/auth/better-auth");
const { changeOwnPassword } = await import("@/actions/auth");

const EMAIL = "conta@t.com";

function form(currentPassword: string, newPassword: string) {
  const data = new FormData();
  data.set("currentPassword", currentPassword);
  data.set("newPassword", newPassword);
  return data;
}

async function canSignIn(password: string) {
  await signOut();
  return (await signIn({ email: EMAIL, password })).ok;
}

beforeEach(async () => {
  jar.clear();
  await signUp({ email: EMAIL, password: "senha-antiga" });
});

describe("changeOwnPassword", () => {
  it("com a senha atual certa troca a senha: a nova entra e a antiga nao", async () => {
    const res = await changeOwnPassword(form("senha-antiga", "senha-nova"));

    expect(res).not.toHaveProperty("error");
    expect(res).toHaveProperty("success");
    expect(await canSignIn("senha-antiga")).toBe(false);
    expect(await canSignIn("senha-nova")).toBe(true);
  });

  it("encerra as outras sessoes da Conta e mantem a atual", async () => {
    const { headers } = await auth.api.signInEmail({
      body: { email: EMAIL, password: "senha-antiga" },
      returnHeaders: true,
    });
    const otherToken = headers
      .get("set-cookie")!
      .split(/,(?=\s*[\w.-]+=)/)
      .map((cookie) => cookie.trim().split(";")[0])
      .find((cookie) => cookie.includes("session_token"))!;
    const otherDevice = new Headers({ cookie: otherToken });
    expect(await auth.api.getSession({ headers: otherDevice })).not.toBeNull();

    await changeOwnPassword(form("senha-antiga", "senha-nova"));

    expect(
      await auth.api.getSession({ headers: otherDevice, query: { disableCookieCache: true } })
    ).toBeNull();
    expect(await requireLogin()).toHaveProperty("user");
  });

  it("senha atual errada e recusada e nada muda", async () => {
    const res = await changeOwnPassword(form("senha-errada", "senha-nova"));

    expect(res).toEqual({ error: "Senha atual incorreta" });
    expect(await canSignIn("senha-nova")).toBe(false);
    expect(await canSignIn("senha-antiga")).toBe(true);
  });

  it("senha nova com menos de 6 caracteres e recusada e nada muda", async () => {
    const res = await changeOwnPassword(form("senha-antiga", "12345"));

    expect(res).toEqual({ error: "Senha deve ter pelo menos 6 caracteres" });
    expect(await canSignIn("12345")).toBe(false);
    expect(await canSignIn("senha-antiga")).toBe(true);
  });

  it("sem sessao e recusada", async () => {
    await signOut();

    expect(await changeOwnPassword(form("senha-antiga", "senha-nova"))).toEqual({
      error: "Nao autenticado",
    });
    expect(await canSignIn("senha-antiga")).toBe(true);
  });
});
