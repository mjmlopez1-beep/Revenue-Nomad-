/**
 * "Claim your {company} seat" (owner pilot, Dec 17, 2026): the one email Merlin sends a fractional who
 * holds a seat on Merlin's record, is not a member, and whose own address the starter set found
 * (lib/starter). An admin picks who, reads every email first, and taps Send (lib/claimPilot.ts, the
 * Starter emails card). One email per person, no follow-up in this phase.
 *
 * The words, each checked by scripts/test-claim-mail.mts:
 *  - from "Merlin"; their seat on Merlin's record leads (its title, the company, its dates);
 *  - one headline: the strongest true thing a fractional wants (ClaimHook, owner Dec 22, 2026), counted from Merlin's own
 *    record when the email is made (lib/claimPilot.ts claimHooks): companies hiring for their function now, fractionals
 *    from that company on Merlin, how many looked at the company, else that the seat is there to be made right;
 *  - one line, then one button, "Claim your seat", to their personal claim link (lib/claimToken.ts);
 *  - why it came, that it comes once, and a one-tap "Don't email me again" (List-Unsubscribe too).
 * Never "free", credits or a list of features. Counts only: never which companies, never who.
 * Merlin speaks: never "we", never a tool or AI word, never where the record came from, no em dashes.
 *
 * No table import here: the template and the pilot's state type only, so a test reads them alone.
 */
import { escHtml, footerNote, oneLine } from "./mailTokens";
import { mailAsk, mailFootLink, mailPlace, mailShell } from "./emailArt";

