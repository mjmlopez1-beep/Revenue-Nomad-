/**
 * The questions a screen asks of the state, each answered two ways that must agree: from memory (what the code reads
 * today) and from Postgres (one statement on indexes, lib/db/README.md "Reads"). lib/data/ask.ts picks which.
 *
 * Every question is asked by a member and is scoped to them in the query itself: the member's id is part of each WHERE,
 * and a company's facts come without a value unless the query finds the member may read it. A caller that forgets a check
 * gets less, never another member's rows.
 *
 * Neither answer keeps the order of an array in the state (rows have none in Postgres): both sort by id.
 */
import type { FieldValue, State } from "../table";
import { STARTER_CREDITS, tableInternals as T } from "../table";
import type { PipelineLog } from "../pipeline";
import type { InboxEntry } from "../inbox";
import type { StoredConversation } from "../messageState";
import type { QuestionName } from "./mode";

type Profile = State["profiles"][string];

export interface CompanyFact {
  /** `<company, seat or person id>.<field>`. */
  id: string;
  at: string;
  status: FieldValue["status"];
  /** The member added it. */
  mine: boolean;
  /** Members who confirmed it, and whether this one did. */
  confirms: number;
  confirmed: boolean;
  /** Only when they may read it: they added it, they unlocked it, or their plan opens it (`plan`). Absent: locked. */
  value?: string;
}
export interface CompanyRecord {
  /** What the state adds to the company: null when the company itself is not a member-added one (the seed holds it). */
  company: { id: string; at: string; mine: boolean } | null;
  seats: { id: string; at: string; mine: boolean; source?: string }[];
  people: { id: string; at: string; mine: boolean; engagementId: string | null }[];
  facts: CompanyFact[];
}
export interface Asked {
  credits: { args: { memberId: string }; answer: { balance: number; lines: number } };
  follows: { args: { memberId: string }; answer: string[] };
  profile: { args: { memberId: string }; answer: Profile | null };
  pipeline: { args: { memberId: string }; answer: PipelineLog | null };
  notifications: { args: { memberId: string }; answer: InboxEntry[] };
  conversations: { args: { memberId: string }; answer: StoredConversation[] };
  /** The facts the member unlocked, by key, sorted. */
  unlocks: { args: { memberId: string }; answer: string[] };
  company: {
    args: {
      memberId: string;
      companyId: string;
      /** Seats and people of this company the read-only seed holds: facts members added about them are in the state. */
      seedSeats?: string[];
      seedPeople?: string[];
      /** The member's plan opens the company (accessOf): company and seat facts read, all but who held a seat and their role. */
      plan?: boolean;
    };
    answer: CompanyRecord;
  };
}
export interface Question<K extends QuestionName> {
  name: K;
  memory(s: State, a: Asked[K]["args"]): Asked[K]["answer"];
  /** One SQL expression that gives the answer as JSON; lib/data/postgres.ts wraps it with the version it was read at. */
  sql: string;
  params(a: Asked[K]["args"]): unknown[];
  /** The JSON as the answer. */
  read(json: unknown, a: Asked[K]["args"]): Asked[K]["answer"];
  /** The ids in an answer, for the comparison's counts. */
  ids(x: Asked[K]["answer"]): string[];
}

/** jsonb cannot hold a NUL or half a character: such a document is kept as {"$json": "<text>"} (lib/db/collections.ts storable). */
const whole = <T,>(x: unknown): T | null => {
  if (x === null || x === undefined) return null;
  const j = (x as { $json?: unknown }).$json;
  return (typeof j === "string" ? JSON.parse(j) : x) as T;
};
const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/* An array or record of the state, indexed once while it stays the same object (a committed object never changes, lib/cow.ts). */
const kept = new WeakMap<object, Map<string, unknown>>();
function indexed<T>(of: object, key: string, make: () => T): T {
  let m = kept.get(of);
  if (!m) kept.set(of, (m = new Map()));
  let x = m.get(key) as T | undefined;
  if (x === undefined) m.set(key, (x = make()));
  return x;
}
function group<T>(xs: readonly T[], keyOf: (x: T) => string | null | undefined): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const x of xs) {
    const k = keyOf(x);
    if (!k) continue;
    const l = out.get(k);
    if (l) l.push(x);
    else out.set(k, [x]);
  }
  return out;
}
const entityOf = (key: string) => (key.includes(".") ? key.slice(0, key.lastIndexOf(".")) : key);

/** Never opened by a plan alone: who held a seat and their role follow that person's own choice (lib/table.ts planSees). */
const HOLDER_FIELDS = ["operator", "role"];

