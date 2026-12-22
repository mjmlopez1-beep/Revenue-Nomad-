/**
 * What the read models hold, and when a stored answer may be used (lib/views/README.md).
 *
 * A stored answer is always an INPUT of the page, never the page: internal company ids, signals and their lines, before
 * any plan, unlock, name or opt-out is applied. The web process applies those on every request from the state as it is
 * now (lib/radar radarView: crystalNames, identityHidden, memberByToken), exactly as it does to rows it worked out
 * itself. So no stored answer can carry a permission, and none can outlive one.
 *
 * On top of that, an answer is not used at all (`unusable`, the live path answers) when:
 *   line     it is of another line of history (a restore), or claims to be newer than the state
 *   closing  an account closed or reopened since (State.closures), or an admin removed something (forgets, names)
 *   own      the member changed something themselves that it reads: their own change always shows at once
 *   renamed  a company in it has another name or website now: its lines were cleaned of the old one
 *   old      it was built longer ago than RN_VIEWS_MAX_AGE_MS
 * and it is `stale` (served while a rebuild is queued) when only the shared table, the clock or a delivery moved.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { crystalInputs, crystalModel, warmCrystalModel, type CrystalVariant, type DayRows, type IcpOut } from "../radar";
import { tableInternals as T, type Member, type Seed, type State } from "../table";
import { WARM_BLIND } from "../paths/ways";
import type { RadarSentRow } from "../radar/types";
import { viewsTiming } from "./env";
import type { StoredModel } from "./store";
import { changedSince, ownWriteSince, versionOf } from "./version";

/** Up by one when a stored document's shape or meaning changes. */
const FORMAT = 1;

export const CRYSTAL_KINDS = ["crystal.range", "crystal.latest"] as const;
export type CrystalKind = (typeof CRYSTAL_KINDS)[number];
/** What is asked of the builder: one ask builds both of a member's Crystal Ball lists. */
export const CRYSTAL = "crystal";
export const WATCH = "watch";
/** The kinds the watch and the workflows read (lib/notify/events.ts). */
export const WATCHED: ReadonlySet<string> = new Set(["role", "adjacent", "seat", "arrival", "funding"]);
export const kindOf = (v: CrystalVariant): CrystalKind => `crystal.${v}`;

const sha = (x: string) => createHash("sha256").update(x).digest("base64url").slice(0, 16);
let build = "";
function buildId(): string {
  if (build) return build;
  const file = path.join(process.cwd(), ".next", "BUILD_ID");
  return (build = process.env.RAILWAY_GIT_COMMIT_SHA || (existsSync(file) ? readFileSync(file, "utf8").trim() : "") || "dev");
}
/** Switches that never change what an answer says, or differ between the two processes. */
const APART = /^RN_(ROLE|WORKER|WEB_|VIEWS|DB_|DATA_DIR|SERVER_CMD|LOOP|SLOW|STRETCH|SCHEDULER|PUBLIC_URL)|SECRET|KEY|TOKEN|PASS/;
/**
 * Which code, switches and member seed an answer was built with. Part of its key: another build's answers are neither
 * read nor written over, so a deploy (or going back) never serves an answer the running code would not have made.
 */
export function schemaOf(seed: Seed): string {
  const hit = schemas.get(seed);
  if (hit && Date.now() - hit.at < 5_000) return hit.v;
  const env = Object.keys(process.env).filter((k) => /^RN_/.test(k) && !APART.test(k)).sort().map((k) => `${k}=${process.env[k]}`);
  const sd = seed as Seed & { builtAt?: string };
  const v = `${FORMAT}:${sha(JSON.stringify([buildId(), env, sd.builtAt ?? "", seed.companies.length, seed.engagements.length, seed.members.length, T.pubId("read-model")]))}`;
  schemas.set(seed, { v, at: Date.now() });
  return v;
}
const schemas = new WeakMap<Seed, { v: string; at: number }>();

