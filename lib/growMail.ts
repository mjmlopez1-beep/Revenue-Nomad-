/**
 * The emails of growing through members (lib/grow.ts), in the look every Merlin email shares:
 *
 *   inviteEmail   Flow 1: "Dana wants to be able to send you work", sent as "Dana Whitlock via Merlin"
 *                 after the member read it and tapped Send. One button, "Find your way in".
 *   remindEmail   its one reminder, on day 5 when they haven't joined.
 *   connectEmail  Connect: "<Member> would like to refer you fractional business on Merlin", the member's own note
 *                 and why they'd connect, sent on their tap, with "Find your way in" and "Don't invite me again".
 *   knownEmail    Flow 2: "You and Marcus already know each other", to both members of a mutual pair,
 *                 with the real reason. Say hi opens a message on Merlin; it sends nothing by itself.
 *
 * Every invite email says why it came, that Merlin sends one reminder at most, and has a one-tap
 * "Don't email me again" (List-Unsubscribe too). Never anyone's email address in the words.
 */
import { escHtml, footerNote, mailButton, mailCallout, mailFootLink, mailH, mailP, mailShell, mailSmall, oneLine } from "./email";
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
  const body = [
    mailH(escHtml(subject)),
    ...paras.map((p) => mailP(escHtml(p).replace(/\n/g, "<br>"))),
    reason ? mailCallout(escHtml(reason)) : "",
    mailButton(link, cta, "margin:8px 0 20px"),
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
  const text = [w.head, "", w.lead, ...(w.reason ? ["", w.reason] : []), "", w.story, "", `${cta}: ${link}`, "", w.foot, "", ...f.text].join("\n");
  const body = [
    mailH(escHtml(w.head)),
    mailP(escHtml(w.lead)),
    w.reason ? mailCallout(escHtml(w.reason)) : "",
    mailP(escHtml(w.story)),
    mailButton(link, cta, "margin:8px 0 20px"),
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
  const text = [w.head, "", w.lead, "", w.story, "", `${cta}: ${link}`, "", w.foot, "", ...f.text].join("\n");
  const body = [mailH(escHtml(w.head)), mailP(escHtml(w.lead)), mailP(escHtml(w.story)), mailButton(link, cta, "margin:8px 0 20px"), mailSmall(escHtml(w.foot), "margin:0;")].join("\n");
  const html = mailShell({ title: w.subject, preheader: w.lead.slice(0, 120), body, link, art: "letter", footer: f.html });
  return { subject: w.subject, text, html, fromName: `${oneLine(o.inviter).slice(0, 60)} via Merlin` };
}

/** Flow 2: to one member of a mutual pair, about the other. */
export function knownEmail(o: { name: string; title: string | null; justJoined: boolean; reason: string; hiUrl: string; seatsUrl: string; settingsUrl?: string }) {
  const w = knownWords(o);
  const why = "Merlin tells you when someone you have in your contacts or connections is on Merlin and has you in theirs too. Nobody else sees your contacts.";
  const f = foot([why], undefined, o.settingsUrl);
  const text = [w.head, "", w.lead, "", w.reason, "", w.story, "", `${w.hi}: ${oneLine(o.hiUrl)}`, `${w.seats}: ${oneLine(o.seatsUrl)}`, "", ...f.text].join("\n");
  const body = [
    mailH(escHtml(w.head)),
    mailP(escHtml(w.lead)),
    mailCallout(escHtml(w.reason)),
    mailP(escHtml(w.story)),
    mailButton(o.hiUrl, w.hi, "margin:8px 0 12px"),
    mailButton(o.seatsUrl, w.seats, "margin:0 0 8px", "outline"),
  ].join("\n");
  const html = mailShell({ title: w.subject, preheader: w.reason.slice(0, 120), body, link: o.hiUrl, art: "letter", footer: f.html });
  return { subject: w.subject, text, html };
}

/**
 * Day 3 (lib/day1.ts podNudge): "Build your first pod", once, to a member whose invites brought fractionals in. Through the
 * capped sender (lib/grow.ts sendCapped "pod"): their switch, then 3 a week. Names only fractionals who joined from their invites.
 */
export function podEmail(o: { head: string; joined: { name: string; title?: string | null }[]; shared: number; url: string; settingsUrl: string }) {
  const subject = "Build your first pod";
  const lead = `${o.head}.${o.shared ? ` ${o.shared} ${o.shared === 1 ? "shares" : "share"} your targets.` : ""}`;
  const people = o.joined.slice(0, 5).map((p) => `${p.name}${p.title ? `, ${p.title}` : ""}`);
  const link = oneLine(o.url);
  const f = foot(["You get this because fractionals joined from your invites."], o.settingsUrl);
  const text = [subject, "", lead, "", ...people, "", `Build your pod: ${link}`, "", ...f.text].join("\n");
  const body = [mailH(escHtml(subject)), mailP(escHtml(lead)), people.length ? mailP(people.map(escHtml).join("<br>")) : "", mailButton(link, "Build your pod", "margin:8px 0 20px")].join("\n");
  const html = mailShell({ title: subject, preheader: lead.slice(0, 120), body, link, art: "letter", footer: f.html });
  return { subject, text, html };
}
