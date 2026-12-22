/**
 * The emails of growing through members (lib/grow.ts), in the look every Merlin email shares:
 *
 *   inviteEmail   Flow 1: "Dana wants to be able to send you work", sent as "Dana Whitlock via Merlin"
 *                 after the member read it and tapped Send. One button, "Find your way in".
 *   remindEmail   its one reminder, on day 5 when they haven't joined.
 *   connectEmail  Connect: "<Member> would like to refer you business", the member's own note
 *                 and why they'd connect, sent on their tap, with "Find your way in" and "Don't invite me again".
 *   knownEmail    Flow 2: "You and Marcus already know each other", to both members of a mutual pair,
 *                 with the real reason. Say hi opens a message on Merlin; it sends nothing by itself.
 *
 *   monthlyInviteEmail  once a month: the fractionals a member knows who aren't on Merlin yet, to that member (lib/inviteMonthly.ts).
 *
 * Every invite email says why it came, that Merlin sends one reminder at most, and has a one-tap
 * "Don't email me again" (List-Unsubscribe too). Never anyone's email address in the words.
 */
import { MAIL, escHtml, footerNote, mailAvatar, mailButton, mailCallout, mailChain, mailFootLink, mailH, mailLabel, mailP, mailPeople, mailPerson, mailQuote, mailShell, mailSmall, oneLine } from "./email";
import { favorWords, firstOf, knownWords, remindWords, type FavorIn } from "./growCore";
import { CONNECT_MAX, connectSubject } from "./connectCore";

/** Every button that starts joining says this (the site's own buttons). */
export const JOIN_WORDS = "Find your way in";
/** The button in a member's own invite says whose it is (owner copy, Dec 16): "Accept Dana's invite". */
export function acceptWords(inviter: string): string {
  const first = oneLine(String(inviter ?? "")).split(" ")[0];
  return first ? `Accept ${first}'s invite` : "Accept the invite";
}
const FROM = "Merlin is where fractionals refer work to each other and collaborate, from Revenue Nomad.";

function foot(lines: string[], stopUrl?: string, settingsUrl?: string, stopWords = "Don't email me again", settingsWords = "Notifications") {
  const note = footerNote();
  return {
    text: ["--", ...lines, ...(stopUrl ? [`${stopWords}: ${stopUrl}`] : []), ...(settingsUrl ? [`${settingsWords}: ${settingsUrl}`] : []), FROM, ...(note ? [note] : [])],
    html: [...lines.map(escHtml), stopUrl ? mailFootLink(stopUrl, stopWords) : "", settingsUrl ? mailFootLink(settingsUrl, settingsWords) : "", escHtml(FROM), note ? escHtml(note) : ""].filter(Boolean),
  };
}

/**
 * How the work reaches them, drawn: You, the member who invites, the people who hire at that member's clients. The words
 * under it say the same (favorWords, remindWords): it names no client and counts nothing.
 */
const inviteChain = (inviter: string, title?: string | null, reason?: string | null) =>
  mailChain([{ name: "You", you: true }, { name: oneLine(inviter).slice(0, 60) || "A fractional", line: title ?? null }, { name: `${firstOf(inviter)}'s clients`, line: "Decision makers", mark: "\u2605" }], undefined, reason);

/** The stop link in a Connect email: honored for every member and every way of inviting. */
export const NO_INVITE_WORDS = "Don't invite me again";

/**
 * Connect (a fractional's card or seat, lib/grow.ts, lib/connectCore.ts): sent as "<Member> via Merlin" on their tap.
 * The subject says who it's from, then the member's own note as they edited it, why they'd connect, and one button,
 * "Find your way in". No reminder follows. The address is never in the words.
 */
