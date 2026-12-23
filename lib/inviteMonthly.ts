/**
 * "Fractionals to invite", once a month (owner, Dec 22, 2026), the server's half: the fractionals in a member's own contacts
 * who aren't on Merlin yet, by email on the third Wednesday, with one button to Invite the fractionals you know
 * (app/post/ui3/InviteKnown.tsx), these people first. Nothing is sent to anyone else from it. The when, the words for a role
 * and the counts are in lib/inviteMonthlyCore.ts; the email is lib/growMail.ts monthlyInviteEmail.
 *
 *  Who gets it. A member with at least one such person, through the one gate for Merlin's own emails (lib/grow.ts gateOf,
 *  sendCapped): no closed, hidden or test account, nobody who turned it or all peer emails off, 3 emails in 7 days at most.
 *
 *  Who is in it (planFor). The invite screen's own list (lib/grow.ts candidatesOf: not a member, not in California or abroad,
 *  not opted out, not a test account, not invited by this member in 90 days, no open invite), less: anyone whose sources only
 *  hint at fractional work (the screen shows them, the email's headline must be true of each); anyone this member asked to
 *  connect in 90 days another way; anyone the screen has no way to invite; and anyone shown MONTHLY_SHOWS times with no invite.
 *
 *  Who is named. Someone in a file the member uploaded whose own row says they are a fractional; someone Merlin's public
 *  record already names to this member (lib/peers.ts inviteeFor: the directory's rules, California and Remove my name
 *  included); and one of the member's own saved Google contacts, by what that contact says, only once the member said yes
 *  (lib/policy/names.ts), while Google is connected and at an address the member proved (owner, Dec 22, 2026; Privacy 1.8).
 *  Their yes is asked about when the email is made and again right before it goes. Without it nothing from their Google
 *  account is in the email at all, not even as a number (lib/cadence/own.ts). Everyone else (a calendar guest, a Gmail header, a call, their own assistant) is described
 *  and counted, never named: "A fractional CFO in your contacts". A company still locked to the member is never named. No
 *  address, no phone and no source is ever in it, and none of it goes to Slack, a webhook, the connector or a log.
 *
 *  Once. The month is kept on the member before the email goes, and only once that is on the disk; RN_DB_CLAIMS=leases also
 *  takes a key in Postgres, so two processes send one. A process that ends in between leaves that month unsent. Only a send
 *  the mailer refused goes again, on another day of the three.
 *
 * Logs carry counts only.
 */
import { createHmac, timingSafeEqual } from "crypto";
import { ActionError, isAdmin, loadSeed, loadState, memberByToken, normName, tableInternals as T, type Member, type Seed, type State } from "./table";
import { candIds, candidatesOf, gateOf, lastInvited, mailKey, type HeldCandidate } from "./grow";
import { REINVITE_DAYS, growOf } from "./growCore";
import { domainSignal, titleSignals } from "./fractionalSignals";
import { emailEnabled, sendEmail } from "./email";
import { emailLinker } from "./emailIn";
import { monthlyInviteEmail, type MonthlyRow } from "./growMail";
import { logAlert } from "./inbox";
import { publicBase } from "./links";
import { covered } from "./policy/agree";
import { warmCrystal } from "./radar";
import { networkOn } from "./google/types";
import { mayNameGoogle, ownRead, provenAddress } from "./cadence/own";
import { PERSON_NAME_RE } from "./tableFields";
import { sendOnce } from "./cadence/send";
import { MONTHLY_KEEP, MONTHLY_PEOPLE, MONTHLY_SHOWS, buyersIn, monthOf, monthlyDue, monthlyOn, monthlyPick, monthsOf, roleOf, roleWords, unnamedWords, type Role, type Tier } from "./inviteMonthlyCore";

const DAY = 86_400_000;

/* ---------- who is in one member's email ---------- */

interface Person {
  /** Their id on this member's invite screen, and every other id they can have there. */
  id: string;
  ids: string[];
  name: string | null;
  role: Role;
  /** Where they work, as the member's own row says it. */
  at?: string;
  reason: string | null;
  /** The seat's company, when it is the reason and the member sees its name. */
  company: string | null;
  tier: Tier;
  shown: number;
  /** Named by the member's own saved Google contact: only while Google is connected. */
  google?: true;
}
export interface MonthlyPlan {
  /** Everyone eligible: the headline's number. */
  n: number;
  /** The ones listed, at most MONTHLY_PEOPLE. */
  list: Person[];
}

