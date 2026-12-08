import { describe, it, expect } from "vitest";
import { closeSeason, reopenSeason, toggleSeasonActive } from "@/actions/seasons";
import { SEASON_OPEN_TOURNAMENT_ERROR } from "@/lib/season-status";
import { getSeasonById } from "@/db/queries/seasons";
import { getPlayerBadges } from "@/db/queries/badges";
import { seedTournament, seedPlayer, seedParticipant, seedSeason } from "@/test/setup";

// Encerrar e Reabrir temporada (CONTEXT.md, ADR 0006, #183): Encerrar grava as
// Insígnias de Pódio a partir do ranking final; Reabrir as apaga.

// Etapa Encerrada da temporada com as Posições finais e os Pontos já gravados.
async function finishedStage(
  seasonId: number,
  results: [playerId: number, position: number, points: number][],
  tournament: { date?: Date; finishedAt?: Date } = {}
) {
  const t = await seedTournament({ seasonId, status: "finished", ...tournament });
  for (const [playerId, finishPosition, points] of results) {
    await seedParticipant(t, playerId, { buyInPaid: true, status: "finished", finishPosition, pointsEarned: String(points) });
  }
  return t;
}

const podium = async (playerId: number) =>
  (await getPlayerBadges(playerId))
    .filter((b) => b.type === "season_podium")
    .map((b) => ({ seasonId: b.seasonId, type: b.type, position: b.position }));

const finalStageChampion = async (playerId: number) =>
  (await getPlayerBadges(playerId))
    .filter((b) => b.type === "final_stage_champion")
    .map((b) => ({ seasonId: b.seasonId, tournamentId: b.tournamentId }));

describe("closeSeason", () => {
  it("grava o Pódio da temporada do ranking final e marca a temporada encerrada", async () => {
    const season = await seedSeason();
    const [ana, bia, caio, duda] = [await seedPlayer("Ana"), await seedPlayer("Bia"), await seedPlayer("Caio"), await seedPlayer("Duda")];
    await finishedStage(season, [[ana, 1, 12], [bia, 2, 10], [caio, 3, 8], [duda, 4, 6]]);
    await finishedStage(season, [[bia, 1, 12], [ana, 2, 10], [caio, 3, 8], [duda, 4, 6]]);
    await finishedStage(season, [[ana, 1, 12], [caio, 2, 10], [bia, 3, 8], [duda, 4, 6]]);

    const res = await closeSeason(season);

    expect(res).not.toHaveProperty("error");
    expect(await podium(ana)).toEqual([{ seasonId: season, type: "season_podium", position: 1 }]);
    expect(await podium(bia)).toEqual([{ seasonId: season, type: "season_podium", position: 2 }]);
    expect(await podium(caio)).toEqual([{ seasonId: season, type: "season_podium", position: 3 }]);
    expect(await podium(duda)).toEqual([]);
    expect((await getSeasonById(season))?.closedAt).toBeInstanceOf(Date);
  });

  it.each(["pending", "running"] as const)(
    "com torneio %s e recusado e nao grava nada",
    async (status) => {
      const season = await seedSeason();
      const ana = await seedPlayer("Ana");
      await finishedStage(season, [[ana, 1, 12]]);
      await seedTournament({ seasonId: season, status });

      const res = await closeSeason(season);

      expect(res).toEqual({ error: SEASON_OPEN_TOURNAMENT_ERROR });
      expect(await podium(ana)).toEqual([]);
      expect((await getSeasonById(season))?.closedAt).toBeNull();
    }
  );

  it("com um torneio Pendente e outro Rodando na mesma temporada e recusado e nao grava nada", async () => {
    const season = await seedSeason();
    const ana = await seedPlayer("Ana");
    await finishedStage(season, [[ana, 1, 12]]);
    await seedTournament({ seasonId: season, status: "pending" });
    await seedTournament({ seasonId: season, status: "running" });

    const res = await closeSeason(season);

    expect(res).toEqual({ error: SEASON_OPEN_TOURNAMENT_ERROR });
    expect(await podium(ana)).toEqual([]);
    expect((await getSeasonById(season))?.closedAt).toBeNull();
  });

  it("empate total no 2o: os dois ficam com o 2o, o seguinte e 4o e ninguem leva o 3o", async () => {
    const season = await seedSeason();
    const [ana, bia, caio, duda] = [await seedPlayer("Ana"), await seedPlayer("Bia"), await seedPlayer("Caio"), await seedPlayer("Duda")];
    // Bia e Caio: mesmos pontos, vitórias e melhor posição.
    await finishedStage(season, [[ana, 1, 12], [bia, 2, 10], [caio, 3, 8], [duda, 4, 6]]);
    await finishedStage(season, [[ana, 1, 12], [caio, 2, 10], [bia, 3, 8], [duda, 4, 6]]);

    expect(await closeSeason(season)).not.toHaveProperty("error");

    expect(await podium(ana)).toEqual([{ seasonId: season, type: "season_podium", position: 1 }]);
    expect(await podium(bia)).toEqual([{ seasonId: season, type: "season_podium", position: 2 }]);
    expect(await podium(caio)).toEqual([{ seasonId: season, type: "season_podium", position: 2 }]);
    expect(await podium(duda)).toEqual([]);
  });

  it("torneio Cancelado nao impede", async () => {
    const season = await seedSeason();
    const ana = await seedPlayer("Ana");
    await finishedStage(season, [[ana, 1, 12]]);
    await seedTournament({ seasonId: season, status: "cancelled" });

    expect(await closeSeason(season)).not.toHaveProperty("error");
    expect(await podium(ana)).toEqual([{ seasonId: season, type: "season_podium", position: 1 }]);
  });

  it("torneio Pendente de outra temporada nao impede", async () => {
    const season = await seedSeason();
    await seedTournament({ seasonId: await seedSeason("Outra"), status: "pending" });

    expect(await closeSeason(season)).not.toHaveProperty("error");
  });

  it("temporada sem etapa Encerrada e encerrada sem Insignia", async () => {
    const season = await seedSeason();
    const ana = await seedPlayer("Ana");
    await seedTournament({ seasonId: season, status: "cancelled" });

    expect(await closeSeason(season)).not.toHaveProperty("error");
    expect(await podium(ana)).toEqual([]);
    expect((await getSeasonById(season))?.closedAt).toBeInstanceOf(Date);
  });

  it("temporada ja encerrada e recusada", async () => {
    const season = await seedSeason();
    expect(await closeSeason(season)).not.toHaveProperty("error");

    expect(await closeSeason(season)).toEqual({ error: "Temporada ja esta encerrada" });
  });

  it("temporada inexistente e recusada", async () => {
    expect(await closeSeason(999)).toEqual({ error: "Temporada nao encontrada" });
  });

  it("tira a temporada de ativa, e ativa-la de novo e recusado", async () => {
    const season = await seedSeason();
    expect((await getSeasonById(season))?.isActive).toBe(true);

    expect(await closeSeason(season)).not.toHaveProperty("error");
    expect((await getSeasonById(season))?.isActive).toBe(false);

    expect(await toggleSeasonActive(season)).toEqual({
      error: "Temporada encerrada nao pode ser ativada; reabra a temporada antes",
    });
    expect((await getSeasonById(season))?.isActive).toBe(false);
  });

  it("ativar outra temporada aberta continua funcionando", async () => {
    const closed = await seedSeason("Velha");
    const open = await seedSeason("Nova");
    expect(await closeSeason(closed)).not.toHaveProperty("error");

    expect(await toggleSeasonActive(open)).not.toHaveProperty("error");
    expect((await getSeasonById(open))?.isActive).toBe(true);
  });
});

