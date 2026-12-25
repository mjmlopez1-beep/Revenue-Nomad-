/**
 * The client's weekly email (RN_PULSE): the week in the member's name, replies to the member, one tap to stop. It says only
 * what the member saw on the preview (mailOf). Nothing in it counts opens: no picture from Merlin and no address of its own
 * but the one that stops it.
 */
import { MAIL, escHtml, footerNote, mailButton, mailFootLink, mailH, mailShell, oneLine } from "../email";
import { artShell } from "../emailArt";
import type { MailRow, WeekMail } from "./types";

const MARK: Record<MailRow["mark"], [string, string, string]> = {
  done: ["\u2713", "#E4EFE8", "#255C45"],
  going: ["\u2192", "#F8E7C9", "#7A4E12"],
  not: ["\u00B7", "#ECEEEC", "#4F5B56"],
  else: ["+", "#C9F24B", "#0C1F1A"],
  team: ["\u2605", "#E4EFE8", "#255C45"],
};
export const MARK_WORDS: Record<MailRow["mark"], string> = { done: "Done", going: "Under way", not: "Not started", else: "Also done", team: "Your team" };
const first = (n: string) => oneLine(n).split(" ")[0].slice(0, 40);

const row = (r: MailRow) => {
  const [m, bg, fg] = MARK[r.mark];
  return `<tr><td width="40" valign="top" style="padding:12px 0;border-top:1px solid ${MAIL.line}"><div role="img" aria-label="${MARK_WORDS[r.mark]}" style="width:28px;height:28px;border-radius:14px;background:${bg};color:${fg};font:700 14px/28px ${MAIL.font};text-align:center">${m}</div></td><td valign="top" style="padding:14px 0 12px;border-top:1px solid ${MAIL.line};font:700 16px/22px ${MAIL.font};color:${MAIL.ink}">${escHtml(r.what)}${r.detail ? `<div style="font:400 14px/20px ${MAIL.font};color:${MAIL.muted}">${escHtml(r.detail)}</div>` : ""}</td></tr>`;
};
const table = (rows: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px">${rows}</table>`;

/** To the member, an hour before their week goes by itself: who gets it and when, and the page that stops it. No line of the week is in it. */
export function goesEmail(o: { client: string; to: string; time: string; url: string }): { subject: string; text: string; html: string } {
  const subject = oneLine(`${o.to} ${/ and /.test(o.to) ? "get" : "gets"} your week at ${o.client} at ${o.time}`);
  const why = "You turned on “Send it by itself” for this client.";
  const note = footerNote();
  return {
    subject,
    text: [subject, "", `See it or stop it: ${o.url}`, "", "--", why, ...(note ? [note] : [])].join("\n"),
    html: mailShell({ title: subject, preheader: "See it or stop it", body: [mailH(escHtml(subject)), mailButton(o.url, "See or stop it")].join("\n"), link: o.url, art: "week", footer: [escHtml(why), ...(note ? [escHtml(note)] : [])] }),
  };
}

export function weekEmail(o: { member: string; mail: WeekMail; stop: string }): { subject: string; text: string; html: string } {
  const m = o.mail;
  const me = oneLine(o.member).slice(0, 80);
  const note = footerNote();
  const next = m.next.map((n) => (n.due ? `${n.what}, ${n.due}` : n.what));
  const reply = `Reply and it goes to ${first(me)}`;
  const by = `Sent by Merlin for ${first(me)}`;
  const text = [
    m.title,
    "",
    ...(m.goal ? [`The goal: ${m.goal}`, ""] : []),
    ...m.rows.map((r) => `${MARK_WORDS[r.mark]}: ${r.what}${r.detail ? ` (${r.detail})` : ""}`),
    ...(next.length ? ["", "Next", ...next.map((n) => `- ${n}`)] : []),
    "",
    me,
    "",
    "--",
    reply,
    by,
    `Stop these emails: ${o.stop}`,
    ...(note ? [note] : []),
  ].join("\n");
  const body = [
    mailH(escHtml(m.title), "margin:0 0 20px"),
    m.goal ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px"><tr><td bgcolor="${MAIL.pine}" style="background-color:${MAIL.pine};border-radius:16px;padding:18px"><div style="font:700 14px/20px ${MAIL.font};color:${MAIL.volt}">The goal</div><div style="margin-top:6px;font:700 20px/26px ${MAIL.font};color:${MAIL.bone}">${escHtml(m.goal)}</div></td></tr></table>` : "",
    table(m.rows.map(row).join("")),
    next.length ? `<p style="margin:0 0 4px;font:700 14px/20px ${MAIL.font};color:${MAIL.muted}">Next</p>${table(m.next.map((n) => row({ mark: "going", what: n.what, detail: n.due })).join(""))}` : "",
  ].join("\n");
  // The member's name where Merlin's own emails wear its wordmark: this one is theirs. No picture is loaded from anywhere.
  const top = `<tr><td bgcolor="${MAIL.pine}" class="cb-gut cb-bar" style="padding:16px 28px;background-color:${MAIL.pine};border-radius:14px 14px 0 0;font:700 18px/24px ${MAIL.font};color:${MAIL.bone}">${escHtml(me)}</td></tr>`;
  const sheet = `<tr><td><table role="presentation" class="cb-sheet" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="background-color:#FFFFFF;border:1px solid ${MAIL.line};border-top:0;border-radius:0 0 14px 14px;border-collapse:separate"><tr><td class="cb-sheet-pad" style="padding:28px">\n${body}\n</td></tr></table></td></tr>`;
  return {
    subject: m.subject,
    text,
    html: artShell({ title: m.subject, preheader: m.rows[0]?.what ?? m.title, top, body: sheet, footer: [`${escHtml(reply)} &middot; ${mailFootLink(o.stop, "Stop these emails")}`, escHtml(by), ...(note ? [escHtml(note)] : [])], footerTop: 20 }),
  };
}
