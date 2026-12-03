// Banco de amostra da retrospectiva (#179): PGlite em memória com o schema de teste
// e uma temporada fictícia (nomes inventados), para gerar o PDF de exemplo sem
// tocar em produção nem expor dados reais num repo público. 8 etapas, duas Bounty
// Builder e a final valendo 2x. Determinístico (PRNG com semente fixa).

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "../../src/db/schema";
import { participants, players, prizeStructures, seasons, tournaments, transactions, users } from "../../src/db/schema";
import { rankingPoints } from "../../src/lib/points-table";
import { initialBounty } from "../../src/lib/knockout-ledger";

const NAMES = [
  "Astro", "Bigode", "Cebola", "Dentinho", "Esquilo", "Faísca", "Grilo",
  "Jacaré", "Lontra", "Marreco", "Pernalonga", "Quiabo", "Tatu", "Zebra",
];
const STRUCTURE = [45, 25, 15, 10, 5];
const ADMIN_ID = "00000000-0000-0000-0000-0000000000aa";

function prng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32;
    return s / 2 ** 32;
  };
}

export async function sampleDb() {
  const pg = new PGlite();
  const db = drizzle(pg, { schema });
  const schemaSql = readFileSync(fileURLToPath(new URL("../../src/test/schema.sql", import.meta.url)), "utf8");
  await pg.exec(schemaSql);

  const rand = prng(2026);

  await db.insert(users).values({ id: ADMIN_ID, email: "admin@example.com", name: "Admin", role: "admin" });
  const [season] = await db
    .insert(seasons)
    .values({ name: "Temporada Exemplo", startDate: "2026-01-01" })
    .returning();
  const playerRows = await db
    .insert(players)
    .values(NAMES.map((name) => ({ name, nickname: name.toUpperCase() })))
    .returning();

  for (let stage = 1; stage <= 8; stage++) {
    const isBounty = stage === 3 || stage === 6;
    const isFinal = stage === 8;
    const start = new Date(Date.UTC(2026, stage, 10, 23, 0));
    const rules = {
      tournamentType: (isBounty ? "bounty_builder" : "normal") as "bounty_builder" | "normal",
      buyInAmount: 10000,
      rebuyAmount: 5000,
      addonAmount: 5000,
      rankingFeeAmount: 1000,
      bountyPercentage: 50,
    };
    const [t] = await db
      .insert(tournaments)
      .values({
        name: isFinal ? "Etapa Final 2026" : `${stage}ª Etapa 2026`,
        date: start,
        status: "finished",
        seasonId: season.id,
        initialChips: 20000,
        allowAddon: true,
        pointsMultiplierHundredths: isFinal ? 200 : 100,
        createdBy: ADMIN_ID,
        ...rules,
      })
      .returning();
    await db
      .insert(prizeStructures)
      .values(STRUCTURE.map((percentage, i) => ({ tournamentId: t.id, position: i + 1, percentage: String(percentage) })));

    // Quem joga e em que ordem cai: a ordem do array é a Posição final.
    const field = [...playerRows].sort(() => rand() - 0.5).slice(0, 9 + Math.floor(rand() * 5));
    const n = field.length;
    const rebuys = field.map(() => (rand() < 0.45 ? 1 + Math.floor(rand() * 3) : 0));
    const collected = field.reduce((acc, _, i) => acc + 10000 + rebuys[i] * 5000 + 5000, 0);
    const bountyArmed = isBounty
      ? field.length * initialBounty(rules) + rebuys.reduce((a, b) => a + b, 0) * 2500
      : 0;
    const prizePool = collected - n * 1000 - bountyArmed;

    // Knockouts em Bounty Builder: cada queda (Rebuy ou Eliminação) para alguém que
    // terminou melhor; o Bounty segue a regra de metade em dinheiro, aproximada.
    const kos: { eliminator: number; victim: number }[] = [];
    if (isBounty) {
      field.forEach((_, i) => {
        if (i === 0) return;
        for (let k = 0; k <= rebuys[i]; k++) kos.push({ eliminator: Math.floor(rand() * i), victim: i });
      });
    }
    const koCount = field.map((_, i) => kos.filter((k) => k.eliminator === i).length);
    const bounties = koCount.map((c) => c * Math.floor(initialBounty(rules) / 2));

    const inserted = await db
      .insert(participants)
      .values(
        field.map((p, i) => {
          const position = i + 1;
          const isChampion = position === 1;
          return {
            tournamentId: t.id,
            playerId: p.id,
            buyInPaid: true,
            rebuyCount: rebuys[i],
            addonCount: 1,
            finishPosition: position,
            pointsEarned: String(rankingPoints(position, koCount[i], isFinal ? 200 : 100)),
            prizeAmount: position <= STRUCTURE.length ? Math.floor((prizePool * STRUCTURE[i]) / 100) : 0,
            bountiesCollected: bounties[i],
            status: (isChampion ? "finished" : "eliminated") as "finished" | "eliminated",
            // Cai o último (n) primeiro; a Coroação entre 3h e 4h30 depois do início.
            eliminatedAt: isChampion
              ? null
              : new Date(start.getTime() + ((n - position + 1) / n) * (180 + rand() * 90) * 60_000),
          };
        })
      )
      .returning();

    await db.insert(transactions).values([
      ...inserted.map((p, i) => ({
        tournamentId: t.id,
        playerId: p.playerId,
        type: "buy_in" as const,
        amount: 10000,
        createdAt: new Date(start.getTime() + i * 45_000),
      })),
      ...kos.map((k) => ({
        tournamentId: t.id,
        playerId: inserted[k.eliminator].playerId,
        type: "bounty_earned" as const,
        amount: Math.floor(initialBounty(rules) / 2),
        relatedParticipantId: inserted[k.victim].id,
      })),
    ]);
  }

  // Uma etapa cancelada, que a retrospectiva ignora.
  await db.insert(tournaments).values({
    name: "Etapa cancelada", date: new Date(Date.UTC(2026, 5, 1)), status: "cancelled", seasonId: season.id,
    buyInAmount: 10000, initialChips: 20000, createdBy: ADMIN_ID,
  });

  return { db, seasonId: season.id, close: () => pg.close() };
}
