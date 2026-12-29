/**
 * The open roles on file that ChatGPT is not given (lib/scan/cleared.ts), and a company's record without them.
 *
 * The roles come off the member's record before any answer is written, so every list, count, label, reason and draft made
 * from the record is made without them. A seat somebody holds stays (it is a seat, not a listing), without what the
 * listing gave: its link, posted rate, posted hours and dates. What the member added themselves always stays.
 */
import { shown } from "@/app/post/model";
import { companyHiringNow, openOnFile } from "../openNow";
import { companyHiring } from "../oppKind";
import type { RadarBand, RadarRow, RadarSentRow, RadarSigView } from "../radar/types";
import { tableInternals as T, type Seed, type State } from "../table";
import { FRACTIONAL_TYPES } from "../tableFields";
import type { Cell, CompanyRec, EngagementRec } from "../tableTypes";
import { sourceCleared } from "./cleared";

/** What one company with an uncleared listing has. */
interface AtCompany {
  /** An uncleared one has not closed. */
  open: boolean;
  /** Titles of its uncleared listings, and of its cleared ones still open. */
  not: string[];
  ok: string[];
  /** Its About text was read from a posting (the table sends the text later, without saying so). */
  about: boolean;
}
export interface Uncleared {
  /** The listings, by internal and by public id. */
  ids: ReadonlySet<string>;
  pubs: ReadonlySet<string>;
  /** Their companies, by internal and by public id. */
  companies: ReadonlySet<string>;
  at: ReadonlyMap<string, AtCompany>;
}
const kept = new WeakMap<State, { seed: Seed; u: Uncleared }>();

/** Every listing on file, open or closed, that came from a source not known to allow reuse. */
export function unclearedOn(seed: Seed, s: State): Uncleared {
  const hit = kept.get(s);
  if (hit && hit.seed === seed) return hit.u;
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const ids = new Set<string>();
  const pubs = new Set<string>();
  const cleared: { co: string; title: string }[] = [];
  const by = new Map<string, AtCompany>();
  for (const e of g.engagements.values()) {
    const t = tracks.get(e.id);
    const open = T.isOpenRole(e, s, tracks);
    if (!t && !open && e.source !== "Demand scan") continue;
    const co = g.companies.get(e.companyId);
    const title = (T.live(e, s, "role") ?? "").trim().toLowerCase();
    // Only a role whose every source is on file (RoleTrack.everListed): its title and rate may be from a board that lists it no longer.
    if (t?.everListed?.length && sourceCleared({ source: t.source, sources: t.everListed, url: t.url, hiddenUrl: t.hiddenUrl, urls: [...(t.urls ?? []), T.live(e, s, "posting")], site: co ? T.live(co, s, "website") : null })) {
      if (open && title) cleared.push({ co: e.companyId, title });
      continue;
    }
    ids.add(e.id);
    pubs.add(T.pubId(e.id));
    const x = by.get(e.companyId) ?? { open: false, not: [], ok: [], about: !!co && T.valueOf(co, s, "about")?.by === "scan" };
    if (open) x.open = true;
    if (title) x.not.push(title);
    by.set(e.companyId, x);
  }
  for (const c of cleared) by.get(c.co)?.ok.push(c.title);
  const u: Uncleared = { ids, pubs, companies: new Set(by.keys()), at: new Map([...by].map(([id, x]) => [T.pubId(id), x])) };
  kept.set(s, { seed, u });
  return u;
}

const EMPTY: Cell = { s: "empty" };
const mine = (c: Cell | undefined) => c?.s === "value" && !!c.mine;
/** The member's own: a seat they hold, or a role they typed in themselves (one no board listed). */
const own = (e: EngagementRec) => e.yours || (e.source !== "Demand scan" && !e.opened && Object.values(e.cells).some(mine));
const held = (e: EngagementRec) => !!e.cells.operator && e.cells.operator.s !== "empty";
/** A fact the listing gave: read from the posting or, on a seat that came with the listing, one nobody added by hand. */
const given = (e: EngagementRec, c: Cell | undefined) => !!c && (c.s === "value" || c.s === "locked") && (c.from === "posting" || (e.source === "Demand scan" && !!c.from));

/** A held seat without what its listing gave. */
function seatAlone(e: EngagementRec): EngagementRec {
  const cells: EngagementRec["cells"] = { ...e.cells, posting: EMPTY };
  for (const f of ["rate", "hours", "role"]) if (given(e, cells[f])) cells[f] = EMPTY;
  if (shown(cells.status) === "Open role") cells.status = EMPTY;
  const { opened: _o, closed: _c, openedAt: _oa, closedAt: _ca, posted: _p, lastSeen: _l, unseen: _u, noLink: _n, earlier: _e, kind: _k, kindWhy: _w, through: _t, reportsTo: _r, quiet: _q, ...rest } = e; // eslint-disable-line @typescript-eslint/no-unused-vars
  return { ...rest, ...(e.source === "Demand scan" ? { source: "Member added" } : {}), cells };
}

/** The company's fit counts over the listings that stay, by the rule that made them (lib/table.ts friendliness). */
function friendlyWithout(c: CompanyRec, engs: EngagementRec[]): CompanyRec["friendly"] {
  const f = c.friendly;
  const hiring = new Set<string>();
  let open = 0;
  let postings = 0;
  let other = 0;
  for (const e of engs) {
    if (openOnFile(e)) {
      if (!companyHiringNow(e)) continue;
      open++;
      const fn = shown(e.cells.function);
      if (fn) hiring.add(fn);
    } else if (e.source === "Demand scan" && !held(e)) {
      if (companyHiring(e.kind)) postings++;
    } else if (!e.service) {
      const type = shown(e.cells.type);
      if (type && !FRACTIONAL_TYPES.includes(type)) other++;
    }
  }
  const sum = Math.min(40, f.fractional * 20 + (f.services && !f.fractional ? 20 : 0)) + Math.min(20, f.functions.length * 10) + (f.fractional >= 2 ? 15 : 0) + (f.recent ? 15 : 0) + (open || postings ? 30 : 0) + (other && !f.fractional && !open && !postings ? 5 : 0);
  const score = Math.min(f.score, sum);
  return { ...f, open, hiring: [...hiring], score, tier: score >= 60 ? "High" : score >= 30 ? "Medium" : score > 0 ? "Low" : null };
}

