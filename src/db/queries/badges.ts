import { db } from "@/db";
import { badges, seasons } from "@/db/schema";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { compareBadges, type BadgeType } from "@/lib/season-badges";

// Insígnias de um Jogador (perfil), da temporada mais recente para a mais antiga;
// na mesma temporada, o Pódio antes do Campeão da etapa final.
export async function getPlayerBadges(playerId: number) {
  const rows = await db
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
    .orderBy(desc(seasons.startDate), desc(seasons.id));
  // A ordem das temporadas vem do banco; dentro de cada uma, a das Insígnias.
  const seasonRank = new Map<number, number>();
  for (const row of rows) if (!seasonRank.has(row.seasonId)) seasonRank.set(row.seasonId, seasonRank.size);
  return rows.toSorted((a, b) => seasonRank.get(a.seasonId)! - seasonRank.get(b.seasonId)! || compareBadges(a, b));
}

// Um ícone da tabela do ranking: as Insígnias de mesmo tipo (e, no Pódio, mesma
// posição) de um Jogador, com as temporadas de cada uma para o tooltip.
export interface RankingBadgeGroup {
  type: BadgeType;
  position: number | null;
  count: number;
  seasons: { seasonId: number; seasonName: string }[];
}

// Insígnias de um conjunto de Jogadores (tabela do ranking), por playerId.
// Quem não tem Insígnia fica fora do resultado.
export async function getRankingBadges(playerIds: number[]): Promise<Record<number, RankingBadgeGroup[]>> {
  if (playerIds.length === 0) return {};

  const rows = await db
    .select({
      playerId: badges.playerId,
      type: badges.type,
      position: badges.position,
      seasonId: badges.seasonId,
      seasonName: seasons.name,
    })
    .from(badges)
    .innerJoin(seasons, eq(badges.seasonId, seasons.id))
    .where(inArray(badges.playerId, playerIds))
    .orderBy(asc(seasons.startDate), asc(seasons.id));

  const result: Record<number, RankingBadgeGroup[]> = {};
  for (const row of rows) {
    const groups = (result[row.playerId] ??= []);
    let group = groups.find((g) => g.type === row.type && g.position === row.position);
    if (!group) {
      group = { type: row.type, position: row.position, count: 0, seasons: [] };
      groups.push(group);
    }
    group.count += 1;
    group.seasons.push({ seasonId: row.seasonId, seasonName: row.seasonName });
  }
  for (const groups of Object.values(result)) {
    groups.sort(compareBadges);
  }
  return result;
}