/** The member's own parts, read through `ownOf` below, never as "the shared table changed". */
const OWN_PARTS: ReadonlySet<string> = new Set(["profiles", "pipeline", "paths", "network", "radar", "evidence"]);
/** Parts Crystal Ball's days never read (scripts/test-read-models.mts reads what they read and fails when one of these is). */
export const CRYSTAL_BLIND: ReadonlySet<string> = new Set([
  ...WARM_BLIND, "rev", "unlocks", "verifications", "confirms", "planOpens", "billing", "seen", "flags", "finds", "conversations", "connector",
  "benchRates", "voice", "schedule", "proposals", "documents", "peers", "grow", "pods", "keepsakes", "actnow", "sentLinks", "routes", "routeStats",
  "emailHistory", "caseShare", "shares", "betaWaitlist", "close", "reputation", "rnlink", "repSync", "auditAi",
]);
/** A change here ends every stored answer at once. */
const CLOSING: ReadonlySet<string> = new Set(["closures", "forgets", "blocks", "companyMerges"]);
const shared = (part: string) => !CRYSTAL_BLIND.has(part) && !OWN_PARTS.has(part);
const closing = (part: string) => CLOSING.has(part);
/** The member's own writes: everything the days read but the parts whose own values are compared as they are (ownOf). */
const ownRead = shared;

/* ---------- a member's own inputs ---------- */
const hashed = new WeakMap<object, string>();
const hashOf = (x: unknown): string => {
  if (x === null || typeof x !== "object") return sha(JSON.stringify(x) ?? "");
  let h = hashed.get(x);
  if (h === undefined) hashed.set(x, (h = sha(JSON.stringify(x))));
  return h;
};
const plain = (_k: string, v: unknown) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v);

export interface OwnInputs {
  p: DayRows["p"];
  /** The profile, the connections file and the Google network the days read, hashed. */
  own: string;
  /** What was delivered to the member (their kept days), hashed. */
  days: string;
}
export function ownOf(seed: Seed, s: State, m: Member): OwnInputs {
  const { p, days } = crystalInputs(seed, s, m);
  const { clients: _clients, ...rest } = p; // eslint-disable-line @typescript-eslint/no-unused-vars
  const st = s as State & { paths?: Record<string, unknown>; network?: Record<string, unknown> };
  return {
    p,
    own: sha(JSON.stringify([rest, s.profiles[m.id]?.icpAt ?? null, hashOf(st.paths?.[m.id] ?? null), hashOf(st.network?.[m.id] ?? null)], plain)),
    days: hashOf(days),
  };
}
/** A company's name and website now, as its lines were cleaned of them. */
function nameHash(seed: Seed, s: State, id: string): string | null {
  let per = nameHashAt.get(s);
  if (!per) nameHashAt.set(s, (per = new Map()));
  let h = per.get(id);
  if (h === undefined) per.set(id, (h = nameHashNow(seed, s, id)));
  return h;
}
/** Kept for the state (every member's answer names much the same companies). */
const nameHashAt = new WeakMap<State, Map<string, string | null>>();
function nameHashNow(seed: Seed, s: State, id: string): string | null {
  const node = T.graph(seed, s).companies.get(id);
  if (!node) return null;
  const text = `${node.name}\u0000${T.live(node, s, "website") ?? ""}`;
  let h = nameHashes.get(text);
  if (h === undefined) {
    if (nameHashes.size > 50_000) nameHashes.clear();
    nameHashes.set(text, (h = sha(text).slice(0, 8)));
  }
  return h;
}
const nameHashes = new Map<string, string>();

/* ---------- Crystal Ball's days ---------- */
export interface CrystalDoc {
  /** The UTC day it was built on. */
  today: string;
  ready: boolean;
  days: [string, RadarSentRow[]][];
  /** The functions suggested as coming before theirs (RadarProfile.before), when the member named none. */
  before: string[];
  /** "Why not": companies outside the ideal client (lib/radar outRows). */
  icp: IcpOut[];
  /** The member's own companies when it was built, and their kept days' hash. */
  clients: string[];
  kept: string;
  /** Each listed company's name and website, hashed. */
  names: Record<string, string>;
}
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export { warmCrystalModel };

