/**
 * Every address of a public page is made here and nowhere else, so what carries a page can change without a link inside it
 * changing: a page's links are its own path plus an ending. A member's own web address (./domains.ts) has the same endings with
 * no /proof/<member> in front: they point it to a name Merlin owns, never to the host Merlin runs on.
 *
 *   /proof/<member>                     the Proof page
 *   /proof/<member>/<case>              one case study
 *   /proof/<member>/<case>/photo ...    what that page itself loads (PARTS)
 *
 * Pure.
 */
import { createHash } from "node:crypto";
import { clientSpellings, scrubClient } from "../evidence/scrub";

export const PROOF = "/proof";
export const PARTS = ["photo", "picture", "pdf"] as const;
export type Part = (typeof PARTS)[number];

/** Letters and digits with single hyphens, cut at a word. */
export function slugOf(t: string, max: number): string {
  const x = t.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (x.length <= max) return x;
  const cut = x.slice(0, max + 1);
  return cut.slice(0, cut.lastIndexOf("-") > max * 0.5 ? cut.lastIndexOf("-") : max).replace(/-+$/, "");
}
export const isSlug = (x: unknown): x is string => typeof x === "string" && x.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x);
/** Not a case study's ending: these are the page's own parts, and what a website keeps for itself. */
const TAKEN = new Set<string>([...PARTS, "case", "cases", "report", "talk", "seen", "merlin-check", "api", "robots", "sitemap", "privacy", "terms", "proof"]);

export const memberPath = (member: string) => `${PROOF}/${member}`;
export const casePath = (member: string, c: string) => `${PROOF}/${member}/${c}`;

/** An address given up, as Merlin remembers it: enough to never give it to another page. */
export const spent = (slug: string) => createHash("sha256").update(`proof:${slug}`).digest("base64url").slice(0, 16);

const next = (want: string, free: (x: string) => boolean): string => {
  if (free(want)) return want;
  for (let i = 2; ; i++) if (free(`${want}-${i}`)) return `${want}-${i}`;
};
export const memberSlug = (name: string, free: (x: string) => boolean): string => next(slugOf(name, 48) || "member", free);

/**
 * A case study's ending: the client and the first measure while the client shows by name, the result alone while they don't.
 * A hidden client's name, website or any telling word of either is never in it.
 */
export function caseSlug(o: { client: string | null; measure: string; hide: { name?: string; site?: string }; /** How the member's other hidden clients are spelled. */ others?: string[] }, free: (x: string) => boolean): string {
  const m = slugOf(o.measure, 40);
  const words = o.client ? [slugOf(o.client, 36), m].filter(Boolean).join("-") : m;
  const bad = [...(o.client ? [] : clientSpellings(o.hide.name, o.hide.site)), ...(o.others ?? [])].map((x) => slugOf(x, 80)).filter(Boolean);
  const says = bad.some((b) => `-${words}-`.includes(`-${b}-`) || (b.length > 4 && words.replace(/-/g, "").includes(b.replace(/-/g, ""))));
  // A near spelling of a hidden client in the measure's own words, too.
  const sp = [...(o.client ? [] : clientSpellings(o.hide.name, o.hide.site)), ...(o.others ?? [])];
  const near = scrubClient(o.measure, sp, "the client", { keep: o.client ? [o.client] : [] }) !== scrubClient(o.measure, []);
  return next(!words || says || near ? "case-study" : words, (x) => !TAKEN.has(x) && free(x));
}
