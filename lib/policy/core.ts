/**
 * The Privacy Policy's versions (owner, Dec 23, 2026; 1.10 on Dec 28). Version 1.10 is 1.9 with one part more: companies that look
 * at fractionals (lib/policy/visitors.ts). That part is for everyone, once their own Revenue Nomad profile is linked to Merlin, and
 * nobody is asked again. Whoever joins now agrees to 1.10 and gets what 1.9 gives. All else is as 1.9 decided it: version 1.9 covers the people who agree to it as they join
 * (lib/policy/agree.ts). Everyone who joined before stays on 1.7: nobody is asked, and nothing 1.9 allows is theirs by a
 * date. It is decided member by member (agree.ts covered), never by the calendar.
 *
 * Version 1.11 (owner, Dec 28, 2026) says every use in full: people who are not members, each use of Anthropic, what a connected
 * app can do. It was out for a day, so it covers who joined with it and never started for anyone else.
 *
 * Version 1.12 (owner, Dec 29, 2026) says the same (lib/policy/uses.ts), with case studies, Find who I know, Pipeline and Money as they
 * will be, before any of them is on for everyone. It starts on January 1, 2027, for everyone who joined before it, on whichever day it
 * is released. No card, email or banner says so: the policy itself does, and the Privacy policy row in Settings (lib/policy/words.ts).
 * The steps a member takes in Merlin (#steps on the page) are recorded for everyone from that day (lib/policy/steps.ts).
 *
 * Version 1.13 (owner, Dec 29, 2026) is 1.12 with one part more: the files a member picks from Google Drive (lib/policy/uses.ts DRIVE),
 * said before Drive is on for anyone (RN_GDRIVE). It starts for members who joined before it by the policy's own rule: a new version is
 * posted with the day it starts before it takes effect (startOf). What 1.12 starts on January 1, 2027 stays on that day.
 *
 * Version 1.14 (owner, Dec 29, 2026) says what a member's public pages do, the same way, before any of it is on (lib/policy/uses.ts): the
 * case studies they publish (RN_CASE_PAGES) and an address of their own for them (RN_PROOF_DOMAINS), who reads them (RN_PROOF_TRACK with
 * RN_LOOK_HOME), who writes from them (RN_PROOF_LEADS), and the website they connect or the builder they name (RN_SITE_CONNECT). It
 * starts for members who joined before it 3 days after the day it goes live, whichever that is.
 *
 * Version 1.15 (owner, Dec 30, 2026) is 1.14 with one sentence more, on what a member types and has not saved (lib/policy/uses.ts FORM_115).
 *
 * Version 1.16 (owner, Dec 30, 2026) is 1.15 with two sentences more on the Revenue Nomad profile link a member pastes in set-up
 * (lib/policy/uses.ts PASTED_116; RN_PROFILE_LINK, lib/rnlink/pasteGate.ts) and three on the visits to a website they add (VISITS_116).
 *
 * Version 1.17 (owner, Dec 31, 2026) is 1.16 with the page in Crystal Ball that shows which companies looked at you called
 * Visitors, not Who's looking. Whatever else it says that 1.16 didn't is listed under "Changes to this policy" on the page. Terms 1.8 come out with it (TERMS).
 *
 * Version 1.18 (owner, Dec 31, 2026) is 1.17 with two sentences more (lib/policy/uses.ts): the history Merlin keeps of what companies
 * publish (HISTORY_118), and the count of what came of the suggestions a member acts on (COUNTED_118). The Terms stay 1.8, on their own days.
 *
 * There was a version 1.8, with names in pods and in a member's own emails and without the steps part. It was never released, so nobody
 * agreed to it, and no page names it. In the code "1.8" marks what those words allow: a yes to 1.9 is a yes to that.
 */
/** The day 1.18 goes live. Members who joined before it start NOTICE_DAYS later. */
const RELEASED = "2027-01-01";
/** The days between a version's release and its start for members who joined before it. */
const NOTICE_DAYS = 3;
/**
 * The day a version starts for members who joined before it: NOTICE_DAYS after its release, as 1.12 did, so it is always posted
 * before it takes effect.
 */
