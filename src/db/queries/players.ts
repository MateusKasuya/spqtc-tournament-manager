import { db } from "@/db";
import { players } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { unstable_cache } from "next/cache";

const playerListColumns = {
  id: players.id,
  name: players.name,
  nickname: players.nickname,
};

export const getAllPlayers = unstable_cache(
  async () => db.select(playerListColumns).from(players).orderBy(asc(players.name)),
  ["all-players"],
  { revalidate: 300, tags: ["players"] }
);

export async function getPlayerById(id: number) {
  const [player] = await db
    .select()
    .from(players)
    .where(eq(players.id, id));
  return player ?? null;
}

// Sem cache, para o vínculo com a Conta (Senha temporária) nunca vir velho.
export async function getAllPlayersWithAccount() {
  return db
    .select({ ...playerListColumns, accountId: players.userId })
    .from(players)
    .orderBy(asc(players.name));
}
