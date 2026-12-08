"use server";

import { requireAdmin } from "@/lib/require-admin";
import { revalidateTournament } from "@/lib/revalidate-tournament";
import {
  STATUS_RULES,
  TOURNAMENT_STATUS_TRANSITIONS,
  type TournamentStatus,
} from "@/lib/tournament-status";
import { db } from "@/db";
import { tournaments, blindStructures, prizeStructures, participants } from "@/db/schema";
import { eq, and, isNotNull } from "drizzle-orm";
import { lockAndReadTournament, lockTournamentRequiringStatus } from "@/db/ledger/knockout-ledger";
import { writeRankingPoints } from "@/db/ledger/ranking-points";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { clockStateColumns, getTournamentRequiringStatus } from "@/db/queries/tournaments";
import { hasAddon, hasConfirmedBuyIn } from "@/db/queries/participants";
import { isSeasonClosed } from "@/db/queries/seasons";
import { lockTargetSeasonIsClosed } from "@/db/ledger/season-lock";
import { SEASON_CLOSED_ERROR } from "@/lib/season-status";
import { alwaysChanges, applyClockTransition } from "@/db/ledger/tournament-clock";
import { buyInBelowRankingFeeError, lockedFieldError } from "@/lib/tournament-edit";
import {
  DEFAULT_POINTS_MULTIPLIER_HUNDREDTHS,
  MAX_POINTS_MULTIPLIER_HUNDREDTHS,
  MIN_POINTS_MULTIPLIER_HUNDREDTHS,
  POINTS_MULTIPLIER_ERROR,
} from "@/lib/points-table";
import { DEFAULT_BLIND_STRUCTURE, DEFAULT_PRIZE_STRUCTURE } from "@/lib/tournament-defaults";
import {
  startTimer as startClockTimer,
  pauseTimer as pauseClockTimer,
  advanceLevel,
  goBackLevel,
  expireLevel as expireLevelClock,
  startBreak as startBreakClock,
  endBreak as endBreakClock,
  reanchorLevel,
} from "@/lib/tournament-clock";

const tournamentSchema = z.object({
  name: z.string().min(2, "Nome deve ter pelo menos 2 caracteres"),
  seasonId: z.number().nullable(),
  date: z.string().min(1, "Data obrigatoria"),
  buyInAmount: z.number().min(0, "Buy-in deve ser >= 0"),
  rebuyAmount: z.number().min(0).default(0),
  addonAmount: z.number().min(0).default(0),
  initialChips: z.number().min(1, "Fichas iniciais obrigatorias"),
  rebuyChips: z.number().min(0).default(0),
  addonChips: z.number().min(0).default(0),
  bonusChipAmount: z.number().min(0).default(0),
  maxRebuys: z.number().min(0).default(0),
  allowAddon: z.boolean().default(false),
  rankingFeeAmount: z.number().min(0).default(0),
  tournamentType: z.enum(["normal", "bounty_builder"]).default("normal"),
  bountyPercentage: z.number().min(1).max(99).default(50),
  pointsMultiplierHundredths: z
    .number()
    .int(POINTS_MULTIPLIER_ERROR)
    .min(MIN_POINTS_MULTIPLIER_HUNDREDTHS, POINTS_MULTIPLIER_ERROR)
    .max(MAX_POINTS_MULTIPLIER_HUNDREDTHS, POINTS_MULTIPLIER_ERROR),
});

const blindLevelsSchema = z
  .array(
    z.object({
      level: z.number().int().min(0),
      smallBlind: z.number().min(0),
      bigBlind: z.number().min(0),
      ante: z.number().min(0),
      durationMinutes: z.number().min(0),
      isBreak: z.boolean(),
      isAddonLevel: z.boolean(),
      isBigAnte: z.boolean(),
    })
  )
  .superRefine((levels, ctx) => {
    const seen = new Set<number>();
    for (const l of levels) {
      if (seen.has(l.level)) {
        ctx.addIssue({ code: "custom", message: `Nivel ${l.level} duplicado` });
      }
      seen.add(l.level);
    }
  });

