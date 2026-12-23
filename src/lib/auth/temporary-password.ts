import { randomInt } from "node:crypto";
import { auth } from "./better-auth";

// Parte do módulo de autenticação que gera a Senha temporária (CONTEXT.md,
// Acesso). Quem confere que é um Admin é a action.

// Sem os caracteres que se confundem ao ditar ou ler (0/o, 1/l/i).
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const GROUPS = 3;
const GROUP_LENGTH = 4;

function randomPassword() {
  const group = () =>
    Array.from({ length: GROUP_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return Array.from({ length: GROUPS }, group).join("-");
}

// Troca a senha da Conta por uma Senha temporária e encerra as sessões dela. A
// senha em claro só existe no retorno; no banco fica o hash bcrypt. Devolve null
// se a Conta não existe.
export async function setTemporaryPassword(accountId: string): Promise<{ password: string } | null> {
  const ctx = await auth.$context;
  const user = await ctx.internalAdapter.findUserById(accountId);
  if (!user) return null;

  const password = randomPassword();
  const hash = await ctx.password.hash(password);
  if (await ctx.internalAdapter.findCredentialAccount(accountId)) {
    await ctx.internalAdapter.updatePassword(accountId, hash);
  } else {
    await ctx.internalAdapter.createAccount({
      userId: accountId,
      providerId: "credential",
      accountId,
      password: hash,
    });
  }
  await ctx.internalAdapter.deleteUserSessions(accountId);
  return { password };
}
