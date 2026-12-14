/**
 * Keepsakes, the words and the order (owner, Dec 2026): what each trinket on a member's shelf is
 * called, what earned it, and what earns it while it is still ahead. Pure, with no server import,
 * so the app, the server and the suite read the same words.
 *
 * A keepsake travels as a key and the day it was earned (KeepsakeWire). The key names the trinket
 * and, for the ones that grow, its tier:
 *
 *   founding        lantern     one of the first FOUNDING_MAX members to sign up
 *   quill           quill       a first fact the member added that stayed on the record
 *   giver:<n>       bound book  credits earned by giving to the exchange: GIVER_TIERS
 *   crystal:<n>     crystals    referrals the member passed that another fractional took: CRYSTAL_TIERS
 *   years:<n>       candle      years on Merlin, 1 to 5
 *   invite          compass     someone they invited joined
 *   pod             teapot      started a pod that reached POD_MIN members (lib/keepsakes/pods.ts)
 *   seal            hexagon     the Reputation Index from Revenue Nomad, with its score (REP_TIERS)
 *
 * Keepsakes never grant credits or plan access. No leaderboard and no totals: a shelf shows one
 * member's own keepsakes, and nothing here counts across members.
 */

export const FOUNDING_MAX = 100;
export const GIVER_TIERS = [10, 50, 250, 1000] as const;
export const CRYSTAL_TIERS = [1, 5, 15, 40] as const;
export const YEARS_MAX = 5;
export const POD_MIN = 3;
/** The seal shows at this score and up (REP_TIERS). */
export const REP_MIN = 50;

/** The Reputation Index's tiers, as Revenue Nomad publishes them: the lowest score of each, its name and its line. */
export const REP_TIERS: readonly { min: number; name: string; line: string }[] = [
  { min: 90, name: "Apex", line: "Highest standing on the network" },
  { min: 80, name: "Elite", line: "Deep record of reviewed outcomes" },
  { min: 70, name: "Trusted", line: "Repeat engagements and strong reviews" },
  { min: 60, name: "Proven", line: "Verified engagements and proof of work" },
  { min: 50, name: "Emerging", line: "Identity and work history checked" },
];
/** The tier a score falls in, or null under REP_MIN (no seal). */
export function repTier(score: number | null | undefined): { min: number; name: string; line: string } | null {
  if (typeof score !== "number" || !Number.isFinite(score)) return null;
  return REP_TIERS.find((t) => score >= t.min && score <= 100) ?? null;
}
/** What the seal says under it, on every shelf. */
export const SEAL_LABEL = "Reputation Index";

/** One keepsake as it travels: its key, the day it was earned (ISO), and the seal's score. `faint`: still ahead (the member's own shelf only). */
export interface KeepsakeWire {
  k: string;
  at?: string;
  score?: number;
  faint?: true;
}

/** A member's card in Fractionals: the keepsakes they earned and how many referrals other fractionals took. */
export interface PublicShelf {
  items: KeepsakeWire[];
  referrals: number;
}

/** Me.keepsakes: the member's own shelf, with the faint ones, and their settings. */
export interface OwnShelf {
  /** Every keepsake but the crystals, earned or faint. */
  items: KeepsakeWire[];
  /** The whole row of referral crystals, earned or faint. */
  crystals: KeepsakeWire[];
  referrals: number;
  /** "Show my keepsakes on my card" (Profile.keepsakesOff off). */
  shown: boolean;
  /** Their Revenue Nomad operator id (Profile.rnOperator), for the profile link field. */
  rnOperator: string | null;
}

export type ArtKind = "lantern" | "quill" | "book" | "crystal" | "candle" | "compass" | "teapot" | "seal";

const WORDS = ["", "One", "Two", "Three", "Four", "Five"];
const CRYSTAL_NAMES: Record<number, string> = { 1: "First crystal", 5: "Crystal pair", 15: "Crystal cluster", 40: "Gold orb" };
const CRYSTAL_LABELS: Record<number, string> = { 1: "First", 5: "Pair", 15: "Cluster", 40: "Gold orb" };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export interface KeepsakeWords {
  art: ArtKind;
  /** The tier, for the art: 1 the first. */
  tier: number;
  /** The label under it on the shelf. */
  label: string;
  /** A faint one's label and tooltip name when it differs: the function, never a tier ("Giver", its threshold in the tooltip). */
  faintName?: string;
  /** The tooltip's name. */
  name: string;
  /** What it was for (earned), one sentence. */
  line: string;
  /** What earns it (faint), one sentence. */
  ahead: string;
}

