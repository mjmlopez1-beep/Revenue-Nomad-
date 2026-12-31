/**
 * A lead, told the moment it is stored (RN_LOOK_HOME; lib/proof stores it first, in State.proof): an email whose reply goes to them, the
 * member's own Slack with their name on it, and the bell. Home shows it by itself (home.ts).
 *
 * A flood never becomes a flood of alerts: after LEADS_HOUR in an hour or LEADS_DAY in a day, and for every doubtful one, the leads that
 * wait are told together, at most once in WAIT. None is left untold, and each is in the member's list the moment it is sent.
 */
import { bookIn } from "../proof/core";
import type { ProofBook } from "../proof/types";
import { sendEmail } from "../email";
import { mailButton, mailCompany, mailH, mailP, mailQuote, mailShell } from "../emailArt";
import { MAIL, escHtml } from "../mailTokens";
import { pushInbox } from "../inbox";
import { loadSeed, loadState, tableInternals, type Member, type State } from "../table";
import { lookHomeOn } from "./env";
import { firstWord, leadHead, leadOf, replyHref, roleAt, type Lead } from "./lead";
import { howLong } from "./words";

const HOUR = 3_600_000;
export const LEADS_HOUR = 5;
export const LEADS_DAY = 15;
const WAIT = 4 * HOUR;
type Told = { own: true } | { n: number; who: string[] } | null;

/** The leads nobody was told of yet, as one: marked told here, inside mutate. Null: none, or the last such alert was a moment ago. */
function together(d: State, b: ProofBook, member: string, nowMs: number): Told {
  const t = (b.told ??= { own: [] });
  if (t.all && nowMs - Date.parse(t.all) < WAIT) return null;
  const wait = (b.leads ?? []).filter((l) => l.settled && !l.told && !l.done && (lookHomeOn() || !!l.linkId));
  if (!wait.length) return null;
  for (const l of wait) l.told = true;
  t.all = new Date(nowMs).toISOString();
  pushInbox(d, member, [{ id: `leads:${t.all}`, at: t.all, kind: "looking", line: manyHead(wait.length), href: "/?p=evidence", alert: "looking" }]);
  return { n: wait.length, who: wait.filter((l) => !l.doubt).slice(0, 5).map((l) => [l.name, l.company?.name].filter(Boolean).join(", ")) };
}
/** "7 new messages from your pages". */
export const manyHead = (n: number): string => `${n} new ${n === 1 ? "message" : "messages"} from your pages`;
async function sendMany(member: string, x: { n: number; who: string[] }, nowMs: number): Promise<{ email: boolean; slack: boolean }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = tableInternals.memberIndex(seed, s).byId.get(member);
  const n = await import("../notify/index");
  const url = `${n.baseOf(s)}/?p=evidence`;
  const head = manyHead(x.n);
  const [email, slack] = await Promise.all([
    me?.email
      ? sendEmail(me.email, head, [head, x.who.map((w) => `- ${w}`).join("\n"), `See your leads: ${url}`].filter(Boolean).join("\n\n"), mailShell({
          title: head, preheader: x.who[0] ?? head, link: url,
          body: [mailH(escHtml(head)), ...x.who.map((w) => mailP(escHtml(w), "margin:0 0 6px")), mailButton(url, "See your leads", "margin:14px 0 0")].join("\n"),
          footer: ["You get this email when someone sends the form on your public pages."],
        }), { onceKey: `leads-${member}-${nowMs}` })
      : false,
    n.postToKind(member, "slack", { kind: "watch", count: x.n, headline: head, lines: x.who, url, button: "See your leads" }, [{ alert: "looking", count: x.n }]),
  ]);
  return { email: !!email, slack: slack === true };
}
/** The daily jobs' look (lib/jobs.ts, each turn): leads that waited for the alert about all of them. */
export async function tellWaiting(nowMs = Date.now()): Promise<void> {
  const s = await loadState();
  if (!lookHomeOn() && !Object.values(s.proof?.by ?? {}).some((b) => b.leads?.some((l) => l.linkId && !l.told))) return;
  for (const [id, b] of Object.entries(s.proof?.by ?? {})) {
    if (s.closures?.[id] || !b.leads?.some((l) => l.settled && !l.told && !l.done && (lookHomeOn() || !!l.linkId))) continue;
    const got = await tableInternals.mutate((d) => ((x) => (x ? together(d, x, id, nowMs) : null))(bookIn(d, id)));
    if (got && "n" in got) await sendMany(id, got, nowMs).catch(() => console.error("visitors: leads were not told; they are in the list"));
  }
}

