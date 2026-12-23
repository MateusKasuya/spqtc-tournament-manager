ALTER TABLE "tournaments" ADD COLUMN "mesa_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Versão da Mesa ao vivo (ADR 0008): a mesa pergunta a versão a cada 3 s e só busca
-- o snapshot quando ela muda. Gatilhos aumentam a versão a cada mudança no torneio,
-- nos participantes e nas estruturas de blinds e de prêmios, para nenhuma action
-- precisar lembrar. Postgres puro: funciona no Neon e no Supabase.
-- No próprio torneio: todo UPDATE aumenta a versão, a não ser que ele mesmo já a
-- tenha aumentado (o UPDATE que vem das tabelas filhas, abaixo).
CREATE OR REPLACE FUNCTION public.bump_mesa_version_on_tournament() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.mesa_version IS NOT DISTINCT FROM OLD.mesa_version THEN
    NEW.mesa_version := OLD.mesa_version + 1;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS tournaments_mesa_version ON public.tournaments;
--> statement-breakpoint
CREATE TRIGGER tournaments_mesa_version
  BEFORE UPDATE ON public.tournaments
  FOR EACH ROW EXECUTE FUNCTION public.bump_mesa_version_on_tournament();
--> statement-breakpoint
-- Nas tabelas filhas: um aumento por comando e por torneio afetado (gatilho de
-- comando com tabelas de transição), e não um por linha, para que regravar uma
-- estrutura de 30 Níveis não reescreva a linha do torneio 60 vezes. As actions já
-- travam a linha do torneio antes de mexer nas filhas, então o UPDATE não cria
-- espera nova entre elas.
CREATE OR REPLACE FUNCTION public.bump_mesa_version_from_children() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.tournaments SET mesa_version = mesa_version + 1
      WHERE id IN (SELECT tournament_id FROM new_rows);
  ELSIF TG_OP = 'UPDATE' THEN
    UPDATE public.tournaments SET mesa_version = mesa_version + 1
      WHERE id IN (SELECT tournament_id FROM new_rows UNION SELECT tournament_id FROM old_rows);
  ELSE
    UPDATE public.tournaments SET mesa_version = mesa_version + 1
      WHERE id IN (SELECT tournament_id FROM old_rows);
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['participants', 'blind_structures', 'prize_structures'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_mesa_version_ins', t);
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_mesa_version_upd', t);
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_mesa_version_del', t);
    EXECUTE format(
      'CREATE TRIGGER %I AFTER INSERT ON public.%I REFERENCING NEW TABLE AS new_rows
         FOR EACH STATEMENT EXECUTE FUNCTION public.bump_mesa_version_from_children()',
      t || '_mesa_version_ins', t);
    EXECUTE format(
      'CREATE TRIGGER %I AFTER UPDATE ON public.%I REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
         FOR EACH STATEMENT EXECUTE FUNCTION public.bump_mesa_version_from_children()',
      t || '_mesa_version_upd', t);
    EXECUTE format(
      'CREATE TRIGGER %I AFTER DELETE ON public.%I REFERENCING OLD TABLE AS old_rows
         FOR EACH STATEMENT EXECUTE FUNCTION public.bump_mesa_version_from_children()',
      t || '_mesa_version_del', t);
  END LOOP;
END $$;
