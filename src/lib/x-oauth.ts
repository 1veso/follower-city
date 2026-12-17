import "server-only";
import { siteUrl } from "./config";
import { xClientId } from "./session";
import { cleanProfileName, displayAvatar } from "./x-profile";

export type XIdentity = {
  id: string;
  username: string;
  name: string;
  avatar: string | null;
};

export function xRedirectUri(): string {
  return `${siteUrl()}/api/auth/x/callback`;
}

export function xAuthorizeUrl(input: { state: string; challenge: string }): string {
  const url = new URL("https://x.com/i/oauth2/authorize");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", xClientId());
  url.searchParams.set("redirect_uri", xRedirectUri());
  url.searchParams.set("scope", "users.read tweet.read");
  url.searchParams.set("state", input.state);
  url.searchParams.set("code_challenge", input.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export async function exchangeXCode(code: string, verifier: string): Promise<string> {
  const id = xClientId();
  const secret = (process.env.X_CLIENT_SECRET ?? "").trim();
  const basic = Buffer.from(`${id}:${secret}`).toString("base64");
  const response = await fetch("https://api.x.com/2/oauth2/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: xRedirectUri(),
      code_verifier: verifier,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`X token exchange failed (${response.status}).`);
  const body = (await response.json()) as { access_token?: string };
  if (!body.access_token) throw new Error("X token exchange returned no access token.");
  return body.access_token;
}

export async function fetchXIdentity(accessToken: string): Promise<XIdentity> {
  const url = new URL("https://api.x.com/2/users/me");
  url.searchParams.set("user.fields", "id,name,username,profile_image_url");
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`X profile lookup failed (${response.status}).`);
  const body = (await response.json()) as {
    data?: { id?: string; name?: string; username?: string; profile_image_url?: string };
  };
  const data = body.data;
  if (!data?.id || !/^\d{1,32}$/.test(data.id) || !data.username) {
    throw new Error("X profile lookup returned no usable account.");
  }
  return {
    id: data.id,
    username: data.username,
    name: cleanProfileName(data.name, data.username),
    avatar: displayAvatar(data.profile_image_url),
  };
}
