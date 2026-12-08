import type { badges } from "@/db/schema";

// Insígnias gravadas ao Encerrar temporada (CONTEXT.md, ADR 0006). Função pura:
// recebe o ranking final e as etapas Encerradas da temporada e devolve as
// Insígnias a gravar.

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

// Uma etapa Encerrada da temporada. `finishedAt` é nulo nos torneios Encerrados
// antes de o campo existir; `championPlayerId` é quem tem a Posição final 1
// (inclusive por acordo, ADR 0005), nulo se ninguém tem.
export interface FinishedStage {
  tournamentId: number;
  date: Date;
  finishedAt: Date | null;
  championPlayerId: number | null;
}

export interface SeasonBadgesInput {
  ranking: SeasonRankingRow[];
  stages: FinishedStage[];
}

export interface SeasonBadge {
  playerId: number;
  type: BadgeType;
  position: number | null;
  // A Etapa final, no Campeão da etapa final.
  tournamentId?: number;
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

// A data do torneio guarda a hora; "mesma data" é o mesmo dia no fuso do clube.
const stageDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });

// Ordem das etapas Encerradas: por dia; no mesmo dia, a Encerrada por último,
// com as antigas sem `finishedAt` antes das que têm; entre essas, o maior id.
function compareStages(a: FinishedStage, b: FinishedStage) {
  const dayA = stageDay.format(a.date);
  const dayB = stageDay.format(b.date);
  if (dayA !== dayB) return dayA < dayB ? -1 : 1;
  const finishedA = a.finishedAt?.getTime() ?? -Infinity;
  const finishedB = b.finishedAt?.getTime() ?? -Infinity;
  if (finishedA !== finishedB) return finishedA - finishedB;
  return a.tournamentId - b.tournamentId;
}

function finalStageChampion(stages: FinishedStage[]): SeasonBadge[] {
  const finalStage = stages.toSorted(compareStages).at(-1);
  if (!finalStage || finalStage.championPlayerId === null) return [];
  return [{
    playerId: finalStage.championPlayerId,
    type: "final_stage_champion",
    position: null,
    tournamentId: finalStage.tournamentId,
  }];
}

export function seasonBadges({ ranking, stages }: SeasonBadgesInput): SeasonBadge[] {
  return [...seasonPodium(ranking), ...finalStageChampion(stages)];
}

const PODIUM_ICONS = ["🥇", "🥈", "🥉"];

type BadgeDisplayKey = { type: BadgeType; position: number | null };

// Como cada tipo de Insígnia aparece nas telas (perfil e ranking): ícone,
// rótulo e ordem (o Pódio, por posição, antes do Campeão da etapa final).
const BADGE_DISPLAY: Record<BadgeType, {
  icon: (position: number | null) => string;
  label: (position: number | null) => string;
  order: (position: number | null) => number;
}> = {
  season_podium: {
    icon: (position) => PODIUM_ICONS[(position ?? 1) - 1] ?? "🏅",
    label: (position) => `${position}º lugar na temporada`,
    order: (position) => position ?? 0,
  },
  final_stage_champion: {
    icon: () => "🏆",
    label: () => "Campeao da etapa final",
    order: () => PODIUM_POSITIONS + 1,
  },
};

export const badgeIcon = (badge: BadgeDisplayKey) => BADGE_DISPLAY[badge.type].icon(badge.position);

export const badgeLabel = (badge: BadgeDisplayKey) => BADGE_DISPLAY[badge.type].label(badge.position);

export const compareBadges = (a: BadgeDisplayKey, b: BadgeDisplayKey) =>
  BADGE_DISPLAY[a.type].order(a.position) - BADGE_DISPLAY[b.type].order(b.position);
