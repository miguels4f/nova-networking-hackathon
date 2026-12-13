// The one module for the email provider (AGENTS.md: one module per external source).
// Two transports, chosen by what is configured:
//   1. ZeptoMail (Zoho's transactional API) when ZEPTOMAIL_TOKEN and ZEPTOMAIL_FROM are set: the
//      sender is an address on the team's verified domain. ZEPTOMAIL_URL overrides the endpoint
//      (default: Zoho's EU data centre, where the team's account lives).
//   2. Otherwise a Google Apps Script web app used as an HTTPS relay (MAIL_RELAY_URL and
//      MAIL_RELAY_SECRET): it sends with MailApp from a Gmail account (source in mail/relay.gs).
// Nothing leaves the server unless the recipient is on EMAIL_ALLOWLIST and a transport is set;
// everything else is a dry run. Logs never carry an address, a key or the provider's answer (it
// echoes the recipients).

export type Mail = { to: string[]; subject: string; text: string; html: string; replyTo?: string; tag: string };
export type MailDeps = { fetch: typeof fetch; env: NodeJS.ProcessEnv; log: (line: string) => void };

export class MailError extends Error {
  constructor(readonly code: string, message = code) {
    super(message);
    this.name = "MailError";
  }
}

const ADDRESS = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const SENDER_NAME = "Routes";
const ZEPTO_URL = "https://cpaas.zoho.eu/v1.1/email";

/** Exact addresses from EMAIL_ALLOWLIST (comma-separated, lowercased). Missing or empty: nobody, everything is a dry run. */
export function allowlist(env: NodeJS.ProcessEnv = process.env): Set<string> {
  return new Set((env.EMAIL_ALLOWLIST ?? "").split(",").map((a) => a.trim().toLowerCase()).filter(Boolean));
}

/**
 * EMAIL_REDIRECT (one address, for the demo): every mail goes there instead of its real recipients, its subject marked
 * "[Demo]" and without a reply-to, so nobody real is ever written to. The address must also be on EMAIL_ALLOWLIST.
 */
export function mailRedirect(env: NodeJS.ProcessEnv = process.env): string {
  return (env.EMAIL_REDIRECT ?? "").trim().toLowerCase();
}

/** Which transport is configured: ZeptoMail first, then the Apps Script relay, else none (dry run). */
export function transport(env: NodeJS.ProcessEnv = process.env): "zeptomail" | "relay" | null {
  if (env.ZEPTOMAIL_TOKEN?.trim() && env.ZEPTOMAIL_FROM?.trim()) return "zeptomail";
  if (env.MAIL_RELAY_URL?.trim() && env.MAIL_RELAY_SECRET?.trim()) return "relay";
  return null;
}

function validate(m: Mail): string[] {
  const bad = (why: string): never => { throw new MailError("bad_message", why); };
  if (typeof m.subject !== "string" || m.subject.length < 1 || m.subject.length > 200) bad("subject must be 1-200 characters");
  if (typeof m.text !== "string" || m.text.length > 20000) bad("text is too long");
  if (typeof m.html !== "string" || m.html.length > 60000) bad("html is too long");
  if (!Array.isArray(m.to) || m.to.length < 1 || m.to.length > 3) bad("to must hold 1 to 3 addresses");
  const to = [...new Set(m.to.map((a) => (typeof a === "string" ? a.trim().toLowerCase() : "")))];
  if (to.some((a) => a.length > 254 || !ADDRESS.test(a))) bad("invalid address");
  if (m.replyTo !== undefined && !ADDRESS.test(m.replyTo.trim())) bad("invalid reply-to address");
  return to;
}