/** A name from the member's file as it may be printed: letters only, without what follows a comma or stands in brackets. */
const plainName = (v: string) => {
  const n = v.replace(/\([^)]*\)/g, " ").replace(/,.*$/, "").replace(/\s+/g, " ").trim();
  return PERSON_NAME_RE.test(n) && !/linked ?in/i.test(n) ? n : null;
};

/** A company from the member's own row, as it may be printed: a plain name, never an address, a site or LinkedIn. */
const plainCompany = (v: string) => (v.length >= 2 && v.length <= 40 && !/[@/<>]|linked ?in|https?|www\.|\d{4,}/i.test(v) ? v : null);

export async function planFor(seed: Seed, s: State, me: Member, nowMs: number, only?: ReadonlySet<string>): Promise<MonthlyPlan> {
  const { inviteeFor } = await import("./peers");
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  const targets = new Set([...(s.pipeline?.[me.id]?.entries ?? []).filter((e) => e.stage !== "lost").map((e) => e.companyId), ...(s.follows?.[me.id] ?? [])]);
  const industries = s.profiles[me.id]?.icp?.industries ?? [];
  const lately = (at: string) => nowMs - Date.parse(at) < REINVITE_DAYS * DAY;
  const asked = (s.peers?.invites ?? []).filter((x) => x.by === me.id && lately(x.at));
  const askedNames = new Set(asked.map((x) => x.nameKey));
  const askedSeats = new Set([...asked.map((x) => x.seat), ...(s.seatInvites ?? []).filter((x) => x.by === me.id && lately(x.at)).map((x) => x.engagementId)]);
  const noMail = new Set([...(s.grow?.noMail ?? []), ...(s.claimPilot?.stopped ?? [])]);
  const past = monthsOf(s.grow, me.id).filter((x) => x.s !== "again");
  const invitedAt = lastInvited(s, me);
  const google = mayNameGoogle(seed, s, me.id);
  // Companies on Merlin still locked to this member: never named, even from their own contact's card.
  let locked: Set<string> | null = null;
  const lockedName = (co: string) => (locked ??= new Set([...g.companies.values()].filter((c) => T.identityHidden(g, s, idx, tracks, me, c.id)).map((c) => normName(c.name)))).has(normName(co));
  const out: Person[] = [];
  for (const c of (await candidatesOf(seed, s, me, nowMs)).list) {
    const ids = candIds(me, c);
    if (only && !ids.some((id) => only.has(id))) continue;
    if (c.grade !== "strong") continue;
    const hit = c.who ? inviteeFor(seed, s, me, c.who, nowMs) : null;
    // On Merlin's record and not to be invited through it (their name taken off, a rule of the directory's): left out.
    if (c.who && !hit) continue;
    const held = hit?.held ? mailKey(hit.held) : null;
    if (held && noMail.has(held)) continue;
    if (hit ? !c.email && !held : c.reach === "none") continue;
    if (askedNames.has(normName(hit?.name ?? c.name)) || hit?.seats.some((x) => askedSeats.has(x))) continue;
    const since = invitedAt(c);
    const shown = past.filter((x) => Date.parse(x.at) > since && x.p.some((id) => ids.includes(id))).length;
    if (shown >= MONTHLY_SHOWS && !only) continue;
    out.push({ id: c.id, ids, shown, ...sayOf(c, hit) });
  }
  return { n: out.length, list: only ? out : monthlyPick(out) };

  /** What the email says of one person: named with a true reason, or described. */
  function sayOf(c: HeldCandidate, hit: { name: string; seatCos: string[]; seatId: string; fn: string | null } | null): Omit<Person, "id" | "ids" | "shown"> {
    if (hit) {
      const seen = hit.seatCos.filter((id) => !T.identityHidden(g, s, idx, tracks, me, id) && g.companies.get(id)?.name);
      const target = seen.find((id) => targets.has(id) || targets.has(T.pubId(id)));
      const co = target ?? seen[0];
      const company = co ? g.companies.get(co)!.name : null;
      const seat = g.engagements.get(hit.seatId);
      const own = roleOf(c.file?.title);
      const role = own.one ? own : roleOf(seat ? T.live(seat, s, "role") : null, hit.fn);
      return { name: plainName(hit.name), role, reason: company ? `Held a seat at ${company}` : `Held ${/^[aeiou]/i.test(roleWords(role)) ? "an" : "a"} ${roleWords(role).replace(/^\w/, (x) => x.toLowerCase())} seat`, company, tier: target ? 4 : 3 };
    }
    // Every word about someone named comes from one row of the member's own, and that row alone must say they are a fractional.
    const says = (r: HeldCandidate["file"]) => (r && (titleSignals(r.title, r.company)[0]?.kind === "title" || domainSignal(r.email)) && plainName(r.name) ? r : null);
    const mine = says(c.file);
    const f = mine ?? (google ? says(c.saved) : null);
    const name = f ? plainName(f.name) : null;
    if (!name) return { name: null, role: roleOf(c.title), reason: null, company: null, tier: 1 };
    const buyers = buyersIn(f!.title, industries);
    const at = plainCompany(f!.company);
    return { name, role: roleOf(f!.title), ...(at && !lockedName(at) ? { at } : {}), reason: buyers ? `Works with ${buyers} companies too` : null, company: null, tier: buyers ? 2 : 1, ...(mine ? {} : { google: true as const }) };
  }
}

