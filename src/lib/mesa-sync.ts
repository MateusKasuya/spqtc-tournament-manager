// Sincronização da Mesa ao vivo por versão (ADR 0008), sem React nem DOM: o hook
// useMesaSnapshot liga às actions e à visibilidade da aba.
// - Com a aba visível, pergunta a versão a cada 3 s; só busca o snapshot quando ela
//   passa da última conhecida. Em segundo plano, não consulta nada; ao voltar,
//   pergunta na hora.
// - Busca coalescida: no máximo uma em voo; pedidos durante o voo viram uma única
//   busca a mais ao final. Nenhuma falha congela: a consulta seguinte tenta de novo.
// - Action desconhecida (página carregada antes de um deploy): nada volta a
//   funcionar sem recarregar, então pede a recarga e para.

export const MESA_POLL_INTERVAL_MS = 3000;

const STALE_ACTION = /was not found on the server|failed-to-find-server-action/i;

export type MesaSyncOptions<S> = {
  version: number;
  readVersion: () => Promise<number | null>;
  fetchSnapshot: () => Promise<S | null>;
  versionOf: (snapshot: S) => number;
  onSnapshot: (snapshot: S) => void;
  onStale: () => void;
  onError?: (error: unknown) => void;
};

export function createMesaSync<S>(options: MesaSyncOptions<S>) {
  const { readVersion, fetchSnapshot, versionOf, onSnapshot, onStale } = options;
  const onError = options.onError ?? (() => {});
  let known = options.version;
  let visible = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> | null = null;
  let pending = false;

  // true: o erro foi tratado como página velha e a sincronização parou.
  const handleError = (error: unknown) => {
    if (STALE_ACTION.test(String((error as Error)?.message))) {
      stop();
      onStale();
      return true;
    }
    onError(error);
    return false;
  };

  const refetch = (): Promise<void> => {
    if (inFlight) {
      pending = true;
      return inFlight;
    }
    const run = (async () => {
      do {
        pending = false;
        try {
          const snapshot = await fetchSnapshot();
          if (stopped) return;
          // Mais velho que o já conhecido (ex.: chegou depois de um snapshot do
          // servidor mais novo): descartado, para não voltar o Relógio.
          if (snapshot && versionOf(snapshot) >= known) {
            known = versionOf(snapshot);
            onSnapshot(snapshot);
          }
        } catch (e) {
          handleError(e);
          return;
        }
      } while (pending && !stopped);
    })().finally(() => {
      inFlight = null;
    });
    inFlight = run;
    return run;
  };

  const schedule = () => {
    if (stopped || !visible || timer) return;
    timer = setTimeout(() => {
      timer = null;
      void poll();
    }, MESA_POLL_INTERVAL_MS);
  };

  const poll = async () => {
    try {
      const version = await readVersion();
      if (stopped) return;
      if (version !== null && version > known) await refetch();
    } catch (e) {
      if (handleError(e)) return;
    }
    schedule();
  };

  const clearTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  function stop() {
    stopped = true;
    clearTimer();
  }

  return {
    refetch,
    stop,
    // Ao voltar a ficar visível, pergunta na hora em vez de esperar 3 s.
    setVisible(next: boolean) {
      if (stopped || next === visible) return;
      visible = next;
      clearTimer();
      if (visible) void poll();
    },
    // Snapshot novo que chegou por fora (F5, router.refresh()): passa a ser a base.
    seed(version: number) {
      known = version;
    },
  };
}
