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
 *  Who is named. Someone in a file the member uploaded whose own row says they are a fractional, or someone Merlin's public
 *  record already names to this member (lib/peers.ts inviteeFor: the directory's rules, California and Remove my name
 *  included). Everyone else, a Google contact above all, is described and counted, never named: "A fractional CFO in your
 *  contacts". A company still locked to the member reads "a company on Merlin". No address and no source is ever in it.
 *
 *  Once. The month is kept on the member before the email goes, and only once that is on the disk; RN_DB_CLAIMS=leases also
 *  takes a key in Postgres, so two processes send one. A process that ends in between leaves that month unsent. Only a send
 *  the mailer refused goes again, on another day of the three.
 *
 * Logs carry counts only.
 */
import { createHash, createHmac, timingSafeEqual } from "crypto";
import { ActionError, isAdmin, loadSeed, loadState, memberByToken, normName, tableInternals as T, type Member, type Seed, type State } from "./table";
import { candIds, candidatesOf, gateOf, lastInvited, mailKey, sendCapped, type HeldCandidate } from "./grow";
import { REINVITE_DAYS, growOf } from "./growCore";
import { domainSignal, titleSignals } from "./fractionalSignals";
import { emailEnabled, sendEmail } from "./email";
import { emailLinker } from "./emailIn";
import { monthlyInviteEmail, type MonthlyRow } from "./growMail";
import { logAlert } from "./inbox";
import { publicBase } from "./links";
import { networkOn } from "./google/types";
import { PERSON_NAME_RE } from "./tableFields";
import { claimsOn, once, unclaim } from "./db/claims";
import { MONTHLY_KEEP, MONTHLY_PEOPLE, MONTHLY_SHOWS, buyersIn, monthOf, monthlyDue, monthlyOn, monthlyPick, monthsOf, roleOf, roleWords, unnamedWords, type Role, type Tier } from "./inviteMonthlyCore";

const DAY = 86_400_000;
export const MONTHLY_SETTINGS = "/?p=settings&sec=notif";

/* ---------- who is in one member's email ---------- */

interface Person {
  /** Their id on this member's invite screen, and every other id they can have there. */
  id: string;
  ids: string[];
  name: string | null;
  role: Role;
  reason: string | null;
  /** The seat's company, when it is the reason and the member sees its name. */
  company: string | null;
  tier: Tier;
  shown: number;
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

export async function planFor(seed: Seed, s: State, me: Member, nowMs: number): Promise<MonthlyPlan> {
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
  const out: Person[] = [];
  for (const c of (await candidatesOf(seed, s, me, nowMs)).list) {
    if (c.grade !== "strong") continue;
    const hit = c.who ? inviteeFor(seed, s, me, c.who, nowMs) : null;
    // On Merlin's record and not to be invited through it (their name taken off, a rule of the directory's): left out.
    if (c.who && !hit) continue;
    const held = hit?.held ? mailKey(hit.held) : null;
    if (held && noMail.has(held)) continue;
    if (hit ? !c.email && !held : c.reach === "none") continue;
    if (askedNames.has(normName(hit?.name ?? c.name)) || hit?.seats.some((x) => askedSeats.has(x))) continue;
    const ids = candIds(me, c);
    const since = invitedAt(c);
    const shown = past.filter((x) => Date.parse(x.at) > since && x.p.some((id) => ids.includes(id))).length;
    if (shown >= MONTHLY_SHOWS) continue;
    out.push({ id: c.id, ids, shown, ...sayOf(c, hit) });
  }
  return { n: out.length, list: monthlyPick(out) };

  /** What the email says of one person: named with a true reason, or described. */
  function sayOf(c: HeldCandidate, hit: { name: string; seatCos: string[]; seatId: string; fn: string | null } | null): Pick<Person, "name" | "role" | "reason" | "company" | "tier"> {
    if (hit) {
      const seen = hit.seatCos.filter((id) => !T.identityHidden(g, s, idx, tracks, me, id) && g.companies.get(id)?.name);
      const target = seen.find((id) => targets.has(id) || targets.has(T.pubId(id)));
      const co = target ?? seen[0];
      const company = co ? g.companies.get(co)!.name : null;
      const seat = g.engagements.get(hit.seatId);
      const own = roleOf(c.file?.title);
      const where = target ? ((s.pipeline?.[me.id]?.entries ?? []).some((e) => e.stage !== "lost" && (e.companyId === target || e.companyId === T.pubId(target))) ? ", in your pipeline" : ", on your target list") : "";
      return { name: plainName(hit.name), role: own.one ? own : roleOf(seat ? T.live(seat, s, "role") : null, hit.fn), reason: company ? `Held a seat at ${company}${where}` : "Held a seat at a company on Merlin", company, tier: target ? 4 : 3 };
    }
    const f = c.file;
    // Every word about someone named comes from the file: their row alone must say they are a fractional.
    const says = !!f && (titleSignals(f.title, f.company)[0]?.kind === "title" || !!domainSignal(f.email));
    const name = says ? plainName(f.name) : null;
    if (!name) return { name: null, role: roleOf(c.title), reason: null, company: null, tier: 1 };
    const buyers = buyersIn(f!.title, industries);
    return { name, role: roleOf(f!.title), reason: buyers ? `Works with ${buyers} companies, like you` : "In your contacts", company: null, tier: buyers ? 2 : 1 };
  }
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
      rows.push({ name: p.name, line: [roleWords(p.role), p.reason].filter(Boolean).join(" · ") });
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
    unnamed: alike.size > 0,
    first: lead ? `${lead.name} held a seat at ${lead.company}.` : null,
    url: link(pick),
    settingsUrl: link(MONTHLY_SETTINGS),
    stopUrl,
  });
  return { mail, stopUrl };
}

