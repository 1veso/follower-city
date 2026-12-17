import { NextResponse, type NextRequest } from "next/server";
import { aliasRedirectPath } from "@/lib/aliases";

export function middleware(request: NextRequest) {
  const pathname = decodeURIComponent(request.nextUrl.pathname);
  const alias = aliasRedirectPath(pathname);
  if (alias) {
    const url = request.nextUrl.clone();
    url.pathname = alias;
    return NextResponse.redirect(url, 301);
  }
  const match = pathname.match(/^\/@([A-Za-z0-9_]{1,15})\/?$/);
  if (!match?.[1]) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = `/house/${match[1]}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api|favicon.ico|icon|opengraph-image|twitter-image).*)"],
};
