import { describe, it, expect, vi, beforeEach } from "vitest";
import { testDb } from "@/test/db";
import { users } from "@/db/schema";

// O setup global mocka @/lib/auth para os testes das actions; aqui testamos o
// módulo de verdade, mockando só a borda da sessão (o cliente do Supabase).
vi.unmock("@/lib/auth");

const session = vi.hoisted(() => ({ sub: null as string | null }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getClaims: vi.fn(async () => ({
        data: session.sub ? { claims: { sub: session.sub } } : null,
      })),
    },
  })),
}));

const { getAccount, requireLogin, requireAdmin } = await import("@/lib/auth");

const ADMIN_ID = "00000000-0000-0000-0000-0000000000a1";
const COMUM_ID = "00000000-0000-0000-0000-0000000000c1";

beforeEach(async () => {
  session.sub = null;
  await testDb.insert(users).values([
    { id: ADMIN_ID, email: "a@a.com", name: "Ana", role: "admin" },
    { id: COMUM_ID, email: "c@c.com", name: "Caio", role: "player" },
  ]);
});

describe("getAccount", () => {
  it("sem sessao devolve null", async () => {
    expect(await getAccount()).toBeNull();
  });

  it("com sessao devolve id, papel e nome da Conta", async () => {
    session.sub = COMUM_ID;
    expect(await getAccount()).toEqual({ id: COMUM_ID, role: "player", name: "Caio" });
  });

  it("sessao de uma Conta sem perfil devolve null", async () => {
    session.sub = "00000000-0000-0000-0000-0000000000ff";
    expect(await getAccount()).toBeNull();
  });
});

describe("requireLogin", () => {
  it("sem sessao retorna erro de nao autenticado", async () => {
    expect(await requireLogin()).toEqual({ error: "Nao autenticado" });
  });

  it("com sessao de Conta Comum devolve o usuario", async () => {
    session.sub = COMUM_ID;
    expect(await requireLogin()).toEqual({ user: { id: COMUM_ID } });
  });
});

describe("requireAdmin", () => {
  it("sem sessao retorna erro de nao autenticado", async () => {
    expect(await requireAdmin()).toEqual({ error: "Nao autenticado" });
  });

  it("Conta Comum retorna erro de permissao", async () => {
    session.sub = COMUM_ID;
    expect(await requireAdmin()).toEqual({ error: "Apenas admins podem fazer isso" });
  });

  it("Admin devolve o usuario", async () => {
    session.sub = ADMIN_ID;
    expect(await requireAdmin()).toEqual({ user: { id: ADMIN_ID } });
  });
});