export function connectEmail(o: { inviter: string; note: string; reason: string | null; link: string; stopUrl: string }) {
  const first = firstOf(o.inviter);
  const subject = connectSubject(o.inviter);
  const link = oneLine(o.link);
  const paras = String(o.note ?? "")
    .replace(/\r/g, "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const reason = o.reason ? oneLine(o.reason) : "";
  const f = foot([`${first} asked Merlin to send you this. Merlin never shares your email, and never sends more than ${CONNECT_MAX} from ${first}.`], o.stopUrl, undefined, NO_INVITE_WORDS);
  const cta = acceptWords(o.inviter);
  const text = [subject, "", ...paras.flatMap((p) => [p, ""]), ...(reason ? [reason, ""] : []), `${cta}: ${link}`, "", ...f.text].join("\n");
  // About how many lines the note takes on a phone: past 10, the button goes above it, so it is on the first screen either way.
  const lines = paras.flatMap((p) => p.split("\n")).reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 36)), Math.max(0, paras.length - 1));
  const button = mailButton(link, cta, "margin:0 0 20px");
  const body = [
    mailLabel("Referral invite"),
    mailH(escHtml(subject)),
    lines > 10 ? button : "",
    mailPerson({ name: oneLine(o.inviter).slice(0, 60) || "A fractional", line: "Sent you this note" }, "margin:0 0 4px"),
    paras.length ? mailQuote(paras.map((p) => escHtml(p).replace(/\n/g, "<br>")).join("<br><br>"), "margin:0 0 16px") : "",
    lines > 10 ? "" : button,
    reason ? mailP(escHtml(reason), "margin-bottom:0;") : "",
  ].join("\n");
  const html = mailShell({ title: subject, preheader: (reason || paras[0] || "").slice(0, 120), body, link, art: "letter", footer: f.html });
  return { subject, text, html, fromName: `${oneLine(o.inviter).slice(0, 60)} via Merlin` };
}

/** Flow 1: the invite as a favor. `link`: the invite's own address (/i/<id>), open for 7 days. */
export function inviteEmail(o: FavorIn & { link: string; stopUrl: string }) {
  const w = favorWords(o);
  const link = oneLine(o.link);
  const why = `${firstOf(o.inviter)} asked Merlin to send you this. Merlin sends one reminder at most, then stops.`;
  const f = foot([why], o.stopUrl);
  const cta = acceptWords(o.inviter);
  const text = [w.head, "", w.is, ...(w.works ? [w.works] : []), w.ask, ...(w.reason ? ["", w.reason] : []), "", w.story, "", `${cta}: ${link}`, "", w.foot, "", ...f.text].join("\n");
  const body = [
    mailLabel("Referral invite"),
    mailH(escHtml(w.head)),
    // Headline, picture, button, all on a phone's first screen; the rest under it.
    mailP(escHtml(w.works ?? w.ask), "margin-bottom:12px;"),
    inviteChain(o.inviter, o.title, w.reason),
    mailButton(link, cta, "margin:0 0 20px"),
    mailP(escHtml(w.works ? `${w.ask} ${w.story}` : w.story)),
    mailSmall(escHtml(w.foot), "margin:0;"),
  ].join("\n");
  const html = mailShell({ title: w.subject, preheader: w.reason ?? w.lead.slice(0, 120), body, link, art: "letter", footer: f.html });
  return { subject: w.subject, text, html, fromName: w.from };
}

/** The one reminder. */
export function remindEmail(o: { inviter: string; daysLeft: number; link: string; stopUrl: string }) {
  const w = remindWords(o);
  const link = oneLine(o.link);
  const f = foot([`${firstOf(o.inviter)} asked Merlin to send you an invite.`], o.stopUrl);
  const cta = acceptWords(o.inviter);
  const text = [w.head, "", w.lead, `${w.left}.`, "", w.story, "", `${cta}: ${link}`, "", w.foot, "", ...f.text].join("\n");
  const body = [mailLabel(w.left, "gold"), mailH(escHtml(w.head)), mailP(escHtml(w.lead)), inviteChain(o.inviter), mailButton(link, cta, "margin:4px 0 20px"), mailP(escHtml(w.story)), mailSmall(escHtml(w.foot), "margin:0;")].join("\n");
  const html = mailShell({ title: w.subject, preheader: w.story.slice(0, 120), body, link, art: "letter", footer: f.html });
  return { subject: w.subject, text, html, fromName: `${oneLine(o.inviter).slice(0, 60)} via Merlin` };
}