/** The one line beside someone, 6 words or so: why them when there is a reason, else what they do. "Held a seat at Halden Robotics", "Fractional CFO at Yarrow Finance". */
export const lineOf = (p: Person) => p.reason ?? `${roleWords(p.role)}${p.at ? ` at ${p.at}` : ""}`;
/** For the invite screen opened from the email: the same line it said of each of these people, by their id on the screen. */
export async function monthlyLines(seed: Seed, s: State, me: Member, pick: ReadonlySet<string>, nowMs: number): Promise<Map<string, string>> {
  return new Map((await planFor(seed, s, me, nowMs, pick)).list.map((p) => [p.id, lineOf(p)] as const));
}

/** The plan of one email: made with the member's own Google only once they said yes (lib/cadence/own.ts). */
async function planOwn(seed: Seed, s: State, me: Member, nowMs: number): Promise<{ plan: MonthlyPlan; google: boolean }> {
  const o = await ownRead(seed, s, me, nowMs);
  return o.in(async () => {
    // Warm first: a start still working things out is a failure here (tried again), never "nobody to invite".
    await warmCrystal(seed, o.s, me, nowMs);
    return { plan: await planFor(seed, o.s, me, nowMs), google: o.google };
  });
}

/* ---------- the email ---------- */

const stopSig = (id: string) => createHmac("sha256", T.ID_KEY).update(`unsubscribe-toinvite:${id}`).digest("base64url").slice(0, 22);

/** The email for one plan. `count`: the button counts as opened (never on an admin's test). */
export function mailFor(seed: Seed, s: State, me: Member, plan: MonthlyPlan, base: string, nowMs: number, count: boolean) {
  const link = emailLinker(seed, s, me.id, base, nowMs);
  const rows: MonthlyRow[] = [];
  const alike = new Map<string, { role: Role; n: number; row: MonthlyRow }>();
  for (const p of plan.list) {
    if (p.name) {
      rows.push({ name: p.name, line: lineOf(p) });
      continue;
    }
    // People the email doesn't name and says the same of are one line with their number.
    const what = `${unnamedWords(p.role)}|${p.reason ?? ""}`;
    const had = alike.get(what);
    if (had) had.row.name = unnamedWords(p.role, ++had.n);
    else {
      const row: MonthlyRow = { name: unnamedWords(p.role), line: p.reason, mark: p.role.mark };
      alike.set(what, { role: p.role, n: 1, row });
      rows.push(row);
    }
  }
  const lead = plan.list.find((p) => p.name && p.company);
  const pick = `/?invite=known&pick=${plan.list.map((p) => p.id).join(".")}${count ? "&via=monthly" : ""}`;
  const stopUrl = `${base}/api/table/unsubscribe?m=${encodeURIComponent(T.pubId(me.id))}&s=${stopSig(me.id)}&r=toinvite`;
  const mail = monthlyInviteEmail({
    n: plan.n,
    rows,
    more: plan.n - plan.list.length,
    first: lead ? `${lead.name} held a seat at ${lead.company}.` : null,
    url: link(pick),
    stopUrl,
  });
  return { mail, stopUrl };
}

