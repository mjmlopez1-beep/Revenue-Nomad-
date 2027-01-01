/**
 * Every limit in Merlin, at its edge (QA upgrade C, owner-approved Dec 2026).
 *
 *   npx tsx scripts/test-limits.mts      exits 1 on any failure
 *
 * Three parts, in process on a made-up seed in a temporary folder (nothing leaves the machine, billing live
 * against no Stripe at all: fetch is replaced), with the clock moved where a limit is about time:
 *
 *  1. The inventory. TESTED lists each member-facing limit with its value, where it lives (file:line, read from
 *     the source now, so it never goes stale) and its window (a UTC day, a rolling 24 hours, a month...).
 *     REGISTERED lists every other *_MAX, *_CAP, *_LIMIT(S), *_DAILY, *_PER_DAY and *_PER_WINDOW constant in lib/
 *     with a one-line note: storage bounds, input lengths, outside services. Both print as a table.
 *  2. The guard. Every such constant in lib/ must be in TESTED or REGISTERED, and every entry must still be in its
 *     file. A new limit fails this suite until someone adds it here: give it a boundary test in TESTED when a
 *     member can reach it, or a line in REGISTERED when they can't.
 *  3. The boundary checks. For each TESTED limit: just below it, at it, and just past it; the words the member
 *     reads at the moment it applies (CLAUDE.md: explain a limit when it applies, never stop silently); and the
 *     reset (the next UTC day just after midnight, 24 hours later, the 1st of the month, 10 minutes later).
 *
 * To add a limit: put a row in TESTED with a `run` that drives it through lib/table.ts perform (or the pure function
 * that owns it), using `edge(...)` for the below/at/above checks, and `at(...)` to move the clock.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const ROOT = path.join(import.meta.dirname, "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${(typeof detail === "string" ? detail : JSON.stringify(detail) ?? "undefined").slice(0, 600)}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

/* =====================================================================================
 * 1. The inventory
 * ===================================================================================== */

type Window = "utc-day" | "rolling-minute" | "rolling-24h" | "rolling-10min" | "utc-month" | "trial" | "per-fact" | "per-pick" | "per-search" | "per-member" | "days";
interface Tested {
  /** What the limit is, in a few words. */
  name: string;
  /** The constant that holds it, and its file. */
  symbol: string;
  file: string;
  window: Window;
  /** The value this suite expects: a change to the constant is a product decision, so it fails here until this is updated too. */
  value: number;
}

/** Member-facing limits, each with a boundary test below (by symbol). */
const TESTED: Tested[] = [
  { name: "Starter credits", symbol: "STARTER_CREDITS", file: "lib/table.ts", window: "per-member", value: 25 },
  { name: "A company unlock costs", symbol: "COMPANY_PRICE", file: "lib/tableFields.ts", window: "per-fact", value: 3 },
  { name: "Credits earned a day", symbol: "EARN_CAP", file: "lib/tableFields.ts", window: "rolling-24h", value: 25 },
  { name: "Pick-list answers that earn a day", symbol: "SELL_EARN_MAX", file: "lib/table.ts", window: "rolling-24h", value: 5 },
  { name: "Pick-list answers saved a day", symbol: "SELL_SAVE_MAX", file: "lib/table.ts", window: "rolling-24h", value: 20 },
  { name: "Trial companies opened a day", symbol: "TRIAL_OPENS_DAILY", file: "lib/tableFields.ts", window: "utc-day", value: 40 },
  { name: "Companies with nothing on file opened a day", symbol: "EMPTY_OPENS_DAILY", file: "lib/tableFields.ts", window: "utc-day", value: 40 },
  { name: "Fact fixes a day", symbol: "FIX_DAILY_MAX", file: "lib/tableFields.ts", window: "utc-day", value: 5 },
  { name: "find_company new companies a day (Free)", symbol: "REVEAL_DAILY_FREE", file: "lib/tableFields.ts", window: "rolling-24h", value: 25 },
  { name: "find_company new companies a day (Pro, trial)", symbol: "REVEAL_DAILY_PRO", file: "lib/tableFields.ts", window: "rolling-24h", value: 100 },
  { name: "find_company lookups with no match a day", symbol: "FIND_MISS_DAILY", file: "lib/table.ts", window: "rolling-24h", value: 50 },
  { name: "Letters before a search runs", symbol: "FIND_MIN", file: "lib/peersCore.ts", window: "per-search", value: 2 },
  { name: "Team up search: people shown", symbol: "FIND_MAX", file: "lib/peersCore.ts", window: "per-search", value: 20 },
  { name: "Team up search: searches per 10 minutes", symbol: "FIND_PER_WINDOW", file: "lib/peers.ts", window: "rolling-10min", value: 80 },
  { name: "Email finder lookups a day", symbol: "FINDS_DAILY", file: "lib/table.ts", window: "utc-day", value: 25 },
  { name: "Messages to pods a day, all pods together", symbol: "TALK_DAILY", file: "lib/pods/core.ts", window: "utc-day", value: 300 },
  { name: "Messages to pods a minute", symbol: "TALK_MINUTE_MAX", file: "lib/pods/core.ts", window: "rolling-minute", value: 30 },
  { name: "Paid confirmers of a new fact", symbol: "CONFIRM_PAID_FIRST", file: "lib/table.ts", window: "per-fact", value: 3 },
  { name: "A verified fact opens to confirm again after (months)", symbol: "RECONFIRM_MONTHS", file: "lib/table.ts", window: "days", value: 12 },
  { name: "A wrong confirmed fact's credit is taken back within (days)", symbol: "CONFIRM_CLAWBACK_DAYS", file: "lib/confirmWords.ts", window: "days", value: 90 },
  { name: "Proposals a month on Close", symbol: "CLOSE_PROPOSALS", file: "lib/billing/rules.ts", window: "utc-month", value: 15 },
  { name: "Proposals in the trial", symbol: "TRIAL_PROPOSALS", file: "lib/billing/rules.ts", window: "trial", value: 3 },
  { name: "Functions picked: hired before you", symbol: "BEFORE_MAX", file: "lib/tableTypes.ts", window: "per-pick", value: 3 },
  { name: "Industries picked: sells to", symbol: "SELLS_TO_MAX", file: "lib/tableFields.ts", window: "per-pick", value: 3 },
  { name: "Cases picked as proof", symbol: "PROOF_MAX", file: "lib/evidenceWire.ts", window: "per-pick", value: 2 },
  { name: "LinkedIn file reminder after (ms)", symbol: "LINKEDIN_WAIT_MS", file: "app/post/journey.ts", window: "days", value: 24 * 3_600_000 },
];

/**
 * Every other limit-named constant in lib/: [symbol, file, what it bounds]. These are storage bounds (lists kept
 * short), input lengths, outside services' pages and bytes, or limits a member can't reach in normal use. One
 * whose member-facing words matter belongs in TESTED instead.
 */
