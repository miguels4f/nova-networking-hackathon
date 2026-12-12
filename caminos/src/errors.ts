// Small error helpers shared by the server and its modules.

/** A request the caller got wrong: server.ts answers it with a 400. */
export class BadRequest extends Error {}

/**
 * The error to print in a log line. A database error (mysql2: it has sqlState, sql or sqlMessage) can carry values in its
 * SQL and its message ("Duplicate entry 'ana@x.com' ..."), and values can hold names and addresses: it becomes a plain
 * error with only its code. Any other error is returned as it is.
 */
export function loggable(err: unknown): unknown {
  if (!err || typeof err !== "object") return err;
  const e = err as { sqlState?: unknown; sql?: unknown; sqlMessage?: unknown; code?: unknown; errno?: unknown };
  if (e.sqlState === undefined && e.sql === undefined && e.sqlMessage === undefined) return err;
  const code = typeof e.code === "string" ? e.code : typeof e.errno === "number" ? `errno ${e.errno}` : "unknown";
  return Object.assign(new Error(`database error ${code}`), { code });
}

/** A short code for a log line: the error's code (a MailError or MySQL code) or its class name, never its message. */
export function codeOf(err: unknown): string {
  const e = err as { code?: unknown; name?: unknown } | null;
  const c = typeof e?.code === "string" ? e.code : typeof e?.name === "string" ? e.name : "";
  return /^[A-Za-z0-9_]{1,40}$/.test(c) ? c : "error";
}
