/**
 * A lead, told the moment it is stored (RN_LOOK_HOME; lib/proof stores it first, in State.proof): an email whose reply goes to them, the
 * member's own Slack with their name on it, and the bell. Home shows it by itself (home.ts). There is no limit on these.
 */
import { sendEmail } from "../email";
import { mailButton, mailCompany, mailH, mailP, mailQuote, mailShell } from "../emailArt";
import { MAIL, escHtml } from "../mailTokens";
import { pushInbox } from "../inbox";
import { loadSeed, loadState, tableInternals, type Member, type State } from "../table";
import { lookHomeOn } from "./env";
import { firstWord, leadHead, leadOf, replyHref, roleAt, type Lead } from "./lead";
import { howLong } from "./words";

/** Tells the member. Once a lead, and never throws. */
export function tellLead(member: string, leadId: string): void {
  void tellLeadNow(member, leadId).catch(() => console.error("visitors: a lead was not told; it is on Home"));
}
export async function tellLeadNow(member: string, leadId: string, nowMs = Date.now()): Promise<{ email: boolean; slack: boolean }> {
  const none = { email: false, slack: false };
  if (!lookHomeOn()) return none;
  const [seed, s0] = await Promise.all([loadSeed(), loadState()]);
  const me = tableInternals.memberIndex(seed, s0).byId.get(member);
  const l = leadOf(s0, member, leadId);
  if (!me || !l || s0.closures?.[member]) return none;
  // The bell's line is written first, once: a second call finds it and stops, so nobody is told twice.
  const at = new Date(nowMs).toISOString();
  const first = await tableInternals.mutate((d) => pushInbox(d, member, [{ id: `lead:${l.id}`, at, kind: "looking", line: leadHead(l), href: "/", alert: "looking" }]) > 0);
  if (!first) return none;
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
    // Slack opens no email app: Home has the lead first, with Reply.
    url: `${base}/`, button: `Reply to ${firstWord(l.name)}`, ...(deal ? { second: { text: "Open the deal", url: deal } } : {}),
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
      footer: ["You get this email when someone sends the form on your public pages."],
    }),
  };
}
