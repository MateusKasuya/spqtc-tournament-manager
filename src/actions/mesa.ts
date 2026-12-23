"use server";

import { requireLogin } from "@/lib/auth";
import { loadMesaLive } from "@/db/queries/mesa";

// Leitura leve usada pelo hook useMesaSnapshot para re-sincronizar a mesa ao vivo
// sem re-renderizar toda a árvore RSC (como faria router.refresh()).
// Mesmo caminho de carga da página da mesa (loadMesaSnapshot compõe loadMesaLive).
export async function getMesaLiveData(tournamentId: number) {
  const auth = await requireLogin();
  if ("error" in auth) throw new Error("Nao autorizado");

  return loadMesaLive(tournamentId);
}
