/**
 * What stops a proposal going out (the send gate). Pure, for the server (store.ts sendProposal, which
 * every send goes through: the app, the Contracts flow and the connector's send_proposal_for_signature)
 * and for the editor's progress line, so the member sees exactly what to fix before they tap Send.
 *
 * A proposal can't be sent while any of these is true (the {{blanks}} check stays as it was, first):
 *   stuck     a line Merlin writes while it works ("Merlin is reading the call...") or asks the member
 *             to replace ("Write what you heard on the call here...", "Write this section in your own words.")
 *   empty     a section with no words in it
 *   unknown   a value left as "?" (The math's "Bookings goal: ?")
 *   confirm   an item marked to confirm ("TBD", "to confirm", "[confirm]")
 *   starter   a section still reading word for word as the template's starter text (a learned template)
 *   oldclient the client the template came from, still named
 *   price     no price, or a price of $0
 *   signer    no signer email, or one that isn't an email address
 */
import { blanksOf, docFields, fill, moneyOf } from "./library";
import type { ProposalBlock, SignerInfo, Pricing } from "./types";

/** "What I heard" while Merlin reads the call, and when it couldn't: plain words, never an empty box. Never sent. */
export const HEARD_WAIT = "Merlin is reading the call and writes this section in a few seconds.";
export const HEARD_MISS = "Write what you heard on the call here, or ask Merlin to read the call again.";
/** The words a new custom section opens with (library.ts CUSTOM_STARTER). */
const CUSTOM = "Write this section in your own words.";

/** Lines that are Merlin's own progress or a prompt to the member: never reach a client. */
const STUCK = [HEARD_WAIT, HEARD_MISS, CUSTOM];
const STUCK_RE = /\bMerlin is (?:reading|writing|drafting)\b|\bMerlin (?:writes|will write) this section\b|\bask Merlin to read the call\b/i;
/** A value left as a question mark: "Bookings goal: ?" or a "?" on its own line. */
const UNKNOWN_RE = /(?:^|\n)[^\n]*:\s*\?+[ \t]*(?=\n|$)|(?:^|\n)[ \t-]*\?+[ \t]*(?=\n|$)/;
/** An item marked to confirm. */
const CONFIRM_RE = /\b(?:TBD|TBC|to be (?:confirmed|determined|decided))\b|[[(]\s*(?:to\s+)?confirm\b[^\])]*[\])]|\bto confirm\s*[:)\]]|\bto confirm[ \t]*(?=\n|$)/i;
/** Sections where the price is: the investment and its kin, by block or by heading. */
const PRICE_BLOCKS = new Set(["investment", "payment_schedule", "team_rates", "fees", "agreement"]);
const PRICE_TITLE = /invest|fee|pric|cost|payment|rate|budget/i;
const MONEY_RE = /\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k|m)?\b/gi;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
/** Blocks with no words of their own by design. */
const NO_WORDS_OK = new Set<string>([]);

export type SendProblemKind = "stuck" | "empty" | "unknown" | "confirm" | "starter" | "oldclient" | "price" | "signer";
export interface SendProblem {
  kind: SendProblemKind;
  /** The section it is in (its block id in this proposal), when it is in one. */
  block?: string;
  /** What to fix, in a few words, for a chip ("What I heard: Merlin's placeholder"). */
  label: string;
  /** What to fix, in a sentence. */
  message: string;
}

export interface SendCheckInput {
  blocks: ProposalBlock[];
  fields: Record<string, string>;
  version: number;
  signer: SignerInfo | null;
  pricing?: Pricing | null;
}

/** Whole words, any case: a name found in a text. */
export const namedIn = (text: string, name: string): boolean => {
  const n = name.trim();
  if (n.length < 3) return false;
  const esc = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(`(^|[^A-Za-z0-9])${esc}(?=$|[^A-Za-z0-9])`, "i").test(text);
};

const amountsIn = (text: string): number[] =>
  [...text.matchAll(MONEY_RE)].map((m) => Number(m[1].replace(/,/g, "")) * (m[2]?.toLowerCase() === "k" ? 1000 : m[2]?.toLowerCase() === "m" ? 1_000_000 : 1)).filter((n) => Number.isFinite(n));

/**
 * Everything that stops this proposal going out, in the document's order (empty: it can go).
 * `starters`: the template's starter texts (a learned template), `oldNames`: the client the template
 * came from, `clientName`: this proposal's client (a name it shares with the old one isn't flagged).
 */
