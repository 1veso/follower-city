import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { siteUrl } from "@/lib/config";
import { ensureReady } from "@/lib/db";
import { HttpError } from "@/lib/errors";
import { guardWrite } from "@/lib/rate-limit";
import { oauthCookie, pkcePair, signOauth, xAuthConfigured } from "@/lib/session";
import { xAuthorizeUrl } from "@/lib/x-oauth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const home = siteUrl();
  if (!xAuthConfigured()) {
    return NextResponse.redirect(`${home}/?auth=soon`);
  }
  try {
    await ensureReady();
    await guardWrite(request, "auth");
  } catch (error) {
    if (error instanceof HttpError && error.status === 429) {
      return Response.json(
        { error: error.message },
        { status: 429, headers: { "retry-after": String(error.retryAfter ?? 60) } },
      );
    }
    if (error instanceof HttpError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
  const { verifier, challenge } = pkcePair();
  const state = randomBytes(16).toString("base64url");
  const response = NextResponse.redirect(xAuthorizeUrl({ state, challenge }));
  response.headers.append(
    "set-cookie",
    oauthCookie(signOauth({ state, verifier, exp: Date.now() + 10 * 60 * 1000 })),
  );
  return response;
}
