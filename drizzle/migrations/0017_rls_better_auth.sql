-- Liga RLS nas tabelas do Better Auth, criadas depois da 0006. Sem policy: só o
-- servidor (Drizzle, dono das tabelas) lê e grava; pela API do Supabase ninguém vê
-- sessões nem hashes de senha. Idempotente e só no Supabase (fora dele, no-op),
-- como a 0011.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
     AND to_regprocedure('auth.uid()') IS NOT NULL THEN
    ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.credentials ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.verifications ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;
