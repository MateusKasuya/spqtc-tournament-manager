import { describe, it, expect } from "vitest";
import { testDb } from "@/test/db";
import { seedPlayer, seedSeason, seedTournament } from "@/test/setup";
import { badges } from "@/db/schema";
import { getRankingBadges } from "@/db/queries/badges";

// Insígnias no ranking (#186): por Jogador, agrupadas por ícone (tipo e posição
// do Pódio), com contagem e as temporadas para o tooltip.

describe("getRankingBadges", () => {
  it("agrupa as Insígnias de cada Jogador por tipo e posição, com as temporadas", async () => {
    const s2025 = await seedSeason("Temporada 2025");
    const s2026 = await seedSeason("Temporada 2026");
    const final = await seedTournament({ seasonId: s2026, status: "finished" });
    const ana = await seedPlayer("Ana");
    const bia = await seedPlayer("Bia");
    await testDb.insert(badges).values([
      { playerId: ana, seasonId: s2026, type: "season_podium", position: 1 },
      { playerId: ana, seasonId: s2025, type: "season_podium", position: 1 },
      { playerId: ana, seasonId: s2026, type: "final_stage_champion", position: null, tournamentId: final },
      { playerId: bia, seasonId: s2025, type: "season_podium", position: 3 },
      { playerId: bia, seasonId: s2026, type: "season_podium", position: 2 },
    ]);

    const result = await getRankingBadges([ana, bia]);

    expect(result[ana]).toEqual([
      {
        type: "season_podium", position: 1, count: 2,
        seasons: [{ seasonId: s2025, seasonName: "Temporada 2025" }, { seasonId: s2026, seasonName: "Temporada 2026" }],
      },
      {
        type: "final_stage_champion", position: null, count: 1,
        seasons: [{ seasonId: s2026, seasonName: "Temporada 2026" }],
      },
    ]);
    expect(result[bia]).toEqual([
      { type: "season_podium", position: 2, count: 1, seasons: [{ seasonId: s2026, seasonName: "Temporada 2026" }] },
      { type: "season_podium", position: 3, count: 1, seasons: [{ seasonId: s2025, seasonName: "Temporada 2025" }] },
    ]);
  });

  it("Jogador sem Insígnia, ou fora do conjunto pedido, não aparece", async () => {
    const season = await seedSeason();
    const ana = await seedPlayer("Ana");
    const bia = await seedPlayer("Bia");
    const caio = await seedPlayer("Caio");
    await testDb.insert(badges).values({ playerId: caio, seasonId: season, type: "season_podium", position: 1 });

    const result = await getRankingBadges([ana, bia]);

    expect(result).toEqual({});
  });

  it("conjunto vazio devolve vazio", async () => {
    expect(await getRankingBadges([])).toEqual({});
  });
});
