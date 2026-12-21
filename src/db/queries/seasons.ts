import { db } from "@/db";
import { seasons } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { pickCurrentSeason } from "@/lib/season-status";
import type { LedgerExecutor } from "@/db/ledger/knockout-ledger";

export async function getSeasons() {
  return db.select().from(seasons).orderBy(desc(seasons.createdAt));
}

export async function getActiveSeason() {
  const [season] = await db
    .select()
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);
  return season ?? null;
}

// Temporada em foco nas telas (ver pickCurrentSeason).
export async function getCurrentSeason() {
  return pickCurrentSeason(await getSeasons());
}

export async function getSeasonById(id: number) {
  const [season] = await db
    .select()
    .from(seasons)
    .where(eq(seasons.id, id));
  return season ?? null;
}

// Trava da temporada encerrada (CONTEXT.md, "Encerrar temporada"): torneio sem
// temporada nunca é travado. A leitura com lock, dentro da transação, mora em
// `src/db/ledger/season-lock.ts`.
export async function isSeasonClosed(executor: LedgerExecutor, seasonId: number | null): Promise<boolean> {
  if (seasonId === null) return false;
  const [season] = await executor
    .select({ closedAt: seasons.closedAt })
    .from(seasons)
    .where(eq(seasons.id, seasonId));
  return Boolean(season?.closedAt);
}
