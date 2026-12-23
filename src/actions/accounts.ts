"use server";

import { z } from "zod";
import { requireAdmin, setTemporaryPassword } from "@/lib/auth";

// Senha temporária (CONTEXT.md, Acesso): devolvida uma única vez para o Admin repassar.
export async function generateTemporaryPassword(accountId: string) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const parsed = z.guid("Conta invalida").safeParse(accountId);
  if (!parsed.success) return { error: parsed.error.issues[0].message };


  if (parsed.data === auth.user.id) {
    return { error: "A Senha temporaria e para outra Conta; troque a sua em Minha conta" };
  }

  const result = await setTemporaryPassword(parsed.data);
  if (!result) return { error: "Conta nao encontrada" };

  return { success: "Senha temporaria gerada", password: result.password };
}
