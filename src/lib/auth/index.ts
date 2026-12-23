import { cache } from "react";
import { cookies, headers } from "next/headers";
import { APIError } from "better-auth/api";
import { parseSetCookieHeader, toCookieOptions } from "better-auth/cookies";
import { auth } from "./better-auth";

export { setTemporaryPassword } from "./temporary-password";

// Único ponto de autenticação do app (ADR 0008), com o Better Auth por dentro.

export type Account = {
  id: string;
  role: "admin" | "player";
  name: string;
};

async function readAccount(fresh: boolean): Promise<Account | null> {
  const session = await auth.api.getSession({
    headers: await headers(),
    query: fresh ? { disableCookieCache: true } : undefined,
  });
  if (!session) return null;
  const { id, role, name } = session.user;
  return { id, role: role === "admin" ? "admin" : "player", name };
}

// Páginas: vale o cookie de cache da sessão (5 min), sem ir ao banco.
export const getAccount = cache(() => readAccount(false));

// Actions conferem a sessão no banco, ignorando o cache: Senha temporária e perda
// do papel Admin barram mutações na hora.
const getFreshAccount = cache(() => readAccount(true));

type Gate = { error: string } | { user: { id: string } };

export async function requireLogin(): Promise<Gate> {
  const account = await getFreshAccount();
  if (!account) return { error: "Nao autenticado" };
  return { user: { id: account.id } };
}

export async function requireAdmin(): Promise<Gate> {
  const account = await getFreshAccount();
  if (!account) return { error: "Nao autenticado" };
  if (account.role !== "admin") return { error: "Apenas admins podem fazer isso" };
  return { user: { id: account.id } };
}

type Credentials = { email: string; password: string };

// Leva ao navegador os cookies de sessão que o Better Auth devolveu. Só funciona
// numa action (ou route handler); quem chama é signIn, signUp e signOut.
async function writeSessionCookies(responseHeaders: Headers) {
  const setCookie = responseHeaders.get("set-cookie");
  if (!setCookie) return;
  const store = await cookies();
  for (const [name, attributes] of parseSetCookieHeader(setCookie)) {
    store.set(name, attributes.value, toCookieOptions(attributes));
  }
}

// Recusa esperada do Better Auth (senha errada, e-mail já usado) vira ok: false;
// o resto é falha de verdade e sobe.
async function attempt(
  call: () => Promise<{ headers: Headers }>
): Promise<{ ok: true } | { ok: false; code?: string }> {
  try {
    const { headers: responseHeaders } = await call();
    await writeSessionCookies(responseHeaders);
    return { ok: true };
  } catch (error) {
    if (error instanceof APIError) return { ok: false, code: error.body?.code };
    throw error;
  }
}

export async function signIn({ email, password }: Credentials): Promise<{ ok: boolean }> {
  const { ok } = await attempt(async () =>
    auth.api.signInEmail({ body: { email, password }, headers: await headers(), returnHeaders: true })
  );
  return { ok };
}

// A Conta nasce Comum, com o nome igual à parte do e-mail antes do @, e já entra.
export async function signUp({
  email,
  password,
}: Credentials): Promise<{ ok: true } | { ok: false; emailTaken: boolean }> {
  const result = await attempt(async () =>
    auth.api.signUpEmail({
      body: { email, password, name: email.split("@")[0] },
      headers: await headers(),
      returnHeaders: true,
    })
  );
  if (result.ok) return result;
  return { ok: false, emailTaken: result.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" };
}

export async function signOut() {
  await attempt(async () => auth.api.signOut({ headers: await headers(), returnHeaders: true }));
}

// Senha atual errada (ou sem sessão) vira { ok: false } e nada muda. As outras
// sessões da Conta são encerradas; a atual segue com o cookie novo.
export async function changePassword({
  currentPassword,
  newPassword,
}: {
  currentPassword: string;
  newPassword: string;
}) {
  const { ok } = await attempt(async () =>
    auth.api.changePassword({
      body: { currentPassword, newPassword, revokeOtherSessions: true },
      headers: await headers(),
      returnHeaders: true,
    })
  );
  return { ok };
}
