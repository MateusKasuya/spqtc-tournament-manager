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
  // Só o Pódio da temporada; o Campeão da etapa final foi removido (ADR 0007).
  type: text("type", { enum: ["season_podium"] }).notNull(),
  // 1 a 3.
  position: integer("position"),
  // Sem uso desde o ADR 0007 (era a Etapa final do Campeão da etapa final).
  // Sai num deploy seguinte, por expand/contract (ADR 0004).
  tournamentId: integer("tournament_id").references(() => tournaments.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  unique().on(table.seasonId, table.playerId, table.type),
  index("badges_player_idx").on(table.playerId),
]);
