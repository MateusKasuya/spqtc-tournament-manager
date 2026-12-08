import { describe, it, expect } from "vitest";
import { badgeIcon, badgeLabel, compareBadges, seasonBadges, type FinishedStage, type SeasonRankingRow } from "@/lib/season-badges";

// Insígnias de Pódio da temporada (CONTEXT.md, ADR 0006): 1º, 2º e 3º do ranking
// final. Empate em pontos, vitórias e melhor posição divide a posição e a
// seguinte pula; o nome nunca desempata (não entra aqui).

function row(playerId: number, points: number, wins = 0, bestPosition = 2): SeasonRankingRow {
  return { playerId, points, wins, bestPosition };
}

describe("seasonBadges: Pódio da temporada", () => {
  it("da o 1o, 2o e 3o ao top 3 e nada ao 4o", () => {
    const badges = seasonBadges({ stages: [],
      ranking: [row(4, 10), row(1, 40), row(3, 20), row(2, 30)],
    });
    expect(badges).toEqual([
      { playerId: 1, type: "season_podium", position: 1 },
      { playerId: 2, type: "season_podium", position: 2 },
      { playerId: 3, type: "season_podium", position: 3 },
    ]);
  });

  it("empate total no 2o divide a posicao: dois 2o e nenhum 3o", () => {
    const badges = seasonBadges({ stages: [],
      ranking: [row(1, 40), row(2, 30, 1, 1), row(3, 30, 1, 1), row(4, 20)],
    });
    expect(badges).toEqual([
      { playerId: 1, type: "season_podium", position: 1 },
      { playerId: 2, type: "season_podium", position: 2 },
      { playerId: 3, type: "season_podium", position: 2 },
    ]);
  });

  it("empate triplo no 1o da tres 1o e mais ninguem", () => {
    const badges = seasonBadges({ stages: [],
      ranking: [row(1, 30, 1, 1), row(2, 30, 1, 1), row(3, 30, 1, 1), row(4, 20)],
    });
    expect(badges).toEqual([
      { playerId: 1, type: "season_podium", position: 1 },
      { playerId: 2, type: "season_podium", position: 1 },
      { playerId: 3, type: "season_podium", position: 1 },
    ]);
  });

  it("empate em pontos desfeito por vitorias nao divide", () => {
    const badges = seasonBadges({ stages: [],
      ranking: [row(1, 30, 1, 1), row(2, 30, 2, 1), row(3, 10)],
    });
    expect(badges.map((b) => [b.playerId, b.position])).toEqual([[2, 1], [1, 2], [3, 3]]);
  });

  it("empate em pontos e vitorias desfeito pela melhor posicao nao divide", () => {
    const badges = seasonBadges({ stages: [],
      ranking: [row(1, 30, 0, 3), row(2, 30, 0, 2), row(3, 10)],
    });
    expect(badges.map((b) => [b.playerId, b.position])).toEqual([[2, 1], [1, 2], [3, 3]]);
  });

  it("empate que o ranking so desfaz pelo nome divide a posicao", () => {
    // Na tabela, "Ana" vem antes de "Bia"; para a Insígnia os dois são 3o.
    const badges = seasonBadges({ stages: [],
      ranking: [row(1, 40), row(2, 30), row(3, 20, 0, 4), row(4, 20, 0, 4)],
    });
    expect(badges.map((b) => [b.playerId, b.position])).toEqual([[1, 1], [2, 2], [3, 3], [4, 3]]);
  });

  it("pontos com casas decimais iguais empatam", () => {
    const badges = seasonBadges({ stages: [],
      ranking: [row(1, 0.1 + 0.2), row(2, 0.3)],
    });
    expect(badges.map((b) => b.position)).toEqual([1, 1]);
  });

  it("com menos de 3 Jogadores so da as posicoes que existem", () => {
    const badges = seasonBadges({ stages: [], ranking: [row(2, 12), row(1, 24)] });
    expect(badges).toEqual([
      { playerId: 1, type: "season_podium", position: 1 },
      { playerId: 2, type: "season_podium", position: 2 },
    ]);
  });

  it("temporada sem ranking nao da Insignia", () => {
    expect(seasonBadges({ stages: [], ranking: [] })).toEqual([]);
  });
});

// Campeão da etapa final (CONTEXT.md, ADR 0006, #184): a Etapa final é a última
// etapa Encerrada por data (o dia em São Paulo); no mesmo dia, a Encerrada por
// último; sem "encerrado em" (torneios antigos), a de maior id.