/* ---------- the run ---------- */

const keyOf = (id: string, month: string) => `${createHash("sha256").update(id).digest("hex").slice(0, 24)}:${month}`;
const sourced = (s: State): string[] => [...new Set([...Object.keys(networkOn() ? ((s as { network?: object }).network ?? {}) : {}), ...Object.keys((s as { paths?: object }).paths ?? {})])];
/** The page goes on being served between two members. */
const breathe = () => new Promise<void>((r) => setImmediate(r));

let running = false;
/**
 * This month's email to every member due one (lib/grow.ts growTick asks hourly on its mornings). Nothing unless
 * RN_INVITE_MONTHLY=1, email is on and it is one of those mornings. One member failing never stops the rest. Returns how many went.
 */
export async function monthlyInvites(base: string, nowMs = Date.now()): Promise<number> {
  const month = monthlyDue(nowMs);
  if (!monthlyOn() || !month || !base || !emailEnabled() || running) return 0;
  running = true;
  let sent = 0;
  try {
    for (const id of sourced(await loadState())) {
      try {
        if (await sendOne(id, month, base, nowMs)) sent++;
      } catch (e) {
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

async function sendOne(id: string, month: string, base: string, nowMs: number): Promise<boolean> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = T.memberIndex(seed, s).byId.get(id);
  const free = (d: Pick<State, "grow">) => {
    const x = monthsOf(d.grow, id).find((y) => y.m === month);
    return !x || (x.s === "again" && x.at.slice(0, 10) < today(nowMs));
  };
  // A full cap is looked at again on the next look, to the end of the three mornings. Nothing is kept until it goes.
  if (!me || !free(s) || gateOf(seed, s, id, "toinvite", nowMs)) return false;
  const plan = await planFor(seed, s, me, nowMs);
  if (!plan.list.length) return false;
  const { mail, stopUrl } = mailFor(seed, s, me, plan, base, nowMs, true);
  const key = keyOf(id, month);
  if (claimsOn("leases")) {
    const mine = await once("leases", "toinvite", key, 45 * DAY);
    if (mine !== "down" && !mine.first) return false;
  }
  const at = new Date(nowMs).toISOString();
  const marked = await T.mutate(
    (d) => {
      if (!free(d)) return false;
      const all = (growOf(d).monthly ??= {});
      all[id] = [...(all[id] ?? []).filter((x) => x.m !== month), { m: month, at, s: "going" as const, p: plan.list.map((p) => p.id) }].slice(-MONTHLY_KEEP);
      return true;
    },
    { durable: true },
  );
  if (!marked) return false;
  let silent = false;
  const how = await sendCapped(id, "toinvite", mail, { unsubscribeUrl: stopUrl, onceKey: `toinvite:${key}`, tell: (r) => (silent = r.outcome === "error") }, nowMs);
  // The mailer never answered: it may have gone, so the month stays marked and it never goes again.
  if (how === "failed" && silent) return false;
  if (how !== "sent" && claimsOn("leases")) await unclaim("leases", "toinvite", key);
  await T.mutate((d) => {
    const all = growOf(d).monthly?.[id];
    const x = all?.find((y) => y.m === month && y.at === at);
    if (!all || !x) return;
    if (how === "sent") {
      x.s = "sent";
      logAlert(d, id, [{ at, alert: "toinvite", kind: "invite", channel: "email", count: 1 }], nowMs);
    } else if (how === "failed") Object.assign(x, { s: "again", p: [] });
    else all.splice(all.indexOf(x), 1);
  });
  return how === "sent";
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
  if (!seed.members.some((m) => m.id === me.id) && !s.members.find((m) => m.id === me.id)?.proven) throw new ActionError("Your address isn't proven yet. Sign in once with the link Merlin emails you, then try again.");
  const base = (publicBase() || origin || "").replace(/\/+$/, "");
  if (!base) throw new ActionError("Set RN_PUBLIC_URL first, so the email's button has somewhere to go.");
  const plan = await planFor(seed, s, me, nowMs);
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
      const plan = await planFor(seed, s, me, nowMs).catch(() => null);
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
