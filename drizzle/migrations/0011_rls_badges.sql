-- Liga RLS na tabela de Insígnias, criada depois da 0006. Sem policy: a leitura e
-- a escrita são só pelo servidor (Drizzle, dono da tabela). Idempotente e só no
-- Supabase (fora dele, no-op), como a 0006.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
     AND to_regprocedure('auth.uid()') IS NOT NULL THEN
    ALTER TABLE public.badges ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;
