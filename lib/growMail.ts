/**
 * The emails of growing through members (lib/grow.ts), in the look every Merlin email shares:
 *
 *   inviteEmail   Flow 1: "Dana wants to be able to send you work", sent as "Dana Whitlock via Merlin"
 *                 after the member read it and tapped Send. One button, "Find your way in".
 *   remindEmail   its one reminder, on day 5 when they haven't joined.
 *   knownEmail    Flow 2: "You and Marcus already know each other", to both members of a mutual pair,
 *                 with the real reason. Say hi opens a message on Merlin; it sends nothing by itself.
 *
 * Every invite email says why it came, that Merlin sends one reminder at most, and has a one-tap
 * "Don't email me again" (List-Unsubscribe too). Never anyone's email address in the words.
 */
import { escHtml, footerNote, mailButton, mailCallout, mailFootLink, mailH, mailP, mailShell, mailSmall, oneLine } from "./email";
import { favorWords, firstOf, knownWords, remindWords, type FavorIn } from "./growCore";

/** Every button that starts joining says this. */
export const JOIN_WORDS = "Find your way in";
const FROM = "Merlin is a data exchange for fractional operators, from Revenue Nomad.";

function foot(lines: string[], stopUrl?: string, settingsUrl?: string) {
  const note = footerNote();
  return {
    text: ["--", ...lines, ...(stopUrl ? [`Don't email me again: ${stopUrl}`] : []), ...(settingsUrl ? [`Notifications: ${settingsUrl}`] : []), FROM, ...(note ? [note] : [])],
    html: [...lines.map(escHtml), stopUrl ? mailFootLink(stopUrl, "Don't email me again") : "", settingsUrl ? mailFootLink(settingsUrl, "Notifications") : "", escHtml(FROM), note ? escHtml(note) : ""].filter(Boolean),
  };
}

/** Flow 1: the invite as a favor. `link`: the invite's own address (/i/<id>), open for 7 days. */
export function inviteEmail(o: FavorIn & { link: string; stopUrl: string }) {
  const w = favorWords(o);
  const link = oneLine(o.link);
  const why = `${firstOf(o.inviter)} asked Merlin to send you this. Merlin sends one reminder at most, then stops.`;
  const f = foot([why], o.stopUrl);
  const text = [w.head, "", w.lead, ...(w.reason ? ["", w.reason] : []), "", w.story, "", `${JOIN_WORDS}: ${link}`, "", w.foot, "", ...f.text].join("\n");
  const body = [
    mailH(escHtml(w.head)),
    mailP(escHtml(w.lead)),
    w.reason ? mailCallout(escHtml(w.reason)) : "",
    mailP(escHtml(w.story)),
    mailButton(link, JOIN_WORDS, "margin:8px 0 20px"),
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
  const text = [w.head, "", w.lead, "", w.story, "", `${JOIN_WORDS}: ${link}`, "", w.foot, "", ...f.text].join("\n");
  const body = [mailH(escHtml(w.head)), mailP(escHtml(w.lead)), mailP(escHtml(w.story)), mailButton(link, JOIN_WORDS, "margin:8px 0 20px"), mailSmall(escHtml(w.foot), "margin:0;")].join("\n");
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
