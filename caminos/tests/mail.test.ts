import { describe, expect, it, vi } from "vitest";
import { MailError, allowlist, sendMail, transport, type Mail } from "../src/mail";

const SECRET = "s3cret-relay-value";
const RELAY = "https://script.google.com/macros/s/AKfycb-test/exec";
const base: Mail = { to: ["Ana@Example.com"], subject: "Hello", text: "some text", html: "<p>some text</p>", tag: "intro" };
const env = (extra: Record<string, string> = {}) => ({ EMAIL_ALLOWLIST: "ana@example.com", MAIL_RELAY_URL: RELAY, MAIL_RELAY_SECRET: SECRET, ...extra }) as NodeJS.ProcessEnv;
const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));

function setup(e: NodeJS.ProcessEnv, f = reply({ ok: true, remaining: 90 })) {
  const log = vi.fn();
  return { f, log, deps: { fetch: f as unknown as typeof fetch, env: e, log } };
}
const logged = (log: ReturnType<typeof vi.fn>) => log.mock.calls.map((c) => String(c[0])).join("\n");

describe("allowlist", () => {
  it("is trimmed, lowercased and exact; missing or empty is empty", () => {
    expect([...allowlist({ EMAIL_ALLOWLIST: " Ana@Example.com , b@x.es,," } as NodeJS.ProcessEnv)]).toEqual(["ana@example.com", "b@x.es"]);
    expect(allowlist({} as NodeJS.ProcessEnv).size).toBe(0);
    expect(allowlist({ EMAIL_ALLOWLIST: "" } as NodeJS.ProcessEnv).size).toBe(0);
  });
});

describe("sendMail dry runs", () => {
  it("without relay variables nothing is fetched and everything is a dry run", async () => {
    for (const missing of ["MAIL_RELAY_URL", "MAIL_RELAY_SECRET"]) {
      const { f, log, deps } = setup(env({ [missing]: "" }));
      expect(await sendMail(base, deps)).toEqual({ sent: 0, dryRun: 1 });
      expect(f).not.toHaveBeenCalled();
      expect(logged(log)).toContain("[mail] dry run (intro): no mail provider set");
    }
  });

  it("an empty allowlist makes everything a dry run", async () => {
    const { f, log, deps } = setup(env({ EMAIL_ALLOWLIST: "" }));
    expect(await sendMail(base, deps)).toEqual({ sent: 0, dryRun: 1 });
    expect(f).not.toHaveBeenCalled();
    expect(logged(log)).toBe("[mail] dry run (intro): recipient not on EMAIL_ALLOWLIST");
  });

  it("matches the allowlist case-insensitively and exactly (no domain or prefix match)", async () => {
    const a = setup(env({ EMAIL_ALLOWLIST: "ANA@example.COM" }));
    expect(await sendMail({ ...base, to: ["ana@EXAMPLE.com"] }, a.deps)).toEqual({ sent: 1, dryRun: 0 });
    const b = setup(env({ EMAIL_ALLOWLIST: "ana@example.com" }));
    expect(await sendMail({ ...base, to: ["ana@example.com.evil.es", "xana@example.com"] }, b.deps)).toEqual({ sent: 0, dryRun: 2 });
    expect(b.f).not.toHaveBeenCalled();
  });

  it("a partial allowlist sends only the allowed address and logs one line per dropped one", async () => {
    const { f, log, deps } = setup(env());
    const r = await sendMail({ ...base, to: ["ana@example.com", "otra@example.com", "tercera@example.com"] }, deps);
    expect(r).toEqual({ sent: 1, dryRun: 2 });
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.to).toEqual(["ana@example.com"]);
    expect(log).toHaveBeenCalledTimes(2);
    expect(logged(log).split("\n").every((l) => l === "[mail] dry run (intro): recipient not on EMAIL_ALLOWLIST")).toBe(true);
  });

  it("dedupes recipients before counting", async () => {
    const { deps } = setup(env());
    expect(await sendMail({ ...base, to: ["ana@example.com", " ANA@example.com "] }, deps)).toEqual({ sent: 1, dryRun: 0 });
  });
});

