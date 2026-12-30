/**
 * Day 1, the activation path as the owner approved it (Figma mockups, 2026-12-19; CLAUDE.md "Activation is designed"):
 * connect your network, invite fractionals, explore a company you have a warm way into, move it to your target pipeline,
 * unlock the decision maker's email with a credit, draft a note, and send it. Then Day 3's pod nudge.
 *
 * The rules here are pure (no Node imports), so the server, the pages and scripts/test-day1.mts read the very same ones:
 *
 *   preTicked        the invite screen ticks the best PRETICK people of the member's own network list, nobody else
 *   inviteBonusDue   10 credits once, when 5 or more invites went to distinct addresses from that list (owner call a)
 *   day1Order        the warm ways in Day 1 lists: the first opens for the member and has the decision maker's email on file
 *   tieOf, tieLine   the warm way in as it really is (owner call c): never a relationship Merlin can't see
 *   day1Note         the drafted note, naming only that tie
 *   replyLine        "Tomorrow: ..." only says Merlin will tell them about a reply when it can see one (owner call b)
 *   day1Rows         the Day 1 done card: before and after, from real counts only (owner call d: the real starter balance)
 *   podNudge         Day 3's "Build your pod" card and email: who joined from their invites, or shares their targets
 *
 * Credit timing with the invite caps (owner call a, decided 2026-12-19): an invite counts once it is sent or queued from
 * the list, because both happen only on the member's tap and a queued one goes out by itself within the daily room
 * (lib/grow.ts growTick). Typed-in addresses (grow.invite, src "one") never count. Distinct addresses only (the one-way
 * hash), so the same person twice is one. Once per member, ever (the ledger's ref).
 */
import { introsAt } from "./paths/tieWords";
import { firstOrFormer } from "./formerName";

/** Credits for inviting INVITE_BONUS_MIN or more fractionals from the member's own network list. */
export const INVITE_BONUS = 10;
export const INVITE_BONUS_MIN = 5;
/** The ledger ref of that bonus: one per member, ever. */
export const inviteBonusRef = (memberId: string) => `invite5:${memberId}`;
/** How many of the network list the invite screen ticks for the member. */
export const PRETICK = 20;
/** Day 3: the pod nudge waits this long after the member started. */
export const POD_AFTER_MS = 2 * 86_400_000;

/* ---------- step 2: the invite screen ---------- */

export interface ListPerson {
  id: string;
  /** How the invite can go (lib/growCandidates.ts): only an address Merlin can email counts for the bonus. */
  reach?: "email" | "linkedin" | "none";
}
/**
 * The ids the invite screen ticks for the member: the best PRETICK of their own network list that Merlin can email. The
 * list comes ranked, strongest first (lib/growCandidates.ts rankCandidates), so the first ones are the best.
 */
export function preTicked(people: readonly ListPerson[], n = PRETICK): string[] {
  return people.filter((p) => (p.reach ?? "email") === "email").slice(0, Math.max(0, n)).map((p) => p.id);
}

export interface InviteLike {
  by: string;
  /** "contacts": from the member's own network list (grow.inviteMany). "one": an address typed or a single invite. */
  src: string;
  /** The address's one-way hash. */
  to: string;
  sent?: string;
  queued?: boolean;
  /** The member sends it themselves: no address Merlin can count. */
  self?: boolean;
  /** "Wrong email?": it was not this person's, so it is nobody's invite. */
  wrong?: boolean;
}
/** Distinct addresses this member invited from their own network list, sent or queued. */
export function listInvites(invites: readonly InviteLike[], memberId: string): number {
  return new Set(invites.filter((x) => x.by === memberId && x.src === "contacts" && !x.self && !x.wrong && (!!x.sent || !!x.queued)).map((x) => x.to)).size;
}
/** The 10 credits are due now: 5 or more distinct list addresses, and never paid before. */
export const inviteBonusDue = (invites: readonly InviteLike[], memberId: string, paidBefore: boolean) => !paidBefore && listInvites(invites, memberId) >= INVITE_BONUS_MIN;

/* ---------- step 3: the warm ways in ---------- */

export interface Day1Facts {
  /** The company opens for this member now (Pro and the trial; on Free, a company already open or today's free move). */
  opens: boolean;
  /** Merlin holds the decision maker's email (a real one on file, never a likely pattern). */
  emailReady: boolean;
}
/**
 * Day 1's step 3 headline: the warm ways in that open for the member, else the count on the same page (Warm Paths' own,
 * locked ones included), and only with none at all that Merlin is still finding them (production audit, Dec 21, 2026:
 * it said "finding" beside a warm count above zero).
 */
export function day1WarmHead(shown: number, total: number): string {
  const k = shown || total;
  return k ? introsAt({ n: k }, shown ? " that fit you" : "") : "Finding who you know";
}

