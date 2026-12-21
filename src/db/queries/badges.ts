import { db } from "@/db";
import { badges, seasons } from "@/db/schema";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { compareBadges } from "@/lib/season-badges";

// Insígnias de um Jogador (perfil), da temporada mais recente para a mais antiga;
// na mesma temporada, por posição.
export async function getPlayerBadges(playerId: number) {
  const rows = await db
    .select({
      seasonId: badges.seasonId,
      seasonName: seasons.name,
      type: badges.type,
      position: badges.position,
    })
    .from(badges)
    .innerJoin(seasons, eq(badges.seasonId, seasons.id))
    // Só o Pódio (ADR 0007): ignora um Campeão da etapa final que a migration
    // 0013 ainda não apagou.
    .where(and(eq(badges.playerId, playerId), isNotNull(badges.position)))
    .orderBy(desc(seasons.startDate), desc(seasons.id));
  // A ordem das temporadas vem do banco; dentro de cada uma, a das Insígnias.
  const seasonRank = new Map<number, number>();
  for (const row of rows) if (!seasonRank.has(row.seasonId)) seasonRank.set(row.seasonId, seasonRank.size);
  return rows.toSorted((a, b) => seasonRank.get(a.seasonId)! - seasonRank.get(b.seasonId)! || compareBadges(a, b));
}

// Um selo de Insígnia ao lado do nome: as Insígnias de mesma posição do Pódio de
// um Jogador, com as temporadas de cada uma para o tooltip.
export interface BadgeGroup {
  position: number;
  count: number;
  seasons: { seasonId: number; seasonName: string }[];
}

// Insígnias de todos os Jogadores, por playerId, para os selos ao lado do nome
// em qualquer tela. Quem não tem Insígnia fica fora do resultado. A tabela é
// pequena (no máximo uns 3 por temporada), então vai inteira.
export async function getBadgeGroups(): Promise<Record<number, BadgeGroup[]>> {
  const rows = await db
    .select({
      playerId: badges.playerId,
      position: badges.position,
      seasonId: badges.seasonId,
      seasonName: seasons.name,
    })
    .from(badges)
    .innerJoin(seasons, eq(badges.seasonId, seasons.id))
    .orderBy(asc(seasons.startDate), asc(seasons.id));

  const result: Record<number, BadgeGroup[]> = {};
  for (const row of rows) {
    if (row.position === null) continue;
    const groups = (result[row.playerId] ??= []);
    let group = groups.find((g) => g.position === row.position);
    if (!group) {
      group = { position: row.position, count: 0, seasons: [] };
      groups.push(group);
    }
    group.count += 1;
    group.seasons.push({ seasonId: row.seasonId, seasonName: row.seasonName });
  }
  for (const groups of Object.values(result)) {
    groups.sort((a, b) => a.position - b.position);
  }
  return result;
}

// Versão em cache para o layout: Encerrar e Reabrir temporada invalidam a tag.
export const getCachedBadgeGroups = unstable_cache(getBadgeGroups, ["badge-groups"], {
  revalidate: 300,
  tags: ["ranking"],
});
