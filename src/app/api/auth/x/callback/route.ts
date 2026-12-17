import { NextResponse } from "next/server";
import { siteUrl } from "@/lib/config";
import { ensureReady } from "@/lib/db";
import { HttpError } from "@/lib/errors";
import { guardWrite } from "@/lib/rate-limit";
import { linkOrClaimXUser } from "@/lib/residents";
import {
  clearOauthCookie,
  OAUTH_COOKIE,
  readCookie,
  readOauth,
  sameToken,
  sessionCookie,
  signSession,
  xAuthConfigured,
} from "@/lib/session";
import { exchangeXCode, fetchXIdentity } from "@/lib/x-oauth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function fail(code: string): NextResponse {
  const response = NextResponse.redirect(`${siteUrl()}/?auth=${code}`);
  response.headers.append("set-cookie", clearOauthCookie());
  return response;
}

function limited(error: HttpError): Response {
  return Response.json(
    { error: error.message },
    {
      status: error.status,
      headers: {
        "retry-after": String(error.retryAfter ?? 60),
        "set-cookie": clearOauthCookie(),
      },
    },
  );
}

export async function GET(request: Request) {
  if (!xAuthConfigured()) return fail("soon");
  const url = new URL(request.url);
  const returned = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code") ?? "";
  const oauthError = url.searchParams.get("error");
  const pending = readOauth(readCookie(request.headers.get("cookie"), OAUTH_COOKIE));
  if (oauthError === "access_denied") return fail("denied");
  if (!pending || !sameToken(pending.state, returned) || !code) return fail("state");

  try {
    await ensureReady();
    await guardWrite(request, "auth");
    const accessToken = await exchangeXCode(code, pending.verifier);
    const identity = await fetchXIdentity(accessToken);
    const { resident } = await linkOrClaimXUser(identity);
    const response = NextResponse.redirect(`${siteUrl()}/@${encodeURIComponent(resident.display)}`);
    response.headers.append("set-cookie", clearOauthCookie());
    response.headers.append("set-cookie", sessionCookie(signSession(identity.id)));
    return response;
  } catch (error) {
    if (error instanceof HttpError && error.status === 409) return fail("taken");
    if (error instanceof HttpError && (error.status === 429 || error.status === 403)) return limited(error);
    console.error(error instanceof Error ? error.message : "X sign-in failed");
    return fail("x");
  }
}