describe("closeSeason: Campeão da etapa final", () => {
  it("grava a Insignia para o Campeao da ultima etapa por data, com o torneio de origem", async () => {
    const season = await seedSeason();
    const [ana, bia] = [await seedPlayer("Ana"), await seedPlayer("Bia")];
    const last = await finishedStage(season, [[bia, 1, 12], [ana, 2, 10]], { date: new Date("2026-12-01T20:00:00-03:00") });
    await finishedStage(season, [[ana, 1, 12], [bia, 2, 10]], { date: new Date("2026-11-01T20:00:00-03:00") });

    expect(await closeSeason(season)).not.toHaveProperty("error");

    expect(await finalStageChampion(bia)).toEqual([{ seasonId: season, tournamentId: last }]);
    expect(await finalStageChampion(ana)).toEqual([]);
  });

  it("acordo que deu o 1o a outro que nao o Coroado da a Insignia a quem recebeu o 1o", async () => {
    const season = await seedSeason();
    const [ana, bia] = [await seedPlayer("Ana"), await seedPlayer("Bia")];
    const t = await seedTournament({ seasonId: season, status: "finished" });
    // Ana é a Coroada; o acordo deu o 1º a Bia, que já tinha caído.
    await seedParticipant(t, ana, { buyInPaid: true, status: "finished", finishPosition: 2, dealPosition: 2, pointsEarned: "10" });
    await seedParticipant(t, bia, { buyInPaid: true, status: "eliminated", finishPosition: 1, dealPosition: 1, pointsEarned: "12" });

    expect(await closeSeason(season)).not.toHaveProperty("error");

    expect(await finalStageChampion(bia)).toEqual([{ seasonId: season, tournamentId: t }]);
    expect(await finalStageChampion(ana)).toEqual([]);
  });

  it("no mesmo dia vale a Encerrada por ultimo", async () => {
    const season = await seedSeason();
    const [ana, bia] = [await seedPlayer("Ana"), await seedPlayer("Bia")];
    const late = await finishedStage(season, [[ana, 1, 12]], {
      date: new Date("2026-12-01T14:00:00-03:00"),
      finishedAt: new Date("2026-12-02T01:00:00-03:00"),
    });
    await finishedStage(season, [[bia, 1, 12]], {
      date: new Date("2026-12-01T20:00:00-03:00"),
      finishedAt: new Date("2026-12-01T23:00:00-03:00"),
    });

    expect(await closeSeason(season)).not.toHaveProperty("error");

    expect(await finalStageChampion(ana)).toEqual([{ seasonId: season, tournamentId: late }]);
    expect(await finalStageChampion(bia)).toEqual([]);
  });

  it("torneio Cancelado depois da ultima Encerrada nao conta como Etapa final", async () => {
    const season = await seedSeason();
    const ana = await seedPlayer("Ana");
    const t = await finishedStage(season, [[ana, 1, 12]], { date: new Date("2026-11-01T20:00:00-03:00") });
    await seedTournament({ seasonId: season, status: "cancelled", date: new Date("2026-12-01T20:00:00-03:00") });

    expect(await closeSeason(season)).not.toHaveProperty("error");

    expect(await finalStageChampion(ana)).toEqual([{ seasonId: season, tournamentId: t }]);
  });

  it("Etapa final sem Campeao nao grava essa Insignia", async () => {
    const season = await seedSeason();
    const [ana, bia] = [await seedPlayer("Ana"), await seedPlayer("Bia")];
    await finishedStage(season, [[ana, 1, 12]], { date: new Date("2026-11-01T20:00:00-03:00") });
    await finishedStage(season, [[bia, 2, 10]], { date: new Date("2026-12-01T20:00:00-03:00") });

    expect(await closeSeason(season)).not.toHaveProperty("error");

    expect(await finalStageChampion(ana)).toEqual([]);
    expect(await finalStageChampion(bia)).toEqual([]);
  });

  it("no perfil aparece ao lado do Podio, depois dele, com a temporada", async () => {
    const season = await seedSeason("Temporada 2026");
    const ana = await seedPlayer("Ana");
    await finishedStage(season, [[ana, 1, 12]]);
    expect(await closeSeason(season)).not.toHaveProperty("error");

    expect((await getPlayerBadges(ana)).map((b) => [b.seasonName, b.type])).toEqual([
      ["Temporada 2026", "season_podium"],
      ["Temporada 2026", "final_stage_champion"],
    ]);
  });

  it("Reabrir temporada apaga essa Insignia", async () => {
    const season = await seedSeason();
    const ana = await seedPlayer("Ana");
    await finishedStage(season, [[ana, 1, 12]]);
    expect(await closeSeason(season)).not.toHaveProperty("error");
    expect(await finalStageChampion(ana)).toHaveLength(1);

    expect(await reopenSeason(season)).not.toHaveProperty("error");

    expect(await finalStageChampion(ana)).toEqual([]);
  });
});

