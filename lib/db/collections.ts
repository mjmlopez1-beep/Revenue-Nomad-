/**
 * How the state (one JSON document, lib/table.ts State) maps onto Postgres rows: the table each top-level key goes to,
 * the grain of its rows and each row's id, and the hashes the mirror diffs and checks by. lib/db/README.md has the
 * mapping as a table. Pure: no `pg` here.
 *
 *  - a dedicated table for each core collection, one row per record (a company, a seat, a fact, a ledger line...);
 *  - state_rows, one shared table (collection, id) for the long tail of smaller collections, at the same grain;
 *  - state_kv, one row per top-level key for singletons (flags, scan, billing...) and any key not listed here.
 *
 * Row ids: a record's key (values, profiles...); an array element's own `id` when it has one (companies, members...);
 * a string element is its own id ("=<value>"); anything else is named by its content ("~<hash>"). A repeated id in one
 * array takes "#2", "#3"... in order. Array order is not kept (readers sort by `at`); phase B decides where it matters.
 */
import { createHash } from "node:crypto";
import { feedOn } from "./env";

export type Kind = "array" | "record";
export interface Target {
  /** The top-level key of the state. */
  key: string;
  table: string;
  kind: Kind;
  /** In state_rows: rows carry the collection's name. */
  shared: boolean;
}

/** Dedicated tables: state key -> table, kind. */
const DEDICATED: [key: string, table: string, kind: Kind][] = [
  ["companies", "companies", "array"],
  ["engagements", "seats", "array"],
  ["contacts", "people", "array"],
  ["members", "members", "array"],
  ["values", "facts", "record"],
  ["unlocks", "unlocks", "record"],
  ["verifications", "verifications", "record"],
  ["ledger", "ledger", "array"],
  ["profiles", "profiles", "record"],
  ["follows", "follows", "record"],
  ["pipeline", "pipeline", "record"],
  ["moves", "moves", "record"],
  ["conversations", "conversations", "array"],
  ["signals", "signals", "array"],
];

/** Collections in the shared state_rows table, by kind. */
const SHARED_ARRAYS = [
  "namesHidden", "proves", "referralPaid", "reportLog", "fixLog", "held", "benchRates", "roleClaims", "seatClaims",
  "pendingSeats", "lockedViews", "firmReview", "starterPeople", "starterSeats", "seatInvites", "inviteJoins",
  "leaderDepartures", "leaderArrivals", "peopleSeen", "proposals", "documents", "messageReports", "signins", "signinWaits",
];
const SHARED_RECORDS = [
  "confirms", "ips", "fixes", "notMine", "shares", "firstOpen", "visitDays", "zones", "seen", "ownEmails", "emailHistory",
  "planOpens", "finds", "leaders", "leadersRemoved", "leaderReports", "found", "findMisses", "seatPrivate", "salesBuild",
  "teamBuild", "careerRoles", "siteFacts", "sells2", "news", "namesOffIds", "pe", "needReports", "sellers", "deptHeadcount", "headcount", "voice", "setupDrafts",
  "betaWaitlist", "testMarks", "memberSignatures", "myTemplates", "aiDrafts", "workflowAi", "aiUsage", "evidenceAi", "auditAi",
  "blocks", "tokens", "onceDone", "emailGrants", "messageAi", "seatAsk", "money",
  // Each member's bell, read by member (lib/data/questions.ts): rows of its own once the feed is on, else one state_kv row as in
  // phase A. Switching either way is fixed by the start's full sync.
  ...(feedOn() ? ["inbox"] : []),
];

export const KV_TABLE = "state_kv";
export const SHARED_TABLE = "state_rows";
/** The logical collection that holds every key-value row. */
export const KV = "(kv)";

export const TARGETS: Target[] = [
  ...DEDICATED.map(([key, table, kind]) => ({ key, table, kind, shared: false })),
  ...SHARED_ARRAYS.map((key) => ({ key, table: SHARED_TABLE, kind: "array" as const, shared: true })),
  ...SHARED_RECORDS.map((key) => ({ key, table: SHARED_TABLE, kind: "record" as const, shared: true })),
];
export const TARGET_BY_KEY = new Map(TARGETS.map((t) => [t.key, t]));
export const DEDICATED_TABLES = DEDICATED.map(([, table]) => table);

