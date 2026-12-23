"use server";

import { requireLogin } from "@/lib/auth";
import { loadMesaSnapshot } from "@/db/queries/mesa";
import { getMesaVersion as readMesaVersion } from "@/db/queries/tournaments";

// Leituras da Mesa ao vivo (hook useMesaSnapshot): a versão a cada 3 s com a aba
// visível e o snapshot só quando ela muda, sem re-renderizar toda a árvore RSC
// (como faria router.refresh()). Mesmo caminho de carga da página da mesa.
export async function getMesaVersion(tournamentId: number) {
  const auth = await requireLogin();
  if ("error" in auth) throw new Error("Nao autorizado");

  return readMesaVersion(tournamentId);
}

export async function getMesaSnapshot(tournamentId: number) {
  const auth = await requireLogin();
  if ("error" in auth) throw new Error("Nao autorizado");

  return loadMesaSnapshot(tournamentId);
}
