import { db } from "@/db";
import { badges, seasons } from "@/db/schema";
import { asc, desc, eq } from "drizzle-orm";

// Insígnias de um Jogador (perfil), da temporada mais recente para a mais antiga.
export async function getPlayerBadges(playerId: number) {
  return db
    .select({
      seasonId: badges.seasonId,
      seasonName: seasons.name,
      type: badges.type,
      position: badges.position,
      tournamentId: badges.tournamentId,
    })
    .from(badges)
    .innerJoin(seasons, eq(badges.seasonId, seasons.id))
    .where(eq(badges.playerId, playerId))
    .orderBy(desc(seasons.startDate), desc(seasons.id), asc(badges.type), asc(badges.position));
}