/* ---------- hashing ---------- */

export const sha = (text: string) => createHash("sha1").update(text).digest("base64url").slice(0, 20);

/** A row's hash, and its JSON when it was worked out just now (a cached hash has none). */
export interface RowVal {
  hash: string;
  json?: string;
  /** The value itself (its JSON is made again when a cached row must be written). */
  v: unknown;
}
/** Row hashes kept by object (a committed object is never changed in place, lib/cow.ts). */
export type HashCache = WeakMap<object, string>;

export function rowVal(v: unknown, cache: HashCache | null): RowVal | null {
  if (v !== null && typeof v === "object") {
    const hit = cache?.get(v);
    if (hit !== undefined) return { hash: hit, v };
    const json = JSON.stringify(v);
    if (json === undefined) return null;
    const hash = sha(json);
    cache?.set(v, hash);
    return { hash, json, v };
  }
  const json = JSON.stringify(v);
  if (json === undefined) return null;
  return { hash: sha(json), json, v };
}

/** jsonb holds neither NUL nor a lone surrogate: such a document is stored wrapped, as {"$json": "<the text>"}. */
export function storable(json: string): string {
  if (!/\\u0000|\\ud[89a-f]/i.test(json)) return json;
  return JSON.stringify({ $json: json, ...(feedOn() ? keysIn(json) : {}) });
}
/** With the feed on, the keys the generated columns read are kept beside the text, so a wrapped row is still found by its member and company. */
const ROW_KEYS = ["memberId", "by", "a", "b", "companyId", "engagementId", "at", "status", "source", "delta"];
function keysIn(json: string): Record<string, string | number> {
  const v = JSON.parse(json) as Record<string, unknown> | null;
  const out: Record<string, string | number> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const k of ROW_KEYS) {
    const x = v[k];
    if (typeof x === "number" || (typeof x === "string" && !/\\u0000|\\ud[89a-f]/i.test(JSON.stringify(x)))) out[k] = x;
  }
  return out;
}

/**
 * The rows of one value: id -> row. `tick` is awaited between pieces of a large collection so the thread is given back
 * (it decides itself whether any time has gone by).
 */
export async function rowsOf(kind: Kind, v: unknown, cache: HashCache | null, tick: () => Promise<void> | void): Promise<Map<string, RowVal> | null> {
  const out = new Map<string, RowVal>();
  if (kind === "record") {
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const o = v as Record<string, unknown>;
    let i = 0;
    for (const k of Object.keys(o)) {
      const r = rowVal(o[k], cache);
      if (r) out.set(k, r);
      if ((++i & 511) === 0) await tick();
    }
    return out;
  }
  if (!Array.isArray(v)) return null;
  for (let i = 0; i < v.length; i++) {
    const e = v[i];
    const r = rowVal(e === undefined ? null : e, cache)!;
    let id: string;
    if (e && typeof e === "object" && typeof (e as { id?: unknown }).id === "string") id = (e as { id: string }).id;
    else if (typeof e === "string" && e.length <= 200) id = `=${e}`;
    else id = `~${r.hash}`;
    if (out.has(id)) {
      let n = 2;
      while (out.has(`${id}#${n}`)) n++;
      id = `${id}#${n}`;
    }
    out.set(id, r);
    if ((i & 511) === 511) await tick();
  }
  return out;
}

/**
 * Every logical collection of a state: each mapped key, plus KV (the rows of state_kv: every key not mapped, and a
 * mapped key whose value is not the shape its table expects, stored whole so nothing is lost).
 */
export async function kvRows(state: Record<string, unknown>, mismatched: Set<string>, cache: HashCache | null): Promise<Map<string, RowVal>> {
  const out = new Map<string, RowVal>();
  for (const k of Object.keys(state)) {
    if (TARGET_BY_KEY.has(k) && !mismatched.has(k)) continue;
    const r = rowVal(state[k], cache);
    if (r) out.set(k, r);
  }
  return out;
}

