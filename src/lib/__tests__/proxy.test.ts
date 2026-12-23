import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const refreshSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/proxy", () => ({ refreshSession }));

const { proxy } = await import("@/proxy");

function request(path: string) {
  return new NextRequest(`http://localhost${path}`);
}

beforeEach(() => {
  refreshSession.mockReset();
});

describe("barreira de rotas", () => {
  it("rota publica nao consulta a sessao", async () => {
    const res = await proxy(request("/login"));

    expect(refreshSession).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBeNull();
  });

  it("rota protegida sem ninguem logado vai para o login", async () => {
    refreshSession.mockResolvedValue({ response: NextResponse.next(), signedIn: false });

    const res = await proxy(request("/dashboard"));

    expect(res.headers.get("location")).toBe("http://localhost/login");
  });

  it("rota protegida com a sessao nao conferida a tempo segue para a pagina", async () => {
    refreshSession.mockResolvedValue({ response: NextResponse.next(), signedIn: null });

    const res = await proxy(request("/dashboard"));

    expect(res.headers.get("location")).toBeNull();
  });
});
