/**
 * The first steps of the write flip (lib/db/README.md, "Claims"): the things that must happen once whatever number of
 * processes run, decided by a unique key or a lease in Postgres. RN_DB_CLAIMS, off by default, says which:
 *
 *   money    a Stripe event, and a plan's or a top-up's credit line, each at most once (beginMoney)
 *   codes    a sign-in link or code used once, 5 wrong tries counted together; the connector's and the consent pages'
 *            one-time codes and states kept where any process, or this one after a restart, finds them (once, tries, Handoffs)
 *   leases   one process at a time looks for due work and runs each job; each note and each weekly email is claimed by a
 *            key before it goes (lease, once)
 *   limits   rate limits and scraping guards, and what a member's agents may spend a day, counted across processes
 *            (lib/rateLimit.ts, lib/db/limits.ts)
 *   all      every one of them
 *
 * The state (the JSON file) stays the source of truth and keeps every check it has: these come on top, so switching them off
 * is unsetting the variable. When Postgres does not answer: money waits (Stripe is told to send it again), leases are not
 * given (the work waits for the next look), codes go by the state alone, as they do with this off, so nobody is locked out, and
 * limits hold on this process's own count, against its share.
 *
 * Its own small pool, never the mirror's or the reads'. Keys are hashes or ids; a one-time code or state is kept only as its
 * hash. Counts only in the log and on the admin endpoint.
 */
import { randomBytes } from "node:crypto";
import { hostname } from "node:os";
import type { Pool, PoolClient } from "pg";
import { inWorker } from "../worker/role";

export const CLAIM_KINDS = ["money", "codes", "leases", "limits"] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];
type Env = Record<string, string | undefined>;
const words = (env: Env) => (env.RN_DB_CLAIMS ?? "").toLowerCase().split(/[\s,]+/).filter(Boolean);
export function claimsOn(kind: ClaimKind, env: Env = process.env): boolean {
  const w = words(env);
  if (!w.length || w.includes("off") || !env.DATABASE_URL || env.NEXT_PHASE === "phase-production-build" || inWorker(env)) return false;
  return w.includes(kind) || w.includes("all");
}
export const anyClaims = (env: Env = process.env): boolean => CLAIM_KINDS.some((k) => claimsOn(k, env));

/** Migration 5. */
export const schemaClaims = (): string[] => [
  // `begun` until `until`: a process is on it; past that, another may take it over. `done`: it happened.
  `CREATE TABLE IF NOT EXISTS money_keys (kind text NOT NULL, key text NOT NULL, status text NOT NULL, holder text NOT NULL, until timestamptz NOT NULL, at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (kind, key))`,
  `CREATE INDEX IF NOT EXISTS money_keys_holder_idx ON money_keys (holder)`,
  `CREATE TABLE IF NOT EXISTS once_keys (kind text NOT NULL, key text NOT NULL, n int NOT NULL DEFAULT 1, at timestamptz NOT NULL DEFAULT now(), expires timestamptz NOT NULL, PRIMARY KEY (kind, key))`,
  `CREATE INDEX IF NOT EXISTS once_keys_expires_idx ON once_keys (expires)`,
  `CREATE TABLE IF NOT EXISTS handoffs (kind text NOT NULL, key text NOT NULL, value jsonb NOT NULL, used text, expires timestamptz NOT NULL, PRIMARY KEY (kind, key))`,
  `CREATE INDEX IF NOT EXISTS handoffs_expires_idx ON handoffs (expires)`,
  `CREATE TABLE IF NOT EXISTS leases (name text PRIMARY KEY, holder text NOT NULL, until timestamptz NOT NULL)`,
];

/* ---------- counts and the connection ---------- */
interface Shared {
  counts: Record<ClaimKind, { won: number; lost: number; down: number }>;
  ready: Promise<Pool> | null;
  url: string;
  saidAt: number;
  prunedAt: number;
  /** This process, as a lease's holder. */
  me: string;
  held: Map<string, { n: number; timer: ReturnType<typeof setInterval> }>;
  /** Times money Postgres knew was given was not in the state. */
  behind: number;
}
const g = globalThis as { __merlinClaims?: Shared };
const zero = () => ({ won: 0, lost: 0, down: 0 });
const st: Shared = (g.__merlinClaims ??= { counts: { money: zero(), codes: zero(), leases: zero(), limits: zero() }, ready: null, url: "", saidAt: 0, prunedAt: 0, me: `${hostname().slice(0, 40)}:${process.pid}:${randomBytes(4).toString("hex")}`, held: new Map(), behind: 0 });