/** The value a mapped key holds is the shape its table expects (absent counts: no rows). */
export function fits(t: Target, v: unknown): boolean {
  if (v === undefined) return true;
  return t.kind === "array" ? Array.isArray(v) : !!v && typeof v === "object" && !Array.isArray(v);
}

/* ---------- the order-independent set hash (the match check) ---------- */

/** One row's part of its collection's set hash: the first 64 bits of md5(id + " " + hash), signed, as Postgres reads them. */
export function rowMark(id: string, hash: string): bigint {
  return createHash("md5").update(`${id} ${hash}`).digest().readBigInt64BE(0);
}
/** XOR of rowMark over the rows: the same for the same rows in any order (ids are unique in a collection). */
export function setHash(rows: Iterable<[string, string]>): bigint {
  let x = 0n;
  for (const [id, hash] of rows) x ^= rowMark(id, hash);
  return x;
}
/** The SQL that gives the same set hash of a table's rows. */
export const SET_HASH_SQL = `coalesce(bit_xor(('x' || left(md5(id || ' ' || hash), 16))::bit(64)::bigint), 0)::text`;

/* ---------- the schema ---------- */

const COMMON = `id text NOT NULL, doc jsonb NOT NULL, hash text NOT NULL, doc_md5 text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()`;
/** The entity a fact, unlock or confirmation is about: the key up to its last dot (`${entityId}.${field}`). */
const ENTITY = `GENERATED ALWAYS AS (CASE WHEN strpos(id, '.') > 0 THEN left(id, length(id) - strpos(reverse(id), '.')) ELSE id END) STORED`;
const gen = (expr: string) => `text GENERATED ALWAYS AS (${expr}) STORED`;

/** Per dedicated table: the columns hot reads will filter on (generated from the document), and their indexes. */
const EXTRA: Record<string, { cols: string[]; idx: string[] }> = {
  companies: { cols: [`member_id ${gen(`doc->>'by'`)}`], idx: ["member_id"] },
  seats: { cols: [`company_id ${gen(`doc->>'companyId'`)}`, `member_id ${gen(`doc->>'by'`)}`], idx: ["company_id", "member_id"] },
  people: { cols: [`company_id ${gen(`doc->>'companyId'`)}`, `engagement_id ${gen(`doc->>'engagementId'`)}`], idx: ["company_id", "engagement_id"] },
  members: { cols: [`email ${gen(`lower(doc->>'email')`)}`], idx: ["email"] },
  facts: {
    cols: [
      `entity_id text ${ENTITY}`,
      `member_id ${gen(`doc->>'by'`)}`,
      // A company's website, as a bare domain (lower case, no scheme, www. or path), for lookups by domain.
      `domain ${gen(`CASE WHEN id LIKE '%.website' OR id LIKE '%.found' THEN lower(regexp_replace(doc->>'value', '^\\s*([a-z]+://)?(www\\.)?([^/?#\\s]+).*$', '\\3', 'i')) END`)}`,
    ],
    idx: ["entity_id", "member_id", "domain"],
  },
  unlocks: { cols: [`entity_id text ${ENTITY}`], idx: ["entity_id", "gin:doc"] },
  verifications: { cols: [`entity_id text ${ENTITY}`], idx: ["entity_id", "gin:doc"] },
  ledger: { cols: [`member_id ${gen(`doc->>'memberId'`)}`], idx: ["member_id"] },
  profiles: { cols: [], idx: [] },
  follows: { cols: [], idx: [] },
  pipeline: { cols: [], idx: [] },
  moves: { cols: [], idx: [] },
  conversations: { cols: [`member_a ${gen(`doc->>'a'`)}`, `member_b ${gen(`doc->>'b'`)}`], idx: ["member_a", "member_b"] },
  signals: { cols: [`member_id ${gen(`doc->>'memberId'`)}`], idx: ["member_id"] },
};

