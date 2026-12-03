import { describe, it, expect } from "vitest";
import { testDb } from "@/test/db";
import { seedTournament, seedPlayer, seedParticipant, seedSeason } from "@/test/setup";
import { prizeStructures, transactions } from "@/db/schema";
import { loadSeasonRetrospectiveInput } from "@/db/season-retrospective";

// Loader da retrospectiva (#179): lê do banco, só em leitura, as linhas que
// buildSeasonRetrospective calcula.

describe("loadSeasonRetrospectiveInput", () => {
  it("só traz torneios Encerrados da temporada pedida", async () => {
    const season = await seedSeason("Temporada 2026");
    const other = await seedSeason("Temporada 2025");
    const finished = await seedTournament({ name: "Final", seasonId: season, status: "finished" });
    await seedTournament({ name: "Cancelada", seasonId: season, status: "cancelled" });
    await seedTournament({ name: "Rodando", seasonId: season, status: "running" });
    await seedTournament({ name: "Outra temporada", seasonId: other, status: "finished" });

    const input = await loadSeasonRetrospectiveInput(testDb, season);

    expect(input?.seasonName).toBe("Temporada 2026");
    expect(input?.tournaments.map((t) => t.id)).toEqual([finished]);
  });

  it("devolve null para temporada que não existe", async () => {
    expect(await loadSeasonRetrospectiveInput(testDb, 999)).toBeNull();
  });

  it("traz as entradas com pontos em número, a estrutura de prêmios e o multiplicador", async () => {
    const season = await seedSeason();
    const t = await seedTournament({
      seasonId: season, status: "finished", tournamentType: "bounty_builder",
      buyInAmount: 10000, rebuyAmount: 5000, rankingFeeAmount: 1000, pointsMultiplierHundredths: 200,
    });
    await testDb.insert(prizeStructures).values([
      { tournamentId: t, position: 2, percentage: "30.00" },
      { tournamentId: t, position: 1, percentage: "70.00" },
    ]);
    const ana = await seedPlayer("Ana");
    const eliminatedAt = new Date("2026-11-28T02:00:00Z");
    const participant = await seedParticipant(t, ana, {
      buyInPaid: true, rebuyCount: 2, addonCount: 1, finishPosition: 2, pointsEarned: "20.25",
      prizeAmount: 3000, bountiesCollected: 4500, eliminatedAt, status: "eliminated",
    });

    const input = await loadSeasonRetrospectiveInput(testDb, season);

    expect(input?.players).toEqual([{ id: ana, name: "Ana", nickname: null }]);
    expect(input?.tournaments[0]).toMatchObject({
      tournamentType: "bounty_builder", buyInAmount: 10000, rankingFeeAmount: 1000, pointsMultiplierHundredths: 200,
      prizeStructure: [{ position: 1, percentage: 70 }, { position: 2, percentage: 30 }],
    });
    expect(input?.entries).toEqual([{
      participantId: participant, tournamentId: t, playerId: ana, buyInPaid: true, rebuyCount: 2, addonCount: 1,
      finishPosition: 2, pointsEarned: 20.25, prizeAmount: 3000, currentBounty: 0, bountiesCollected: 4500, eliminatedAt,
    }]);
  });

  it("início da etapa é o primeiro buy-in; Knockouts são as transações bounty_earned", async () => {
    const season = await seedSeason();
    const t = await seedTournament({ seasonId: season, status: "finished", tournamentType: "bounty_builder" });
    const ana = await seedPlayer("Ana");
    const bia = await seedPlayer("Bia");
    await seedParticipant(t, ana, { buyInPaid: true, finishPosition: 1, status: "finished" });
    const biaIn = await seedParticipant(t, bia, { buyInPaid: true, finishPosition: 2, status: "eliminated" });
    const first = new Date("2026-11-27T23:00:00Z");
    await testDb.insert(transactions).values([
      { tournamentId: t, playerId: bia, type: "buy_in", amount: 100, createdAt: new Date("2026-11-27T23:10:00Z") },
      { tournamentId: t, playerId: ana, type: "buy_in", amount: 100, createdAt: first },
      { tournamentId: t, playerId: ana, type: "bounty_earned", amount: 50, relatedParticipantId: biaIn },
      { tournamentId: t, playerId: ana, type: "prize", amount: 100 },
    ]);

    const input = await loadSeasonRetrospectiveInput(testDb, season);

    expect(input?.tournaments[0].startedAt).toEqual(first);
    expect(input?.knockouts).toEqual([{ tournamentId: t, eliminatorPlayerId: ana, victimParticipantId: biaIn }]);
  });
});