/* ---------- the run ---------- */

const sourced = (s: State): string[] => [...new Set([...Object.keys(networkOn() ? ((s as { network?: object }).network ?? {}) : {}), ...Object.keys((s as { paths?: object }).paths ?? {})])];
/** The page goes on being served between two members. */
const breathe = () => new Promise<void>((r) => setImmediate(r));

let running = false;
let unread = 0;
/** Members the last run couldn't read: nothing was kept for them, so another look may write to them. */
export const monthlyUnread = () => unread;
/**
 * This month's email to every member due one (lib/grow.ts growTick asks hourly on its mornings). Nothing unless
 * RN_INVITE_MONTHLY=1, email is on and it is one of those mornings, and then only members Privacy 1.8 covers (monthlyFor). One member failing never stops the rest. Returns how many went.
 */
export async function monthlyInvites(base: string, nowMs = Date.now()): Promise<number> {
  const month = monthlyDue(nowMs);
  if (!monthlyOn() || !month || !base || !emailEnabled() || running) return 0;
  running = true;
  unread = 0;
  let sent = 0;
  try {
    const s0 = await loadState();
    for (const id of sourced(s0)) {
      try {
        if (await sendOne(id, month, base, nowMs)) sent++;
      } catch (e) {
        unread++;
        console.error("monthly invites failed for one member", e instanceof Error ? e.name : "error");
      }
      await breathe();
    }
    if (sent) console.log(`monthly invites: ${sent} sent`);
    return sent;
  } finally {
    running = false;
  }
}

const today = (nowMs: number) => new Date(nowMs).toISOString().slice(0, 10);

/**
 * May this member get it at all? Only one Privacy 1.8 covers: 1.7 says a connections file is used only to show them their own
 * ways into companies, and this email reads it for people to invite and sends their names through Merlin's email provider.
 */
export const monthlyFor = (s: State, id: string): boolean => covered(s, id);

/** One member's email of one month. lib/cadence/run.ts calls it too, in the member's own time zone. */
export async function sendOne(id: string, month: string, base: string, nowMs: number): Promise<boolean> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = T.memberIndex(seed, s).byId.get(id);
  const free = (d: Pick<State, "grow">) => {
    const x = monthsOf(d.grow, id).find((y) => y.m === month);
    return !x || (x.s === "again" && x.at.slice(0, 10) < today(nowMs));
  };
  // A full cap is looked at again on the next look, to the end of the three mornings. Nothing is kept until it goes.
  if (!me || !monthlyFor(s, id) || !free(s) || gateOf(seed, s, id, "toinvite", nowMs)) return false;
  const { plan, google } = await planOwn(seed, s, me, nowMs);
  if (!plan.list.length) return false;
  const { mail, stopUrl } = mailFor(seed, s, me, plan, base, nowMs, true);
  return sendOnce({
    id,
    kind: "toinvite",
    what: "toinvite",
    slot: month,
    mail,
    stopUrl,
    nowMs,
    free,
    mark: (d, at) => {
      const all = (growOf(d).monthly ??= {});
      all[id] = [...(all[id] ?? []).filter((x) => x.m !== month), { m: month, at, s: "going" as const, p: plan.list.map((p) => p.id) }].slice(-MONTHLY_KEEP);
    },
    settle: (d, at, how) => {
      const all = d.grow?.monthly?.[id];
      const x = all?.find((y) => y.m === month && y.at === at);
      if (!all || !x) return;
      if (how === "gone") all.splice(all.indexOf(x), 1);
      else if (how === "again") Object.assign(x, { s: "again", p: [] });
      else {
        x.s = "sent";
        logAlert(d, id, [{ at, alert: "toinvite", kind: "invite", channel: "email", count: 1 }], nowMs);
      }
    },
    // Made with their Google contacts: only while they say so and Google is connected, asked as it is kept and right before it goes.
    ...(google ? { still: (sd: Seed, d: State) => mayNameGoogle(sd, d, id) } : {}),
  });
}

/* ---------- "Stop this email" ---------- */

