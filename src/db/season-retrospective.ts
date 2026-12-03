// Loader da retrospectiva da temporada (#179): lê, numa transação read only, as
// linhas que buildSeasonRetrospective (src/lib/season-retrospective.ts) calcula.
// Recebe a conexão Drizzle (postgres-js no script, pglite nos testes), como a
// conferência do banco, porque roda fora do Next.js.

import { and, asc, eq, inArray, isNotNull, min } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { participants, players, prizeStructures, seasons, tournaments, transactions } from "@/db/schema";
import type { RetrospectiveInput } from "@/lib/season-retrospective";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- qualquer driver/schema Drizzle de Postgres
export type RetrospectiveConnection = PgDatabase<PgQueryResultHKT, any>;

export async function loadSeasonRetrospectiveInput(
  db: RetrospectiveConnection,
  seasonId: number
): Promise<RetrospectiveInput | null> {
  return db.transaction(
    async (tx) => {
      const [season] = await tx.select({ name: seasons.name }).from(seasons).where(eq(seasons.id, seasonId));
      if (!season) return null;

      const tournamentRows = await tx
        .select()
        .from(tournaments)
        .where(and(eq(tournaments.seasonId, seasonId), eq(tournaments.status, "finished")))
        .orderBy(asc(tournaments.date), asc(tournaments.id));
      const ids = tournamentRows.map((t) => t.id);
      if (ids.length === 0) return { seasonName: season.name, players: [], tournaments: [], entries: [], knockouts: [] };

      const [structureRows, participantRows, startRows, knockoutRows] = await Promise.all([
        tx
          .select()
          .from(prizeStructures)
          .where(inArray(prizeStructures.tournamentId, ids))
          .orderBy(asc(prizeStructures.position)),
        tx.select().from(participants).where(inArray(participants.tournamentId, ids)).orderBy(asc(participants.id)),
        tx
          .select({ tournamentId: transactions.tournamentId, startedAt: min(transactions.createdAt) })
          .from(transactions)
          .where(and(inArray(transactions.tournamentId, ids), eq(transactions.type, "buy_in")))
          .groupBy(transactions.tournamentId),
        tx
          .select({
            tournamentId: transactions.tournamentId,
            eliminatorPlayerId: transactions.playerId,
            victimParticipantId: transactions.relatedParticipantId,
          })
          .from(transactions)
          .where(
            and(
              inArray(transactions.tournamentId, ids),
              eq(transactions.type, "bounty_earned"),
              isNotNull(transactions.relatedParticipantId)
            )
          )
          .orderBy(asc(transactions.id)),
      ]);

      const playerIds = [...new Set(participantRows.map((p) => p.playerId))];
      const playerRows =
        playerIds.length === 0
          ? []
          : await tx
              .select({ id: players.id, name: players.name, nickname: players.nickname })
              .from(players)
              .where(inArray(players.id, playerIds))
              .orderBy(asc(players.id));

      // min() do drizzle volta como Date no postgres-js e string no pglite.
      const startedAtBy = new Map(
        startRows.map((r) => [r.tournamentId, r.startedAt === null ? null : new Date(r.startedAt)])
      );

      return {
        seasonName: season.name,
        players: playerRows,
        tournaments: tournamentRows.map((t) => ({
          id: t.id,
          name: t.name,
          date: t.date,
          tournamentType: t.tournamentType,
          buyInAmount: t.buyInAmount,
          rebuyAmount: t.rebuyAmount,
          addonAmount: t.addonAmount,
          rankingFeeAmount: t.rankingFeeAmount,
          bountyPercentage: t.bountyPercentage,
          pointsMultiplierHundredths: t.pointsMultiplierHundredths,
          prizeStructure: structureRows
            .filter((s) => s.tournamentId === t.id)
            .map((s) => ({ position: s.position, percentage: Number(s.percentage) })),
          startedAt: startedAtBy.get(t.id) ?? null,
        })),
        entries: participantRows.map((p) => ({
          participantId: p.id,
          tournamentId: p.tournamentId,
          playerId: p.playerId,
          buyInPaid: p.buyInPaid,
          rebuyCount: p.rebuyCount,
          addonCount: p.addonCount,
          finishPosition: p.finishPosition,
          pointsEarned: Number(p.pointsEarned),
          prizeAmount: p.prizeAmount,
          currentBounty: p.currentBounty,
          bountiesCollected: p.bountiesCollected,
          eliminatedAt: p.eliminatedAt,
        })),
        knockouts: knockoutRows.map((k) => ({
          tournamentId: k.tournamentId,
          eliminatorPlayerId: k.eliminatorPlayerId,
          victimParticipantId: k.victimParticipantId!,
        })),
      };
    },
    { accessMode: "read only" }
  );
}

// Temporada pelo id ou pelo nome exato.
export async function findSeasonId(db: RetrospectiveConnection, idOrName: string): Promise<number | null> {
  const byId = /^\d+$/.test(idOrName) ? Number(idOrName) : null;
  const [row] = await db
    .select({ id: seasons.id })
    .from(seasons)
    .where(byId !== null ? eq(seasons.id, byId) : eq(seasons.name, idOrName));
  return row?.id ?? null;
}