function stage(
  tournamentId: number,
  date: string,
  championPlayerId: number | null,
  finishedAt: string | null = null
): FinishedStage {
  return {
    tournamentId,
    date: new Date(date),
    finishedAt: finishedAt ? new Date(finishedAt) : null,
    championPlayerId,
  };
}

const finalStageChampion = (stages: FinishedStage[]) =>
  seasonBadges({ ranking: [], stages }).filter((b) => b.type === "final_stage_champion");

describe("seasonBadges: Campeão da etapa final", () => {
  it("da a Insignia ao Campeao da ultima etapa por data, com o torneio de origem", () => {
    expect(
      finalStageChampion([
        stage(3, "2026-11-20T23:00:00-03:00", 7),
        stage(1, "2026-12-01T20:00:00-03:00", 9),
        stage(2, "2026-10-01T20:00:00-03:00", 8),
      ])
    ).toEqual([{ playerId: 9, type: "final_stage_champion", position: null, tournamentId: 1 }]);
  });

  it("no mesmo dia vale a Encerrada por ultimo, mesmo que tenha comecado antes", () => {
    expect(
      finalStageChampion([
        stage(1, "2026-12-01T14:00:00-03:00", 7, "2026-12-02T01:30:00-03:00"),
        stage(2, "2026-12-01T20:00:00-03:00", 8, "2026-12-01T23:00:00-03:00"),
      ])
    ).toEqual([{ playerId: 7, type: "final_stage_champion", position: null, tournamentId: 1 }]);
  });

  it("o mesmo dia e o de Sao Paulo, nao o de UTC", () => {
    // 22h em São Paulo já é o dia seguinte em UTC; as duas são do dia 1.
    expect(
      finalStageChampion([
        stage(1, "2026-12-01T22:00:00-03:00", 7, "2026-12-01T23:00:00-03:00"),
        stage(2, "2026-12-01T19:00:00-03:00", 8, "2026-12-02T00:30:00-03:00"),
      ]).map((b) => b.tournamentId)
    ).toEqual([2]);
  });

  it("no mesmo dia, sem encerrado em, vale a de maior id", () => {
    expect(
      finalStageChampion([
        stage(5, "2026-12-01T20:00:00-03:00", 8),
        stage(4, "2026-12-01T21:00:00-03:00", 7),
      ]).map((b) => b.tournamentId)
    ).toEqual([5]);
  });

  it("no mesmo dia, a com encerrado em vale sobre a antiga sem ele", () => {
    expect(
      finalStageChampion([
        stage(5, "2026-12-01T20:00:00-03:00", 8),
        stage(4, "2026-12-01T21:00:00-03:00", 7, "2026-12-01T23:00:00-03:00"),
      ]).map((b) => b.tournamentId)
    ).toEqual([4]);
  });

  it("temporada sem etapa Encerrada nao da a Insignia", () => {
    expect(finalStageChampion([])).toEqual([]);
  });

  it("Etapa final sem Campeao nao da a Insignia, nem passa para a etapa anterior", () => {
    expect(
      finalStageChampion([
        stage(1, "2026-11-01T20:00:00-03:00", 7),
        stage(2, "2026-12-01T20:00:00-03:00", null),
      ])
    ).toEqual([]);
  });

  it("vem junto com o Podio, depois dele", () => {
    const badges = seasonBadges({ ranking: [row(1, 40)], stages: [stage(1, "2026-12-01T20:00:00-03:00", 1)] });
    expect(badges.map((b) => b.type)).toEqual(["season_podium", "final_stage_champion"]);
  });
});

describe("Insignia nas telas", () => {
  const champion = { type: "final_stage_champion" as const, position: null };
  const podium = (position: number) => ({ type: "season_podium" as const, position });

  it("rotulo e icone de cada tipo, sem acento no rotulo", () => {
    expect([badgeIcon(podium(1)), badgeLabel(podium(1))]).toEqual(["🥇", "1º lugar na temporada"]);
    expect([badgeIcon(podium(3)), badgeLabel(podium(3))]).toEqual(["🥉", "3º lugar na temporada"]);
    expect([badgeIcon(champion), badgeLabel(champion)]).toEqual(["🏆", "Campeao da etapa final"]);
  });

  it("ordena o Podio por posicao antes do Campeao da etapa final", () => {
    const sorted = [champion, podium(3), podium(1), podium(2)].toSorted(compareBadges);
    expect(sorted).toEqual([podium(1), podium(2), podium(3), champion]);
  });
});