const REGISTERED: [string, string, string][] = [
  ["KEEP_MAX", "lib/once.ts", "Short answers kept for one member's taps, so a tap sent twice runs once (RN_ONCE). Storage bound: the oldest goes, never a stop a member meets."],
  ["NOTES_MAX", "lib/pulse/read.ts", "Characters of one call's notes read for the weekly pulse (RN_PULSE). Service bound, for what a read may cost: real notes are shorter."],
  ["BARE_MAX", "lib/pulse/read.ts", "Characters read of a call that has no notes, for the weekly pulse. Service bound, for what a read may cost."],
  ["WEEK_MAX", "lib/pulse/read.ts", "Characters of one client's whole week read at once. Service bound, for what a read may cost."],
  ["WIDE_DAY_CAP", "lib/scan/wideStore.ts", "Firecrawl credits the wider job search spends in a UTC day. Service bound: the rest waits for the next day, never a stop a member meets (checked at its edge in test-jobs-wide)."],
  ["WIDE_MONTH_CAP", "lib/scan/wideStore.ts", "The same for a calendar month."],
  ["WIDE_FIRST_CAP", "lib/scan/wideStore.ts", "The same for the wider job search's first run, which looks back 60 days."],
  ["UNLOCK_UNDOS_DAILY", "lib/table.ts", "Unlocks one member can take back in a UTC day; past it no Undo is offered, and one offered before says \"You've used today's undos, so this one stays yours.\" (checked at its edge in test-undo-unlock)."],
  ["FIRST_POOL_MAX", "lib/firstPicks.ts", "Companies set-up's last screen can go through, three at a time. Home and Crystal Ball list the rest."],
  ["NAMED_MAX", "lib/google/types.ts", "Contacts kept by name alone (no title) from Google, for \"Is this your contact?\". Storage bound: only names that match one seat holder are kept."],
  ["SMALL_MAX", "lib/paths/evidence.ts", "People at a company small enough that two who overlapped there would have met. A rule about evidence, checked at its edge in test-ties."],
  ["SAME_MAX", "lib/paths/types.ts", "Answers to \"Is this your contact?\" kept for one member. Storage bound, the newest kept."],
  ["BLOCK_MAX", "lib/viewGzip.ts", "Records in one compressed block of the table (GET /api/table?compact=2). How the answer is cut for compressing only: every record is sent, never a stop a member meets."],
  ["HIRE_ROWS_MAX", "lib/hiringNow.ts", "Rows one Hiring now read may carry (GET /api/hiring n=). The page reads 50 at a time with Show more; a page drawn again after a change asks for what it had, up to this, and reads on from there. Service bound, never a stop for the member (checked in test-hiring-paged)."],
  ["ANSWER_MAX", "lib/starter/provider.ts", "Bytes read of one answer from the data provider. Memory bound: a real one is a few thousand, and a longer one counts as no answer (checked in test-starter)."],
  ["CAREER_MAX", "lib/read/careers.ts", "Full-time roles kept per company from its career feed (the read). Storage bound, the newest kept."],
  ["POD_MAX", "lib/pods/core.ts", "People in one pod (owner spec, 2026-12-14): the invite and the link say \"A pod holds up to 8 people\" when it applies (checked at its edge in test-pods)."],
  ["REACH_MAX", "lib/pods/core.ts", "People Our reach lists at once (owner spec); a search narrows it (checked in test-pods)."],
  ["NAME_MAX", "lib/pods/core.ts", "Characters a pod's name keeps; the field stops typing there (maxLength)."],
  ["NOTE_MAX", "lib/pods/core.ts", "Characters a note to the pod keeps (what a client needs, a board card); the field stops typing there."],
  ["STEP_MAX", "lib/pods/core.ts", "Characters one plan step keeps; the field stops typing there."],
  ["RATE_MAX", "lib/pods/core.ts", "The most dollars a member's own private rate on a pitch takes; over it the answer says to type a number of dollars (checked at its edge in test-pods)."],
  ["STEPS_MAX", "lib/pods/core.ts", "Steps one plan holds; past it the member reads \"A plan holds up to 20 steps.\""],
  ["CARDS_MAX", "lib/pods/core.ts", "Cards one pod's board holds (a storage bound); past it the member reads \"The board holds up to 200 cards. Clear a few first.\""],
  ["TALK_MAX", "lib/pods/core.ts", "Characters one message in a pod's thread keeps, as a message anywhere in Messages (the composer counts to 2,000)."],
  ["TALK_BYTES_MAX", "lib/pods/core.ts", "Bytes of messages one pod keeps, beside TALK_KEEP's 5,000 messages. Storage bound, the newest kept; the pod is told near it (checked below)."],
  ["MAX_PIXELS", "lib/picture.ts", "Pixels a headshot may have before it is refused undecoded (a guard against decompression bombs); the member sees the can't-be-read words."],
  ["CLEANED_MAX", "lib/personName.ts", "Spellings of a name whose reading is kept in memory; past it the kept ones are dropped and read again (checked in test-slow)."],
  ["MAP_COS_MAX", "lib/growCore.ts", "Companies Your map lists (the strongest first); every company with a warm path is still counted (rel20)."],
  ["STRONG_MAX", "lib/growCore.ts", "Strongest warm paths My Network shows (owner, 2026-12-11); See all opens every one on Warm Paths."],
  ["NUDGE_MAX", "lib/growCore.ts", "Invite <First> to make this path stronger nudges one map carries; each send keeps ONE_DAILY and CAP_MAX (checked in test-warmpaths)."],
  ["SIGHT_LINKS_MAX", "lib/paths/layers.ts", "Connections whose line of sight one member's warm paths read, longest connected first (checked in test-warmpaths)."],
  ["FIRST_RADAR_MAX", "lib/firstPage.ts", "The most Crystal Ball rows the first answer carries; a longer list is read the usual way (checked in test-loading)."],
  ["TARGETS_ROWS_MAX", "lib/targetsPage.ts", "The most Companies rows one paged read sends (a list drawn again after a change asks for what it had); checked in test-paging."],
  ["CAP_MAX", "lib/growCore.ts", "Merlin's own emails one member or address gets in any 7 days (checked in test-peergrow)."],
  ["ONE_DAILY", "lib/growCore.ts", "Invites one member can send from the single invite in any 24 hours (checked in test-peergrow)."],
  ["MANY_DAILY", "lib/growCore.ts", "Invites one member can send from Invite the fractionals you know in any 24 hours (checked in test-peergrow)."],
  ["TITLE_LIKE_MAX", "lib/memberName.ts", "The longest headline read as a member's own title on a proposal (checked in test-quickwins)."],
  ["PAGE_CAP", "lib/ownsites/types.ts", "Pages read on a site, the homepage included."],
  ["PAST_JOBS_MAX", "lib/past/types.ts", "Open jobs the dated history follows at one company, leaders' and part-time ones first (test-past)."],
  ["PAST_FACTS_MAX", "lib/past/types.ts", "Dated facts kept at one company, the longest gone let go first (test-past)."],
  ["PAST_MENU_MAX", "lib/past/types.ts", "Items read from one homepage's menu."],
  ["PAST_DISK_MAX_MB", "lib/past/types.ts", "MB the whole dated history may take on the volume; past it nothing new is written (test-past)."],
  ["SHORT_LIST_MAX", "lib/picks/engine.ts", "A member's list shorter than this is filled up to it with companies where one thing happened (test-pick-order)."],
  ["PICKS_WAYS_MAX", "lib/picks/engine.ts", "Companies one member's own network is asked about for Merlin's picks, the best first."],
  ["NEAR_MEMBERS_MAX", "lib/picks/near.ts", "Members whose picks set the night's reading order, the ones seen last first (test-picks)."],
  ["NEAR_EACH_MAX", "lib/picks/near.ts", "Companies one member puts first for one kind of read a night."],
  ["PAST_LIST_MAX", "lib/past/lists.ts", "Companies one of Monday's frozen lists names, the best first."],
  ["NEWS_DAILY", "lib/news/types.ts", "Companies whose own news page is read a day."],
  ["NEWS_OPEN_MAX", "lib/news/types.ts", "Releases opened at one company on one read (test-news)."],
  ["NEWS_DRY_MAX", "lib/news/types.ts", "Companies a dry run reads in all, then it stops by itself (test-news)."],
  ["NEWS_PASSED_MAX", "lib/news/types.ts", "Headlines passed over at one company that the dry run's list keeps."],
  ["FULL_MAX", "lib/starter/types.ts", "The most one admin's full starter emails run may take (companies, fractionals, credits); admins only (checked in test-starter)."],
  ["NIGHT_MAX", "lib/starter/types.ts", "Firecrawl credits the nightly email search spends in a UTC day (owner, Dec 29, 2026); server only (checked at its edge in test-nightly-emails)."],
  ["NIGHT_MONTH_MAX", "lib/starter/types.ts", "The same for a calendar month."],
  ["NIGHT_PEOPLE_MAX", "lib/starter/types.ts", "Companies, and people of each kind of fractional, one night looks at; the rest wait for the next night. Server only."],
  ["MAX_ERRORS_IN_A_ROW", "lib/starter/run.ts", "Provider errors in a row that stop a starter emails run; server only."],
  ["SHOWN_MEMBERS_MAX", "lib/steps/store.ts", "Members whose shown picks are remembered in memory, to count what came of one; past it the oldest is forgotten."],
  ["SHOWN_PICKS_MAX", "lib/steps/store.ts", "Picks remembered as shown to one member."],
  ["STEPS_WAITING_MAX", "lib/steps/store.ts", "Steps waiting to be written; past it they are dropped and counted, so a silent Postgres never fills memory (checked in test-steps)."],
  ["STEP_BATCH_MAX", "lib/steps/spec.ts", "Steps a page sends in one go; the page sends more in the next (app/post/recorder.ts)."],
  ["STEPS_KEEP_DAYS", "lib/steps/store.ts", "Days a step is kept before it is a weekly total: the privacy page's 180 (checked in test-steps)."],
  ["STEPS_WEEKS_MONTHS", "lib/steps/store.ts", "Months a weekly total is kept: the privacy page's 25 (checked in test-steps)."],
  ["SHOWN_MAX", "lib/visitors/core.ts", "Members one company that looked is shown to, whoever they are; past it nobody else hears of it (checked at its edge in test-visitors)."],
  ["READER_DAILY", "lib/visitors/core.ts", "Different people a company may look at in a day before that day is left out of the pool; server only (test-visitors)."],
  ["ADDRESS_PEOPLE_DAILY", "lib/visitors/core.ts", "Different people one address may count for in a day; server only (test-visitors)."],
  ["NETWORK_ASKS_DAILY", "lib/visitors/store.ts", "Paid questions of whose an address is, for one network in a day, for a member on Free (a fifth of their day's elsewhere, memberLimits); past it only the free source is asked (checked at its edge in test-visitors)."],
  ["NAMES_MONTH_MAX", "lib/visitors/core.ts", "Companies Who's looking names for one member in a calendar month, by plan: past it one is described, and the page says when the next names come (checked at its edge in test-visitors)."],
  ["FREE_CREDITS_MONTH_MAX", "lib/visitors/core.ts", "Firecrawl credits visits to one member's places may use in a calendar month on Free: past it only the free source is asked (checked at its edges in test-visitors)."],
  ["NAME_CREDITS_MAX", "lib/visitors/core.ts", "The same with names, for each name a member has in a month, and a fifth of the month's in a day (memberLimits; checked at its edges in test-visitors)."],
  ["FREE_CREDITS_DAILY", "lib/visitors/store.ts", "The same in one day on Free; server only (test-visitors)."],
  ["SITES_MAX", "lib/visitors/core.ts", "Websites one member may add (RN_VISITORS_SITES); the answer says it (app/api/visitors/mine, checked in test-visitors)."],
  ["BODY_MAX", "lib/visitors/core.ts", "Bytes a website may send for one view; server only (test-visitors)."],
  ["LOOKUPS_DAILY", "lib/visitors/store.ts", "Free lookups in one day, everyone together; server only (test-visitors)."],
  ["CREDITS_DAILY", "lib/visitors/store.ts", "Firecrawl credits Who's looking may use in one day for members' visits, all in, everyone together; server only (checked at its edge in test-visitors)."],
  ["CREDITS_MONTH_MAX", "lib/visitors/store.ts", "The same in one month: 10,000 credits; server only (test-visitors)."],
  ["SELF_CREDITS_DAILY", "lib/visitors/store.ts", "Firecrawl credits Merlin's own pages may use in a day, beside members' CREDITS_DAILY and never out of it; server only (test-visitors)."],
  ["SELF_CREDITS_MONTH_MAX", "lib/visitors/store.ts", "The same in one month: 200 credits beside members' 10,000, so 10,200 is the most a month can cost; server only (test-visitors)."],
  ["NETWORKS_MEMBER_DAILY", "lib/visitors/store.ts", "Networks whose kind is asked in a day for one member on Free (half of their day's credits elsewhere, memberLimits); server only (test-visitors)."],
  ["SELF_NETWORKS_DAILY", "lib/visitors/store.ts", "Networks new to Merlin that its own pages may ask about in a day, beside members' own; server only (test-visitors)."],
  ["SELF_NETWORKS_MONTH_MAX", "lib/visitors/store.ts", "The same in one month: 25; server only (test-visitors)."],
  ["LOOK_ALERTS_DAILY", "lib/visitors/tick.ts", "Slack posts about companies looking that one member gets in a day; server only (test-visitors)."],
  ["BLOCK_LOOKUPS_DAILY", "lib/visitors/store.ts", "Free lookups one block of addresses may use in a day, so one line can't use up everyone's; server only (checked at its edge in test-visitors)."],
  ["SITE_LOOKUPS_DAILY", "lib/visitors/store.ts", "Free lookups one member's website may use in a day, or 5 for each name a month where that is more; server only (test-visitors)."],
  ["LOOKUPS_WAITING_MAX", "lib/visitors/store.ts", "Lookups under way at once; a visit past it is dropped; server only (test-visitors)."],
  ["ROWS_DAILY", "lib/visitors/store.ts", "Totals kept for one day, everyone together; server only (test-visitors)."],
  ["PAGES_MAX", "lib/visitors/store.ts", "Revenue Nomad profiles Merlin knows; server only (test-visitors)."],
  ["KNOWN_MAX", "lib/visitors/store.ts", "Hashes held in memory; server only (test-visitors)."],
  ["PENDING_MAX", "lib/visitors/store.ts", "Totals waiting to be written; server only (test-visitors)."],
  ["CLAIM_DAILY_MAX", "lib/claimMail.ts", "The most Claim your seat pilot emails in one UTC day; admins only, the card says \"How many (up to N today)\" (checked at its edge in test-claim-mail)."],
  ["SEARCH_LIMIT", "lib/starter/provider.ts", "Results asked for in one web search of a starter emails run (the search-first path); admins only, server only (checked in test-starter)."],
  ["CLAY_PER_DAY", "lib/clay/types.ts", "Clay lookups a member can run a day (checked in test-clay)."],
  ["VOICE_PHRASES_MAX", "lib/voice.ts", "The most stock phrases kept, and the most characters in one."],
  ["MAX_AGE_DAYS", "lib/externalSteps.ts", "Days before an outside app's steps must be re-checked (checked in test-external-steps)."],
  ["FOUNDING_MAX", "lib/keepsakes/catalog.ts", "Members who get the Founding member lantern, the first by account creation (checked in test-keepsakes)."],
  ["YEARS_MAX", "lib/keepsakes/catalog.ts", "Years the Time on Merlin candle counts to; past five it stays Five years (checked in test-keepsakes)."],
  ["MAX_BYTES", "lib/keepsakes/reputation.ts", "Bytes read from one Revenue Nomad profile page; past it the read stops and the score is kept as it was."],
  ["MAX_FAILURES", "lib/notify/index.ts", "Slack delivery failures before a link is marked broken."],
  ["KNOWN_MAX", "lib/notify/knownView.ts", "Job changes Home lists."],
  ["FIRST_ONLY_MAX", "lib/growCandidates.ts", "People who may share a first name before an address with only that name suggests none of them (checked in test-invitenow)."],
  ["MAYBE_MAX", "lib/growCandidates.ts", "Addresses from the member's own contacts offered for one person in the invite window; they pick or type another."],
  ["STATES_MAX", "lib/notify/slackApp.ts", "Slack OAuth states kept in memory."],
  ["MAX_PASTE", "lib/icpPaste.ts", "Characters of a pasted Claude or ChatGPT answer set-up reads; the rest is cut (checked in test-icp-paste: a huge paste)."],
  ["CLAUDE_FRACTIONALS_MAX", "lib/google/types.ts", "Fractionals a member's own Claude or ChatGPT saves with save_my_network (relationship fractional); past it the oldest are dropped."],
  ["KEEP_MAX", "lib/readShare.ts", "Answers kept a few seconds for the same read (and KEEP_BYTES in all)."],
  ["SLACK_LIMITS", "lib/notify/format.ts", "Slack Block Kit's own limits."],
  ["DISPLAY_NAME_MAX", "lib/memberName.ts", "Characters in a member's display name."],
  ["SIGNER_NAME_MAX", "lib/signerName.ts", "Characters in a signer's typed name; a longer one is refused with the count, next to the field (checked in test-proposals3)."],
  ["NAME_CHANGES_MAX", "lib/memberName.ts", "Display name changes in NAME_CHANGE_DAYS (refused in words, test-names)."],
  ["STRIPS_MAX", "lib/ui2.ts", "Rows a strip shows."],
  ["DEAL_MOVES_MAX", "lib/dealMoves.ts", "Deal moves Home shows."],
  ["LATE_MOVES_MAX", "lib/dealMoves.ts", "Late deals Home's late card names; the rest read and N more, all on Pipeline."],
  ["PERSON_DRAFT_LIMITS", "lib/personDrafts.ts", "Drafts kept, characters in a subject and a note."],
  ["PASS_DAILY", "lib/peersCore.ts", "Leads passed a day (refused in words, test-peers)."],
  ["WHY_MAX", "lib/peersCore.ts", "Characters in a referred lead's one-line reason (cut, test-f4)."],
  ["SHARE_DAILY", "lib/table.ts", "New share links a member makes a day (refused in words, test-grow)."],
  ["NOTE_MAX", "lib/peersCore.ts", "Characters in a peer note."],
  ["DRAFT_MAX", "lib/peersCore.ts", "Characters in a peer draft."],
  ["POST_MAX", "lib/peersCore.ts", "Characters in a circle post."],
  ["TEAM_DAILY", "lib/peersCore.ts", "Team-up asks a day (refused in words, test-peers)."],
  ["CIRCLE_MAX", "lib/peersCore.ts", "Members in a circle."],
  ["CIRCLE_POSTS_DAILY", "lib/peersCore.ts", "Circle posts a day (refused in words, test-peers)."],
  ["SECTION_MAX", "lib/peersCore.ts", "Rows a peers section shows."],
  ["INVITE_DAILY", "lib/peersCore.ts", "Invites recorded a day (refused in words, test-peers)."],
  ["CONNECT_MAX", "lib/connectCore.ts", "Connect sends from one member to one person, ever (explained in words: \"You've sent 3, and that's the limit for one person.\", test-connect)."],
  ["UNLOCK_QUOTE_MAX", "lib/unlockBatch.ts", "Items one bulk quote reads."],
  ["TIES_MAX", "lib/dayList.ts", "Home's Your Fractional Network: targets whose fractionals are looked for, the latest first."],
  ["WAYS_MAX", "lib/dayList.ts", "Home: targets whose best way in is worked out, the three shown and three behind them; past it, See all N targets opens the pipeline (checked in test-home-loop)."],
  ["MOVES_MAX", "lib/moves.ts", "Today's moves shown."],
  ["MAX_PAGES", "lib/websites/find.ts", "Pages read finding a website."],
  ["MAX_CANDIDATES", "lib/websites/candidates.ts", "Website candidates tried."],
  ["RUN_LIMIT", "lib/websites/types.ts", "Companies a website run checks."],
  ["INBOX_MAX", "lib/inbox.ts", "Inbox items kept a member."],
  ["TRANSCRIPT_MAX", "lib/calls/types.ts", "Characters of a call transcript kept."],
  ["CLAUDE_URL_MAX", "lib/calls/types.ts", "Characters in a prompt link."],
  ["CARD_LINE_MAX", "lib/table.ts", "Characters in a card line."],
  ["CARD_CITY_MAX", "lib/table.ts", "Characters in a card city."],
  ["UNLOCK_DAILY_MAX", "lib/table.ts", "Unlocks in a rolling 24 hours (stops scraping; refused in words)."],
  ["NEW_MEMBER_UNLOCK_MAX", "lib/table.ts", "Unlocks in an account's first 24 hours (refused in words)."],
  ["REPORT_DAILY_MAX", "lib/table.ts", "Reports in a rolling 24 hours (refused in words)."],
  ["FILL_DAILY_MAX", "lib/table.ts", "Facts added in a rolling 24 hours, a flood backstop (refused in words)."],
  ["FIND_MISS_CAP", "lib/table.ts", "The words for FIND_MISS_DAILY (tested with it)."],
  ["SEAT_CLAIM_DAILY_MAX", "lib/table.ts", "Seat claims in a rolling 24 hours (refused in words)."],
  ["CLAIM_PREVIEW_DAILY_MAX", "lib/table.ts", "Claim previews in a rolling 24 hours."],
  ["NOBODY_PATCH_MAX", "lib/table.ts", "Rows in a signed-out patch."],
  ["ABOUT_MAX", "lib/table.ts", "Characters of a company's About."],
  ["PATCH_MAX", "lib/table.ts", "Rows in a view patch."],
  ["CONFIRM_QUEUE_MAX", "lib/table.ts", "Facts the Confirm queue offers at once."],
  ["SIGNAL_DAILY_MAX", "lib/table.ts", "Pilot signals counted a member a day."],
  ["LOCKED_VIEWS_DAILY_MAX", "lib/table.ts", "Locked views counted a member a day."],
  ["BENCH_UNATTACHED_MAX", "lib/table.ts", "Benchmark-only rates a member keeps."],
  ["BENCH_DAILY_MAX", "lib/table.ts", "Benchmark rates shared a day (refused in words)."],
  ["FORGET_MAX", "lib/table.ts", "Records forgotten in one pass."],
  ["CO_MATCH_MAX", "lib/table.ts", "Companies on file one company-field lookup suggests (test-featfix)."],
  ["PARTNER_MEMBERS_MAX", "lib/table.ts", "Members a partner page lists."],
  ["SALES_HIST_MAX", "lib/table.ts", "Sales history points kept."],
  ["LIVE_MAX", "lib/signin.ts", "Live sign-in links a member has at once."],
  ["MESSAGE_LIVE_MAX", "lib/signin.ts", "Live message links at once."],
  ["EMAIL_LIVE_MAX", "lib/signin.ts", "Live email links at once."],
  ["PRO_OPENS_DAILY", "lib/tableFields.ts", "The old name of TRIAL_OPENS_DAILY (tested with it)."],
  ["REFERRAL_LIMIT", "lib/tableFields.ts", "Invitees an inviter is paid for in 30 days (test-invites)."],
  ["TITLE_MAX", "lib/tableFields.ts", "Characters in a title."],
  ["COMPANY_NAME_MAX", "lib/tableFields.ts", "Characters in a company name."],
  ["PIPELINE_LIMITS", "lib/pipeline.ts", "Deals, notes, log lines and calls kept, and characters in a note, a reminder and a name."],
  ["DEAL_PEOPLE_MAX", "lib/pipeline.ts", "People on one deal (said in words at the last one and refused in words, test-pipe2)."],
  ["DEAL_MONTHS_MAX", "lib/pipeline.ts", "Months a proposal runs at most; longer is Ongoing (refused in words, test-pipe2)."],
  ["MORE_LIMITS", "lib/dealMore.ts", "The most hours, days, notice, payments, months, dollars and letters in a proposal's More terms (each refused in words, test-deal-shapes)."],
  ["DEAL_VALUE_MAX", "lib/pipeline.ts", "A deal's highest value (refused in words, test-pipeline2)."],
  ["PITCH_MAX", "lib/pipeline.ts", "Characters in a deal's pitch."],
  ["MONEY_LIMITS", "lib/moneyWords.ts", "Clients, agreements (for one client, and in all) and price changes kept in Money, and the most letters, dollars, hours, months and days of notice (each refused in words, test-money-store)."],
  ["CYCLES_MAX", "lib/money.ts", "Billing cycles worked out for one agreement: more than thirty years of months."],
  ["PIPELINE_ADD_MAX", "lib/pipeline.ts", "Companies one Add to pipeline takes (said in words)."],
  ["MAX_FILES", "lib/storage.ts", "Files a storage report counts."],
  ["LIST_PAGES_MAX", "lib/backup.ts", "Bucket listing pages (1,000 keys each) the daily backup prune reads at most (a bound: backups/ holds about 30 state copies)."],
  ["INTRO_PLANS_MAX", "lib/paths/index.ts", "Intro plans kept."],
  ["KNOWN_MAX", "lib/paths/index.ts", "People known kept a member."],
  ["INTRO_TARGETS_MAX", "lib/paths/intro.ts", "Targets one intro ask names."],
  ["INTRO_NOTE_MAX", "lib/paths/intro.ts", "Notes an intro ask carries."],
  ["PLAN_LIMITS", "lib/paths/plan.ts", "Way-in plans, log lines and hops kept."],
  ["SUGGEST_MAX", "lib/paths/suggest.ts", "People suggested at once."],
  ["SUGGEST_ADD_MAX", "lib/paths/suggest.ts", "Suggestions one tap adds."],
  ["SUGGEST_KEEP_MAX", "lib/paths/suggest.ts", "Suggestions remembered as added."],
  ["ROWS_MAX", "lib/paths/types.ts", "Rows read from a contacts file (said in words)."],
  ["IMPORTS_DAILY", "lib/paths/types.ts", "Contacts files a day (refused in words, test-paths)."],
  ["AWAY_MAX", "lib/paths/types.ts", "People marked away kept."],
  ["TARGETS_MAX", "lib/paths/types.ts", "Targets a path view reads."],
  ["COMPANY_PATHS_MAX", "lib/paths/types.ts", "Paths shown a company."],
  ["LOCKED_AT_MAX", "lib/paths/types.ts", "Locked companies a path view names."],
  ["ROUTES_MAX", "lib/paths/types.ts", "Routes shown a person."],
  ["GETIN_MAX", "lib/paths/types.ts", "Ways in listed."],
  ["WARM_MAP_MAX", "lib/paths/ways.ts", "Companies on the warm map."],
  ["WARM_MAX", "lib/paths/ways.ts", "Warm paths kept."],
  ["PAGES_MAX", "lib/google/api.ts", "Pages read from a Google list."],
  ["CALENDARS_MAX", "lib/google/api.ts", "Calendars read."],
  ["GMAIL_MAX", "lib/google/api.ts", "Gmail headers read a sync."],
  ["MAX_ATTENDEES", "lib/google/compute.ts", "Attendees before an event counts as a broadcast."],
  ["MAX_RECIPIENTS", "lib/google/compute.ts", "Recipients before a mail counts as a broadcast."],
  ["PEOPLE_MAX", "lib/google/types.ts", "People kept a company."],
  ["LOOSE_MAX", "lib/google/types.ts", "Unmatched people kept."],
  ["NOT_REL_MAX", "lib/google/types.ts", "'Not a relationship' marks kept."],
  ["CLAUDE_SAVES_DAILY", "lib/google/types.ts", "Saves from the member's assistant a day (refused in words)."],
  ["CLAUDE_ENTRIES_MAX", "lib/google/types.ts", "Entries one save takes."],
  ["WAITING_MAX", "lib/google/types.ts", "People a member's own Claude found that wait for their Keep."],
  ["CLAUDE_NEW_DAILY", "lib/google/types.ts", "New entries a day from the member's assistant."],
  ["NOT_SEATS_MAX", "lib/google/types.ts", "'Not a seat' marks kept."],
  ["DRAFT_CLIENTS_MAX", "lib/setupDraft.ts", "Clients in a set-up draft."],
  // Clients from their SOW (RN_MONEY_SOW): each one is walked in scripts/test-money-sow.mts, with the words the member reads.
  ["SOW_READS_MAX", "lib/moneySow/reads.ts", "SOWs Anthropic reads for one member a month. Past it Merlin's own rules read the file, and say so."],
  ["SOW_SITE_READS_MAX", "lib/moneySow/reads.ts", "The same for everyone together: a cap on the cost."],
  ["SOW_PAGES_MAX", "lib/moneySow/text.ts", "Pages of one file (\"This file is over 60 pages. Upload the SOW on its own.\")."],
  ["SOW_LETTERS_MAX", "lib/moneySow/text.ts", "Letters of one file, about 60 full pages: the same words."],
  ["SOW_DRAFTS_MAX", "lib/moneySow/draft.ts", "Clients waiting to be checked (\"You have 60 clients waiting to be checked. Check a few, then add more.\")."],
  ["APP_CLIENTS_MAX", "lib/moneySow/sent.ts", "Clients in one add_my_clients call from the member's Claude or ChatGPT."],
  ["SOURCE_MAX", "lib/moneyTold.ts", "Letters kept of where an amount for Earned comes from (\"Invoice 1042\"). Cut there; the amount is kept."],
  ["HEARD_MAX", "lib/moneyHeard.ts", "Amounts for Earned from Claude or ChatGPT waiting to be checked. The app is told to send the rest once some are checked."],
  ["TOLD_MAX", "lib/moneyTold.ts", "Clients in one draft_my_clients call from the member's Claude or ChatGPT (scripts/test-money-build.mts). The app is told to send the rest in the next call."],
  ["DRAFT_VALUES_MAX", "lib/setupDraft.ts", "Values a set-up draft field takes."],
  ["MAX_TEXT", "lib/linkedin/read.ts", "Characters read from a LinkedIn file."],
  ["MAX_SMALL", "lib/linkedin/read.ts", "Characters in a small LinkedIn field."],
  ["LIX_LIMITS", "lib/linkedin/types.ts", "Rows and bytes of a LinkedIn export."],
  ["V2_LIMITS", "lib/workflows/graph.ts", "Steps and edges in a workflow."],
  ["SIMPLE_NEEDS_CAP", "lib/workflows/v2.ts", "The words asking for a workflow's credit limit."],
  ["WF_LIMITS", "lib/workflows/types.ts", "Workflows, runs and drafts kept (runsPerDay said in words)."],
  ["WF_CAP_MAX", "lib/workflows/types.ts", "The highest monthly credit limit a workflow takes."],
  ["CONDITIONS_MAX", "lib/workflows/conditions.ts", "Conditions an If or Filter keeps (V2_LIMITS.conditions); Add a condition says Pick up to 6 at it (checked in test-wffix)."],
  ["CASES_MAX", "lib/workflows/conditions.ts", "Paths a Switch keeps besides Other (graph.ts casesOf); Add a path says Pick up to 6 at it (checked in test-wffix)."],
  ["MAX_WORDS", "lib/workflows/conditions.ts", "The words said at those two limits, the moment a member reaches them."],
  ["BEST_MAX", "lib/workflows/graph.ts", "Companies My best opportunities lists at most (5 by default); the rest of the Crystal Ball is still there."],
  ["NOTE_MAX", "lib/partners.ts", "Characters in a partner note."],
  ["TEST_MAX", "lib/testMembers.ts", "Test members an admin keeps."],
  ["SEARCH_MAX", "lib/adminClose.ts", "Members a Close an account search shows."],
  ["COMPANY_NOTE_LIMITS", "lib/companyNotes.ts", "Private company notes kept."],
  ["FRESH_MAX", "lib/signals/types.ts", "Days a signal counts as fresh, at most."],
  ["MIN_SIGNALS_MAX", "lib/signals/types.ts", "The highest 'at least N signals' filter."],
  ["ACTNOW_LIMITS", "lib/signals/types.ts", "Act now lists kept."],
  ["TODAY_MAX", "lib/today.ts", "Rows Today reads."],
  ["MOVES_LIVE_MAX", "lib/moves.ts", "New moves Pro and the trial get during the day, after the morning's 3 (checked in test-cb-today)."],
  ["FREE_LIST_MAX", "lib/radar/types.ts", "Companies Free's Crystal Ball lists, described; the page says \"Your top 10. Pro shows all N, named.\" (checked at its edge in test-cb-today)."],
  ["MAX_ACTIVE", "lib/viewQueue.ts", "Views built at once."],
  ["MAX_WAITING", "lib/viewQueue.ts", "Views waiting to be built."],
  ["CARD_MAX", "lib/evidenceWire.ts", "Evidence cards shown."],
  ["CLOSEST_MAX", "lib/evidenceWire.ts", "Cases compared for the closest."],
  ["MESSAGE_LIMITS", "lib/messages.ts", "New conversations and messages a day (refused in words, test-messages2)."],
  ["THREAD_PAGE_MAX", "lib/messages.ts", "Messages of one conversation in one answer (GET ?thread, checked in test-chat). The page asks again for the ones before."],
  ["LINES_EACH", "lib/chatLive.ts", "Tabs of one member that hear new messages at once (test-chat). The next tab keeps the slow check, so nothing is missed."],
  ["LINES_ALL", "lib/chatLive.ts", "Lines open together, all members. Past it a tab keeps the slow check."],
  ["ASK_MAX", "lib/agentAsk.ts", "Characters in a question to Merlin."],
  ["MAX_FUNCTIONS", "lib/digest.ts", "Functions the weekly email names."],
  ["MAX_CHECKS", "lib/scan/posting.ts", "Postings checked a run."],
  ["MAX_BYTES", "lib/scan/posting.ts", "Bytes read from a posting."],
  ["MAX_BYTES", "lib/scan/sources/ats.ts", "Bytes read from a job board."],
  ["MAX_ROLES", "lib/scan/collect.ts", "Roles a scan keeps."],
  ["MAX_BYTES", "lib/logo.ts", "Bytes of a logo."],
  ["CARD_PER_DAY", "lib/card/keys.ts", "Answers a day for one of Revenue Nomad's keys (429 with Retry-After, checked at its edge in test-rn-card). No member meets it."],
  ["QUEUE_MAX", "lib/logo.ts", "Logos waiting to be read."],
  ["MAX_ASPECT", "lib/logo.ts", "A logo's widest shape."],
  ["ANSWER_MAX", "lib/preview.ts", "Characters in a preview answer."],
  ["PRICING_LIMITS", "lib/proposals/pricing.ts", "Options, add-ons and characters in a proposal's pricing."],
  ["MAX_SUGGESTIONS", "lib/proposals/extract.ts", "Suggestions read from a call."],
  ["MAX_LINE", "lib/proposals/extract.ts", "Characters in a suggestion."],
  ["MAX_TRANSCRIPT", "lib/proposals/extract.ts", "Characters of a call read for a proposal."],
  ["MY_TEMPLATES_MAX", "lib/proposals/mine.ts", "A member's own templates (refused in words)."],
  ["MAX_SECTIONS", "lib/proposals/templateParse.ts", "Sections read from a template."],
  ["MAX_INSTRUCTION", "lib/proposals/change.ts", "Characters in a change request."],
  ["LIMITS", "lib/proposals/store.ts", "Proposals and their parts kept."],
  ["QUESTION_MAX", "lib/proposals/store.ts", "Characters in a signer's question."],
  ["LIB_MAX", "lib/proposals/p3/server.ts", "Blocks and templates in a proposal library."],
  ["MAX_ATTACHMENT_BYTES", "lib/email.ts", "Bytes attached to an email."],
  ["MAX_DOCS_PER_RUN", "lib/funding/run.ts", "Filings read a run."],
  ["MAX_DOCS_PER_GAP", "lib/funding/run.ts", "Filings read filling a gap."],
  ["MAX_EFTS_PAGES", "lib/funding/run.ts", "Search pages read a run."],
  ["MAX_BYTES", "lib/funding/sec.ts", "Bytes of a filing."],
  ["MAX_ZIP_BYTES", "lib/funding/sec.ts", "Bytes of a filings archive."],
  ["FUNDING_HISTORY_MAX", "lib/funding/types.ts", "Rounds kept a company."],
  ["MAX_PAGES", "lib/granola/index.ts", "Pages read from Granola."],
  ["CALLS_MAX", "lib/granola/types.ts", "Calls listed."],
  ["NOTES_READ_MAX", "lib/granola/types.ts", "Notes read."],
  ["OUT_MAX", "lib/radar/out.ts", "'Why not' marks kept."],
  ["DAY_ROWS_MAX", "lib/radar/index.ts", "Crystal Ball rows a day."],
  ["ANY_COMPANY_MAX", "lib/radar/index.ts", "Companies 'any company' lists."],
  ["OUT_HELD_MAX", "lib/radar/index.ts", "Held-out rows kept."],
  ["OUT_ICP_MAX", "lib/radar/index.ts", "Ideal-client rows held out."],
  ["FT_CAP", "lib/radar/match.ts", "A full-time signal's weight, at most."],
  ["UNKNOWN_CAP", "lib/radar/match.ts", "An unknown fact's weight, at most."],
  ["RADAR_DAY_MAX", "lib/radar/types.ts", "Crystal Ball deliveries a day."],
  ["RADAR_ROLLUP_MAX", "lib/radar/types.ts", "Rows in a Crystal Ball roll-up."],
  ["NEW_POSTINGS_MAX", "lib/about/afterScan.ts", "Postings of new companies read right after a scan, inside the day's."],
  ["DAILY_LIMIT", "lib/about/run.ts", "Sites read a run."],
  ["ABOUT_MAX", "lib/about/extract.ts", "Characters of an About read from a site."],
  ["MAX_BYTES", "lib/about/fetch.ts", "Bytes of a page read."],
  ["ROBOTS_MAX", "lib/about/fetch.ts", "Bytes of a robots.txt read."],
  ["MAX_REDIRECTS", "lib/about/fetch.ts", "Redirects followed."],
  ["ABOUT_DAILY_LIMIT", "lib/about/types.ts", "Sites read a day."],
  ["POSTINGS_NIGHT_MAX", "lib/facts/postings.ts", "Open postings read a night (RN_SITE_FACTS)."],
  ["PAID_NIGHT_MAX", "lib/facts/paid.ts", "Pages bought a night (RN_PAID_READER, off)."],
  ["PAID_COMPANY_MAX", "lib/facts/paid.ts", "Pages bought for one company in one run."],
  ["MAX_CHARS", "lib/facts/paid.ts", "Characters of a bought page read."],
  ["LEADERS_MORE_MAX", "lib/leaders/types.ts", "People kept beside each function's leader (RN_SITE_FACTS)."],
  ["CARD_LINES_MAX", "lib/leaders/extract.ts", "Lines of one page read for people (RN_SITE_FACTS): a longer page gives nobody."],
  ["EVIDENCE_LIMITS", "lib/evidence/types.ts", "Cases and their parts kept."],
  ["CASE_LIMITS", "lib/cases/types.ts", "The parts of a two-page case study; each screen names its own limit (RN_CASES)."],
  ["HEAD_MAX", "lib/cases/read.ts", "A headline Merlin takes from the member's own words; longer words stay in the text below it."],
  ["PROOF_LIMITS", "lib/proof/types.ts", "What a member's public pages keep: names, the logo, reports and messages; a full list says so to the sender, the member and the admin (RN_CASE_PAGES)."],
  ["MENU_LIMITS", "lib/proof/menu.ts", "The member's own menu on their public pages: links, and characters of a title and an address. The menu's page says when it is full."],
  ["SCRIPT_MAX", "lib/site/menuScript.ts", "Characters Webflow takes for a script written into the page: Merlin's own is shorter (checked in test-site)."],
  ["SEEN_MAX", "lib/proof/seen.ts", "Characters of a word from the public page's own script (longer is refused)."],
  ["PROOF_POSTS_DAILY", "lib/visitors/proofVisits.ts", "Slack posts a day about visits to a member's public pages; a lead is never one of them."],
  ["SECS_MAX", "lib/visitors/proofVisits.ts", "Seconds one visit counts on one case study."],
  ["VISITS_MAX", "lib/visitors/proofVisits.ts", "Open visits kept in memory."],
  ["CLIENT_MAX", "lib/mcp/oauth.ts", "Registered connector clients kept."],
  ["ALERT_MAX", "lib/mcp/alerts.ts", "Saved views a member keeps (refused in words)."],
  ["LOG_MAX", "lib/mcp/log.ts", "Connector log lines kept."],
  ["DEFAULT_LIMIT", "lib/mcp/log.ts", "Connector log lines shown."],
  ["UI3_LIST_MAX", "lib/ui3.ts", "Rows a list in the new look shows."],
  ["MAX_HTML", "lib/companyLookup.ts", "Bytes of a company page read."],
  ["MAX_HOPS", "lib/companyLookup.ts", "Redirects followed finding a company."],
  ["AGENT_DRAFTS_DAILY", "lib/send/index.ts", "Drafts from the member's assistant a day (refused in words)."],
  ["DAILY_CAP", "lib/send/types.ts", "Emails sent through Gmail a day (refused in words, test-send)."],
  ["DRIVE_PICK_MAX", "lib/gdrive/types.ts", "Files in one pick from Google Drive (refused in words, test-gdrive)."],
  ["DRIVE_FILES_MAX", "lib/gdrive/types.ts", "Picked Google Drive files kept in a member's list."],
  ["OUTBOX_MAX", "lib/send/types.ts", "Outbox items kept."],
  ["SUBJECT_MAX", "lib/send/types.ts", "Characters in a subject."],
  ["BODY_MAX", "lib/send/types.ts", "Characters in a body."],
  ["SAVED_MAX", "lib/documents/templates.ts", "Saved document templates (refused in words)."],
  ["DOC_LIMITS", "lib/documents/store.ts", "Documents and their parts kept."],
  ["PAGE_CAP", "lib/leaders/run.ts", "Team pages read a company."],
  ["PAGE_CAP", "lib/investors/read.ts", "Pages read per followed firm besides its homepage."],
  ["ITEMS_MAX", "lib/investors/read.ts", "Companies kept from one portfolio page."],
  ["DEPTH_MAX", "lib/investors/dom.ts", "Nesting depth of a portfolio page's parsed tree."],
  ["INVESTORS_MAX", "lib/investors/types.ts", "Firms a member follows (said in words, test-investor-follow)."],
  ["FIRM_NAME_MAX", "lib/investors/types.ts", "Characters in a firm's name."],
  ["REBASE_NEW_MAX", "lib/investors/types.ts", "New companies one portfolio read may add before it is kept as a new baseline (test-investor-follow)."],
  ["SIGNALS_PER_READ_MAX", "lib/investors/types.ts", "New-company signals one read of one firm may produce (test-investor-follow)."],
  ["MOVED_MAX", "lib/radar/wave1.ts", "Connection moves kept per member."],
  ["INVITE_LOG_MAX", "lib/adminPortal.ts", "Invitations listed in Admin's Network section."],
  ["SITE_BACKERS_MAX", "lib/investors/graph.ts", "Backers kept from one company's own site (test-invgraph)."],
  ["IMPORT_MAX", "lib/investors/graph.ts", "Rows one admin firm import reads (admin only, test-invgraph)."],
  ["CO_INVESTORS_MAX", "lib/investors/graph.ts", "Co-investors kept from one portfolio card (test-invgraph)."],
  ["MENTIONS_PER_COMPANY_MAX", "lib/investors/graph.ts", "Backer mentions kept per company."],
  ["SEEN_MAX", "lib/people/moves.ts", "Team page leavers kept in all (State.peopleSeen)."],
  ["MAX_CLIENTS", "lib/starter/again.ts", "Second pass for fractionals: past clients one person is looked for at. No member reaches it."],
  ["MAX_FAILS", "lib/starter/again.ts", "Second pass for fractionals: failed calls in a row before a data provider is left out of the run. No member reaches it."],
  ["ROWS_MAX", "lib/steps/read.ts", "Steps read for one person's visits in the admin: past it, only the newest whole visits show. No member reaches it."],
  ["PERSON_MAX", "lib/starter/again.ts", "Credits one person can cost in the second pass for fractionals, at the listed prices: the admin card's ceiling. No member reaches it."],
];

