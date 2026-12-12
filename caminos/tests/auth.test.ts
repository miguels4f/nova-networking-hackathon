// Tests for the entry-screen sign-in: Google claim checks, demo ids and session tokens.
import { describe, expect, it } from "vitest";
import { accountFromClaims, contactOf, demoAccount, sameContact, issueSession, readSession, verifyGoogleToken } from "../src/auth";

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

describe("Google picture at sign-in", () => {
  const PIC = "https://lh3.googleusercontent.com/a/ACg8ocJ_x=s96-c";
  it("keeps an https googleusercontent.com picture of at most 500 characters", () => {
    expect(accountFromClaims({ ...good, picture: PIC }, CLIENT, now).picture).toBe(PIC);
    const edge = `https://lh3.googleusercontent.com/${"a".repeat(500 - "https://lh3.googleusercontent.com/".length)}`;
    expect(edge).toHaveLength(500);
    expect(accountFromClaims({ ...good, picture: edge }, CLIENT, now).picture).toBe(edge);
  });
  it("accepts Google's picture hosts lh3 to lh6 only", () => {
    for (const n of [3, 4, 5, 6]) expect(accountFromClaims({ ...good, picture: `https://lh${n}.googleusercontent.com/a/x` }, CLIENT, now).picture).toBe(`https://lh${n}.googleusercontent.com/a/x`);
  });
  it.each([
    ["another host", "https://evil.example.com/a.png"],
    ["a look-alike host", "https://lh3.googleusercontent.com.evil.example/a"],
    ["the bare domain", "https://googleusercontent.com/a"],
    ["a googleusercontent host that is not lh3 to lh6", "https://lh9.googleusercontent.com/a"],
    ["another googleusercontent subdomain", "https://doc-0s-docs.googleusercontent.com/a"],
    ["a port", "https://lh3.googleusercontent.com:8443/a"],
    ["plain http", "http://lh3.googleusercontent.com/a"],
    ["credentials in the url", "https://x:y@lh3.googleusercontent.com/a"],
    ["a markup character", "https://lh3.googleusercontent.com/a\"onerror=\"x"],
    ["a data url", "data:image/png;base64,AAAA"],
    ["501 characters", `https://lh3.googleusercontent.com/${"a".repeat(501 - "https://lh3.googleusercontent.com/".length)}`],
    ["not a string", 42],
  ])("drops a picture with %s: the account has none", (_, picture) => {
    const a = accountFromClaims({ ...good, picture: picture as string }, CLIENT, now);
    expect(a).not.toHaveProperty("picture");
    expect(contactOf(a)).not.toHaveProperty("picture");
  });
  it("the seeker file's contact is { email, firstName, picture? }; a demo account stores nothing", () => {
    expect(contactOf(accountFromClaims({ ...good, picture: PIC, given_name: "Ana" }, CLIENT, now))).toEqual({ email: "ana@example.com", firstName: "Ana", picture: PIC });
    expect(contactOf(accountFromClaims(good, CLIENT, now))).toEqual({ email: "ana@example.com", firstName: "Ana" }); // first word of the name
    expect(contactOf(demoAccount("demo-1234abcd-0000"))).toBeNull();
  });
  it("a changed or removed picture counts as a change of the stored contact", () => {
    const c = { email: "a@b.es", firstName: "Ana", picture: PIC };
    expect(sameContact(c, { ...c })).toBe(true);
    expect(sameContact(c, { email: "a@b.es", firstName: "Ana" })).toBe(false);
    expect(sameContact({ email: "a@b.es", firstName: "Ana" }, c)).toBe(false);
    expect(sameContact(undefined, c)).toBe(false);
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