/** Flow 2: to one member of a mutual pair, about the other. */
export function knownEmail(o: { name: string; title: string | null; justJoined: boolean; reason: string; hiUrl: string; seatsUrl: string; settingsUrl?: string }) {
  const w = knownWords(o);
  const why = "Merlin tells you when someone you have in your contacts or connections is on Merlin and has you in theirs too. Nobody else sees your contacts.";
  const f = foot([why], undefined, o.settingsUrl);
  const text = [w.head, "", w.lead, "", w.reason, "", w.story, "", `${w.hi}: ${oneLine(o.hiUrl)}`, `${w.seats}: ${oneLine(o.seatsUrl)}`, "", ...f.text].join("\n");
  const body = [
    mailLabel("Someone you know"),
    mailH(escHtml(w.head)),
    mailP(escHtml(`${oneLine(o.name)} ${o.justJoined ? "just joined Merlin" : "is on Merlin"}.`), "margin-bottom:12px;"),
    mailChain([{ name: "You", you: true }, { name: oneLine(o.name), line: o.title }], undefined, w.reason),
    mailButton(o.hiUrl, w.hi, "margin:0 0 12px"),
    mailButton(o.seatsUrl, w.seats, "margin:0 0 20px", "outline"),
    mailP(escHtml(w.story), "margin-bottom:0;"),
  ].join("\n");
  const html = mailShell({ title: w.subject, preheader: w.reason.slice(0, 120), body, link: o.hiUrl, art: "letter", footer: f.html });
  return { subject: w.subject, text, html };
}

/** What a pod is, in one line. */
export const POD_LINE = "A pod is a small group of fractionals who pass each other leads and intros.";

/**
 * Day 3 (lib/day1.ts podNudge): "Build your first pod with Marcus", once, to a member whose invites brought fractionals in. Through the
 * capped sender (lib/grow.ts sendCapped "pod"): their switch, then 3 a week. Names only fractionals who joined from their invites.
 */
export function podEmail(o: { head: string; joined: { name: string; title?: string | null }[]; shared: number; url: string; settingsUrl: string }) {
  const n = o.joined.length;
  const subject = n === 1 ? `Build your first pod with ${firstOf(o.joined[0].name)}` : n ? `Build your first pod with ${n} fractionals` : "Build your first pod";
  const head = oneLine(o.head);
  const targets = o.shared ? `${o.shared} ${o.shared === 1 ? "fractional shares" : "fractionals share"} your targets.` : "";
  const shown = o.joined.slice(0, 5);
  const more = n > shown.length ? `And ${n - shown.length} more.` : "";
  const link = oneLine(o.url);
  const f = foot(["You get this because fractionals joined from your invites."], o.settingsUrl);
  const text = [subject, "", `${head}.`, "", ...shown.map((p) => `${oneLine(p.name)}${p.title ? `, ${oneLine(p.title)}` : ""}`), ...(more ? [more] : []), "", POD_LINE, ...(targets ? [targets] : []), "", `Build your pod: ${link}`, "", ...f.text].join("\n");
  const body = [
    mailLabel("Your first pod"),
    mailH(escHtml(head)),
    mailP(escHtml(POD_LINE), "margin-bottom:8px;"),
    mailPeople(shown.map((p) => ({ name: p.name, line: p.title }))),
    more ? mailSmall(escHtml(more), "margin-bottom:16px;") : "",
    targets ? mailCallout(escHtml(targets)) : "",
    mailButton(link, "Build your pod", "margin:8px 0 0"),
  ].join("\n");
  const html = mailShell({ title: subject, preheader: `${head}.${targets ? ` ${targets}` : ""}`.slice(0, 120), body, link, art: "letter", footer: f.html });
  return { subject, text, html };
}