/** The email's one button. Join buttons on the site still say "Find your way in" (lib/growMail.ts JOIN_WORDS). */
export const CLAIM_SEAT_WORDS = "Claim your seat";
/** The stop link's words, as every invite email has them. */
export const CLAIM_STOP_WORDS = "Don't email me again";
/** The name the email is sent as. */
export const CLAIM_FROM_NAME = "Merlin";
/** How many the pilot sends in one UTC day at most, and how many an admin is offered by default. */
export const CLAIM_DAILY_MAX = 50;
export const CLAIM_DEFAULT_N = 25;
/** No second pilot email to anyone, and none to someone a member invited, within this many days. */
export const CLAIM_QUIET_DAYS = 90;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2025-03" reads "Mar 2025", "2025" reads "2025"; anything else reads as it is, or "" when empty. */
export function monthWords(raw: string | null | undefined): string {
  const v = oneLine(raw ?? "");
  const m = /^(\d{4})-(\d{1,2})/.exec(v);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return `${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
  if (/^\d{4}$/.test(v)) return v;
  return /^(ongoing|present|now)$/i.test(v) ? "" : v;
}

/** "Mar 2024 to now" for a seat that's going, "Mar 2023 to Jan 2025" for one that ended; "" with no dates. */
export function spanWords(o: { start: string | null; end: string | null; current: boolean }): string {
  const a = monthWords(o.start);
  const b = o.current ? "" : monthWords(o.end);
  if (o.current) return a ? `${a} to now` : "";
  if (a && b) return `${a} to ${b}`;
  return a ? `from ${a}` : b ? `until ${b}` : "";
}

/** The strongest true reason to claim, first that holds. Every `n` is a real count, at or over its minimum (CLAIM_MIN). */
export type ClaimHook =
  /** Companies with an open fractional role in their function now, at a direct client, their own company left out. `fn`: as it reads in a sentence. */
  | { k: "demand"; n: number; fn: string }
  /** Other members, in view, who held a seat at the same company. */
  | { k: "peers"; n: number }
  /** Members who opened the company's page on Merlin in the last 30 days. The company, never the person. */
  | { k: "looked"; n: number }
  | { k: "control" };
/** The smallest count each hook says: under it, the next one is used. */
export const CLAIM_MIN = { demand: 3, peers: 2, looked: 5 } as const;

/**
 * The claim page for someone who came from the email (RN_LANDING, lib/claimPilot.ts claimPromise): the fact the email led
 * with, counted again now. A count that fell under its minimum is never said again: a smaller number of companies hiring
 * is still true, and everything else reads as the seat itself. `company`: null while the page can't name it.
 */
export interface ClaimPromise {
  k: ClaimHook["k"];
  head: string;
  line: string;
  /** Once the seat is theirs: the button, and where it opens. */
  button: string;
  go: string;
}
export function promiseWords(k: ClaimHook["k"], n: number, o: { company: string | null; fn: string | null }): Pick<ClaimPromise, "k" | "head" | "line"> {
  const at = o.company ?? "this company";
  const right = "Claim your seat and make sure it's right.";
  const seat = { k: "control" as const, head: o.company ? `Your ${o.company} seat is on Merlin` : "Your seat is on Merlin" };
  if (k === "demand" && o.fn && n >= 1) return { k, head: `${n} ${n === 1 ? "company is" : "companies are"} hiring a fractional ${o.fn} leader now`, line: `Claim your seat and see the ${n === 1 ? "role" : "roles"}.` };
  if (k === "peers" && n >= CLAIM_MIN.peers) return { k, head: `${n} fractionals who held seats at ${at} are on Merlin`, line: "Claim your seat and they can send you work." };
  if (k === "looked" && n >= CLAIM_MIN.looked) return { k, head: `${n} fractionals looked at ${at} in the last 30 days`, line: right };
  return { ...seat, line: right };
}

/** The subject, the headline and the one line under it. */
export function claimWords(company: string, h: ClaimHook): { subject: string; head: string; line: string } {
  const co = oneLine(company).slice(0, 80);
  switch (h.k) {
    case "demand":
      return { subject: `${h.n} companies are hiring a fractional ${h.fn} leader`, head: `${h.n} companies are hiring a fractional ${h.fn} leader now`, line: `Claim your ${co} seat and see the roles.` };
    case "peers":
      return { subject: `${h.n} fractionals from ${co} are on Merlin`, head: `${h.n} fractionals who held seats at ${co} are on Merlin`, line: "Claim your seat and they can send you work." };
    case "looked":
      return { subject: `${h.n} fractionals looked at ${co}`, head: `${h.n} fractionals looked at ${co} in the last 30 days`, line: "Claim your seat and make sure it's right." };
    default:
      return { subject: `Claim your ${co} seat`, head: `Your ${co} seat is on Merlin`, line: "Claim your seat and make sure it's right." };
  }
}

export interface ClaimSeatIn {
  /** Their name on Merlin's record; the email greets the first word. */
  name: string;
  company: string;
  /** The seat's title on the record, like "Fractional VP Sales". */
  title: string | null;
  fn?: string | null;
  start: string | null;
  end: string | null;
  current: boolean;
  /** Their personal claim link. */
  link: string;
  /** "Don't email me again". */
  stopUrl: string;
  /** The reason to claim that leads (lib/claimPilot.ts); without one, that the seat is there to be made right. */
  hook?: ClaimHook;
  /** The company's logo as the product serves it (lib/claimPilot.ts linksOf); its letters show without one. */
  logo?: string;
}

/** The email, as the admin previews it and exactly as it is sent. */
export function claimSeatEmail(o: ClaimSeatIn): { subject: string; text: string; html: string; fromName: string; preheader: string } {
  const company = oneLine(o.company).slice(0, 80);
  const w = claimWords(company, o.hook ?? { k: "control" });
  const raw = oneLine(o.title ?? "") || (o.fn ? `Fractional ${oneLine(o.fn)} lead` : "Fractional leader");
  const title = raw.charAt(0).toUpperCase() + raw.slice(1);
  const span = spanWords(o);
  const seat = `${title} at ${company}${span ? `, ${span}` : ""}`;
  const link = oneLine(o.link);
  const stop = oneLine(o.stopUrl);
  const why = "Merlin's record shows you in this seat. Merlin sends this email once and never shares your address.";
  const from = "Merlin, where fractionals send each other work. From Revenue Nomad.";
  const note = footerNote();
  const text = [w.head, "", seat, "", w.line, "", `${CLAIM_SEAT_WORDS}: ${link}`, "", "--", why, `${CLAIM_STOP_WORDS}: ${stop}`, from, ...(note ? [note] : [])].join("\n");
  const body = mailAsk({ top: mailPlace({ name: company, title, line: `${company}${span ? `, ${span}` : ""}`, logo: o.logo }), head: w.head, line: w.line, href: link, button: CLAIM_SEAT_WORDS });
  const preheader = `Your seat: ${seat}.`.slice(0, 120);
  const html = mailShell({ title: w.subject, preheader, body, link, art: "letter", footer: [escHtml(why), mailFootLink(stop, CLAIM_STOP_WORDS), escHtml(from), note ? escHtml(note) : ""].filter(Boolean) });
  return { subject: w.subject, text, html, fromName: CLAIM_FROM_NAME, preheader };
}

/* ---------- what the pilot keeps (State.claimPilot) ---------- */

/**
 * One pilot email, by the person's one-way key (lib/claimPilot.ts pilotKey: a hash of the address,
 * never the address). `to`: the address's one-way hash (lib/grow.ts mailKey). `seat`: the seat the
 * claim link names (internal id). `at`: when the admin's tap reserved it; `sent`: when it went out;
 * `failed`: it didn't go out (it never counts as emailed). `opened`: the claim link was first opened in
 * a browser (first-party, the claim page itself). `claimedAt`: first seen claimed or joined.
 */
export interface ClaimSend {
  to: string;
  seat: string;
  /** What the email led with (ClaimHook), so the claim page says the same thing, counted again (claimPromise). */
  hook?: ClaimHook["k"];
  at: string;
  sent?: string;
  failed?: string;
  opened?: string;
  claimedAt?: string;
}
export interface ClaimPilotState {
  sends: Record<string, ClaimSend>;
  /** Addresses (one-way hashes) that tapped "Don't email me again" in a pilot email. */
  stopped: string[];
}
export const emptyClaimPilot = (): ClaimPilotState => ({ sends: {}, stopped: [] });
