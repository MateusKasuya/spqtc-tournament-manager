import { pgTable, serial, integer, text, boolean, timestamp, uuid, index } from "drizzle-orm/pg-core";
import { seasons } from "./seasons";
import { users } from "./users";
import { DEFAULT_POINTS_MULTIPLIER_HUNDREDTHS } from "../../lib/points-table";

export const tournaments = pgTable("tournaments", {
  id: serial("id").primaryKey(),
  tournamentType: text("tournament_type", { enum: ["normal", "bounty_builder"] }).notNull().default("normal"),
  bountyPercentage: integer("bounty_percentage").notNull().default(50),
  seasonId: integer("season_id").references(() => seasons.id),
  name: text("name").notNull(),
  date: timestamp("date", { withTimezone: true }).notNull(),
  status: text("status", {
    enum: ["pending", "running", "finished", "cancelled"],
  }).notNull().default("pending"),
  // Quando o Status virou Encerrado; nulo fora dele e nos Encerrados antes do
  // campo existir.
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  buyInAmount: integer("buy_in_amount").notNull(),
  rebuyAmount: integer("rebuy_amount").notNull().default(0),
  addonAmount: integer("addon_amount").notNull().default(0),
  initialChips: integer("initial_chips").notNull(),
  rebuyChips: integer("rebuy_chips").notNull().default(0),
  addonChips: integer("addon_chips").notNull().default(0),
  bonusChipAmount: integer("bonus_chip_amount").notNull().default(0),
  maxRebuys: integer("max_rebuys").notNull().default(0),
  allowAddon: boolean("allow_addon").notNull().default(false),
  rankingFeeAmount: integer("ranking_fee_amount").notNull().default(0),
  pointsMultiplierHundredths: integer("points_multiplier_hundredths")
    .notNull()
    .default(DEFAULT_POINTS_MULTIPLIER_HUNDREDTHS),
  currentBlindLevel: integer("current_blind_level").notNull().default(0),
  timerRunning: boolean("timer_running").notNull().default(false),
  timerRemainingSecs: integer("timer_remaining_secs"),
  timerStartedAt: timestamp("timer_started_at", { withTimezone: true }),
  breakActive: boolean("break_active").notNull().default(false),
  levelRemainingSecs: integer("level_remaining_secs"),
  breakTotalSecs: integer("break_total_secs"),
  // Versão da Mesa ao vivo: um gatilho no banco a aumenta a cada mudança no torneio,
  // nos participantes e nas estruturas de blinds e de prêmios (migration mesa_version).
  mesaVersion: integer("mesa_version").notNull().default(0),
  createdBy: uuid("created_by").references(() => users.id).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("tournaments_season_status_idx").on(table.seasonId, table.status),
]);
