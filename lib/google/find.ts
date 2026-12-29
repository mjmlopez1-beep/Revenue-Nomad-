/**
 * Find who I know (RN_FINDWHO=1): what a look at the member's own Google account leaves behind until they press Keep, and
 * who stays out after it. Pure: no I/O, so the checks run it on fixtures.
 *
 *  - NetLook holds what one look found. Nothing reads it but the results page (lib/paths/findwho.ts): nobody in it is
 *    counted, matched, named or told to anyone before Keep. It goes at Keep, at Not now, or LOOK_DAYS after the look.
 *  - NetFind remembers who the member left out, as short hashes and never an address or a name, so a daily read does not
 *    bring them back.
 */
import { createHash } from "node:crypto";
import type { NetCompany, NetPerson, SourceData } from "./types";
import { ui3Mode } from "../ui3";

/** Off, Google connects, reads and shows as it did. It stands on the new look, Warm paths 2 and Google. */
export const findWhoOn = (): boolean => process.env.RN_FINDWHO === "1" && ui3Mode() !== "off" && process.env.RN_WARM2 === "1" && process.env.RN_GOOGLE === "1";

export interface NetLook {
  at: string;
  cal?: SourceData;
  con?: SourceData;
  gm?: SourceData;
  /** The page's numbers before the first person of this look was kept by "Keep and write a note": what Keep then says they were. */
  before?: FindBefore;
}
/** What the page's three numbers were just before Keep. */
export interface FindBefore {
  at: string;
  people: number;
  cos: number;
  hiring: number;
}
export interface NetFind {
  /** Google was connected by Find who I know and nothing was kept yet: the daily read waits for the member. */
  hold?: true;
  /** People the member left out (findId). */
  out?: string[];
  /** People at no company that matters who were not ticked. They come in only when their company is on the member's pipeline. */
  skip?: string[];
  before?: FindBefore;
}

/** A look nobody kept is dropped after this many days. */
export const LOOK_DAYS = 30;
/** People left out, remembered at most (the oldest go first). */
export const FIND_MAX = 4000;

/** Someone in the member's own Google, for the results page and the left-out list: never an address, and different for every member. */
export const findId = (memberId: string, key: string) => `k${createHash("sha256").update(`rn-find:${memberId}|${key}`).digest("hex").slice(0, 20)}`;

/** One source without some of its people. A company nobody is left at goes, and its counts say only who stays. */
export function without(src: SourceData, drop: (p: NetPerson, company: string | null) => boolean): SourceData {
  let gone = 0;
  const companies: Record<string, NetCompany> = {};
  for (const [id, c] of Object.entries(src.companies)) {
    const people = c.people.filter((p) => !drop(p, id));
    gone += c.people.length - people.length;
    if (people.length === c.people.length) companies[id] = c;
    else if (people.length) companies[id] = trimmed(c, people);
  }
  const loose = (src.loose ?? []).filter((p) => !drop(p, null));
  const sameName = (src.sameName ?? []).filter((p) => !drop(p, null));
  const at0 = (src.loose?.length ?? 0) - loose.length + (src.sameName?.length ?? 0) - sameName.length;
  if (!gone && !at0) return src;
  const { loose: _l, sameName: _s, ...rest } = src; // eslint-disable-line @typescript-eslint/no-unused-vars
  return { ...rest, companies, unmatched: Math.max(0, src.unmatched - at0), ...(loose.length ? { loose } : {}), ...(sameName.length ? { sameName } : {}) };
}

