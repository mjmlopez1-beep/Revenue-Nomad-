/**
 * The Postgres pools (the mirror's, and one for reads: lib/data). Small, with timeouts on every statement, so a Postgres that
 * hangs or goes away can only slow the mirror, never a request. `pg` is loaded here, on first use, only when the
 * mirror is on (lib/db/env.ts), and the reads' pool only when RN_DB_READS asks for reads.
 *
 * TLS: Railway's private network (*.railway.internal) is plain TCP inside the project; its public proxy speaks TLS with
 * a self-signed certificate. So: no TLS for a private or local host, TLS without verifying the chain otherwise, unless
 * RN_DB_SSL says otherwise (off | on | verify). An sslmode in the URL is honoured for "disable" and otherwise replaced
 * by this choice (pg reads sslmode=require as verify-full, which a self-signed certificate fails).
 */
import type { Client, Pool, PoolConfig } from "pg";

let pool: Pool | null = null;
let poolUrl = "";
/** The pool reads are answered from (lib/data): apart from the mirror's, so a long resync never holds a member's read up. */
let reads: Pool | null = null;
let readsUrl = "";
/** The claims' (lib/db/claims.ts): sign-ins and payments wait on these, so never behind a resync or a slow read. */
let claims: Pool | null = null;
let claimsUrl = "";
let steps: Pool | null = null;
let stepsUrl = "";
let visitors: Pool | null = null;
let visitorsUrl = "";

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

async function makePool(url: string, config: PoolConfig): Promise<Pool> {
  const pg = await import("pg");
  const PoolCtor = (pg.default?.Pool ?? (pg as unknown as { Pool: typeof Pool }).Pool) as typeof Pool;
  const p = new PoolCtor({ connectionString: bareUrl(url), ssl: sslFor(url), idleTimeoutMillis: 30_000, keepAlive: true, ...config });
  // An idle connection that drops (Postgres restarted, the network blinked) emits here; unhandled, it would end the process.
  p.on("error", () => {});
  // A connection that drops while checked out emits on the client itself: without a listener that would end the process
  // too. Its queries still reject, so the mirror sees the failure and retries.
  p.on("connect", (client) => client.on("error", () => {}));
  return p;
}

export async function getPool(): Promise<Pool> {
  const url = process.env.DATABASE_URL ?? "";
  if (pool && poolUrl === url) return pool;
  if (pool) void pool.end().catch(() => {});
  const p = await makePool(url, {
    max: 5,
    connectionTimeoutMillis: 5_000,
    // Server side: no statement runs past this. Client side: a connection that stops answering is given up on.
    statement_timeout: 30_000,
    query_timeout: 35_000,
    application_name: "merlin-mirror",
  });
  pool = p;
  poolUrl = url;
  return p;
}

/**
 * The reads' pool. Each question is one short statement on indexes (a few ms), so RN_DB_READ_POOL (4) connections answer
 * hundreds a second; more would only queue inside Postgres instead of here. Postgres's own limit (100 by default) is
 * shared: count instances x (5 mirror + these + 3 claims + 2 steps + 2 visitors + 1 LISTEN) and leave room for a deploy's two at once.
 */
export async function getReadPool(): Promise<Pool> {
  const url = process.env.DATABASE_URL ?? "";
  if (reads && readsUrl === url) return reads;
  if (reads) void reads.end().catch(() => {});
  const max = Math.floor(Number(process.env.RN_DB_READ_POOL));
  const p = await makePool(url, {
    max: max >= 1 && max <= 50 ? max : 4,
    connectionTimeoutMillis: 2_000,
    statement_timeout: 2_000,
    query_timeout: 2_500,
    application_name: "merlin-reads",
  });
  if (reads && readsUrl === url) {
    void p.end().catch(() => {});
    return reads;
  }
  reads = p;
  readsUrl = url;
  return p;
}

export async function getClaimPool(): Promise<Pool> {
  const url = process.env.DATABASE_URL ?? "";
  if (claims && claimsUrl === url) return claims;
  const p = await makePool(url, { max: 3, connectionTimeoutMillis: 2_000, statement_timeout: 3_000, query_timeout: 4_000, application_name: "merlin-claims" });
  if (claims && claimsUrl === url) {
    void p.end().catch(() => {});
    return claims;
  }
  claims = p;
  claimsUrl = url;
  return p;
}

/** The steps' (lib/steps/store.ts): apart from every other, so a slow write of theirs never holds a sign-in, a read or the mirror up. */
export async function getStepsPool(): Promise<Pool> {
  const url = process.env.DATABASE_URL ?? "";
  if (steps && stepsUrl === url) return steps;
  if (steps) void steps.end().catch(() => {});
  steps = null;
  const p = await makePool(url, { max: 2, connectionTimeoutMillis: 2_000, statement_timeout: 10_000, query_timeout: 12_000, application_name: "merlin-steps" });
  steps = p;
  stepsUrl = url;
  return p;
}

/** The visitors' (lib/visitors/store.ts, RN_VISITORS): other sites' traffic waits only on itself. */
export async function getVisitorsPool(): Promise<Pool> {
  const url = process.env.DATABASE_URL ?? "";
  if (visitors && visitorsUrl === url) return visitors;
  if (visitors) void visitors.end().catch(() => {});
  visitors = null;
  const p = await makePool(url, { max: 2, connectionTimeoutMillis: 2_000, statement_timeout: 5_000, query_timeout: 6_000, application_name: "merlin-visitors" });
  visitors = p;
  visitorsUrl = url;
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
  const ps = [pool, reads, claims, steps, visitors];
  pool = null;
  reads = null;
  claims = null;
  steps = null;
  visitors = null;
  for (const p of ps) await p?.end().catch(() => {});
}
