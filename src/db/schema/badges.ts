import { pgTable, serial, integer, text, timestamp, unique, index } from "drizzle-orm/pg-core";
import { players } from "./players";
import { seasons } from "./seasons";
import { tournaments } from "./tournaments";

// Insígnias (CONTEXT.md, ADR 0006): foto gravada ao Encerrar temporada e apagada
// ao Reabrir temporada; nunca recalculada na leitura.
export const badges = pgTable("badges", {
  id: serial("id").primaryKey(),
  playerId: integer("player_id").references(() => players.id).notNull(),
  seasonId: integer("season_id").references(() => seasons.id).notNull(),
  // Sem `.default()`: nenhum tipo é o natural; quem grava sempre diz qual.
  type: text("type", { enum: ["season_podium", "final_stage_champion"] }).notNull(),
  // 1 a 3 no Pódio da temporada; nula no Campeão da etapa final.
  position: integer("position"),
  // A Etapa final, no Campeão da etapa final; nula no Pódio.
  tournamentId: integer("tournament_id").references(() => tournaments.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique().on(table.seasonId, table.playerId, table.type),
  index("badges_player_idx").on(table.playerId),
]);