/** One line of the monthly email: someone named with their role and a true reason, or people described ("A fractional CFO in your contacts", with a `mark` for the round). */
export interface MonthlyRow {
  name: string;
  line: string | null;
  mark?: string;
}
/** "5 fractionals you know aren't on Merlin yet": the subject and the headline. */
export const monthlyHead = (n: number) => (n === 1 ? "1 fractional you know isn't on Merlin yet" : `${n.toLocaleString("en-US")} fractionals you know aren't on Merlin yet`);

/** "Fractionals to invite", once a month (lib/inviteMonthly.ts decides who is in it, who is named and every reason). It sends nothing by itself. */
export function monthlyInviteEmail(o: { n: number; rows: MonthlyRow[]; more: number; unnamed: boolean; first: string | null; url: string; settingsUrl: string; stopUrl: string }) {
  const subject = monthlyHead(o.n);
  const lead = o.n === 1 ? "When they join, their seats go on your map as warm paths." : "Each one who joins adds their seats to your map as warm paths.";
  const more = o.more > 0 ? `and ${o.more.toLocaleString("en-US")} more in your contacts` : "";
  const cta = "Pick who to invite";
  const names = !o.unnamed ? "" : o.n === 1 ? ", with their name" : ", with their names";
  const note = `The button opens the invite screen in Merlin${names}. Nothing is sent from this email.`;
  const link = oneLine(o.url);
  const f = foot(["You get this once a month. Only you see your contacts."], o.stopUrl, o.settingsUrl, "Stop this email", "Change your email settings");
  const text = [subject, "", lead, "", ...o.rows.map((r) => `- ${oneLine(r.name)}${r.line ? `, ${oneLine(r.line)}` : ""}`), ...(more ? [`  ${more}`] : []), "", `${cta}: ${link}`, "", note, "", ...f.text].join("\n");
  const face = (r: MonthlyRow) =>
    r.mark === undefined
      ? mailAvatar(r.name)
      : `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td class="cb-callout" width="44" height="44" align="center" valign="middle" bgcolor="${MAIL.voltSoft}" style="width:44px;height:44px;border-radius:22px;background-color:${MAIL.voltSoft};font-family:${MAIL.font};font-size:${r.mark.length > 2 ? 13 : 15}px;line-height:18px;font-weight:800;color:${MAIL.ink}">${escHtml(r.mark)}</td></tr></table>`;
  const row = (r: MonthlyRow) => `<tr><td class="cb-line" width="44" valign="middle" style="width:44px;padding:12px 0;border-bottom:1px solid ${MAIL.line}">${face(r)}</td><td class="cb-line" valign="middle" style="padding:12px 0 12px 14px;border-bottom:1px solid ${MAIL.line};font-family:${MAIL.font}"><span class="cb-ink" style="font-size:16px;line-height:22px;font-weight:700;color:${MAIL.ink}">${escHtml(oneLine(r.name))}</span>${r.line ? `<br><span class="cb-muted" style="font-size:14px;line-height:20px;color:${MAIL.muted}">${escHtml(oneLine(r.line))}</span>` : ""}</td></tr>`;
  const body = [
    mailLabel("Your contacts"),
    mailH(escHtml(subject)),
    mailP(escHtml(lead), "margin-bottom:8px;"),
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${more ? 12 : 16}px">${o.rows.map(row).join("\n")}</table>`,
    more ? mailSmall(escHtml(more), "margin:0 0 16px;") : "",
    mailButton(link, cta, "margin:0 0 16px"),
    mailSmall(escHtml(note), "margin:0;"),
  ].join("\n");
  const html = mailShell({ title: subject, preheader: o.first ?? "Pick who to invite. Nothing is sent from this email.", body, link, art: "letter", footer: f.html });
  return { subject, text, html };
}
