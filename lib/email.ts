/**
 * Email: the sender, the look every Merlin email shares, and the sign-in email.
 * Uses Resend's HTTP API when RESEND_API_KEY is set. Without it, emailEnabled() is false and
 * the app falls back to instant join with a personal sign-in link (fine for a pilot, not for
 * a public launch).
 *
 * RESEND_API_KEY   API key from resend.com
 * RN_EMAIL_FROM    e.g. "Merlin <post@revenuenomad.com>" (domain verified in Resend)
 * RN_PUBLIC_URL    e.g. "https://post.revenuenomad.com" (used to build links)
 * RN_EMAIL_FOOTER  optional line for the footer, such as the sender's postal address
 * RN_EMAIL_REPLY_TO optional, e.g. "hello@revenuenomad.com": sent as Resend's reply_to, so a reply reaches
 *                  the team (the mail can go out from another address, such as hello@mail.revenuenomad.com).
 *                  Every email uses it, message emails too: a reply never goes to a member's address.
 * RN_EMAIL_API_URL optional, for tests: where email goes instead of Resend's API (a local mock that catches it)
 */
export const emailEnabled = () => !!process.env.RESEND_API_KEY && !!process.env.RN_EMAIL_FROM;
/** Resend's API, unless RN_EMAIL_API_URL points at a local mock. */
/** RN_EMAIL_REPLY_TO, when it holds one plain address. */
const replyTo = () => {
  const v = process.env.RN_EMAIL_REPLY_TO?.trim() ?? "";
  return /^[^\s@<>,]+@[^\s@<>,]+\.[a-z]{2,}$/i.test(v) ? v : null;
};
const emailApiUrl = () => process.env.RN_EMAIL_API_URL?.trim() || "https://api.resend.com/emails";

/**
 * `unsubscribeUrl` (the weekly email): sent as List-Unsubscribe with one-click
 * List-Unsubscribe-Post, so a mail app can show its own unsubscribe button. The same address
 * takes that one-click POST and the link in the email (GET): app/api/table/unsubscribe.
 */
/** `replyTo` (a proposal): one plain address that replies go to instead of RN_EMAIL_REPLY_TO. */
/** `attachments` (a signed document's final PDF): files sent with the email, as Resend takes them (base64 content). */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/**
 * Addresses Merlin no longer writes to: a closed account's (lib/table.ts registers the check, from
 * State.closures). Every email goes through sendEmail, so a closed member gets none, whichever job
 * would send it. `evenClosed`: the closure's own email with its restore link, and the restore notice.
 */
const mailGuard = globalThis as { __merlinMailBlocked?: (to: string) => boolean };
export function setMailBlock(fn: ((to: string) => boolean) | null) {
  mailGuard.__merlinMailBlocked = fn ?? undefined;
}
export const mailBlocked = (to: string) => !!mailGuard.__merlinMailBlocked?.(to);
/** An address in the reserved .invalid domain (RFC 2606), as test members have. */
export const isInvalidAddress = (to: string) => /\.invalid\s*>?\s*$/i.test(String(to ?? ""));

export async function sendEmail(
  to: string,
  subject: string,
  text: string,
  html: string,
  opts: SendOpts = {},
): Promise<boolean> {
  const r = await sendEmailResult(to, subject, text, html, opts);
  opts.tell?.(r);
  return r.ok;
}

/**
 * `fromName` (a member's invite, lib/grow.ts): the name the email shows as sent by, "Dana Whitlock via
 * Merlin", with RN_EMAIL_FROM's own address kept, so the mail still goes out from Merlin's domain.
 */
export interface SendOpts {
  unsubscribeUrl?: string;
  replyTo?: string;
  attachments?: { filename: string; content: Uint8Array }[];
  evenClosed?: boolean;
  fromName?: string;
  /** One name for this very email: Resend sends a second request with the same one no second time (within 24 hours). */
  onceKey?: string;
  /** Told what happened, for a caller that must know "refused" from "no answer" (which may have gone). */
  tell?: (r: SendOutcome) => void;
}

