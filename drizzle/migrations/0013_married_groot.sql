-- Remove a Insignia Campeao da etapa final (ADR 0007): so o Podio da temporada fica.
DELETE FROM "badges" WHERE "type" = 'final_stage_champion';
--> statement-breakpoint
ALTER TABLE "badges" DROP CONSTRAINT "badges_tournament_id_tournaments_id_fk";
--> statement-breakpoint
ALTER TABLE "badges" DROP COLUMN "tournament_id";