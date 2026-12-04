/**
 * Retrospectiva da temporada (#179): lê a temporada do banco de DATABASE_URL
 * (.env.local) numa transação read only, calcula os números e gera JSON, HTML e
 * PDF em retrospectiva/ (fora do git: tem dinheiro por jogador).
 *
 * Run:
 *   pnpm retrospectiva --season "Temporada 2026"   # por nome ou id
 *   pnpm retrospectiva --sample                    # temporada fictícia em PGlite
 * Opções: --out <pasta> (padrão retrospectiva/).
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { chromium } from "@playwright/test";
import { findSeasonId, loadSeasonRetrospectiveInput, type RetrospectiveConnection } from "../src/db/season-retrospective";
import { buildSeasonRetrospective } from "../src/lib/season-retrospective";
import { renderRetrospectiveHtml } from "./season-retrospective/render-html";
import { sampleDb } from "./season-retrospective/sample-db";

config({ path: ".env.local", quiet: true });

const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function withDb<T>(sample: boolean, fn: (db: RetrospectiveConnection, sampleSeasonId?: number) => Promise<T>) {
  if (sample) {
    const s = await sampleDb();
    try {
      return await fn(s.db, s.seasonId);
    } finally {
      await s.close();
    }
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL nao definida (.env.local)");
  const client = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
  try {
    return await fn(drizzle(client));
  } finally {
    await client.end();
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      season: { type: "string" },
      sample: { type: "boolean", default: false },
      out: { type: "string", default: "retrospectiva" },
    },
  });
  if (!values.sample && !values.season) {
    console.error('Use --season "<nome ou id>" ou --sample');
    process.exitCode = 2;
    return;
  }

  const input = await withDb(values.sample!, async (db, sampleSeasonId) => {
    const seasonId = sampleSeasonId ?? (await findSeasonId(db, values.season!));
    if (seasonId === null) throw new Error(`Temporada nao encontrada: ${values.season}`);
    return loadSeasonRetrospectiveInput(db, seasonId);
  });
  if (!input) throw new Error("Temporada nao encontrada");
  if (input.tournaments.length === 0) throw new Error("A temporada nao tem etapas Encerradas");

  const retro = buildSeasonRetrospective(input);
  const outDir = path.resolve(values.out!);
  await mkdir(outDir, { recursive: true });
  const base = path.join(outDir, `retrospectiva-${slug(retro.seasonName)}`);
  const logo = await readFile(path.resolve("public/logo.png"));
  const html = renderRetrospectiveHtml(retro, new Date(), `data:image/jpeg;base64,${logo.toString("base64")}`);
  await writeFile(`${base}.json`, JSON.stringify(retro, null, 2));
  await writeFile(`${base}.html`, html);

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle" });
    // Oswald vem do Google Fonts; sem rede o PDF sai com a fonte de reserva.
    await page.evaluate(() => document.fonts.ready);
    await page.pdf({ path: `${base}.pdf`, format: "A4", printBackground: true, preferCSSPageSize: true });
  } finally {
    await browser.close();
  }

  const champion = retro.ranking[0];
  console.log(`${retro.seasonName}: ${retro.totals.stages} etapas, ${retro.players.length} jogadores`);
  if (champion) console.log(`Campeao da temporada: ${champion.name} (${champion.points} pts)`);
  console.log(`Gerado: ${base}.pdf (+ .json, .html)`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