/** The limit-named constants: *_MAX, *_CAP, *_LIMIT(S), *_DAILY, *_PER_DAY, *_PER_WINDOW, MAX_*, and LIMIT(S). */
const LIMIT_NAME = /(^MAX_|_MAX$|_CAP$|_LIMITS?$|_DAILY$|_PER_DAY$|_PER_WINDOW$|^LIMITS?$)/;
function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = path.join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(e)) out.push(p);
  }
  return out;
}
/** Every limit-named constant in lib/, with its file and line. */
function limitConstants(): { symbol: string; file: string; line: number }[] {
  const out: { symbol: string; file: string; line: number }[] = [];
  for (const abs of walk(path.join(ROOT, "lib"))) {
    const file = path.relative(ROOT, abs).split(path.sep).join("/");
    readFileSync(abs, "utf8")
      .split("\n")
      .forEach((l, i) => {
        const m = /\bconst ([A-Z][A-Z0-9_]*)\b\s*(?::[^=]+)?=/.exec(l);
        if (m && LIMIT_NAME.test(m[1])) out.push({ symbol: m[1], file, line: i + 1 });
      });
  }
  return out;
}
/** Where a constant is declared now (1-based line), or 0. */
function lineOf(file: string, symbol: string): number {
  const lines = src(file).split("\n");
  const i = lines.findIndex((l) => new RegExp(`\\bconst ${symbol}\\b\\s*(?::[^=]+)?=`).test(l));
  return i + 1;
}
/** The value as written in the source, short. */
function valueText(file: string, symbol: string): string {
  const l = src(file).split("\n")[lineOf(file, symbol) - 1] ?? "";
  const v = l.replace(/^.*?=\s*/, "").replace(/;\s*(\/\/.*)?$/, "").trim();
  return v.length > 44 ? `${v.slice(0, 41)}...` : v;
}

