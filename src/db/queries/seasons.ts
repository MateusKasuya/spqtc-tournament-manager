import { db } from "@/db";
import { seasons } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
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

export async function getSeasonById(id: number) {
  const [season] = await db
    .select()
    .from(seasons)
    .where(eq(seasons.id, id));
  return season ?? null;
}

// Trava da temporada encerrada (CONTEXT.md, "Encerrar temporada"): torneio sem
// temporada nunca é travado. Dentro da transação, `lock: "share"` segura a linha
// da temporada até o fim, para quem põe um torneio numa temporada em que ele
// ainda não está: Encerrar temporada só trava os torneios que já estão nela.
export async function isSeasonClosed(
  executor: LedgerExecutor,
  seasonId: number | null,
  { lock }: { lock?: "share" } = {}
): Promise<boolean> {
  if (seasonId === null) return false;
  const query = executor.select({ closedAt: seasons.closedAt }).from(seasons).where(eq(seasons.id, seasonId));
  const [season] = lock ? await query.for(lock) : await query;
  return Boolean(season?.closedAt);
}
