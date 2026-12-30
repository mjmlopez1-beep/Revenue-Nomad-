/**
 * First win on the server (PMF F1, lib/firstWin.ts says what is counted). It gathers the inputs from what the member's
 * own view already holds and from their own network, works the reveal out, and sends counts only, plus the three best
 * with their opportunity evidence (lib/opportunity.ts, F2).
 *
 *   the companies   the member's own view of the table (lib/mcp/view.ts memberView: the app's gating, locked companies
 *                   with their free facts only)
 *   who they know   their own contacts (lib/paths foundFor: the LinkedIn file, a contacts file, Google), each at the
 *                   company they work at now; someone set aside as "Not a relationship" never counts
 *   fractionals     companies reachable through a fractional the member is connected with on Merlin (lib/paths/layers.ts:
 *                   their seats, a contact who is one, their line of sight when they turned it on)
 *
 * What a member receives: the counts, the rows' words, and the three best. A locked company is described by its free
 * facts and never named, and none of its people. Each row's company list (the trace) is sent only to an admin or on a
 * test server (RN_SCAN_TEST=1), so every number can be checked against the companies behind it.
 *
 * Free (owner decision): the first "Show my 3 best" opens the three in full, once (lib/table.ts firstWinMark). After
 * that the normal Free rules apply. A rate is never in the reveal.
 */
import { loadSeed, loadState, memberForToken, firstWinMark, isAdmin, tableInternals as T, zoneOf, type Member } from "./table";
import { workOfRec } from "./roleWork";
import { memberView, forgetView, type MemberView } from "./mcp/view";
import { foundFor, pathsOn } from "./paths";
import { warmLayersOf } from "./paths/layers";
import { blockedWith } from "./paths/links";
import { decidesByTitle, sizeOnFile } from "./decidesTitle";
import { opportunity, seatState, oppFn, type OppWay, type Opportunity } from "./opportunity";
import { FIRST_THREE, rankFirstThree, type F3In } from "./firstThree";
import { movesFor } from "./movesView";
import { rolesInFn } from "./read/leaderStatus";
import { isFullTimeLead } from "./leaders/types";
import { coFitFacts, isFirm, isOpenRole, shown, type CoInfo } from "@/app/post/model";
import { isRecruiterPosting } from "@/app/post/ui3/model";
import {
  firstWin,
  setupAnswers,
  fwNewSource,
  fwSourceKeys,
  type FirstWin,
  type FwCo,
  type FwIn,
  type FwNeed,
  type FwRowKey,
  type FwSources,
  type FwState,
  type FwStep,
} from "./firstWin";

const DAY = 86_400_000;
/** A leadership seat that ended this recently, with nobody in it since, is a live need. */
export const FW_ENDED_DAYS = 180;

export interface FwBest {
  id: string;
  /** Null at a locked company: described by `about`, never named. */
  name: string | null;
  about: string;
  open: boolean;
  rows: FwRowKey[];
  opp: Opportunity;
}

export interface FirstWinWire {
  state: FwState;
  headline: number;
  tab: string;
  head: string;
  line: string | null;
  rows: { key: FwRowKey; n: number; text: string }[];
  best: FwBest[];
  step: FwStep | null;
  network: boolean;
  /** Home shows the reveal: the three best not opened yet, or a source connected since it was last seen. */
  show: boolean;
  /** A source connected since the reveal was last seen (the reveal ran again). */
  fresh: boolean;
  /** The member opened their three best before. */
  opened: boolean;
  /** Free: the one time the three best open in full is still left ("left"), or used. Null on other plans. */
  freeOnce: "left" | "used" | null;
  sources: string[];
  /** How long it took to work out, in milliseconds. */
  ms: number;
  /** Every row's companies and the distinct total's (admin or test server only): each count traces to these. */
  trace?: Record<FwRowKey, string[]> & { ids: string[]; best: string[] };
}

/** "Software · $5M–$20M · 51–200 people": a company by its free facts, as set-up describes a locked one. */
function aboutOf(i: CoInfo): string {
  const c = i.c;
  const emp = shown(c.cells.employees);
  return [shown(c.cells.industry), shown(c.cells.revenue), emp && `${emp} people`].filter(Boolean).join(" · ") || "Facts not on file yet";
}

