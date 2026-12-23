import { type NextRequest, NextResponse } from "next/server";
import { refreshSession } from "@/lib/auth/proxy";

const publicRoutes = ["/login", "/cadastro", "/api/auth/callback"];

export async function proxy(request: NextRequest) {
  const { response, signedIn } = await refreshSession(request);

  const { pathname } = request.nextUrl;

  if (
    publicRoutes.some(
      (route) => pathname === route || pathname.startsWith(`${route}/`)
    )
  ) {
    return response;
  }

  if (!signedIn) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    const redirectResponse = NextResponse.redirect(url);
    response.cookies
      .getAll()
      .forEach((cookie) => redirectResponse.cookies.set(cookie));
    return redirectResponse;
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