export const claimsStatus = () => (anyClaims() ? { on: CLAIM_KINDS.filter((k) => claimsOn(k)), counts: st.counts, behind: st.behind, leases: [...st.held.keys()] } : null);

function down(kind: ClaimKind, e: unknown) {
  st.counts[kind].down++;
  if (Date.now() - st.saidAt < 60_000) return;
  st.saidAt = Date.now();
  const code = (e as { code?: unknown })?.code;
  console.error(`db claims: Postgres did not answer (${typeof code === "string" ? code : /timeout/i.test(e instanceof Error ? e.message : "") ? "timeout" : "error"}); ${kind === "money" ? "Stripe is asked to send it again" : kind === "leases" ? "the work waits for the next look" : kind === "limits" ? "each process keeps to its share of the limits" : "the state alone decides"}`);
}
async function pool(): Promise<Pool> {
  const url = process.env.DATABASE_URL ?? "";
  if (!st.ready || st.url !== url) {
    st.url = url;
    st.ready = (async () => {
      const [{ getClaimPool }, { migrate }] = await Promise.all([import("./pool"), import("./migrate")]);
      const p = await getClaimPool();
      await migrate(p);
      return p;
    })();
    st.ready.catch(() => (st.ready = null));
  }
  const p = await st.ready;
  if (Date.now() - st.prunedAt > 60 * 60_000) {
    st.prunedAt = Date.now();
    void p
      .query(`WITH a AS (DELETE FROM once_keys WHERE expires < now()), b AS (DELETE FROM handoffs WHERE expires < now()), c AS (DELETE FROM leases WHERE until < now() - interval '1 day') DELETE FROM money_keys WHERE kind = 'event' AND at < now() - interval '90 days'`)
      .catch(() => {});
  }
  return p;
}

/** For lib/db/limits.ts: the same pool, count and name. */
export const claimPool = pool;
export const noteDown = down;
export const processId = () => st.me;

/* ---------- once ---------- */

/**
 * The first to ask gets it: true, and nobody after, in any process. `at` when it was taken, for whoever comes second.
 * "down": Postgres did not answer.
 */
export async function once(kind: ClaimKind, what: string, key: string, keepMs: number): Promise<{ first: true } | { first: false; at: number } | "down"> {
  try {
    const p = await pool();
    const r = await p.query<{ at: Date }>(`INSERT INTO once_keys (kind, key, expires) VALUES ($1, $2, now() + make_interval(secs => $3)) ON CONFLICT DO NOTHING RETURNING at`, [what, key, keepMs / 1000]);
    if (r.rows.length) return st.counts[kind].won++, { first: true };
    st.counts[kind].lost++;
    return { first: false, at: (await p.query<{ at: Date }>("SELECT at FROM once_keys WHERE kind = $1 AND key = $2", [what, key])).rows[0]?.at.getTime() ?? Date.now() };
  } catch (e) {
    return down(kind, e), "down";
  }
}
/** Nothing came of it after all: the next to ask is the first again. */
export async function unclaim(kind: ClaimKind, what: string, key: string): Promise<void> {
  await pool().then((p) => p.query("DELETE FROM once_keys WHERE kind = $1 AND key = $2", [what, key])).catch((e) => down(kind, e));
}
/** Count one more try against each key, together with every other process's: the count of each after it. Null: Postgres did not answer. */
export async function tries(what: string, keys: string[], keepMs: number): Promise<Map<string, number> | null> {
  if (!keys.length) return new Map();
  try {
    const r = await (await pool()).query<{ key: string; n: number }>(
      `INSERT INTO once_keys (kind, key, expires) SELECT $1, k, now() + make_interval(secs => $3) FROM unnest($2::text[]) AS k ORDER BY k ON CONFLICT (kind, key) DO UPDATE SET n = once_keys.n + 1 RETURNING key, n`,
      [what, [...new Set(keys)], keepMs / 1000],
    );
    return new Map(r.rows.map((x) => [x.key, x.n]));
  } catch (e) {
    return down("codes", e), null;
  }
}

