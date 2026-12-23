import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createMesaSync, MESA_POLL_INTERVAL_MS } from "@/lib/mesa-sync";

type Snap = { version: number; label: string };

// Servidor de mentira: a versão atual e o snapshot que corresponde a ela.
function fakeServer(initialVersion = 1) {
  const server = {
    version: initialVersion,
    readVersion: vi.fn(async (): Promise<number | null | { error: string }> => server.version),
    fetchSnapshot: vi.fn(
      async (): Promise<Snap | null | { error: string }> => ({ version: server.version, label: `v${server.version}` })
    ),
  };
  return server;
}

function setup(server = fakeServer(), known = server.version) {
  const onSnapshot = vi.fn();
  const onStale = vi.fn();
  const onError = vi.fn();
  const sync = createMesaSync<Snap>({
    version: known,
    readVersion: server.readVersion,
    fetchSnapshot: server.fetchSnapshot,
    versionOf: (s) => s.version,
    onSnapshot,
    onStale,
    onError,
  });
  return { sync, server, onSnapshot, onStale, onError };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("sincronização da Mesa ao vivo por versão", () => {
  it("com a aba visível, pergunta a versão a cada 3 s e não busca o snapshot se ela não mudou", async () => {
    const { sync, server } = setup();
    sync.setVisible(true);

    await vi.advanceTimersByTimeAsync(MESA_POLL_INTERVAL_MS * 3);

    expect(MESA_POLL_INTERVAL_MS).toBe(3000);
    expect(server.readVersion.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(server.fetchSnapshot).not.toHaveBeenCalled();
    sync.stop();
  });

  it("quando a versão muda, busca o snapshot uma vez e entrega", async () => {
    const { sync, server, onSnapshot } = setup();
    sync.setVisible(true);
    await vi.advanceTimersByTimeAsync(0);

    server.version = 2;
    await vi.advanceTimersByTimeAsync(MESA_POLL_INTERVAL_MS);
    await vi.advanceTimersByTimeAsync(MESA_POLL_INTERVAL_MS * 2);

    expect(server.fetchSnapshot).toHaveBeenCalledTimes(1);
    expect(onSnapshot).toHaveBeenCalledWith({ version: 2, label: "v2" });
    sync.stop();
  });

  it("com a aba em segundo plano não consulta nada, e sincroniza ao voltar", async () => {
    const { sync, server, onSnapshot } = setup();
    sync.setVisible(true);
    await vi.advanceTimersByTimeAsync(0);
    sync.setVisible(false);
    server.readVersion.mockClear();

    server.version = 5;
    await vi.advanceTimersByTimeAsync(MESA_POLL_INTERVAL_MS * 20);
    expect(server.readVersion).not.toHaveBeenCalled();
    expect(server.fetchSnapshot).not.toHaveBeenCalled();

    sync.setVisible(true);
    await vi.advanceTimersByTimeAsync(0);

    expect(onSnapshot).toHaveBeenCalledWith({ version: 5, label: "v5" });
    sync.stop();
  });

  it("uma consulta da versão que falha não congela: a seguinte tenta de novo", async () => {
    const { sync, server, onSnapshot, onError } = setup();
    server.readVersion.mockRejectedValueOnce(new Error("rede caiu"));
    sync.setVisible(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(onError).toHaveBeenCalled();

    server.version = 2;
    await vi.advanceTimersByTimeAsync(MESA_POLL_INTERVAL_MS);

    expect(onSnapshot).toHaveBeenCalledWith({ version: 2, label: "v2" });
    sync.stop();
  });

  it("uma busca do snapshot que falha é refeita na consulta seguinte", async () => {
    const { sync, server, onSnapshot, onError } = setup();
    sync.setVisible(true);
    await vi.advanceTimersByTimeAsync(0);
    server.version = 2;
    server.fetchSnapshot.mockRejectedValueOnce(new Error("timeout"));

    await vi.advanceTimersByTimeAsync(MESA_POLL_INTERVAL_MS);
    expect(onError).toHaveBeenCalled();
    expect(onSnapshot).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(MESA_POLL_INTERVAL_MS);
    expect(onSnapshot).toHaveBeenCalledWith({ version: 2, label: "v2" });
    sync.stop();
  });

  it("consulta da versão recusada pelo servidor ({ error }) não congela: a seguinte tenta de novo", async () => {
    const { sync, server, onSnapshot, onError } = setup();
    server.readVersion.mockResolvedValueOnce({ error: "Nao autenticado" });
    sync.setVisible(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(onError).toHaveBeenCalled();

    server.version = 2;
    await vi.advanceTimersByTimeAsync(MESA_POLL_INTERVAL_MS);

    expect(onSnapshot).toHaveBeenCalledWith({ version: 2, label: "v2" });
    sync.stop();
  });

  it("busca do snapshot recusada pelo servidor ({ error }) é refeita na consulta seguinte", async () => {
    const { sync, server, onSnapshot, onError } = setup();
    sync.setVisible(true);
    await vi.advanceTimersByTimeAsync(0);
    server.version = 2;
    server.fetchSnapshot.mockResolvedValueOnce({ error: "Nao autenticado" });

    await vi.advanceTimersByTimeAsync(MESA_POLL_INTERVAL_MS);
    expect(onError).toHaveBeenCalled();
    expect(onSnapshot).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(MESA_POLL_INTERVAL_MS);
    expect(onSnapshot).toHaveBeenCalledWith({ version: 2, label: "v2" });
    sync.stop();
  });

  it("action desconhecida depois de um deploy pede recarga e para de consultar", async () => {
    const { sync, server, onStale } = setup();
    server.readVersion.mockRejectedValue(
      new Error('Server Action "abc" was not found on the server.')
    );
    sync.setVisible(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(onStale).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(MESA_POLL_INTERVAL_MS * 5);
    expect(server.readVersion).toHaveBeenCalledTimes(1);
  });

  it("action desconhecida na busca do snapshot também pede recarga", async () => {
    const { sync, server, onStale } = setup();
    server.fetchSnapshot.mockRejectedValue(new Error("failed-to-find-server-action"));

    await sync.refetch();

    expect(onStale).toHaveBeenCalledTimes(1);
  });

  it("pedidos de busca durante uma busca em voo colapsam numa só busca a mais", async () => {
    const { sync, server, onSnapshot } = setup();
    let release!: () => void;
    server.fetchSnapshot.mockImplementationOnce(
      () => new Promise((resolve) => (release = () => resolve({ version: 1, label: "v1" })))
    );

    const first = sync.refetch();
    for (let i = 0; i < 5; i++) void sync.refetch();
    server.version = 2;
    release();
    await first;

    expect(server.fetchSnapshot).toHaveBeenCalledTimes(2);
    expect(onSnapshot).toHaveBeenLastCalledWith({ version: 2, label: "v2" });
  });

  it("descarta um snapshot mais velho que a versão já conhecida", async () => {
    const server = fakeServer(3);
    const { sync, onSnapshot } = setup(server, 3);
    sync.seed(4);

    await sync.refetch();

    expect(onSnapshot).not.toHaveBeenCalled();
  });

  it("depois de parar, não consulta nem entrega mais nada", async () => {
    const { sync, server, onSnapshot } = setup();
    sync.setVisible(true);
    await vi.advanceTimersByTimeAsync(0);
    sync.stop();
    server.readVersion.mockClear();
    server.version = 9;

    await vi.advanceTimersByTimeAsync(MESA_POLL_INTERVAL_MS * 5);

    expect(server.readVersion).not.toHaveBeenCalled();
    expect(onSnapshot).not.toHaveBeenCalled();
  });
});
