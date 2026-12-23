/**
 * The email that tells a member Merlin will record the steps they take (owner, Dec 23, 2026; lib/policy/steps.ts). It goes
 * only when an admin taps Send in Admin, Tools, never from a job:
 *
 *   - once to each member, ever. The send is kept before the email goes out, so a second tap, or two admins, never write twice;
 *   - it names the member's own day, 14 days or more after it goes, and recording for them never starts before that day;
 *   - it is notice of a change to the Privacy Policy, not marketing: it takes no place in the weekly email limit
 *     (lib/growCore.ts) and has no unsubscribe link. Its button opens the switch;
 *   - never to a test or team account, a closed account, someone who joined knowing (Privacy 1.9), or someone who
 *     already turned it off.
 */
import { emailEnabled, isInvalidAddress, mailBlocked, sendEmailResult, type SendOpts, type SendOutcome } from "./email";
import { mailButton, mailH, mailLabel, mailP, mailShell, mailFootLink, mailList } from "./emailArt";
import { escHtml, footerNote, oneLine } from "./mailTokens";
import { publicBase } from "./links";
import { dayWords } from "./policy/core";
import { dayFor, joinedKnowing, stepsOff } from "./policy/steps";
import { growOf } from "./growCore";
import { ActionError, isAdmin, loadSeed, loadState, memberByToken, testAccountIds, tableInternals as T, type Seed, type State } from "./table";

export const NOT_ADMIN_STEPS = "Only an admin can send this email.";
/** Emails in one tap: a request that ends while the page still waits. The button says how many are left. */
export const STEPS_SEND_MAX = 40;

const NEVER = ["Your contacts", "Your notes and messages", "What you search for", "Which companies are in your pipeline"];
const WHY = "Merlin sends this once, because its Privacy Policy changes. Merlin is a data exchange for fractional operators, from Revenue Nomad.";

/** The email. `day`: ISO, the day it starts for this member. `base`: the site. */
export function stepsEmail(o: { day: string; base: string }) {
  const day = dayWords(o.day);
  const settings = `${o.base}/?p=settings&sec=priv`;
  const policy = `${o.base}/privacy#steps`;
  const subject = `From ${day}, Merlin records the steps you take`;
  const what = "The pages you open and what you do there, such as saving a company. Revenue Nomad's admins see them, to fix what gets in your way.";
  const off = "You can turn it off now, or any time. Merlin then deletes what it recorded.";
  const text = [subject, "", what, "", "Merlin never records:", ...NEVER.map((x) => `- ${x}`), "", off, "", `Choose on or off: ${settings}`, `See what changes: ${policy}`, "", "--", WHY].join("\n");
  const note = footerNote();
  const html = mailShell({
    title: subject,
    preheader: "Never your contacts, notes, messages or searches. You can turn it off.",
    link: settings,
    body: [
      mailLabel("Privacy"),
      mailH(escHtml(subject).replace("steps you take", "steps you&nbsp;take")),
      mailP(escHtml(what)),
      mailP("<strong>Merlin never records:</strong>", "margin-bottom:8px;"),
      mailList(NEVER),
      mailP(escHtml(off)),
      mailButton(settings, "Choose on or off", "margin:0 0 8px"),
    ].join("\n"),
    footer: [mailFootLink(policy, "See what changes in the Privacy Policy"), escHtml(WHY), note ? escHtml(note) : ""],
  });
  return { subject, text, html };
}

export interface StepsNoticeLook {
  /** Members it would go to now. */
  left: number;
  sent: number;
  /** The mail service gave no answer: it may have gone. Not written to again, and nothing of theirs is recorded. */
  unsure: number;
  /** Turned it off. */
  off: number;
  /** Joined knowing. */
  joined: number;
  /** The day an email sent now names. */
  day: string;
  email: { subject: string; html: string };
  max: number;
}
function people(seed: Seed, s: State) {
  const tests = testAccountIds(seed.members, s);
  const seen = new Set<string>();
  return [...seed.members, ...s.members].filter((m) => !seen.has(m.id) && !!seen.add(m.id) && !tests.has(m.id) && !s.closures?.[m.id]);
}
/** Who it goes to now, one email an address. */
function toSend(seed: Seed, s: State) {
  const told = s.grow?.steps?.told ?? {};
  const mails = new Set<string>();
  return people(seed, s).filter((m) => {
    const to = oneLine(m.email ?? "").toLowerCase();
    if (!to.includes("@") || told[m.id] || joinedKnowing(s, m.id) || stepsOff(s, m.id) || isInvalidAddress(to) || mailBlocked(to) || mails.has(to)) return false;
    mails.add(to);
    return true;
  });
}
async function adminOf(token: string | null) {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me || !isAdmin(me)) throw new ActionError(NOT_ADMIN_STEPS);
  return { seed, s, me };
}
const baseOf = (origin?: string) => {
  const base = (publicBase() || origin || "").replace(/\/+$/, "");
  if (!base) throw new ActionError("Set RN_PUBLIC_URL first, so the email's button has somewhere to go.");
  return base;
};