/** RN_EMAIL_FROM with another name in front of its address. */
export function fromWithName(from: string, name: string | undefined): string {
  const n = String(name ?? "").replace(/[\u0000-\u001f\u007f"<>\\,;]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!n) return from;
  const addr = from.match(/<([^<>\s]+@[^<>\s]+)>/)?.[1] ?? (/^[^\s@<>]+@[^\s@<>]+$/.test(from.trim()) ? from.trim() : null);
  return addr ? `"${n}" <${addr}>` : from;
}

/** What happened to one email: sent (with Resend's id when it gave one), skipped and why, refused with the provider's status, or an error. */
export type SendOutcome = { ok: boolean; outcome: "sent" | "off" | "blocked" | "refused" | "error"; status?: number; id?: string };

/** sendEmail, saying what happened. Never throws. */
export async function sendEmailResult(
  to: string,
  subject: string,
  text: string,
  html: string,
  opts: SendOpts = {},
): Promise<SendOutcome> {
  if (!emailEnabled()) return { ok: false, outcome: "off" };
  if (!opts.evenClosed && mailBlocked(to)) return { ok: false, outcome: "blocked" };
  // A reserved .invalid address (a test member's, lib/testMembers.ts) can never receive mail: nothing is sent to one.
  if (isInvalidAddress(to)) return { ok: false, outcome: "blocked" };
  const unsub = /^https?:\/\/[^\s<>]+$/.test(opts.unsubscribeUrl ?? "") ? opts.unsubscribeUrl : undefined;
  const headers = unsub ? { headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {};
  const reply = opts.replyTo && /^[^\s@<>,]+@[^\s@<>,]+\.[a-z]{2,}$/i.test(opts.replyTo) ? opts.replyTo : replyTo();
  const files = (opts.attachments ?? []).filter((a) => a.content.length <= MAX_ATTACHMENT_BYTES);
  const attachments = files.length ? { attachments: files.map((a) => ({ filename: oneLine(a.filename).replace(/[\\/"]/g, "-").slice(0, 120), content: Buffer.from(a.content).toString("base64") })) } : {};
  try {
    const r = await fetch(emailApiUrl(), {
      method: "POST",
      // Sign-in and join emails are awaited inside the request: never longer than this.
      signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", ...(opts.onceKey ? { "Idempotency-Key": opts.onceKey.slice(0, 256) } : {}) },
      body: JSON.stringify({ from: fromWithName(process.env.RN_EMAIL_FROM ?? "", opts.fromName), to: [to], subject, text, html, ...(reply ? { reply_to: reply } : {}), ...headers, ...attachments }),
    });
    const body = await r.text().catch(() => "");
    // The same key again (Resend, 409). With another text: the first one was taken, so this email went out. Still under way: nobody can say yet.
    if (r.status === 409 && opts.onceKey) {
      if (body.includes("invalid_idempotent_request")) return { ok: true, outcome: "sent", status: r.status };
      if (body.includes("concurrent_idempotent_requests")) return { ok: false, outcome: "error", status: r.status };
    }
    if (!r.ok) {
      console.error("email send failed", r.status, body.slice(0, 200));
      return { ok: false, outcome: "refused", status: r.status };
    }
    let id: string | undefined;
    try {
      const j = parseOwn(body);
      if (typeof j?.id === "string") id = j.id.slice(0, 80);
    } catch {}
    return { ok: true, outcome: "sent", status: r.status, ...(id ? { id } : {}) };
  } catch (e) {
    console.error("email send failed", e);
    return { ok: false, outcome: "error" };
  }
}

/** A short, one-way tag for an address in a log line: never the address itself. */
export const mailTag = (to: string) => createHash("sha256").update(`rn-log-mail:${String(to ?? "").trim().toLowerCase()}`).digest("hex").slice(0, 10);

/* ---------- the look every email shares ---------- */

/*
 * The tokens live in lib/mailTokens.ts and the frame and its parts in lib/emailArt.ts (the pine
 * header with the lockup, the white sheet joined under it, one lime button, the footer as
 * Crystal Ball's). Re-exported here, where every email has always found them.
 */
export { MAIL, escHtml, oneLine, footerNote, mailOrigin } from "./mailTokens";
export { mailShell, mailP, mailH, mailSmall, mailLinkLine, mailButton, mailCallout, mailQuote, mailCode, mailList, mailFootLink, mailLabel, mailPerson, mailPeople, mailCompany, mailChain, mailFace, mailPlace, mailAsk, mailAvatar, mailTile, type HeaderArt } from "./emailArt";
import { createHash } from "crypto";
import { escHtml, footerNote, oneLine } from "./mailTokens";
import { mailButton, mailH, mailLinkLine, mailP, mailShell, mailSmall } from "./emailArt";
import { parseOwn } from "./ownKeys";

/* ---------- the sign-in email ---------- */

/** Sent when a member asks for their link, and to a new member as the check that the email is theirs. */
export function signInEmail(name: string, link: string) {
  const first = oneLine(name).split(" ")[0].slice(0, 40) || "there";
  const url = oneLine(link);
  const lead = "It opens Merlin and keeps you signed in on this device.";
  const keep = "Keep this link to yourself. It works like a password.";
  const why = "You got this because someone asked for a sign-in link with this email address. If it wasn't you, ignore this email.";
  const from = "Merlin is a data exchange for fractional operators, from Revenue Nomad.";
  const note = footerNote();

  const text = [
    `Hi ${first},`,
    "",
    `Here's your sign-in link for Merlin. ${lead}`,
    "",
    url,
    "",
    keep,
    "",
    "--",
    why,
    from,
    ...(note ? [note] : []),
  ].join("\n");

  const body = [
    mailH("Here&#39;s your sign-in link"),
    mailP(escHtml(lead), "margin-bottom:24px;"),
    mailButton(url, "Sign in to Merlin", "margin:0 0 24px"),
    mailSmall("If the button doesn&#39;t work, paste this link into your browser."),
    mailLinkLine(url),
    mailSmall(escHtml(keep), "margin:0;"),
  ].join("\n");

  const html = mailShell({ title: "Your Merlin sign-in link", preheader: lead, body, link: url, art: "door", footer: [escHtml(why), escHtml(from), note ? escHtml(note) : ""] });
  return { subject: "Your Merlin sign-in link", text, html };
}
