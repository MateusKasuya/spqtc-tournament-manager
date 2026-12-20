import { describe, it, expect } from "vitest";
import { badgeLabel, compareBadges, seasonBadges, type SeasonRankingRow } from "@/lib/season-badges";

// Insígnias de Pódio da temporada (CONTEXT.md, ADR 0006): 1º, 2º e 3º do ranking
// final. Empate em pontos, vitórias e melhor posição divide a posição e a
// seguinte pula; o nome nunca desempata (não entra aqui).

function row(playerId: number, points: number, wins = 0, bestPosition = 2): SeasonRankingRow {
  return { playerId, points, wins, bestPosition };
}

describe("seasonBadges: Pódio da temporada", () => {
  it("da o 1o, 2o e 3o ao top 3 e nada ao 4o", () => {
    const badges = seasonBadges({
      ranking: [row(4, 10), row(1, 40), row(3, 20), row(2, 30)],
    });
    expect(badges).toEqual([
      { playerId: 1, type: "season_podium", position: 1 },
      { playerId: 2, type: "season_podium", position: 2 },
      { playerId: 3, type: "season_podium", position: 3 },
    ]);
  });

  it("empate total no 2o divide a posicao: dois 2o e nenhum 3o", () => {
    const badges = seasonBadges({
      ranking: [row(1, 40), row(2, 30, 1, 1), row(3, 30, 1, 1), row(4, 20)],
    });
    expect(badges).toEqual([
      { playerId: 1, type: "season_podium", position: 1 },
      { playerId: 2, type: "season_podium", position: 2 },
      { playerId: 3, type: "season_podium", position: 2 },
    ]);
  });

  it("empate triplo no 1o da tres 1o e mais ninguem", () => {
    const badges = seasonBadges({
      ranking: [row(1, 30, 1, 1), row(2, 30, 1, 1), row(3, 30, 1, 1), row(4, 20)],
    });
    expect(badges).toEqual([
      { playerId: 1, type: "season_podium", position: 1 },
      { playerId: 2, type: "season_podium", position: 1 },
      { playerId: 3, type: "season_podium", position: 1 },
    ]);
  });

  it("empate em pontos desfeito por vitorias nao divide", () => {
    const badges = seasonBadges({
      ranking: [row(1, 30, 1, 1), row(2, 30, 2, 1), row(3, 10)],
    });
    expect(badges.map((b) => [b.playerId, b.position])).toEqual([[2, 1], [1, 2], [3, 3]]);
  });

  it("empate em pontos e vitorias desfeito pela melhor posicao nao divide", () => {
    const badges = seasonBadges({
      ranking: [row(1, 30, 0, 3), row(2, 30, 0, 2), row(3, 10)],
    });
    expect(badges.map((b) => [b.playerId, b.position])).toEqual([[2, 1], [1, 2], [3, 3]]);
  });

  it("empate que o ranking so desfaz pelo nome divide a posicao", () => {
    // Na tabela, "Ana" vem antes de "Bia"; para a Insígnia os dois são 3o.
    const badges = seasonBadges({
      ranking: [row(1, 40), row(2, 30), row(3, 20, 0, 4), row(4, 20, 0, 4)],
    });
    expect(badges.map((b) => [b.playerId, b.position])).toEqual([[1, 1], [2, 2], [3, 3], [4, 3]]);
  });

  it("pontos com casas decimais iguais empatam", () => {
    const badges = seasonBadges({
      ranking: [row(1, 0.1 + 0.2), row(2, 0.3)],
    });
    expect(badges.map((b) => b.position)).toEqual([1, 1]);
  });

  it("com menos de 3 Jogadores so da as posicoes que existem", () => {
    const badges = seasonBadges({ ranking: [row(2, 12), row(1, 24)] });
    expect(badges).toEqual([
      { playerId: 1, type: "season_podium", position: 1 },
      { playerId: 2, type: "season_podium", position: 2 },
    ]);
  });

  it("temporada sem ranking nao da Insignia", () => {
    expect(seasonBadges({ ranking: [] })).toEqual([]);
  });
});

describe("Insignia nas telas", () => {
  const podium = (position: number) => ({ position });

  it("rotulo da posicao do Podio", () => {
    expect(badgeLabel(podium(1))).toBe("1º lugar na temporada");
    expect(badgeLabel(podium(3))).toBe("3º lugar na temporada");
  });

  it("ordena o Podio por posicao", () => {
    expect([podium(3), podium(1), podium(2)].toSorted(compareBadges)).toEqual([podium(1), podium(2), podium(3)]);
  });
});