const prizePositionsSchema = z
  .array(
    z.object({
      position: z.number().int().min(1),
      percentage: z.number().min(0).max(100),
    })
  )
  .superRefine((items, ctx) => {
    const seen = new Set<number>();
    for (const item of items) {
      if (seen.has(item.position)) {
        ctx.addIssue({ code: "custom", message: `Posicao ${item.position} duplicada` });
      }
      seen.add(item.position);
    }
  });

export async function createTournament(formData: FormData) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const seasonIdRaw = formData.get("seasonId");
  const parsed = tournamentSchema.safeParse({
    name: formData.get("name"),
    seasonId: seasonIdRaw ? Number(seasonIdRaw) : null,
    date: formData.get("date"),
    buyInAmount: Number(formData.get("buyInAmount")),
    rebuyAmount: Number(formData.get("rebuyAmount") ?? 0),
    addonAmount: Number(formData.get("addonAmount") ?? 0),
    initialChips: Number(formData.get("initialChips")),
    rebuyChips: Number(formData.get("rebuyChips") ?? 0),
    addonChips: Number(formData.get("addonChips") ?? 0),
    bonusChipAmount: Number(formData.get("bonusChipAmount") ?? 0),
    maxRebuys: Number(formData.get("maxRebuys") ?? 0),
    allowAddon: formData.get("allowAddon") === "true",
    rankingFeeAmount: Number(formData.get("rankingFeeAmount") ?? 0),
    tournamentType: (formData.get("tournamentType") as "normal" | "bounty_builder") ?? "normal",
    bountyPercentage: Number(formData.get("bountyPercentage") ?? 50),
    pointsMultiplierHundredths: Number(
      formData.get("pointsMultiplierHundredths") ?? DEFAULT_POINTS_MULTIPLIER_HUNDREDTHS
    ),
  });

  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const belowFee = buyInBelowRankingFeeError(parsed.data);
  if (belowFee) return { error: belowFee };
  if (await isSeasonClosed(db, parsed.data.seasonId)) return { error: SEASON_CLOSED_ERROR };

  const result = await db.transaction(async (tx) => {
    if (await lockTargetSeasonIsClosed(tx, parsed.data.seasonId)) return { error: SEASON_CLOSED_ERROR };
    const [created] = await tx
      .insert(tournaments)
      .values({
        ...parsed.data,
        date: new Date(parsed.data.date),
        createdBy: auth.user.id,
      })
      .returning({ id: tournaments.id });

    await tx.insert(blindStructures).values(
      DEFAULT_BLIND_STRUCTURE.map((level) => ({
        tournamentId: created.id,
        ...level,
      }))
    );

    await tx.insert(prizeStructures).values(
      DEFAULT_PRIZE_STRUCTURE.map((p) => ({
        tournamentId: created.id,
        position: p.position,
        percentage: String(p.percentage),
      }))
    );

    return { tournamentId: created.id };
  });
  if ("error" in result) return result;

  revalidatePath("/torneios");
  redirect(`/torneios/${result.tournamentId}`);
}

