/**
 * Keepsakes, the words and the order (owner, Dec 2026): what each trinket on a member's shelf is
 * called and what the member did to earn it. Pure, with no server import,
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

/** One keepsake as it travels: its key, the day it was earned (ISO), the seal's score, and a referral keepsake's real count. */
export interface KeepsakeWire {
  k: string;
  at?: string;
  score?: number;
  /** Referrals other fractionals took (crystals only), the count its tooltip names. */
  n?: number;
}

/** A member's card in Fractionals: the keepsakes they earned and how many referrals other fractionals took. */
export interface PublicShelf {
  items: KeepsakeWire[];
  referrals: number;
}

/** Me.keepsakes: the member's own shelf (only what they earned), the ones they haven't seen yet, and their link. */
export interface OwnShelf {
  /** Every keepsake earned, a grown one at its highest tier only. Empty: no shelf shows. */
  items: KeepsakeWire[];
  referrals: number;
  /** Earned since keepsakes arrived and not yet seen: the first-earn overlay shows each once (keepsakeSeen). */
  fresh: KeepsakeWire[];
  /** Their Revenue Nomad operator id (Profile.rnOperator), for the profile link field. */
  rnOperator: string | null;
  /** The profile link field shows: only with the Revenue Nomad integration on (RN_REPUTATION_SYNC). */
  link: boolean;
}

export type ArtKind = "lantern" | "quill" | "book" | "crystal" | "candle" | "compass" | "teapot" | "seal";

const WORDS = ["", "One", "Two", "Three", "Four", "Five"];
const CRYSTAL_NAMES: Record<number, string> = { 1: "First crystal", 5: "Crystal pair", 15: "Crystal cluster", 40: "Gold orb" };
const CRYSTAL_TITLES: Record<number, string> = { 1: "the First Crystal", 5: "the Crystal Pair", 15: "the Crystal Cluster", 40: "the Gold Orb" };
const CANDLES: Record<number, string> = { 1: "the One-Year Candle", 2: "the Two-Year Candle", 3: "the Three-Year Candle", 4: "the Four-Year Candle", 5: "the Five-Year Candle" };

/** Who a tooltip is about: a member's first name on their card, or the member themself ("you") on their own shelf. */
export type Who = { first: string } | "you";
const subj = (w: Who) => (w === "you" ? "You" : w.first);
const poss = (w: Who) => (w === "you" ? "your" : `${w.first}'s`);

export interface KeepsakeWords {
  art: ArtKind;
  /** The tier, for the art: 1 the first. */
  tier: number;
  /** The label under it on the shelf. */
  label: string;
  /** The tooltip's name. */
  name: string;
  /** The overlay's "You earned ..." name: "the Founder's Lantern". */
  title: string;
}

/** The words for a key, or null for a key this version doesn't know. */
export function wordsOf(k: string, score?: number): KeepsakeWords | null {
  const [base, nRaw] = k.split(":");
  const n = Number(nRaw);
  switch (base) {
    case "founding":
      return { art: "lantern", tier: 1, label: "Founding member", name: "Founding member", title: "the Founder's Lantern" };
    case "quill":
      return { art: "quill", tier: 1, label: "Quill", name: "Quill", title: "the Quill" };
    case "giver": {
      const t = GIVER_TIERS.indexOf(n as (typeof GIVER_TIERS)[number]);
      if (t < 0) return null;
      return { art: "book", tier: t + 1, label: `Giver: ${n}`, name: `Giver: ${n} credits given back`, title: "the Giver's Book" };
    }
    case "crystal": {
      const t = CRYSTAL_TIERS.indexOf(n as (typeof CRYSTAL_TIERS)[number]);
      if (t < 0) return null;
      return { art: "crystal", tier: t + 1, label: CRYSTAL_NAMES[n], name: CRYSTAL_NAMES[n], title: CRYSTAL_TITLES[n] };
    }
    case "years":
      if (!(n >= 1 && n <= YEARS_MAX)) return null;
      return { art: "candle", tier: n, label: `${WORDS[n]} ${n === 1 ? "year" : "years"}`, name: `${WORDS[n]} ${n === 1 ? "year" : "years"} on Merlin`, title: CANDLES[n] };
    case "invite":
      return { art: "compass", tier: 1, label: "First invite", name: "First invite", title: "the Compass" };
    case "pod":
      return { art: "teapot", tier: 1, label: "Pod founder", name: "Pod founder", title: "the Teapot" };
    case "seal": {
      const t = repTier(score);
      if (!t) return null;
      return { art: "seal", tier: REP_TIERS.length - REP_TIERS.indexOf(t), label: SEAL_LABEL, name: `${t.name} reputation, ${score}`, title: "the Reputation Index seal" };
    }
  }
  return null;
}