/** Both of a member's lists, built. Runs in the worker, after warmCrystalModel on the same state and moment. */
export async function buildCrystal(seed: Seed, s: State, m: Member, nowMs: number, breathe: () => Promise<void>): Promise<StoredModel<CrystalDoc>[]> {
  const version = versionOf(s);
  if (!version) throw new Error("the state has no version yet");
  const me = ownOf(seed, s, m);
  const out: StoredModel<CrystalDoc>[] = [];
  for (const v of ["range", "latest"] as const) {
    const t0 = performance.now();
    const d = crystalModel(seed, s, m, v, nowMs);
    const names: Record<string, string> = {};
    for (const id of new Set([...[...d.byDay.values()].flat().map((x) => x.c), ...d.icpOut.map((x) => x.c)])) {
      const h = nameHash(seed, s, id);
      if (h) names[id] = h;
    }
    const doc: CrystalDoc = { today: dayOf(nowMs), ready: d.ready, days: [...d.byDay], before: d.p.before, icp: d.icpOut, clients: [...(d.p.clients ?? [])], kept: me.days, names };
    out.push({ memberId: m.id, kind: kindOf(v), version, own: me.own, forMs: nowMs, buildMs: performance.now() - t0, doc });
    await breathe();
  }
  return out;
}

export type Unusable = "missing" | "line" | "closing" | "own" | "renamed" | "old";
export type Verdict = { use: "fresh" | "stale"; rows: DayRows; ageMs: number } | { use: "no"; why: Unusable };

/** Whether the builder should work this answer out again, and why: the same rules, without the document. */
export function needsBuild(s: State, o: { line: number; n: number; forMs: number; own: string }, own: string | null, memberId: string, nowMs: number): "no" | "soon" | "now" {
  const at = versionOf(s);
  if (!at || o.line > at.line || (o.line === at.line && o.n > at.n)) return "no";
  if (o.line < at.line || changedSince(s, o.n, closing) || ownWriteSince(s, memberId, o.n, ownRead) || (own !== null && own !== o.own)) return "now";
  if (dayOf(o.forMs) !== dayOf(nowMs)) return "now";
  if (nowMs - o.forMs > viewsTiming().freshMs * 0.8 || changedSince(s, o.n, shared)) return "soon";
  return "no";
}

/**
 * The stored days as the app reads them now, or why they can't be used. `newest`: the state served now, when the request
 * began on an earlier one: an answer built from a commit in between is no older than the request asks for.
 */
export function judgeCrystal(seed: Seed, s: State, m: Member, model: StoredModel<CrystalDoc> | null, wanted: string[], nowMs: number, me: OwnInputs = ownOf(seed, s, m), newest: State = s): Verdict {
  if (!model) return { use: "no", why: "missing" };
  const at = versionOf(s);
  const v = model.version;
  const top = newest === s ? at : versionOf(newest);
  if (!at || !top || v.line !== at.line || v.line !== top.line || v.n > top.n) return { use: "no", why: "line" };
  if (changedSince(s, v.n, closing)) return { use: "no", why: "closing" };
  if (ownWriteSince(s, m.id, v.n, ownRead) || me.own !== model.own) return { use: "no", why: "own" };
  const doc = model.doc;
  const clients = me.p.clients ?? new Set<string>();
  // A client since (a won deal, a seat of theirs) is taken out below; one that is a client no more could be missing.
  if (doc.clients.some((c) => !clients.has(c))) return { use: "no", why: "own" };
  const t = viewsTiming();
  const ageMs = Math.max(0, nowMs - model.forMs);
  if (ageMs > t.maxAgeMs) return { use: "no", why: "old" };
  const on = new Map<string, boolean>();
  for (const id in doc.names) {
    const h = nameHash(seed, s, id);
    if (h !== null && h !== doc.names[id]) return { use: "no", why: "renamed" };
    on.set(id, h !== null && !clients.has(id));
  }
  const byDay = new Map(doc.days);
  const rows: DayRows = {
    p: me.p.beforeFromMember ? me.p : { ...me.p, before: doc.before },
    ready: doc.ready,
    byDay: new Map(doc.ready ? wanted.map((d) => [d, (byDay.get(d) ?? []).filter((x) => on.get(x.c))]) : []),
    raw: [],
    icpOut: doc.icp.filter((x) => on.get(x.c)),
  };
  const stale = ageMs > t.freshMs || doc.today !== dayOf(nowMs) || doc.kept !== me.days || changedSince(s, v.n, shared);
  return { use: stale ? "stale" : "fresh", rows, ageMs };
}
