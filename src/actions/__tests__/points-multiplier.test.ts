import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { createTournament, updateTournament, updateTournamentStatus } from "@/actions/tournaments";
import { confirmBuyIn, distributePayouts, eliminatePlayer } from "@/actions/participants";
import { getParticipantById, getParticipantByPlayerAndTournament } from "@/db/queries/participants";
import { testDb } from "@/test/db";
import { tournaments } from "@/db/schema";
import { POINTS_MULTIPLIER_ERROR } from "@/lib/points-table";
import { seedTournament, seedPlayer, seedParticipant, seedUser } from "@/test/setup";

// Multiplicador de pontos (CONTEXT.md): por etapa, padrão 1x, de 1 a 10 com até
// 2 casas, guardado em centésimos; multiplica só os pontos da posição.

const pts = async (participantId: number) => Number((await getParticipantById(participantId))?.pointsEarned);

async function tournamentRow(t: number) {
  const [row] = await testDb.select().from(tournaments).where(eq(tournaments.id, t));
  return row;
}

function createForm(fields: Record<string, string | number> = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({
    name: "Final",
    date: "2026-12-12",
    buyInAmount: 10000,
    initialChips: 10000,
    ...fields,
  })) {
    fd.set(k, String(v));
  }
  return fd;
}

async function editForm(t: number, changes: Record<string, string | number> = {}) {
  const row = await tournamentRow(t);
  const fields: Record<string, string | number | boolean | null> = {
    name: row.name,
    seasonId: row.seasonId,
    date: row.date.toISOString(),
    buyInAmount: row.buyInAmount,
    rebuyAmount: row.rebuyAmount,
    addonAmount: row.addonAmount,
    initialChips: row.initialChips,
    rebuyChips: row.rebuyChips,
    addonChips: row.addonChips,
    bonusChipAmount: row.bonusChipAmount,
    maxRebuys: row.maxRebuys,
    allowAddon: row.allowAddon,
    rankingFeeAmount: row.rankingFeeAmount,
    tournamentType: row.tournamentType,
    bountyPercentage: row.bountyPercentage,
    pointsMultiplierHundredths: row.pointsMultiplierHundredths,
    ...changes,
  };
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v !== null) fd.set(k, String(v));
  }
  return fd;
}

describe("Multiplicador de pontos: criar e editar o torneio", () => {
  it("torneio novo sem multiplicador fica em 1x", async () => {
    await seedUser();
    expect(await createTournament(createForm())).toBeUndefined();
    expect(await testDb.select().from(tournaments)).toMatchObject([{ pointsMultiplierHundredths: 100 }]);
  });

  it("criar com 1,5x grava 150", async () => {
    await seedUser();
    expect(await createTournament(createForm({ pointsMultiplierHundredths: 150 }))).toBeUndefined();
    expect(await testDb.select().from(tournaments)).toMatchObject([{ pointsMultiplierHundredths: 150 }]);
  });

  it.each([99, 1001, 0, 150.5])("criar com %s centesimos e recusado e nao cria nada", async (value) => {
    await seedUser();
    expect(await createTournament(createForm({ pointsMultiplierHundredths: value }))).toEqual({
      error: POINTS_MULTIPLIER_ERROR,
    });
    expect(await testDb.select().from(tournaments)).toEqual([]);
  });

  it("torneio Rodando com buy-in confirmado aceita mudar o multiplicador", async () => {
    const t = await seedTournament({ name: "Final", status: "running" });
    await seedParticipant(t, await seedPlayer(), { status: "playing", buyInPaid: true });

    expect(await updateTournament(t, await editForm(t, { pointsMultiplierHundredths: 200 }))).toBeUndefined();
    expect((await tournamentRow(t)).pointsMultiplierHundredths).toBe(200);
  });

  it("editar fora da faixa e recusado sem gravar", async () => {
    const t = await seedTournament({ name: "Final", status: "pending" });

    expect(await updateTournament(t, await editForm(t, { pointsMultiplierHundredths: 1100 }))).toEqual({
      error: POINTS_MULTIPLIER_ERROR,
    });
    expect((await tournamentRow(t)).pointsMultiplierHundredths).toBe(100);
  });
});

describe("Multiplicador de pontos: pontos do ranking", () => {
  it("Encerrar etapa 1,5x multiplica os pontos de posição", async () => {
    const t = await seedTournament({ pointsMultiplierHundredths: 150 });
    const parts: number[] = [];
    for (let pos = 1; pos <= 7; pos++) {
      parts.push(
        await seedParticipant(t, await seedPlayer(`P${pos}`), {
          status: pos === 1 ? "finished" : "eliminated",
          finishPosition: pos,
        })
      );
    }
    await updateTournamentStatus(t, "finished");

    expect(await Promise.all(parts.map(pts))).toEqual([18, 15, 12, 9, 6, 3, 1.5]);
  });

  it("Bounty Builder 2x: o bonus de Knockout nao e multiplicado", async () => {
    const t = await seedTournament({
      tournamentType: "bounty_builder",
      buyInAmount: 100,
      rankingFeeAmount: 20,
      bountyPercentage: 50,
      pointsMultiplierHundredths: 200,
    });
    const players: number[] = [];
    const parts: number[] = [];
    for (let i = 0; i < 3; i++) {
      const pl = await seedPlayer(`P${i}`);
      const p = await seedParticipant(t, pl);
      await confirmBuyIn(p);
      players.push(pl);
      parts.push(p);
    }
    await eliminatePlayer(parts[0], [players[1]]); // p1 elimina p0 (3º)
    await eliminatePlayer(parts[1], [players[2]]); // p2 elimina p1 (2º) e é coroado
    await updateTournamentStatus(t, "finished");

    expect(await pts(parts[2])).toBe(24.25); // 12 × 2 + 1 KO
    expect(await pts(parts[1])).toBe(20.25); // 10 × 2 + 1 KO
    expect(await pts(parts[0])).toBe(16); // 8 × 2
  });

  it("redistribuir em torneio Encerrado recalcula com o multiplicador da etapa", async () => {
    const t = await seedTournament({ status: "running", pointsMultiplierHundredths: 200 });
    const A = await seedPlayer("A");
    const B = await seedPlayer("B");
    await seedParticipant(t, A, { status: "finished", buyInPaid: true, finishPosition: 1 });
    await seedParticipant(t, B, { status: "eliminated", buyInPaid: true, finishPosition: 2 });
    await updateTournamentStatus(t, "finished");

    expect(
      await distributePayouts(t, [
        { playerId: B, amount: 0, position: 1 },
        { playerId: A, amount: 0, position: 2 },
      ])
    ).not.toHaveProperty("error");

    expect(Number((await getParticipantByPlayerAndTournament(B, t))?.pointsEarned)).toBe(24);
    expect(Number((await getParticipantByPlayerAndTournament(A, t))?.pointsEarned)).toBe(20);
  });
});