/**
 * What the member did to earn it, in the past tense, with real counts only: "Dana gave 250 credits'
 * worth by adding and confirming facts." On a card it names the member, on their own shelf "you".
 */
export function didLine(w: KeepsakeWire, who: Who): string {
  const x = wordsOf(w.k, w.score);
  if (!x) return "";
  const S = subj(who);
  const n = Number(w.k.split(":")[1]);
  switch (x.art) {
    case "lantern":
      return `${S} joined among Merlin's first ${FOUNDING_MAX} members.`;
    case "quill":
      return `${S} added a fact that stayed on Merlin's record.`;
    case "book":
      return `${S} gave ${n} credits' worth by adding and confirming facts.`;
    case "crystal": {
      const took = Math.max(n, w.n ?? 0);
      return took === 1 ? `Another fractional took ${poss(who)} first referral.` : `Other fractionals took ${took} of ${poss(who)} referrals.`;
    }
    case "candle":
      return `${S} ${who === "you" ? "have" : "has"} been on Merlin for ${n === 1 ? "a year" : `${n} years`}.`;
    case "compass":
      return `${S} brought a fractional onto Merlin.`;
    case "teapot":
      return `${S} started a pod that grew to ${POD_MIN} members.`;
    case "seal": {
      const t = repTier(w.score)!;
      return `${t.line}. Scored by Revenue Nomad.`;
    }
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Sep 2026" from an ISO date, read in UTC so the server and every viewer agree. */
export function monthYear(iso: string | undefined): string {
  const d = iso ? new Date(iso) : null;
  return d && Number.isFinite(d.getTime()) ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : "";
}

/** The tooltip: its name, and what they did with the month: "Other fractionals took 42 of Dana's referrals. Earned Sep 2026." */
export function tooltipOf(w: KeepsakeWire, who: Who): { name: string; body: string } | null {
  const x = wordsOf(w.k, w.score);
  if (!x) return null;
  const when = monthYear(w.at);
  const dated = when ? (x.art === "seal" ? ` As of ${when}.` : ` Earned ${when}.`) : "";
  return { name: x.name, body: `${didLine(w, who)}${dated}` };
}

/** The first-earn overlay's words: "You earned the Founder's Lantern" and what they did. */
export function overlayOf(w: KeepsakeWire): { headline: string; line: string } | null {
  const x = wordsOf(w.k, w.score);
  if (!x) return null;
  return { headline: `You earned ${x.title}`, line: didLine(w, "you") };
}

/** The one celebratory line of the in-app notice when a keepsake is earned. */
export function noticeLine(k: string, score?: number): string {
  const x = wordsOf(k, score);
  if (!x) return "";
  if (x.art === "book") return `A new book for your shelf: ${x.name}.`;
  if (x.art === "seal") return `Your Reputation Index seal is on your shelf: ${x.name}.`;
  return `Merlin put a new keepsake on your shelf: ${x.name}.`;
}

/** A keepsake's family: "giver:250" is "giver". A grown family shows only its highest tier. */
export const familyOf = (k: string) => k.split(":")[0];