describe("reopenSeason", () => {
  it("apaga as Insignias da temporada e a deixa aberta", async () => {
    const season = await seedSeason();
    const other = await seedSeason("Outra");
    const ana = await seedPlayer("Ana");
    await finishedStage(season, [[ana, 1, 12]]);
    await finishedStage(other, [[ana, 1, 12]]);
    expect(await closeSeason(season)).not.toHaveProperty("error");
    expect(await closeSeason(other)).not.toHaveProperty("error");

    const res = await reopenSeason(season);

    expect(res).not.toHaveProperty("error");
    expect(await podium(ana)).toEqual([{ seasonId: other, type: "season_podium", position: 1 }]);
    expect((await getSeasonById(season))?.closedAt).toBeNull();
  });

  it("temporada aberta e recusada", async () => {
    const season = await seedSeason();
    expect(await reopenSeason(season)).toEqual({ error: "Temporada nao esta encerrada" });
  });

  it("temporada inexistente e recusada", async () => {
    expect(await reopenSeason(999)).toEqual({ error: "Temporada nao encontrada" });
  });

  it("reaberta pode ser ativada, e Encerrar de novo grava do ranking corrigido", async () => {
    const season = await seedSeason();
    const [ana, bia] = [await seedPlayer("Ana"), await seedPlayer("Bia")];
    await finishedStage(season, [[ana, 1, 12], [bia, 2, 10]]);
    expect(await closeSeason(season)).not.toHaveProperty("error");
    expect(await reopenSeason(season)).not.toHaveProperty("error");
    expect(await toggleSeasonActive(season)).not.toHaveProperty("error");

    // A correção feita com a temporada reaberta: Bia passa à frente.
    await finishedStage(season, [[bia, 1, 12], [ana, 3, 8]]);
    expect(await closeSeason(season)).not.toHaveProperty("error");

    expect(await podium(bia)).toEqual([{ seasonId: season, type: "season_podium", position: 1 }]);
    expect(await podium(ana)).toEqual([{ seasonId: season, type: "season_podium", position: 2 }]);
  });
});