async function stopMember(m: unknown, sig: unknown): Promise<string | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const member = T.memberIndex(seed, s).all.find((x) => T.pubId(x.id) === String(m ?? ""));
  if (!member) return null;
  const want = Buffer.from(stopSig(member.id));
  const got = Buffer.from(String(sig ?? ""));
  return want.length === got.length && timingSafeEqual(want, got) ? member.id : null;
}
/** The link in the email is a real one. Changes nothing (a mail scanner opens every link). */
export const monthlyStopValid = async (m: unknown, sig: unknown) => !!(await stopMember(m, sig));
/** One tap: this email is off for the member. Every other email is as it was. */
export async function monthlyStop(m: unknown, sig: unknown): Promise<boolean> {
  const id = await stopMember(m, sig);
  if (!id) return false;
  await T.mutate((d) => {
    d.profiles[id] = { ...(d.profiles[id] ?? {}), inviteMonthlyOff: true };
  });
  return true;
}

/* ---------- the admin's test and count ---------- */

export const NOT_ADMIN_MONTHLY = "Only an admin can do that.";
async function adminOf(token: string | null) {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me || !isAdmin(me)) throw new ActionError(NOT_ADMIN_MONTHLY);
  return { seed, s, me };
}

/**
 * "Send me this email": the admin's own, from their own contacts, to their own proven address and nowhere else. It works
 * with the switch off, marks nothing, and counts toward nothing: not the month, not the cap, not Admin's numbers.
 */
export async function sendMonthlyTest(token: string | null, origin?: string, nowMs = Date.now()): Promise<{ message: string }> {
  const { seed, s, me } = await adminOf(token);
  if (!emailEnabled()) throw new ActionError("Merlin can't send email right now. Email isn't set up on this server.");
  if (!provenAddress(seed, s, me.id)) throw new ActionError("Your address isn't proven yet. Sign in once with the link Merlin emails you, then try again.");
  const base = (publicBase() || origin || "").replace(/\/+$/, "");
  if (!base) throw new ActionError("Set RN_PUBLIC_URL first, so the email's button has somewhere to go.");
  const { plan } = await planOwn(seed, s, me, nowMs);
  if (!plan.list.length) throw new ActionError("No fractional in your own contacts can be invited now, so there is no email to send you.");
  const { mail, stopUrl } = mailFor(seed, s, me, plan, base, nowMs, false);
  const ok = await sendEmail(me.email, mail.subject, mail.text, mail.html, { unsubscribeUrl: stopUrl });
  if (!ok) throw new ActionError("That didn't go out. Try again in a minute.");
  return { message: "Sent to your own email." };
}

export interface MonthlyDry {
  /** Members who would get it now, and how many people their emails list: [1 person, 2, 3, 4, 5]. */
  members: number;
  listed: number[];
  /** Emails where nobody is named, only described. */
  unnamed: number;
  /** Members with contacts who would not: this month's went, the 3 emails in 7 days are used up, turned off (or closed, hidden, a test account), or nobody to list. */
  had: number;
  full: number;
  off: number;
  nobody: number;
}
/** The dry run: who would get it if it went now, as counts. Nothing is sent, marked or named. */
export async function monthlyDry(token: string | null, nowMs = Date.now()): Promise<MonthlyDry> {
  const { seed, s } = await adminOf(token);
  const out: MonthlyDry = { members: 0, listed: Array(MONTHLY_PEOPLE).fill(0), unnamed: 0, had: 0, full: 0, off: 0, nobody: 0 };
  const idx = T.memberIndex(seed, s);
  for (const id of sourced(s)) {
    const me = idx.byId.get(id);
    if (!me) continue;
    const stop = gateOf(seed, s, id, "toinvite", nowMs);
    if (monthsOf(s.grow, id).some((x) => x.m === monthOf(nowMs) && x.s !== "again")) out.had++;
    else if (stop) out[stop === "cap" ? "full" : "off"]++;
    else {
      const plan = (await planOwn(seed, s, me, nowMs).catch(() => null))?.plan;
      if (!plan?.list.length) out.nobody++;
      else {
        out.members++;
        out.listed[plan.list.length - 1]++;
        if (plan.list.every((p) => !p.name)) out.unnamed++;
      }
    }
    await breathe();
  }
  return out;
}