/* ---------- money ---------- */

export interface CreditKey {
  /** "plan" or "topup", and the line's ref. */
  reason: string;
  ref: string;
}
const creditKey = (c: CreditKey) => `${c.reason}:${c.ref}`;
export interface Money {
  /** duplicate: the event was handled. busy: another process is on it, Postgres did not answer, or it was given and this state does not hold it: ask again later. */
  go: boolean;
  why?: "duplicate" | "busy";
  /** This credit line is this call's to push. */
  mine: (reason: string, ref: string) => boolean;
  /** Given already, and the state holds it. */
  given: (reason: string, ref: string) => boolean;
  /** Asked inside the change, just before it gives: false when this process stood still so long that its claim may have run out. */
  held: () => boolean;
  /** The change is on the disk: this happened. */
  done: () => Promise<void>;
  /** It did not happen: whoever asks next starts over. Kept when the state holds it after all (a failed write is tried again). */
  undo: () => Promise<void>;
}
type InState = () => Promise<{ events: ReadonlySet<string>; refs: ReadonlySet<string> }>;
/** How long a claim lasts without a word from its process, which renews it while it works (RN_MONEY_CLAIM_MS: tests). */
const moneyMs = () => Number(process.env.RN_MONEY_CLAIM_MS) || 2 * 60_000;

/**
 * Before a change that gives money's worth: this event and these credit lines are this call's. Two steps, because the change
 * itself is in the state: begun here, the state written and synced, then done.
 *
 * A claim is one row under a unique key, and NO process ever removes or takes another live one's:
 *   - done: it happened. Only an admin's word forgets it (forgetMoney). A state that does not hold it (an older file put back,
 *     or a second process with a state of its own) gives nothing and does not say it is handled either: Stripe sends it again,
 *     until it reaches the state that holds it or an admin has decided.
 *   - begun: renewed until it is settled. The process that began it may take it up again, since its own state says how it
 *     went; so may one that STARTED after the claim ran quiet: the next start on the file of a process that died. A process
 *     that was running all along cannot know what the other's file holds, so it waits.
 */
