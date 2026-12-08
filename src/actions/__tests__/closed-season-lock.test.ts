import { describe, it, expect, vi, afterEach } from "vitest";
import { eq } from "drizzle-orm";
import {
  advanceBlindLevel,
  createTournament,
  deleteTournament,
  startTimer,
  updateTournament,
  updateTournamentStatus,
} from "@/actions/tournaments";
import {
  addAddon,
  addBonusChip,
  addDoubleRebuy,
  addParticipant,
  addParticipants,
  addRebuy,
  confirmBuyIn,
  distributePayouts,
  eliminatePlayer,
  removeParticipant,
  undoAddon,
  undoBonusChip,
  undoBuyIn,
  undoElimination,
  undoRebuy,
} from "@/actions/participants";
import { closeSeason, reopenSeason } from "@/actions/seasons";
import { SEASON_CLOSED_ERROR } from "@/lib/season-status";
import * as seasonQueries from "@/db/queries/seasons";
import * as tournamentQueries from "@/db/queries/tournaments";
import { getTournamentFinancialSummary } from "@/db/queries/transactions";
import { testDb } from "@/test/db";
import * as schema from "@/db/schema";
import { blindStructures, seasons, tournaments } from "@/db/schema";
import {
  makeLevels,
  seedParticipant,
  seedPlayer,
  seedPlayingParticipants,
  seedSeason,
  seedTournament,
  seedUser,
} from "@/test/setup";

// Trava da temporada encerrada (CONTEXT.md "Encerrar temporada", ADR 0006, #185):
// nenhuma ação muda o ranking de uma temporada encerrada até Reabrir temporada.

afterEach(() => {
  vi.restoreAllMocks();
});

async function closedSeason(name = "Encerrada") {
  const season = await seedSeason(name);
  expect(await closeSeason(season)).not.toHaveProperty("error");
  return season;
}

// Estado que Encerrar temporada não deixaria criar (torneio Pendente ou Rodando
// numa temporada encerrada): exercita a guarda como segunda proteção.
async function closeDirectly(season: number) {
  await testDb.update(seasons).set({ closedAt: new Date() }).where(eq(seasons.id, season));
}

const MUTABLE_TABLES = [schema.tournaments, schema.participants, schema.transactions, schema.blindStructures, schema.prizeStructures];

async function dumpDb() {
  return Promise.all(MUTABLE_TABLES.map((table) => testDb.select().from(table)));
}

const tournamentRow = async (t: number) => (await testDb.select().from(tournaments).where(eq(tournaments.id, t)))[0];

function newTournamentForm(fields: Record<string, string | number>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ name: "Torneio", date: "2026-11-06", initialChips: 10000, buyInAmount: 100, ...fields })) {
    fd.set(k, String(v));
  }
  return fd;
}

// Formulário fiel ao torneio (a tela reenvia todos os campos), com as alterações por cima.
async function editForm(t: number, changes: Record<string, string | number | null> = {}) {
  const row = await tournamentRow(t);
  const fields: Record<string, string | number | boolean | null> = {
    name: row.name,
    seasonId: row.seasonId,
    date: row.date.toISOString(),
    buyInAmount: row.buyInAmount,
    initialChips: row.initialChips,
    pointsMultiplierHundredths: row.pointsMultiplierHundredths,
    ...changes,
  };
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v !== null) fd.set(k, String(v));
  }
  return fd;
}

// A temporada é encerrada logo depois da primeira checagem dela (a de fora da
// transação), que ainda a vê aberta: só a releitura sob trava pode recusar.
function closeRightAfterFirstCheck(season: number) {
  const original = seasonQueries.isSeasonClosed;
  let checked = false;
  vi.spyOn(seasonQueries, "isSeasonClosed").mockImplementation(async (executor, seasonId, options) => {
    if (seasonId === season && !checked) {
      checked = true;
      await closeDirectly(season);
      return false;
    }
    return original(executor, seasonId, options);
  });
}

