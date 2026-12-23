import { cache } from "react";
import { cookies, headers } from "next/headers";
import { APIError } from "better-auth/api";
import { parseSetCookieHeader, toCookieOptions } from "better-auth/cookies";
import { auth } from "./better-auth";

// Único ponto de autenticação do app (ADR 0008): sessão atual, exigir login e
// exigir Admin, e entrar, cadastrar e sair. Por dentro é o Better Auth; a sessão
// vem do cookie de cache (5 min) e só então do banco.

export type Account = {
  id: string;
  role: "admin" | "player";
  name: string;
};

export const getAccount = cache(async (): Promise<Account | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const { id, role, name } = session.user;
  return { id, role: role === "admin" ? "admin" : "player", name };
});

export async function requireLogin() {
  const account = await getAccount();
  if (!account) return { error: "Nao autenticado" };
  return { user: { id: account.id } };
}

export async function requireAdmin() {
  const account = await getAccount();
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

// Recusa esperada do Better Auth (senha errada, e-mail já usado) vira { ok: false };
// o resto é falha de verdade e sobe.
async function attempt(call: () => Promise<{ headers: Headers }>): Promise<{ ok: boolean }> {
  try {
    const { headers: responseHeaders } = await call();
    await writeSessionCookies(responseHeaders);
    return { ok: true };
  } catch (error) {
    if (error instanceof APIError) return { ok: false };
    throw error;
  }
}

export async function signIn({ email, password }: Credentials) {
  return attempt(async () =>
    auth.api.signInEmail({ body: { email, password }, headers: await headers(), returnHeaders: true })
  );
}

// A Conta nasce Comum, com o nome igual à parte do e-mail antes do @, e já entra.
export async function signUp({ email, password }: Credentials) {
  return attempt(async () =>
    auth.api.signUpEmail({
      body: { email, password, name: email.split("@")[0] },
      headers: await headers(),
      returnHeaders: true,
    })
  );
}

export async function signOut() {
  await attempt(async () => auth.api.signOut({ headers: await headers(), returnHeaders: true }));
}

// Troca a senha da Conta da sessão atual, conferindo a senha atual. Senha atual
// errada (ou sem sessão) vira { ok: false } e nada muda.
export async function changePassword({
  currentPassword,
  newPassword,
}: {
  currentPassword: string;
  newPassword: string;
}) {
  return attempt(async () =>
    auth.api.changePassword({
      body: { currentPassword, newPassword },
      headers: await headers(),
      returnHeaders: true,
    })
  );
}