export const startOf = (released: string): string => new Date(Date.parse(`${released}T00:00:00Z`) + NOTICE_DAYS * 86_400_000).toISOString().slice(0, 10);
/** Version 1.12 and its two days: the day people who joined agreed to it from, and the day it starts for everyone before them. /privacy?v=1.12. */
export const POLICY_112 = { version: "1.12", released: "2026-12-29", starts: "2027-01-01" } as const;
/** Version 1.13 and its two days, the same way: /privacy?v=1.13. */
export const POLICY_113 = { version: "1.13", released: "2026-12-29", starts: "2027-01-01" } as const;
/** Version 1.14 and its two days, the same way: /privacy?v=1.14. */
export const POLICY_114 = { version: "1.14", released: "2026-12-30", starts: "2027-01-02" } as const;
/** Version 1.15 and its two days, the same way: /privacy?v=1.15. */
export const POLICY_115 = { version: "1.15", released: "2026-12-30", starts: "2027-01-02" } as const;
/** Version 1.16 and its two days, the same way: /privacy?v=1.16. */
export const POLICY_116 = { version: "1.16", released: "2026-12-30", starts: "2027-01-02" } as const;
/** Version 1.17 and its two days, the same way: /privacy?v=1.17. */
export const POLICY_117 = { version: "1.17", released: "2026-12-31", starts: "2027-01-03" } as const;
export const POLICY = {
  version: "1.18" as string,
  /** The day this version was released, and the day people who join agree to it from. The one date to set, in the commit that ships it. Never a day still to come, but for tomorrow while `live` is false: a release can pass midnight UTC (scripts/test-legal.mts). */
  released: RELEASED,
  /** False until the release is live. While it is, scripts/test-legal.mts fails once `released` is more than a day old. True in the next commit after. */
  live: false as boolean,
  /** The day it starts for members who joined before, counted from the release. */
  starts: startOf(RELEASED),
  before: { version: "1.7", effective: "2026-12-15" },
} as const;
/**
 * Version 1.9 and its own day, which a later version never moves: people who joined with it stay on it, and the steps part and
 * the correction in 1.7 are from that day. It stays readable at /privacy?v=1.9, as it was published.
 */
export const POLICY_19 = { version: "1.9", starts: "2026-12-24" } as const;

/** Version 1.10 and its day, the same way: /privacy?v=1.10. It named the companies that look at fractionals, and nothing else 1.9 didn't. */
export const POLICY_110 = { version: "1.10", starts: "2026-12-28" } as const;
/** Version 1.11 and its day, the same way: /privacy?v=1.11 (lib/policy/uses111.ts has the words 1.12 changed). */
export const POLICY_111 = { version: "1.11", starts: "2026-12-29" } as const;
/** A version people joined with before the one of today, and can still read. */
export const JOINED_WITH: readonly string[] = [POLICY_19.version, POLICY_110.version, POLICY_111.version, POLICY_112.version, POLICY_113.version, POLICY_114.version, POLICY_115.version, POLICY_116.version, POLICY_117.version];

/**
 * How long until something deleted is gone from every backup too, as the policy says it. True of the daily and weekly copies
 * of the app's volume and the database, the longest kept 27 days (checked Dec 24, 2026). A longer schedule or a copy with no end date makes this untrue.
 */
export const BACKUPS_GONE_DAYS = 30;

/** Today's version, or `v`, has started for members who joined before it. */
export const policyStarted = (today = new Date().toISOString().slice(0, 10), v: { starts: string } = POLICY): boolean => today >= v.starts;

/** The middle of a day in UTC, when what starts that day starts for a member: it is that day already in every state of the US. */
export const startsAt = (day: string): number => Date.parse(`${day}T12:00:00Z`);

/**
 * What version `least` first said holds for a member: they joined with it or a later one (`agreed`: State.grow.agreed[id].v), or its own
 * notice is over. `least`'s own day counts, never a later version's, so a new version stops nothing.
 */
export const inForceFor = (least: string, agreed: string | undefined, nowMs = Date.now()): boolean => {
  const own = [POLICY_112, POLICY_113, POLICY_114, POLICY_115, POLICY_116, POLICY_117, POLICY].find((v) => atLeast(v.version, least));
  return !!own && (atLeast(agreed, least) || nowMs >= startsAt(own.starts));
};

/** Terms 1.7 and its two days, Privacy 1.15's: /terms?v=1.7. */
export const TERMS_17 = { version: "1.7", released: POLICY_115.released, starts: POLICY_115.starts } as const;
/**
 * The Terms of Service. 1.8 came out with Privacy 1.17 and keeps its days: the page called Visitors, and Visitors+ (app/terms/Terms.tsx). 1.7 says what Free gets in Slack (app/terms/Terms.tsx FREE_SLACK_TERMS), released and started with Privacy 1.15.
 * 1.6 (January 1, 2027): what a member shares or publishes of a case study is theirs to answer for, and how a new version is posted.
 */
export const TERMS = { version: "1.8", released: POLICY_117.released as string, starts: POLICY_117.starts as string } as const;
/** How Settings says a new version, in one line: the day it starts until that day, then the day it was updated. Both documents promise it. */
export const versionLine = (v: { version: string; released: string; starts: string }, today = new Date().toISOString().slice(0, 10)): string =>
  today < v.starts ? `Version ${v.version} starts ${dayWords(v.starts)}.` : `Updated ${dayWords(v.released)}.`;

/** Version `v` is `least` or a later one. "1.10" comes after "1.9". */
export function atLeast(v: string | undefined, least: string): boolean {
  if (!/^\d+\.\d+$/.test(v ?? "")) return false;
  const [a, b] = [v!, least].map((x) => x.split(".").map(Number));
  return a[0] !== b[0] ? a[0] > b[0] : a[1] >= b[1];
}

/** "December 23", and with its year for a page. */
export const dayWords = (day: string, year = false) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", ...(year ? { year: "numeric" } : {}) });