describe("createTournament", () => {
  it("numa temporada encerrada e recusado e nao cria nada", async () => {
    await seedUser();
    const season = await closedSeason();

    expect(await createTournament(newTournamentForm({ seasonId: season }))).toEqual({ error: SEASON_CLOSED_ERROR });
    expect(await testDb.select().from(tournaments)).toEqual([]);
  });

  it("temporada encerrada entre a checagem de fora e a transacao: a releitura recusa", async () => {
    await seedUser();
    const season = await seedSeason();
    closeRightAfterFirstCheck(season);

    expect(await createTournament(newTournamentForm({ seasonId: season }))).toEqual({ error: SEASON_CLOSED_ERROR });
    expect(await testDb.select().from(tournaments)).toEqual([]);
  });

  it("depois de Reabrir temporada volta a funcionar", async () => {
    await seedUser();
    const season = await closedSeason();
    expect(await reopenSeason(season)).not.toHaveProperty("error");

    expect(await createTournament(newTournamentForm({ seasonId: season }))).toBeUndefined();
    expect(await testDb.select().from(tournaments).where(eq(tournaments.seasonId, season))).toHaveLength(1);
  });
});

describe("updateTournament", () => {
  it("mover um torneio para dentro de uma temporada encerrada e recusado", async () => {
    const open = await seedSeason("Aberta");
    const closed = await closedSeason();
    const t = await seedTournament({ name: "Torneio", seasonId: open, status: "pending" });

    expect(await updateTournament(t, await editForm(t, { seasonId: closed }))).toEqual({ error: SEASON_CLOSED_ERROR });
    expect((await tournamentRow(t)).seasonId).toBe(open);
  });

  it("mover um torneio para fora de uma temporada encerrada e recusado", async () => {
    const open = await seedSeason("Aberta");
    const closed = await seedSeason("Encerrada");
    const t = await seedTournament({ name: "Torneio", seasonId: closed, status: "pending" });
    await closeDirectly(closed);

    expect(await updateTournament(t, await editForm(t, { seasonId: open }))).toEqual({ error: SEASON_CLOSED_ERROR });
    expect(await updateTournament(t, await editForm(t, { seasonId: null }))).toEqual({ error: SEASON_CLOSED_ERROR });
    expect((await tournamentRow(t)).seasonId).toBe(closed);
  });

  it("editar um torneio de temporada encerrada e recusado", async () => {
    const closed = await seedSeason("Encerrada");
    const t = await seedTournament({ name: "Torneio", seasonId: closed, status: "pending" });
    await closeDirectly(closed);

    expect(await updateTournament(t, await editForm(t, { name: "Outro nome" }))).toEqual({ error: SEASON_CLOSED_ERROR });
    expect((await tournamentRow(t)).name).toBe("Torneio");
  });

  it("temporada de destino encerrada entre a checagem de fora e a trava: a releitura recusa", async () => {
    const open = await seedSeason("Aberta");
    const target = await seedSeason("Destino");
    const t = await seedTournament({ name: "Torneio", seasonId: open, status: "pending" });
    const form = await editForm(t, { seasonId: target });
    closeRightAfterFirstCheck(target);

    expect(await updateTournament(t, form)).toEqual({ error: SEASON_CLOSED_ERROR });
    expect((await tournamentRow(t)).seasonId).toBe(open);
  });

  it("temporada de origem encerrada entre a checagem de fora e a trava: a releitura recusa", async () => {
    const season = await seedSeason();
    const t = await seedTournament({ name: "Torneio", seasonId: season, status: "pending" });
    const form = await editForm(t, { name: "Outro nome" });
    closeRightAfterFirstCheck(season);

    expect(await updateTournament(t, form)).toEqual({ error: SEASON_CLOSED_ERROR });
    expect((await tournamentRow(t)).name).toBe("Torneio");
  });

  it("depois de Reabrir temporada mover para dentro dela volta a funcionar", async () => {
    const open = await seedSeason("Aberta");
    const closed = await closedSeason();
    const t = await seedTournament({ name: "Torneio", seasonId: open, status: "pending" });
    expect(await reopenSeason(closed)).not.toHaveProperty("error");

    expect(await updateTournament(t, await editForm(t, { seasonId: closed }))).toBeUndefined();
    expect((await tournamentRow(t)).seasonId).toBe(closed);
  });

  it("torneio sem temporada nao e afetado", async () => {
    await closedSeason();
    const t = await seedTournament({ name: "Torneio", status: "pending" });

    expect(await updateTournament(t, await editForm(t, { name: "Outro nome" }))).toBeUndefined();
    expect((await tournamentRow(t)).name).toBe("Outro nome");
  });
});