/** Tells the member. Once a lead, and never throws. */
export function tellLead(member: string, leadId: string): void {
  void tellLeadNow(member, leadId).catch(() => console.error("visitors: a lead was not told; it is on Home"));
}
export async function tellLeadNow(member: string, leadId: string, nowMs = Date.now()): Promise<{ email: boolean; slack: boolean }> {
  const none = { email: false, slack: false };
  const [seed, s0] = await Promise.all([loadSeed(), loadState()]);
  const me = tableInternals.memberIndex(seed, s0).byId.get(member);
  const l = leadOf(s0, member, leadId);
  // One from a private link (RN_CASE_TALK) is told whatever Home shows: nothing else says someone wrote.
  if (!lookHomeOn() && !l?.linkId) return none;
  if (!me || !l || s0.closures?.[member]) return none;
  // The bell's line and the mark are written first, once: a second call finds them and stops, so nobody is told twice.
  const at = new Date(nowMs).toISOString();
  const how = await tableInternals.mutate((d): Told => {
    const b = bookIn(d, member);
    const x = b?.leads?.find((y) => y.id === leadId);
    if (!b || !x || x.told) return null;
    const t = (b.told ??= { own: [] });
    t.own = t.own.filter((y) => nowMs - Date.parse(y) < 24 * HOUR);
    if (x.doubt || t.own.length >= LEADS_DAY || t.own.filter((y) => nowMs - Date.parse(y) < HOUR).length >= LEADS_HOUR) return together(d, b, member, nowMs);
    x.told = true;
    t.own.push(at);
    pushInbox(d, member, [{ id: `lead:${l.id}`, at, kind: "looking", line: leadHead(l), href: lookHomeOn() ? "/" : "/?p=evidence", alert: "looking" }]);
    return { own: true };
  });
  if (!how) return none;
  if ("n" in how) return sendMany(member, how, nowMs);
  const n = await import("../notify/index");
  const s = await loadState();
  const base = n.baseOf(s);
  const mail = leadMail(l, me, base);
  const [email, slack] = await Promise.all([
    me.email ? sendEmail(me.email, mail.subject, mail.text, mail.html, { replyTo: l.email, onceKey: `lead-${l.id}` }) : false,
    n.postToKind(member, "slack", leadAlert(l, s, base, n.slackUserOf(s, member)), [{ alert: "looking", count: 1 }]),
  ]);
  return { email: !!email, slack: slack === true };
}
const dealUrl = (l: Lead, base: string): string | null => (l.entry && l.company?.id ? `${base}/?p=pipeline&c=${encodeURIComponent(tableInternals.pubId(l.company.id))}` : null);
const logoOf = (l: Lead, base: string) => (l.company?.id ? `${base}/api/logo/${encodeURIComponent(tableInternals.pubId(l.company.id))}?mail=1` : null);

export function leadAlert(l: Lead, s: State, base: string, user?: string): Parameters<typeof import("../notify/index").postToKind>[2] {
  const lines = l.reads.slice(0, 5).map((r) => `${r.title}${r.secs >= 1 ? ` · ${howLong(r.secs)}` : ""}`);
  const deal = dealUrl(l, base);
  const logo = logoOf(l, base);
  return {
    kind: "watch", count: 1, headline: leadHead(l), lines,
    // Slack opens no email app: Home has the lead first, with Reply. Without that Home, their case studies have it.
    url: lookHomeOn() ? `${base}/` : `${base}/?p=evidence`, button: `Reply to ${firstWord(l.name)}`, ...(deal ? { second: { text: "Open the deal", url: deal } } : {}),
    ...(deal ? { footer: `${l.company!.name} moved to Replied in your Pipeline.` } : {}),
    card: { ...(lines.length ? { title: `What ${firstWord(l.name)} read` } : {}), lines, ...(l.note ? { quote: l.note } : {}), ...(logo ? { image: { url: logo, alt: l.company!.name } } : {}), lead: true, ...(user ? { mention: user } : {}) },
  };
}
export function leadMail(l: Lead, me: Pick<Member, "name">, base: string): { subject: string; text: string; html: string } {
  const first = firstWord(l.name);
  const head = `${l.name} wants to talk to you.`;
  const deal = dealUrl(l, base);
  const href = replyHref(l, me.name);
  const under = `Your reply to this email goes straight to ${first}.`;
  const cell = (side: string) => `padding:11px 0;border-top:1px solid ${MAIL.line};font-family:${MAIL.font};font-size:16px;line-height:22px;text-align:${side}`;
  const reads = l.reads.length
    ? `${mailP(`<b>What ${escHtml(first)} read</b>`, "margin:18px 0 8px")}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px">${l.reads
        .slice(0, 8)
        .map((r) => `<tr><td class="cb-ink" style="${cell("left")};color:${MAIL.ink}">${escHtml(r.title)}</td><td class="cb-muted" style="${cell("right")};color:${MAIL.muted};white-space:nowrap">${r.secs >= 1 ? howLong(r.secs) : ""}</td></tr>`)
        .join("")}</table>`
    : "";
  return {
    subject: leadHead(l),
    text: [head, l.note ? `"${l.note}"` : "", [roleAt(l), l.email].filter(Boolean).join("\n"), l.reads.length ? [`What ${first} read`, ...l.reads.slice(0, 8).map((r) => `- ${r.title}${r.secs >= 1 ? `, ${howLong(r.secs)}` : ""}`)].join("\n") : "", deal ? `Open the deal: ${deal}` : "", under].filter(Boolean).join("\n\n"),
    html: mailShell({
      title: leadHead(l), preheader: l.note ?? head, link: base,
      body: [
        mailH(escHtml(head)),
        l.note ? mailQuote(escHtml(l.note), "margin:0 0 16px") : "",
        l.company ? mailCompany({ name: l.company.name, title: roleAt(l), line: l.email, logo: logoOf(l, base) }) : mailP(escHtml(l.email)),
        reads,
        mailButton(href, `Reply to ${first}`, "margin:14px 0 0"),
        deal ? mailButton(deal, "Open the deal", "margin:12px 0 0", "outline") : "",
        mailP(escHtml(under), `margin:18px 0 0;color:${MAIL.muted}`),
      ].filter(Boolean).join("\n"),
      footer: [l.linkId ? "You get this email when someone sends the form on a case study you shared." : "You get this email when someone sends the form on your public pages."],
    }),
  };
}
