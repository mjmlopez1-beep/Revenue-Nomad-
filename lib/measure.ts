/**
 * Measurement and outcome capture (the PMF logic doc: "Measurement" and "F8 Outcome loop").
 *
 * Two things live here, both counted for the admin and never shown to another member:
 *
 *  1. The member funnel (State.measure[memberId], MemberMeasure): when each step of the journey first
 *     happened, kept only where no other part of the state already says it for good. A step that the
 *     state already records exactly (an invite's join, a lead passed, a paid plan) is read from there
 *     at count time (cohortFunnel), so there is one source of truth. A step whose records can go away
 *     (a network disconnected, a deal taken out of the pipeline) is stamped here the moment it happens
 *     (syncMember, run by lib/table.ts on every commit that changed that member's pipeline, moves,
 *     network or files). Steps whose feature is not built yet (the first win reveal, the three best,
 *     Today cleared, a passed lead's page, the public tools) have their recorder here and count as
 *     "Not built yet" (STEP_BUILT), never as a zero.
 *
 *  2. Outcome records (State.outcomes[memberId], OutcomeRec): one per member and company, for each
 *     company Merlin recommended to them or that they put in their pipeline. What was showing when it
 *     was recommended (a compact snapshot of what the ranker used), the way in offered and whether it
 *     was used, their feedback, each pipeline stage reached with its date, whether the deal began as a
 *     recommendation, and how it ended or that it is still open. A Lost deal carries the member's
 *     one-tap reason, a Won deal the seat, hours a week and start month, each asked once. Capture
 *     only: nothing here ranks anything yet, and nothing here is read for another member. A rate or an
 *     amount is never copied in. Company ids are internal and never leave the server.
 *
 * Pure: no I/O and relative imports only. Every function takes the state it reads or changes.
 */
import type { PlanRecord } from "./plan";

const DAY = 86_400_000;
const dayOf = (iso: string) => iso.slice(0, 10);
const ms = (iso: string | undefined | null) => (iso ? Date.parse(iso) : NaN);
const isoOf = (t: number) => new Date(t).toISOString();

/* ---------- what is stored ---------- */

/** A door that says at sign-up where the member came from. Invites are read from the member's own record. */
export type SignupDoor = "lead" | "tool";
export type SignupSource = "invite" | "lead" | "tool" | "direct";

/** State.measure[memberId]. Times are ISO. Every field is optional: an old state file has none. */
export interface MemberMeasure {
  /** Signed up through a passed lead's page or a public tool (noteSignup). Absent: an invite (read from the member's record) or direct. */
  src?: SignupDoor;
  /** Connected a network: the first Google connect or connections file, stamped once (the connection itself can be removed later). */
  net?: string;
  /** Saw the first win: when the reveal was first shown, and its headline count. */
  win?: { at: string; n: number };
  /** Opened the three best: the first tap. */
  best?: string;
  /** Made a first move: the first note sent, deal added or stage moved by the member, or a move marked done. */
  move?: string;
  /** The first move on a later UTC day than `move`. "Came back" is this within BACK_DAYS of `move`. */
  move2?: string;
  /** Cleared Today: the first day every move was done, the last such day, and how many days in all. */
  clear?: { at: string; last: string; n: number };
  /** Got a meeting: the first deal that began as a recommendation and reached Meeting. */
  meet?: string;
  /** The last screen seen before starting checkout (a short name, never an address with an id), and when. */
  pay?: { from: string; at: string };
}

/** Where a recommendation was shown. */
export const SURFACES = ["home", "moves", "find", "email", "slack", "ball"] as const;
export type Surface = (typeof SURFACES)[number];
export const SURFACE_WORDS: Record<Surface, string> = {
  home: "Home's moves",
  moves: "todays_moves",
  find: "find_clients",
  email: "Crystal Ball email",
  slack: "Crystal Ball in Slack",
  ball: "Crystal Ball page",
};

/** What was showing when Merlin recommended the company: what the ranker used, compact. */
export interface ShownSignals {
  /** The signal kinds at the company (lib/radar RadarKind), strongest first, or find_clients' bucket ("hiring", "no-function-yet"). */
  k: string[];
  /** The band: High, Medium or Low. */
  b?: "H" | "M" | "L";
  /** When a hire is likely, months from now [from, to]. */
  h?: [number, number];
  /** An open role in the member's function was showing. */
  hire?: 1;
}
/** The way in offered (lib/moves.ts Way kinds, "path" for a route from Your way in, "none"), the move's own action, and when it was used. */
export interface ShownWay {
  k: string;
  do?: string;
  /** When the member sent through the move itself (ISO), and by which channel. */
  used?: string;
  ch?: string;
}

/** The stages an outcome keeps a date for. */
export const OUTCOME_STAGES = ["sent", "replied", "meeting", "proposal", "won", "lost"] as const;
export type OutcomeStage = (typeof OUTCOME_STAGES)[number];
/** How it ended. Absent: open (in the pipeline and in play) or never taken up. */
export type OutcomeEnd = "won" | "lost" | "notnow" | "quiet" | "out";