describe("updateTournamentStatus", () => {
  it.each(["finished", "cancelled"] as const)("mudar para %s um torneio Encerrado de temporada encerrada e recusado", async (status) => {
    const season = await seedSeason();
    const t = await seedTournament({ seasonId: season, status: "finished" });
    expect(await closeSeason(season)).not.toHaveProperty("error");

    expect(await updateTournamentStatus(t, status)).toEqual({ error: SEASON_CLOSED_ERROR });
    expect((await tournamentRow(t)).status).toBe("finished");
  });

  it("encerrar um torneio Rodando de temporada encerrada e recusado", async () => {
    const season = await seedSeason();
    const t = await seedTournament({ seasonId: season, status: "running" });
    await closeDirectly(season);

    expect(await updateTournamentStatus(t, "finished")).toEqual({ error: SEASON_CLOSED_ERROR });
    expect((await tournamentRow(t)).status).toBe("running");
  });

  it("depois de Reabrir temporada volta a funcionar", async () => {
    const season = await seedSeason();
    const t = await seedTournament({ seasonId: season, status: "running" });
    await closeDirectly(season);
    expect(await reopenSeason(season)).not.toHaveProperty("error");

    expect(await updateTournamentStatus(t, "finished")).toEqual({ success: true });
    expect((await tournamentRow(t)).status).toBe("finished");
  });
});

describe("deleteTournament", () => {
  it("excluir um torneio Cancelado de temporada encerrada e recusado", async () => {
    const season = await seedSeason();
    const t = await seedTournament({ seasonId: season, status: "cancelled" });
    expect(await closeSeason(season)).not.toHaveProperty("error");

    expect(await deleteTournament(t)).toEqual({ error: SEASON_CLOSED_ERROR });
    expect(await tournamentRow(t)).toBeDefined();
  });

  it("temporada encerrada entre a checagem de fora e a trava: a releitura recusa", async () => {
    const season = await seedSeason();
    const t = await seedTournament({ seasonId: season, status: "cancelled" });
    const row = await tournamentRow(t);
    vi.spyOn(tournamentQueries, "getTournamentRequiringStatus").mockImplementationOnce(async () => {
      await closeDirectly(season);
      return { tournament: row };
    });

    expect(await deleteTournament(t)).toEqual({ error: SEASON_CLOSED_ERROR });
    expect(await tournamentRow(t)).toBeDefined();
  });

  it("depois de Reabrir temporada volta a funcionar", async () => {
    const season = await seedSeason();
    const t = await seedTournament({ seasonId: season, status: "cancelled" });
    expect(await closeSeason(season)).not.toHaveProperty("error");
    expect(await reopenSeason(season)).not.toHaveProperty("error");

    await deleteTournament(t);
    expect(await tournamentRow(t)).toBeUndefined();
  });
});

// Ações de participante e de Mesa: já exigem Pendente ou Rodando, que uma
// temporada encerrada não tem; a guarda ali é só a segunda proteção. O torneio
// fica Rodando numa temporada encerrada direto no banco.
const LIVE_TOURNAMENT = { status: "running", rebuyAmount: 50, allowAddon: true, addonAmount: 30, bonusChipAmount: 5000 } as const;

async function playing(t: number) {
  return seedPlayingParticipants(t, 3);
}

async function withLevels(t: number) {
  await testDb.insert(blindStructures).values(makeLevels(3).map((l) => ({ ...l, tournamentId: t })));
}

