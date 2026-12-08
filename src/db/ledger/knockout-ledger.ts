// Adapter do Ledger de Knockout: persistência de eventos ligada à transação do
// chamador. Sem auth, sem revalidate, nunca abre a própria transação.
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { and, count, desc, eq, inArray, ne, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { participants, tournaments, transactions } from "@/db/schema";
import {
  planKnockout,
  planUndo,
  finalPositions,
  LedgerStateChangedError,
  type KnockoutEvent,
  type KnockoutPlan,
  type LedgerSnapshot,
  type UndoRequest,
} from "@/lib/knockout-ledger";
import type { StatusRule } from "@/lib/tournament-status";
import { tournamentPreconditionError } from "@/db/queries/tournaments";

export type LedgerExecutor = PgDatabase<PgQueryResultHKT, typeof schema>;

export async function loadKnockoutSnapshot(executor: LedgerExecutor, tournamentId: number): Promise<LedgerSnapshot | null> {
  const [tournament] = await executor
    .select({
      status: tournaments.status,
      tournamentType: tournaments.tournamentType,
      buyInAmount: tournaments.buyInAmount,
      rankingFeeAmount: tournaments.rankingFeeAmount,
      rebuyAmount: tournaments.rebuyAmount,
      maxRebuys: tournaments.maxRebuys,
      bountyPercentage: tournaments.bountyPercentage,
    })
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId));
  if (!tournament) return null;
  const { status: tournamentStatus, ...rules } = tournament;

  const parts = await executor
    .select({
      id: participants.id,
      playerId: participants.playerId,
      status: participants.status,
      buyInPaid: participants.buyInPaid,
      finishPosition: participants.finishPosition,
      dealPosition: participants.dealPosition,
      rebuyCount: participants.rebuyCount,
      currentBounty: participants.currentBounty,
      bountiesCollected: participants.bountiesCollected,
      eliminatedByIds: participants.eliminatedByIds,
      eliminatedAt: participants.eliminatedAt,
    })
    .from(participants)
    .where(eq(participants.tournamentId, tournamentId))
    .orderBy(participants.id);

  // created_at é timestamptz com microssegundos; lido como texto para que a
  // identidade do evento (ADR 0001) nunca passe por um Date de milissegundos.
  const rows = await executor
    .select({
      id: transactions.id,
      playerId: transactions.playerId,
      type: sql<"bounty_earned" | "rebuy">`${transactions.type}`,
      amount: transactions.amount,
      bountyChange: transactions.bountyChange,
      relatedParticipantId: transactions.relatedParticipantId,
      createdAt: sql<string>`${transactions.createdAt}::text`,
    })
    .from(transactions)
    .where(and(eq(transactions.tournamentId, tournamentId), inArray(transactions.type, ["bounty_earned", "rebuy"])))
    .orderBy(transactions.id);

  return { tournamentStatus, rules, participants: parts, rows, now: new Date() };
}

// Serializa os Knockouts de um torneio: dois admins disparando a mesma
// eliminação entram aqui em fila, e o segundo relê o snapshot já alterado.
export async function lockTournament(tx: LedgerExecutor, tournamentId: number) {
  await tx.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.id, tournamentId)).for("update");
}

// Trava o torneio e relê a linha na mesma consulta: quem decide pelo Status
// do torneio (ou por outro campo dele) decide por esta leitura, não pela de fora.
export async function lockAndReadTournament(tx: LedgerExecutor, tournamentId: number) {
  const [tournament] = await tx.select().from(tournaments).where(eq(tournaments.id, tournamentId)).for("update");
  return tournament ?? null;
}

// Trava o torneio, relê a linha e confere o Status relido pela regra e a
// temporada relida (Trava da temporada encerrada): devolve o torneio ou a
// recusa em pt-BR, no mesmo formato de `getTournamentRequiringStatus`. A
// temporada é relida sem trava: Encerrar temporada trava os torneios dela,
// então espera este torneio ou já gravou o encerramento que esta leitura vê.
export async function lockTournamentRequiringStatus(
  tx: LedgerExecutor,
  tournamentId: number,
  rule: StatusRule
): Promise<{ tournament: typeof tournaments.$inferSelect } | { error: string }> {
  const tournament = await lockAndReadTournament(tx, tournamentId);
  if (!tournament) return { error: "Torneio nao encontrado" };
  const error = await tournamentPreconditionError(tx, tournament, rule);
  if (error) return { error };
  return { tournament };
}

