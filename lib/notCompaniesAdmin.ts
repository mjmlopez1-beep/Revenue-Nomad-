/**
 * "Rows that are not companies", for admins (owner order, Dec 25, 2026): the rows a start's pass sets aside, or would
 * (lib/notCompanies.ts), to look through before RN_NAMES_ASIDE=1 and after. 50 at a time, by kind, with "Keep it" for a row
 * that is a company after all: it stays for good, whatever a later start reads. Who kept it is not noted. A row that stays
 * because something is there says only that, never whose it is or what.
 *
 * The list is gone through in steps, as a start does, and kept for LOOK_MS. A row kept in between is marked on it.
 */
import { bringBack, lookSteps, oddCounts, ODD_KINDS, putAside, type OddKind, type OddRow } from "./notCompanies";
import { breathe } from "./stateCopy";
import { loadSeed, loadState, tableInternals as T } from "./table";

export const ODD_PAGE = 50;
const LOOK_MS = 10 * 60_000;

/** A list to look through: the rows of one kind, those that stay because something is there or because nothing tells what they are, or those an admin kept. */
export const ODD_LISTS = [...ODD_KINDS, "unsure", "there", "kept"] as const;
export type OddList = (typeof ODD_LISTS)[number];

export interface OddShown {
  /** Public id. */
  id: string;
  name: string;
  kind: OddKind;
  /** The name it goes by without a page's words. */
  now?: string;
  /** The company it is a second row of. */
  same?: string;
  kept?: true;
}
export interface OddView {
  /** The switch is on: these rows are off the list. Else they are only counted. */
  on: boolean;
  /** When the list was gone through. */
  at: string;
  counts: Record<OddKind, number>;
  there: number;
  unsure: number;
  kept: number;
  list?: { of: OddList; page: number; total: number; rows: OddShown[] };
}

type Row = OddRow;
interface Look {
  at: number;
  rows: Row[];
  byPub: Map<string, Row>;
}
let kept: Look | null = null;
let going: Promise<Look> | null = null;

/** The rows, as the last look read them: from the state served, with the thread given back between its steps. */
async function look(): Promise<Look> {
  if (kept && Date.now() - kept.at < LOOK_MS) return kept;
  going ??= (async () => {
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const steps = lookSteps(seed, s, T.pubId);
    let r = steps.next();
    while (!r.done) {
      await breathe();
      r = steps.next();
    }
    const rows = [...r.value.rows].sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1)) as Row[];
    return (kept = { at: Date.now(), rows, byPub: new Map(rows.map((x) => [T.pubId(x.id), x])) });
  })().finally(() => (going = null));
  return going;
}
/** For a check: the next look goes through the list again. */
export const forgetLook = () => void (kept = null);

/** A row an admin kept stays in its kind's list, marked, so the pages behind it do not move while they look through. */
const inList = (r: Row, of: OddList) => (of === "there" || of === "unsure" || of === "kept" ? r.stays === of : r.kind === of && r.stays !== "there" && r.stays !== "unsure");

/** The numbers, and one page of one list when `of` names it. */
export async function oddView(of?: OddList, page = 1): Promise<OddView> {
  const l = await look();
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const { goes, there, unsure, kept: n } = oddCounts(l.rows);
  const v: OddView = { on: !!s.flags.namesAside, at: new Date(l.at).toISOString(), counts: goes, there, unsure, kept: n };
  if (!of) return v;
  const all = l.rows.filter((r) => inList(r, of));
  const at = Math.min(Math.max(1, Math.floor(page) || 1), Math.max(1, Math.ceil(all.length / ODD_PAGE)));
  const g = T.graph(seed, s);
  const rows = all.slice((at - 1) * ODD_PAGE, at * ODD_PAGE).map((r): OddShown => {
    const same = r.to ? g.companies.get(r.to)?.name : undefined;
    return { id: T.pubId(r.id), name: r.name, kind: r.kind, ...(r.now ? { now: r.now } : {}), ...(same ? { same } : {}), ...(r.stays === "kept" ? { kept: true as const } : {}) };
  });
  return { ...v, list: { of, page: at, total: all.length, rows } };
}

/** "Keep it": the row stays as it is, for good, and is back on the list if it was off it. `keep` false takes that back. */
export async function keepOdd(pub: string, keep: boolean): Promise<{ ok: true; kept: boolean } | { ok: false; error: string }> {
  const r = (await look()).byPub.get(pub);
  if (!r) return { ok: false, error: "That row is not on this list any more. Open the list again." };
  if (r.stays === "unsure") return { ok: false, error: "That row stays anyway: nothing says the word is the page's." };
  if (r.stays === "there") return { ok: false, error: "That row stays anyway: a seat or a member is there." };
  await T.mutate((s) => {
    const now = new Date().toISOString();
    if (keep) {
      (s.flags.keptRows ??= {})[r.id] = now;
      bringBack(s, r.id);
    } else {
      if (s.flags.keptRows) delete s.flags.keptRows[r.id];
      if (s.flags.namesAside && r.kind !== "words") putAside(s, r, now);
    }
  });
  if (keep) r.stays = "kept";
  else delete r.stays;
  return { ok: true, kept: keep };
}
