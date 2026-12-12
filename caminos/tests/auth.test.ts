// Tests for the entry-screen sign-in: Google claim checks, demo ids and session tokens.
import { describe, expect, it } from "vitest";
import { accountFromClaims, demoAccount, issueSession, readSession, verifyGoogleToken } from "../src/auth";

const CLIENT = "123-abc.apps.googleusercontent.com";
const now = 1_800_000_000;
const good = { aud: CLIENT, iss: "https://accounts.google.com", sub: "109876543210987654321", email: "ana@example.com", email_verified: "true", name: "Ana Pérez", exp: String(now + 600) };

describe("Google ID token claims", () => {
  it("accepts a valid token and uses g-<sub> as the seeker id", () => {
    expect(accountFromClaims(good, CLIENT, now)).toEqual({ seekerId: "g-109876543210987654321", name: "Ana Pérez", email: "ana@example.com", demo: false });
  });
  it.each([
    ["another app", { aud: "other" }],
    ["not from Google", { iss: "evil.com" }],
    ["expired", { exp: String(now - 1) }],
    ["no account id", { sub: "abc" }],
    ["email not verified", { email_verified: "false" }],
  ])("rejects a token: %s", (_, change) => {
    expect(() => accountFromClaims({ ...good, ...change }, CLIENT, now)).toThrow();
  });
  it("rejects everything when no client id is configured", () => {
    expect(() => accountFromClaims(good, "", now)).toThrow(/not configured/);
  });
  it("rejects a token Google does not accept", async () => {
    const fakeFetch = (async () => new Response("{}", { status: 400 })) as typeof fetch;
    await expect(verifyGoogleToken("a.b.c", CLIENT, fakeFetch)).rejects.toThrow(/rejected/);
  });
  it("rejects a string that is not a JWT without calling Google", async () => {
    let called = false;
    const fakeFetch = (async () => { called = true; return new Response("{}"); }) as typeof fetch;
    await expect(verifyGoogleToken("nope", CLIENT, fakeFetch)).rejects.toThrow();
    expect(called).toBe(false);
  });
});

describe("demo accounts", () => {
  it("keeps a valid demo id and replaces anything else", () => {
    expect(demoAccount("demo-1234abcd-0000").seekerId).toBe("demo-1234abcd-0000");
    expect(demoAccount("g-123456789").seekerId).toMatch(/^demo-[0-9a-f-]{36}$/);
    expect(demoAccount(undefined).demo).toBe(true);
  });
});

describe("session tokens", () => {
  it("round-trips the seeker id", () => {
    expect(readSession(issueSession("g-109876543210987654321"))).toBe("g-109876543210987654321");
  });
  it("rejects a changed seeker id, a bad signature and an expired token", () => {
    const t = issueSession("g-109876543210987654321");
    const [, exp, sig] = t.split(".");
    expect(readSession(`g-999999999999.${exp}.${sig}`)).toBeNull();
    expect(readSession(`${t}x`)).toBeNull();
    expect(readSession(issueSession("g-1234567890", Date.now() - 8 * 86400_000))).toBeNull();
    expect(readSession(undefined)).toBeNull();
  });
});