// Carimbo único do evento, estritamente maior que qualquer linha já gravada no
// torneio: dois eventos nunca compartilham created_at nem em pglite.
async function nextStamp(tx: LedgerExecutor, tournamentId: number, now: Date) {
  const [last] = await tx
    .select({ createdAt: transactions.createdAt })
    .from(transactions)
    .where(eq(transactions.tournamentId, tournamentId))
    .orderBy(desc(transactions.createdAt))
    .limit(1);
  const floor = last ? last.createdAt.getTime() + 1 : 0;
  return new Date(Math.max(now.getTime(), floor));
}

async function applyPlan(tx: LedgerExecutor, tournamentId: number, plan: KnockoutPlan, stamp: Date) {
  if (plan.inserts.length > 0) {
    await tx.insert(transactions).values(plan.inserts.map((r) => ({ ...r, tournamentId, createdAt: stamp })));
  }
  if (plan.deleteIds.length > 0) {
    await tx.delete(transactions).where(inArray(transactions.id, plan.deleteIds));
  }
  for (const patch of plan.patches) {
    await tx.update(participants).set(patch.set).where(eq(participants.id, patch.participantId));
  }
}

export async function applyKnockout(tx: LedgerExecutor, tournamentId: number, event: KnockoutEvent) {
  await lockTournament(tx, tournamentId);
  const snapshot = await loadKnockoutSnapshot(tx, tournamentId);
  if (!snapshot) throw new LedgerStateChangedError();
  const stamp = await nextStamp(tx, tournamentId, snapshot.now);
  const plan = planKnockout({ ...snapshot, now: stamp }, event);
  await applyPlan(tx, tournamentId, plan, stamp);
  return { crowned: plan.crowned };
}

export async function undoKnockout(tx: LedgerExecutor, tournamentId: number, req: UndoRequest) {
  await lockTournament(tx, tournamentId);
  const snapshot = await loadKnockoutSnapshot(tx, tournamentId);
  if (!snapshot) throw new LedgerStateChangedError();
  const plan = planUndo(snapshot, req);
  await applyPlan(tx, tournamentId, plan, snapshot.now);
  return { uncrowned: plan.uncrowned };
}

// Buy-in confirmado ou desfeito com o torneio em andamento muda quantos estão
// em jogo sem passar por um Knockout: reaplica a regra única da Posição final,
// e quem caiu fora do Acordo desce ou sobe uma posição. Trava o torneio para serializar com os Knockouts em andamento; o
// chamador trava antes de tocar em participante, na mesma ordem dos Knockouts.
export async function renumberFinalPositions(tx: LedgerExecutor, tournamentId: number) {
  await lockTournament(tx, tournamentId);
  const parts = await tx
    .select({
      id: participants.id,
      status: participants.status,
      finishPosition: participants.finishPosition,
      dealPosition: participants.dealPosition,
      eliminatedAt: participants.eliminatedAt,
    })
    .from(participants)
    .where(eq(participants.tournamentId, tournamentId));
  const current = new Map(parts.map((p) => [p.id, p.finishPosition]));
  for (const [id, position] of finalPositions(parts)) {
    if (current.get(id) !== position) {
      await tx.update(participants).set({ finishPosition: position }).where(eq(participants.id, id));
    }
  }
}

// Knockouts por Eliminador para os pontos de ranking, a partir do ledger.
// Exclui a autocoleta da Coroação (Eliminador igual à Vítima).
export async function countKnockoutsByEliminator(executor: LedgerExecutor, tournamentId: number) {
  const rows = await executor
    .select({ playerId: transactions.playerId, knockouts: count(transactions.id) })
    .from(transactions)
    .innerJoin(participants, eq(transactions.relatedParticipantId, participants.id))
    .where(
      and(
        eq(transactions.tournamentId, tournamentId),
        eq(transactions.type, "bounty_earned"),
        ne(transactions.playerId, participants.playerId)
      )
    )
    .groupBy(transactions.playerId);
  return new Map(rows.map((r) => [r.playerId, Number(r.knockouts)]));
}
