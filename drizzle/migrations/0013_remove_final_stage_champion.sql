-- Remove a Insignia Campeao da etapa final (ADR 0007): so o Podio da temporada fica.
-- A coluna badges.tournament_id sai num deploy seguinte (expand/contract, ADR 0004).
DELETE FROM "badges" WHERE "type" = 'final_stage_champion';
