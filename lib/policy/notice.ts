/**
 * The notice that Merlin's Privacy Policy changes (owner, Dec 22, 2026), RN_POLICY_NOTICE=1. A notice, not marketing: every
 * member with a proven address gets it once, whatever emails they turned off, and it takes no place under the 3 in 7 days.
 * Not a test, closed or removed account, nor an address that asked Merlin never to write.
 *
 *   - Never before POLICY.noticeAt, 9 AM to 8 PM Eastern. Who is told is settled at the first look.
 *   - One way out, lib/cadence/send.ts sendOnce: the mark is on the disk before it goes, so a restart or a second process
 *     never sends one twice. A refusal is tried again for that member alone, less and less often, then given up and counted.
 *     No answer from the mailer: asked again under the same key inside its 24 hours, when the mailer itself drops a second.
 *   - Paced: a few each look, one at a time, and a "too many" from the mailer ends the look.
 *   - Everyone told: the new version starts 7 days after the last one went (lib/policy/core.ts).
 *   - Someone who joins before it starts is told too, and the start doesn't wait for them.
 *
 * Logs carry counts only.
 */
import { emailEnabled, isInvalidAddress, sendEmail, sendEmailResult, mailAsk, mailShell, escHtml, footerNote } from "../email";
import type { SendOutcome } from "../email";
import { mailKey } from "../grow";
import { growOf } from "../growCore";
import { ActionError, isAdmin, loadSeed, loadState, memberByToken, tableInternals as T, type Seed, type State } from "../table";
import { isTest } from "../paths/links";
import { provenAddress } from "../cadence/own";
import { publicBase } from "../links";
import { sendOnce } from "../cadence/send";
import { POLICY, dayWords, inNoticeHours, noticeOn, policyDay, policyLive, runOf, startAfter, type Told } from "./core";

const MIN = 60_000;
const PER_LOOK = 60;
/** Under Resend's 2 requests a second. */
const GAP_MS = 600;
/** How long after a refusal it is tried again, by how many there were; then given up. */
const WAITS = [5 * MIN, 15 * MIN, 60 * MIN];
const TRIES = 24;
/** A notice on its way this long ago got no answer, or its process ended: it may have gone. */
const LOST_MS = 10 * MIN;
/** The mailer remembers a key for 24 hours: until then asking again can't make a second email, after that it is never asked. */
const KEY_MS = 23 * 60 * MIN;
const SLOT = POLICY.version;

/* ---------- the email ---------- */

/** The last two words stay on one line. */
const kept = (x: string) => x.replace(/ (\S+)$/, "\u00a0$1");

export function policyMail(base: string, day: string): { subject: string; text: string; html: string } {
  const subject = `Merlin's privacy policy changes ${dayWords(day)}`;
  const line = "Merlin will ask before its emails name people you know.";
  const pods = "Your pod counts your Google contacts only if you say yes.";
  const under = "Merlin will also keep your browser's time zone, so emails come at the right hour.";
  const cta = "Read what's changing";
  const url = `${base}/privacy?v=${POLICY.version}#changing`;
  // The sender said plainly: the other emails' line is a line about the product.
  const from = "From Merlin, by Revenue Nomad.";
  const why = "You get this notice because you have a Merlin account.";
  const note = footerNote();
  const text = [subject, "", line, pods, "", under, "", `${cta}: ${url}`, "", "--", why, from, ...(note ? [note] : [])].join("\n");
  const html = mailShell({ title: subject, preheader: line, body: mailAsk({ top: "", head: kept(subject), line: kept(`${line} ${pods}`), href: url, button: cta, under }), link: url, art: "letter", footer: [why, from, note].filter(Boolean).map((x) => escHtml(x as string)) });
  return { subject, text, html };
}

/* ---------- who ---------- */