describe("sendMail relay call", () => {
  it("posts the JSON the relay expects, following redirects", async () => {
    const { f, deps } = setup(env());
    await sendMail({ ...base, replyTo: "Seeker@Example.com" }, deps);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(RELAY);
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("follow");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body as string)).toEqual({
      secret: SECRET, to: ["ana@example.com"], subject: "Hello", body: "some text", htmlBody: "<p>some text</p>", name: "Routes", replyTo: "Seeker@Example.com",
    });
  });
});

describe("sendMail errors", () => {
  const cases: [string, () => ReturnType<typeof reply>][] = [
    ["relay_http_500", () => reply({ ok: true }, 500)],
    ["relay_http_302", () => reply("", 302)],
    ["relay_rejected", () => reply({ ok: false, error: "unauthorized" })],
    ["relay_bad_response", () => reply("<html>ana@example.com</html>")],
    ["relay_bad_response", () => reply({ nothing: 1 })],
    ["relay_unreachable", () => vi.fn(async () => { throw new TypeError("fetch failed: ana@example.com"); })],
  ];
  for (const [code, make] of cases) {
    it(`throws MailError ${code} and logs only the code`, async () => {
      const { log, deps } = setup(env(), make());
      const err = await sendMail(base, deps).catch((e) => e);
      expect(err).toBeInstanceOf(MailError);
      expect(err.code).toBe(code);
      expect(logged(log)).toBe(`[mail] failed (intro): ${code}`);
      expect(err.message).not.toContain("example.com");
    });
  }

  it("never logs an address or the secret, even when the relay body echoes one", async () => {
    const { log, deps } = setup(env({ EMAIL_ALLOWLIST: "ana@example.com" }), reply({ ok: false, error: "ana@example.com " + SECRET }));
    await sendMail({ ...base, to: ["ana@example.com", "otra@example.com"] }, deps).catch(() => {});
    const out = logged(log);
    expect(out).not.toMatch(/example\.com/);
    expect(out).not.toContain(SECRET);
  });

  it("rejects bad messages before anything else", async () => {
    const { f, log, deps } = setup(env());
    const bad: Partial<Mail>[] = [
      { subject: "" }, { subject: "x".repeat(201) }, { text: "x".repeat(20001) }, { html: "x".repeat(60001) },
      { to: [] }, { to: ["no-at-sign"] }, { to: ["a@b"] }, { to: ["a@b.es,c@d.es"] }, { to: ["a@b.es", "b@b.es", "c@b.es", "d@b.es"] },
      { replyTo: "nope" },
    ];
    for (const b of bad) {
      const err = await sendMail({ ...base, ...b }, deps).catch((e) => e);
      expect(err).toBeInstanceOf(MailError);
      expect(err.code).toBe("bad_message");
    }
    expect(f).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect((await sendMail({ ...base, subject: "x".repeat(200), text: "x".repeat(20000), html: "x".repeat(60000) }, deps)).sent).toBe(1);
  });
});

