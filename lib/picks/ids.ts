/**
 * The ids of Merlin's rules (lib/picks/rows.ts) as the fixed words a weekly total may hold (lib/steps/store.ts countSuggestion): "sa01". Kept apart from the
 * rules themselves, which no page needs. scripts/test-picks.mts holds the two together.
 */
const HOW_MANY = { sa: 13, mk: 12, ro: 12, cs: 10, pt: 11, gr: 9, pm: 12, en: 9, ai: 9, te: 11, fi: 13, op: 11, pe: 9, pr: 9, le: 9, ex: 10 } as const;
export const RULE_IDS: readonly string[] = Object.entries(HOW_MANY).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => `${k}${String(i + 1).padStart(2, "0")}`));
/** What came of it. */
export const CAME = ["note", "reply", "meeting", "won", "notnow"] as const;
export type Came = (typeof CAME)[number];