/** Why a deal was lost: the member's one tap. */
export const LOST_WHYS = ["budget", "fulltime", "someone", "quiet", "fit"] as const;
export type LostWhy = (typeof LOST_WHYS)[number];
/** The buttons' words (2 to 4 words each), and the admin's row labels. */
export const LOST_WORDS: Record<LostWhy, string> = { budget: "No budget", fulltime: "Hired full time", someone: "Chose someone else", quiet: "Went quiet", fit: "Not a fit" };
export const isLostWhy = (v: unknown): v is LostWhy => typeof v === "string" && (LOST_WHYS as readonly string[]).includes(v);

/** State.outcomes[memberId][]. One per company. */
export interface OutcomeRec {
  /** Internal company id. */
  c: string;
  /** When the record began: the first showing, or the deal or feedback that came with no showing on record. */
  at: string;
  /** Where Merlin showed it as a recommendation. Absent: never shown on record (a deal the member added themselves, or from before this was kept). */
  on?: Surface[];
  sig?: ShownSignals;
  way?: ShownWay;
  /** The member's feedback: Crystal Ball's "Not for me" reason (lib/radar/out.ts), or a move marked done or snoozed. */
  fb?: { v: string; at: string };
  /** The pipeline entry it became (PipelineEntry.id). */
  e?: string;
  /** The deal began as a recommendation: it was shown before the deal started, or it started from a move or a Crystal Ball company. */
  rec?: 1;
  /** Each stage reached, with its date (the entry's own dates while it is in the pipeline). */
  st?: Partial<Record<OutcomeStage, string>>;
  end?: OutcomeEnd;
  /** Lost: the reason, asked once. "skip": asked and passed over. */
  lost?: { why: LostWhy | "skip"; at: string };
  /** Won: the seat, hours a week and start month (YYYY-MM), asked once. `skip`: asked and passed over. `t`: read from the deal's saved terms, not typed here. */
  won?: { seat?: string; hours?: number; start?: string; at: string; skip?: 1; t?: 1 };
}

/** At most this many outcome records a member: past it the oldest never taken up go first, then the oldest closed. */
export const OUTCOMES_MAX = 400;
/** "Came back": a second day with a move within this many days of the first. */
export const BACK_DAYS = 7;

/* ---------- the parts of the state this reads (lib/table.ts State fits it) ---------- */

interface EntryLike {
  id: string;
  companyId: string;
  stage: string;
  channel?: string;
  source?: string;
  dates?: Partial<Record<string, string>>;
  via?: Partial<Record<string, string>>;
  won?: { hours: number | null; start: string | null; at: string };
  pitch?: string;
  createdAt: string;
}
interface IntroLike {
  introducer?: { memberId?: string };
  status?: string;
  madeAt?: string;
}
export interface MeasureState {
  members: { id: string; at: string; referredBy?: string }[];
  measure?: Record<string, MemberMeasure>;
  outcomes?: Record<string, OutcomeRec[]>;
  pipeline?: Record<string, { entries?: EntryLike[]; intros?: IntroLike[] } | undefined>;
  moves?: Record<string, { done?: Record<string, string>; snoozed?: Record<string, string> } | undefined>;
  network?: Record<string, { google?: { connectedAt?: string }; gmail?: { connectedAt?: string } } | undefined>;
  paths?: Record<string, { linkedin?: { at?: string }; csv?: { at?: string }; lix?: { at?: string } } | undefined>;
  radar?: { members?: Record<string, { out?: Record<string, { r: string; at: string }> } | undefined> };
  peers?: { passes?: { by: string; to?: string; at: string }[] };
  pods?: { list?: { asks?: { to: string; status: string }[]; board?: { cards?: { fromInside?: boolean; by: string }[] } }[] };
  grow?: { invites?: { by: string; joined?: string }[] };
  seatInvites?: { by: string; claimedBy?: string }[];
  inviteJoins?: { by: string; invitee: string }[];
  billing?: { members: Record<string, PlanRecord | undefined> };
}

const mine = (s: MeasureState, id: string): MemberMeasure => ((s.measure ??= {})[id] ??= {});

/* ---------- recorders: each is safe to call again (it writes once) ---------- */

/** A member signed up through a passed lead's page or a public tool. An invite needs no call: the member's record says it. */
export function noteSignup(s: MeasureState, memberId: string, door: SignupDoor): boolean {
  const m = mine(s, memberId);
  if (m.src) return false;
  m.src = door;
  return true;
}

/** The first win reveal was shown, with its headline count. Kept from the first showing only. */
export function noteFirstWin(s: MeasureState, memberId: string, count: number, nowMs: number): boolean {
  const m = mine(s, memberId);
  if (m.win) return false;
  m.win = { at: isoOf(nowMs), n: Math.max(0, Math.floor(Number(count) || 0)) };
  return true;
}