console.log("Inventory of limits (TESTED: boundary checks below)");
console.log(`${"name".padEnd(58)} ${"value".padEnd(10)} ${"window".padEnd(14)} where`);
for (const t of TESTED) console.log(`${t.name.padEnd(58)} ${String(t.value).padEnd(10)} ${t.window.padEnd(14)} ${t.file}:${lineOf(t.file, t.symbol)} (${t.symbol})`);
console.log(`\nREGISTERED (${REGISTERED.length}): storage, input and service bounds`);
for (const [symbol, file, note] of REGISTERED) console.log(`${symbol.padEnd(26)} ${valueText(file, symbol).padEnd(44)} ${`${file}:${lineOf(file, symbol)}`.padEnd(40)} ${note}`);

/* =====================================================================================
 * 2. The guard: every limit constant in lib/ is listed, and every listing is still there
 * ===================================================================================== */
console.log("\nThe guard");
{
  const found = limitConstants();
  const known = new Set([...TESTED.map((t) => `${t.symbol}@${t.file}`), ...REGISTERED.map(([s, f]) => `${s}@${f}`)]);
  const missing = found.filter((c) => !known.has(`${c.symbol}@${c.file}`));
  check(
    `every limit constant in lib/ (${found.length}) is in TESTED or REGISTERED`,
    missing.length === 0,
    missing.map((c) => `${c.symbol} at ${c.file}:${c.line}: add it to scripts/test-limits.mts (TESTED with a boundary test, or REGISTERED with a note)`),
  );
  const gone = [...TESTED.map((t) => [t.symbol, t.file]), ...REGISTERED.map(([s, f]) => [s, f])].filter(([s, f]) => !lineOf(f, s));
  check("every entry is still declared in its file (no stale rows)", gone.length === 0, gone);
  const dup = REGISTERED.map(([s, f]) => `${s}@${f}`).filter((k, i, a) => a.indexOf(k) !== i);
  check("no entry is listed twice", dup.length === 0, dup);
  check("the guard catches a new limit (a made-up NEW_THING_MAX in a made-up file is not known)", !known.has("NEW_THING_MAX@lib/made-up.ts") && LIMIT_NAME.test("NEW_THING_MAX") && LIMIT_NAME.test("THING_PER_DAY") && LIMIT_NAME.test("THING_DAILY") && !LIMIT_NAME.test("MAXIMUM_EFFORT_X"));
}

