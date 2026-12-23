// Sincronização da Mesa ao vivo por versão (ADR 0008), sem React nem DOM. Nenhuma
// falha congela: a consulta seguinte tenta de novo. Action desconhecida (página de
// antes de um deploy) nunca volta a funcionar, então pede a recarga e para.

export const MESA_POLL_INTERVAL_MS = 3000;

const STALE_ACTION = /was not found on the server|failed-to-find-server-action/i;

// Recusa da action (ex.: sessão encerrada): uma falha como outra qualquer.
export type MesaRefusal = { error: string };

function isRefusal(value: unknown): value is MesaRefusal {
  return typeof value === "object" && value !== null && "error" in value;
}

export type MesaSyncOptions<S> = {
  version: number;
  readVersion: () => Promise<number | null | MesaRefusal>;
  fetchSnapshot: () => Promise<S | null | MesaRefusal>;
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
          if (isRefusal(snapshot)) {
            onError(snapshot);
            return;
          }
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
      if (isRefusal(version)) onError(version);
      else if (version !== null && version > known) await refetch();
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
