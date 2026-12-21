import type { badges } from "@/db/schema";

// Insígnias gravadas ao Encerrar temporada (CONTEXT.md, ADR 0006): só o Pódio
// da temporada. Função pura: recebe o ranking final e devolve as Insígnias a gravar.

export const PODIUM_POSITIONS = 3;

export type BadgeType = (typeof badges.$inferSelect)["type"];

// Uma linha do ranking final, com a mesma agregação do ranking da temporada.
// Pontos já somados (com o Multiplicador e o bônus de Knockout).
export interface SeasonRankingRow {
  playerId: number;
  points: number;
  wins: number;
  bestPosition: number;
}

export interface SeasonBadgesInput {
  ranking: SeasonRankingRow[];
}

export interface SeasonBadge {
  playerId: number;
  type: BadgeType;
  position: number;
}

// Pontos têm até 2 casas: comparar em centésimos evita ruído de float da soma.
const hundredths = (points: number) => Math.round(points * 100);

// Quantos estão estritamente à frente: o empate total divide a posição e a
// seguinte pula (1, 2, 2, 4). O nome não desempata.
function isAhead(a: SeasonRankingRow, b: SeasonRankingRow) {
  const pa = hundredths(a.points);
  const pb = hundredths(b.points);
  if (pa !== pb) return pa > pb;
  if (a.wins !== b.wins) return a.wins > b.wins;
  return a.bestPosition < b.bestPosition;
}

function seasonPodium(ranking: SeasonRankingRow[]): SeasonBadge[] {
  return ranking
    .map((row) => ({
      playerId: row.playerId,
      type: "season_podium" as const,
      position: 1 + ranking.filter((other) => isAhead(other, row)).length,
    }))
    .filter((badge) => badge.position <= PODIUM_POSITIONS)
    .sort((a, b) => a.position - b.position || a.playerId - b.playerId);
}

export function seasonBadges({ ranking }: SeasonBadgesInput): SeasonBadge[] {
  return seasonPodium(ranking);
}

// Rótulo e ordem da Insígnia nas telas; o selo numérico é o PodiumMedal.
type BadgeDisplayKey = { position: number | null };

export const badgeLabel = (badge: BadgeDisplayKey) => `${badge.position}º lugar na temporada`;

export const compareBadges = (a: BadgeDisplayKey, b: BadgeDisplayKey) =>
  (a.position ?? 0) - (b.position ?? 0);
