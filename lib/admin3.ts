/**
 * The admin portal's people and counts (RN_ADMIN3, app/post/admin3): who joined, where each one is, and what brings them on.
 * GET /api/admin/people answers it, admins only. Counted from the saved state when asked; nothing is stored.
 *
 * The promise (lib/adminPromise.ts, the privacy page): totals only for what a member does in private. So
 *   - a person is named beside a pipeline step, a warm path, a note or a connected account only while namedStepsOk holds for
 *     them (they joined with Privacy 1.9, or it is January 1, 2027 or later, and their switch is on);
 *   - before that those steps are counts of everyone, with nobody behind them, and a person's stage is New, Set up or Paying;
 *   - while some may be named and some not, a total never says what the rest did by taking the named ones away (total);
 *   - no such count is given for a group small enough, or nearly whole enough, to name someone (countFor).
 * What an admin could always see by name stays: joining, plan, last visit, first company opened, unlocks, facts, invites, credits.
 *
 * What Merlin doesn't record has no line here. Test and team accounts and closed ones are in no number (metricsState).
 */
import { DONE_WORDS, betaWords } from "@/app/post/admin3/words";
import { avIndexOk, avatarIndex } from "./avatar";
import { planLabel, type MemberPlan } from "./adminMembers";
import { NOT_ADMIN_PORTAL, advanceTimes, everyInvite, portalFor, sendsOf, weekStart, type AttentionKind, type PortalReport } from "./adminPortal";
import { namedStepsOk } from "./adminPromise";
import { isFounding } from "./billing/founding";
import { openedMembers } from "./funnel";
import { nyWall } from "./nyTime";
import { appOf } from "./mcp/oauth";
import type { PlanRecord } from "./plan";
import { linksFor } from "./paths/links";
import { lastVisitAt, type Span } from "./steps/clock";
import { newestVisits } from "./steps/read";
import { ActionError, countsAsAdded, isAdmin, isCommittedState, loadSeed, loadState, memberByToken, metricsState, testAccountIds, tableInternals as T, type Member, type Seed, type State } from "./table";

/** The new pages show only with this on. Off: the portal as it was. */
export const admin3On = () => process.env.RN_ADMIN3 === "1";

const DAY = 86_400_000;
const WEEK = 7 * DAY;
/** A private count of a group is given from this many people, and only when it is neither none nor all of them. */
export const GROUP_MIN = 5;
/** Not here in this many days: "No visit in two weeks". */
export const QUIET_AFTER_DAYS = 14;
/** People counted before the thread is given back. */
const SLICE = 50;

/** New, Set up, Saved a first company, Habit, Paying (app/post/admin3/words.ts). */
export type Stage = 0 | 1 | 2 | 3 | 4;

/** What a person did, by key, in the journey's order. PRIVATE: named only while namedStepsOk holds; before that, a total. */
const KEYS = ["setup", "open", "save", "warm", "google", "linkedin", "invite", "fact", "credits", "email", "note", "reply", "meeting", "proposal", "won"] as const;
export type DoneKey = (typeof KEYS)[number];
export const PRIVATE: ReadonlySet<DoneKey> = new Set(["save", "warm", "google", "linkedin", "email", "note", "reply", "meeting", "proposal", "won"]);
const isPriv = (k: DoneKey) => PRIVATE.has(k);

/**
 * How someone signed up, from what their account keeps: the founding offer (PlanRecord.founding, from its page or its button),
 * the beta link (their join record), or the standard trial (PlanRecord.trialStartedAt). In that order, so each person is counted
 * once: the founding price is the promise that stays, whichever link they came by. None of them on file: not recorded.
 */
export type SignKind = "founding" | "beta" | "standard" | "none";
export const signKindOf = (rec: PlanRecord | undefined, beta: unknown): SignKind => (isFounding(rec) ? "founding" : beta ? "beta" : rec?.trialStartedAt ? "standard" : "none");
/** By week, month (New York's) and in all. */
export const SIGN_SPANS = ["week", "month", "all"] as const;
export type SignSpan = (typeof SIGN_SPANS)[number];