const BACKSTOP: { label: string; prepare: (t: number) => Promise<() => Promise<unknown>> }[] = [
  { label: "addParticipant", prepare: async (t) => { const pl = await seedPlayer(); return () => addParticipant(t, pl); } },
  { label: "addParticipants", prepare: async (t) => { const pl = await seedPlayer(); return () => addParticipants(t, [pl]); } },
  { label: "removeParticipant", prepare: async (t) => { const p = await seedParticipant(t, await seedPlayer()); return () => removeParticipant(p); } },
  { label: "confirmBuyIn", prepare: async (t) => { const p = await seedParticipant(t, await seedPlayer()); return () => confirmBuyIn(p); } },
  {
    label: "undoBuyIn",
    prepare: async (t) => {
      const p = await seedParticipant(t, await seedPlayer());
      expect(await confirmBuyIn(p)).not.toHaveProperty("error");
      return () => undoBuyIn(p);
    },
  },
  { label: "addRebuy", prepare: async (t) => { const [p] = await playing(t); return () => addRebuy(p); } },
  { label: "addDoubleRebuy", prepare: async (t) => { const [p] = await playing(t); return () => addDoubleRebuy(p); } },
  { label: "addAddon", prepare: async (t) => { const [p] = await playing(t); return () => addAddon(p); } },
  { label: "addBonusChip", prepare: async (t) => { const [p] = await playing(t); return () => addBonusChip(p); } },
  { label: "eliminatePlayer", prepare: async (t) => { const [p] = await playing(t); return () => eliminatePlayer(p); } },
  {
    label: "undoRebuy",
    prepare: async (t) => { const [p] = await playing(t); expect(await addRebuy(p)).not.toHaveProperty("error"); return () => undoRebuy(p); },
  },
  {
    label: "undoAddon",
    prepare: async (t) => { const [p] = await playing(t); expect(await addAddon(p)).not.toHaveProperty("error"); return () => undoAddon(p); },
  },
  {
    label: "undoBonusChip",
    prepare: async (t) => { const [p] = await playing(t); expect(await addBonusChip(p)).not.toHaveProperty("error"); return () => undoBonusChip(p); },
  },
  {
    label: "undoElimination",
    prepare: async (t) => {
      const [p] = await playing(t);
      expect(await eliminatePlayer(p)).not.toHaveProperty("error");
      return () => undoElimination(p);
    },
  },
  { label: "startTimer", prepare: async (t) => { await withLevels(t); return () => startTimer(t); } },
  { label: "advanceBlindLevel", prepare: async (t) => { await withLevels(t); return () => advanceBlindLevel(t); } },
];

describe("acoes de participante e de Mesa (segunda protecao)", () => {
  it.each(BACKSTOP)("$label num torneio de temporada encerrada e recusado sem gravar nada", async ({ prepare }) => {
    const season = await seedSeason();
    const t = await seedTournament({ ...LIVE_TOURNAMENT, seasonId: season });
    const call = await prepare(t);
    await closeDirectly(season);
    const before = await dumpDb();

    expect(await call()).toEqual({ error: SEASON_CLOSED_ERROR });
    expect(await dumpDb()).toEqual(before);
  });

  it.each(BACKSTOP)("$label depois de Reabrir temporada volta a funcionar", async ({ prepare }) => {
    const season = await seedSeason();
    const t = await seedTournament({ ...LIVE_TOURNAMENT, seasonId: season });
    const call = await prepare(t);
    await closeDirectly(season);
    expect(await reopenSeason(season)).not.toHaveProperty("error");

    expect(await call()).not.toHaveProperty("error");
  });
});

describe("distributePayouts", () => {
  // Torneio Encerrado com um buy-in de 100 confirmado (Prize pool 100).
  async function finishedWithOnePlayer(season: number) {
    const t = await seedTournament({ seasonId: season, status: "running", buyInAmount: 100 });
    const player = await seedPlayer("Ana");
    expect(await confirmBuyIn(await seedParticipant(t, player))).not.toHaveProperty("error");
    await testDb.update(tournaments).set({ status: "finished" }).where(eq(tournaments.id, t));
    return { t, player };
  }

  it("refazer a distribuicao num torneio de temporada encerrada e recusado", async () => {
    const season = await seedSeason();
    const { t, player } = await finishedWithOnePlayer(season);
    expect(await closeSeason(season)).not.toHaveProperty("error");

    expect(await distributePayouts(t, [{ playerId: player, amount: 100, position: 1 }])).toEqual({ error: SEASON_CLOSED_ERROR });
    expect((await getTournamentFinancialSummary(t)).prize).toBe(0);
  });

  it("depois de Reabrir temporada volta a funcionar", async () => {
    const season = await seedSeason();
    const { t, player } = await finishedWithOnePlayer(season);
    expect(await closeSeason(season)).not.toHaveProperty("error");
    expect(await reopenSeason(season)).not.toHaveProperty("error");

    expect(await distributePayouts(t, [{ playerId: player, amount: 100, position: 1 }])).not.toHaveProperty("error");
    expect((await getTournamentFinancialSummary(t)).prize).toBe(100);
  });
});