/** A company with fewer of its people: a count that was everyone's is never more than what those who stay add up to. */
function trimmed(c: NetCompany, people: NetPerson[]): NetCompany {
  const sum = (k: "meetings" | "upcoming" | "emails") => people.reduce((a, p) => a + (p[k] ?? 0), 0);
  const cap = (k: "meetings" | "upcoming" | "emails") => Math.min(c[k] ?? 0, sum(k)) || undefined;
  const days = (k: "first" | "last" | "next") => people.map((p) => p[k]).filter((x): x is string => !!x).sort();
  const first = days("first")[0];
  const last = days("last").pop();
  const next = days("next")[0];
  const months = first && last ? (c.months ?? []).filter((m) => m >= first.slice(0, 7) && m <= last.slice(0, 7)) : [];
  // Who wrote last was someone left out: when they did goes with them.
  const theirs = c.inBy && !people.some((p) => p.key === c.inBy);
  const out: NetCompany = { people };
  const put = <K extends keyof NetCompany>(k: K, v: NetCompany[K] | undefined) => {
    if (v !== undefined) out[k] = v;
  };
  put("domain", c.domain);
  put("meetings", cap("meetings"));
  put("upcoming", cap("upcoming"));
  put("emails", cap("emails"));
  put("contacts", c.contacts ? Math.min(c.contacts, people.length) : undefined);
  put("first", first);
  put("last", last);
  put("next", next);
  if (months.length) out.months = months;
  if (c.invitedBy) put("invitedBy", Math.min(c.invitedBy, out.meetings ?? 0) || undefined);
  if (c.side) out.side = Math.min(c.side, people.length);
  put("outAt", c.outAt);
  put("outFirstAt", c.outFirstAt);
  if (!theirs) put("inAt", c.inAt), put("inBy", c.inBy);
  return out;
}

/** One kept person laid onto what was kept before ("Keep and write a note"): everyone else there stays as they are. */
export function withOne(base: SourceData | undefined, only: SourceData): SourceData {
  if (!base) return { ...only, unmatched: only.loose?.length ?? 0, real: 0 };
  const companies = { ...base.companies };
  for (const [id, c] of Object.entries(only.companies)) {
    const was = companies[id];
    if (!was) {
      companies[id] = c;
      continue;
    }
    const keys = new Set(c.people.map((p) => p.key));
    if (was.people.some((p) => keys.has(p.key))) continue;
    const min = (a?: string, b?: string) => (!a ? b : !b ? a : a < b ? a : b);
    const max = (a?: string, b?: string) => (!a ? b : !b ? a : a > b ? a : b);
    const add = (k: "meetings" | "upcoming" | "emails" | "contacts") => ((was[k] ?? 0) + (c[k] ?? 0) ? { [k]: (was[k] ?? 0) + (c[k] ?? 0) } : {});
    const [first, last, next] = [min(was.first, c.first), max(was.last, c.last), min(was.next, c.next)];
    const months = [...new Set([...(was.months ?? []), ...(c.months ?? [])])].sort();
    companies[id] = { ...was, people: [...was.people, ...c.people], ...add("meetings"), ...add("upcoming"), ...add("emails"), ...add("contacts"), ...(first ? { first } : {}), ...(last ? { last } : {}), ...(next ? { next } : {}), ...(months.length ? { months } : {}) };
  }
  const plus = <T extends NetPerson>(a: T[] | undefined, b: T[] | undefined) => [...(a ?? []), ...(b ?? []).filter((p) => !(a ?? []).some((q) => q.key === p.key))];
  const loose = plus(base.loose, only.loose);
  const sameName = plus(base.sameName, only.sameName);
  return { ...base, companies, ...(loose.length ? { loose } : {}), ...(sameName.length ? { sameName } : {}) };
}

/** The daily read's rule: who the member left out stays out. Someone only passed over comes in once their company is on the pipeline. */
export function leftOut(memberId: string, f: NetFind | undefined, onPipeline: ReadonlySet<string>): ((p: NetPerson, company: string | null) => boolean) | null {
  if (!f?.out?.length && !f?.skip?.length) return null;
  const out = new Set(f.out ?? []);
  const skip = new Set(f.skip ?? []);
  return (p, company) => {
    const id = findId(memberId, p.key);
    return out.has(id) || (skip.has(id) && !(company && onPipeline.has(company)));
  };
}