export async function beginMoney(event: string | null, credits: CreditKey[], state: InState): Promise<Money> {
  const token = `${st.me}|${randomBytes(12).toString("hex")}`;
  const given = new Set<string>();
  const mine = new Set<string>();
  let evMine = false;
  let sure = performance.now();
  let end: { sql: string; args: unknown[] } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** Renew, or settle once that is known; tried again until Postgres has heard. */
  const say = async (): Promise<void> => {
    if (timer) clearTimeout(timer);
    timer = null;
    const at = performance.now();
    const last = end;
    try {
      const p = await pool();
      if (last) return void (await p.query(last.sql, [token, ...last.args]));
      await p.query(`UPDATE money_keys SET until = now() + make_interval(secs => $2) WHERE holder = $1 AND status = 'begun'`, [token, moneyMs() / 1000]);
      sure = at;
    } catch (e) {
      down("money", e);
    }
    // Settled while the renewal was on its way: that call says it.
    if (end && !last) return;
    again();
  };
  const again = () => {
    timer = setTimeout(() => void say(), Math.min(moneyMs() / 4, end ? 1_000 : Infinity));
    timer.unref?.();
  };
  /** What the state holds of this happened; what it does not hold did not, and is anyone's again. The state decides, not the caller. */
  const settle = async (as: "done" | "begun") => {
    if (!evMine && !mine.size) return;
    const s = await state().catch(() => null);
    // Not known: claimed until this process, or the next on its file, takes it up.
    if (!s) return void (timer && clearTimeout(timer));
    const held = [...(evMine && s.events.has(event!) ? [`event:${event}`] : []), ...[...mine].filter((k) => s.refs.has(k)).map((k) => `credit:${k}`)];
    end = { sql: `WITH gone AS (DELETE FROM money_keys WHERE holder = $1 AND status = 'begun' AND NOT (kind || ':' || key = ANY($2::text[]))) UPDATE money_keys SET status = '${as}', until = now(), at = now() WHERE holder = $1 AND status = 'begun' AND kind || ':' || key = ANY($2::text[])`, args: [held] };
    return say;
  };
  const answer = (go: boolean, why?: Money["why"]): Money => ({
    go,
    ...(why ? { why } : {}),
    mine: (reason, ref) => go && mine.has(creditKey({ reason, ref })),
    given: (reason, ref) => given.has(creditKey({ reason, ref })),
    held: () => performance.now() - sure < moneyMs() * 0.75,
    done: async () => (await settle("done"))?.(),
    // In the state though its write failed (it is tried again): it stays claimed, for this process, or the next on its file, to take up.
    undo: async () => (await settle("begun"))?.(),
  });
  let client: PoolClient | null = null;
  let broken = false;
  try {
    const p = await pool();
    client = await p.connect();
    sure = performance.now();
    await client.query("BEGIN");
    const take = async (kind: string, key: string): Promise<"mine" | "done" | "busy"> => {
      const r = await client!.query(
        `INSERT INTO money_keys (kind, key, status, holder, until) VALUES ($1, $2, 'begun', $3, now() + make_interval(secs => $4))
         ON CONFLICT (kind, key) DO UPDATE SET holder = EXCLUDED.holder, until = EXCLUDED.until, at = now()
         WHERE money_keys.status = 'begun' AND money_keys.until < now() AND (split_part(money_keys.holder, '|', 1) = $5 OR money_keys.at < now() - make_interval(secs => $6)) RETURNING 1`,
        [kind, key, token, moneyMs() / 1000, st.me, process.uptime()],
      );
      if (r.rows.length) return "mine";
      return (await client!.query<{ status: string }>("SELECT status FROM money_keys WHERE kind = $1 AND key = $2", [kind, key])).rows[0]?.status === "done" ? "done" : "busy";
    };
    /** Asked after Postgres said done, which is said after the write: a state that gave it holds it by now. */
    let now: Awaited<ReturnType<InState>> | null = null;
    const holds = async (kind: "events" | "refs", key: string) => {
      now ??= await state();
      if (now[kind].has(key)) return true;
      behind();
      return false;
    };
    const ev = event ? await take("event", event) : "mine";
    let busy = ev === "busy" || (ev === "done" && !(await holds("events", event!)));
    // In one order, so two calls with the same lines never wait on each other.
    if (ev === "mine")
      for (const c of [...credits].sort((a, b) => (creditKey(a) < creditKey(b) ? -1 : 1))) {
        const k = creditKey(c);
        const r = await take("credit", k);
        if (r === "mine") mine.add(k);
        else if (r === "done" && (await holds("refs", k))) given.add(k);
        // An event is given whole or not at all. Plan months are each member's own: one that must wait stops no other.
        else if (event) busy = true;
      }
    if (busy || ev === "done") {
      mine.clear();
      await client.query("ROLLBACK");
      st.counts.money.lost++;
      return answer(false, busy ? "busy" : "duplicate");
    }
    evMine = !!event;
    await client.query("COMMIT");
    st.counts.money.won++;
    if (evMine || mine.size) again();
    return answer(true);
  } catch (e) {
    broken = true;
    await client?.query("ROLLBACK").catch(() => {});
    down("money", e);
    evMine = false;
    mine.clear();
    return answer(false, "busy");
  } finally {
    client?.release(broken);
  }
}
let behindSaid = 0;
function behind() {
  st.behind++;
  if (Date.now() - behindSaid < 60_000) return;
  behindSaid = Date.now();
  console.error("db claims: money Postgres knows was given is not in the state (an older file put back, or two processes with files of their own). Nothing is given; after a restore, see docs/RESTORE-RUNBOOK.md, After any restore");
}
async function missing(state: InState): Promise<{ kind: string; key: string }[]> {
  const rows = (await (await pool()).query<{ kind: string; key: string }>("SELECT kind, key FROM money_keys WHERE status = 'done'")).rows;
  const s = await state();
  return rows.filter((r) => !(r.kind === "event" ? s.events : s.refs).has(r.key));
}
/** What Postgres says was given and the state does not hold: counts, for an admin after a restore. */
export async function moneyBehind(state: InState): Promise<{ events: number; credits: number }> {
  const m = await missing(state);
  return { events: m.filter((r) => r.kind === "event").length, credits: m.filter((r) => r.kind === "credit").length };
}
/**
 * An admin's word, after an older file was put back on purpose: what the state does not hold may be given again. `n`: how many
 * they were shown (moneyBehind, both together); another number and nothing changes. Never called by Merlin itself.
 */
