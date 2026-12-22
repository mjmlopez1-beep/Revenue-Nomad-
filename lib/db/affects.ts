/**
 * What a change touched, for the change feed (lib/db/feed.ts): per logical collection, the ids of the rows written and
 * removed and the members whose own records those are. Pure: no `pg` here.
 *
 * `members` answers "whose own records changed": the member a row is kept under, the member it names (memberId, by, a
 * conversation's two sides), and for an unlock or a confirmation only the members added or taken away. It is null when a
 * row does not say (a singleton such as `scan`): a reader then takes it that any member may be affected. It does not say
 * who can see a change: a fact on a company changes that company for everyone who sees it, so a reader of companies goes
 * by the ids (a fact, unlock or confirmation is `<company, seat or person id>.<field>`).
 */
import type { Change } from "./mirror";

/** One collection's part of a version. */
/** Singletons that move with every commit and say nothing of it. */
export const COUNTERS: ReadonlySet<string> = new Set(["writes", "rev"]);

export interface Touched {
  collection: string;
  /** Rows written (new or changed). Null with `whole`. */
  ids: string[] | null;
  /** Rows removed. */
  deleted: string[] | null;
  /** Members whose own records changed; null: not known, take it as any. */
  members: string[] | null;
  /** Too many to name, or not known: anything in the collection may have changed. */
  whole: boolean;
}
/** The collection name that stands for every collection: written when what changed is not known (a gap in the feed). */
export const EVERYTHING = "*";
/** Past this many rows a collection's part says `whole` instead of naming them. */
export const NAMED_ROWS = 2000;

/** Collections whose rows are kept under a member's id. */
const BY_MEMBER = new Set([
  "profiles", "follows", "pipeline", "moves", "ips", "notMine", "firstOpen", "visitDays", "seen", "planOpens", "finds",
  "found", "findMisses", "voice", "setupDrafts", "betaWaitlist", "testMarks", "memberSignatures", "myTemplates",
  "aiDrafts", "aiUsage", "evidenceAi", "auditAi", "blocks", "tokens", "messageAi", "inbox",
]);
/** Collections whose row is a list of member ids. */
const MEMBER_LISTS = new Set(["unlocks", "verifications"]);
/**
 * Singletons (state_kv rows) that hold a record by member: at the top (""), or under one key. `quiet`: other keys that
 * change with it and hold nothing a member's page reads on its own (counts, handled event ids, when a run last ended).
 */
const KV_MEMBERS: Record<string, { under: string; quiet?: string[] }> = {
  billing: { under: "members", quiet: ["events", "payments", "ended"] },
  integrations: { under: "members", quiet: ["stats", "origin"] },
  radar: { under: "members", quiet: ["stats", "lastRunAt", "lastRunDay", "instantAt"] },
  digest: { under: "members", quiet: ["lastSentAt", "sent"] },
  network: { under: "" }, paths: { under: "" }, companyNotes: { under: "" }, personDrafts: { under: "" }, p3lib: { under: "" }, closures: { under: "" },
  alertLog: { under: "" }, alertPrefs: { under: "" }, reputation: { under: "" }, rnlink: { under: "" },
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string" && v !== "";
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const changedKeys = (a: Obj, b: Obj): string[] => {
  const out: string[] = [];
  for (const k of Object.keys(b)) if (!same(a[k], b[k])) out.push(k);
  for (const k of Object.keys(a)) if (!(k in b)) out.push(k);
  return out;
};

/** The members a changed row belongs to, `was` and `now` its value before and after (undefined: no row). Null: not known. */
export function membersOf(name: string, kv: boolean, id: string, was: unknown, now: unknown): string[] | null {
  if (kv) {
    const k = KV_MEMBERS[id];
    if (!k || (was !== undefined && !isObj(was)) || (now !== undefined && !isObj(now))) return null;
    const a = (was ?? {}) as Obj;
    const b = (now ?? {}) as Obj;
    if (!k.under) return changedKeys(a, b);
    const other = changedKeys(a, b).filter((x) => x !== k.under && !k.quiet?.includes(x));
    const am = a[k.under] ?? {};
    const bm = b[k.under] ?? {};
    return other.length || !isObj(am) || !isObj(bm) ? null : changedKeys(am, bm);
  }
  if (MEMBER_LISTS.has(name)) {
    const a = new Set(Array.isArray(was) ? (was as unknown[]) : []);
    const b = new Set(Array.isArray(now) ? (now as unknown[]) : []);
    return [...a, ...b].filter((m): m is string => str(m) && a.has(m) !== b.has(m));
  }
  if (name === "members") return [id];
  if (BY_MEMBER.has(name)) return [id];
  const out: string[] = [];
  let said = false;
  for (const v of [was, now]) {
    if (typeof v === "string") {
      // A list of ids (namesHidden, referralPaid).
      if (name === "namesHidden" || name === "referralPaid") {
        out.push(v);
        said = true;
      }
      continue;
    }
    if (!isObj(v)) continue;
    for (const k of name === "conversations" ? ["a", "b"] : ["memberId", "by", "invitee"]) {
      if (!str(v[k])) continue;
      out.push(v[k]);
      said = true;
    }
  }
  return said ? out : null;
}

/** A change to one collection as the feed names it. `was` finds a row's value before. */
export function touchedOf(ch: Change, name: string, kv: boolean, was: (id: string) => unknown, now: (id: string) => unknown): Touched {
  if (ch.upserts.length + ch.deletes.length > NAMED_ROWS) return { collection: name, ids: null, deleted: null, members: null, whole: true };
  const members = new Set<string>();
  let known = true;
  // `writes` says where the file stands (lib/db/writes.ts) and `rev` which commit it is (lib/views/version.ts): they move with every change and are nobody's.
  const ids = ch.upserts.map((u) => u[0]).filter((id) => !(kv && COUNTERS.has(id)));
  for (const id of ids.concat(ch.deletes)) {
    const m = membersOf(name, kv, id, was(id), now(id));
    if (!m) known = false;
    else for (const x of m) members.add(x);
  }
  return { collection: name, ids, deleted: ch.deletes, members: known ? [...members] : null, whole: false };
}

/**
 * Migration 2. `mirror_version`: one row, the version Postgres holds whole (`syncing` while a full resync writes in
 * parts, when it holds none). `commits`: one row a version, with the version before it. `changes`: what changed at each.
 */
export function feedSchema(): string[] {
  return [
    `CREATE TABLE IF NOT EXISTS mirror_version (id int PRIMARY KEY CHECK (id = 1), version bigint NOT NULL, syncing boolean NOT NULL DEFAULT false, horizon bigint NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS commits (version bigint PRIMARY KEY, prev bigint NOT NULL, kind text NOT NULL, at timestamptz NOT NULL DEFAULT now())`,
    `CREATE INDEX IF NOT EXISTS commits_at_idx ON commits (at)`,
    `CREATE TABLE IF NOT EXISTS changes (seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, version bigint NOT NULL, collection text NOT NULL, whole boolean NOT NULL DEFAULT false, ids text[], deleted text[], members text[])`,
    `CREATE INDEX IF NOT EXISTS changes_version_idx ON changes (version)`,
  ];
}