export async function stepsNoticeLook(token: string | null, origin?: string, nowMs = Date.now()): Promise<StepsNoticeLook> {
  const { seed, s } = await adminOf(token);
  const all = people(seed, s);
  const told = s.grow?.steps?.told ?? {};
  const day = dayFor(nowMs);
  const { subject, html } = stepsEmail({ day, base: baseOf(origin) });
  return {
    left: toSend(seed, s).length,
    sent: all.filter((m) => told[m.id]?.ok).length,
    unsure: all.filter((m) => told[m.id] && !told[m.id].ok).length,
    off: all.filter((m) => stepsOff(s, m.id)).length,
    joined: all.filter((m) => joinedKnowing(s, m.id)).length,
    day,
    email: { subject, html },
    max: STEPS_SEND_MAX,
  };
}

/** To the admin's own address only. It marks and counts nothing. */
export async function stepsNoticeTest(token: string | null, origin?: string, nowMs = Date.now()): Promise<{ message: string }> {
  const { me } = await adminOf(token);
  if (!emailEnabled()) throw new ActionError("Merlin can't send email right now. Email isn't set up on this server.");
  const m = stepsEmail({ day: dayFor(nowMs), base: baseOf(origin) });
  const r = await sendEmailResult(me.email, m.subject, m.text, m.html);
  if (!r.ok) throw new ActionError("That didn't go out. Try again in a minute.");
  return { message: "Sent to your own email." };
}

export interface StepsSent {
  sent: number;
  failed: number;
  unsure: number;
}
type Send = (to: string, subject: string, text: string, html: string, opts: SendOpts) => Promise<SendOutcome>;
/** Send to the next members, STEPS_SEND_MAX at most. `count`: how many the admin's page said are left; another number, nothing goes. */
export async function stepsNoticeSend(token: string | null, count: unknown, o: { origin?: string; nowMs?: number; send?: Send } = {}): Promise<StepsSent> {
  await adminOf(token);
  const send = o.send ?? sendEmailResult;
  if (!o.send && !emailEnabled()) throw new ActionError("Merlin can't send email right now. Email isn't set up on this server.");
  const base = baseOf(o.origin);
  const nowMs = o.nowMs ?? Date.now();
  const at = new Date(nowMs).toISOString();
  const day = dayFor(nowMs);
  // Kept first, in one write: whoever taps next finds these taken.
  const picked = await T.mutate((s, seed) => {
    const all = toSend(seed, s);
    if (all.length !== count) throw new ActionError("The number of members changed. Look again, then send.");
    const told = ((growOf(s).steps ??= {}).told ??= {});
    return all.slice(0, STEPS_SEND_MAX).map((m) => ((told[m.id] = { at, day }), { id: m.id, to: m.email! }));
  });
  const m = stepsEmail({ day, base });
  const out: StepsSent = { sent: 0, failed: 0, unsure: 0 };
  const how = new Map<string, "sent" | "failed">();
  for (const p of picked) {
    const go = () => send(p.to, m.subject, m.text, m.html, { onceKey: `steps-notice:${p.id}:${at}` }).catch((): SendOutcome => ({ ok: false, outcome: "error" }));
    let r = await go();
    // No answer: asked again under the same name, which the mail service sends no second time.
    if (r.outcome === "error") r = await go();
    if (r.ok) how.set(p.id, "sent"), out.sent++;
    else if (r.outcome === "error") out.unsure++;
    else how.set(p.id, "failed"), out.failed++;
  }
  await T.mutate((s) => {
    const told = s.grow?.steps?.told ?? {};
    for (const [id, x] of how) {
      if (told[id]?.at !== at) continue;
      if (x === "sent") told[id].ok = true;
      // Refused: it never went, so it may be tried again another day.
      else delete told[id];
    }
  });
  console.log(`steps-notice send picked=${picked.length} sent=${out.sent} failed=${out.failed} unsure=${out.unsure}`);
  return out;
}