/** A company's record without its uncleared listings. The same record when it has none. */
export function withoutUncleared(c: CompanyRec, u: Uncleared): CompanyRec {
  if (!c.engagements.some((e) => u.pubs.has(e.id) && !own(e))) return c;
  const people = [...c.people];
  const engagements: EngagementRec[] = [];
  let known = 0;
  let locked = 0;
  for (const e of c.engagements) {
    if (!u.pubs.has(e.id) || own(e)) engagements.push(e);
    else if (held(e)) engagements.push(seatAlone(e));
    else {
      // Someone a member added there is still on file at the company. A name the listing gave goes with it.
      for (const p of e.people) if (p.source !== "Demand scan") people.push({ ...p, engagementId: null });
      for (const x of Object.values(e.cells)) x.s === "value" ? known++ : x.s === "locked" ? locked++ : 0;
    }
  }
  // Facts about the company that were read from a posting (its size, how it sells, a raise): the posting may be one of these.
  const about = !!u.at.get(c.id)?.about;
  let gone = 0;
  const cells = Object.fromEntries(
    Object.entries(c.cells).map(([k, x]) => {
      if (!((x.s === "value" || x.s === "locked") && (x.from === "posting" || (k === "about" && about)))) return [k, x];
      x.s === "value" ? known++ : locked++;
      gone++;
      return [k, EMPTY];
    }),
  );
  const { checkedAt: _checked, saysRaised: _raised, ...rest } = c; // eslint-disable-line @typescript-eslint/no-unused-vars
  const dropped = c.engagements.some((e) => e.updatedAt && e.updatedAt === c.updatedAt && !engagements.includes(e));
  return {
    ...rest,
    cells,
    ...(cells.hq?.s === "empty" ? { country: null, region: null } : {}),
    engagements,
    people,
    friendly: friendlyWithout(c, engagements),
    facts: { ...c.facts, known: Math.max(0, c.facts.known - known), locked: Math.max(0, c.facts.locked - locked), missing: c.facts.missing + gone },
    updatedAt: dropped ? (engagements.map((e) => e.updatedAt).filter((x): x is string => !!x).sort().pop() ?? null) : c.updatedAt,
  };
}

const RANK: Record<RadarBand, number> = { High: 0, Medium: 1, Low: 2 };
/** A Crystal Ball signal at the company that rests on an uncleared role: the role's own, or an investor's that says a search is open there. */
function restsOn(x: Pick<RadarSigView, "kind" | "line" | "whyNow">, at: AtCompany): boolean {
  if (x.kind === "role") {
    const line = x.line.toLowerCase();
    return !at.ok.some((t) => line.endsWith(t) && !at.not.includes(t));
  }
  return (x.kind === "investor-new-company" || x.kind === "investor-add-on") && at.open && /search open/i.test(`${x.line} ${x.whyNow ?? ""}`);
}

/** The same for a signal as Crystal Ball keeps it: a role's key names its seat. */
export function sentRestsOn(x: RadarSentRow, u: Uncleared): boolean {
  const role = /(?:^|:)role:([^:]+)$/.exec(x.k)?.[1];
  if (role) return u.pubs.has(role);
  const at = x.kind === "role" || x.kind.startsWith("investor-") ? u.at.get(T.pubId(x.c)) : undefined;
  return !!at && restsOn({ kind: x.kind, line: x.l, whyNow: x.w }, at);
}

/** A company's Crystal Ball row without the signals that rest on an uncleared role. Null when none is left. */
export function rowWithout(row: RadarRow, u: Uncleared): RadarRow | null {
  const at = u.at.get(row.id);
  if (!at) return row;
  const say = (k: number): Pick<RadarSigView, "kind" | "line" | "whyNow"> => {
    const line = row.lines[k];
    return row.sigs?.find((x) => x.line === line) ?? { kind: row.kinds.length === 1 ? row.kinds[0] : /\brole: /i.test(line) ? "role" : row.kinds[0], line, whyNow: row.notes?.[k] };
  };
  const out = new Set(row.lines.map((_, k) => say(k)).filter((x) => restsOn(x, at)).map((x) => x.line));
  if (!out.size) return row;
  const keep = row.lines.map((_, k) => k).filter((k) => !out.has(row.lines[k]));
  if (!keep.length) return null;
  const left = keep.map(say);
  const sigs = row.sigs?.filter((x) => !out.has(x.line));
  const { band: _b, h: _h, ...rest } = row; // eslint-disable-line @typescript-eslint/no-unused-vars
  const band = (sigs ?? []).flatMap((x) => x.band ?? []).sort((a, b) => RANK[a] - RANK[b])[0];
  const h = (sigs ?? []).flatMap((x) => (x.h ? [x.h] : [])).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
  return {
    ...rest,
    kinds: row.kinds.filter((k) => left.some((x) => x.kind === k)),
    lines: keep.map((k) => row.lines[k]),
    ...(row.notes ? { notes: keep.map((k) => row.notes![k]) } : {}),
    ...(sigs ? { sigs } : {}),
    ...(band ? { band } : {}),
    ...(h ? { h } : {}),
  };
}
