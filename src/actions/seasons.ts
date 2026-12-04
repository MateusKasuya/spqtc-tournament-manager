"use server";

import { requireAdmin } from "@/lib/require-admin";
import { db } from "@/db";
import { badges, seasons, tournaments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { revalidatePath, revalidateTag } from "next/cache";
import { seasonChampions, seasonRankingRows } from "@/db/queries/ranking";
import { seasonBadges } from "@/lib/season-badges";
import { SEASON_OPEN_TOURNAMENT_ERROR } from "@/lib/season-status";
import type { LedgerExecutor } from "@/db/ledger/knockout-ledger";
import { z } from "zod";

const seasonSchema = z.object({
  name: z.string().min(2, "Nome deve ter pelo menos 2 caracteres"),
  startDate: z.string().min(1, "Data de inicio obrigatoria"),
  endDate: z.string().optional(),
  isActive: z.boolean().default(true),
});

export async function createSeason(formData: FormData) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const parsed = seasonSchema.safeParse({
    name: formData.get("name"),
    startDate: formData.get("startDate"),
    endDate: formData.get("endDate") || undefined,
    isActive: formData.get("isActive") !== "false",
  });

  if (!parsed.success) return { error: parsed.error.issues[0].message };

  await db.transaction(async (tx) => {
    if (parsed.data.isActive) {
      await tx.update(seasons).set({ isActive: false });
    }
    await tx.insert(seasons).values({
      name: parsed.data.name,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate || null,
      isActive: parsed.data.isActive,
    });
  });

  revalidatePath("/torneios");
  return { success: "Temporada criada!" };
}

export async function deleteSeason(id: number) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const linked = await db
    .select({ id: tournaments.id })
    .from(tournaments)
    .where(eq(tournaments.seasonId, id))
    .limit(1);

  if (linked.length > 0) {
    return { error: "Temporada possui torneios vinculados e nao pode ser excluida" };
  }

  await db.delete(seasons).where(eq(seasons.id, id));

  revalidatePath("/torneios");
  revalidatePath("/temporadas");
  return { success: "Temporada excluida!" };
}

export async function toggleSeasonActive(id: number) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const result = await db.transaction(async (tx) => {
    const season = await lockAndReadSeason(tx, id);
    if (!season) return { error: SEASON_NOT_FOUND };
    if (season.closedAt) {
      return { error: "Temporada encerrada nao pode ser ativada; reabra a temporada antes" };
    }
    await tx.update(seasons).set({ isActive: false });
    await tx.update(seasons).set({ isActive: true }).where(eq(seasons.id, id));
    return null;
  });
  if (result) return result;

  revalidatePath("/temporadas");
  revalidatePath("/ranking");
  revalidatePath("/torneios");
  return { success: "Temporada ativada!" };
}

// Encerrar e Reabrir mudam o ranking congelado, as temporadas e as Insígnias
// mostradas no perfil de cada Jogador.
function revalidateSeasonClosing() {
  revalidateTag("ranking", { expire: 0 });
  revalidatePath("/ranking");
  revalidatePath("/temporadas");
  revalidatePath("/torneios");
  revalidatePath("/jogadores", "layout");
}

const SEASON_NOT_FOUND = "Temporada nao encontrada";

async function lockAndReadSeason(tx: LedgerExecutor, id: number) {
  const [season] = await tx
    .select({ closedAt: seasons.closedAt })
    .from(seasons)
    .where(eq(seasons.id, id))
    .for("update");
  return season ?? null;
}

export async function closeSeason(id: number) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const result = await db.transaction(async (tx) => {
    const season = await lockAndReadSeason(tx, id);
    if (!season) return { error: SEASON_NOT_FOUND };
    if (season.closedAt) return { error: "Temporada ja esta encerrada" };
    // Trava os torneios da temporada e relê o Status: um torneio não pode ser
    // Encerrado ou redistribuído no meio do congelamento do ranking.
    const stages = await tx
      .select({ id: tournaments.id, status: tournaments.status, date: tournaments.date, finishedAt: tournaments.finishedAt })
      .from(tournaments)
      .where(eq(tournaments.seasonId, id))
      .for("update");
    if (stages.some((t) => t.status === "pending" || t.status === "running")) {
      return { error: SEASON_OPEN_TOURNAMENT_ERROR };
    }

    const ranking = await seasonRankingRows(tx, id);
    const champions = await seasonChampions(tx, id);
    const toGrant = seasonBadges({
      ranking: ranking.map((row) => ({
        playerId: row.playerId,
        points: Number(row.totalPoints ?? 0),
        wins: Number(row.wins),
        bestPosition: Number(row.bestPosition),
      })),
      stages: stages
        .filter((t) => t.status === "finished")
        .map((t) => ({
          tournamentId: t.id,
          date: t.date,
          finishedAt: t.finishedAt,
          championPlayerId: champions.get(t.id) ?? null,
        })),
    });
    if (toGrant.length > 0) {
      await tx.insert(badges).values(toGrant.map((badge) => ({ ...badge, seasonId: id })));
    }
    await tx.update(seasons).set({ closedAt: new Date(), isActive: false }).where(eq(seasons.id, id));
    return null;
  });
  if (result) return result;

  revalidateSeasonClosing();
  return { success: "Temporada encerrada!" };
}

export async function reopenSeason(id: number) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const result = await db.transaction(async (tx) => {
    const season = await lockAndReadSeason(tx, id);
    if (!season) return { error: SEASON_NOT_FOUND };
    if (!season.closedAt) return { error: "Temporada nao esta encerrada" };
    await tx.delete(badges).where(eq(badges.seasonId, id));
    await tx.update(seasons).set({ closedAt: null }).where(eq(seasons.id, id));
    return null;
  });
  if (result) return result;

  revalidateSeasonClosing();
  return { success: "Temporada reaberta!" };
}