/** "Show my 3 best" was tapped. The first tap only. */
export function noteThreeBest(s: MeasureState, memberId: string, nowMs: number): boolean {
  const m = mine(s, memberId);
  if (m.best) return false;
  m.best = isoOf(nowMs);
  return true;
}

/** Every move on Today was done. Counted once a UTC day. */
export function noteTodayCleared(s: MeasureState, memberId: string, nowMs: number): boolean {
  const m = mine(s, memberId);
  const at = isoOf(nowMs);
  if (m.clear && dayOf(m.clear.last) === dayOf(at)) return false;
  m.clear = m.clear ? { at: m.clear.at, last: at, n: m.clear.n + 1 } : { at, last: at, n: 1 };
  return true;
}

/** The screens checkout can start from, as short names. Anything else is "other": an address is never kept. */
export const PAY_SCREENS = ["plans", "trial", "home", "companies", "company", "pipeline", "crystal", "network", "pods", "proposals", "contracts", "credits", "settings", "agent", "email", "other"] as const;
export type PayScreen = (typeof PAY_SCREENS)[number];
export const cleanPayScreen = (v: unknown): PayScreen => {
  const x = String(v ?? "").toLowerCase().replace(/[^a-z]/g, "").slice(0, 20);
  return (PAY_SCREENS as readonly string[]).includes(x) ? (x as PayScreen) : "other";
};

/** Checkout started from `from`. The last one before the member first pays is the one kept: nothing is written once they have paid. */
export function notePayScreen(s: MeasureState, memberId: string, from: unknown, nowMs: number): boolean {
  if (s.billing?.members[memberId]?.paidSince) return false;
  const m = mine(s, memberId);
  const screen = cleanPayScreen(from);
  if (m.pay?.from === screen && nowMs - ms(m.pay.at) < DAY) return false;
  m.pay = { from: screen, at: isoOf(nowMs) };
  return true;
}

/* ---------- recommendations shown ---------- */

export interface ShownItem {
  /** Internal company id. */
  c: string;
  sig?: ShownSignals;
  way?: ShownWay;
}

const bandLetter = (b: string | undefined | null): "H" | "M" | "L" | undefined => (b === "High" ? "H" : b === "Medium" ? "M" : b === "Low" ? "L" : undefined);
/** A compact snapshot from what a surface has: signal kinds, the band in a word, the horizon, an open role. */
export function shownSignals(o: { kinds?: readonly string[]; band?: string | null; h?: readonly number[] | null; hiring?: boolean }): ShownSignals {
  const b = bandLetter(o.band);
  const h = o.h && o.h.length === 2 && o.h.every((n) => Number.isFinite(n)) ? ([Math.round(o.h[0]), Math.round(o.h[1])] as [number, number]) : undefined;
  return { k: [...new Set((o.kinds ?? []).map((k) => String(k).slice(0, 24)))].slice(0, 6), ...(b ? { b } : {}), ...(h ? { h } : {}), ...(o.hiring ? { hire: 1 as const } : {}) };
}

/** Whether noteShown would write anything: a company not recorded yet, or one not yet shown on this surface. */
export function shownNeeds(s: MeasureState, memberId: string, items: ShownItem[], surface: Surface): boolean {
  if (!items.length) return false;
  const by = new Map((s.outcomes?.[memberId] ?? []).map((r) => [r.c, r]));
  return items.some((x) => !by.get(x.c)?.on?.includes(surface));
}

/**
 * Merlin showed these companies to the member as recommendations on `surface`. One record per member and
 * company: the first showing keeps what was showing then; a later showing adds only its surface. Returns
 * how many records were added or changed.
 */
export function noteShown(s: MeasureState, memberId: string, items: ShownItem[], surface: Surface, nowMs: number): number {
  if (!items.length) return 0;
  const list = ((s.outcomes ??= {})[memberId] ??= []);
  const by = new Map(list.map((r) => [r.c, r]));
  const at = isoOf(nowMs);
  let n = 0;
  for (const x of items) {
    if (!x.c) continue;
    const r = by.get(x.c);
    if (!r) {
      const rec: OutcomeRec = { c: x.c, at, on: [surface], ...(x.sig ? { sig: x.sig } : {}), ...(x.way ? { way: x.way } : {}) };
      list.push(rec);
      by.set(x.c, rec);
      n++;
      continue;
    }
    if (r.on?.includes(surface)) continue;
    // The first showing on record of a company the member already had a deal or feedback at: what is showing now is kept.
    if (!r.on?.length) {
      if (x.sig && !r.sig) r.sig = x.sig;
    }
    if (x.way && !r.way) r.way = x.way;
    r.on = [...(r.on ?? []), surface];
    n++;
  }
  if (n) trim(s, memberId);
  return n;
}

