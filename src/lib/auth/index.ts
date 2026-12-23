import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createClient } from "@/lib/supabase/server";

// Único ponto de autenticação do app (ADR 0008): sessão atual, exigir login e
// exigir Admin. Por dentro a sessão ainda é do Supabase; o perfil e o papel vêm
// do banco pelo Drizzle.

export type Account = {
  id: string;
  role: "admin" | "player";
  name: string;
};

async function getSessionUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ?? null;
}

export const getAccount = cache(async (): Promise<Account | null> => {
  const userId = await getSessionUserId();
  if (!userId) return null;

  const [account] = await db
    .select({ id: users.id, role: users.role, name: users.name })
    .from(users)
    .where(eq(users.id, userId));
  return account ?? null;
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

export async function signIn(credentials: Credentials): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(credentials);
  return { ok: !error };
}

// signedIn falso: a Conta foi criada, mas o login espera a confirmação do e-mail.
export async function signUp(
  credentials: Credentials
): Promise<{ ok: false } | { ok: true; signedIn: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp(credentials);
  if (error) return { ok: false };
  return { ok: true, signedIn: Boolean(data.session) };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
}

export async function confirmEmailCode(code: string): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) console.error("auth callback exchange failed", error);
  return { ok: !error };
}
