// Next 16 renamed middleware.ts -> proxy.ts. Same behaviour: runs before each page request.
// This is only a convenience redirect — the API is the real gatekeeper (it validates the JWT).
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("access_token");
  const { pathname } = request.nextUrl;

  if (!hasSession && pathname !== "/login") {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (hasSession && (pathname === "/login" || pathname === "/")) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Skip the API rewrite, Next internals and static files
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