/**
 * The warm ways in Day 1 shows, in the warm list's own order, but only companies that open for the member, and the first
 * one is a company where the decision maker's email is on file ("Email ready"), when there is one.
 */
export function day1Order<T>(rows: readonly T[], facts: (r: T) => Day1Facts): T[] {
  const open = rows.filter((r) => facts(r).opens);
  const k = open.findIndex((r) => facts(r).emailReady);
  return k <= 0 ? open : [open[k], ...open.slice(0, k), ...open.slice(k + 1)];
}

/** An email cell as the page has it: on file (locked or open) and not a likely pattern. */
export function emailOnFile(cell: { s: string; from?: string } | null | undefined): boolean {
  return !!cell && (cell.s === "locked" || cell.s === "value") && cell.from !== "pattern";
}

/* ---------- the tie (owner call c) ---------- */

/** How the member's warm way in is tied to the company, as Merlin sees it, and nothing more. */
export type TieKind = "held" | "holds" | "works" | "knows";
export interface Tie {
  kind: TieKind;
  /** The person, as the member may see them. */
  name: string;
}
/**
 * From the warm list's row: a fractional who held a seat there (the fellow and seat sources), someone the member knows
 * who is there (nobody in between), or someone one or more steps away. Null without a named person.
 */
export function tieOf(r: { src?: string | null; direct?: boolean; person?: { name: string } | null; route?: { catchUp?: boolean; past?: boolean; through?: { label: string; locked: boolean } | null } | null }): Tie | null {
  const name = r.person?.name ?? (r.route?.through && !r.route.through.locked ? r.route.through.label : null);
  if (!name || !r.src || r.src === "direct") return null;
  if (r.src === "fellow" || r.src === "seat") return { kind: r.route?.catchUp && !r.route.past ? "holds" : "held", name };
  return { kind: r.direct ? "works" : r.route?.catchUp ? (r.route.past ? "held" : "holds") : "knows", name };
}
/** The tie in a short line, as the warm list says it: "Dana Kim held a seat there." */
export function tieLine(t: Tie): string {
  return t.kind === "held" ? `${t.name} held a seat there.` : t.kind === "holds" ? `${t.name} holds a seat there now.` : t.kind === "works" ? `${t.name} works there.` : `${t.name} may know who to talk to there.`;
}

/* ---------- step 6: the note ---------- */

const firstOf = (n: string) => firstOrFormer(n);
/** "a fractional CMO" / "an operator": the seat they hire, when the signal names it. */
const aSeat = (seat: string) => `${/^[aeiou]/i.test(seat) ? "an" : "a"} ${seat}`;

export interface NoteIn {
  /** The decision maker's name. */
  to: string;
  company: string;
  /** "fractional CMO", when the company is hiring for it (its open role). */
  hiring?: string | null;
  tie: Tie | null;
  /** The member's first name, to sign it. */
  me: string;
  /** The member's function, for the subject ("Fractional marketing leader for Northwind Health"). */
  fn?: string | null;
}
/** "CMO" stays a title; a function reads as a role: "Marketing" is "marketing leader", "RevOps" is "RevOps leader". */
export function fnSeat(fn: string): string {
  const f = fn.trim();
  if (/^[A-Z]{2,5}$/.test(f)) return f;
  const word = /[a-z][A-Z]/.test(f) ? f : f.toLowerCase();
  return /\b(leader|lead|head|officer|director|manager)$/i.test(word) ? word : `${word} leader`;
}
/** The tie in the note's own words: what Merlin sees, nothing invented. */
export function tieSentence(t: Tie, company: string): string | null {
  if (t.kind === "held") return `${t.name} held a fractional seat at ${company}, and we are connected.`;
  if (t.kind === "works") return `${t.name} on your team and I are connected.`;
  // A fractional at work there now is never named to their own client, and who someone else knows there is not on file.
  return null;
}
/** The drafted note (the member edits it before it goes). */
export function day1Note(n: NoteIn): { subject: string; body: string; tie: string | null } {
  const seat = n.hiring ? n.hiring : n.fn ? `fractional ${fnSeat(n.fn)}` : "fractional help";
  const subject = `${seat.charAt(0).toUpperCase()}${seat.slice(1)} for ${n.company}`;
  const tie = n.tie ? tieSentence(n.tie, n.company) : null;
  const open = n.hiring ? `I saw ${n.company} is hiring ${aSeat(n.hiring)}.` : `I work as ${aSeat(seat)} and ${n.company} looks like a fit.`;
  const body = [`Hi ${firstOf(n.to)},`, "", [open, tie].filter(Boolean).join(" "), "", "Open to 20 minutes next week?", "", firstOf(n.me)].join("\n");
  return { subject, body, tie };
}

/* ---------- step 7 ---------- */