/** The company's live need in the function (or null). */
export function needOf(i: CoInfo, fn: string | null, nowMs: number): FwNeed | null {
  const f = oppFn(fn);
  const st = seatState({ c: i.c, me: { function: fn }, now: nowMs });
  if (st.open && !isRecruiterPosting(st.open)) return "role";
  if (!f) return null;
  if (st.ended && !st.held && !st.lead) {
    const end = shown(st.ended.cells.end);
    const ms = end && /^\d{4}-\d{2}/.test(end) ? Date.parse(`${end.length === 7 ? `${end}-01` : end.slice(0, 10)}T12:00:00Z`) : NaN;
    if (Number.isFinite(ms) && nowMs - ms <= FW_ENDED_DAYS * DAY) return "ended";
  }
  const hired = i.engs.some((e) => !isOpenRole(e) && !e.yours && shown(e.cells.function) === f);
  if (!hired && !st.lead && rolesInFn(i.c.careers, f).length) return "first";
  return null;
}

/** The inputs, from the member's view and their network. */
export async function firstWinInput(member: Member, nowMs = Date.now(), mv?: MemberView): Promise<{ x: FwIn; mv: MemberView; ways: Map<string, OppWay> }> {
  const v = mv ?? (await memberView(member));
  const me = setupAnswers(v.view.me!);
  const fn = me.function ?? null;
  const f = oppFn(fn);
  const yours = v.infos.filter((i) => i.engs.some((e) => e.yours)).map((i) => i.c.id);
  const own = new Set<string>([...(me.clients ?? []).map((c) => c.id), ...yours]);
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  for (const id of T.memberOwnCompanyIds(seed, s, member.id)) own.add(T.pubId(id));
  const know = new Map<string, number>();
  const decide = new Map<string, number>();
  const peers = new Set<string>();
  const best = new Map<
    string,
    {
      name: string;
      title: string | null;
      decides: boolean;
      warm: boolean;
      met: boolean;
      rank: number;
    }
  >();
  let peersOn = false;
  if (pathsOn()) {
    const found = foundFor(seed, s, member, nowMs);
    const gone = blockedWith(s, member.id);
    for (const c of found.contacts.values()) {
      if (!c.companyId || c.member === member.id || (c.member && gone.has(c.member))) continue;
      const pub = T.pubId(c.companyId);
      know.set(pub, (know.get(pub) ?? 0) + 1);
      const dm = decidesByTitle(c.title, f, v.byId.get(pub)?.c.name, sizeOnFile(v.byId.get(pub)?.c));
      if (dm) decide.set(pub, (decide.get(pub) ?? 0) + 1);
      const warm = c.warmth === "Hot" || c.warmth === "Warm";
      const rank = (dm ? 4 : 0) + (c.met ? 2 : 0) + (warm ? 1 : 0);
      if (!best.has(pub) || best.get(pub)!.rank < rank)
        best.set(pub, {
          name: c.name,
          title: c.title,
          decides: dm,
          warm,
          met: c.met,
          rank,
        });
    }
    const layers = warmLayersOf(seed, s, member, nowMs);
    peersOn = layers.links.size > 0;
    for (const [id, x] of layers.cos) if (x.links.length || x.sight.length) peers.add(T.pubId(id));
  }
  const paths = (s as { paths?: Record<string, { linkedin?: unknown; csv?: unknown }> }).paths?.[member.id];
  const st = me.started ?? { note: false, network: false };
  const sources: FwSources = {
    google: !!st.google,
    linkedin: !!paths?.linkedin,
    csv: !!paths?.csv,
    peers: peersOn,
    seats: yours.length > 0 || (me.proof?.seats ?? []).length > 0,
    invited: !!st.invite || (me.invited ?? 0) > 0,
  };
  const cos: FwCo[] = v.infos.map((i) => ({
    id: i.c.id,
    open: !i.c.hidden,
    facts: coFitFacts(i.c),
    firm: isFirm(i.c),
    hired: !!f && i.engs.some((e) => !isOpenRole(e) && !e.yours && shown(e.cells.function) === f),
    need: needOf(i, fn, nowMs),
    first:
      !!f &&
      !i.engs.some((e) => !isOpenRole(e) && !e.yours && shown(e.cells.function) === f) &&
      !(i.c.leads?.fns ?? []).some((l) => l.fn === f && isFullTimeLead(l)),
    people: i.people.length > 0,
  }));
  // The way in each company's evidence reads: a person by name only where the member sees the company.
  const ways = new Map<string, OppWay>();
  for (const i of v.infos) {
    const id = i.c.id;
    const b = best.get(id);
    if (b && !i.c.hidden)
      ways.set(id, {
        kind: "know",
        name: b.name,
        title: b.title,
        decides: b.decides,
        warm: b.warm,
        met: b.met,
      });
    else if (peers.has(id)) ways.set(id, { kind: "holder", name: null, connected: true });
    else {
      const st2 = seatState({ c: i.c, me: { function: fn }, now: nowMs });
      ways.set(id, st2.open ? { kind: "role", title: shown(st2.open.cells.role), work: workOfRec(st2.open), ...(st2.open.noLink ? { noLink: true as const } : {}) } : { kind: "none" });
    }
  }
  const seats = (me.proof?.seats ?? []).map((p) => ({
    industry: p.industry,
    size: p.size,
  }));
  const x: FwIn = {
    fn,
    icp: me.icp ?? null,
    cos,
    own,
    hidden: new Set(me.ui3Hidden ?? []),
    know,
    decide,
    peers,
    sources,
    seats,
  };
  return { x, mv: v, ways };
}

