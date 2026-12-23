import { type NextRequest, NextResponse } from "next/server";
import { parseSetCookieHeader, toCookieOptions } from "better-auth/cookies";
import { auth } from "./better-auth";

// Parte do módulo de autenticação que roda na barreira de rotas (src/proxy.ts).
// Diz se há alguém logado e leva adiante os cookies que o Better Auth renovou: o
// cache da sessão (5 min) e o prazo de 30 dias, que anda a cada dia de uso. As
// páginas (RSC) não conseguem gravar cookie, então a renovação acontece aqui.
export async function refreshSession(
  request: NextRequest
): Promise<{ response: NextResponse; signedIn: boolean }> {
  const { headers: responseHeaders, response: session } = await auth.api.getSession({
    headers: request.headers,
    returnHeaders: true,
  });

  const setCookie = responseHeaders.get("set-cookie");
  const renewed = setCookie ? [...parseSetCookieHeader(setCookie)] : [];
  // No request também, para a página deste mesmo request ler os cookies novos.
  renewed.forEach(([name, { value }]) => request.cookies.set(name, value));
  const response = NextResponse.next({ request });
  renewed.forEach(([name, attributes]) =>
    response.cookies.set(name, attributes.value, toCookieOptions(attributes))
  );

  return { response, signedIn: Boolean(session) };
}
