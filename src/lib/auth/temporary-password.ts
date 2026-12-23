import { randomInt, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { credentials, sessions, users } from "@/db/schema";
import { auth } from "./better-auth";

// Sem os caracteres que se confundem ao ditar ou ler (0/o, 1/l/i).
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const GROUPS = 3;
const GROUP_LENGTH = 4;

function randomPassword() {
  const group = () =>
    Array.from({ length: GROUP_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return Array.from({ length: GROUPS }, group).join("-");
}

// Senha e sessões mudam juntas: uma Senha temporária nunca convive com as sessões antigas.
export async function setTemporaryPassword(accountId: string): Promise<{ password: string } | null> {
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, accountId));
  if (!user) return null;

  const password = randomPassword();
  const hash = await (await auth.$context).password.hash(password);

  await db.transaction(async (tx) => {
    const updated = await tx
      .update(credentials)
      .set({ password: hash, updatedAt: new Date() })
      .where(and(eq(credentials.userId, accountId), eq(credentials.providerId, "credential")))
      .returning({ id: credentials.id });
    if (updated.length === 0) {
      await tx.insert(credentials).values({
        id: randomUUID(),
        userId: accountId,
        providerId: "credential",
        accountId,
        password: hash,
      });
    }
    await tx.delete(sessions).where(eq(sessions.userId, accountId));
  });
  return { password };
}
