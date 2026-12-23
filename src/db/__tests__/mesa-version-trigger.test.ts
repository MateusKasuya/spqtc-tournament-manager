import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { supabaseLikePg } from "@/test/supabase-like";

// A versão da mesa vem de um gatilho no banco, que o DDL de teste (`schema.sql`,
// gerado do schema TS) não tem. Aqui o banco é montado pelas migrations do journal,
// em Postgres puro (Neon) e no pglite que imita o Supabase.
const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
const journal: { entries: { tag: string }[] } = JSON.parse(
  read("../../../drizzle/migrations/meta/_journal.json")
);
const migrations = journal.entries.map((e) => read(`../../../drizzle/migrations/${e.tag}.sql`));

const ADMIN = "00000000-0000-0000-0000-00000000000a";

async function migrated(pg: PGlite) {
  for (const m of migrations) await pg.exec(m);
  await pg.exec(`INSERT INTO users (id, email, name, role) VALUES ('${ADMIN}', 'a@t.com', 'A', 'admin')`);
  return pg;
}

async function newTournament(pg: PGlite) {
  const { rows } = await pg.query<{ id: number }>(
    `INSERT INTO tournaments (name, date, buy_in_amount, initial_chips, created_by)
     VALUES ('T', now(), 100, 10000, '${ADMIN}') RETURNING id`
  );
  return rows[0].id;
}

async function versionOf(pg: PGlite, tournamentId: number) {
  const { rows } = await pg.query<{ v: number }>(`SELECT mesa_version v FROM tournaments WHERE id = $1`, [
    tournamentId,
  ]);
  return rows[0]?.v;
}

type Change = { name: string; sql: (t: number) => string };

// Cada mudança roda sobre um torneio que já tem um participante, um Nível e uma
// posição de prêmio (o `seed`), e deve aumentar a versão só dele.
const CHANGES: Change[] = [
  { name: "UPDATE no torneio", sql: (t) => `UPDATE tournaments SET timer_running = true WHERE id = ${t}` },
  {
    name: "INSERT em participants",
    sql: (t) => `INSERT INTO participants (tournament_id, player_id) SELECT ${t}, id FROM players WHERE name = 'Q'`,
  },
  { name: "UPDATE em participants", sql: (t) => `UPDATE participants SET status = 'eliminated' WHERE tournament_id = ${t}` },
  { name: "DELETE em participants", sql: (t) => `DELETE FROM participants WHERE tournament_id = ${t}` },
  {
    name: "INSERT em blind_structures",
    sql: (t) =>
      `INSERT INTO blind_structures (tournament_id, level, small_blind, big_blind, duration_minutes)
       VALUES (${t}, 2, 20, 40, 15)`,
  },
  { name: "UPDATE em blind_structures", sql: (t) => `UPDATE blind_structures SET ante = 5 WHERE tournament_id = ${t}` },
  { name: "DELETE em blind_structures", sql: (t) => `DELETE FROM blind_structures WHERE tournament_id = ${t}` },
  {
    name: "INSERT em prize_structures",
    sql: (t) => `INSERT INTO prize_structures (tournament_id, position, percentage) VALUES (${t}, 2, 40)`,
  },
  {
    name: "UPDATE em prize_structures",
    sql: (t) => `UPDATE prize_structures SET percentage = 70 WHERE tournament_id = ${t}`,
  },
  { name: "DELETE em prize_structures", sql: (t) => `DELETE FROM prize_structures WHERE tournament_id = ${t}` },
];

async function seed(pg: PGlite, t: number) {
  await pg.exec(`
    INSERT INTO participants (tournament_id, player_id) SELECT ${t}, id FROM players WHERE name = 'P';
    INSERT INTO blind_structures (tournament_id, level, small_blind, big_blind, duration_minutes)
      VALUES (${t}, 1, 10, 20, 15);
    INSERT INTO prize_structures (tournament_id, position, percentage) VALUES (${t}, 1, 60);
  `);
}

describe.each([
  ["Postgres puro", async () => migrated(new PGlite())],
  ["Supabase", async () => migrated(await supabaseLikePg())],
])("versão da mesa (%s)", (_env, makeDb) => {
  let pg: PGlite;
  let mine: number;
  let other: number;

  beforeAll(async () => {
    pg = await makeDb();
    await pg.exec(`INSERT INTO players (name) VALUES ('P'), ('Q')`);
  });

  beforeEach(async () => {
    mine = await newTournament(pg);
    other = await newTournament(pg);
    await seed(pg, mine);
    await seed(pg, other);
  });

  it("torneio novo começa com versão", async () => {
    expect(await versionOf(pg, await newTournament(pg))).toEqual(expect.any(Number));
  });

  it.each(CHANGES)("$name aumenta a versão do torneio certo e não a do outro", async ({ sql }) => {
    const [mineBefore, otherBefore] = [await versionOf(pg, mine), await versionOf(pg, other)];

    await pg.exec(sql(mine));

    expect(await versionOf(pg, mine)).toBeGreaterThan(mineBefore);
    expect(await versionOf(pg, other)).toBe(otherBefore);
  });

  it("criar e apagar um torneio não mexe na versão de outro", async () => {
    const otherBefore = await versionOf(pg, other);

    const t = await newTournament(pg);
    await seed(pg, t);
    await pg.exec(`DELETE FROM tournaments WHERE id = ${t}`);

    expect(await versionOf(pg, t)).toBeUndefined();
    expect(await versionOf(pg, other)).toBe(otherBefore);
  });

  it("uma edição de vários Níveis numa transação aumenta a versão", async () => {
    const before = await versionOf(pg, mine);

    await pg.transaction(async (tx) => {
      await tx.exec(`DELETE FROM blind_structures WHERE tournament_id = ${mine}`);
      await tx.exec(
        `INSERT INTO blind_structures (tournament_id, level, small_blind, big_blind, duration_minutes)
         VALUES (${mine}, 1, 10, 20, 15), (${mine}, 2, 20, 40, 15), (${mine}, 3, 30, 60, 15)`
      );
    });

    expect(await versionOf(pg, mine)).toBeGreaterThan(before);
  });
});
