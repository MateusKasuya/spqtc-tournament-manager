"use server";

import { createClient } from "@/lib/supabase/server";
import { loadMesaSnapshot } from "@/db/queries/mesa";
import { getMesaVersion as readMesaVersion } from "@/db/queries/tournaments";

// Leituras da Mesa ao vivo (hook useMesaSnapshot): a versão a cada 3 s com a aba
// visível e o snapshot só quando ela muda, sem re-renderizar toda a árvore RSC
// (como faria router.refresh()). Mesmo caminho de carga da página da mesa.
export async function getMesaVersion(tournamentId: number) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) throw new Error("Nao autorizado");

  return readMesaVersion(tournamentId);
}

export async function getMesaSnapshot(tournamentId: number) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) throw new Error("Nao autorizado");

  return loadMesaSnapshot(tournamentId);
}
