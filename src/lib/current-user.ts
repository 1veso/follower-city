import "server-only";
import { getResidentByXId } from "./residents";
import { readCookie, readSession, SESSION_COOKIE } from "./session";
import type { CityAccount } from "./types";

export async function currentUser(request: Request): Promise<CityAccount | null> {
  const session = readSession(readCookie(request.headers.get("cookie"), SESSION_COOKIE));
  if (!session) return null;
  const resident = await getResidentByXId(session.sub);
  if (!resident) return null;
  return {
    handle: resident.handle,
    display: resident.display,
    name: resident.name,
    avatar: resident.avatar,
    index: resident.index,
    admin: resident.source === "owner",
  };
}
