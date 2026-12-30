/**
 * The profile link on set-up's start screen (AutoSetup.tsx "Use your LinkedIn profile", "Use your Revenue Nomad profile"):
 * what is wrong with what was pasted, said in one line under the box. Pure, so scripts/test-onbfix.mts checks it.
 */

import { rnOperatorLink, skippedLine } from "@/lib/rnlink/model";

/** Said under the profile link when what was pasted isn't a web address at all. */
export const LINK_SHAPE = "That doesn't look like a link. Paste the address from your browser.";
/** A web address in shape (a host with a dot, an optional path), with or without https://. Empty is fine: the link is optional. */
export const linkShaped = (t: string) => !t.trim() || /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i.test(t.trim());
/** Said when a link was pasted but it is another website's (stress test, Dec 21, 2026: it advanced to an empty form). */
export const LINK_NOT_LINKEDIN = "That is not a LinkedIn profile link.";
export const LINK_NOT_RN = "That is not a Revenue Nomad profile link.";
/** What is wrong with the profile link for this way in, or null: not a link at all, or a link to another site. */
export function linkSay(way: "linkedin" | "rn" | null, t: string): string | null {
  const v = t.trim();
  if (!v) return null;
  if (!linkShaped(v)) return LINK_SHAPE;
  const host = v.toLowerCase().replace(/^https?:\/\//, "").split(/[/?#:]/)[0].replace(/^(www|[a-z]{2})\./, "");
  if (way === "linkedin" && !(host === "linkedin.com" && /\/(in|pub)\/[^/?#\s]+/i.test(v))) return LINK_NOT_LINKEDIN;
  if (way === "rn" && !rnOperatorLink(v)) return LINK_NOT_RN;
  return null;
}

/** The example in each box: the shape these links really have. */
export const LINK_LIKE = { linkedin: "linkedin.com/in/your-name", rn: "revenuenomad.com/operators/4f2a9c" } as const;

/** What a link gave, said on the next screen in one line. Never a silent nothing. */
export const LINK_SAID = {
  clients: (n: number) => `Merlin found ${n} ${n === 1 ? "client" : "clients"} on your Revenue Nomad profile.`,
  none: "That Revenue Nomad profile shows no clients. Add your clients.",
  other: "That Revenue Nomad profile has another name on it. Add your clients.",
  closed: "Merlin couldn't open that Revenue Nomad profile. Add your clients.",
  limit: "Merlin has opened enough profiles for today. Add your clients.",
  /** A link of either kind that matched no seat on file. */
  nothing: "Merlin found no clients for that link. Add your clients.",
} as const;
/** Asked before anything is listed, when the name on the page only fits the member's (lib/rnlink/pasted.ts `ask`). */
export const LINK_ASK = { title: "Is this you?", yes: "Yes, that's me", no: "Not me" } as const;
export type LinkRead = { read: string; clients?: { company: string }[]; hidden?: number } | null;
/** The line for what lib/rnlink/pasted.ts answered: two times at one client are one client. Null when it was not asked, or the switch went off. */
export function linkRead(p: LinkRead): string | null {
  if (!p || p.read === "off") return null;
  const hid = skippedLine(p.hidden ?? 0);
  const t = p.read === "clients" ? LINK_SAID.clients(new Set((p.clients ?? []).map((c) => c.company)).size) : p.read === "none" ? LINK_SAID.none : p.read === "other" ? LINK_SAID.other : p.read === "limit" ? LINK_SAID.limit : LINK_SAID.closed;
  return hid && (p.read === "clients" || p.read === "none") ? `${t} ${hid}` : t;
}