/* =====================================================================================
 * 3. The boundary checks
 * ===================================================================================== */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MIN = 60_000;
// The clock starts at noon UTC today, so "just before midnight" and "just after" are a known distance away.
const REAL = Date;
const T0 = Math.floor(REAL.now() / DAY) * DAY + 12 * HOUR;
let skew = T0 - REAL.now();
class SkewDate extends REAL {
  constructor(...a: unknown[]) {
    if (a.length) super(...(a as [string]));
    else super(REAL.now() + skew);
  }
  static now() {
    return REAL.now() + skew;
  }
}
/** Move the clock to this moment (ms since the epoch). */
const at = (ms: number) => {
  skew = ms - REAL.now();
};
const iso = (ms: number) => new REAL(ms).toISOString();
/** The next UTC midnight after `ms`. */
const nextMidnight = (ms: number) => Math.floor(ms / DAY) * DAY + DAY;

/* ---------- the made-up seed ---------- */
const dir = mkdtempSync(path.join(tmpdir(), "rn-limits-"));
const pad = (k: number) => String(k).padStart(2, "0");
const letters = "abcdefghijklmnopqrstuvwxyz";
const NG = 45;
const member = (id: string, name: string, title = "Fractional VP Sales") => ({ id, name, email: `${id.slice(2)}.limits@example.com`, title, token: `tok-${id}` });
const MEMBERS = [
  { id: "m_admin", name: "Ari Admin", email: "admin-limits@example.com", title: "Founder", token: "tok-m_admin" },
  member("m_earn", "Ella Earner"),
  member("m_pick", "Pia Picker"),
  member("m_fix", "Finn Fixer"),
  member("m_find", "Fay Finder"),
  member("m_miss", "Milo Misser"),
  member("m_tri", "Tia Trial"),
  member("m_bare", "Bay Blank"),
  member("m_pro", "Pat Prolific"),
  member("m_poor", "Pom Pennyless"),
  member("m_add", "Ada Adder"),
  member("m_c1", "Cy One"),
  member("m_c2", "Cy Two"),
  member("m_c3", "Cy Three"),
  member("m_c4", "Cy Four"),
  member("m_cb1", "Bea Backer"),
  member("m_cb2", "Bo Confirmer"),
  member("m_cb3", "Bix Fixer"),
  member("m_cb4", "Bel Picker"),
  member("m_prof", "Pru Profile"),
  member("m_search", "Sid Searcher"),
  member("m_rate", "Rae Rapid"),
  // Fractionals to find by name: 20 named Rivulet (exactly the most a search shows) and 21 named Brookfield (one more).
  ...Array.from({ length: 20 }, (_, k) => member(`m_riv${letters[k]}`, `Nora Rivulet${letters[k]}`)),
  ...Array.from({ length: 21 }, (_, k) => member(`m_brk${letters[k]}`, `Omar Brookfield${letters[k]}`)),
];
const co = (id: string, name: string, site: string, fields: Record<string, string> = {}) => ({ id, fields: { name, website: site, ...fields } });
const companies = [
  // Gridline: locked for most members (find_company, the trial's opens, a Free unlock).
  ...Array.from({ length: NG }, (_, k) => co(`c_g${pad(k)}`, `Gridline ${pad(k)} Works`, `gridline${pad(k)}.example`, { industry: "SaaS", employees: "51-200", hq: "Austin, TX" })),
  // Barrenco: nothing on file but the name and the website, so each opens for 0 credits (EMPTY_OPENS_DAILY).
  ...Array.from({ length: 42 }, (_, k) => co(`c_b${pad(k)}`, `Barrenco ${pad(k)} Mills`, `barrenco${pad(k)}.example`)),
  // Earnco: no HQ and no LinkedIn yet, so each takes two facts that earn (neither is a pick-list answer).
  ...Array.from({ length: 14 }, (_, k) => co(`c_e${pad(k)}`, `Earnco ${pad(k)} Labs`, `earnco${pad(k)}.example`)),
  // Pickco: no pick-list answers yet.
  ...Array.from({ length: 3 }, (_, k) => co(`c_p${pad(k)}`, `Pickco ${pad(k)} Group`, `pickco${pad(k)}.example`)),
  // Fixco: facts from Merlin's records, to fix.
  ...Array.from({ length: 3 }, (_, k) => co(`c_f${pad(k)}`, `Fixco ${pad(k)} Partners`, `fixco${pad(k)}.example`, { industry: "Retail", employees: "11-50", revenue: "$1M–$5M" })),
  // Confirmco and Clawco: an HQ a member adds, for the confirm and claw-back checks.
  co("c_c0", "Confirmco Systems", "confirmco.example"),
  co("c_k0", "Clawco Inside Systems", "clawco-in.example"),
  co("c_k1", "Clawco Outside Systems", "clawco-out.example"),
  // Larkspur: two people whose likely emails come from the company's pattern (the email finder), a third and fourth too.
  co("c_find", "Larkspur Learning", "larkspur.example", { industry: "Education", employees: "51-200", hq: "Denver, CO" }),
];
const contacts = [
  { id: "p_find_a", companyId: "c_find", fields: { name: "Avery Stone", title: "COO", relationship: "Decision maker" } },
  { id: "p_find_b", companyId: "c_find", fields: { name: "Blair Fields", title: "CFO", relationship: "Decision maker" } },
];
const seed = { builtAt: iso(T0 - 60 * DAY), members: MEMBERS, companies, engagements: [], contacts };
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

const open = (ref: string, who: string[]) => ({ [ref]: who });
const lapsed = { trialStartedAt: iso(T0 - 40 * DAY), trialEndsAt: iso(T0 - 19 * DAY) };
const v = (value: string, by: string, ms: number) => ({ value, by, at: iso(ms), status: "live" });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [
      // Pom has 1 credit left (25 starter, 24 spent long ago).
      { memberId: "m_poor", delta: -24, reason: "unlock", ref: "c_g44.identity", at: iso(T0 - 30 * DAY) },
    ],
    values: {
      // Emails at Larkspur from a fellow member (its pattern, first.last), so Merlin has a likely email for its leaders.
      "p_find_a.email": v("avery.stone@larkspur.example", "m_admin", T0 - 10 * DAY),
      "p_find_b.email": v("blair.fields@larkspur.example", "m_admin", T0 - 10 * DAY),
    },
    unlocks: Object.assign(
      {},
      ...Array.from({ length: 14 }, (_, k) => open(`c_e${pad(k)}.identity`, ["m_earn"])),
      ...Array.from({ length: 3 }, (_, k) => open(`c_p${pad(k)}.identity`, ["m_pick"])),
      ...Array.from({ length: 3 }, (_, k) => open(`c_f${pad(k)}.identity`, ["m_fix"])),
      open("c_c0.identity", ["m_add", "m_c1", "m_c2", "m_c3", "m_c4"]),
      open("c_k0.identity", ["m_cb1", "m_cb2", "m_cb3", "m_cb4"]),
      open("c_k1.identity", ["m_cb1", "m_cb2", "m_cb3", "m_cb4"]),
    ),
    seen: Object.fromEntries(MEMBERS.map((m) => [m.id, iso(T0 - HOUR)])),
    // The fractionals to find chose the directory, so other members see their full name (lib/memberName.ts).
    profiles: Object.fromEntries(MEMBERS.map((m) => [m.id, { function: "Sales", onboarded: true, ...(/^m_(riv|brk)/.test(m.id) ? { fractionals: true } : {}) }])),
    // The email finder ran 24 times for Pro today already (made-up people): the 25th is the last of the day.
    finds: { m_pro: Object.fromEntries(Array.from({ length: 24 }, (_, k) => [`p_gone_${k}`, iso(T0 - HOUR)])) },
    leaders: {
      c_find: {
        status: "found",
        checkedAt: iso(T0 - 2 * DAY),
        ok: true,
        v: 99,
        functions: {
          Sales: { level: "VP", kind: "full-time", how: "team page", url: "https://larkspur.example/team", seenAt: iso(T0 - 2 * DAY), name: "Lou Leader", title: "VP Sales" },
        },
        top: { level: "C-level", kind: "full-time", how: "team page", url: "https://larkspur.example/team", seenAt: iso(T0 - 2 * DAY), name: "Lena Leader", title: "CEO", rank: 1 },
      },
    },
    billing: {
      members: {
        ...Object.fromEntries(MEMBERS.map((m) => [m.id, lapsed])),
        m_tri: { trialStartedAt: iso(T0 - 2 * DAY), trialEndsAt: iso(T0 + 19 * DAY) },
        m_pro: { trialStartedAt: iso(T0 - 60 * DAY), trialEndsAt: iso(T0 - 39 * DAY), proUntil: iso(T0 + 500 * DAY), interval: "month", paidSince: iso(T0 - 39 * DAY) },
      },
      events: [],
      payments: [],
      ended: [],
    },
  }),
);

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-limits@example.com",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FREE_COMPANY: "off",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_limits_made_up",
  STRIPE_WEBHOOK_SECRET: "whsec_limits_made_up",
  STRIPE_PRICE_MONTH: "price_limits_m",
  STRIPE_PRICE_YEAR: "price_limits_y",
  RN_ID_SECRET: "limits-id-secret-made-up",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_INTEL_SEED_KEY", "RN_GOOGLE", "RN_CLAY", "ANTHROPIC_API_KEY", "STRIPE_API_URL"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
globalThis.Date = SkewDate as unknown as DateConstructor;

const t = await import("../lib/table");
const F = await import("../lib/tableFields");
const TT = await import("../lib/tableTypes");
const PC = await import("../lib/peersCore");
const PodCore = await import("../lib/pods/core");
const PE = await import("../lib/peers");
const CW = await import("../lib/confirmWords");
const R = await import("../lib/billing/rules");
const AI = await import("../lib/proposals/aiUsage");
const EW = await import("../lib/evidenceWire");
const J = await import("../app/post/journey");

