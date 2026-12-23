import { describe, it, expect } from "vitest";
import { tournaments } from "@/db/schema";
import { MESA_CONFIG_COLUMNS } from "@/lib/mesa-snapshot";

describe("Mesa ao vivo: projecao da configuracao do torneio", () => {
  it("as colunas cruas da configuracao batem com o schema do torneio", () => {
    for (const [key, raw] of Object.entries(MESA_CONFIG_COLUMNS)) {
      expect(tournaments[key as keyof typeof MESA_CONFIG_COLUMNS].name).toBe(raw);
    }
  });
});