export async function forgetMoney(n: unknown, state: InState): Promise<number> {
  const m = await missing(state);
  if (n !== m.length) throw new Error(`The count is ${m.length} now. Send that number.`);
  if (m.length) await (await pool()).query(`DELETE FROM money_keys m USING unnest($1::text[], $2::text[]) AS g(kind, key) WHERE m.kind = g.kind AND m.key = g.key AND m.status = 'done'`, [m.map((r) => r.kind), m.map((r) => r.key)]);
  console.log(`db claims: an admin had ${m.length} money key(s) forgotten that the state does not hold`);
  return m.length;
}

/* ---------- one-time codes and states handed to another site and back ---------- */

interface Kept<T> {
  v: T;
  exp: number;
  used?: string;
}
/**
 * One-time values that go out with a browser and come back (an OAuth state, an authorization request, a code), by the hash of
 * their key. In memory, as before; with RN_DB_CLAIMS=codes in Postgres too, which then decides: any process finds them, a
 * restart in the middle loses none, and each is taken once.
 */
export class Handoffs<T extends object> {
  private mem = new Map<string, Kept<T>>();
  constructor(
    private kind: string,
    private ttlMs: number,
    private max = 5000,
    private now: () => number = Date.now,
  ) {}
  async put(key: string, v: T): Promise<void> {
    const t = this.now();
    for (const [k, x] of this.mem) if (x.exp <= t) this.mem.delete(k);
    while (this.mem.size >= this.max) this.mem.delete(this.mem.keys().next().value as string);
    this.mem.set(key, { v, exp: t + this.ttlMs });
    if (!claimsOn("codes")) return;
    try {
      await (await pool()).query(`INSERT INTO handoffs (kind, key, value, expires) VALUES ($1, $2, $3::jsonb, now() + make_interval(secs => $4)) ON CONFLICT (kind, key) DO UPDATE SET value = EXCLUDED.value, expires = EXCLUDED.expires WHERE handoffs.used IS NULL`, [this.kind, key, JSON.stringify(v), this.ttlMs / 1000]);
    } catch (e) {
      down("codes", e);
    }
  }
  private local(key: string): Kept<T> | null {
    const x = this.mem.get(key);
    return x && x.exp > this.now() ? x : null;
  }
  /** Read it, leaving it there. `used`: what the first to use it left. */
  async peek(key: string): Promise<{ v: T; used: string | null } | null> {
    const x = this.local(key);
    if (claimsOn("codes")) {
      try {
        const r = (await (await pool()).query<{ value: T; used: string | null }>("SELECT value, used FROM handoffs WHERE kind = $1 AND key = $2 AND expires > now()", [this.kind, key])).rows[0];
        return r ? { v: r.value, used: r.used } : null;
      } catch (e) {
        down("codes", e);
      }
    }
    return x ? { v: x.v, used: x.used ?? null } : null;
  }
  /** Take it: gone for everyone else. */
  async take(key: string): Promise<T | null> {
    const x = this.local(key);
    this.mem.delete(key);
    if (claimsOn("codes")) {
      try {
        const r = (await (await pool()).query<{ value: T; ok: boolean }>("DELETE FROM handoffs WHERE kind = $1 AND key = $2 RETURNING value, expires > now() AS ok", [this.kind, key])).rows[0];
        st.counts.codes[r?.ok ? "won" : "lost"]++;
        return r?.ok ? r.value : null;
      } catch (e) {
        down("codes", e);
      }
    }
    return x?.v ?? null;
  }
  /** Mark it used, keeping it so a second use is known: null when this is the first, else what the first left. */
  async use(key: string, mark: string): Promise<string | null> {
    const x = this.mem.get(key);
    const before = x?.used ?? null;
    if (x) x.used ??= mark;
    if (claimsOn("codes")) {
      try {
        const p = await pool();
        const r = await p.query(`UPDATE handoffs SET used = $3 WHERE kind = $1 AND key = $2 AND used IS NULL RETURNING 1`, [this.kind, key, mark]);
        st.counts.codes[r.rows.length ? "won" : "lost"]++;
        if (r.rows.length) return null;
        return (await p.query<{ used: string }>("SELECT used FROM handoffs WHERE kind = $1 AND key = $2", [this.kind, key])).rows[0]?.used ?? "gone";
      } catch (e) {
        down("codes", e);
      }
    }
    return before;
  }
  /** Forget what this process remembers (tests). */
  clear(): void {
    this.mem.clear();
  }
  async drop(key: string): Promise<void> {
    this.mem.delete(key);
    if (claimsOn("codes")) await pool().then((p) => p.query("DELETE FROM handoffs WHERE kind = $1 AND key = $2", [this.kind, key])).catch((e) => down("codes", e));
  }
}

