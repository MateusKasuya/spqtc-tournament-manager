// Insígnias gravadas ao Encerrar temporada (CONTEXT.md, ADR 0006). Função pura:
// recebe o ranking final da temporada e devolve as Insígnias a gravar.

export const PODIUM_POSITIONS = 3;

export type BadgeType = "season_podium" | "final_stage_champion";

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
  position: number | null;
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

export function seasonBadges({ ranking }: SeasonBadgesInput): SeasonBadge[] {
  return ranking
    .map((row) => ({
      playerId: row.playerId,
      type: "season_podium" as const,
      position: 1 + ranking.filter((other) => isAhead(other, row)).length,
    }))
    .filter((badge) => badge.position <= PODIUM_POSITIONS)
    .sort((a, b) => a.position - b.position || a.playerId - b.playerId);
}

const PODIUM_ICONS = ["🥇", "🥈", "🥉"];

// Ícone e rótulo de uma Insígnia nas telas (perfil e ranking).
export function badgeIcon(badge: { type: BadgeType; position: number | null }) {
  if (badge.type === "final_stage_champion") return "🏆";
  return PODIUM_ICONS[(badge.position ?? 1) - 1] ?? "🏅";
}

export function badgeLabel(badge: { type: BadgeType; position: number | null }) {
  if (badge.type === "final_stage_champion") return "Campeão da etapa final";
  return `${badge.position}º lugar na temporada`;
}