/** The words for a key, or null for a key this version doesn't know. */
export function wordsOf(k: string, score?: number): KeepsakeWords | null {
  const [base, nRaw] = k.split(":");
  const n = Number(nRaw);
  switch (base) {
    case "founding":
      return { art: "lantern", tier: 1, label: "Founding member", name: "Founding member", line: `One of the first ${FOUNDING_MAX} members of Merlin.`, ahead: `For the first ${FOUNDING_MAX} members of Merlin.` };
    case "quill":
      return { art: "quill", tier: 1, label: "Quill", name: "Quill", line: "A first fact added that stayed on the record.", ahead: "Add a fact that stays on the record." };
    case "giver": {
      const t = GIVER_TIERS.indexOf(n as (typeof GIVER_TIERS)[number]);
      if (t < 0) return null;
      return { art: "book", tier: t + 1, label: `Giver: ${n}`, faintName: "Giver", name: `Giver: ${n} credits given back`, line: "Credits earned by adding and confirming facts.", ahead: `Earn ${n} credits by adding or confirming facts.` };
    }
    case "crystal": {
      const t = CRYSTAL_TIERS.indexOf(n as (typeof CRYSTAL_TIERS)[number]);
      if (t < 0) return null;
      const name = CRYSTAL_NAMES[n];
      return {
        art: "crystal",
        tier: t + 1,
        label: CRYSTAL_LABELS[n],
        name,
        line: n === 1 ? "1 referral taken by another fractional." : `${n} referrals taken by other fractionals.`,
        ahead: n === 1 ? "Refer a company that another fractional takes." : `Refer ${n} companies that other fractionals take.`,
      };
    }
    case "years":
      if (!(n >= 1 && n <= YEARS_MAX)) return null;
      return { art: "candle", tier: n, label: `${WORDS[n]} ${n === 1 ? "year" : "years"}`, name: `${WORDS[n]} ${n === 1 ? "year" : "years"}`, line: `${plural(n, "year", "years")} on Merlin.`, ahead: n === 1 ? "Stay on Merlin for a year." : `Stay on Merlin for ${n} years.` };
    case "invite":
      return { art: "compass", tier: 1, label: "First invite", name: "First invite", line: "An invited fractional joined Merlin.", ahead: "Invite a fractional who joins Merlin." };
    case "pod":
      return { art: "teapot", tier: 1, label: "Pod founder", name: "Pod founder", line: `Started a pod that grew to ${POD_MIN} members.`, ahead: `Start a pod that grows to ${POD_MIN} members.` };
    case "seal": {
      const t = repTier(score);
      if (!t) return null;
      return { art: "seal", tier: REP_TIERS.length - REP_TIERS.indexOf(t), label: SEAL_LABEL, name: `${t.name} reputation, ${score}`, line: `${t.line}. Scored by Revenue Nomad.`, ahead: "" };
    }
  }
  return null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Sep 2026" from an ISO date, read in UTC so the server and every viewer agree. */
export function monthYear(iso: string | undefined): string {
  const d = iso ? new Date(iso) : null;
  return d && Number.isFinite(d.getTime()) ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : "";
}

/** The tooltip, as one block of sentences: "Gold orb. 40 referrals taken by other fractionals. Earned Sep 2026." */
export function tooltipOf(w: KeepsakeWire): { name: string; body: string } | null {
  const x = wordsOf(w.k, w.score);
  if (!x) return null;
  if (w.faint) return { name: x.faintName ?? x.name, body: x.ahead };
  const when = monthYear(w.at);
  const dated = when ? (x.art === "seal" ? ` As of ${when}.` : ` Earned ${when}.`) : "";
  return { name: x.name, body: `${x.line}${dated}` };
}

/** The one celebratory line of the in-app notice when a keepsake is earned. */
export function noticeLine(k: string, score?: number): string {
  const x = wordsOf(k, score);
  if (!x) return "";
  if (x.art === "book") return `A new book for your shelf: ${x.name}.`;
  if (x.art === "seal") return `Your Reputation Index seal is on your shelf: ${x.name}.`;
  return `Merlin put a new keepsake on your shelf: ${x.name}.`;
}