export function sendProblems(p: SendCheckInput, o: { starters?: string[]; oldNames?: string[]; clientName?: string } = {}): SendProblem[] {
  const out: SendProblem[] = [];
  const f = docFields(p);
  const starters = new Set((o.starters ?? []).map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => s.length >= 20));
  const client = `${o.clientName ?? ""} ${f["client.companyName"] ?? ""} ${f["client.signerName"] ?? ""}`;
  const old = (o.oldNames ?? []).filter((n) => n.trim().length >= 3 && !namedIn(client, n));
  let money: number[] = [];
  for (const b of p.blocks) {
    const text = fill(b.body, f);
    const where = b.title.trim() || "A section";
    if (PRICE_BLOCKS.has(b.blockId) || PRICE_TITLE.test(b.title)) money = money.concat(amountsIn(text));
    if (STUCK.some((s) => b.body.includes(s)) || STUCK_RE.test(text)) {
      out.push({ kind: "stuck", block: b.id, label: `${where}: Merlin's placeholder`, message: `${where} still has Merlin's placeholder words. Write the section, or ask Merlin to read the call again.` });
      continue;
    }
    if (!NO_WORDS_OK.has(b.blockId) && !/[A-Za-z0-9]/.test(text.replace(/\{\{[^}]*\}\}/g, ""))) {
      if (!/\{\{/.test(text)) out.push({ kind: "empty", block: b.id, label: `${where}: empty`, message: `${where} is empty. Write it, or remove the section.` });
      continue;
    }
    if (UNKNOWN_RE.test(text)) out.push({ kind: "unknown", block: b.id, label: `${where}: a "?" to fill`, message: `${where} has a value left as "?". Put in the number, or take the line out.` });
    if (CONFIRM_RE.test(text)) out.push({ kind: "confirm", block: b.id, label: `${where}: to confirm`, message: `${where} has an item still marked to confirm. Settle it, then send.` });
    if (starters.has(b.body.replace(/\s+/g, " ").trim())) out.push({ kind: "starter", block: b.id, label: `${where}: template text`, message: `${where} is still your template's starter text. Write it for this client.` });
    const named = old.find((n) => namedIn(`${b.title}\n${text}`, n));
    if (named) out.push({ kind: "oldclient", block: b.id, label: `${where}: names ${named}`, message: `${where} still names ${named}, from the proposal your template came from. Take it out.` });
  }
  // The price: options each priced, else a fee above $0 somewhere in the document, and no price field at $0.
  const zeroField = Object.entries(f).find(([k, v]) => /^pricing\.(monthlyFee|fixedFee|fee)$/.test(k) && v.trim() && !(Number(moneyOf(v)) > 0));
  const options = p.pricing?.options ?? [];
  // The proposal's own fee field counts as its price (the pipeline takes it when it's signed).
  const feeField = ["pricing.monthlyFee", "pricing.fixedFee"].some((k) => Number(moneyOf(f[k] ?? "")) > 0);
  const priced = options.length ? options.every((x) => x.price > 0) : money.some((n) => n > 0) || feeField;
  // A price still a blank is the blanks' to say ("Monthly fee"), not said twice.
  const priceBlank = p.blocks.some((b) => /\{\{\s*pricing\.(?:monthlyFee|fixedFee)\s*\}\}/.test(fill(b.body, f)));
  if (zeroField || (!priced && !priceBlank)) out.push({ kind: "price", label: "The price", message: zeroField ? "The price is $0. Put in the fee you agreed." : options.length ? "Each option needs a price above $0." : "There's no price in it yet. Put in the fee you agreed." });
  const email = (p.signer?.email ?? f["client.signerEmail"] ?? "").trim();
  if (!email) out.push({ kind: "signer", label: "Signer email", message: "Add the email of the person who signs." });
  else if (!EMAIL_RE.test(email)) out.push({ kind: "signer", label: "Signer email", message: `"${email}" isn't an email address. Fix the signer's email.` });
  return out;
}

/** The problems in one sentence for an error: "Fix these first: A; B; and 2 more." */
export function problemsInWords(xs: SendProblem[], n = 4): string {
  const l = xs.slice(0, n).map((x) => x.message.replace(/\.$/, ""));
  const more = xs.length - l.length;
  return `It can't go out yet. ${l.join(". ")}.${more > 0 ? ` And ${more} more.` : ""}`;
}

/**
 * Where a draft stands, said one way everywhere (QA audit FUNC-2, FUNC-7): the Proposals list, the editor's
 * Send for signature and Download PDF, and Contracts' "A proposal you wrote" all read this. A draft with a
 * blank or anything else the send gate stops is "Draft, finish first", never "Ready to send". Who signs is
 * asked as it is sent, so a missing signer email alone does not hold a draft back here. Pure.
 */
export interface DraftState {
  /** The {{blanks}} still open. */
  blanks: number;
  /** What else the send gate stops (not the signer's email). */
  stops: number;
  /** Nothing left: it can be sent and downloaded. */
  ready: boolean;
  /** "Draft, finish first" or "Draft, ready to send". */
  words: string;
  /** "36 blanks left", "1 blank left", "2 things to fix", or "" when ready. */
  left: string;
}
export function draftState(p: SendCheckInput, o: { starters?: string[]; oldNames?: string[]; clientName?: string } = {}): DraftState {
  const blanks = blanksOf(p.blocks, docFields(p)).length;
  const stops = sendProblems(p, o).filter((x) => x.kind !== "signer").length;
  const ready = blanks + stops === 0;
  return { blanks, stops, ready, words: ready ? DRAFT_READY : DRAFT_UNFINISHED, left: leftWords(blanks, stops) };
}
export const DRAFT_READY = "Draft, ready to send";
export const DRAFT_UNFINISHED = "Draft, finish first";
/** "36 blanks left", else "2 things to fix", else "". */
export const leftWords = (blanks: number, stops = 0): string =>
  blanks ? `${blanks} ${blanks === 1 ? "blank" : "blanks"} left` : stops ? `${stops} ${stops === 1 ? "thing" : "things"} to fix` : "";
/** A proposal's status in words for a list: a draft says whether it can go, the rest say where they are. */
export const STATUS_WORDS: Record<string, string> = {
  sent: "Sent",
  viewed: "Viewed",
  client_signed: "Client signed · your turn",
  signed: "Signed",
  declined: "Declined",
  void: "Voided",
  expired: "Expired",
};
export function statusWords(p: SendCheckInput & { status: string }, o: { starters?: string[]; oldNames?: string[]; clientName?: string } = {}): string {
  return p.status === "draft" ? draftState(p, o).words : STATUS_WORDS[p.status] ?? p.status;
}
