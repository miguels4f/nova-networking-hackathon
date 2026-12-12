import mysql from "mysql2/promise";
import { sslFor } from "../src/db";

// Where the DB tests find a MySQL server: POOL_TEST_DATABASE_URL (no database name), by default the local Docker one.
export const TEST_BASE = (process.env.POOL_TEST_DATABASE_URL ?? "mysql://root:pool-local@127.0.0.1:3307").replace(/\/+$/, "");
const server = new URL(TEST_BASE);
export const serverLabel = `${server.hostname}:${server.port || 3306}`;

export const adminOptions = () => {
  const host = server.hostname.replace(/^\[|\]$/g, "");
  const ssl = sslFor(host);
  return {
    host,
    port: server.port ? Number(server.port) : 3306,
    user: decodeURIComponent(server.username),
    password: decodeURIComponent(server.password),
    ...(ssl ? { ssl } : { allowPublicKeyRetrieval: true }),
  };
};

/** True when a MySQL answers at TEST_BASE. */
export async function mysqlAnswers(): Promise<boolean> {
  try {
    const c = await mysql.createConnection({ ...adminOptions(), connectTimeout: 2000 });
    await c.end();
    return true;
  } catch {
    return false;
  }
}
