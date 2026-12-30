/**
 * One onboarding (owner, Dec 21, 2026, mockups A0 to A3, B1, B2, C1 to C3, D2, S1 to S3): one path on one counter, one
 * lime on Home at every step, one network ask, the four numbers nesting, Connect Slack as step 4, and the old surfaces gone.
 * In process: the journey, pathLeads and the funnel are pure; Connect Slack's "Get alerts by email" runs through the real
 * table on made-up data. Slack's own OAuth runs against its mock in scripts/test-notify.mts (set-up's welcome included).
 *
 *   npx tsx scripts/test-onboard-unified.mts
 */
import { dice } from "./dice.mjs";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { JOURNEY_ORDER, PATH_OF, journeySteps, type JourneyKey, type JourneyMe } from "../app/post/journey.ts";
import { pathLeads } from "../app/post/ui3/homePlan.ts";
import { funnelOf, funnelHead, networkPayoff, targetFits, type FunnelCo } from "../lib/marketFunnel.ts";
import { welcomeAlert, WELCOME_HEADLINE } from "../lib/notify/welcome.ts";
import type { Icp } from "../lib/tableTypes.ts";

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 400)}`}`);
}
const ROOT = path.resolve(import.meta.dirname, "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const has = (f: string) => existsSync(path.join(ROOT, f));
const count = (s: string, needle: string | RegExp) => (typeof needle === "string" ? s.split(needle).length - 1 : (s.match(new RegExp(needle, "g")) ?? []).length);

/* ---------- one counter ---------- */
console.log("\nOne counter, every route, never restarting");
check("the path is 11 steps: set-up's 3, Connect Slack, then Day 1's 7, in order", PATH_OF === 11 && JOURNEY_ORDER.join(",") === "start,work,check,slack,network,invite,explore,pipeline,unlock,draft,sent", JOURNEY_ORDER);

const base: JourneyMe = { started: { note: false, network: false }, added: 0, invited: 0 } as JourneyMe;
const at = (me: Partial<JourneyMe>) => journeySteps({ ...base, ...me } as JourneyMe);
const fresh = at({});
check("after Looks right: 3 of 11 done, next is step 4 Connect Slack", fresh.of === 11 && fresh.done === 3 && fresh.next?.key === "slack" && fresh.next.n === 4, { of: fresh.of, done: fresh.done, next: fresh.next?.key });
const later = at({ setupLater: true });
check("Not now before anything: 0 of 11, next is step 1", later.of === 11 && later.done === 0 && later.next?.key === "start" && later.next.n === 1);
const drafted = at({ setupLater: true, draft: { at: "2026-12-21" } as never });
check("Not now after answering some: 1 of 11 done, next is step 2", drafted.of === 11 && drafted.done === 1 && drafted.next?.key === "work" && drafted.next.n === 2);
check("set-up's steps keep their numbers on Home (1, 2, 3), and Day 1 starts at 5", fresh.steps.map((s) => s.n).join(",") === "1,2,3,4,5,6,7,8,9,10,11" && fresh.steps[4].key === "network");

// Every way through, to the target: each step done in turn moves the next one along by one, and the total never changes.
// Changed (owner's experience audit, Dec 21, 2026): from a target on, the next step is writing to that company (10, 11), then the email it can unlock (9).
const walk: { me: Partial<JourneyMe>; key: JourneyKey | null }[] = [
  { me: { started: { note: false, network: false, slack: "email" } as never }, key: "network" },
  { me: { started: { note: false, network: true, slack: "slack" } as never }, key: "invite" },
  { me: { started: { note: false, network: true, slack: "slack", invite: true } as never }, key: "explore" },
  { me: { started: { note: false, network: true, slack: "slack", invite: true, explored: true } as never }, key: "pipeline" },
  { me: { started: { note: false, network: true, slack: "slack", invite: true, explored: true, pipeline: true } as never }, key: "draft" },
  { me: { started: { note: false, network: true, slack: "slack", invite: true, explored: true, pipeline: true, drafted: true } as never }, key: "sent" },
  { me: { started: { note: false, network: true, slack: "slack", invite: true, explored: true, pipeline: true, drafted: true, sent: true } as never }, key: "unlock" },
  { me: { contactsUnlocked: 1, started: { note: false, network: true, slack: "slack", invite: true, explored: true, pipeline: true, drafted: true, sent: true } as never }, key: null },
];
const numbers = [5, 6, 7, 8, 10, 11, 9, 12];
let steady = true;
for (const [k, w] of walk.entries()) {
  const j = at(w.me);
  const n = j.next?.n ?? 12;
  if (j.of !== 11 || j.next?.key !== (w.key ?? undefined) || n !== numbers[k]) steady = false;
}
check("each step done moves the next on, to the target by one and then to the company's own steps, always of 11", steady);
check("Get alerts by email counts step 4 as done, like Slack", at({ started: { note: false, network: false, slack: "email" } as never }).done === 4);

const auto = src("app/onboard/AutoSetup.tsx");
const stepOf = /const STEP_OF[^=]*=\s*\{([^}]*)\}/.exec(auto)?.[1] ?? "";
const want: Record<string, number> = { start: 1, ai: 2, ask: 2, connect: 2, manual: 2, quick: 2, check: 3, review: 3, slack: 4 };
check(
  "every set-up route counts on the same bar: choose 1, any way of telling Merlin 2, the check 3, Slack 4",
  Object.entries(want).every(([k, v]) => new RegExp(`\\b${k}: ${v}\\b`).test(stepOf)),
  stepOf,
);
check("set-up draws the shared bar (SetupBar), never its own stepper", /SetupBar step=\{STEP_OF/.test(auto) && !/function Steps\(/.test(auto));
check("Looks right goes on to step 4, Connect Slack, never straight to Home", /setPhase\("slack"\)/.test(auto));
const slack = src("app/onboard/SlackStep.tsx");
check("Connect Slack is step 4 of the same bar", /<PathBar done=\{before4\} next=\{4\} step=\{4\} \/>/.test(slack));
const onboardFiles = ["app/onboard/AutoSetup.tsx", "app/onboard/AskApp.tsx", "app/onboard/SlackStep.tsx", "app/post/ui3/PathBar.tsx", "app/post/ui3/Journey.tsx", "app/post/ui3/Home.tsx"];
const restarts = onboardFiles.filter((f) => /(Step \d+ of (3|4|7|8|10)\b)|"of 3"|"of 7"|"of 10"/.test(src(f)));
check("no screen counts on its own (no 'of 3', 'of 7' or 'of 10')", restarts.length === 0, restarts);
check("Home's path card draws the same bar", /<PathBar done=\{new Set\(j\.steps/.test(src("app/post/ui3/Journey.tsx")));
const root = src("app/Root.tsx");
check("coming back from Slack reopens set-up on step 4 (interrupt and resume)", /setupSlack=/.test(root) && /setup=slack/.test(root) && /slackReturn/.test(auto));

/* ---------- one lime, one network ask ---------- */
console.log("\nOne lime on Home at every step, one network ask");
const nexts: (JourneyKey | null)[] = [...JOURNEY_ORDER, null];
// Changed (owner, Dec 22, 2026: no gate after set-up): the path leads while set-up is open and never after it. Connect Slack, the
// network and the rest wait in the loop's one closed row, in place of "More of Home opens as you go". One of two leads, never both.
const bad: unknown[] = [];
for (const next of nexts)
  for (const target of [false, true])
    for (const afterTrial of [false, true]) {
      const early = pathLeads({ next, target, afterTrial });
      const setup = !!next && JOURNEY_ORDER.indexOf(next) < JOURNEY_ORDER.indexOf("slack");
      if (early !== (setup && !target && !afterTrial)) bad.push({ next, target, afterTrial, early });
    }
check("the path leads while set-up is open, and nothing holds the day back after it", bad.length === 0, bad.slice(0, 3));
check("set-up done, Connect Slack still open: Home is the daily loop", !pathLeads({ next: "slack" }) && pathLeads({ next: "start" }) && /<HomeLoop since=/.test(src("app/post/ui3/Home.tsx")));
const jr = src("app/post/ui3/Journey.tsx");
check("the path card holds one lime, its next step's, and no button on a later one", /now \? "m-btn-primary"/.test(jr) && count(jr, "m-btn-primary") === 1 && /\{quiet \? null/.test(jr));
const home = src("app/post/ui3/Home.tsx");
const early = home.slice(home.indexOf("function EarlyHome"), home.indexOf("function LoopHome"));
check(
  "Home during set-up draws the path and none of the old cards; nothing on Home says it opens later",
  /<JourneyPanel /.test(early) && !/<Picks |<GrowTile|<FirstMove|<HomeLoop|<TrialStarted|<FreeToday|<Day1Warm/.test(early) && !/opens as you go|data-home-shut/.test(home) && /<PathRow /.test(home.slice(home.indexOf("function LoopHome"))),
);
check("the path and the cards under the loop never hold its lime", /\.lt-summary \.dl-under :is\(\.m-btn-primary, \.btn-pine, \.btn-volt\)/.test(src("app/post/ui3/homeLoop.css")));
// The page's own ranking went with its cards: the day comes from the server's one list (lib/dayList.ts), Today's moves in their order.
check("the picks come from Today's moves in the server's order, never one to skip, never padded", !/oppRank|\.sort\(/.test(home) && /return \[\.\.\.mv\.picks, \.\.\.\(after \? \[[^\]]*\] : \[\]\)\]\.flatMap/.test(src("lib/dayList.ts")) && /scored\.filter\(\(x\) => !x\.opp\.skip\)/.test(src("app/post/ui3/marketData.ts")) && !/oppRank/.test(src("app/post/ui3/marketData.ts")));

/* ---------- the four numbers ---------- */
console.log("\nThe four numbers nest");
const ICP: Icp = { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: ["United States"] };
const rnd = dice(7);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
const cos: FunnelCo[] = Array.from({ length: 600 }, (_, k) => ({
  id: `co_${k}`,
  facts: { industries: [pick(["SaaS", "Fintech", "Retail", "Healthcare"])], employees: [pick(["1–10", "11–50", "51–200", "201–500"])], countries: [pick(["United States", "Canada", "Germany"])] },
  own: rnd() < 0.02,
  hiredFn: rnd() < 0.3,
  hiredBefore: rnd() < 0.2,
  signal: rnd() < 0.25,
}));
cos.push({ ...cos[3] }); // a duplicate record never counts twice
const moveIds = [...cos.filter((c) => c.signal).slice(0, 2).map((c) => c.id), "co_not_a_target", cos[1].id];
const f = funnelOf(ICP, cos, moveIds);
const inside = (a: string[], b: string[]) => a.every((x) => b.includes(x));
check("each number sits inside the one above (target, likely, active)", inside(f.likely, f.target) && inside(f.active, f.likely), { t: f.target.length, l: f.likely.length, a: f.active.length, m: f.moves.length });
check("and the counts go down", f.target.length >= f.likely.length && f.likely.length >= f.active.length && f.target.length > 0);
check("no company counts twice, and the member's own client is never a target", new Set(f.target).size === f.target.length && !f.target.some((id) => cos.find((c) => c.id === id)!.own));
check("target companies use the same fit rule as set-up's count", f.target.length === new Set(cos.filter((c) => !c.own && targetFits(ICP, c.facts)).map((c) => c.id)).size);
check("Moves today is today's one list as given (owner retest, Dec 21, 2026: never filtered again, so Home, Needs you today and Crystal Ball agree)", f.moves.join() === [...new Set(moveIds)].join());
check("no ideal client: no matches, so nothing below them", funnelOf(null, cos, moveIds).target.length === 0 && funnelOf(null, cos, moveIds).likely.length === 0);
check("the why chips count only likely companies", f.why.hiredFn <= f.likely.length && f.why.signal === f.active.length);
check("B1's headline and the network payoff read the same target count", funnelHead(f).includes(f.target.length.toLocaleString("en-US")) && networkPayoff(f.target.length).includes(f.target.length.toLocaleString("en-US")));
check("Home's other counts live in Your market's drill-down", /Who you know there/.test(src("app/post/ui3/Market.tsx")) && !/findx/.test(home));

/* ---------- Connect Slack ---------- */
console.log("\nConnect Slack, step 4");
check("one lime Connect Slack that starts Slack's own OAuth from set-up", /export const SLACK_START = "\/api\/integrations\/slack\/start\?from=setup"/.test(slack) && /href=\{SLACK_START\}/.test(slack));
check("the real Slack logo", /<BrandLogo brand="slack"/.test(slack));
check("the line is what Merlin does on every plan, with no number and no promise of a day", /SLACK_LINE = "Merlin posts it in your Slack\."/.test(slack) && !/every morning|daily picks/i.test(slack));
check("Not on Slack? Get alerts by email, which counts as done", /Not on Slack\? Get alerts by email/.test(slack) && /journeyMark", what: "slackEmail"/.test(slack));
check("no Not now on the Slack step", /const leave = phase !== "slack" && /.test(auto) && /!leave \? null : \(\s*<button[^>]*as-later/.test(auto));
const start = src("app/api/integrations/slack/start/route.ts");
const cb = src("app/api/integrations/slack/callback/route.ts");
check("Start remembers set-up in a cookie, and the callback comes back to set-up's step 4", /from[^\n]*setup/.test(start) && /FROM_COOKIE/.test(start) && /setupSlack=\$\{/.test(cb) && /FROM_COOKIE/.test(cb));
check("nothing in the Slack step or the routes prints a token or secret", ![slack, start, cb].some((s) => /console\.(log|error)\([^)]*(token|secret|access_token|url)/i.test(s)));
// The welcome (lib/notify/welcome.ts): named on Trial and Pro, described and never named while locked (Free).
const named = welcomeAlert("https://post.example.com", { id: "c_nw", name: "Northwind Labs", hidden: false, facts: "SaaS · 140 people", signal: "lost its VP Sales in November", why: "Hired a fractional CMO before." });
check("S3: the pick is named once, as the link, and the line starts Lost its VP Sales in November.", named.headline === WELCOME_HEADLINE && named.entries?.[0].title === "Northwind Labs" && !!named.entries?.[0].link && named.entries?.[0].text === "Lost its VP Sales in November.", named.entries?.[0]);
const locked = welcomeAlert("https://post.example.com", { id: "c_secret", name: "Hidden Robotics", hidden: true, facts: "Robotics · 51–200 · Austin, TX", signal: null, why: "A leader left in November." });
check("Free: a locked pick is described, never named, and opens in Merlin", !JSON.stringify(locked).includes("Hidden Robotics") && !JSON.stringify(locked).includes("c_secret") && locked.entries?.[0].title === "A company that fits you");
check("no pick today: the short hello says when the picks come", welcomeAlert("https://post.example.com", null).headline === "Merlin is connected");

/* ---------- old surfaces gone ---------- */
console.log("\nOne onboarding system");
const gone = ["app/onboard/Setup.tsx", "app/onboard/Classic.tsx", "app/onboard/SetupKnow.tsx", "app/onboard/SetupSeats.tsx", "app/onboard/setup.css", "app/post/ui3/FinishSetup.tsx", "app/post/ui3/FirstWin.tsx", "app/post/ui3/firstWin.css"];
check("the old set-up screens, Finish setting up and the First win card are deleted", gone.every((g) => !has(g)), gone.filter(has));
check("Onboarding draws the one set-up (AutoSetup) and nothing else", /<AutoSetup \{\.\.\.p\} \/>/.test(src("app/onboard/Onboarding.tsx")) && !/Classic|SetupKnow|SetupSeats/.test(src("app/onboard/Onboarding.tsx")));
check("Home has no Finish setting up or First win card", !/FinishSetup|FirstWinCard/.test(home));
check("the old Getting started list is gone: the rail card points at the one path", !/GettingStartedList/.test(src("app/post/shell/GettingStarted.tsx")));
const appFiles = ["app/post/ui3/Home.tsx", "app/post/ui3/Journey.tsx", "app/onboard/AutoSetup.tsx", "app/onboard/AskApp.tsx", "app/onboard/SlackStep.tsx", "app/post/ui3/Market.tsx"];
check("no member-facing Finish setting up", !appFiles.some((x) => /"Finish setting up"|>Finish setting up</.test(src(x))));
check("no em dashes in the new screens", !appFiles.some((x) => src(x).includes("—")), appFiles.filter((x) => src(x).includes("—")));

/* ---------- Get alerts by email, through the real table ---------- */
async function byEmail() {
  console.log("\nGet alerts by email, through the table");
  const dir = mkdtempSync(path.join(tmpdir(), "rn-onb-"));
  writeFileSync(
    path.join(dir, "intel-seed.json"),
    JSON.stringify({
      builtAt: new Date(Date.now() - 86_400_000).toISOString(),
      members: [{ id: "mem_ana", name: "Ana Example", email: "ana.example@example.com", title: "Fractional VP Sales", token: "tok-ana-0001" }],
      companies: [{ id: "c_one", fields: { name: "One Example Co", website: "one.example" } }],
      engagements: [],
      contacts: [],
    }),
  );
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: {}, profiles: { mem_ana: { function: "Sales", onboarded: true, radarEmail: "off" } } }));
  Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1" });
  for (const k of ["RESEND_API_KEY", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT"]) delete process.env[k];
  try {
    const t = await import("../lib/table");
    const v0 = await t.buildView("tok-ana-0001");
    check("before: step 4 is open", !v0.me?.started?.slack, v0.me?.started);
    const r = await t.perform("tok-ana-0001", { type: "journeyMark", what: "slackEmail" } as never, "https://post.example.com");
    const v1 = await t.buildView("tok-ana-0001", { fresh: true });
    check("Get alerts by email turns the daily email on and counts step 4 as done", (r as { ok?: boolean }).ok !== false && v1.me?.started?.slack === "email", { r, started: v1.me?.started });
    const prof = (await t.loadState()).profiles?.mem_ana as Record<string, unknown> | undefined;
    check("and the email was off before, so it is on now", prof?.radarEmail !== "off", prof?.radarEmail);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

/* ---------- the finished step says what they picked, and it can wait (production audit, Dec 30, 2026) ---------- */
const slackStep = (me: object) => at(me as Partial<JourneyMe>).steps.find((s) => s.key === "slack")!;
for (const asks of [undefined, { on: true }] as never[]) {
  const mail = slackStep({ asks, started: { note: false, network: false, slack: "email" } });
  check(`email picked${asks ? ", with alerts" : ""}: the step is done and its words say email, never Slack`, mail.done && /by email$/.test(mail.label) && !/slack/i.test(`${mail.label} ${mail.result}`), [mail.label, mail.result]);
  const slack = slackStep({ asks, started: { note: false, network: false, slack: "slack" } });
  check(`Slack picked${asks ? ", with alerts" : ""}: its words say Slack, never email`, slack.done && /slack/i.test(`${slack.label} ${slack.result}`) && !/email/i.test(`${slack.label} ${slack.result}`), [slack.label, slack.result]);
}
check("the Slack or email step has a way past it", /data-slack-later/.test(slack) && />\s*Not now\s*</.test(slack));
check("a page with every choice on it never says one question at a time", !/one question at a time/i.test(src("app/onboard/AskApp.tsx") + auto));

byEmail()
  .catch((e) => check("Get alerts by email ran", false, (e as Error).stack))
  .finally(() => {
    console.log(`\nok: ${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  });