/** Migration 1: every table and index of phase A. Idempotent (IF NOT EXISTS). */
export function schemaV1(): string[] {
  const out: string[] = [];
  for (const table of DEDICATED_TABLES) {
    const x = EXTRA[table];
    out.push(`CREATE TABLE IF NOT EXISTS ${table} (${[COMMON, ...x.cols].join(", ")}, PRIMARY KEY (id))`);
    for (const c of x.idx) {
      if (c.startsWith("gin:")) out.push(`CREATE INDEX IF NOT EXISTS ${table}_${c.slice(4)}_gin ON ${table} USING gin (${c.slice(4)} jsonb_path_ops)`);
      else out.push(`CREATE INDEX IF NOT EXISTS ${table}_${c}_idx ON ${table} (${c}) WHERE ${c} IS NOT NULL`);
    }
  }
  out.push(
    `CREATE TABLE IF NOT EXISTS ${SHARED_TABLE} (collection text NOT NULL, ${COMMON}, member_id ${gen(`coalesce(doc->>'memberId', doc->>'by')`)}, company_id ${gen(`doc->>'companyId'`)}, PRIMARY KEY (collection, id))`,
    `CREATE INDEX IF NOT EXISTS ${SHARED_TABLE}_member_idx ON ${SHARED_TABLE} (collection, member_id) WHERE member_id IS NOT NULL`,
    `CREATE INDEX IF NOT EXISTS ${SHARED_TABLE}_company_idx ON ${SHARED_TABLE} (collection, company_id) WHERE company_id IS NOT NULL`,
    `CREATE TABLE IF NOT EXISTS ${KV_TABLE} (${COMMON}, PRIMARY KEY (id))`,
    `CREATE TABLE IF NOT EXISTS mirror_meta (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`,
  );
  return out;
}

/**
 * Migration 3, for reads (lib/data/questions.ts): a credit line's amount beside its member, so a balance is read from the
 * index alone; an unlock's index with no list of rows still to be filed (read from end to end at each search, it made the
 * planner read the whole table instead after a backfill); what a start's full sync takes away or writes over
 * (replaced_rows: after a lost or older volume the state is empty or behind, and making Postgres match it would erase the
 * only newer copy there is); and documents wrapped before their keys were kept beside them are marked to be written again (a start's
 * compare sees the hash).
 */
export function schemaReads(): string[] {
  return [
    `ALTER TABLE ledger ADD COLUMN IF NOT EXISTS delta numeric GENERATED ALWAYS AS (CASE WHEN jsonb_typeof(doc->'delta') = 'number' THEN (doc->>'delta')::numeric END) STORED`,
    `CREATE INDEX IF NOT EXISTS ledger_balance_idx ON ledger (member_id) INCLUDE (delta) WHERE member_id IS NOT NULL`,
    ...["unlocks", "verifications"].flatMap((t) => [`ALTER INDEX ${t}_doc_gin SET (fastupdate = off)`, `SELECT gin_clean_pending_list('${t}_doc_gin')`]),
    ...replacedSchema(),
    ...["companies", "seats", "people", "facts", "ledger", "conversations"].map((t) => `UPDATE ${t} SET hash = '' WHERE doc ? '$json' AND NOT doc ?| array['a', 'by', 'memberId']`),
  ];
}

/** What a start or a confirmed loss takes away, as it was (lib/db/mirror.ts keepReplaced). */
export function replacedSchema(): string[] {
  return [
    `CREATE TABLE IF NOT EXISTS replaced_rows (seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, version bigint NOT NULL, collection text NOT NULL, id text NOT NULL, doc jsonb NOT NULL, at timestamptz NOT NULL DEFAULT now())`,
    `CREATE INDEX IF NOT EXISTS replaced_rows_at_idx ON replaced_rows (at)`,
    `ALTER TABLE replaced_rows ADD COLUMN IF NOT EXISTS body text`,
    `ALTER TABLE replaced_rows ADD COLUMN IF NOT EXISTS pos double precision`,
  ];
}
