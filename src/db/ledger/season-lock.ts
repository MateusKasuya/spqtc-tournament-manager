// Leituras da temporada com lock, dentro da transação do chamador (Encerrar e
// Reabrir temporada, Trava da temporada encerrada). A leitura sem lock, fora da
// transação, é `isSeasonClosed` (`src/db/queries/seasons.ts`).
import { eq } from "drizzle-orm";
import { seasons } from "@/db/schema";
import type { LedgerExecutor } from "@/db/ledger/knockout-ledger";

// `update` serializa quem muda a temporada (Encerrar, Reabrir, ativar);
// `share` só segura a linha até o fim da transação, contra um Encerrar no meio.
export async function lockAndReadSeason(tx: LedgerExecutor, seasonId: number, mode: "update" | "share") {
  const [season] = await tx
    .select({ closedAt: seasons.closedAt })
    .from(seasons)
    .where(eq(seasons.id, seasonId))
    .for(mode);
  return season ?? null;
}

// Quem põe um torneio numa temporada (criar, mover entre temporadas) trava a de
// destino: Encerrar temporada só trava os torneios que já estão nela. Torneio
// sem temporada nunca é travado.
export async function lockTargetSeasonIsClosed(tx: LedgerExecutor, seasonId: number | null): Promise<boolean> {
  if (seasonId === null) return false;
  return Boolean((await lockAndReadSeason(tx, seasonId, "share"))?.closedAt);
}