type Out = "closed" | "test" | "unproven" | "optedOut" | "away";
/** Why this member isn't told, or null. */
function outOf(seed: Seed, s: State, id: string): Out | null {
  const idx = T.memberIndex(seed, s);
  const m = idx.byId.get(id);
  if (!m || s.closures?.[id]) return "closed";
  if (isTest(seed, s, id) || isInvalidAddress(m.email)) return "test";
  if (!T.signedIn(s, idx, id)) return "away";
  if (!/@/.test(m.email ?? "") || !provenAddress(seed, s, id)) return "unproven";
  const k = mailKey(m.email);
  return s.grow?.noMail?.includes(k) || s.claimPilot?.stopped?.includes(k) ? "optedOut" : null;
}
/** Everyone to tell, each address once, and how many aren't, by why. */
function whoNow(seed: Seed, s: State) {
  const idx = T.memberIndex(seed, s);
  // Closed and marked test accounts are on no list, so they are counted apart.
  const out: Record<Out, number> = { closed: Object.keys(s.closures ?? {}).length, test: idx.test.size, unproven: 0, optedOut: 0, away: 0 };
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const m of idx.all) {
    const why = outOf(seed, s, m.id);
    if (why) out[why]++;
    else if (!seen.has(mailKey(m.email))) {
      seen.add(mailKey(m.email));
      ids.push(m.id);
    }
  }
  return { ids, out };
}

/* ---------- the run ---------- */

const asking = (x: Told, nowMs: number) => x.s === "going" && nowMs - Date.parse(x.from ?? x.at) < KEY_MS;
const ready = (x: Told | undefined, nowMs: number) => {
  if (!x) return false;
  const ago = nowMs - Date.parse(x.at);
  return x.s === "due" || (x.s === "again" && ago >= WAITS[Math.min((x.n ?? 1) - 1, WAITS.length - 1)]) || (asking(x, nowMs) && ago >= LOST_MS);
};
/** Still to be told, or not known yet. */
const open = (x: Told, nowMs: number) => x.s === "due" || x.s === "again" || asking(x, nowMs);

let running = false;
/** One look (lib/jobs.ts, every few minutes): the notices due now. Returns how many went. */
export async function policyNotice(origin: string | undefined, nowMs = Date.now(), gapMs = GAP_MS): Promise<number> {
  if (!noticeOn() || running || nowMs < POLICY.noticeAt || !emailEnabled()) return 0;
  const base = (publicBase() || origin || "").replace(/\/+$/, "");
  if (!base) return 0;
  running = true;
  let sent = 0;
  try {
    let [seed, s] = await Promise.all([loadSeed(), loadState()]);
    if (policyLive(s.grow, nowMs)) return 0;
    const hours = inNoticeHours(nowMs);
    if (!runOf(s.grow)) {
      if (!hours) return 0;
      await T.mutate(
        (d, sd) => {
          const g = growOf(d);
          if (runOf(g)) return;
          const at = new Date(nowMs).toISOString();
          g.policy = { v: POLICY.version, at, to: Object.fromEntries(whoNow(sd, d).ids.map((id) => [id, { s: "due" as const, at }])) };
        },
        { durable: true },
      );
    }
    [seed, s] = await Promise.all([loadSeed(), loadState()]);
    // Joined (or proved their address) since: told as well, before the new version starts.
    const had = runOf(s.grow)!.to;
    const told = new Set(Object.keys(had).map((id) => mailKey(T.memberIndex(seed, s).byId.get(id)?.email ?? "")));
    const fresh = whoNow(seed, s).ids.filter((id) => !had[id] && !told.has(mailKey(T.memberIndex(seed, s).byId.get(id)!.email)));
    if (fresh.length)
      await T.mutate(
        (d) => {
          const run = runOf(d.grow);
          for (const id of fresh) if (run && !run.to[id]) run.to[id] = { s: "due", at: new Date(nowMs).toISOString(), late: true };
        },
        { durable: true },
      );
    const todo = Object.entries(runOf((await loadState()).grow)!.to).filter(([, x]) => (hours || x.late) && ready(x, nowMs));
    for (const [k, [id]] of todo.slice(0, PER_LOOK).entries()) {
      if (k && gapMs) await new Promise((r) => setTimeout(r, gapMs));
      let full = false;
      try {
        // Too many asked, or no answer at all: the rest wait for the next look.
        if (await tell(id, base, nowMs, (r) => (full = r.status === 429 || r.outcome === "error"))) sent++;
      } catch (e) {
        console.error("policy notice failed for one member", e instanceof Error ? e.name : "error");
      }
      if (full) break;
    }
    await settleStart(nowMs);
    if (sent) console.log(`policy notice: ${sent} sent`);
    return sent;
  } finally {
    running = false;
  }
}

