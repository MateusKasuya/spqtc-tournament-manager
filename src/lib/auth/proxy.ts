import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { fetchWithTimeout } from "@/lib/supabase/fetch";

// Parte do módulo de autenticação que roda na barreira de rotas (src/proxy.ts):
// separada do index para não levar o banco para o proxy. Renova a sessão nos
// cookies e diz se há alguém logado.
export async function refreshSession(
  request: NextRequest
): Promise<{ response: NextResponse; signedIn: boolean }> {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: fetchWithTimeout },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // getClaims valida o JWT localmente (chaves ES256 via JWKS em cache), sem ida ao Auth
  // a cada request; ainda renova a sessao quando o token expira.
  const { data } = await supabase.auth.getClaims();
  return { response, signedIn: Boolean(data?.claims) };
}