/** A record kept under the member's id: one row by primary key. */
const own = <K extends "follows" | "profile" | "pipeline" | "notifications">(name: K, table: string, get: (s: State, id: string) => Asked[K]["answer"] | undefined, none: Asked[K]["answer"], ids: (x: Asked[K]["answer"]) => string[]): Question<K> => ({
  name,
  memory: (s, a) => get(s, a.memberId) ?? none,
  sql: `(SELECT doc FROM ${table} WHERE ${table === "state_rows" ? `collection = 'inbox' AND ` : ""}id = $1)::json`,
  params: (a) => [a.memberId],
  read: (j) => whole<NonNullable<Asked[K]["answer"]>>(j) ?? none,
  ids,
});

export const QUESTIONS: { [K in QuestionName]: Question<K> } = {
  credits: {
    name: "credits",
    memory(s, a) {
      const mine = indexed(s.ledger, "member", () => {
        const m = new Map<string, { sum: number; lines: number }>();
        for (const l of s.ledger) {
          const x = m.get(l.memberId);
          if (x) {
            x.sum += l.delta;
            x.lines++;
          } else m.set(l.memberId, { sum: l.delta, lines: 1 });
        }
        return m;
      }).get(a.memberId);
      return { balance: STARTER_CREDITS + (mine?.sum ?? 0), lines: mine?.lines ?? 0 };
    },
    sql: `(SELECT json_build_object('sum', coalesce(sum(delta), 0), 'lines', count(*)) FROM ledger WHERE member_id = $1)`,
    params: (a) => [a.memberId],
    read: (j) => {
      const x = j as { sum: number | string; lines: number };
      return { balance: STARTER_CREDITS + Number(x.sum), lines: Number(x.lines) };
    },
    ids: () => [],
  },
  follows: own("follows", "follows", (s, id) => s.follows?.[id], [], (x) => x),
  profile: own("profile", "profiles", (s, id) => s.profiles?.[id], null, () => []),
  pipeline: own("pipeline", "pipeline", (s, id) => s.pipeline?.[id], null, (x) => (x?.entries ?? []).map((e) => e.id)),
  notifications: own("notifications", "state_rows", (s, id) => s.inbox?.[id], [], (x) => x.map((e) => String((e as { id?: unknown }).id ?? ""))),
  conversations: {
    name: "conversations",
    memory: (s, a) => (s.conversations ?? []).filter((c) => c.a === a.memberId || c.b === a.memberId).sort(byId),
    sql: `(SELECT coalesce(json_agg(doc), '[]') FROM conversations WHERE member_a = $1 OR member_b = $1)`,
    params: (a) => [a.memberId],
    read: (j) => (j as unknown[]).map((x) => whole<StoredConversation>(x)!).sort(byId),
    ids: (x) => x.map((c) => c.id),
  },
  unlocks: {
    name: "unlocks",
    memory: (s, a) =>
      indexed(s.unlocks, "member", () => {
        const m = new Map<string, string[]>();
        for (const k of Object.keys(s.unlocks)) for (const id of new Set(s.unlocks[k])) (m.get(id) ?? m.set(id, []).get(id)!).push(k);
        for (const l of m.values()) l.sort();
        return m;
      }).get(a.memberId) ?? [],
    sql: `(SELECT coalesce(json_agg(id), '[]') FROM unlocks WHERE doc @> jsonb_build_array($1::text))`,
    params: (a) => [a.memberId],
    read: (j) => (j as string[]).sort(),
    ids: (x) => x,
  },
  company: {
    name: "company",
    memory(s, a) {
      const { memberId: me, companyId, plan = false } = a;
      const c = indexed(s.companies, "id", () => new Map(s.companies.map((x) => [x.id, x]))).get(companyId);
      const seats = indexed(s.engagements, "company", () => group(s.engagements, (e) => e.companyId)).get(companyId) ?? [];
      const theirSeats = new Set([...seats.map((e) => e.id), ...(a.seedSeats ?? [])]);
      const people = new Map((indexed(s.contacts, "company", () => group(s.contacts, (p) => p.companyId)).get(companyId) ?? []).map((p) => [p.id, p]));
      const bySeat = indexed(s.contacts, "seat", () => group(s.contacts, (p) => p.engagementId));
      for (const id of theirSeats) for (const p of bySeat.get(id) ?? []) people.set(p.id, p);
      const facts = indexed(s.values, "entity", () => group(Object.keys(s.values), entityOf));
      const opened = new Set([companyId, ...theirSeats]);
      const out: CompanyFact[] = [];
      for (const id of new Set([companyId, ...theirSeats, ...people.keys(), ...(a.seedPeople ?? [])]))
        for (const k of facts.get(id) ?? []) {
          const v = s.values[k];
          const mine = v.by === me;
          if (v.status !== "live" && !mine) continue;
          const conf = s.verifications[k] ?? [];
          const open = mine || T.openedDetail(s, k, me, k.slice(k.lastIndexOf(".") + 1), v.value) || (plan && opened.has(id) && !HOLDER_FIELDS.includes(k.slice(k.lastIndexOf(".") + 1)));
          out.push({ id: k, at: v.at, status: v.status, mine, confirms: conf.length, confirmed: conf.includes(me), ...(open ? { value: v.value } : {}) });
        }
      return {
        company: c ? { id: c.id, at: c.at, mine: c.by === me } : null,
        seats: seats.map((e) => ({ id: e.id, at: e.at, mine: e.by === me, ...(e.source ? { source: e.source } : {}) })).sort(byId),
        people: [...people.values()].map((p) => ({ id: p.id, at: p.at, mine: p.by === me, engagementId: p.engagementId ?? null })).sort(byId),
        facts: out.sort(byId),
      };
    },
    // Each step hands the next a plain array of ids, so every table is read by an index whatever the planner guesses.
    // $1 member, $2 company, $3 the seed's seats, $4 the plan opens it, $5 the fields a plan never opens, $6 the seed's people.
    sql: `(WITH st AS MATERIALIZED (SELECT id, doc FROM seats WHERE company_id = $2::text),
        seat_ids AS MATERIALIZED (SELECT array(SELECT id FROM st) || $3::text[] AS ids),
        pp AS MATERIALIZED (
          SELECT id, doc FROM people WHERE company_id = $2::text
          UNION
          SELECT id, doc FROM people WHERE engagement_id = ANY ((SELECT ids FROM seat_ids)::text[])),
        ff AS MATERIALIZED (
          SELECT f.id, f.entity_id, f.doc, coalesce(f.doc->>'by' = $1::text, false) AS mine FROM facts f
          WHERE f.entity_id = ANY ((SELECT array[$2::text] || ids || array(SELECT id FROM pp) || $6::text[] FROM seat_ids)::text[]))
      SELECT json_build_object(
        'company', (SELECT json_build_object('id', id, 'at', doc->>'at', 'mine', coalesce(doc->>'by' = $1::text, false)) FROM companies WHERE id = $2::text),
        'seats', (SELECT coalesce(json_agg(json_build_object('id', id, 'at', doc->>'at', 'mine', coalesce(doc->>'by' = $1::text, false), 'source', doc->>'source')), '[]') FROM st),
        'people', (SELECT coalesce(json_agg(json_build_object('id', id, 'at', doc->>'at', 'mine', coalesce(doc->>'by' = $1::text, false), 'engagementId', doc->>'engagementId')), '[]') FROM pp),
        'facts', (SELECT coalesce(json_agg(json_build_object('id', ff.id, 'at', ff.doc->>'at', 'status', ff.doc->>'status', 'mine', ff.mine,
            'confirms', coalesce(jsonb_array_length(v.doc), 0), 'confirmed', coalesce(v.doc ? $1::text, false),
            'value', CASE WHEN x.open THEN ff.doc->>'value' END, 'whole', CASE WHEN x.open THEN ff.doc->>'$json' END)), '[]')
          FROM ff LEFT JOIN unlocks u ON u.id = ff.id LEFT JOIN verifications v ON v.id = ff.id,
            LATERAL (SELECT ff.mine OR coalesce(u.doc ? $1::text, false)
              OR ($4::boolean AND ff.entity_id = ANY ((SELECT array[$2::text] || ids FROM seat_ids)::text[]) AND reverse(split_part(reverse(ff.id), '.', 1)) <> ALL ($5::text[])) AS open) x
          WHERE ff.doc->>'status' = 'live' OR ff.mine)))`,
    params: (a) => [a.memberId, a.companyId, a.seedSeats ?? [], a.plan === true, HOLDER_FIELDS, a.seedPeople ?? []],
    read(j) {
      const x = j as { company: CompanyRecord["company"]; seats: (CompanyRecord["seats"][number] & { source: string | null })[]; people: CompanyRecord["people"]; facts: (CompanyFact & { value: string | null; whole: string | null })[] };
      return {
        company: x.company,
        seats: x.seats.map(({ source, ...e }) => ({ ...e, ...(source ? { source } : {}) })).sort(byId),
        people: x.people.sort(byId),
        facts: x.facts.map(({ whole: w, value, ...f }) => {
          const text = w === null ? value : (JSON.parse(w) as FieldValue).value;
          return { ...f, ...(text !== null ? { value: text } : {}) };
        }).sort(byId),
      };
    },
    ids: (x) => [...x.seats, ...x.people, ...x.facts].map((r) => r.id),
  },
};