/** Sends one email. Returns how many recipients went to the provider and how many were dropped as a dry run. */
export async function sendMail(m: Mail, deps: Partial<MailDeps> = {}): Promise<{ sent: number; dryRun: number }> {
  const { fetch: fetchFn = globalThis.fetch, env = process.env, log = console.log } = deps;
  const redirect = mailRedirect(env);
  validate(m);
  if (redirect) m = { ...m, to: [redirect], subject: `[Demo] ${m.subject}`.slice(0, 200), replyTo: undefined };
  const recipients = validate(m);
  const allowed = allowlist(env);
  const to = recipients.filter((a) => allowed.has(a));
  const dropped = recipients.length - to.length;
  for (let i = 0; i < dropped; i++) log(`[mail] dry run (${m.tag}): recipient not on EMAIL_ALLOWLIST`);

  const via = transport(env);
  if (!via) {
    if (to.length) log(`[mail] dry run (${m.tag}): no mail provider set (ZEPTOMAIL_TOKEN and ZEPTOMAIL_FROM, or MAIL_RELAY_URL and MAIL_RELAY_SECRET)`);
    return { sent: 0, dryRun: dropped + to.length };
  }
  if (!to.length) return { sent: 0, dryRun: dropped };

  const fail = (code: string): never => {
    log(`[mail] failed (${m.tag}): ${code}`);
    throw new MailError(code);
  };
  if (via === "zeptomail") await viaZeptoMail(to, m, env, fetchFn, fail);
  else await viaRelay(to, m, env, fetchFn, fail);
  return { sent: to.length, dryRun: dropped };
}

async function viaZeptoMail(to: string[], m: Mail, env: NodeJS.ProcessEnv, fetchFn: typeof fetch, fail: (code: string) => never): Promise<void> {
  const key = env.ZEPTOMAIL_TOKEN!.trim();
  const from = env.ZEPTOMAIL_FROM!.trim();
  if (!ADDRESS.test(from)) fail("zeptomail_bad_from");
  let res: Response;
  try {
    res = await fetchFn(env.ZEPTOMAIL_URL?.trim() || ZEPTO_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: key.startsWith("Zoho-enczapikey ") ? key : `Zoho-enczapikey ${key}`,
      },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        from: { address: from, name: SENDER_NAME },
        to: to.map((address) => ({ email_address: { address } })),
        ...(m.replyTo ? { reply_to: [{ address: m.replyTo.trim() }] } : {}),
        subject: m.subject,
        htmlbody: m.html,
        textbody: m.text,
        // Tracking would rewrite the accept, decline and stop links into Zoho redirects.
        track_clicks: false,
        track_opens: false,
      }),
    });
  } catch {
    return fail("zeptomail_unreachable");
  }
  if (res.ok) return; // 201 with a body that echoes the recipients: never read into a log
  let code = `zeptomail_http_${res.status}`;
  try {
    const j = (await res.json()) as { data?: { error_code?: unknown }; error?: { code?: unknown } };
    const c = j?.data?.error_code ?? j?.error?.code;
    // Only Zoho's own codes (TM_4001 "domain not verified", SERR_157 "invalid key"...), never free text.
    if (typeof c === "string" && /^[A-Z0-9_]{2,24}$/.test(c)) code = `zeptomail_${c}`;
  } catch {
    // keep the HTTP status code
  }
  fail(code);
}

async function viaRelay(to: string[], m: Mail, env: NodeJS.ProcessEnv, fetchFn: typeof fetch, fail: (code: string) => never): Promise<void> {
  let res: Response;
  try {
    res = await fetchFn(env.MAIL_RELAY_URL!.trim(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Apps Script answers a POST with a redirect to a googleusercontent URL whose body is the JSON.
      redirect: "follow",
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ secret: env.MAIL_RELAY_SECRET!.trim(), to, subject: m.subject, body: m.text, htmlBody: m.html, name: SENDER_NAME, replyTo: m.replyTo?.trim() }),
    });
  } catch {
    return fail("relay_unreachable");
  }
  if (!res.ok) fail(`relay_http_${res.status}`);
  let answer: unknown;
  try {
    answer = await res.json();
  } catch {
    return fail("relay_bad_response");
  }
  const ok = answer && typeof answer === "object" ? (answer as { ok?: unknown }).ok : undefined;
  if (ok === false) fail("relay_rejected");
  if (ok !== true) fail("relay_bad_response");
}
