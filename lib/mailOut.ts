/**
 * An email a member asked for, kept until the mail service has taken it. The change that records it ("Merlin emailed Vera your invite")
 * writes the email here too, so a stop between the two never leaves an invite that says it was emailed and wasn't.
 *
 *   putMail       inside the change that records it
 *   sendPut       sends it once that change is on the disk: "sent", "refused" (the mail service said no, or won't: `undo` ran), or "later"
 *                 (no answer: it may have gone out)
 *   finishMail    the scheduler's look (lib/jobs.ts): whatever is still here after WAIT_MS
 *
 * Every try of one email carries the same key and the same text. Resend keeps a key for 24 hours: the first one it took answers for the rest,
 * and nobody gets it twice (https://resend.com/docs/dashboard/emails/idempotency-keys). Past SURE_MS that promise is over, so an email still
 * here is never tried again: it counts as not sent, and the member can send it anew.
 *
 * With RN_ONCE on (lib/policy/keeps.ts). Off: the email is in no record. It is tried twice as the tap waits, and without an answer it counts as not sent.
 */
import { createHash } from "node:crypto";
import { emailEnabled, sendEmailResult } from "./email";
import { notOnce } from "./once";
import { tapsKept } from "./policy/keeps";
import { saved, tableInternals as T, loadState, type State } from "./table";

export const WAIT_MS = 2 * 60_000;
export const SURE_MS = 23 * 60 * 60_000;
const AGAIN_MS = 1500;

export type MailKind = "invite" | "link" | "remindP" | "remindD";
export interface MailPut {
  /** The email's own name at the mail service. */
  key: string;
  kind: MailKind;
  /** What it belongs to: the invite, the lead's link, the send or the document. */
  ref: string;
  /** The member who asked. */
  by: string;
  at: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  from?: string;
  stop?: string;
  reply?: string;
  /** The place under the address's weekly cap, or the signer. */
  sub?: string;
  /** Not in the record (RN_ONCE off): only this request has it. */
  loose?: true;
}
/** What to take back when it did not go out. `lost`: nobody can say, and it is too late to ask. Each kind's owner sets its own. */
export const mailUndo: Partial<Record<MailKind, (s: State, x: MailPut, lost: boolean) => void>> = {};

export function putMail(s: State, x: Omit<MailPut, "key">): MailPut {
  const it: MailPut = { ...x, key: `${x.kind}-${createHash("sha256").update(`${x.ref}|${x.sub ?? ""}|${x.to}|${x.at}`).digest("base64url").slice(0, 32)}` };
  if (!tapsKept()) return { ...it, loose: true };
  (s.mailOut ??= []).push(it);
  return it;
}

const trying = new Set<string>();
async function tryOnce(x: MailPut): Promise<"sent" | "refused" | "later"> {
  let r = "later" as "sent" | "refused" | "later";
  const o = await sendEmailResult(x.to, x.subject, x.text, x.html, { onceKey: x.key, ...(x.from ? { fromName: x.from } : {}), ...(x.stop ? { unsubscribeUrl: x.stop } : {}), ...(x.reply ? { replyTo: x.reply } : {}) });
  if (o.ok) r = "sent";
  else if (o.outcome !== "error") r = "refused";
  return r;
}
async function settle(all: { x: MailPut; how: "sent" | "refused" | "lost" }[]): Promise<void> {
  const done = all.filter((d) => !(d.x.loose && d.how === "sent"));
  if (!done.length) return;
  await notOnce(() =>
    T.mutate((s) => {
      for (const { x, how } of done) {
        // Taken out by another look, or with its account: nothing to take back twice.
        if (!x.loose) {
          if (!s.mailOut?.some((y) => y.key === x.key)) continue;
          s.mailOut = s.mailOut.filter((y) => y.key !== x.key);
        }
        if (how !== "sent") mailUndo[x.kind]?.(s, x, how === "lost");
      }
      if (s.mailOut && !s.mailOut.length) delete s.mailOut;
    }),
  );
}

export async function sendPut(x: MailPut): Promise<"sent" | "refused" | "later"> {
  trying.add(x.key);
  try {
    // Never an email whose record a stop could still lose.
    await saved().catch(() => undefined);
    let how = await tryOnce(x);
    if (how === "later") {
      await new Promise((r) => setTimeout(r, AGAIN_MS));
      how = await tryOnce(x);
    }
    if (how === "later" && x.loose) how = "refused";
    if (how !== "later") await settle([{ x, how }]);
    return how;
  } finally {
    trying.delete(x.key);
  }
}

let looking = false;
export async function finishMail(nowMs = Date.now()): Promise<number> {
  const s = await loadState();
  if (looking || !s.mailOut?.length) return 0;
  looking = true;
  try {
    // Each kind's own undo is set where the kind lives.
    await Promise.all([import("./grow"), import("./documents/contracts2")]);
    let sent = 0;
    for (const x of [...s.mailOut]) {
      const age = nowMs - Date.parse(x.at);
      if (trying.has(x.key) || age < WAIT_MS) continue;
      const how = age > SURE_MS ? "lost" : emailEnabled() ? await tryOnce(x) : "later";
      if (how === "sent") sent++;
      if (how !== "later") await settle([{ x, how }]);
    }
    if (sent) console.log(`email: ${sent} left over from a stop sent now`);
    return sent;
  } finally {
    looking = false;
  }
}
