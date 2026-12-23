import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { testDb } from "@/test/db";
import { credentials, sessions, users } from "@/db/schema";

// O setup global mocka @/lib/auth para os testes das actions; aqui testamos o
// módulo de verdade, sobre o banco de teste, mockando só a borda dos cookies do
// Next (um pote de cookies em memória, como o navegador de uma pessoa).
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

const { auth } = await import("@/lib/auth/better-auth");
const { getAccount, requireLogin, requireAdmin, signIn, signUp, signOut } = await import(
  "@/lib/auth"
);
const { refreshSession } = await import("@/lib/auth/proxy");
const { NextRequest } = await import("next/server");

const DAY_MS = 24 * 60 * 60 * 1000;

beforeEach(() => {
  jar.clear();
});

describe("cadastro", () => {
  it("cria a Conta com papel Comum e o nome antes do @, e ja entra", async () => {
    expect(await signUp({ email: "novo.jogador@t.com", password: "segredo1" })).toEqual({ ok: true });

    const account = await getAccount();
    expect(account).toMatchObject({ role: "player", name: "novo.jogador" });
    const [user] = await testDb.select().from(users).where(eq(users.email, "novo.jogador@t.com"));
    expect(user.id).toBe(account!.id);
    expect(user.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("grava a senha em bcrypt", async () => {
    await signUp({ email: "b@t.com", password: "segredo1" });

    const [credential] = await testDb.select().from(credentials);
    expect(credential.password).toMatch(/^\$2[aby]\$/);
    expect(await bcrypt.compare("segredo1", credential.password!)).toBe(true);
  });

  it("e-mail ja cadastrado e recusado", async () => {
    await signUp({ email: "dup@t.com", password: "segredo1" });
    await signOut();
    expect(await signUp({ email: "dup@t.com", password: "outra-senha" })).toEqual({
      ok: false,
      emailTaken: true,
    });
  });

  it("pela action, e-mail ja cadastrado tem mensagem propria", async () => {
    const { signup } = await import("@/actions/auth");
    await signUp({ email: "dup2@t.com", password: "segredo1" });
    await signOut();
    const data = new FormData();
    data.set("email", "dup2@t.com");
    data.set("password", "outra-senha");

    expect(await signup(data)).toEqual({ error: "Email ja cadastrado" });
  });

  it("a sessao vale 30 dias", async () => {
    await signUp({ email: "s@t.com", password: "segredo1" });

    const [session] = await testDb.select().from(sessions);
    const days = (session.expiresAt.getTime() - Date.now()) / DAY_MS;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);
  });
});

describe("entrar e sair", () => {
  beforeEach(async () => {
    await signUp({ email: "c@t.com", password: "segredo1" });
    await signOut();
  });

  it("senha certa entra", async () => {
    expect(await signIn({ email: "c@t.com", password: "segredo1" })).toEqual({ ok: true });
    expect(await getAccount()).toMatchObject({ name: "c", role: "player" });
  });

  it("senha errada nao entra", async () => {
    expect(await signIn({ email: "c@t.com", password: "errada1" })).toEqual({ ok: false });
    expect(await getAccount()).toBeNull();
  });

  it("sair encerra a sessao", async () => {
    await signIn({ email: "c@t.com", password: "segredo1" });
    await signOut();
    expect(await getAccount()).toBeNull();
    expect(await testDb.select().from(sessions)).toHaveLength(0);
  });

  it("entra com um hash bcrypt gravado fora do app (Contas importadas)", async () => {
    const id = "00000000-0000-0000-0000-0000000000d1";
    await testDb.insert(users).values({ id, email: "d@t.com", name: "Duda" });
    await testDb.insert(credentials).values({
      id: "00000000-0000-0000-0000-0000000000e1",
      userId: id,
      accountId: id,
      providerId: "credential",
      // Hash $2a$ como os do Supabase, da senha "senha-antiga".
      password: "$2a$10$9cK4PRiyK62.ONOMuRW.7e7kw/5dBjBeGYmVTOAhN1P/j.ze0lWbS",
    });

    expect(await signIn({ email: "d@t.com", password: "senha-antiga" })).toEqual({ ok: true });
    expect(await getAccount()).toEqual({ id, role: "player", name: "Duda" });
  });
});

describe("getAccount, requireLogin e requireAdmin", () => {
  it("sem sessao nao ha Conta", async () => {
    expect(await getAccount()).toBeNull();
    expect(await requireLogin()).toEqual({ error: "Nao autenticado" });
    expect(await requireAdmin()).toEqual({ error: "Nao autenticado" });
  });

  it("Conta Comum passa no exigir login e e barrada no exigir Admin", async () => {
    await signUp({ email: "comum@t.com", password: "segredo1" });
    const account = await getAccount();

    expect(await requireLogin()).toEqual({ user: { id: account!.id } });
    expect(await requireAdmin()).toEqual({ error: "Apenas admins podem fazer isso" });
  });

  it("Admin passa no exigir Admin", async () => {
    await signUp({ email: "admin@t.com", password: "segredo1" });
    await signOut();
    await testDb.update(users).set({ role: "admin" }).where(eq(users.email, "admin@t.com"));
    await signIn({ email: "admin@t.com", password: "segredo1" });

    const account = await getAccount();
    expect(account).toMatchObject({ role: "admin", name: "admin" });
    expect(await requireAdmin()).toEqual({ user: { id: account!.id } });
  });
});

describe("exigir login e Admin conferem a sessao no banco, apesar do cache de 5 min", () => {
  it("quem perde o papel Admin e barrado na hora, mesmo com o cookie de cache", async () => {
    await signUp({ email: "ex-admin@t.com", password: "segredo1" });
    await signOut();
    await testDb.update(users).set({ role: "admin" }).where(eq(users.email, "ex-admin@t.com"));
    await signIn({ email: "ex-admin@t.com", password: "segredo1" });
    expect([...jar.keys()].some((name) => name.includes("session_data"))).toBe(true);

    await testDb.update(users).set({ role: "player" }).where(eq(users.email, "ex-admin@t.com"));

    expect(await requireAdmin()).toEqual({ error: "Apenas admins podem fazer isso" });
  });

  it("sessao encerrada no banco (Senha temporaria) e barrada na hora, mesmo com o cookie de cache", async () => {
    await signUp({ email: "encerrada@t.com", password: "segredo1" });
    expect([...jar.keys()].some((name) => name.includes("session_data"))).toBe(true);

    await testDb.delete(sessions);

    expect(await requireLogin()).toEqual({ error: "Nao autenticado" });
    expect(await requireAdmin()).toEqual({ error: "Nao autenticado" });
  });
});

describe("barreira de rotas (refreshSession)", () => {
  function requestWithJar() {
    const cookie = [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
    return new NextRequest("http://localhost/dashboard", { headers: { cookie } });
  }

  it("sem cookie de sessao nao ha ninguem logado", async () => {
    expect((await refreshSession(requestWithJar())).signedIn).toBe(false);
  });

  it("com a sessao de quem entrou ha alguem logado", async () => {
    await signUp({ email: "p@t.com", password: "segredo1" });
    expect((await refreshSession(requestWithJar())).signedIn).toBe(true);
  });

  it("sessao vencida (30 dias sem uso) nao vale, passado o cache de 5 min", async () => {
    await signUp({ email: "q@t.com", password: "segredo1" });
    await testDb.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) });
    for (const name of jar.keys()) if (name.includes("session_data")) jar.delete(name);

    expect((await refreshSession(requestWithJar())).signedIn).toBe(false);
  });

  it("banco que nao responde a tempo: a sessao fica sem conferir, sem travar a rota", async () => {
    vi.spyOn(auth.api, "getSession").mockReturnValueOnce(new Promise(() => {}) as never);

    const { signedIn } = await refreshSession(requestWithJar(), { timeoutMs: 10 });

    expect(signedIn).toBeNull();
  });
});
