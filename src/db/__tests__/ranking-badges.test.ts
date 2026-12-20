import { describe, it, expect } from "vitest";
import { seedBadge, seedPlayer, seedSeason } from "@/test/setup";
import { getBadgeGroups } from "@/db/queries/badges";

// Selos de Insígnia ao lado do nome (#186): por Jogador, agrupados pela posição
// do Pódio, com contagem e as temporadas para o tooltip.

describe("getBadgeGroups", () => {
  it("agrupa as Insígnias de cada Jogador por posição, com as temporadas", async () => {
    const s2025 = await seedSeason("Temporada 2025");
    const s2026 = await seedSeason("Temporada 2026");
    const ana = await seedPlayer("Ana");
    const bia = await seedPlayer("Bia");
    await seedBadge({ playerId: ana, seasonId: s2026, type: "season_podium", position: 1 });
    await seedBadge({ playerId: ana, seasonId: s2025, type: "season_podium", position: 1 });
    await seedBadge({ playerId: bia, seasonId: s2025, type: "season_podium", position: 3 });
    await seedBadge({ playerId: bia, seasonId: s2026, type: "season_podium", position: 2 });

    const result = await getBadgeGroups();

    expect(result[ana]).toEqual([
      {
        position: 1, count: 2,
        seasons: [{ seasonId: s2025, seasonName: "Temporada 2025" }, { seasonId: s2026, seasonName: "Temporada 2026" }],
      },
    ]);
    expect(result[bia]).toEqual([
      { position: 2, count: 1, seasons: [{ seasonId: s2026, seasonName: "Temporada 2026" }] },
      { position: 3, count: 1, seasons: [{ seasonId: s2025, seasonName: "Temporada 2025" }] },
    ]);
  });

  it("Jogador sem Insígnia não aparece", async () => {
    const season = await seedSeason();
    const ana = await seedPlayer("Ana");
    const caio = await seedPlayer("Caio");
    await seedBadge({ playerId: caio, seasonId: season, type: "season_podium", position: 1 });

    const result = await getBadgeGroups();

    expect(Object.keys(result).map(Number)).toEqual([caio]);
    expect(result[ana]).toBeUndefined();
  });
});