export async function updateTournament(id: number, formData: FormData) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const seasonIdRaw = formData.get("seasonId");
  const parsed = tournamentSchema.safeParse({
    name: formData.get("name"),
    seasonId: seasonIdRaw ? Number(seasonIdRaw) : null,
    date: formData.get("date"),
    buyInAmount: Number(formData.get("buyInAmount")),
    rebuyAmount: Number(formData.get("rebuyAmount") ?? 0),
    addonAmount: Number(formData.get("addonAmount") ?? 0),
    initialChips: Number(formData.get("initialChips")),
    rebuyChips: Number(formData.get("rebuyChips") ?? 0),
    addonChips: Number(formData.get("addonChips") ?? 0),
    bonusChipAmount: Number(formData.get("bonusChipAmount") ?? 0),
    maxRebuys: Number(formData.get("maxRebuys") ?? 0),
    allowAddon: formData.get("allowAddon") === "true",
    rankingFeeAmount: Number(formData.get("rankingFeeAmount") ?? 0),
    tournamentType: (formData.get("tournamentType") as "normal" | "bounty_builder") ?? "normal",
    bountyPercentage: Number(formData.get("bountyPercentage") ?? 50),
    pointsMultiplierHundredths: Number(
      formData.get("pointsMultiplierHundredths") ?? DEFAULT_POINTS_MULTIPLIER_HUNDREDTHS
    ),
  });

  if (!parsed.success) return { error: parsed.error.issues[0].message };

  // A temporada de origem é conferida pela precondição do torneio; a de destino, aqui.
  const loaded = await getTournamentRequiringStatus(id, STATUS_RULES.tournamentData);
  if ("error" in loaded) return loaded;
  if (await isSeasonClosed(db, parsed.data.seasonId)) return { error: SEASON_CLOSED_ERROR };

  // Trava a linha e relê: um buy-in confirmado, uma troca de Status ou um
  // Encerrar temporada no meio não pode furar a checagem dos campos travados.
  const refusal = await db.transaction(async (tx) => {
    const reread = await lockTournamentRequiringStatus(tx, id, STATUS_RULES.tournamentData);
    if ("error" in reread) return reread.error;
    const current = reread.tournament;
    // Mover para outra temporada trava a de destino: Encerrar temporada só
    // trava os torneios que já estão nela.
    if (
      parsed.data.seasonId !== current.seasonId &&
      (await lockTargetSeasonIsClosed(tx, parsed.data.seasonId))
    ) {
      return SEASON_CLOSED_ERROR;
    }

    const facts = { hasConfirmedBuyIn: await hasConfirmedBuyIn(id, tx), hasAddon: await hasAddon(id, tx) };
    const locked = lockedFieldError(current, facts, parsed.data);
    if (locked) return locked;
    const belowFee = buyInBelowRankingFeeError(parsed.data, current);
    if (belowFee) return belowFee;

    await tx
      .update(tournaments)
      .set({
        ...parsed.data,
        date: new Date(parsed.data.date),
        updatedAt: new Date(),
      })
      .where(eq(tournaments.id, id));
    return null;
  });
  if (refusal) return { error: refusal };

  revalidateTournament(id);
  revalidatePath("/torneios");
  redirect(`/torneios/${id}`);
}

export async function updateTournamentStatus(
  id: number,
  status: TournamentStatus
) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  // Trava a linha e decide pela releitura: duas transições que saem do mesmo
  // Status entram em fila, e a segunda vê o Status que a primeira gravou.
  const outcome = await db.transaction(async (tx): Promise<{ error: string } | { applied: boolean }> => {
    const current = await lockAndReadTournament(tx, id);
    if (!current) return { error: "Torneio nao encontrado" };
    // Antes do no-op de re-encerrar: numa temporada encerrada nada muda o Status.
    if (await isSeasonClosed(tx, current.seasonId)) return { error: SEASON_CLOSED_ERROR };
    // Re-encerrar é no-op silencioso de sucesso: não recalcula os pontos.
    if (status === "finished" && current.status === "finished") return { applied: false };
    if (!TOURNAMENT_STATUS_TRANSITIONS[current.status].includes(status)) {
      return { error: "Transicao de status invalida" };
    }

    const now = new Date();
    await tx
      .update(tournaments)
      .set({ status, finishedAt: status === "finished" ? now : null, updatedAt: now })
      .where(eq(tournaments.id, id));

    if (status === "finished") {
      const finishedParticipants = await tx
        .select({
          id: participants.id,
          playerId: participants.playerId,
          finishPosition: participants.finishPosition,
        })
        .from(participants)
        .where(and(eq(participants.tournamentId, id), isNotNull(participants.finishPosition)));
      await writeRankingPoints(tx, current, finishedParticipants);
    }
    return { applied: true };
  });
  if ("error" in outcome) return outcome;
  if (!outcome.applied) return { success: true };

  if (status === "finished") {
    revalidateTag("ranking", { expire: 0 });
  }

  revalidateTournament(id);
  revalidatePath("/torneios");
  revalidatePath("/ranking");
  return { success: true };
}