export interface Person {
  /** Public id. */
  id: string;
  name: string;
  role: string;
  /** Their Merlin picture's number (lib/avatar.ts). */
  pic: number;
  joined: string | null;
  seen: string | null;
  plan: MemberPlan;
  stage: Stage;
  /** Their pipeline steps may show by name. False: the stage says New, Set up or Paying alone. */
  open: boolean;
  /** One line about them, from what may be named. */
  line: string;
  /** Worth talking to, and why. */
  talk: { kind: AttentionKind | "new"; why: string } | null;
  src: string;
  /** How they signed up, as their account says it. */
  kind: SignKind;
}
/** An app or a file they can connect, from what Merlin has saved. `at`: when, where that is kept. */
export interface AppOn { key: "google" | "linkedin" | "csv" | "slack" | "granola" | "clay" | "agent"; on: boolean; at: string | null; /** Was connected and has stopped working. */ broken?: true; /** Which of the two, when it is known. */ brands?: ("claude" | "chatgpt")[] }
/** One invite they sent: what Admin's "Every invite" says of it, nothing more. */
export interface InviteLine { at: string; to: string; how: string; status: string; /** The member they became, when that member is counted here. */ joined: string | null }
export interface PersonPage extends Person {
  /** Null until their steps may show by name. */
  apps: AppOn[] | null;
  /** Members they are connected with on Merlin: said yes to Connect, or joined from an invite. Never a contact, never a passed lead. `more`: those not named yet. Null until their steps may show. */
  links: { named: { id: string; at: string }[]; more: number } | null;
  invites: InviteLine[];
  email: string | null;
  /** Who invited them, when a counted member did. */
  by: { id: string; name: string } | null;
  trialEnds: string | null;
  credits: { now: number; earned: number; spent: number };
  /** Facts they added. */
  facts: number;
  /** Invites they sent, and how many joined. Null when none. */
  invited: { sent: number; joined: number } | null;
  /** Minutes from joining to the first company opened. */
  firstOpen: number | null;
  done: { key: DoneKey; at: string | null }[];
  /** The steps not taken yet, in the journey's order: only those that may be named. */
  todo: DoneKey[];
  dealsMoved: number | null;
}
/** A number, and the public ids behind it when it may name them. */
export interface Count {
  n: number;
  who: string[] | null;
}
export interface Admin3 {
  at: string;
  people: Person[];
  /** Test and team accounts left out. */
  hidden: number;
  /** By key: new, here, quiet, talk, wall, nothing, invited, paying, trial, free, paused, ready, st0..st4, moved, did:<step>, src:<n>, by:<id>, sign:<kind>:<span>, paid:<kind>. */
  counts: Record<string, Count>;
  week: { from: string; moved: { week: string; n: number }[]; newBefore: number; first: number; firstBefore: number };
  /** Everyone who did each thing, all time. */
  did: Record<DoneKey, number>;
  /** People still here (this week) of those who joined two or more weeks ago, and what they did. Null when the group is too small to say. */
  stayed: { of: number; did: { key: DoneKey; n: number }[] } | null;
  /** By week joined: how many, and how many came back in each week or later (by the last visit, the one Merlin keeps). Totals only. */
  cohorts: { week: string; joined: number; here: number[] }[];
  sources: { key: string; label: string; n: number; first: number | null }[];
  /** How people signed up (counts sign:<kind>:<span>), and how many of each kind pay now (paid:<kind>). Only the kinds someone has. */
  signs: { kind: SignKind; n: Record<SignSpan, number>; paying: number }[];
  inviters: { id: string; name: string; sent: number; joined: number }[];
  invites: { sent: number; joined: number };
  pods: number | null;
  /** Everyone's pipeline steps may show by name now: a list of part of them would read as all. */
  allOpen: boolean;
  /** Some of them may. */
  someOpen: boolean;
}

/** A private count for a group whose people can be looked up: null when it would say who. */
export const countFor = (n: number, of: number): number | null => (of >= GROUP_MIN && n > 0 && n < of ? n : null);

const at = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);
const first = (list: (string | undefined | null)[]): string | null => list.filter((x): x is string => !!x && Number.isFinite(at(x))).sort()[0] ?? null;