const oppOf = (i: CoInfo, way: OppWay, me: NonNullable<MemberView["view"]["me"]>, nowMs: number, tz: string): Opportunity =>
  opportunity({
    c: i.c,
    facts: coFitFacts(i.c),
    row: null,
    way,
    me: {
      function: me.function ?? null,
      icp: me.icp ?? null,
      proof: me.proof ?? null,
      clients: me.clients ?? null,
    },
    name: i.c.hidden ? null : i.c.name,
    now: nowMs,
    tz,
  });

/** The reveal, worked out, with the opportunity order ranking the three best. */
export async function firstWinOf(
  member: Member,
  nowMs = Date.now(),
  mv?: MemberView,
  token?: string | null,
): Promise<{
  fw: FirstWin;
  x: FwIn;
  mv: MemberView;
  ways: Map<string, OppWay>;
}> {
  const { x, mv: v, ways } = await firstWinInput(member, nowMs, mv);
  const me = setupAnswers(v.view.me!);
  const tz = zoneOf(await loadState(), member.id);
  const pre = firstWin(x);
  const order = new Map<string, number>();
  for (const id of pre.ids) {
    const i = v.byId.get(id);
    if (i) order.set(id, oppOf(i, ways.get(id) ?? { kind: "none" }, me, nowMs, tz).order);
  }
  const fw = firstWin({ ...x, order });
  return { fw: { ...fw, best: await bestOf(token ?? member.token, fw, x, v, ways, nowMs, tz) }, x, mv: v, ways };
}

/**
 * The three best are the first three (lib/firstThree.ts): Today's moves in their order, the very list Crystal Ball leads
 * with (lib/movesView.ts movesFor best), so "Show my 3 best", Today's first move and the top of Crystal Ball never
 * disagree. Before Crystal Ball has a day for the member, the same gates and order over the reveal's own companies.
 * Fewer than three pass: fewer show.
 */
async function bestOf(token: string, fw: FirstWin, x: FwIn, v: MemberView, ways: Map<string, OppWay>, nowMs: number, tz: string): Promise<string[]> {
  const mvs = await movesFor(token, { nowMs }).catch(() => null);
  if (mvs && mvs.radar.ready) return mvs.best.filter((id) => v.byId.has(id) && !x.own.has(id) && !x.hidden?.has(id)).slice(0, FIRST_THREE);
  const me = setupAnswers(v.view.me!);
  const cands: F3In[] = fw.ids.flatMap((id, k) => {
    const i = v.byId.get(id);
    if (!i) return [];
    const way = ways.get(id) ?? { kind: "none" as const };
    return [{ id, rec: i.c, facts: coFitFacts(i.c), row: null, way, opp: oppOf(i, way, me, nowMs, tz), k }];
  });
  return rankFirstThree(cands, me.icp ?? null).list.map((c) => c.id);
}