/** Keep a member's records within OUTCOMES_MAX: the oldest never taken up go first, then the oldest that ended. */
function trim(s: MeasureState, memberId: string): void {
  const list = s.outcomes?.[memberId];
  if (!list || list.length <= OUTCOMES_MAX) return;
  let over = list.length - OUTCOMES_MAX;
  const drop = new Set<OutcomeRec>();
  const oldest = (keep: (r: OutcomeRec) => boolean) => {
    for (const r of [...list].filter(keep).sort((a, b) => a.at.localeCompare(b.at))) {
      if (over <= 0) return;
      drop.add(r);
      over--;
    }
  };
  oldest((r) => !r.e);
  oldest((r) => !drop.has(r) && !!r.end);
  oldest((r) => !drop.has(r));
  s.outcomes![memberId] = list.filter((r) => !drop.has(r));
}

/* ---------- the sync: what the member's own records say, stamped and mirrored ---------- */

/** A stage the member moved themselves in Merlin (a note used, a message, their own tap, a proposal sent). */
const OWN_VIA = new Set(["note", "message", "you", "proposal"]);
/** A deal Merlin opened by itself (an email seen in Gmail, a lead a peer passed) is not the member's move until they act on it. */
const NOT_OWN_SOURCE = new Set(["gmail", "peer"]);
/** A deal that started from a recommendation: today's move, or a note to a company in their Crystal Ball. */
const REC_SOURCE = new Set(["move", "crystal"]);
const END_OF: Record<string, OutcomeEnd> = { won: "won", lost: "lost", notnow: "notnow", quiet: "quiet" };
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Every time the member did something that counts as a move, from what their pipeline and move log keep. */
function moveTimes(s: MeasureState, id: string): string[] {
  const out: string[] = [];
  for (const e of s.pipeline?.[id]?.entries ?? []) {
    if (e.createdAt && !NOT_OWN_SOURCE.has(e.source ?? "")) out.push(e.createdAt);
    for (const [stage, at] of Object.entries(e.dates ?? {})) if (at && OWN_VIA.has(e.via?.[stage] ?? "")) out.push(at);
  }
  for (const at of Object.values(s.moves?.[id]?.done ?? {})) if (at) out.push(at);
  return out.filter((t) => Number.isFinite(ms(t))).sort();
}

/**
 * Bring one member's measure and outcome records up to date with their own pipeline, move log, network,
 * files and Crystal Ball feedback. Writes only what changed, so running it again changes nothing.
 * lib/table.ts runs it inside every commit that changed one of those for the member, so each stamp is
 * made at the moment the thing happened; the first run on an old state file is the backfill.
 */
