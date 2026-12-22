/**
 * "Claim your {company} seat" (owner pilot, Dec 17, 2026): the one email Merlin sends a fractional who
 * holds a seat on Merlin's record, is not a member, and whose own address the starter set found
 * (lib/starter). An admin picks who, reads every email first, and taps Send (lib/claimPilot.ts, the
 * Starter emails card). One email per person, no follow-up in this phase.
 *
 * The words, each checked by scripts/test-claim-mail.mts:
 *  - from "Merlin"; the subject names the company of their seat on Merlin's record;
 *  - the fact first: Merlin's record shows them as {seat title} at {company}, {start} to {end};
 *  - what claiming gives them: the seat shown as theirs, everything on it free, credits for what they add;
 *  - one button, "Claim your seat", to their personal claim link (lib/claimToken.ts);
 *  - why it came, that it comes once, and a one-tap "Don't email me again" (List-Unsubscribe too).
 * Merlin speaks: never "we", never a tool or AI word, never where the record came from, no em dashes.
 *
 * No table import here: the template and the pilot's state type only, so a test reads them alone.
 */
import { escHtml, footerNote, oneLine } from "./mailTokens";
import { mailButton, mailCompany, mailFootLink, mailH, mailLabel, mailList, mailP, mailShell, mailSmall } from "./emailArt";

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

export const claimSubject = (company: string) => `Claim your ${oneLine(company).slice(0, 80)} seat`;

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
  /** The company's logo as the product serves it (lib/claimPilot.ts linksOf); its letters show without one. */
  logo?: string;
}

/** The email, as the admin previews it and exactly as it is sent. */
export function claimSeatEmail(o: ClaimSeatIn): { subject: string; text: string; html: string; fromName: string; preheader: string } {
  const company = oneLine(o.company).slice(0, 80);
  const subject = claimSubject(company);
  const first = oneLine(o.name).split(" ")[0]?.slice(0, 40) ?? "";
  const title = oneLine(o.title ?? "") || (o.fn ? `Fractional ${oneLine(o.fn)} lead` : "a fractional leader");
  const span = spanWords(o);
  const hi = first ? `Hi ${first},` : "Hi,";
  const fact = `Merlin's record shows you as ${title} at ${company}${span ? `, ${span}` : ""}.`;
  const lead = `Claim the seat and Merlin gives you three things:`;
  const gets = [`Your ${company} seat shows as yours.`, "You see everything on it, free.", "You earn credits for what you add."];
  const link = oneLine(o.link);
  const stop = oneLine(o.stopUrl);
  const why = "Merlin sends this email once and never shares your address.";
  const from = "Merlin is where fractionals refer work to each other and collaborate, from Revenue Nomad.";
  const note = footerNote();
  const text = [hi, "", fact, "", lead, ...gets.map((g) => `- ${g}`), "", `${CLAIM_SEAT_WORDS}: ${link}`, "", "--", why, `${CLAIM_STOP_WORDS}: ${stop}`, from, ...(note ? [note] : [])].join("\n");
  const body = [
    mailLabel("Your seat"),
    mailH(escHtml(`Your ${company} seat is on Merlin`)),
    mailP(escHtml(`${hi} Merlin's record shows you as:`), "margin-bottom:4px;"),
    mailCompany({ name: company, title: title.charAt(0).toUpperCase() + title.slice(1), line: `${company}${span ? `, ${span}` : ""}`, logo: o.logo }),
    mailP(escHtml(lead), "margin-bottom:8px;"),
    mailList(gets),
    mailButton(link, CLAIM_SEAT_WORDS, "margin:8px 0 20px"),
    mailSmall(escHtml("The button opens your seat on Merlin. Joining is free."), "margin:0;"),
  ].join("\n");
  const html = mailShell({ title: subject, preheader: fact.slice(0, 120), body, link, art: "letter", footer: [escHtml(why), mailFootLink(stop, CLAIM_STOP_WORDS), escHtml(from), note ? escHtml(note) : ""].filter(Boolean) });
  return { subject, text, html, fromName: CLAIM_FROM_NAME, preheader: fact.slice(0, 120) };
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
