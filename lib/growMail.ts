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
 * Every invite email says why it came, that Merlin sends one reminder at most, and has a one-tap
 * "Don't email me again" (List-Unsubscribe too). Never anyone's email address in the words.
 */
import { escHtml, footerNote, mailAsk, mailChain, mailFace, mailFootLink, mailQuote, mailShell, oneLine } from "./email";
import { favorWords, firstOf, knownWords, remindWords, type FavorIn } from "./growCore";
import { CONNECT_MAX, connectSubject } from "./connectCore";

/** Every button that starts joining says this (the site's own buttons). */
export const JOIN_WORDS = "Find your way in";
/** The button in a member's own invite says whose it is (owner copy, Dec 16): "Accept Dana's invite". */
export function acceptWords(inviter: string): string {
  const first = oneLine(String(inviter ?? "")).split(" ")[0];
  return first ? `Accept ${first}'s invite` : "Accept the invite";
}
const FROM = "Merlin, where fractionals send each other work. From Revenue Nomad.";

function foot(lines: string[], stopUrl?: string, settingsUrl?: string, stopWords = "Don't email me again") {
  const note = footerNote();
  return {
    text: ["--", ...lines, ...(stopUrl ? [`${stopWords}: ${stopUrl}`] : []), ...(settingsUrl ? [`Notifications: ${settingsUrl}`] : []), FROM, ...(note ? [note] : [])],
    html: [...lines.map(escHtml), stopUrl ? mailFootLink(stopUrl, stopWords) : "", settingsUrl ? mailFootLink(settingsUrl, "Notifications") : "", escHtml(FROM), note ? escHtml(note) : ""].filter(Boolean),
  };
}

/** The stop link in a Connect email: honored for every member and every way of inviting. */
export const NO_INVITE_WORDS = "Don't invite me again";

/**
 * Connect (a fractional's card or seat, lib/grow.ts, lib/connectCore.ts): sent as "<Member> via Merlin" on their tap.
 * The subject says who it's from; then their face, the member's own note as they edited it, and one button. Why they'd
 * connect is the preview line, and in the text part. No reminder follows. The address is never in the words.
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
  // About how many lines the note takes on a phone: a long one goes under the button, so the button is on the first screen either way.
  const lines = paras.flatMap((p) => p.split("\n")).reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 36)), Math.max(0, paras.length - 1));
  const long = lines > 9;
  const quote = paras.join("\n\n");
  const body = `${mailAsk({ top: mailFace({ name: oneLine(o.inviter).slice(0, 60) || "A fractional" }), head: subject, quote: long ? null : quote, href: link, button: cta })}${long ? mailQuote(escHtml(quote).replace(/\n/g, "<br>"), "margin:20px 0 0") : ""}`;
  const html = mailShell({ title: subject, preheader: (reason || paras[0] || "").slice(0, 120), body, link, art: "letter", footer: f.html });
  return { subject, text, html, fromName: `${oneLine(o.inviter).slice(0, 60)} via Merlin` };
}

/** Flow 1: the invite as a favor. The inviter's face, "Dana wants to be able to send you work", why these two, the button. `link`: /i/<id>, open for 7 days. */
export function inviteEmail(o: FavorIn & { link: string; stopUrl: string }) {
  const w = favorWords(o);
  const link = oneLine(o.link);
  const f = foot([`${firstOf(o.inviter)} asked Merlin to send you this. Merlin sends one reminder at most, then stops.`], o.stopUrl);
  const cta = acceptWords(o.inviter);
  const text = [w.subject, "", `${w.who}${w.title ? `, ${w.title}` : ""}`, ...(w.line ? ["", w.line] : []), "", `${cta}: ${link}`, "", ...f.text].join("\n");
  const body = mailAsk({ top: mailFace({ name: w.who, line: w.title }), head: w.subject, line: w.line, href: link, button: cta });
  const html = mailShell({ title: w.subject, preheader: w.line ?? `${w.who}${w.title ? `, ${w.title},` : ""} invited you to Merlin.`, body, link, art: "letter", footer: f.html });
  return { subject: w.subject, text, html, fromName: w.from };
}

/** The one reminder. */
export function remindEmail(o: { inviter: string; daysLeft: number; link: string; stopUrl: string }) {
  const w = remindWords(o);
  const link = oneLine(o.link);
  const f = foot([`${firstOf(o.inviter)} asked Merlin to send you an invite. This is the only reminder.`], o.stopUrl);
  const cta = acceptWords(o.inviter);
  const text = [w.subject, "", w.line, "", `${cta}: ${link}`, "", ...f.text].join("\n");
  const body = mailAsk({ top: mailFace({ name: oneLine(o.inviter).slice(0, 60) || "A fractional" }), head: w.subject, line: w.line, href: link, button: cta });
  const html = mailShell({ title: w.subject, preheader: w.line, body, link, art: "letter", footer: f.html });
  return { subject: w.subject, text, html, fromName: `${oneLine(o.inviter).slice(0, 60)} via Merlin` };
}

/** Flow 2: to one member of a mutual pair, about the other. One button: Say hi. */
export function knownEmail(o: { name: string; title: string | null; justJoined: boolean; reason: string; hiUrl: string; settingsUrl?: string }) {
  const w = knownWords(o);
  const f = foot(["You each have the other in your contacts or connections. Nobody else sees them."], undefined, o.settingsUrl);
  const text = [w.subject, "", w.joined, w.reason, "", `${w.hi}: ${oneLine(o.hiUrl)}`, "", ...f.text].join("\n");
  const body = mailAsk({ top: mailChain([{ name: "You", you: true }, { name: oneLine(o.name), line: o.title }]), head: w.subject, line: w.reason, href: o.hiUrl, button: w.hi });
  const html = mailShell({ title: w.subject, preheader: w.joined, body, link: o.hiUrl, art: "letter", footer: f.html });
  return { subject: w.subject, text, html };
}

/** What building one is for, in one line. */
export const POD_LINE = "Pass each other leads and intros.";

/**
 * Day 3 (lib/day1.ts podNudge): "Build your first pod with Marcus", once, to a member whose invites brought fractionals in. Through the
 * capped sender (lib/grow.ts sendCapped "pod"): their switch, then 3 a week. Names only fractionals who joined from their invites.
 */
export function podEmail(o: { head: string; joined: { name: string; title?: string | null }[]; shared: number; url: string; settingsUrl: string }) {
  const n = o.joined.length;
  const subject = n === 1 ? `Build your first pod with ${firstOf(o.joined[0].name)}` : n ? `Build your first pod with ${n} fractionals` : "Build your first pod";
  const head = oneLine(o.head);
  const link = oneLine(o.url);
  const f = foot([`${head}.`], o.settingsUrl);
  const shown = o.joined.slice(0, 2);
  const text = [subject, "", POD_LINE, "", ...o.joined.slice(0, 5).map((p) => `${oneLine(p.name)}${p.title ? `, ${oneLine(p.title)}` : ""}`), "", `Build your pod: ${link}`, "", ...f.text].join("\n");
  const body = mailAsk({ top: mailChain([{ name: "You", you: true }, ...shown.map((p) => ({ name: oneLine(p.name), line: p.title }))]), head: subject, line: POD_LINE, href: link, button: "Build your pod" });
  const html = mailShell({ title: subject, preheader: `${head}.`, body, link, art: "letter", footer: f.html });
  return { subject, text, html };
}