export function syncMember(s: MeasureState, id: string, nowMs: number): boolean {
  let changed = false;
  const had = s.measure?.[id];
  const m: MemberMeasure = { ...(had ?? {}) };

  // Connected a network: the first Google connect or connections file.
  const net = [s.network?.[id]?.google?.connectedAt, s.network?.[id]?.gmail?.connectedAt, s.paths?.[id]?.linkedin?.at, s.paths?.[id]?.lix?.at, s.paths?.[id]?.csv?.at]
    .filter((t): t is string => !!t && Number.isFinite(ms(t)))
    .sort()[0];
  if (net && (!m.net || net < m.net)) m.net = net;

  // A first move, and the first on a later day.
  const times = moveTimes(s, id);
  if (times.length && (!m.move || times[0] < m.move)) m.move = times[0];
  if (m.move) {
    const later = times.find((t) => dayOf(t) > dayOf(m.move!));
    if (later && (!m.move2 || later < m.move2 || dayOf(m.move2) <= dayOf(m.move))) m.move2 = later;
  }

  // Outcome records, one per company, from the member's deals (the newest deal at each company).
  const entries = s.pipeline?.[id]?.entries ?? [];
  const out = s.radar?.members?.[id]?.out ?? {};
  const mv = s.moves?.[id];
  const list0 = s.outcomes?.[id] ?? [];
  const next: OutcomeRec[] = [];
  const byCo = new Map<string, OutcomeRec>();
  for (const r of list0) {
    const copy = { ...r };
    next.push(copy);
    byCo.set(r.c, copy);
  }
  const latest = new Map<string, EntryLike>();
  for (const e of entries) {
    const was = latest.get(e.companyId);
    if (!was || (e.createdAt ?? "") >= (was.createdAt ?? "")) latest.set(e.companyId, e);
  }
  const entryIds = new Set(entries.map((e) => e.id));
  for (const e of latest.values()) {
    let r = byCo.get(e.companyId);
    if (!r) {
      r = { c: e.companyId, at: e.createdAt || isoOf(nowMs) };
      next.push(r);
      byCo.set(e.companyId, r);
    }
    if (r.e !== e.id) {
      r.e = e.id;
      if (REC_SOURCE.has(e.source ?? "") || (!!r.on?.length && r.at <= (e.createdAt || ""))) r.rec = 1;
    }
    const st: Partial<Record<OutcomeStage, string>> = {};
    for (const k of OUTCOME_STAGES) if (e.dates?.[k]) st[k] = e.dates[k];
    if (!sameJson(r.st ?? {}, st)) {
      if (Object.keys(st).length) r.st = st;
      else delete r.st;
    }
    const end = END_OF[e.stage];
    if (r.end !== end) {
      if (end) r.end = end;
      else delete r.end;
    }
    // The move's own send: the way in offered was the one used.
    if (r.way && !r.way.used && e.source === "move" && e.dates?.sent) r.way = { ...r.way, used: e.dates.sent, ...(e.channel ? { ch: e.channel } : {}) };
    // Won with terms saved: the seat pitched, hours and start are read from them (never the rate), unless the member answered here.
    if (e.stage === "won" && e.won && (!r.won || r.won.t)) {
      const w = { ...(e.pitch ? { seat: e.pitch } : {}), ...(e.won.hours ? { hours: e.won.hours } : {}), ...(e.won.start ? { start: e.won.start } : {}), at: e.won.at, t: 1 as const };
      if (!sameJson(r.won, w)) r.won = w;
    }
    if (r.rec && e.dates?.meeting && (!m.meet || e.dates.meeting < m.meet)) m.meet = e.dates.meeting;
  }
  for (const r of next) {
    // A deal taken out of the pipeline: what it reached stays, and it ended there.
    if (r.e && !entryIds.has(r.e) && r.end !== "out" && r.end !== "won" && r.end !== "lost") r.end = "out";
    // Feedback: Crystal Ball's reason while it stands, else what the member did with the move.
    const o = out[r.c];
    const moveFb = mv?.done?.[r.c] ? { v: "done", at: mv.done[r.c] } : mv?.snoozed?.[r.c] ? { v: "snooze", at: mv.snoozed[r.c] } : null;
    const reason = o && o.r !== "anyway" ? { v: o.r, at: o.at } : null;
    const fb = reason ?? (r.fb && (r.fb.v === "done" || r.fb.v === "snooze") ? moveFb ?? r.fb : moveFb) ?? null;
    if (fb ? !sameJson(r.fb, fb) : !!r.fb && r.fb.v !== "done" && r.fb.v !== "snooze") {
      if (fb) r.fb = fb;
      else delete r.fb;
    }
  }
  // "Not for me" on a company with no record yet (from before this was kept): the feedback starts one.
  for (const [c, o] of Object.entries(out)) {
    if (o.r === "anyway" || byCo.has(c)) continue;
    const r: OutcomeRec = { c, at: o.at, fb: { v: o.r, at: o.at } };
    next.push(r);
    byCo.set(c, r);
  }

  if (!sameJson(had ?? {}, m)) {
    (s.measure ??= {})[id] = m;
    changed = true;
  }
  if (next.length !== list0.length || next.some((r, i) => !sameJson(r, list0[i]))) {
    // Only the records that changed are replaced, so the rest stay the objects they were.
    (s.outcomes ??= {})[id] = next.map((r, i) => (i < list0.length && sameJson(r, list0[i]) ? list0[i] : r));
    trim(s, id);
    changed = true;
  }
  return changed;
}

/**
 * The members whose pipeline, move log, network, files or Crystal Ball entry is a different object in `next`
 * than in `prev`: the ones a commit changed (lib/cow.ts shares everything a change never touched).
 */
export function changedMembers(prev: MeasureState, next: MeasureState): string[] {
  const ids = new Set<string>();
  const diff = (a: Record<string, unknown> | undefined, b: Record<string, unknown> | undefined) => {
    if (a === b || !b) return;
    for (const id of Object.keys(b)) if (b[id] !== a?.[id]) ids.add(id);
  };
  diff(prev.pipeline, next.pipeline);
  diff(prev.moves, next.moves);
  diff(prev.network, next.network);
  diff(prev.paths, next.paths);
  diff(prev.radar?.members, next.radar?.members);
  return [...ids];
}

/* ---------- the one-tap answers ---------- */

/** The outcome record for a deal: the company's record, when this deal is the one it follows. */
const recOf = (s: MeasureState, memberId: string, entry: { id: string; companyId: string }) => (s.outcomes?.[memberId] ?? []).find((r) => r.c === entry.companyId && (!r.e || r.e === entry.id)) ?? null;

/** What the deal's card still asks: why it was lost, or what was won. Each is asked once (an answer or a skip ends it). */
export function outcomeAsk(s: MeasureState, memberId: string, entry: { id: string; companyId: string; stage: string; won?: unknown }): "lost" | "won" | null {
  if (entry.stage !== "lost" && entry.stage !== "won") return null;
  const r = recOf(s, memberId, entry);
  if (entry.stage === "lost") return r?.lost ? null : "lost";
  return r?.won || entry.won ? null : "won";
}

function recFor(s: MeasureState, memberId: string, entry: { id: string; companyId: string; createdAt?: string }, nowMs: number): OutcomeRec {
  const list = ((s.outcomes ??= {})[memberId] ??= []);
  let r = list.find((x) => x.c === entry.companyId);
  if (!r) {
    r = { c: entry.companyId, at: entry.createdAt || isoOf(nowMs), e: entry.id };
    list.push(r);
  }
  return r;
}