/** "Tomorrow: ..." (owner call b): a reply is promised only when Merlin can see one (Gmail connected and read, headers only). */
export function replyLine(watch: boolean, to: string | null): string {
  return watch && to ? `Merlin tells you when ${firstOf(to)} replies.` : "3 more people to write to.";
}

export interface Day1Snap {
  warm?: number | null;
  invited?: number;
  credits?: number;
  pipeline?: number;
  sent?: number;
}
export interface Day1Row {
  label: string;
  from: number | null;
  to: number;
}
/**
 * The Day 1 done card's rows: each "before" is the member's own snapshot from when their Day 1 started (credits from the
 * real starter balance), else no "before" at all, never a made-up 0.
 */
export function day1Rows(start: Day1Snap | null | undefined, now: Required<Omit<Day1Snap, "warm">> & { warm: number | null }): Day1Row[] {
  const s = start ?? {};
  const row = (label: string, from: number | null | undefined, to: number | null): Day1Row | null => (to == null ? null : { label, from: from ?? null, to });
  return [
    row("Companies through your connections", s.warm, now.warm),
    row("Fractionals invited", s.invited, now.invited),
    row("Credits", s.credits, now.credits),
    row("Companies in your pipeline", s.pipeline, now.pipeline),
    row("Notes sent", s.sent, now.sent),
  ].filter((r): r is Day1Row => !!r);
}

/* ---------- Day 3: build your pod ---------- */

export interface PodPerson {
  name: string;
  title?: string | null;
  /** How many of the member's targets they target too. */
  shared?: number;
}
export interface PodNudge {
  joined: PodPerson[];
  shared: PodPerson[];
}
/**
 * Day 3's nudge: from day 3 of the member's start, when at least one fractional joined from their invites or a member
 * shares their targets, while they have no pod and haven't said Not now. Null otherwise.
 */
export function podNudge(o: { startedAt: string | null | undefined; nowMs: number; inPod: boolean; dismissed: boolean; joined: PodPerson[]; shared: PodPerson[] }): PodNudge | null {
  const t = o.startedAt ? Date.parse(o.startedAt) : NaN;
  if (!Number.isFinite(t) || o.nowMs - t < POD_AFTER_MS || o.inPod || o.dismissed) return null;
  if (!o.joined.length && !o.shared.length) return null;
  return { joined: o.joined.slice(0, 8), shared: o.shared.filter((p) => (p.shared ?? 0) > 0).slice(0, 8) };
}
/** The card's headline, naming the subject: "4 fractionals joined from your invites" or "Dana Kim also targets your companies". */
export function podHead(p: PodNudge): string {
  if (p.joined.length) return p.joined.length === 1 ? `${p.joined[0].name} joined from your invite` : `${p.joined.length} fractionals joined from your invites`;
  return p.shared.length === 1 ? `${p.shared[0].name} shares your targets` : `${p.shared.length} fractionals share your targets`;
}

/* ---------- the invite screen's words ---------- */

/**
 * A person's line on the invite rows: "Interim CMO · Knows 3 of your targets". A reason that only repeats the title
 * ("Title says Interim CMO") is left out, so the row reads "Interim CMO" once.
 */
export function personLine(title: string | null | undefined, why: string | null | undefined): string {
  const t = (title ?? "").trim();
  const w = (why ?? "").trim();
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!w) return t;
  if (!t) return w;
  const nw = norm(w).replace(/^title says /, "");
  return nw === norm(t) || norm(t).includes(nw) ? t : `${t} · ${w}`;
}
/** The invite screen's headline: "23 fractionals you know aren't on Merlin yet." Only those not on Merlin yet, so it never reads as the count of everyone they know (Home's "You know 25 fractionals"). */
export const networkHead = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "fractional you know isn't" : "fractionals you know aren't"} on Merlin yet.`;
/** The same, with everyone they know on Merlin already: "2 fractionals you know are on Merlin." */
export const membersHead = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "fractional you know is" : "fractionals you know are"} on Merlin.`;
/** Its green tag: the credit rule, once, until it is paid. */
export const INVITE_BONUS_TAG = `Invite ${INVITE_BONUS_MIN} or more, earn ${INVITE_BONUS} credits`;
/** "20 of 23 selected". */
export const tickedWords = (picked: number, of: number) => `${picked.toLocaleString("en-US")} of ${of.toLocaleString("en-US")} selected`;
/** Its button: "Invite 20 fractionals". */
export const inviteManyButton = (n: number) => (n > 0 ? `Invite ${n.toLocaleString("en-US")} ${n === 1 ? "fractional" : "fractionals"}` : "Select who to invite");
/** After the send, with the bonus: "You have 35 credits now." */
export const creditsNowWords = (n: number) => `You have ${n.toLocaleString("en-US")} ${n === 1 ? "credit" : "credits"} now.`;
/** How many rows the invite screen shows before "Show all". */
export const INVITE_SHOWN = 8;