describe("sendMail through ZeptoMail", () => {
  const KEY = "yA6Kb-test-key+/==";
  const zenv = (extra: Record<string, string> = {}) =>
    ({ EMAIL_ALLOWLIST: "ana@example.com", ZEPTOMAIL_TOKEN: `Zoho-enczapikey ${KEY}`, ZEPTOMAIL_FROM: "routes@team.example", ...extra }) as NodeJS.ProcessEnv;
  const created = () => reply({ data: [{ code: "EM_104", additional_info: [{ to: { email_address: { address: "ana@example.com" } } }], message: "OK" }], message: "OK" }, 201);

  it("is chosen when its key and sender are set, before the relay; otherwise the relay; otherwise none", () => {
    expect(transport(zenv({ MAIL_RELAY_URL: RELAY, MAIL_RELAY_SECRET: SECRET }))).toBe("zeptomail");
    expect(transport(zenv({ ZEPTOMAIL_FROM: "", MAIL_RELAY_URL: RELAY, MAIL_RELAY_SECRET: SECRET }))).toBe("relay");
    expect(transport({ ZEPTOMAIL_TOKEN: "x" } as NodeJS.ProcessEnv)).toBeNull();
  });

  it("posts Zoho's JSON to the EU endpoint with the key, one recipient object each, reply-to, and no tracking", async () => {
    const { f, deps } = setup(zenv(), created());
    expect(await sendMail({ ...base, replyTo: "Seeker@Example.com" }, deps)).toEqual({ sent: 1, dryRun: 0 });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://cpaas.zoho.eu/v1.1/email");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Zoho-enczapikey ${KEY}`);
    expect(JSON.parse(init.body as string)).toEqual({
      from: { address: "routes@team.example", name: "Routes" },
      to: [{ email_address: { address: "ana@example.com" } }],
      reply_to: [{ address: "Seeker@Example.com" }],
      subject: "Hello", htmlbody: "<p>some text</p>", textbody: "some text",
      track_clicks: false, track_opens: false,
    });
  });

  it("adds the key prefix when it is missing and honours ZEPTOMAIL_URL", async () => {
    const { f, deps } = setup(zenv({ ZEPTOMAIL_TOKEN: KEY, ZEPTOMAIL_URL: "https://cpaas.zoho.com/v1.1/email" }), created());
    await sendMail(base, deps);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://cpaas.zoho.com/v1.1/email");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Zoho-enczapikey ${KEY}`);
  });

  it("still applies the allowlist", async () => {
    const { f, deps } = setup(zenv({ EMAIL_ALLOWLIST: "" }), created());
    expect(await sendMail(base, deps)).toEqual({ sent: 0, dryRun: 1 });
    expect(f).not.toHaveBeenCalled();
  });

  const errors: [string, () => ReturnType<typeof reply>][] = [
    ["zeptomail_TM_4001", () => reply({ data: { error_code: "TM_4001", message: "Sender address domain not verified ana@example.com" }, message: "error" }, 400)],
    ["zeptomail_SERR_157", () => reply({ error: { code: "SERR_157", message: "Invalid API Token" } }, 401)],
    ["zeptomail_http_500", () => reply("<html>ana@example.com</html>", 500)],
    ["zeptomail_http_400", () => reply({ data: { error_code: "a free text with ana@example.com" } }, 400)],
    ["zeptomail_unreachable", () => vi.fn(async () => { throw new TypeError("fetch failed: ana@example.com"); })],
  ];
  for (const [code, make] of errors) {
    it(`throws MailError ${code} and logs only the code, never an address or the key`, async () => {
      const { log, deps } = setup(zenv(), make());
      const err = await sendMail(base, deps).catch((e) => e);
      expect(err).toBeInstanceOf(MailError);
      expect(err.code).toBe(code);
      expect(logged(log)).toBe(`[mail] failed (intro): ${code}`);
      expect(logged(log)).not.toContain(KEY);
      expect(err.message).not.toContain("example.com");
    });
  }

  it("refuses a sender that is not an address", async () => {
    const { f, deps } = setup(zenv({ ZEPTOMAIL_FROM: "@team.example" }), created());
    expect((await sendMail(base, deps).catch((e) => e)).code).toBe("zeptomail_bad_from");
    expect(f).not.toHaveBeenCalled();
  });
});

describe("sendMail with EMAIL_REDIRECT (demo)", () => {
  it("sends only to the redirect address, marks the subject and drops the reply-to", async () => {
    const { f, deps } = setup({ ...env(), EMAIL_REDIRECT: " Team@Example.com ", EMAIL_ALLOWLIST: "team@example.com" });
    const out = await sendMail({ ...base, to: ["ana@example.com", "real.person@example.org"], replyTo: "seeker@example.com" }, deps);
    expect(out).toEqual({ sent: 1, dryRun: 0 });
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.to).toEqual(["team@example.com"]);
    expect(body.subject).toBe("[Demo] Hello");
    expect(body.replyTo).toBeUndefined();
  });
  it("is still a dry run when the redirect address is not on the allowlist", async () => {
    const { f, deps } = setup({ ...env(), EMAIL_REDIRECT: "team@example.com", EMAIL_ALLOWLIST: "ana@example.com" });
    expect(await sendMail(base, deps)).toEqual({ sent: 0, dryRun: 1 });
    expect(f).not.toHaveBeenCalled();
  });
});