/** What they connected, as Merlin has it saved now. Names, tokens and what is in each stay where they are. */
export function appsOf(state: State, id: string, nowMs: number): AppOn[] {
  const s = state as State & { paths?: Record<string, { linkedin?: { at?: string }; csv?: { at?: string } }>; granola?: Record<string, { connectedAt?: string; badAt?: string }>; clay?: Record<string, { connectedAt?: string; badAt?: string }> };
  const row = (key: AppOn["key"], x: { at?: string; bad?: unknown } | null | undefined, more: Partial<AppOn> = {}): AppOn => ({ key, on: !!x && !x.bad, at: x?.at ?? null, ...(x?.bad ? { broken: true as const } : {}), ...more });
  const g = [s.network?.[id]?.google, s.network?.[id]?.gmail].filter((x) => !!x);
  const ok = g.filter((x) => x.status !== "reconnect");
  const slack = s.integrations?.members?.[id]?.slack;
  const [gr, cl, files] = [s.granola?.[id], s.clay?.[id], s.paths?.[id]];
  const grants = (s.connector?.grants ?? []).filter((x) => x.memberId === id && Date.parse(x.refresh.exp) > nowMs);
  const brands = [...new Set(grants.map((x) => appOf(x, s.connector!.clients.find((c) => c.id === x.clientId))).filter((x) => !!x))].sort().reverse();
  return [
    row("google", g.length ? { at: first((ok.length ? ok : g).map((x) => x.connectedAt)) ?? undefined, bad: !ok.length } : null),
    row("linkedin", files?.linkedin),
    row("csv", files?.csv),
    row("slack", slack && { at: slack.addedAt, bad: slack.broken }),
    row("granola", gr && { at: gr.connectedAt, bad: gr.badAt }),
    row("clay", cl && { at: cl.connectedAt, bad: cl.badAt }),
    row("agent", grants.length ? { at: first(grants.map((x) => x.createdAt)) ?? undefined } : null, brands.length ? { brands } : {}),
  ];
}

type Did = Partial<Record<DoneKey, string | true>>;
/** Everything a member did, with its first date when one is kept. For this file alone: what leaves it goes by isPriv. */
function didOf(s: State, id: string, email: string | null | undefined, byMember: { fact: Map<string, string>; spent: Map<string, string>; opened: Set<string> }): Did {
  const out: Did = {};
  const put = (k: DoneKey, yes: unknown, when?: string | null) => {
    if (yes) out[k] = when || true;
  };
  const st = T.startedOf(s, id, email);
  const deals = s.pipeline?.[id]?.entries ?? [];
  const day = (k: "sent" | "replied" | "meeting" | "proposal" | "won") => first(deals.map((e) => e.dates?.[k]));
  put("setup", s.profiles[id]?.onboarded);
  put("open", byMember.opened.has(id), s.firstOpen?.[id]);
  put("save", deals.length, first(deals.map((e) => e.createdAt)));
  put("warm", st.explored);
  const apps = appsOf(s, id, 0);
  const since = (...keys: AppOn["key"][]) => first(apps.filter((x) => keys.includes(x.key)).map((x) => x.at));
  put("google", st.google, since("google"));
  put("linkedin", st.linkedin, since("linkedin", "csv"));
  put("invite", st.invite, first([...(s.grow?.invites ?? []), ...(s.peers?.invites ?? []), ...(s.seatInvites ?? [])].filter((x) => x.by === id).map((x) => x.at)));
  put("fact", byMember.fact.has(id), byMember.fact.get(id));
  put("credits", byMember.spent.has(id), byMember.spent.get(id));
  put("email", st.emailFound);
  put("note", day("sent"), day("sent"));
  put("reply", day("replied"), day("replied"));
  put("meeting", day("meeting"), day("meeting"));
  put("proposal", day("proposal"), day("proposal"));
  put("won", day("won"), day("won"));
  return out;
}

