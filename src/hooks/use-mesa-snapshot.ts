"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchMesaSnapshot, fetchMesaVersion } from "@/actions/mesa";
import { createMesaSync } from "@/lib/mesa-sync";
import type { MesaSnapshot } from "@/db/queries/mesa";

// Mantém o snapshot da mesa em dia no cliente perguntando a versão da mesa
// (`createMesaSync`): a cada 3 s com a aba visível, e o snapshot inteiro (torneio,
// Relógio e parte ao vivo) só quando ela muda. `refetch` busca na hora, depois de
// uma action feita nesta tela.
export function useMesaSnapshot(initial: MesaSnapshot) {
  const tournamentId = initial.tournament.id;
  const [snapshot, setSnapshot] = useState(initial);
  const syncRef = useRef<ReturnType<typeof createMesaSync<MesaSnapshot>> | null>(null);
  // Versão do snapshot que o servidor renderizou, para o efeito começar dela.
  const initialVersionRef = useRef(initial.tournament.mesaVersion);

  // Re-semeia com o snapshot fresco do servidor sempre que ele mudar (F5,
  // router.refresh() após actions do Relógio). O servidor é a fonte da verdade.
  // Ajuste de estado durante o render (padrão do React para "resetar estado
  // quando a prop muda"), em vez de um efeito que re-renderiza em cascata.
  const [seeded, setSeeded] = useState(initial);
  if (seeded !== initial) {
    setSeeded(initial);
    setSnapshot(initial);
  }
  useEffect(() => {
    initialVersionRef.current = initial.tournament.mesaVersion;
    syncRef.current?.seed(initial.tournament.mesaVersion);
  }, [initial]);

  useEffect(() => {
    const sync = createMesaSync<MesaSnapshot>({
      version: initialVersionRef.current,
      readVersion: () => fetchMesaVersion(tournamentId),
      fetchSnapshot: () => fetchMesaSnapshot(tournamentId),
      versionOf: (s) => s.tournament.mesaVersion,
      onSnapshot: setSnapshot,
      onStale: () => window.location.reload(),
      onError: (e) => console.error("useMesaSnapshot sincronizacao falhou", e),
    });
    syncRef.current = sync;

    const onVisibilityChange = () => sync.setVisible(document.visibilityState === "visible");
    onVisibilityChange();
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      sync.stop();
      if (syncRef.current === sync) syncRef.current = null;
    };
  }, [tournamentId]);

  const refetch = useCallback((): Promise<void> => syncRef.current?.refetch() ?? Promise.resolve(), []);

  return { snapshot, refetch };
}
