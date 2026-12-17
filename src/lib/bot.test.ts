import { describe, expect, it } from "vitest";
import { isObviousBot } from "./bot";
import { formNonceValid, issueFormNonce } from "./form-nonce";

describe("obvious bot filter", () => {
  it("rejects empty and crawler agents and lets a browser through", () => {
    expect(isObviousBot(null)).toBe(true);
    expect(isObviousBot("  ")).toBe(true);
    expect(isObviousBot("curl/8.4.0")).toBe(true);
    expect(isObviousBot("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isObviousBot("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36")).toBe(false);
  });
});

describe("form nonce", () => {
  it("accepts a fresh nonce and rejects a tampered one", () => {
    const previous = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = "test-secret";
    const nonce = issueFormNonce();
    expect(formNonceValid(nonce)).toBe(true);
    expect(formNonceValid(`${nonce}x`)).toBe(false);
    expect(formNonceValid("")).toBe(false);
    const expired = issueFormNonce(Date.now() - 60 * 60 * 1000);
    expect(formNonceValid(expired)).toBe(false);
    if (previous == null) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previous;
  });
});