interface Row {
  m: Member;
  joined: string | null;
  seen: string | null;
  open: boolean;
  did: Did;
  moves: number[];
  true: Stage;
  /** Moved a deal in 3 of the last 4 weeks, whatever their plan. */
  habit: boolean;
  p: Person;
}
interface Kept {
  a: Admin3;
  page: (pub: string) => PersonPage | null;
}

/** The people and the counts. `newest`: each one's newest recorded visit (lib/steps/read.ts). `pause` gives the thread back between slices of people. */
export async function countPeople(seed: Pick<Seed, "members">, state: State, r: PortalReport, nowMs: number, pause?: (() => Promise<unknown> | unknown) | null, newest: ReadonlyMap<string, Span> = new Map()): Promise<Kept> {
  const s = metricsState(state, seed.members);
  const tests = testAccountIds(seed.members, state);
  const recs = new Map(s.members.map((m) => [m.id, m]));
  const opened = openedMembers(s);
  const fact = new Map<string, string>();
  const spent = new Map<string, string>();
  const facts = new Map<string, number>();
  const credit = new Map<string, { earned: number; spent: number }>();
  for (const l of s.ledger) {
    if (l.undone) continue;
    const c = credit.get(l.memberId) ?? { earned: 0, spent: 0 };
    if (l.delta > 0) c.earned += l.delta;
    else c.spent -= l.delta;
    credit.set(l.memberId, c);
    const map = countsAsAdded(l) ? fact : l.reason === "unlock" && l.delta < 0 ? spent : null;
    if (map === fact) facts.set(l.memberId, (facts.get(l.memberId) ?? 0) + 1);
    if (map && !(map.get(l.memberId)! <= l.at)) map.set(l.memberId, l.at);
  }
  await pause?.();
  await pause?.();
  const why = new Map(r.attention.map((x) => [x.memberId, x]));
  // New York's weeks: every time is read by its clock first (lib/nyTime.ts).
  const monday = weekStart(nyWall(nowMs));
  const members = new Map([...seed.members, ...s.members].map((m) => [m.id, m]));
  const rows: Row[] = [];
  let k = 0;
  for (const [id, m] of members) {
    if (tests.has(id) || s.closures?.[id]) continue;
    const rec = recs.get(id);
    // The first member list counts once they have been here.
    if (!rec && !s.seen[id]) continue;
    if (++k % SLICE === 0) await pause?.();
    const open = namedStepsOk(state, id, nowMs);
    const did = didOf(s, id, m.email, { fact, spent, opened });
    const moves = (s.pipeline?.[id]?.entries ?? []).flatMap(advanceTimes).filter((t) => t <= nowMs);
    const plan = planLabel(s.billing?.members[id], nowMs);
    const weeks = new Set(moves.filter((t) => t > nowMs - 4 * WEEK).map((t) => Math.floor((nowMs - t) / WEEK)));
    const paying = plan === "Pro" || plan === "Ultra";
    const stage: Stage = paying ? 4 : weeks.size >= 3 ? 3 : did.save ? 2 : did.setup ? 1 : 0;
    const joined = rec?.at ?? null;
    const seen = lastVisitAt(s.seen[id], newest.get(id));
    const pub = T.pubId(id);
    const pic = s.profiles[id]?.picture;
    const talk = why.get(pub);
    const isNew = !!joined && nowMs - at(joined) < 2 * DAY;
    const inviter = rec?.referredBy && members.get(rec.referredBy);
    rows.push({
      m, joined, seen, open, did, moves, true: stage, habit: weeks.size >= 3,
      p: {
        id: pub,
        name: s.profiles[id]?.displayName || m.name,
        role: m.title ?? "",
        pic: pic?.kind === "set" && avIndexOk(pic.n) ? pic.n : avatarIndex(id),
        joined,
        seen,
        plan,
        stage: open || paying ? stage : did.setup ? 1 : 0,
        open,
        line: lineOf(did, open),
        talk: talk ? { kind: talk.kind, why: talk.kind === "wall" ? "Ran out of credits" : /Quiet$/.test(talk.kind) && seen ? `${talk.kind === "proQuiet" ? "Paying, but no" : "No"} visit in ${Math.floor((nowMs - at(seen)) / DAY)} days` : talk.why } : isNew ? { kind: "new", why: "Joined in the last two days" } : null,
        src: !rec ? "First member list" : rec.beta ? betaWords(rec.beta.src) : inviter ? "Invite" : rec.sentFrom ? "Sent with Merlin" : "Signed up, source not known",
        kind: signKindOf(s.billing?.members[id], rec?.beta),
      },
    });
  }
  await pause?.();
  const ids = (f: (x: Row) => boolean): string[] => rows.filter(f).map((x) => x.p.id);
  const named = (f: (x: Row) => boolean): Count => {
    const who = ids(f);
    return { n: who.length, who };
  };
  const allOpen = rows.every((x) => x.open);
  const someOpen = rows.some((x) => x.open);
  /**
   * A private total. Nobody may be named: everyone. Some may: those not named are counted with them only as a group too large
   * to point to one (countFor), else left out, since taking the named away from the total would say what the few others did.
   */
  const total = (of: Row[], f: (x: Row) => boolean): number => {
    if (!someOpen) return of.filter(f).length;
    const rest = of.filter((x) => !x.open);
    return of.filter((x) => x.open && f(x)).length + (countFor(rest.filter(f).length, rest.length) ?? 0);
  };
  /** A private count, with the people behind it who may be named. */
  const quietly = (f: (x: Row) => boolean): Count => ({ n: total(rows, f), who: someOpen ? ids((x) => x.open && f(x)) : null });
  const since = (iso: string | null, t: number) => nyWall(at(iso)) >= t && at(iso) <= nowMs;
  const counts: Record<string, Count> = {
    new: named((x) => since(x.joined, monday)),
    here: named((x) => since(x.seen, monday)),
    quiet: named((x) => !(nowMs - at(x.seen) < QUIET_AFTER_DAYS * DAY) && !(nowMs - at(x.joined) < QUIET_AFTER_DAYS * DAY)),
    talk: named((x) => !!x.p.talk),
    wall: named((x) => x.p.talk?.kind === "wall"),
    nothing: named((x) => !!x.joined && !x.did.open),
    invited: named((x) => since(x.joined, monday) && x.p.src === "Invite"),
    ready: named((x) => x.p.talk?.kind === "wall" || x.p.talk?.kind === "trialEnding"),
    paying: named((x) => x.p.plan === "Pro" || x.p.plan === "Ultra"),
    trial: named((x) => x.p.plan === "Trial"),
    free: named((x) => x.p.plan === "Free"),
    paused: named((x) => x.p.plan === "Paused"),
    st0: named(() => true),
    st1: named((x) => !!x.did.setup),
    st2: quietly((x) => !!x.did.save),
    st3: quietly((x) => x.habit),
    st4: named((x) => x.true >= 4),
  };
  for (const key of KEYS) if (isPriv(key)) counts[`did:${key}`] = quietly((x) => !!x.did[key]);
  counts.moved = quietly((x) => x.moves.some((t) => nyWall(t) >= monday));
  // Finished set-up counts whoever went further: that would name a pipeline step for someone who skipped set-up.
  if (counts.st1.n !== rows.filter((x) => x.did.setup || x.p.stage === 4).length) counts.st1 = { n: counts.st1.n, who: null };

  const sources: Admin3["sources"] = [];
  for (const label of [...new Set(rows.map((x) => x.p.src))]) {
    const of = rows.filter((x) => x.p.src === label);
    const n = total(of, (x) => !!x.did.save);
    const key = `src:${sources.length}`;
    counts[key] = { n: of.length, who: of.map((x) => x.p.id) };
    sources.push({ key, label, n: of.length, first: of.every((x) => x.open) ? n : of.some((x) => x.open) && n ? n : countFor(n, of.length) });
  }
  sources.sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  const wall = new Date(nyWall(nowMs));
  const spans: Record<SignSpan, number> = { week: monday, month: Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), 1), all: -Infinity };
  const signs: Admin3["signs"] = (["standard", "founding", "beta", "none"] as const).flatMap((kind) => {
    if (!rows.some((x) => x.p.kind === kind)) return [];
    const n = {} as Record<SignSpan, number>;
    for (const span of SIGN_SPANS) {
      const c = named((x) => x.p.kind === kind && (span === "all" || since(x.joined, spans[span])));
      counts[`sign:${kind}:${span}`] = c;
      n[span] = c.n;
    }
    counts[`paid:${kind}`] = named((x) => x.p.kind === kind && x.true === 4);
    return [{ kind, n, paying: counts[`paid:${kind}`].n }];
  });
  for (const v of r.network.inviters) counts[`by:${v.memberId}`] = named((x) => { const by = recs.get(x.m.id)?.referredBy; return !!by && T.pubId(by) === v.memberId; });

  const firstSave = (x: Row) => (typeof x.did.save === "string" ? at(x.did.save) : NaN);
  const before = (t: number) => nyWall(t) >= monday - WEEK && nyWall(t) <= nyWall(nowMs) - WEEK;
  const moved = Array.from({ length: 6 }, (_, i) => monday - (5 - i) * WEEK).map((w) => ({ week: new Date(w).toISOString().slice(0, 10), n: total(rows, (x) => x.moves.some((t) => nyWall(t) >= w && nyWall(t) < w + WEEK)) }));
  const old = rows.filter((x) => x.joined && nowMs - at(x.joined) >= 2 * WEEK);
  const stay = old.filter((x) => since(x.seen, monday));
  const stayOpen = stay.every((x) => x.open);
  const stayed = stay.length >= GROUP_MIN
    ? { of: stay.length, did: KEYS.flatMap((key) => { const n = isPriv(key) ? total(stay, (x) => !!x.did[key]) : stay.filter((x) => x.did[key]).length; const say = isPriv(key) && !stayOpen ? countFor(n, stay.length) : n; return say ? [{ key, n: say }] : []; }).sort((a, b) => b.n - a.n).slice(0, 6) }
    : null;
  const cohorts: Admin3["cohorts"] = [];
  for (let w = monday - 5 * WEEK; w <= monday; w += WEEK) {
    const of = rows.filter((x) => nyWall(at(x.joined)) >= w && nyWall(at(x.joined)) < w + WEEK);
    const here: number[] = [];
    for (let v = w; v <= monday; v += WEEK) here.push(of.filter((x) => v === w || nyWall(at(x.p.seen)) >= v).length);
    if (of.length) cohorts.push({ week: new Date(w).toISOString().slice(0, 10), joined: of.length, here });
  }
  rows.sort((a, b) => (b.p.seen ?? "").localeCompare(a.p.seen ?? "") || a.p.name.localeCompare(b.p.name));

  const a: Admin3 = {
    at: new Date(nowMs).toISOString(),
    people: rows.map((x) => x.p),
    hidden: r.testCount,
    counts,
    week: {
      from: new Date(monday).toISOString().slice(0, 10),
      moved,
      newBefore: rows.filter((x) => before(at(x.joined))).length,
      first: total(rows, (x) => nyWall(firstSave(x)) >= monday && firstSave(x) <= nowMs),
      firstBefore: total(rows, (x) => before(firstSave(x))),
    },
    did: Object.fromEntries(KEYS.map((key) => [key, isPriv(key) ? total(rows, (x) => !!x.did[key]) : rows.filter((x) => x.did[key]).length])) as Record<DoneKey, number>,
    stayed,
    cohorts,
    sources,
    signs,
    inviters: r.network.inviters.map((v) => ({ id: v.memberId, name: v.name, sent: v.sent, joined: v.joined })),
    invites: { sent: r.network.invites.invited, joined: r.network.invites.accepted },
    pods: r.network.podsActive,
    allOpen,
    someOpen,
  };
  const counted = new Set(rows.map((x) => x.m.id));
  const byPub = new Map(rows.map((x) => [x.p.id, x]));
  const page = (pub: string): PersonPage | null => {
    const x = byPub.get(pub);
    if (!x) return null;
    const may = KEYS.filter((key) => x.open || !isPriv(key));
    const by = recs.get(x.m.id)?.referredBy;
    const inviter = by && members.get(by);
    const c = credit.get(x.m.id) ?? { earned: 0, spent: 0 };
    const sent = sendsOf(s).filter((v) => v.by === x.m.id);
    const o = at(s.firstOpen?.[x.m.id]) - at(x.joined);
    const links = x.open ? [...linksFor(seed as Seed, state, x.m, ["asked", "invited"])].map(([id, l]) => ({ row: byPub.get(T.pubId(id)), l })).filter((v) => !!v.row) : [];
    // Who joined from whose invite was always Admin's to see. Any other connection is named only when both may be.
    const named = links.filter((v) => v.row!.open || v.l.why === "invited").map((v) => ({ id: v.row!.p.id, at: v.l.since })).sort((a, b) => b.at.localeCompare(a.at));
    return {
      ...x.p,
      email: x.m.email ?? null,
      apps: x.open ? appsOf(state, x.m.id, nowMs) : null,
      links: x.open ? { named, more: links.length - named.length } : null,
      invites: everyInvite(seed, state, tests, x.m.id).map((v) => ({ at: v.at, to: v.to, how: v.how, status: v.status, joined: v.joinedId && byPub.has(v.joinedId) ? v.joinedId : null })),
      by: inviter && !s.closures?.[inviter.id] && !tests.has(inviter.id) ? { id: T.pubId(inviter.id), name: s.profiles[inviter.id]?.displayName || inviter.name } : null,
      trialEnds: x.p.plan === "Trial" ? s.billing?.members[x.m.id]?.trialEndsAt ?? null : null,
      credits: { ...c, now: c.earned - c.spent },
      facts: facts.get(x.m.id) ?? 0,
      invited: sent.length ? { sent: sent.length, joined: new Set(sent.map((v) => v.joined).filter((v) => !!v && counted.has(v))).size } : null,
      firstOpen: o >= 0 ? Math.round(o / 60_000) : null,
      done: may.filter((key) => x.did[key]).map((key) => ({ key, at: typeof x.did[key] === "string" ? (x.did[key] as string) : null })),
      todo: may.filter((key) => !x.did[key]),
      dealsMoved: x.open ? x.moves.length : null,
    };
  };
  return { a, page };
}