async function tell(id: string, base: string, nowMs: number, said: (r: SendOutcome) => void): Promise<boolean> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const to = T.memberIndex(seed, s).byId.get(id)?.email ?? "";
  const mail = policyMail(base, policyDay(s.grow, nowMs, true)!);
  let busy = false;
  return sendOnce({
    id,
    kind: null,
    what: "policy",
    slot: SLOT,
    mail,
    retake: { afterMs: LOST_MS - MIN, untilMs: KEY_MS },
    nowMs,
    free: (d) => ready(runOf(d.grow)?.to[id], nowMs),
    mark: (d, at) => {
      const x = runOf(d.grow)!.to[id];
      if (x.s !== "going") x.from = at;
      x.s = "going";
      x.at = at;
    },
    settle: (d, _at, how) => {
      const run = runOf(d.grow);
      const x = run?.to[id];
      if (!run || !x) return;
      // Closed, removed or asked never to be written to since: no longer someone to tell.
      if (how === "gone") return void delete run.to[id];
      if (how === "sent") x.s = "sent";
      else {
        if (!busy || !x.n) x.n = (x.n ?? 0) + 1;
        // Given up only while the mailer takes others: an outage is waited out.
        x.s = x.n >= TRIES && Object.values(run.to).some((y) => y.s === "sent") ? "failed" : "again";
      }
    },
    still: (sd, d) => !outOf(sd, d, id),
    post: async (onceKey) => {
      let r = await sendEmailResult(to, mail.subject, mail.text, mail.html, { onceKey });
      // The key was used already (an earlier ask that got no answer): that one went.
      if (r.status === 409) r = { ok: true, outcome: "sent", status: 409 };
      busy = r.status === 429;
      said(r);
      return r;
    },
  });
}

/** Everyone settled at the start was told (or given up on): the day the new version starts, kept once. */
async function settleStart(nowMs: number) {
  const over = (d: Pick<State, "grow">) => {
    const run = runOf(d.grow);
    return !!run && !run.effective && !Object.values(run.to).some((x) => !x.late && open(x, nowMs));
  };
  if (!over(await loadState())) return;
  await T.mutate(
    (d) => {
      if (!over(d)) return;
      const run = runOf(d.grow)!;
      const last = Math.max(Date.parse(run.at), ...Object.values(run.to).filter((x) => !x.late && x.s !== "failed").map((x) => Date.parse(x.at)));
      run.effective = startAfter(last);
    },
    { durable: true },
  );
}

/* ---------- the page, and the admin ---------- */

/** What the policy page shows now: whether the new version is in effect, and the day it starts (null: not settled). Never throws. */
export async function policyNow(nowMs = Date.now()): Promise<{ live: boolean; day: string | null }> {
  try {
    const s = await loadState();
    return { live: policyLive(s.grow, nowMs), day: policyDay(s.grow, nowMs) };
  } catch {
    return { live: false, day: null };
  }
}

async function adminOf(token: string | null) {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me || !isAdmin(me)) throw new ActionError("Only an admin can do that.");
  return { seed, s, me };
}
/** "Test policy notice": the admin's own, to their own proven address. Marks and counts nothing, and works while the switch is off. */
export async function sendPolicyTest(token: string | null, origin?: string, nowMs = Date.now()): Promise<{ message: string }> {
  const { seed, s, me } = await adminOf(token);
  if (!emailEnabled()) throw new ActionError("Merlin can't send email right now. Email isn't set up on this server.");
  if (!provenAddress(seed, s, me.id)) throw new ActionError("Your address isn't proven yet. Sign in once with the link Merlin emails you, then try again.");
  const base = (publicBase() || origin || "").replace(/\/+$/, "");
  if (!base) throw new ActionError("Set RN_PUBLIC_URL first, so the email's button has somewhere to go.");
  const mail = policyMail(base, policyDay(s.grow, nowMs, true)!);
  if (!(await sendEmail(me.email, mail.subject, mail.text, mail.html))) throw new ActionError("That didn't go out. Try again in a minute.");
  return { message: "Sent to your own email." };
}
export interface PolicyCount {
  /** Members who would be told if it went now, and those who wouldn't, by why. */
  members: number;
  out: Record<Out, number>;
}
export async function policyCount(token: string | null): Promise<PolicyCount> {
  const { seed, s } = await adminOf(token);
  const { ids, out } = whoNow(seed, s);
  return { members: ids.length, out };
}