export async function deleteTournament(id: number) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const loaded = await getTournamentRequiringStatus(id, STATUS_RULES.deletion);
  if ("error" in loaded) return loaded;

  // Trava a linha e relê: um Iniciar ou Encerrar no meio não pode deixar
  // apagar um torneio Rodando ou Encerrado.
  const refusal = await db.transaction(async (tx) => {
    const reread = await lockTournamentRequiringStatus(tx, id, STATUS_RULES.deletion);
    if ("error" in reread) return reread.error;

    await tx.delete(tournaments).where(eq(tournaments.id, id));
    return null;
  });
  if (refusal) return { error: refusal };

  revalidatePath("/torneios");
  redirect("/torneios");
}

export async function updateBlindStructure(
  tournamentId: number,
  levels: {
    level: number;
    smallBlind: number;
    bigBlind: number;
    ante: number;
    durationMinutes: number;
    isBreak: boolean;
    isAddonLevel: boolean;
    isBigAnte: boolean;
  }[]
) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const parsed = blindLevelsSchema.safeParse(levels);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const loaded = await getTournamentRequiringStatus(tournamentId, STATUS_RULES.structures);
  if ("error" in loaded) return loaded;

  try {
    await db.transaction(async (tx) => {
      // Trava a linha: o estado do Relógio lido aqui é regravado inteiro
      // depois, e um clique no Relógio no meio não pode ser sobrescrito.
      const [tournament] = await tx
        .select(clockStateColumns)
        .from(tournaments)
        .where(eq(tournaments.id, tournamentId))
        .for("update");

      // Conteudo do Nivel atual antes da edicao, pra reancorar (reanchorLevel).
      const [oldCurrent] = tournament
        ? await tx
            .select({
              level: blindStructures.level,
              smallBlind: blindStructures.smallBlind,
              bigBlind: blindStructures.bigBlind,
              ante: blindStructures.ante,
              durationMinutes: blindStructures.durationMinutes,
              isBreak: blindStructures.isBreak,
              isAddonLevel: blindStructures.isAddonLevel,
              isBigAnte: blindStructures.isBigAnte,
            })
            .from(blindStructures)
            .where(
              and(
                eq(blindStructures.tournamentId, tournamentId),
                eq(blindStructures.level, tournament.currentBlindLevel)
              )
            )
        : [];

      await tx
        .delete(blindStructures)
        .where(eq(blindStructures.tournamentId, tournamentId));

      if (levels.length > 0) {
        // Only map the data columns explicitly. The editor's level objects may
        // carry stale `id`/`tournamentId` from when they were loaded (the rows
        // come straight from the DB), and spreading those into the insert would
        // force explicit values into the `serial` primary key — which collides
        // with existing rows and never advances the sequence. Let the DB assign
        // fresh ids.
        await tx.insert(blindStructures).values(
          levels.map((l) => ({
            tournamentId,
            level: l.level,
            smallBlind: l.smallBlind,
            bigBlind: l.bigBlind,
            ante: l.ante,
            durationMinutes: l.durationMinutes,
            isBreak: l.isBreak,
            isAddonLevel: l.isAddonLevel,
            isBigAnte: l.isBigAnte,
          }))
        );
      }

      if (tournament) {
        const result = reanchorLevel(tournament, oldCurrent ?? null, levels);
        if (result.ok && result.changed) {
          await tx
            .update(tournaments)
            .set({
              currentBlindLevel: result.state.currentBlindLevel,
              timerRunning: result.state.timerRunning,
              timerStartedAt: result.state.timerStartedAt,
              timerRemainingSecs: result.state.timerRemainingSecs,
              updatedAt: new Date(),
            })
            .where(eq(tournaments.id, tournamentId));
        }
      }
    });
  } catch (e) {
    console.error("updateBlindStructure failed", e);
    return {
      error: e instanceof Error ? `Erro ao salvar blinds: ${e.message}` : "Erro ao salvar blinds",
    };
  }

  revalidateTournament(tournamentId);
  return { success: "Estrutura de blinds atualizada!" };
}

export async function deletePrizeStructure(tournamentId: number) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const loaded = await getTournamentRequiringStatus(tournamentId, STATUS_RULES.structures);
  if ("error" in loaded) return loaded;

  await db.delete(prizeStructures).where(eq(prizeStructures.tournamentId, tournamentId));

  revalidateTournament(tournamentId);
  return { success: true };
}

