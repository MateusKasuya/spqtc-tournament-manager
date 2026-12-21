import { describe, expect, it } from "vitest";
import { pickCurrentSeason } from "@/lib/season-status";

const season = (id: number, isActive: boolean, closedAt: string | null) => ({
  id,
  isActive,
  closedAt: closedAt ? new Date(closedAt) : null,
});

describe("pickCurrentSeason", () => {
  it("prefere a temporada ativa", () => {
    const seasons = [season(3, false, "2026-12-19"), season(2, true, null)];
    expect(pickCurrentSeason(seasons)?.id).toBe(2);
  });

  it("sem ativa, mostra a encerrada mais recente (ranking final continua à vista)", () => {
    const seasons = [season(3, false, null), season(2, false, "2026-12-19"), season(1, false, "2025-12-20")];
    expect(pickCurrentSeason(seasons)?.id).toBe(2);
  });

  it("sem ativa nem encerrada, a primeira da lista", () => {
    expect(pickCurrentSeason([season(5, false, null), season(4, false, null)])?.id).toBe(5);
  });

  it("sem temporadas, null", () => {
    expect(pickCurrentSeason([])).toBeNull();
  });
});
