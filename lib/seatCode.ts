/**
 * "Send me a code" for the seats on file under a member's own name (Me.seatAsk, lib/table.ts seatCodeAsk): the code goes to
 * the address Merlin holds for that person, which the member is never shown. Nothing here says whether there was one: the
 * send is never waited for, the answer is the same, and the log has counts only.
 */
import { emailEnabled, escHtml, footerNote, mailCode, mailH, mailP, mailShell, sendEmail } from "./email";
import { mailKey } from "./grow";
import { ActionError, loadSeed, seatCodeAsk, tableInternals as T } from "./table";

/** The email with the code: no name, no company, nothing about who asked. */
export function seatCodeEmail(code: string) {
  const subject = "Your code for your seats on Merlin";
  const lead = "Someone joined Merlin under your name. If it was you, type this code to see the seats Merlin has for you.";
  const why = "The code works for 15 minutes. If it wasn't you, ignore this email and nothing changes.";
  const note = footerNote();
  const text = ["Hi,", "", lead, "", code, "", "--", why, ...(note ? [note] : [])].join("\n");
  const body = [mailH("Is this you?"), mailP(escHtml(lead), "margin-bottom:24px;"), mailCode(code)].join("\n");
  return { subject, text, html: mailShell({ title: subject, preheader: lead, body, footer: [escHtml(why), note ? escHtml(note) : ""] }) };
}

/** Make the code and send it on its way. Throws only what the member can act on (too many codes today, nothing to check). */
export async function sendSeatCodes(memberId: string, nowMs = Date.now()): Promise<void> {
  if (!emailEnabled()) throw new ActionError("Merlin can't send a code now. Ask for a check instead.");
  const seed = await loadSeed();
  const send = await T.mutate((s) => {
    const off = new Set([...(s.grow?.noMail ?? []), ...(s.claimPilot?.stopped ?? [])]);
    return seatCodeAsk(seed, s, memberId, nowMs, (email) => off.has(mailKey(email)));
  });
  void Promise.all(
    send.map((x) => {
      const m = seatCodeEmail(x.code);
      return sendEmail(x.to, m.subject, m.text, m.html).catch(() => false);
    }),
  ).then((r) => console.log(`seat code asked sent=${r.filter(Boolean).length}`));
}
