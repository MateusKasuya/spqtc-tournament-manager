import { describe, it, expect } from "vitest";
import { rankingPoints } from "@/lib/points-table";
import { formatPointsMultiplier } from "@/lib/format";

// Pontos da etapa = pontos da posição × Multiplicador de pontos + 0,25 por
// Knockout (o bônus de Knockout não é multiplicado). O multiplicador vem em
// centésimos: 100 = 1x.
describe("rankingPoints com Multiplicador de pontos", () => {
  it("1x mantém a tabela de posição", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((pos) => rankingPoints(pos, 0, 100))).toEqual([12, 10, 8, 6, 4, 2, 1]);
  });

  it("multiplica só os pontos da posição, não o bônus de Knockout", () => {
    expect(rankingPoints(1, 2, 200)).toBe(24.5);
    expect(rankingPoints(3, 1, 150)).toBe(12.25);
  });

  it("multiplicador com 2 casas dá pontos com 2 casas", () => {
    expect(rankingPoints(7, 0, 133)).toBe(1.33);
    expect(rankingPoints(1, 3, 125)).toBe(15.75);
  });

  it("sem Posição final não há pontos, com qualquer multiplicador", () => {
    expect(rankingPoints(null, 2, 300)).toBe(0);
  });
});

describe("formatPointsMultiplier", () => {
  it("1x nao tem rotulo; os outros saem em pt-BR", () => {
    expect(formatPointsMultiplier(100)).toBeNull();
    expect(formatPointsMultiplier(200)).toBe("2x");
    expect(formatPointsMultiplier(150)).toBe("1,5x");
    expect(formatPointsMultiplier(125)).toBe("1,25x");
  });
});
