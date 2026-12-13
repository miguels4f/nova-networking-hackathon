import { describe, expect, it } from "vitest";
import { applyEdit } from "../src/draft";

const d = { subject: "A chat?", why: "Because you made the move.", ask: "Could you spare 30 minutes?" };

describe("applyEdit: the seeker's own wording", () => {
  it("returns the draft untouched without an edit", () => {
    expect(applyEdit(d, undefined)).toEqual(d);
    expect(applyEdit(d, null)).toEqual(d);
  });
  it("replaces only the fields that were edited, trimmed", () => {
    expect(applyEdit(d, { why: "  I forgot to say I also lead a small team.  " })).toEqual({ ...d, why: "I forgot to say I also lead a small team." });
  });
  it("keeps the subject on one line", () => {
    expect(applyEdit(d, { subject: "Hi\r\nBcc: x" }).subject).toBe("Hi Bcc: x");
  });
  it("refuses empty, long, non-text and contact details", () => {
    expect(() => applyEdit(d, { why: "   " })).toThrow(/empty/);
    expect(() => applyEdit(d, { ask: "x".repeat(1001) })).toThrow(/too long/);
    expect(() => applyEdit(d, { why: 42 })).toThrow(/text/);
    expect(() => applyEdit(d, [])).toThrow(/object/);
    expect(() => applyEdit(d, { why: "write me at someone@example.com" })).toThrow(/emails and phone/);
    expect(() => applyEdit(d, { ask: "call +34 612 345 678" })).toThrow(/emails and phone/);
    expect(() => applyEdit(d, { why: "see https://evil.example/login" })).toThrow(/links/);
    expect(() => applyEdit(d, { why: "go to www.example.org now" })).toThrow(/links/);
    expect(() => applyEdit(d, { ask: "my site is bit.ly or mysite.io" })).toThrow(/links/);
    expect(() => applyEdit(d, { ask: "Yes, I accept" })).toThrow(/own words/);
  });
});