/** The member said why a deal was lost, or passed the question over ("skip"). Kept once: a second answer changes nothing. */
export function setLostWhy(s: MeasureState, memberId: string, entry: { id: string; companyId: string; stage: string; createdAt?: string }, why: LostWhy | "skip", nowMs: number): boolean {
  if (entry.stage !== "lost") return false;
  const r = recFor(s, memberId, entry, nowMs);
  if (r.lost) return false;
  r.lost = { why, at: isoOf(nowMs) };
  return true;
}

/** What a Won answer may hold, cleaned: a seat of at most 60 characters, hours a week from 1 to 80, a start month. Or a problem in words. */
export function cleanWonWhat(raw: unknown): { what?: { seat?: string; hours?: number; start?: string }; error?: string } {
  const x = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const seat = String(x.seat ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  const hoursRaw = x.hours === undefined || x.hours === null || x.hours === "" ? null : Number(x.hours);
  if (hoursRaw !== null && (!Number.isFinite(hoursRaw) || hoursRaw <= 0 || hoursRaw > 80)) return { error: "Hours a week is a number from 1 to 80." };
  const start = x.start === undefined || x.start === null || x.start === "" ? null : String(x.start);
  if (start !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(start)) return { error: "Pick the start month." };
  if (!seat && hoursRaw === null && start === null) return { error: "Add the seat, the hours or the start month first." };
  return { what: { ...(seat ? { seat } : {}), ...(hoursRaw !== null ? { hours: Math.round(hoursRaw * 10) / 10 } : {}), ...(start ? { start } : {}) } };
}

/** The member said what they won (seat, hours a week, start month), or passed it over (null). Kept once. Never makes a seat on Merlin. */
export function setWonWhat(s: MeasureState, memberId: string, entry: { id: string; companyId: string; stage: string; createdAt?: string }, what: { seat?: string; hours?: number; start?: string } | null, nowMs: number): boolean {
  if (entry.stage !== "won") return false;
  const r = recFor(s, memberId, entry, nowMs);
  if (r.won) return false;
  r.won = what ? { ...what, at: isoOf(nowMs) } : { at: isoOf(nowMs), skip: 1 };
  return true;
}

/* ---------- housekeeping ---------- */

/** A closed account's measure and outcomes, gone. */
export function forgetMember(s: MeasureState, memberId: string): void {
  if (s.measure) delete s.measure[memberId];
  if (s.outcomes) delete s.outcomes[memberId];
}

/** A company folded into another, or removed (`to` null): each member's record follows, and the survivor's own record wins. */
export function moveCompany(s: MeasureState, from: string, to: string | null): void {
  for (const [id, list] of Object.entries(s.outcomes ?? {})) {
    if (!list.some((r) => r.c === from)) continue;
    const has = to ? list.some((r) => r.c === to) : true;
    s.outcomes![id] = has ? list.filter((r) => r.c !== from) : list.map((r) => (r.c === from ? { ...r, c: to! } : r));
  }
}

/* ---------- the admin's funnel by weekly sign-up group: counts only ---------- */

export const FUNNEL_STEPS = [
  "signed", "invite", "lead", "tool", "direct", "net", "win", "best", "move", "back", "clear", "gave", "invited", "joined", "meet", "paid", "d30", "d60", "d90",
] as const;
export type CohortStep = (typeof FUNNEL_STEPS)[number];
export const STEP_LABEL: Record<CohortStep, string> = {
  signed: "Signed up",
  invite: "From an invite",
  lead: "From a passed lead",
  tool: "From a public tool",
  direct: "Direct",
  net: "Connected a network",
  win: "Saw the first win",
  best: "Opened the three best",
  move: "Made a first move",
  back: "Came back",
  clear: "Cleared Today",
  gave: "Gave",
  invited: "Invited",
  joined: "An invite joined",
  meet: "Got a meeting",
  paid: "Upgraded",
  d30: "Paying at 30 days",
  d60: "Paying at 60 days",
  d90: "Paying at 90 days",
};
/** Steps whose feature exists today. The rest have their recorder ready and read "Not built yet", never 0. */
export const STEP_BUILT: Record<CohortStep, boolean> = {
  signed: true, invite: true, lead: false, tool: false, direct: true, net: true, win: false, best: false, move: true, back: true, clear: false,
  gave: true, invited: true, joined: true, meet: true, paid: true, d30: true, d60: true, d90: true,
};
export const NOT_BUILT = "Not built yet";

export interface CohortRow {
  /** The Monday (UTC) the sign-up week starts, YYYY-MM-DD. "all": every week together. */
  week: string;
  /** Null: the step's feature is not built yet. */
  n: Record<CohortStep, number | null>;
}
export interface CohortFunnel {
  rows: CohortRow[];
  all: CohortRow;
  /** The last screen seen before paying, by screen, most first. Counts only. */
  payScreens: { screen: string; n: number }[];
}

/** The Monday (UTC) of the week `iso` falls in. */
export function weekOf(iso: string): string {
  const t = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  const wd = new Date(t).getUTCDay();
  return isoOf(t - ((wd + 6) % 7) * DAY).slice(0, 10);
}

/** Still on a paid plan `days` after first paying: that day has come, and the plan paid for reached it without ending or pausing. */
export function payingAt(rec: PlanRecord | undefined, days: number, nowMs: number): boolean {
  const from = ms(rec?.paidSince);
  if (!rec || !Number.isFinite(from)) return false;
  const t = from + days * DAY;
  if (t > nowMs) return false;
  if (rec.endedAt && ms(rec.endedAt) < t) return false;
  if (rec.pausedUntil && ms(rec.pausedUntil) > t && (!rec.pausedFrom || ms(rec.pausedFrom) <= t)) return false;
  return !!rec.proUntil && ms(rec.proUntil) >= t;
}

/** Where each member signed up from: a door that recorded it, an invite on their record, else direct. */
export function signupSources(s: MeasureState): (id: string) => SignupSource {
  const invited = new Set<string>();
  for (const m of s.members) if (m.referredBy) invited.add(m.id);
  for (const j of s.inviteJoins ?? []) invited.add(j.invitee);
  for (const i of s.grow?.invites ?? []) if (i.joined) invited.add(i.joined);
  for (const i of s.seatInvites ?? []) if (i.claimedBy) invited.add(i.claimedBy);
  return (id) => s.measure?.[id]?.src ?? (invited.has(id) ? "invite" : "direct");
}

export interface CohortInput {
  s: MeasureState;
  nowMs: number;
  /** A member still on Merlin (and no test member). */
  isMember: (id: string) => boolean;
  /** At most this many weeks, the newest (default 26). */
  weeks?: number;
}

/**
 * The funnel by weekly sign-up group (UTC weeks, Monday first): for each week's sign-ups, how many reached
 * each step. Counts only: no name, email or company. A step not built yet is null in every row.
 */
export function cohortFunnel(o: CohortInput): CohortFunnel {
  const { s, nowMs } = o;
  const src = signupSources(s);
  const isM = o.isMember;
  // Gave: a lead passed, an intro made for another member, or a need posted from inside a client for a pod.
  const gave = new Set<string>();
  for (const q of s.peers?.passes ?? []) gave.add(q.by);
  for (const log of Object.values(s.pipeline ?? {})) for (const i of log?.intros ?? []) if (i.status === "made" && i.introducer?.memberId) gave.add(i.introducer.memberId);
  for (const p of s.pods?.list ?? []) {
    for (const a of p.asks ?? []) if (a.status === "made") gave.add(a.to);
    for (const c of p.board?.cards ?? []) if (c.fromInside) gave.add(c.by);
  }
  // Invited: an invite sent to someone not on Merlin, and whether one of them joined.
  const invited = new Set<string>();
  const joined = new Set<string>();
  for (const i of s.grow?.invites ?? []) {
    invited.add(i.by);
    if (i.joined) joined.add(i.by);
  }
  for (const i of s.seatInvites ?? []) {
    invited.add(i.by);
    if (i.claimedBy) joined.add(i.by);
  }
  for (const j of s.inviteJoins ?? []) (invited.add(j.by), joined.add(j.by));
  const byId = new Map(s.members.map((m) => [m.id, m]));
  for (const m of s.members) if (m.referredBy && byId.has(m.referredBy)) (invited.add(m.referredBy), joined.add(m.referredBy));

  const billing = s.billing?.members ?? {};
  const ok: Record<CohortStep, (id: string) => boolean> = {
    signed: () => true,
    invite: (id) => src(id) === "invite",
    lead: (id) => src(id) === "lead",
    tool: (id) => src(id) === "tool",
    direct: (id) => src(id) === "direct",
    net: (id) => !!s.measure?.[id]?.net,
    win: (id) => !!s.measure?.[id]?.win,
    best: (id) => !!s.measure?.[id]?.best,
    move: (id) => !!s.measure?.[id]?.move,
    back: (id) => {
      const m = s.measure?.[id];
      return !!m?.move && !!m.move2 && Date.parse(`${dayOf(m.move2)}T00:00:00Z`) - Date.parse(`${dayOf(m.move)}T00:00:00Z`) <= BACK_DAYS * DAY;
    },
    clear: (id) => !!s.measure?.[id]?.clear,
    gave: (id) => gave.has(id),
    invited: (id) => invited.has(id),
    joined: (id) => joined.has(id),
    meet: (id) => !!s.measure?.[id]?.meet,
    paid: (id) => !!billing[id]?.paidSince,
    d30: (id) => payingAt(billing[id], 30, nowMs),
    d60: (id) => payingAt(billing[id], 60, nowMs),
    d90: (id) => payingAt(billing[id], 90, nowMs),
  };
  const empty = (): Record<CohortStep, number | null> => Object.fromEntries(FUNNEL_STEPS.map((k) => [k, STEP_BUILT[k] ? 0 : null])) as Record<CohortStep, number | null>;
  const members = s.members.filter((m) => isM(m.id) && Number.isFinite(Date.parse(m.at)) && Date.parse(m.at) <= nowMs);
  const byWeek = new Map<string, Record<CohortStep, number | null>>();
  const all = empty();
  const screens = new Map<string, number>();
  for (const m of members) {
    const week = weekOf(m.at);
    const row = byWeek.get(week) ?? empty();
    byWeek.set(week, row);
    for (const k of FUNNEL_STEPS) {
      if (!STEP_BUILT[k] || !ok[k](m.id)) continue;
      row[k] = (row[k] ?? 0) + 1;
      all[k] = (all[k] ?? 0) + 1;
    }
    if (billing[m.id]?.paidSince) {
      const from = s.measure?.[m.id]?.pay?.from ?? "not recorded";
      screens.set(from, (screens.get(from) ?? 0) + 1);
    }
  }
  const rows = [...byWeek].sort((a, b) => a[0].localeCompare(b[0])).slice(-(o.weeks ?? 26)).map(([week, n]) => ({ week, n }));
  return { rows, all: { week: "all", n: all }, payScreens: [...screens].map(([screen, n]) => ({ screen, n })).sort((a, b) => b.n - a.n || a.screen.localeCompare(b.screen)) };
}

/* ---------- the admin's outcome counts: counts only ---------- */

export const STATUS_KEYS = ["shown", "open", "won", "lost", "notnow", "quiet", "out"] as const;
export type OutcomeStatus = (typeof STATUS_KEYS)[number];
export const STATUS_WORDS: Record<OutcomeStatus, string> = {
  shown: "Shown, not taken up",
  open: "Open in a pipeline",
  won: "Won",
  lost: "Lost",
  notnow: "Not now",
  quiet: "Went quiet",
  out: "Taken out of the pipeline",
};
/** A record's status: how it ended, open while its deal is in play, or shown and never taken up. */
export const statusOf = (r: Pick<OutcomeRec, "end" | "e">): OutcomeStatus => r.end ?? (r.e ? "open" : "shown");

export interface OutcomeCounts {
  /** Outcome records in all, and the members who have one. */
  records: number;
  members: number;
  /** Shown by Merlin as a recommendation at least once. */
  recommended: number;
  /** Deals that began as a recommendation. */
  fromRec: number;
  byStatus: Record<OutcomeStatus, number>;
  /** The same, for records that began as a recommendation. */
  byStatusRec: Record<OutcomeStatus, number>;
  reached: Record<OutcomeStage, number>;
  /** Lost deals by the reason given; `skip` passed over, `unasked` not answered yet. */
  lostWhy: Record<LostWhy | "skip" | "unasked", number>;
  /** Won deals with the seat, hours or start on record; passed over; not answered yet. */
  wonWhat: { given: number; skip: number; unasked: number };
  bySurface: Record<Surface, number>;
  /** Records with the member's feedback, and with the way in offered used. */
  feedback: number;
  wayUsed: number;
}

/** Every member's outcome records in counts: never a company, a member, a seat or a date. */
export function outcomeCounts(s: MeasureState, isMember: (id: string) => boolean): OutcomeCounts {
  const zero = <K extends string>(keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
  const c: OutcomeCounts = {
    records: 0,
    members: 0,
    recommended: 0,
    fromRec: 0,
    byStatus: zero(STATUS_KEYS),
    byStatusRec: zero(STATUS_KEYS),
    reached: zero(OUTCOME_STAGES),
    lostWhy: zero([...LOST_WHYS, "skip", "unasked"] as const),
    wonWhat: { given: 0, skip: 0, unasked: 0 },
    bySurface: zero(SURFACES),
    feedback: 0,
    wayUsed: 0,
  };
  for (const [id, list] of Object.entries(s.outcomes ?? {})) {
    if (!isMember(id) || !list?.length) continue;
    c.members++;
    for (const r of list) {
      c.records++;
      const st = statusOf(r);
      c.byStatus[st]++;
      if (r.on?.length) c.recommended++;
      if (r.rec) (c.fromRec++, c.byStatusRec[st]++);
      else if (r.on?.length && !r.e) c.byStatusRec[st]++;
      for (const k of OUTCOME_STAGES) if (r.st?.[k]) c.reached[k]++;
      if (st === "lost") c.lostWhy[r.lost?.why ?? "unasked"]++;
      if (st === "won") c.wonWhat[!r.won ? "unasked" : r.won.skip ? "skip" : "given"]++;
      for (const on of r.on ?? []) if (on in c.bySurface) c.bySurface[on]++;
      if (r.fb) c.feedback++;
      if (r.way?.used) c.wayUsed++;
    }
  }
  return c;
}
