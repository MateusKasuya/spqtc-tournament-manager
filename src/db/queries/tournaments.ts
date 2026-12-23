import { db } from "@/db";
import { tournaments, seasons, blindStructures, prizeStructures } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { MESA_CONFIG_COLUMNS, type MesaConfigKey } from "@/lib/mesa-snapshot";
import { statusAllows, type StatusRule } from "@/lib/tournament-status";
import { SEASON_CLOSED_ERROR } from "@/lib/season-status";
import { isSeasonClosed } from "@/db/queries/seasons";
import type { LedgerExecutor } from "@/db/ledger/knockout-ledger";

export async function getTournaments() {
  return db
    .select({
      id: tournaments.id,
      name: tournaments.name,
      date: tournaments.date,
      status: tournaments.status,
      buyInAmount: tournaments.buyInAmount,
      seasonId: tournaments.seasonId,
      seasonName: seasons.name,
      pointsMultiplierHundredths: tournaments.pointsMultiplierHundredths,
    })
    .from(tournaments)
    .leftJoin(seasons, eq(tournaments.seasonId, seasons.id))
    .orderBy(desc(tournaments.date));
}

export async function getTournamentsBySeasonId(seasonId: number) {
  return db
    .select()
    .from(tournaments)
    .where(eq(tournaments.seasonId, seasonId))
    .orderBy(desc(tournaments.date));
}

export async function getTournamentById(id: number) {
  const [tournament] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, id));
  return tournament ?? null;
}

type Tournament = typeof tournaments.$inferSelect;

// Precondições do torneio comuns às actions, na leitura de fora e na releitura
// sob trava: o Status pela regra e a Trava da temporada encerrada.
export async function tournamentPreconditionError(
  executor: LedgerExecutor,
  tournament: Tournament,
  rule: StatusRule
): Promise<string | null> {
  if (!statusAllows(rule, tournament.status)) return rule.error;
  if (await isSeasonClosed(executor, tournament.seasonId)) return SEASON_CLOSED_ERROR;
  return null;
}

// Torneio para uma action que exige um Status do torneio (regra em
// `STATUS_RULES`) e uma temporada aberta: devolve o torneio ou a recusa em
// pt-BR para a action repassar.
export async function getTournamentRequiringStatus(
  id: number,
  rule: StatusRule
): Promise<{ tournament: Tournament } | { error: string }> {
  const tournament = await getTournamentById(id);
  if (!tournament) return { error: "Torneio nao encontrado" };
  const error = await tournamentPreconditionError(db, tournament, rule);
  if (error) return { error };
  return { tournament };
}

// Projeção das sete colunas do Relógio do torneio: o `ClockState` do núcleo
// mapeia um-para-um nelas. Única declaração do shape no lado do banco.
export const clockStateColumns = {
  currentBlindLevel: tournaments.currentBlindLevel,
  timerRunning: tournaments.timerRunning,
  timerRemainingSecs: tournaments.timerRemainingSecs,
  timerStartedAt: tournaments.timerStartedAt,
  breakActive: tournaments.breakActive,
  levelRemainingSecs: tournaments.levelRemainingSecs,
  breakTotalSecs: tournaments.breakTotalSecs,
} as const;

// Projeção da configuração do torneio que a mesa ao vivo usa, derivada de
// `MESA_CONFIG_COLUMNS`, com a versão da mesa (`getMesaVersion`). O Relógio fica
// em `clockStateColumns`.
const mesaTournamentColumns = {
  id: tournaments.id,
  mesaVersion: tournaments.mesaVersion,
  ...(Object.fromEntries(
    (Object.keys(MESA_CONFIG_COLUMNS) as MesaConfigKey[]).map((key) => [key, tournaments[key]])
  ) as { [K in MesaConfigKey]: (typeof tournaments)[K] }),
};

// Leitura mínima que a Mesa ao vivo faz a cada 3 s: só a versão da mesa.
export async function getMesaVersion(tournamentId: number) {
  const [row] = await db
    .select({ mesaVersion: tournaments.mesaVersion })
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId));
  return row?.mesaVersion ?? null;
}

export async function getMesaTournament(tournamentId: number) {
  const [tournament] = await db
    .select({ ...mesaTournamentColumns, ...clockStateColumns })
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId));
  return tournament ?? null;
}

const mesaLevelColumns = {
  level: blindStructures.level,
  smallBlind: blindStructures.smallBlind,
  bigBlind: blindStructures.bigBlind,
  ante: blindStructures.ante,
  durationMinutes: blindStructures.durationMinutes,
  isBreak: blindStructures.isBreak,
  isAddonLevel: blindStructures.isAddonLevel,
  isBigAnte: blindStructures.isBigAnte,
} as const;

export async function getMesaLevels(tournamentId: number) {
  return db
    .select(mesaLevelColumns)
    .from(blindStructures)
    .where(eq(blindStructures.tournamentId, tournamentId))
    .orderBy(blindStructures.level);
}

// Estrutura de prêmios da mesa: o percentual vem do banco como texto (numeric).
export async function getMesaPrizeStructure(tournamentId: number) {
  const rows = await db
    .select({ position: prizeStructures.position, percentage: prizeStructures.percentage })
    .from(prizeStructures)
    .where(eq(prizeStructures.tournamentId, tournamentId))
    .orderBy(prizeStructures.position);
  return rows.map((r) => ({ position: r.position, percentage: Number(r.percentage) }));
}

// Níveis como o núcleo do Relógio os recebe (`ClockLevel`).
export async function getClockLevels(tournamentId: number) {
  return db
    .select({ level: blindStructures.level, durationMinutes: blindStructures.durationMinutes, isBreak: blindStructures.isBreak })
    .from(blindStructures)
    .where(eq(blindStructures.tournamentId, tournamentId));
}

export async function getBlindStructure(tournamentId: number) {
  return db
    .select()
    .from(blindStructures)
    .where(eq(blindStructures.tournamentId, tournamentId))
    .orderBy(blindStructures.level);
}

export async function getPrizeStructure(tournamentId: number) {
  return db
    .select()
    .from(prizeStructures)
    .where(eq(prizeStructures.tournamentId, tournamentId))
    .orderBy(prizeStructures.position);
}