/** The furthest thing that may be said about them. */
function lineOf(did: Did, open: boolean): string {
  const order: DoneKey[] = ["won", "proposal", "meeting", "reply", "note", "warm", "save", "email", "google", "linkedin", "invite", "fact", "credits", "open", "setup"];
  const k = order.find((x) => did[x] && (open || !isPriv(x)));
  return k ? DONE_WORDS[k] : "Signed up";
}

/* ---------- for admins ---------- */

const KEEP_MS = 60_000;
const kept = new WeakMap<State, { seed: Seed; env: string; at: number; p: Promise<Kept> }>();
async function forAdmin(token: string | null, nowMs: number): Promise<Kept> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  if (!isAdmin(memberByToken(seed, token, s))) throw new ActionError(NOT_ADMIN_PORTAL);
  const env = process.env.RN_ADMIN_EMAILS || "";
  const hit = isCommittedState(s) ? kept.get(s) : undefined;
  if (hit && hit.seed === seed && hit.env === env && nowMs >= hit.at && nowMs - hit.at < KEEP_MS) return hit.p;
  const p = Promise.all([portalFor(token, nowMs), newestVisits(nowMs)]).then(([r, v]) => countPeople(seed, s, r, nowMs, () => new Promise((f) => setImmediate(f)), v));
  if (isCommittedState(s)) {
    kept.set(s, { seed, env, at: nowMs, p });
    p.catch(() => kept.get(s)?.p === p && kept.delete(s));
  }
  return p;
}
/** Everyone and every count. */
export const peopleFor = async (token: string | null, nowMs = Date.now()): Promise<Admin3> => (await forAdmin(token, nowMs)).a;
/** One person's page. */
export async function personFor(token: string | null, id: unknown, nowMs = Date.now()): Promise<PersonPage> {
  const p = (await forAdmin(token, nowMs)).page(String(id ?? ""));
  if (!p) throw new ActionError("That person isn't counted in Admin: a test account, a closed one, or gone.");
  return p;
}