/** The value the code has now, by symbol (a module export, or the source for one kept private). */
const live: Record<string, number> = {
  STARTER_CREDITS: t.STARTER_CREDITS,
  COMPANY_PRICE: F.COMPANY_PRICE,
  EARN_CAP: F.EARN_CAP,
  SELL_EARN_MAX: Number(valueText("lib/table.ts", "SELL_EARN_MAX")),
  SELL_SAVE_MAX: Number(valueText("lib/table.ts", "SELL_SAVE_MAX")),
  TRIAL_OPENS_DAILY: F.TRIAL_OPENS_DAILY,
  EMPTY_OPENS_DAILY: F.EMPTY_OPENS_DAILY,
  FIX_DAILY_MAX: F.FIX_DAILY_MAX,
  REVEAL_DAILY_FREE: t.REVEAL_DAILY_FREE,
  REVEAL_DAILY_PRO: t.REVEAL_DAILY_PRO,
  FIND_MISS_DAILY: t.FIND_MISS_DAILY,
  FIND_MIN: PC.FIND_MIN,
  FIND_MAX: PC.FIND_MAX,
  FIND_PER_WINDOW: Number(valueText("lib/peers.ts", "FIND_PER_WINDOW")),
  FINDS_DAILY: t.FINDS_DAILY,
  TALK_DAILY: PodCore.TALK_DAILY,
  TALK_MINUTE_MAX: PodCore.TALK_MINUTE_MAX,
  CONFIRM_PAID_FIRST: t.CONFIRM_PAID_FIRST,
  RECONFIRM_MONTHS: t.RECONFIRM_MONTHS,
  CONFIRM_CLAWBACK_DAYS: CW.CONFIRM_CLAWBACK_DAYS,
  CLOSE_PROPOSALS: R.CLOSE_PROPOSALS,
  TRIAL_PROPOSALS: R.TRIAL_PROPOSALS,
  BEFORE_MAX: TT.BEFORE_MAX,
  SELLS_TO_MAX: F.SELLS_TO_MAX,
  PROOF_MAX: EW.PROOF_MAX,
  LINKEDIN_WAIT_MS: J.LINKEDIN_WAIT_MS,
};
console.log("\nThe values");
for (const x of TESTED) eq(`${x.name}: ${x.value}`, live[x.symbol], x.value);

