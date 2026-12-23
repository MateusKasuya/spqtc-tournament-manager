"use server";

import { requireLogin } from "@/lib/auth";
import { loadMesaSnapshot } from "@/db/queries/mesa";
import { getMesaVersion } from "@/db/queries/tournaments";

// Leituras da Mesa ao vivo (useMesaSnapshot), sem re-renderizar a árvore RSC como
// faria router.refresh().
export async function fetchMesaVersion(tournamentId: number) {
  const auth = await requireLogin();
  if ("error" in auth) return auth;

  return getMesaVersion(tournamentId);
}

export async function fetchMesaSnapshot(tournamentId: number) {
  const auth = await requireLogin();
  if ("error" in auth) return auth;

  return loadMesaSnapshot(tournamentId);
}