function wireOf(
  fw: FirstWin,
  v: MemberView,
  ways: Map<string, OppWay>,
  fwRec: { seen?: string[]; opened?: string } | undefined,
  trace: boolean,
  nowMs: number,
  tz: string,
  t0: number,
  x: FwIn,
): FirstWinWire {
  const me = setupAnswers(v.view.me!);
  const free = me.plan?.name === "free";
  const sources = fwSourceKeys(x.sources);
  const opened = !!fwRec?.opened;
  const fresh = !!fwRec?.seen && fwNewSource(sources, fwRec.seen);
  const rowsOf = new Map<string, FwRowKey[]>();
  for (const r of fw.rows) for (const id of r.ids) rowsOf.set(id, [...(rowsOf.get(id) ?? []), r.key]);
  const best: FwBest[] = fw.best.flatMap((id) => {
    const i = v.byId.get(id);
    if (!i) return [];
    const open = !i.c.hidden;
    return [
      {
        id,
        name: open ? i.c.name : null,
        about: aboutOf(i),
        open,
        rows: rowsOf.get(id) ?? [],
        opp: oppOf(i, ways.get(id) ?? { kind: "none" }, me, nowMs, tz),
      },
    ];
  });
  const out: FirstWinWire = {
    state: fw.state,
    headline: fw.headline,
    tab: fw.tab,
    head: fw.head,
    line: fw.line,
    rows: fw.rows.map((r) => ({ key: r.key, n: r.ids.length, text: r.text })),
    best,
    step: fw.step,
    network: fw.network,
    show: !opened || fresh,
    fresh,
    opened,
    freeOnce: free ? (opened ? "used" : "left") : null,
    sources,
    ms: Math.round(performance.now() - t0),
  };
  if (trace) {
    const t = {
      hired: [],
      need: [],
      know: [],
      decide: [],
      peers: [],
      ids: fw.ids,
      best: fw.best,
    } as unknown as NonNullable<FirstWinWire["trace"]>;
    for (const r of fw.rows) t[r.key] = r.ids;
    out.trace = t;
  }
  return out;
}

const traceOn = (m: Member) => isAdmin(m) || process.env.RN_SCAN_TEST === "1";

/**
 * The member's first three, as one call: the list "Show my 3 best", Today's first move, the top of Crystal Ball and Home's
 * three picks all show (lib/firstThree.ts gates and order). Today's moves once Crystal Ball has a day for the member, the
 * same gates over the reveal's companies before then. Company ids (lib/table.ts), best first; fewer than three when fewer
 * pass, none for an unknown token. Read this instead of ranking again on a new surface.
 */
export async function firstThreeFor(token: string | null, nowMs = Date.now()): Promise<string[]> {
  const m = await memberForToken(token);
  if (!m) return [];
  const { fw } = await firstWinOf(m, nowMs, undefined, token);
  return fw.best.slice(0, FIRST_THREE);
}

/** GET /api/firstwin: the member's reveal. Null when the token is nobody's. */
export async function firstWinView(token: string | null, nowMs = Date.now()): Promise<FirstWinWire | null> {
  const m = await memberForToken(token);
  if (!m) return null;
  const t0 = performance.now();
  const { fw, x, mv, ways } = await firstWinOf(m, nowMs, undefined, token);
  const s = await loadState();
  return wireOf(fw, mv, ways, s.profiles[m.id]?.firstWin, traceOn(m), nowMs, zoneOf(s, m.id), t0, x);
}

/**
 * POST /api/firstwin { op: "seen" | "open" }: the reveal seen with today's sources; "open" also opens the three best (the
 * first time on the account: lib/table.ts firstWinMark) and answers with the reveal as it reads after.
 */
export async function firstWinAct(token: string | null, op: "seen" | "open", nowMs = Date.now()): Promise<FirstWinWire | null> {
  const m = await memberForToken(token);
  if (!m) return null;
  const t0 = performance.now();
  const { fw, x } = await firstWinOf(m, nowMs, undefined, token);
  const gave = await firstWinMark(m.id, {
    seen: fwSourceKeys(x.sources),
    ...(op === "open" ? { open: fw.best } : {}),
  });
  if (gave.length) forgetView(m.id);
  const after = await firstWinOf(m, nowMs, undefined, token);
  // The three best stay the ones just opened (a company opened can rank differently once named).
  const s = await loadState();
  const fixed = op === "open" ? { ...after.fw, best: fw.best.filter((id) => after.mv.byId.has(id)) } : after.fw;
  return wireOf(fixed, after.mv, after.ways, s.profiles[m.id]?.firstWin, traceOn(m), nowMs, zoneOf(s, m.id), t0, after.x);
}
