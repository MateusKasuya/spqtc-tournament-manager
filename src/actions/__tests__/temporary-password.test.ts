import { describe, it, expect, vi, beforeEach } from "vitest";
import { APIError } from "better-auth/api";
import { requireAdmin, setTemporaryPassword } from "@/lib/auth";
import { auth } from "@/lib/auth/better-auth";
import { generateTemporaryPassword } from "@/actions/accounts";
import { testDb } from "@/test/db";
import { credentials, users } from "@/db/schema";

// A action é testada com o Better Auth de verdade sobre o banco de teste: a Conta
// se cadastra, entra e sai pela API dele, como faria pelo app. Do módulo de
// autenticação só o exigir Admin fica mockado.
beforeEach(async () => {
  const real = await vi.importActual<typeof import("@/lib/auth/temporary-password")>(
    "@/lib/auth/temporary-password"
  );
  vi.mocked(setTemporaryPassword).mockImplementation(real.setTemporaryPassword);
});

const EMAIL = "conta@t.com";
const OLD_PASSWORD = "senha-antiga";

async function signUpAccount() {
  const { user } = await auth.api.signUpEmail({
    body: { email: EMAIL, password: OLD_PASSWORD, name: "Conta" },
  });
  return user.id;
}

async function canSignIn(password: string) {
  try {
    await auth.api.signInEmail({ body: { email: EMAIL, password } });
    return true;
  } catch (error) {
    if (error instanceof APIError) return false;
    throw error;
  }
}

// Só o cookie do token, sem o cache de 5 min: a sessão é conferida no banco.
async function signInAndKeepSessionCookie() {
  const { headers } = await auth.api.signInEmail({
    body: { email: EMAIL, password: OLD_PASSWORD },
    returnHeaders: true,
  });
  const tokenCookie = headers
    .get("set-cookie")!
    .split(/,(?=\s*[\w.-]+=)/)
    .map((cookie) => cookie.trim().split(";")[0])
    .find((cookie) => cookie.includes("session_token"))!;
  return new Headers({ cookie: tokenCookie });
}

describe("generateTemporaryPassword", () => {
  it("a Conta entra com a Senha temporaria e a senha antiga e recusada", async () => {
    const accountId = await signUpAccount();

    const res = await generateTemporaryPassword(accountId);

    expect(res).not.toHaveProperty("error");
    const { password } = res as { password: string };
    expect(await canSignIn(password)).toBe(true);
    expect(await canSignIn(OLD_PASSWORD)).toBe(false);
  });

  it("as sessoes que a Conta tinha sao encerradas", async () => {
    const accountId = await signUpAccount();
    const sessionCookie = await signInAndKeepSessionCookie();
    expect(await auth.api.getSession({ headers: sessionCookie })).not.toBeNull();

    await generateTemporaryPassword(accountId);

    expect(await auth.api.getSession({ headers: sessionCookie })).toBeNull();
  });

  it("a senha e legivel, muda a cada geracao e fica gravada so como hash bcrypt", async () => {
    const accountId = await signUpAccount();

    const first = (await generateTemporaryPassword(accountId)) as { password: string };
    const second = (await generateTemporaryPassword(accountId)) as { password: string };

    expect(first.password).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    expect(second.password).not.toBe(first.password);
    const stored = JSON.stringify(await testDb.select().from(credentials));
    expect(stored).not.toContain(second.password);
    expect(stored).toMatch(/"password":"\$2[aby]\$/);
  });

  it("Conta sem senha (importada sem par) passa a entrar com a Senha temporaria", async () => {
    await testDb.insert(users).values({
      id: "00000000-0000-0000-0000-0000000000a1", email: EMAIL, name: "Sem senha",
    });

    const res = (await generateTemporaryPassword("00000000-0000-0000-0000-0000000000a1")) as {
      password: string;
    };

    expect(await canSignIn(res.password)).toBe(true);
  });

  it("o Admin nao gera Senha temporaria para a propria Conta e nada muda", async () => {
    const accountId = await signUpAccount();
    vi.mocked(requireAdmin).mockResolvedValueOnce({ user: { id: accountId } });

    expect(await generateTemporaryPassword(accountId)).toEqual({
      error: "A Senha temporaria e para outra Conta; troque a sua em Minha conta",
    });
    expect(await canSignIn(OLD_PASSWORD)).toBe(true);
  });

  it("Conta que nao existe retorna erro", async () => {
    expect(await generateTemporaryPassword("00000000-0000-0000-0000-0000000000ff")).toEqual({
      error: "Conta nao encontrada",
    });
    expect(await generateTemporaryPassword("nao-e-uuid")).toHaveProperty("error");
  });
});
