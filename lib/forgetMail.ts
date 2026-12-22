/** The email that confirms a Remove my name request (app/api/table/names): one button, nothing about what is on file. */
import { escHtml, footerNote, mailButton, mailH, mailLinkLine, mailP, mailShell, mailSmall } from "./email";

export function forgetEmail(link: string) {
  const subject = "Confirm: remove your name from Merlin";
  const lead = "Someone asked us to take your name off Merlin at a company. If it was you, confirm and it comes off at once.";
  const why = "You got this because this address was given on Merlin's Remove my name page. If it wasn't you, ignore this email and nothing changes. The link works for 7 days.";
  const note = footerNote();
  const text = ["Hi,", "", lead, "", link, "", "--", why, ...(note ? [note] : [])].join("\n");
  const body = [
    mailH("Confirm your request"),
    mailP("Hi,"),
    mailP(escHtml(lead), "margin-bottom:24px;"),
    mailButton(link, "Remove my name", "margin:0 0 24px"),
    mailSmall("If the button doesn&#39;t work, paste this link into your browser."),
    mailLinkLine(link, "margin:0"),
  ].join("\n");
  return { subject, text, html: mailShell({ title: subject, preheader: lead, body, link, footer: [escHtml(why), note ? escHtml(note) : ""] }) };
}