/* ---------- helpers ---------- */
const tok = (id: string) => `tok-${id}`;
const BASE = "https://post.example.com";
const act = (id: string, a: Parameters<typeof t.perform>[1]) => t.perform(tok(id), a, BASE);
const refused = async (id: string, a: Parameters<typeof t.perform>[1]): Promise<string> => {
  try {
    const r = await act(id, a);
    return r && typeof r === "object" && "message" in r && r.message === "" ? "(empty answer)" : "";
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};
const view = (id: string) => t.buildView(tok(id), { fresh: true });
const credits = async (id: string) => (await view(id)).me!.credits;
const ids = new Map<string, string>();
{
  const vw = await t.buildView(tok("m_admin"));
  for (const c of companies) {
    const rec = vw.companies.find((x) => x.name === c.fields.name);
    if (rec) ids.set(c.id, rec.id);
  }
  check("every made-up company is in the view", companies.every((c) => ids.has(c.id)), companies.filter((c) => !ids.has(c.id)).map((c) => c.id));
}
const id = (k: string) => ids.get(k)!;
const C = (k: string, field: string) => ({ entity: "company" as const, id: id(k), field });
/** No em dash, never empty: the words a member reads at a limit. */
const plain = (s: string | null | undefined) => !!s && !s.includes("—") && s.trim().length > 10;

/* ---------- starter credits and what an unlock costs ---------- */
console.log("\nStarter credits and the cost of an unlock (Free)");
{
  eq("a Free member starts with the starter credits", await credits("m_find"), live.STARTER_CREDITS);
  eq("Pom has 1 credit (just below a company's price)", await credits("m_poor"), 1);
  const r = await refused("m_poor", { type: "unlock", ...C("c_g00", "identity") });
  check(`below the price: a company (${F.COMPANY_PRICE} credits) is refused in words, nothing spent`, /That needs 3 credits and you have 1\. Add a missing fact to earn more\./.test(r) && (await credits("m_poor")) === 1, r);
  const ok = await act("m_find", { type: "unlock", ...C("c_g00", "identity") });
  eq(`at the price: a company opens for exactly ${F.COMPANY_PRICE}`, live.STARTER_CREDITS - (await credits("m_find")), F.COMPANY_PRICE);
  check("  and says so", plain(ok.message), ok.message);
}

/* ---------- the daily earning cap (rolling 24 hours) ---------- */
console.log(`\nCredits earned a day: ${F.EARN_CAP}, a rolling 24 hours`);
{
  const fills: { k: string; field: string; value: string }[] = [];
  for (let k = 0; k < 14; k++) {
    fills.push({ k: `c_e${pad(k)}`, field: "hq", value: "Austin, TX" });
    fills.push({ k: `c_e${pad(k)}`, field: "linkedin", value: `https://www.linkedin.com/company/earnco-${pad(k)}` });
  }
  const c0 = await credits("m_earn");
  let last = "";
  for (let i = 0; i < F.EARN_CAP - 1; i++) last = (await act("m_earn", { type: "fill", ...C(fills[i].k, fills[i].field), value: fills[i].value })).message;
  eq(`below: ${F.EARN_CAP - 1} facts earn ${F.EARN_CAP - 1}`, (await credits("m_earn")) - c0, F.EARN_CAP - 1);
  check("  each says what it earned", /You earned 1 credit\./.test(last), last);
  const atCap = (await act("m_earn", { type: "fill", ...C(fills[F.EARN_CAP - 1].k, fills[F.EARN_CAP - 1].field), value: fills[F.EARN_CAP - 1].value })).message;
  eq(`at: the ${F.EARN_CAP}th earns the last credit of the day`, (await credits("m_earn")) - c0, F.EARN_CAP);
  check("  and says it earned", /You earned 1 credit\./.test(atCap), atCap);
  const T1 = Date.now();
  const over = (await act("m_earn", { type: "fill", ...C(fills[F.EARN_CAP].k, fills[F.EARN_CAP].field), value: fills[F.EARN_CAP].value })).message;
  eq(`above: the ${F.EARN_CAP + 1}th fact is saved and earns nothing`, (await credits("m_earn")) - c0, F.EARN_CAP);
  check("  said at that moment: no credit, because you've earned today's 25", over.includes(`No credit this time, because you've earned today's ${F.EARN_CAP}.`) && plain(over), over);
  const me = (await view("m_earn")).me!;
  check("  and the page knows when earning opens again (Me.earnResetsAt, 24 hours after the first credit)", me.earned24h === F.EARN_CAP && !!me.earnResetsAt && Math.abs(Date.parse(me.earnResetsAt) - (T1 - 1 + DAY)) < 5 * MIN, { earned24h: me.earned24h, resets: me.earnResetsAt });
  at(T0 + DAY - MIN);
  const stillOver = (await act("m_earn", { type: "fill", ...C(fills[F.EARN_CAP + 1].k, fills[F.EARN_CAP + 1].field), value: fills[F.EARN_CAP + 1].value })).message;
  check("a minute before 24 hours: still no credit (rolling, not the UTC day)", /No credit this time/.test(stillOver) && (await credits("m_earn")) - c0 === F.EARN_CAP, stillOver);
  at(T1 + DAY + 2 * MIN);
  const back = (await act("m_earn", { type: "fill", ...C(fills[F.EARN_CAP + 2].k, fills[F.EARN_CAP + 2].field), value: fills[F.EARN_CAP + 2].value })).message;
  check("24 hours after: earning again", /You earned 1 credit\./.test(back) && (await credits("m_earn")) - c0 === F.EARN_CAP + 1, back);
  at(T0);
}

/* ---------- pick-list answers: 5 earn, 20 save (rolling 24 hours) ---------- */
console.log(`\nPick-list answers: ${live.SELL_EARN_MAX} earn a day, ${live.SELL_SAVE_MAX} save a day`);
{
  const picks: [string, string, string][] = [];
  const vals: [string, string][] = [
    ["industry", "SaaS"],
    ["employees", "11-50"],
    ["revenue", "$1M–$5M"],
    ["motion", "Inside sales"],
    ["ownership", "Bootstrapped"],
    ["customerSize", "SMB"],
    ["sellsTo", (F.RN_INDUSTRIES as readonly string[])[0]],
  ];
  for (let k = 0; k < 3; k++) for (const [f, val] of vals) picks.push([`c_p${pad(k)}`, f, val]);
  const c0 = await credits("m_pick");
  const answers: string[] = [];
  for (let i = 0; i < live.SELL_EARN_MAX + 1; i++) answers.push((await act("m_pick", { type: "fill", ...C(picks[i][0], picks[i][1]), value: picks[i][2] })).message);
  eq(`at: the first ${live.SELL_EARN_MAX} earn, the ${live.SELL_EARN_MAX + 1}th doesn't`, (await credits("m_pick")) - c0, live.SELL_EARN_MAX);
  check("  said at that moment, with what still earns", answers.at(-1)!.includes(`Only ${live.SELL_EARN_MAX} answers for a company's industry, size, revenue or how they sell earn a credit each day`) && /An HQ, a website, a person or a fact on your own seat still earns\./.test(answers.at(-1)!), answers.at(-1));
  for (let i = live.SELL_EARN_MAX + 1; i < live.SELL_SAVE_MAX; i++) await act("m_pick", { type: "fill", ...C(picks[i][0], picks[i][1]), value: picks[i][2] });
  const r = await refused("m_pick", { type: "fill", ...C(picks[live.SELL_SAVE_MAX][0], picks[live.SELL_SAVE_MAX][1]), value: picks[live.SELL_SAVE_MAX][2] });
  check(`above: the ${live.SELL_SAVE_MAX + 1}th answer is refused, saying what can go in now`, r.startsWith(`You've added ${live.SELL_SAVE_MAX} answers today`) && /An HQ, a website, a person or a fact on your own seat can go in now\./.test(r), r);
  at(T0 + DAY + MIN);
  const r2 = await refused("m_pick", { type: "fill", ...C(picks[live.SELL_SAVE_MAX][0], picks[live.SELL_SAVE_MAX][1]), value: picks[live.SELL_SAVE_MAX][2] });
  eq("24 hours later: it goes in", r2, "");
  at(T0);
}

/* ---------- 40 companies with nothing on file a UTC day, on every plan ---------- */
console.log(`\nA member opens ${F.EMPTY_OPENS_DAILY} companies with nothing on file a UTC day`);
{
  const N = F.EMPTY_OPENS_DAILY;
  const one = (k: number) => ({ type: "unlock" as const, ...C(`c_b${pad(k)}`, "identity") });
  const shown = async () => (await view("m_bare")).companies.filter((c) => /^Barrenco/.test(c.name) && !c.hidden).length;
  const c0 = await credits("m_bare");
  await act("m_bare", { type: "unlockMany", items: Array.from({ length: N - 1 }, (_, k) => C(`c_b${pad(k)}`, "identity")) });
  eq(`below: ${N - 1} open for 0 credits`, [await shown(), await credits("m_bare")], [N - 1, c0]);
  const two = await refused("m_bare", { type: "unlockMany", items: [C(`c_b${pad(N - 1)}`, "identity"), C(`c_b${pad(N)}`, "identity")] });
  check("  two more in one go are refused whole, and it says 1 is left", two === F.emptyOpensOver(1) && /open 1 more company /.test(two) && plain(two) && (await shown()) === N - 1, two);
  eq(`at: the ${N}th opens`, [await refused("m_bare", one(N - 1)), await shown()], ["", N]);
  const over = await refused("m_bare", one(N));
  check(`above: the ${N + 1}st is refused in plain words, nothing spent`, over === "You opened 40 today. More open tomorrow." && plain(over) && (await shown()) === N && (await credits("m_bare")) === c0, over);
  at(nextMidnight(T0) - 30_000);
  eq("30 seconds before UTC midnight: still refused", await refused("m_bare", one(N)), F.EMPTY_OPENS_USED);
  at(nextMidnight(T0) + 30_000);
  eq("30 seconds after UTC midnight: the next one opens, and the others stay open", [await refused("m_bare", one(N)), await shown()], ["", N + 1]);
  at(T0);
}

/* ---------- the trial's 40 companies a UTC day ---------- */
console.log(`\nThe trial opens ${F.TRIAL_OPENS_DAILY} companies a UTC day`);
{
  const items = (from: number, n: number) => Array.from({ length: n }, (_, k) => ({ entity: "company" as const, id: id(`c_g${pad(from + k)}`), field: "identity" }));
  const c0 = await credits("m_tri");
  eq("Me.proOpens: 40 of 40 left", (await view("m_tri")).me!.proOpens, { left: F.TRIAL_OPENS_DAILY, of: F.TRIAL_OPENS_DAILY });
  const below = await act("m_tri", { type: "unlockMany", items: items(1, F.TRIAL_OPENS_DAILY - 1) });
  eq(`below: ${F.TRIAL_OPENS_DAILY - 1} open for 0 credits, 1 left`, [(await view("m_tri")).me!.proOpens?.left, (await credits("m_tri")) - c0], [1, 0]);
  check("  said with how many are left", plain(below.message), below.message);
  const last = await act("m_tri", { type: "unlock", ...C(`c_g${pad(F.TRIAL_OPENS_DAILY)}`, "identity") });
  check(`at: the ${F.TRIAL_OPENS_DAILY}th opens and says it was the last of today's`, last.message.includes(`That was the last of today's ${F.TRIAL_OPENS_DAILY}. More open tomorrow.`), last.message);
  const over = await refused("m_tri", { type: "unlock", ...C(`c_g${pad(F.TRIAL_OPENS_DAILY + 1)}`, "identity") });
  check(`above: the ${F.TRIAL_OPENS_DAILY + 1}st is refused in the trial's words, nothing spent`, over === F.TRIAL_OPENS_USED && (await credits("m_tri")) === c0, over);
  check("  and the words are the one answer every screen gives (P12)", F.TRIAL_OPENS_USED === `Today's ${F.TRIAL_OPENS_DAILY} free opens are used. More open tomorrow.`, F.TRIAL_OPENS_USED);
  at(nextMidnight(T0) - 30_000);
  eq("30 seconds before UTC midnight: still refused", await refused("m_tri", { type: "unlock", ...C(`c_g${pad(F.TRIAL_OPENS_DAILY + 1)}`, "identity") }), F.TRIAL_OPENS_USED);
  at(nextMidnight(T0) + 30_000);
  eq("30 seconds after UTC midnight: 40 again, and the next one opens", [(await view("m_tri")).me!.proOpens?.left, await refused("m_tri", { type: "unlock", ...C(`c_g${pad(F.TRIAL_OPENS_DAILY + 1)}`, "identity") })], [F.TRIAL_OPENS_DAILY, ""]);
  at(T0);
}

/* ---------- fact fixes: 5 a UTC day ---------- */
console.log(`\nFact fixes: ${F.FIX_DAILY_MAX} a UTC day`);
{
  const facts: [string, string, string][] = [];
  for (let k = 0; k < 3; k++) facts.push([`c_f${pad(k)}`, "industry", "Fintech"], [`c_f${pad(k)}`, "employees", "51-200"], [`c_f${pad(k)}`, "revenue", "$5M–$10M"]);
  const fix = (i: number) => refused("m_fix", { type: "fix", ...C(facts[i][0], facts[i][1]), value: facts[i][2] });
  const below: string[] = [];
  for (let i = 0; i < F.FIX_DAILY_MAX - 1; i++) below.push(await fix(i));
  check(`below: ${F.FIX_DAILY_MAX - 1} fixes go in`, below.every((x) => x === ""), below);
  eq(`at: the ${F.FIX_DAILY_MAX}th goes in`, await fix(F.FIX_DAILY_MAX - 1), "");
  const over = await fix(F.FIX_DAILY_MAX);
  check(`above: the ${F.FIX_DAILY_MAX + 1}th is refused in plain words`, over === F.FIX_LIMIT_SAY && plain(over) && /You can fix more tomorrow\./.test(over), over);
  at(nextMidnight(T0) - 30_000);
  eq("30 seconds before UTC midnight: still refused", await fix(F.FIX_DAILY_MAX), F.FIX_LIMIT_SAY);
  at(nextMidnight(T0) + 30_000);
  eq("30 seconds after UTC midnight: it goes in (a UTC day, not 24 hours)", await fix(F.FIX_DAILY_MAX), "");
  at(T0);
}

/* ---------- find_company: 25 new companies a rolling day on Free ---------- */
console.log(`\nfind_company: ${t.REVEAL_DAILY_FREE} new companies a day on Free (${t.REVEAL_DAILY_PRO} on Pro), ${t.FIND_MISS_DAILY} with no match, ${PC.FIND_MIN} letters`);
{
  const find = (who: string, text: string) => act(who, { type: "find", text } as never) as Promise<{ message: string; found?: string; findsLeft?: number }>;
  const name = (k: number) => `Gridline ${pad(k)} Works`;
  eq("one letter: refused with what to type", await refused("m_find", { type: "find", text: "G" } as never), F.FIND_HINT);
  const T1 = Date.now();
  // c_g00 was unlocked above (not locked, so not counted). From c_g01: 24 new finds, then the 25th, then the 26th.
  let r = { message: "", findsLeft: -1 } as { message: string; findsLeft?: number; found?: string };
  for (let k = 1; k < t.REVEAL_DAILY_FREE; k++) r = await find("m_find", name(k));
  eq(`below: ${t.REVEAL_DAILY_FREE - 1} found, 1 left`, [r.found, r.findsLeft], ["new", 1]);
  r = await find("m_find", name(t.REVEAL_DAILY_FREE));
  eq(`at: the ${t.REVEAL_DAILY_FREE}th found, 0 left`, [r.found, r.findsLeft], ["new", 0]);
  eq("  one found again doesn't count", (await find("m_find", name(3))).found, "again");
  const over = await refused("m_find", { type: "find", text: name(t.REVEAL_DAILY_FREE + 1) } as never);
  check(`above: the ${t.REVEAL_DAILY_FREE + 1}th is refused in words with what to do`, over === t.revealCapWords(t.REVEAL_DAILY_FREE) && /More tomorrow, or unlock one from the table\./.test(over), over);
  at(T1 + DAY - MIN);
  eq("a minute before 24 hours: still refused (rolling)", await refused("m_find", { type: "find", text: name(t.REVEAL_DAILY_FREE + 1) } as never), t.revealCapWords(t.REVEAL_DAILY_FREE));
  at(T1 + DAY + MIN);
  eq("24 hours after: found again", (await find("m_find", name(t.REVEAL_DAILY_FREE + 1))).found, "new");
  at(T0);
  // Lookups with no match.
  for (let k = 0; k < t.FIND_MISS_DAILY - 1; k++) await find("m_miss", `Nothing Named ${pad(k)} Here`);
  const at50 = await find("m_miss", "Nothing Named Last Here");
  eq(`at: the ${t.FIND_MISS_DAILY}th lookup with no match still answers`, at50.found, "none");
  const miss = await refused("m_miss", { type: "find", text: "Gridline 30 Works" } as never);
  check(`above: after ${t.FIND_MISS_DAILY} misses even a real name is refused, in words`, miss === t.FIND_MISS_CAP && /More tomorrow/.test(miss), miss);
  at(T0 + DAY + MIN);
  eq("24 hours later: lookups again", (await find("m_miss", "Gridline 30 Works")).found, "new");
  at(T0);
}

/* ---------- the email finder: 25 a UTC day ---------- */
console.log(`\nThe email finder: ${t.FINDS_DAILY} a UTC day (24 used today already)`);
{
  const pro = await view("m_pro");
  const lark = pro.companies.find((c) => c.id === id("c_find"))!;
  const byName = (n: string) => lark.people.find((p) => p.cells.name?.s === "value" && (p.cells.name as { v: string }).v === n);
  const lena = byName("Lena Leader");
  const lou = byName("Lou Leader");
  check("two people at Larkspur have an email to find", lena?.cells.email?.s === "empty" && !!(lena.cells.email as { find?: boolean }).find && lou?.cells.email?.s === "empty" && !!(lou.cells.email as { find?: boolean }).find, { lena: lena?.cells.email, lou: lou?.cells.email });
  if (lena && lou) {
    const r25 = await refused("m_pro", { type: "findEmail", id: lena.id } as never);
    eq(`at: the ${t.FINDS_DAILY}th lookup of the day finds it`, r25, "");
    const r26 = await refused("m_pro", { type: "findEmail", id: lou.id } as never);
    check(`above: the ${t.FINDS_DAILY + 1}th is refused in words`, r26 === t.FINDS_USED && /It finds more tomorrow\./.test(r26), r26);
    at(nextMidnight(T0) - 30_000);
    eq("30 seconds before UTC midnight: still refused", await refused("m_pro", { type: "findEmail", id: lou.id } as never), t.FINDS_USED);
    at(nextMidnight(T0) + 30_000);
    eq("30 seconds after UTC midnight: it finds again", await refused("m_pro", { type: "findEmail", id: lou.id } as never), "");
    at(T0);
  }
}

/* ---------- messages to pods: 30 a minute, 300 a UTC day, both ways in, all pods together ---------- */
console.log(`\nMessages to pods: ${PodCore.TALK_MINUTE_MAX} a minute, ${PodCore.TALK_DAILY} a UTC day`);
{
  process.env.RN_PODS = "1";
  const Pods = await import("../lib/pods/index");
  const Msgs = await import("../lib/messages");
  const tok = "tok-m_pro";
  const pod = async (name: string) => (await Pods.podAct(tok, { op: "start", name } as never)).pod!;
  const [one, two] = [await pod("Harbor pod"), await pod("Quarry pod")];
  const words = (p: Promise<unknown>) => p.then(() => "", (e: Error) => e.message);
  let k = 0;
  /** From the pod's own page, or from Messages. */
  const talk = (p: string) => words(Pods.podAct(tok, { op: "talk", pod: p, text: `Pod words ${++k}` } as never));
  const write = (p: string, cid = `limit-${String(++k).padStart(6, "0")}`) => words(Msgs.performMessage(tok, { type: "message.send", conversationId: `pod_${p}`, text: `Written ${cid}`, cid } as never));
  let now = T0 + 5 * MIN;
  at(now);
  let bad = 0;
  for (let i = 0; i < PodCore.TALK_MINUTE_MAX - 1; i++) if (await (i % 2 ? talk(one) : write(two))) bad++;
  eq("below: 29 in a minute go, in two pods and both ways in", bad, 0);
  eq("at: the 30th goes", await write(one, "limit-thirtieth"), "");
  eq("above: the 31st is refused from the pod's page", await talk(one), "Slow down for a minute.");
  eq("and from Messages, in the other pod too", await write(two), "Slow down for a minute.");
  eq("a retry of one that landed is not another", await write(one, "limit-thirtieth"), "");
  const held = (await t.loadState()).pods!.list.find((p) => p.id === one)!.talk.messages;
  await Pods.podAct(tok, { op: "unsend", pod: one, id: held.at(-1)!.id } as never);
  eq("taking one back makes no room", await talk(one), "Slow down for a minute.");
  at((now += MIN + 1_000));
  eq("a minute later it goes", await talk(one), "");
  bad = 0;
  let sent = PodCore.TALK_MINUTE_MAX + 1;
  while (sent < PodCore.TALK_DAILY) {
    at((now += 3_000));
    if (await (sent % 2 ? talk(two) : write(one))) bad++;
    sent++;
  }
  eq("at: the 300th of the day goes", bad, 0);
  at((now += 2 * MIN));
  eq("above: the 301st is refused from the pod's page", await talk(one), "You can write again tomorrow.");
  eq("and from Messages", await write(two), "You can write again tomorrow.");
  at(nextMidnight(T0) - 30_000);
  eq("30 seconds before UTC midnight: still refused", await talk(two), "You can write again tomorrow.");
  at(nextMidnight(T0) + 30_000);
  eq("30 seconds after UTC midnight: it goes", await talk(two), "");
  at(T0);
  // By size: the longest messages there can be, and letters that take the most room.
  const long = (i: number) => ({ id: `pm${i}`, by: "m_pro", at: iso(T0), text: "語".repeat(PodCore.TALK_MAX) });
  const all = Array.from({ length: 1_000 }, (_, i) => long(i));
  const kept = PodCore.keepTalk(all);
  const bytes = Buffer.byteLength(JSON.stringify(kept));
  check("a pod of the longest messages stays under 2 MB, the newest kept", bytes <= PodCore.TALK_BYTES_MAX && bytes > PodCore.TALK_BYTES_MAX - 10_000 && kept.at(-1)!.id === "pm999" && kept.length < 400, [bytes, kept.length]);
  const short = Array.from({ length: PodCore.TALK_KEEP }, (_, i) => ({ id: `s${i}`, by: "m_pro", at: iso(T0), text: "See you at ten." }));
  check("5,000 ordinary ones all stay, and one more takes the oldest", PodCore.keepTalk(short) === short && PodCore.keepTalk([...short, long(0)])[0]!.id === "s1");
  check("the pod is told near either one, and not before", PodCore.talkNearFull(kept) && PodCore.talkNearFull(short.slice(0, PodCore.TALK_TELL)) && !PodCore.talkNearFull(short.slice(0, 4_000)) && !PodCore.talkNearFull(all.slice(0, 200)));
}

/* ---------- the paid confirmers of a fact, the year it opens again, the 90-day claw-back ---------- */
console.log(`\nConfirming: the first ${t.CONFIRM_PAID_FIRST} are paid, again after ${t.RECONFIRM_MONTHS} months; a wrong fact's credit back within ${CW.CONFIRM_CLAWBACK_DAYS} days`);
{
  await act("m_add", { type: "fill", ...C("c_c0", "hq"), value: "Boise, ID" });
  const msgs: string[] = [];
  const got: number[] = [];
  for (const who of ["m_c1", "m_c2", "m_c3", "m_c4"]) {
    const b = await credits(who);
    msgs.push((await act(who, { type: "verify", ...C("c_c0", "hq") })).message);
    got.push((await credits(who)) - b);
  }
  eq(`below and at: confirmers 1 to ${t.CONFIRM_PAID_FIRST} earn 1 each; above: the ${t.CONFIRM_PAID_FIRST + 1}th earns 0`, got, [1, 1, 1, 0]);
  check(`  the ${t.CONFIRM_PAID_FIRST}rd hears it counts as verified now`, /It counts as verified now\./.test(msgs[2]), msgs[2]);
  check(`  the ${t.CONFIRM_PAID_FIRST + 1}th hears why nothing was earned, at that moment`, /It's already verified, so confirming earns nothing until it opens again\./.test(msgs[3]), msgs[3]);
  const verifiedAt = Date.now();
  const yearOn = (() => {
    const d = new REAL(verifiedAt);
    d.setUTCMonth(d.getUTCMonth() + t.RECONFIRM_MONTHS);
    return d.getTime();
  })();
  at(yearOn - HOUR);
  const b4 = await credits("m_c4");
  const early = (await act("m_c4", { type: "verify", ...C("c_c0", "hq") })).message;
  check(`an hour before ${t.RECONFIRM_MONTHS} months: nothing to earn yet, said`, (await credits("m_c4")) === b4 && /already confirmed/i.test(early), early);
  at(yearOn + HOUR);
  const again = (await act("m_c4", { type: "verify", ...C("c_c0", "hq") })).message;
  eq(`${t.RECONFIRM_MONTHS} months on: it opens again and pays the first member who re-verifies`, (await credits("m_c4")) - b4, 1);
  check("  said", /You earned 1 credit\./.test(again), again);
  at(T0);

  // The claw-back: two facts added and confirmed now, proven wrong at 89 days 23 hours (inside) and at 90 days and an hour (outside).
  await act("m_cb1", { type: "fill", ...C("c_k0", "hq"), value: "Reno, NV" });
  await act("m_cb1", { type: "fill", ...C("c_k1", "hq"), value: "Reno, NV" });
  await act("m_cb2", { type: "verify", ...C("c_k0", "hq") });
  await act("m_cb2", { type: "verify", ...C("c_k1", "hq") });
  const prove = async (k: string, ms: number) => {
    at(ms);
    const [a0, c0] = [await credits("m_cb1"), await credits("m_cb2")];
    await act("m_cb3", { type: "fix", ...C(k, "hq"), value: "Carson City, NV" });
    await act("m_cb4", { type: "pickFix", ...C(k, "hq"), pick: "fix" } as never);
    return [(await credits("m_cb1")) - a0, (await credits("m_cb2")) - c0];
  };
  const inside = await prove("c_k0", T0 + CW.CONFIRM_CLAWBACK_DAYS * DAY - HOUR);
  eq(`inside ${CW.CONFIRM_CLAWBACK_DAYS} days: the adder and the confirmer each give their credit back`, inside, [-1, -1]);
  const lines = (await view("m_cb2")).ledger.map((l) => l.reason);
  check(`  the confirmer's credit history says why: "${t.CONFIRM_WRONG_LINE}"`, lines.some((l) => l.includes(t.CONFIRM_WRONG_LINE)), lines);
  check("  and the rule is said where confirming is explained", CW.CONFIRM_WRONG_RULE.includes(`within ${CW.CONFIRM_CLAWBACK_DAYS} days`));
  const outside = await prove("c_k1", T0 + CW.CONFIRM_CLAWBACK_DAYS * DAY + HOUR);
  eq(`past ${CW.CONFIRM_CLAWBACK_DAYS} days: both keep it`, outside, [0, 0]);
  at(T0);
}

/* ---------- proposals: 15 a UTC month on Close, 3 in the trial ---------- */
console.log(`\nProposals: ${R.CLOSE_PROPOSALS} a UTC month on Close, ${R.TRIAL_PROPOSALS} in the trial`);
{
  const now = Date.UTC(2026, 11, 20, 12);
  const st = {
    aiUsage: {},
    billing: {
      members: {
        close: { tier: "close", proUntil: iso(now + 400 * DAY), interval: "month" },
        trial: { trialStartedAt: iso(now - 2 * DAY), trialEndsAt: iso(now + 19 * DAY) },
      },
      events: [],
      payments: [],
      ended: [],
    },
  } as unknown as Parameters<typeof AI.countProposalIn>[0];
  for (let i = 0; i < R.CLOSE_PROPOSALS - 1; i++) AI.countProposalIn(st, "close", `p${i}`, now);
  eq("below: 1 left, a new one may start", [AI.aiMeter(st, "close", now).left, AI.newProposalGate(st, "close", now)], [1, null]);
  check("  the meter says it", AI.aiMeter(st, "close", now).line === `1 of ${R.CLOSE_PROPOSALS} proposals left this month.`, AI.aiMeter(st, "close", now).line);
  AI.countProposalIn(st, "close", "p_last", now);
  const words = AI.newProposalGate(st, "close", now);
  check(`at: the ${R.CLOSE_PROPOSALS}th used, the next is refused in words with the pack and the day it opens`, words === AI.proposalsUsedUpWords(now) && /Add 10 more for \$15, or more open on January 1\./.test(words ?? ""), words);
  eq("  the same proposal again is never counted twice", [AI.countProposalIn(st, "close", "p_last", now), AI.newProposalGate(st, "close", now, "p_last")], [false, null]);
  const lastSecond = Date.UTC(2026, 11, 31, 23, 59, 30);
  check("30 seconds before the month ends: still none", AI.aiMeter(st, "close", lastSecond).usedUp);
  const firstSecond = Date.UTC(2027, 0, 1, 0, 0, 30);
  eq("30 seconds into the 1st (UTC): 15 again", [AI.aiMeter(st, "close", firstSecond).left, AI.newProposalGate(st, "close", firstSecond)], [R.CLOSE_PROPOSALS, null]);
  for (let i = 0; i < R.TRIAL_PROPOSALS; i++) AI.countProposalIn(st, "trial", `t${i}`, now);
  const tw = AI.newProposalGate(st, "trial", now);
  check(`the trial: after ${R.TRIAL_PROPOSALS} the next is refused with the pack, and no new month resets it`, tw === AI.proposalsUsedUpWords(now, true) && /You've used your trial's 3 proposals\./.test(tw ?? "") && AI.aiMeter(st, "trial", Date.UTC(2027, 0, 1, 0, 0, 30)).usedUp, tw);
}

/* ---------- pickers: "Pick up to N", said when it applies ---------- */
console.log("\nPickers say their limit");
{
  const fns = F.FUNCTIONS.filter((f: string) => f !== "Other").slice(0, TT.BEFORE_MAX + 1);
  eq(`hired before you: ${TT.BEFORE_MAX} functions save`, await refused("m_prof", { type: "profile", before: fns.slice(0, TT.BEFORE_MAX) }), "");
  eq(`  ${TT.BEFORE_MAX + 1} are refused with "Pick up to ${TT.BEFORE_MAX} functions."`, await refused("m_prof", { type: "profile", before: fns }), `Pick up to ${TT.BEFORE_MAX} functions.`);
  check("  and the picker says it before the tap", src("app/onboard/AutoSetup.tsx").includes("Pick up to {BEFORE_MAX}."));
  const sells = F.fieldDef("company", "sellsTo")!;
  const inds = (F.RN_INDUSTRIES as readonly string[]).slice(0, F.SELLS_TO_MAX + 1);
  eq(`sells to: ${F.SELLS_TO_MAX} industries save`, F.cleanValue(sells, inds.slice(0, F.SELLS_TO_MAX).join("; ")).error, undefined);
  eq(`  ${F.SELLS_TO_MAX + 1} are refused with "Pick up to ${F.SELLS_TO_MAX}."`, F.cleanValue(sells, inds.join("; ")).error, `Pick up to ${F.SELLS_TO_MAX}.`);
  check("  and every place that asks says the same number", sells.hint?.includes(`up to ${F.SELLS_TO_MAX}`) && src("app/post/Seats.tsx").includes(`Pick up to ${F.SELLS_TO_MAX}.`) && src("app/post/ui.tsx").includes("Pick up to ${f.max}."));
  const proof = await EW.proofFromCases("m_prof", ["a", "b", "c"].slice(0, EW.PROOF_MAX + 1));
  eq(`proof: ${EW.PROOF_MAX + 1} cases are refused with "Pick up to ${EW.PROOF_MAX} of your cases."`, "error" in proof ? proof.error : null, `Pick up to ${EW.PROOF_MAX} of your cases.`);
}

/* ---------- searching fractionals by name: 2 letters, 20 shown, 80 per 10 minutes ---------- */
console.log(`\nSearching fractionals: ${PC.FIND_MIN} letters, ${PC.FIND_MAX} shown, ${live.FIND_PER_WINDOW} searches per 10 minutes`);
{
  const now = Date.now();
  const one = await PE.joinFind(tok("m_search"), "R", now);
  check(`one letter: no search runs (below ${PC.FIND_MIN})`, !!one && !("error" in one) && one.results.length === 0 && !one.more, one);
  check(`  and both search boxes say "Type ${PC.FIND_MIN} letters or more."`, src("app/post/ui3/JourneyInvite.tsx").includes("Type {FIND_MIN} letters or more.") && src("app/post/PeerSheets.tsx").includes("Type {FIND_MIN} letters or more."));
  const two = await PE.joinFind(tok("m_search"), "Ri", now);
  check(`${PC.FIND_MIN} letters: it runs`, !!two && !("error" in two) && two.results.length > 0, two);
  const riv = await PE.joinFind(tok("m_search"), "Rivulet", now);
  eq(`exactly ${PC.FIND_MAX} match: all ${PC.FIND_MAX} shown, nothing more to say`, riv && !("error" in riv) ? [riv.results.length, riv.more] : riv, [PC.FIND_MAX, false]);
  const brk = await PE.joinFind(tok("m_search"), "Brookfield", now);
  eq(`${PC.FIND_MAX + 1} match: ${PC.FIND_MAX} shown and more: true`, brk && !("error" in brk) ? [brk.results.length, brk.more] : brk, [PC.FIND_MAX, true]);
  check(`  both search boxes say "${PC.MORE_WORDS}" when there are more`, src("app/post/ui3/JourneyInvite.tsx").includes("{res?.more && <p className=\"jri-muted\">Type more of the name to narrow it.</p>}") && src("app/post/PeerSheets.tsx").includes("{res.more && <p className=\"pe-muted\">{MORE_WORDS}</p>}") && PC.MORE_WORDS === "Type more of the name to narrow it.");
  const T1 = Date.now();
  let last: unknown = null;
  for (let i = 0; i < live.FIND_PER_WINDOW - 1; i++) last = await PE.joinFind(tok("m_rate"), "Rivulet", T1);
  check(`below: ${live.FIND_PER_WINDOW - 1} searches run`, !!last && !("error" in (last as object)));
  const at80 = await PE.joinFind(tok("m_rate"), "Rivulet", T1);
  check(`at: the ${live.FIND_PER_WINDOW}th runs`, !!at80 && !("error" in at80), at80);
  const over = await PE.joinFind(tok("m_rate"), "Rivulet", T1);
  eq(`above: the ${live.FIND_PER_WINDOW + 1}st answers in words`, over && "error" in over ? over.error : over, PE.TOO_MANY_FINDS);
  check("  the words say when to try again, and the boxes show them", /Try again in a few minutes\./.test(PE.TOO_MANY_FINDS) && src("app/post/ui3/JourneyInvite.tsx").includes("{err}"));
  const short = await PE.joinFind(tok("m_rate"), "R", T1);
  check("  a one-letter box never counts or refuses", !!short && !("error" in short));
  const later = await PE.joinFind(tok("m_rate"), "Rivulet", T1 + 10 * MIN + 1000);
  check("10 minutes later: it runs again", !!later && !("error" in later), later);
}

/* ---------- LinkedIn's file: Home asks for it after a day ---------- */
console.log("\nLinkedIn's file: the step waits a day, then asks");
{
  const asked = T0;
  const me = { started: { note: false, network: false }, added: 0, invited: 0, linkedinRequestedAt: iso(asked) } as never;
  const net = (ms: number) => J.journeySteps(me, new Set(), {}, ms).steps.find((s) => s.key === "network")!;
  const below = net(asked + J.LINKEDIN_WAIT_MS - MIN);
  check("a minute before 24 hours: waiting, and says so", below.wait === "waiting" && /Waiting for LinkedIn\./.test(below.why), below);
  const atIt = net(asked + J.LINKEDIN_WAIT_MS);
  check("at 24 hours: due, and asks for the file", atIt.wait === "due" && /should be in by now\. Upload it/.test(atIt.why) && atIt.go === "Upload the file", atIt);
}

/* ---------- every limit's words follow the copy rules ---------- */
console.log("\nThe words at each limit");
{
  const say = [F.FIX_LIMIT_SAY, F.TRIAL_OPENS_USED, t.FIND_MISS_CAP, t.revealCapWords(25), t.FINDS_USED, PE.TOO_MANY_FINDS, AI.proposalsUsedUpWords(T0), AI.proposalsUsedUpWords(T0, true), CW.CONFIRM_WRONG_RULE, F.FIND_HINT, PC.MORE_WORDS];
  check("no em dash, no 'we', each says what to do next", say.every((s) => plain(s) && !/\bwe\b/i.test(s)), say.filter((s) => !plain(s) || /\bwe\b/i.test(s)));
}

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed (${TESTED.length} limits tested at their edges, ${REGISTERED.length} registered)`);
process.exit(failed ? 1 : 0);
