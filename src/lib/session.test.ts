import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { devJoinEnabled, joinMode, pkcePair, readOauth, readSession, signOauth, signSession, xAuthConfigured } from "./session";

const env = { ...process.env };

function setNodeEnv(value: string | undefined) {
  (process.env as Record<string, string | undefined>).NODE_ENV = value;
}

afterEach(() => {
  process.env.X_CLIENT_ID = env.X_CLIENT_ID;
  process.env.X_CLIENT_SECRET = env.X_CLIENT_SECRET;
  process.env.SESSION_SECRET = env.SESSION_SECRET;
  process.env.ALLOW_UNVERIFIED_JOIN = env.ALLOW_UNVERIFIED_JOIN;
  setNodeEnv(env.NODE_ENV);
});

describe("session cookie", () => {
  it("round-trips the X user id and rejects tampering or expiry", () => {
    process.env.SESSION_SECRET = "test-session-secret";
    const token = signSession("1234567890", 1_700_000_000_000);
    expect(readSession(token, 1_700_000_000_000)).toEqual({ sub: "1234567890" });
    expect(readSession(`${token}x`, 1_700_000_000_000)).toBeNull();
    expect(readSession(token, 1_700_000_000_000 + 15 * 24 * 60 * 60 * 1000)).toBeNull();
    const pend = signOauth({ state: "abc", verifier: "xyz", exp: 50 });
    expect(readOauth(pend, 40)).toEqual({ state: "abc", verifier: "xyz", exp: 50 });
    expect(readOauth(pend, 50)).toBeNull();
  });

  it("builds an S256 challenge from the verifier", () => {
    const { verifier, challenge } = pkcePair();
    expect(challenge).toBe(createHash("sha256").update(verifier).digest("base64url"));
    expect(verifier).not.toBe(challenge);
  });
});

describe("joinMode", () => {
  it("stays closed until X is fully configured, and ignores the dev flag in production", () => {
    delete process.env.X_CLIENT_ID;
    delete process.env.X_CLIENT_SECRET;
    delete process.env.SESSION_SECRET;
    delete process.env.ALLOW_UNVERIFIED_JOIN;
    expect(joinMode()).toBe("closed");
    expect(xAuthConfigured()).toBe(false);

    process.env.ALLOW_UNVERIFIED_JOIN = "true";
    setNodeEnv("test");
    expect(devJoinEnabled()).toBe(true);
    expect(joinMode()).toBe("dev");

    setNodeEnv("production");
    expect(devJoinEnabled()).toBe(false);
    expect(joinMode()).toBe("closed");

    setNodeEnv("test");
    process.env.X_CLIENT_ID = "cid";
    process.env.X_CLIENT_SECRET = "sec";
    process.env.SESSION_SECRET = "sess";
    expect(joinMode()).toBe("x");
  });
});
