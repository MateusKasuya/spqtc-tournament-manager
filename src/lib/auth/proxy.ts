import { type NextRequest, NextResponse } from "next/server";
import { parseSetCookieHeader, toCookieOptions } from "better-auth/cookies";
import { auth } from "./better-auth";

// Banco frio do Neon (desliga após 5 min) não pode segurar toda rota até o limite da função.
const SESSION_TIMEOUT_MS = 5_000;

type SessionRead = Awaited<ReturnType<typeof readSession>>;

function readSession(request: NextRequest) {
  return auth.api.getSession({ headers: request.headers, returnHeaders: true });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// As páginas (RSC) não gravam cookie, então a renovação da sessão acontece aqui.
// signedIn null: a sessão não foi conferida a tempo; a página decide sozinha.
export async function refreshSession(
  request: NextRequest,
  { timeoutMs = SESSION_TIMEOUT_MS }: { timeoutMs?: number } = {}
): Promise<{ response: NextResponse; signedIn: boolean | null }> {
  const read: SessionRead | null = await withTimeout(readSession(request), timeoutMs);
  if (!read) {
    console.warn("[auth] sessao nao conferida a tempo na barreira de rotas");
    return { response: NextResponse.next({ request }), signedIn: null };
  }

  const setCookie = read.headers.get("set-cookie");
  const renewed = setCookie ? [...parseSetCookieHeader(setCookie)] : [];
  // No request também, para a página deste mesmo request ler os cookies novos.
  renewed.forEach(([name, { value }]) => request.cookies.set(name, value));
  const response = NextResponse.next({ request });
  renewed.forEach(([name, attributes]) =>
    response.cookies.set(name, attributes.value, toCookieOptions(attributes))
  );

  return { response, signedIn: Boolean(read.response) };
}