export async function startTimer(tournamentId: number) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const result = await applyClockTransition(tournamentId, (state, levels, now) =>
    alwaysChanges(startClockTimer(state, levels, now))
  );
  if ("error" in result) return result;

  revalidateTournament(tournamentId);
  return { success: true };
}

export async function pauseTimer(tournamentId: number) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const result = await applyClockTransition(tournamentId, (state, _levels, now) =>
    alwaysChanges(pauseClockTimer(state, now))
  );
  if ("error" in result) return result;

  revalidateTournament(tournamentId);
  return { success: true };
}

export async function advanceBlindLevel(tournamentId: number) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const result = await applyClockTransition(tournamentId, (state, levels, now) =>
    alwaysChanges(advanceLevel(state, levels, now))
  );
  if ("error" in result) return result;

  revalidateTournament(tournamentId);
  return { success: true };
}

export async function goBackBlindLevel(tournamentId: number) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const result = await applyClockTransition(tournamentId, (state, levels) =>
    alwaysChanges(goBackLevel(state, levels))
  );
  if ("error" in result) return result;

  revalidateTournament(tournamentId);
  return { success: true };
}

// Fim do nível: a tela informa o timerStartedAt que observou. Se outra
// aba/dispositivo admin já processou este mesmo zero (o gravado mudou, ou o
// update perde a corrida), responde sucesso em silêncio em vez de avançar de
// novo e pular um Nível.
export async function expireLevel(tournamentId: number, observedTimerStartedAt: string | null) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const result = await applyClockTransition(
    tournamentId,
    (state, levels, now) => expireLevelClock(state, levels, observedTimerStartedAt, now),
    { onConflict: "ignore" }
  );
  if ("error" in result) return result;

  if (result.changed) revalidateTournament(tournamentId);
  return { success: true };
}

export async function startBreak(tournamentId: number, durationMinutes: number) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const result = await applyClockTransition(
    tournamentId,
    (state, _levels, now) => ({ ok: true, changed: true, state: startBreakClock(state, durationMinutes, now) }),
    // Além do estado lido, exige "sem intervalo ativo": uma tela
    // defasada que lê o intervalo já ativo sobrescreveria levelRemainingSecs
    // com o tempo do próprio intervalo e o Nível perderia o tempo guardado.
    { guard: eq(tournaments.breakActive, false) }
  );
  if ("error" in result) return result;

  revalidateTournament(tournamentId);
  return { success: true };
}

// Idempotente: se duas abas admin disparam o "Encerrar intervalo" ou o
// auto-advance no mesmo instante, a segunda chamada acha o intervalo ja
// encerrado e nao zera timerRemainingSecs de novo.
export async function endBreak(tournamentId: number) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const result = await applyClockTransition(tournamentId, (state) => endBreakClock(state));
  if ("error" in result) return result;

  if (result.changed) revalidateTournament(tournamentId);
  return { success: true };
}

export async function updatePrizeStructure(
  tournamentId: number,
  positions: { position: number; percentage: number }[]
) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth;

  const parsed = prizePositionsSchema.safeParse(positions);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const total = positions.reduce((sum, p) => sum + p.percentage, 0);
  if (Math.abs(total - 100) > 0.01) {
    return { error: `Percentuais devem somar 100% (atual: ${total}%)` };
  }

  const loaded = await getTournamentRequiringStatus(tournamentId, STATUS_RULES.structures);
  if ("error" in loaded) return loaded;

  try {
    await db.transaction(async (tx) => {
      await tx
        .delete(prizeStructures)
        .where(eq(prizeStructures.tournamentId, tournamentId));

      if (positions.length > 0) {
        await tx.insert(prizeStructures).values(
          positions.map((p) => ({
            tournamentId,
            position: p.position,
            percentage: String(p.percentage),
          }))
        );
      }
    });
  } catch (e) {
    console.error("updatePrizeStructure failed", e);
    return {
      error: e instanceof Error ? `Erro ao salvar premios: ${e.message}` : "Erro ao salvar premios",
    };
  }

  revalidateTournament(tournamentId);
  return { success: "Estrutura de premios atualizada!" };
}