/* ---------- leases ---------- */

export const LEASE_MS = 2 * 60_000;
/**
 * The lease on a piece of work, renewed while it is held: a function that gives it back, or null when another process has it
 * (or Postgres did not answer: nobody can tell, so nobody starts). The same process may hold it more than once, as its own
 * guards already allow. A process that dies stops renewing, and the lease is free after LEASE_MS.
 */
export async function lease(name: string, ms = LEASE_MS): Promise<(() => Promise<void>) | null> {
  const held = st.held.get(name);
  const back = () => {
    let once = false;
    return async () => {
      if (once) return;
      once = true;
      const h = st.held.get(name);
      if (!h || --h.n > 0) return;
      clearInterval(h.timer);
      st.held.delete(name);
      await pool().then((p) => p.query("DELETE FROM leases WHERE name = $1 AND holder = $2", [name, st.me])).catch((e) => down("leases", e));
    };
  };
  const ask = async () =>
    (await (await pool()).query(`INSERT INTO leases (name, holder, until) VALUES ($1, $2, now() + make_interval(secs => $3)) ON CONFLICT (name) DO UPDATE SET holder = EXCLUDED.holder, until = EXCLUDED.until WHERE leases.holder = EXCLUDED.holder OR leases.until < now() RETURNING 1`, [name, st.me, ms / 1000])).rows.length > 0;
  if (held) return held.n++, back();
  try {
    if (!(await ask())) return st.counts.leases.lost++, null;
  } catch (e) {
    return down("leases", e), null;
  }
  st.counts.leases.won++;
  const now = st.held.get(name);
  if (now) return now.n++, back();
  const timer = setInterval(() => void ask().then((ok) => ok || console.error(`db claims: the lease on ${name} was lost to another process`), (e) => down("leases", e)), ms / 3);
  timer.unref?.();
  st.held.set(name, { n: 1, timer });
  return back();
}
/** Do this work if no other process is on it. `undefined`: another one is. With the leases off, just does it. */
export async function alone<R>(name: string, fn: () => Promise<R>): Promise<R | undefined> {
  if (!claimsOn("leases")) return fn();
  const back = await lease(name);
  if (!back) return undefined;
  try {
    return await fn();
  } finally {
    await back();
  }
}
/** Start a job's check under its lease, and keep it while the run it started goes on (`running`). False: another process has it. */
export async function aloneWhile(name: string, start: () => Promise<boolean> | boolean, running: () => boolean, everyMs = 15_000): Promise<boolean> {
  if (!claimsOn("leases")) return start();
  const back = await lease(name);
  if (!back) return false;
  let out = false;
  try {
    out = await start();
  } finally {
    if (!running()) await back();
    else {
      const t = setInterval(() => {
        if (running()) return;
        clearInterval(t);
        void back();
      }, everyMs);
      t.unref?.();
    }
  }
  return out;
}
/** Tests: as a new process would be. */
export function forgetClaims(): void {
  for (const h of st.held.values()) clearInterval(h.timer);
  st.held.clear();
  st.ready = null;
  st.behind = 0;
  st.me = `test:${randomBytes(6).toString("hex")}`;
  Object.assign(st.counts, { money: zero(), codes: zero(), leases: zero(), limits: zero() });
}
