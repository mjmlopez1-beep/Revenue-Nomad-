/**
 * The one Postgres pool (phase A: only the mirror uses it). Small, with timeouts on every statement, so a Postgres that
 * hangs or goes away can only slow the mirror, never a request. `pg` is loaded here, on first use, and only ever from
 * lib/db/mirror.ts, which loads only when the mirror is on (lib/db/env.ts).
 *
 * TLS: Railway's private network (*.railway.internal) is plain TCP inside the project; its public proxy speaks TLS with
 * a self-signed certificate. So: no TLS for a private or local host, TLS without verifying the chain otherwise, unless
 * RN_DB_SSL says otherwise (off | on | verify). An sslmode in the URL is honoured for "disable" and otherwise replaced
 * by this choice (pg reads sslmode=require as verify-full, which a self-signed certificate fails).
 */
import type { Client, Pool, PoolConfig } from "pg";

let pool: Pool | null = null;
let poolUrl = "";

export function sslFor(url: string, mode = process.env.RN_DB_SSL ?? ""): PoolConfig["ssl"] {
  let host = "";
  let sslmode = "";
  try {
    const u = new URL(url);
    host = u.hostname;
    sslmode = u.searchParams.get("sslmode") ?? "";
  } catch {
    /* an unparsable URL: pg will say so */
  }
  if (mode === "off" || sslmode === "disable") return false;
  if (mode === "verify") return { rejectUnauthorized: true };
  if (mode === "on") return { rejectUnauthorized: false };
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "" || host.endsWith(".railway.internal");
  return local ? false : { rejectUnauthorized: false };
}

/** The URL without its sslmode (TLS is set from sslFor). */
function bareUrl(url: string): string {
  try {
    const u = new URL(url);
    u.searchParams.delete("sslmode");
    return u.toString();
  } catch {
    return url;
  }
}

export async function getPool(): Promise<Pool> {
  const url = process.env.DATABASE_URL ?? "";
  if (pool && poolUrl === url) return pool;
  if (pool) void pool.end().catch(() => {});
  const pg = await import("pg");
  const PoolCtor = (pg.default?.Pool ?? (pg as unknown as { Pool: typeof Pool }).Pool) as typeof Pool;
  const p = new PoolCtor({
    connectionString: bareUrl(url),
    ssl: sslFor(url),
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    // Server side: no statement runs past this. Client side: a connection that stops answering is given up on.
    statement_timeout: 30_000,
    query_timeout: 35_000,
    keepAlive: true,
    application_name: "merlin-mirror",
  });
  // An idle connection that drops (Postgres restarted, the network blinked) emits here; unhandled, it would end the process.
  p.on("error", () => {});
  // A connection that drops while checked out emits on the client itself: without a listener that would end the process
  // too. Its queries still reject, so the mirror sees the failure and retries.
  p.on("connect", (client) => client.on("error", () => {}));
  pool = p;
  poolUrl = url;
  return p;
}

/** One connection of its own, not yet connected (LISTEN, lib/db/feed.ts): it lives as long as its caller keeps it. */
export async function bareClient(name: string): Promise<Client> {
  const url = process.env.DATABASE_URL ?? "";
  const pg = await import("pg");
  const ClientCtor = (pg.default?.Client ?? (pg as unknown as { Client: typeof Client }).Client) as typeof Client;
  return new ClientCtor({ connectionString: bareUrl(url), ssl: sslFor(url), connectionTimeoutMillis: 5_000, keepAlive: true, application_name: name });
}

/** Stop the pool (tests). */
export async function closePool(): Promise<void> {
  const p = pool;
  pool = null;
  if (p) await p.end().catch(() => {});
}
