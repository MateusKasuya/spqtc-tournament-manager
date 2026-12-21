ALTER TABLE "badges" DROP CONSTRAINT "badges_tournament_id_tournaments_id_fk";
--> statement-breakpoint
ALTER TABLE "badges" DROP COLUMN "tournament_id";