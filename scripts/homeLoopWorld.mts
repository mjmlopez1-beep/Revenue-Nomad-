/**
 * A made-up world for Home, the daily loop (scripts/test-home-loop.mts, and by hand for pictures): members at every point
 * of their year with Merlin, and the companies around them. Every company, person and token here is invented.
 *
 *   NEW    on Pro, a fractional VP of Sales on a fresh day: five companies clear the gates, two of them through someone in
 *          their LinkedIn file, one target from last week, nothing due
 *   LONG   a year in, on Pro, no calendar connected: 15 deals across every stage, some with a value and some without, late
 *          follow-ups, a reply waiting, a reply answered and quiet since, two intro asks
 *   CAL    the same deals as LONG, with a calendar Merlin reads
 *   FREE   on Free: one free pick a day, the rest described
 *   TRIAL  on the trial: every company named, still locked, 40 opens a day
 *   DAY1   on Pro, set-up just done and nothing else: no Slack, no network, no invite, no company opened
 *   AWAY   the same deals as LONG, last here 30 days ago
 *   CALM   on Pro, an ideal client nothing here fits, no deals, and every company put away this week: nothing to do
 */
import { writeFileSync } from "node:fs";
import path from "node:path";

const DAY = 86_400_000;
export const TOK = { NEW: "tok-loop-new-0001", LONG: "tok-loop-long-0001", CAL: "tok-loop-cal-00001", FREE: "tok-loop-free-0001", TRIAL: "tok-loop-trial-001", CALM: "tok-loop-calm-0001", DAY1: "tok-loop-day1-0001", AWAY: "tok-loop-away-0001" } as const;
export type Who = keyof typeof TOK;
export const ID = Object.fromEntries(Object.keys(TOK).map((k) => [k, `mem_loop_${k.toLowerCase()}`])) as Record<Who, string>;
export const ICP = { industries: ["SaaS"], employees: ["11–50", "51–200"], revenue: [] as string[], countries: ["United States"], businessModel: ["B2B"], motion: ["Sales-led"], customerSize: ["Mid-market"], dealSize: ["$15K–$50K"], salesCycle: ["30–90 days"] };
/** The companies with a leadership opening, by how long ago it was posted. */
export const PICKABLE: [string, string, string, number][] = [
  ["c_lpnorthwind", "Northwind Labs", "Head of Sales", 2],
  ["c_lpbrightline", "Brightline Health", "Fractional CRO", 3],
  ["c_lpcobaltrob", "Cobalt Robotics", "VP of Sales", 24],
  ["c_lpfernhill", "Fernhill Data", "Fractional VP Sales", 5],
  ["c_lpmapleton", "Mapleton Cloud", "Director of Sales", 12],
];
export const DEALS: [string, string][] = [
  ["c_lphalcyon", "Halcyon Freight"], ["c_lpjunipergr", "Juniper Grid"], ["c_lpalderssys", "Alder Systems"], ["c_lpquarryan", "Quarry Analytics"], ["c_lppinecrest", "Pinecrest Labs"],
  ["c_lptidewater", "Tidewater Apps"], ["c_lpashgrove", "Ashgrove Works"], ["c_lpporthaven", "Porthaven Soft"], ["c_lpwillowbk", "Willowbrook AI"], ["c_lpstonebrdg", "Stonebridge Ops"],
  ["c_lpredcliff", "Redcliff Metrics"], ["c_lpoakhaven", "Oakhaven Pay"], ["c_lpbirchwood", "Birchwood Tech"], ["c_lpcedarrow", "Cedarrow Stack"], ["c_lpemberlin", "Emberlin Cloud"],
];
/**
 * Fellow fractionals, all made up, in the directory: [id, name, function, title, invited by LONG (days ago), seats].
 * Dana has talked with LONG; Leah wrote to LONG and waits for an answer.
 */
export const PEERS: { id: string; name: string; fn: string; title: string; joined?: number; seats?: [string, boolean][]; fits?: boolean }[] = [
  { id: "mem_loop_maya", name: "Maya Chenmade", fn: "Marketing", title: "Fractional CMO", seats: [["c_lpbrightline", false]] },
  { id: "mem_loop_owen", name: "Owen Blakemade", fn: "Finance", title: "Fractional CFO", seats: [["c_lpashgrove", true]] },
  { id: "mem_loop_nadia", name: "Nadia Floresmade", fn: "RevOps", title: "Fractional RevOps lead", fits: true },
  { id: "mem_loop_theo", name: "Theo Grantmade", fn: "Customer Success", title: "Fractional CCO", seats: [["c_lpcedarrow", false]] },
  { id: "mem_loop_sofia", name: "Sofia Marinmade", fn: "Product Marketing", title: "Fractional PMM" },
  { id: "mem_loop_marcus", name: "Marcus Halemade", fn: "Marketing", title: "Fractional CMO", joined: 0, fits: true },
  { id: "mem_loop_elise", name: "Elise Tranmade", fn: "People", title: "Fractional CHRO", joined: 1 },
  { id: "mem_loop_leah", name: "Leah Novakmade", fn: "Product", title: "Fractional CPO" },
];
/** What Merlin keeps of a LinkedIn connections file (lib/paths/types.ts LinkedInRow): four made-up people. */
export const CONNECTIONS = [
  { f: "Priya", l: "Raman", c: "Northwind Labs", p: "Account Manager", d: "2023-03-04", u: "priya-made-up" },
  { f: "Lena", l: "Ortiz", c: "Juniper Grid", p: "Chief Revenue Officer", d: "2022-06-11", u: "lena-made-up" },
  { f: "Noor", l: "Salem", c: "Fernhill Data", p: "Product Manager", d: "2021-02-02", u: "noor-made-up" },
  { f: "Theo", l: "Ashby", c: "Nowhere Made Up", p: "Founder", d: "2020-02-02", u: "theo-made-up" },
];

/** The member met Priya, Lena and Noor: a LinkedIn connection alone is never in touch, and no warm path (owner, Dec 23, 2026). */
const metIn = (t0: number) => {
  const met = (name: string, email: string, title?: string) => ({ domain: email.split("@")[1], meetings: 2, first: day(t0 - 90 * DAY), last: day(t0 - 60 * DAY), people: [{ key: email, email, name, ...(title ? { title } : {}), meetings: 2, months: 1, first: day(t0 - 90 * DAY), last: day(t0 - 60 * DAY), src: ["calendar"] }] });
  return { c_lpnorthwind: met("Priya Raman", "priya@northwindlabs.example"), c_lpjunipergr: met("Lena Ortiz", "lena@junipergrid.example", "Chief Revenue Officer"), c_lpfernhill: met("Noor Salem", "noor@fernhilldata.example") };
};

const iso = (ms: number) => new Date(ms).toISOString();
const day = (ms: number) => iso(ms).slice(0, 10);

/** One stored deal (lib/pipeline.ts PipelineEntry). */
export function deal(id: string, companyId: string, stage: string, t0: number, o: { ago: number; due?: number; to?: { name: string; role: string }; value?: number; follow?: number; out?: number; source?: string; won?: Record<string, unknown>; introId?: string; channel?: string }) {
  const LINE = ["reach", "sent", "replied", "meeting", "proposal", "won"];
  const at = iso(t0 - o.ago * DAY);
  const dates: Record<string, string> = { [stage]: at };
  const via: Record<string, string> = { [stage]: "you" };
  const k = LINE.indexOf(stage);
  if (k > 1) (dates.sent = iso(t0 - (o.ago + 9) * DAY)), (via.sent = "note");
  return {
    id, companyId, stage, channel: o.channel ?? "email", to: o.to ?? {}, source: o.source ?? "record", dates, via,
    due: o.due === undefined ? null : day(t0 - o.due * DAY), follow: o.follow ?? 0, lastOut: iso(t0 - (o.out ?? o.ago) * DAY), seen: { seats: [] }, notes: [], log: [],
    ...(o.value ? { value: { amount: o.value, per: "month" } } : {}), ...(o.won ? { won: o.won } : {}), ...(o.introId ? { introId: o.introId } : {}),
    createdAt: iso(t0 - (o.ago + 10) * DAY), updatedAt: at,
  };
}

export function writeWorld(dir: string, t0 = Date.now()): void {
  const full = { industry: "SaaS", employees: "51-200", businessModel: "B2B", motion: "Inside sales", customerSize: "Mid-market", dealSize: "$15K–$50K", salesCycle: "30–90 days", hq: "Denver, CO" };
  const co = (id: string, name: string) => ({ id, fields: { name, website: `${name.toLowerCase().replace(/[^a-z]+/g, "")}.example`, ...full } });
  const person = (id: string, companyId: string, name: string, title: string) => ({ id, companyId, fields: { name, title, relationship: "Decision maker" } });
  const members = (Object.keys(TOK) as Who[]).map((k) => ({ id: ID[k], name: `${{ NEW: "Avery", LONG: "Jordan", CAL: "Casey", FREE: "Robin", TRIAL: "Morgan", CALM: "Quinn", DAY1: "Sky", AWAY: "Rowan" }[k]} Loopmade`, email: `loop-${k.toLowerCase()}@example.com`, title: "Fractional VP Sales", token: TOK[k] }));
  const seed = {
    builtAt: iso(t0 - 300 * DAY),
    members: [...members, { id: "mem_loop_dana", name: "Dana Whitmade", email: "dana.loop@example.com", title: "Fractional CFO", token: "tok-loop-dana-0001" }, ...PEERS.map((x) => ({ id: x.id, name: x.name, email: `${x.id.slice(9)}.loop@example.com`, title: x.title, token: `tok-${x.id}-01` }))],
    companies: [...PICKABLE.map(([id, name]) => co(id, name)), ...DEALS.map(([id, name]) => co(id, name))],
    engagements: [
      ...PICKABLE.map(([id, , title]) => ({ id: `e_${id.slice(2)}`, companyId: id, fields: { source: "Demand scan", role: title, function: "Sales", type: "Fractional", status: "Open role", posting: `https://jobs.example/${id}` }, verified: false })),
      // A fellow fractional who is there now: a way in nobody has to know first.
      { id: "e_lphalcyoncfo", companyId: "c_lphalcyon", verified: true, fields: { source: "Member", operator: "Dana Whitmade", role: "Fractional CFO", function: "Finance", type: "Fractional", status: "Active", start: "2025-06", end: "Ongoing" } },
      { id: "e_lpcedardana", companyId: "c_lpcedarrow", verified: true, fields: { source: "Member", operator: "Dana Whitmade", role: "Fractional CFO", function: "Finance", type: "Fractional", status: "Ended", start: "2024-02", end: "2025-01" } },
      ...PEERS.flatMap((x) => (x.seats ?? []).map(([c, now], k) => ({ id: `e_${x.id.slice(4)}${k}`, companyId: c, verified: true, fields: { source: "Member", operator: x.name, role: x.title, function: x.fn, type: "Fractional", status: now ? "Active" : "Ended", start: "2024-03", end: now ? "Ongoing" : "2025-05" } }))),
    ],
    contacts: [
      person("p_tom", "c_lpnorthwind", "Tom Marshmade", "CEO"),
      person("p_ana", "c_lphalcyon", "Ana Reyesmade", "CEO"),
      person("p_lena", "c_lpjunipergr", "Lena Ortiz", "Chief Revenue Officer"),
      person("p_ivo", "c_lpbrightline", "Ivo Brandmade", "CEO"),
      person("p_tide", "c_lptidewater", "Sana Khoury", "CEO"),
    ],
  };
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

  const D = Object.fromEntries(DEALS.map(([id]) => [id.replace("c_lp", ""), id]));
  const longDeals = (p: string) => [
    deal(`pl${p}t1`, D.halcyon, "reach", t0, { ago: 7 }),
    deal(`pl${p}t2`, D.junipergr, "reach", t0, { ago: 19 }),
    deal(`pl${p}t3`, D.tidewater, "reach", t0, { ago: 30, value: 6000 }),
    deal(`pl${p}t4`, D.ashgrove, "reach", t0, { ago: 45 }),
    deal(`pl${p}s1`, D.alderssys, "sent", t0, { ago: 21, due: 18, to: { name: "Marisol Vega", role: "CEO" }, value: 8000 }),
    deal(`pl${p}s2`, D.porthaven, "sent", t0, { ago: 9, due: 4, to: { name: "Eli Novak", role: "CEO" }, value: 5000 }),
    deal(`pl${p}s3`, D.willowbk, "sent", t0, { ago: 3, due: 0, to: { name: "June Park", role: "COO" } }),
    deal(`pl${p}s4`, D.stonebrdg, "sent", t0, { ago: 1, due: -2, to: { name: "Ola Berg", role: "CEO" } }),
    deal(`pl${p}s5`, D.redcliff, "sent", t0, { ago: 8, due: 5, to: { name: "Sam Whitlow", role: "Advisor" }, channel: "intro", introId: `pl${p}i1` }),
    deal(`pl${p}r1`, D.quarryan, "replied", t0, { ago: 1, due: -2, to: { name: "Rhea Stone", role: "CEO" }, value: 9000, out: 10 }),
    deal(`pl${p}r2`, D.pinecrest, "replied", t0, { ago: 9, due: 0, to: { name: "Ken Oduya", role: "CEO" }, follow: 1, out: 5 }),
    deal(`pl${p}m1`, D.oakhaven, "meeting", t0, { ago: 2, due: -1, to: { name: "Ira Holt", role: "CEO" }, value: 7000 }),
    deal(`pl${p}p1`, D.birchwood, "proposal", t0, { ago: 4, due: -3, to: { name: "Mina Cho", role: "CEO" }, value: 12000 }),
    deal(`pl${p}w1`, D.cedarrow, "won", t0, { ago: 60, won: { pricing: "monthly", rate: 9000, hours: null, start: day(t0 - 60 * DAY).slice(0, 7), months: null, merlin: true, at: iso(t0 - 60 * DAY) } }),
    deal(`pl${p}w2`, D.emberlin, "won", t0, { ago: 100 }),
  ];
  const longIntros = (p: string) => [
    { id: `pl${p}i1`, companyId: D.redcliff, introducer: { name: "Sam Whitlow", role: "Advisor" }, status: "asked", askedAt: iso(t0 - 8 * DAY), entryId: `pl${p}s5` },
    { id: `pl${p}i2`, companyId: null, introducer: { name: "Bea Lund", role: "Investor" }, status: "asked", askedAt: iso(t0 - 9 * DAY) },
    { id: `pl${p}i3`, companyId: null, introducer: { name: "Cal Reed", role: "Investor" }, status: "asked", askedAt: iso(t0 - 1 * DAY) },
  ];
  const pro = { proUntil: iso(t0 + 20 * DAY), paidSince: iso(t0 - 76 * DAY), subscriptionId: "sub_made_up", interval: "month" };
  // The path is behind them up to the pipeline step, so Home is the daily loop.
  const profile = { function: "Sales", onboarded: true, icp: ICP, journey: { explore: iso(t0 - 9 * DAY), invite: iso(t0 - 9 * DAY), draft: iso(t0 - 8 * DAY), slackEmail: iso(t0 - 9 * DAY) } };
  const linkedin = { at: iso(t0 - 5 * DAY), skipped: 0, rows: CONNECTIONS };
  const all = Object.keys(TOK) as Who[];
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [], values: {}, unlocks: {},
      seen: Object.fromEntries(all.map((k) => [ID[k], iso(t0 - DAY)])),
      profiles: { ...Object.fromEntries(all.map((k) => [ID[k], profile])), [ID.DAY1]: { function: "Sales", onboarded: true, icp: ICP }, ...Object.fromEntries(PEERS.map((x) => [x.id, { function: x.fn, title: x.title, onboarded: true, fractionals: true, ...(x.fits ? { icp: ICP } : {}) }])), [ID.CALM]: { ...profile, icp: { ...ICP, industries: ["Insurance"], countries: ["Canada"] } }, mem_loop_dana: { function: "Finance", onboarded: true, fractionals: true } },
      pipeline: {
        [ID.NEW]: { entries: [deal("plnew1", D.halcyon, "reach", t0, { ago: 7 })], intros: [] },
        [ID.LONG]: { entries: longDeals("l"), intros: longIntros("l") },
        [ID.CAL]: { entries: longDeals("c"), intros: longIntros("c") },
        [ID.AWAY]: { entries: longDeals("a"), intros: longIntros("a") },
      },
      // Dana and LONG have talked. Leah found LONG in the directory and waits. The one asked for an intro wrote nothing.
      conversations: [
        { id: "cvloopdana", a: ID.LONG, b: "mem_loop_dana", about: { companyId: "", engagementId: "" }, kind: "partners", messages: [{ id: "m1", by: ID.LONG, at: iso(t0 - 20 * DAY), text: "Hi Dana, open to swapping notes?" }, { id: "m2", by: "mem_loop_dana", at: iso(t0 - 19 * DAY), text: "Yes, any time." }], readAt: { a: iso(t0 - 18 * DAY) }, status: "open", createdAt: iso(t0 - 20 * DAY) },
        { id: "cvloopleah", a: "mem_loop_leah", b: ID.LONG, about: { companyId: "", engagementId: "" }, kind: "partners", messages: [{ id: "m3", by: "mem_loop_leah", at: iso(t0 - 2 * DAY), text: "Hi Jordan, we work with the same kind of companies. Open to connecting?" }], readAt: {}, status: "open", createdAt: iso(t0 - 2 * DAY) },
      ],
      inviteJoins: PEERS.filter((x) => x.joined !== undefined).map((x) => ({ by: ID.LONG, invitee: x.id, at: iso(t0 - x.joined! * DAY - 3_600_000), told: iso(t0) })),
      peers: { passes: [], teams: [], invites: [], circles: [], mutes: { [ID.CALM]: [...PEERS.map((x) => x.id), "mem_loop_dana"] }, seen: {} },
      paths: Object.fromEntries(all.filter((k) => k !== "DAY1").map((k) => [ID[k], { linkedin: k === "CALM" ? { ...linkedin, rows: CONNECTIONS.slice(3) } : linkedin }])),
      network: { ...Object.fromEntries(all.filter((k) => !["DAY1", "CALM", "FREE", "TRIAL"].includes(k)).map((k) => [ID[k], { found: iso(t0 - 5 * DAY), cal: { at: iso(t0 - DAY), companies: metIn(t0), unmatched: 0, real: 0 } }])), [ID.CAL]: { google: { email: "casey.loop@example.com", status: "ok", scopes: ["https://www.googleapis.com/auth/calendar.events.readonly"], at: iso(t0 - 5 * DAY) }, cal: { at: iso(t0 - DAY), companies: metIn(t0), unmatched: 0, real: 0 } } },
      billing: {
        members: {
          ...Object.fromEntries((["NEW", "LONG", "CAL", "CALM", "DAY1", "AWAY"] as Who[]).map((k) => [ID[k], { ...pro, trialStartedAt: iso(t0 - 90 * DAY), trialEndsAt: iso(t0 - 76 * DAY), notices: { trialEndedSeen: iso(t0), proWelcomeSeen: iso(t0) } }])),
          [ID.FREE]: { trialStartedAt: iso(t0 - 40 * DAY), trialEndsAt: iso(t0 - 26 * DAY), notices: { trialEndedSeen: iso(t0) } },
          [ID.TRIAL]: { trialStartedAt: iso(t0 - 2 * DAY), trialEndsAt: iso(t0 + 12 * DAY), notices: { trialStartedSeen: iso(t0) } },
        },
        events: [], payments: [], ended: [],
      },
      moves: { [ID.CALM]: { done: {}, snoozed: Object.fromEntries([...PICKABLE.map((x) => x[0]), ...DEALS.map((x) => x[0])].map((id) => [id, iso(t0 + 6 * DAY)])), months: {} } },
      radar: { lastRunAt: iso(t0 - 3_600_000), lastRunDay: day(t0), members: { [ID.AWAY]: { sent: {}, days: { [day(t0 - 5 * DAY)]: [{ k: "t:a1", c: "c_lpnorthwind", kind: "role", l: "Open role: Head of Sales", b: "High", w: "" }], [day(t0 - 40 * DAY)]: [{ k: "t:a2", c: "c_lpmapleton", kind: "role", l: "Open role: Director of Sales", b: "High", w: "" }] } } }, stats: { runs: 1, sent: 0, emails: 0, slack: 0, instant: 0 } },
      scan: { roles: Object.fromEntries(PICKABLE.map(([id, , , ago]) => [id, { engagementId: `e_${id.slice(2)}`, companyId: id, firstSeen: iso(t0 - ago * DAY), lastSeen: iso(t0 - DAY / 4), closedAt: null, url: `https://jobs.example/${id}`, source: "board", postedAt: iso(t0 - ago * DAY) }])) },
    }),
  );
}

export const worldEnv = (dir: string, base = "https://post.example.com"): Record<string, string> => ({
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_PUBLIC_URL: base, RN_ID_SECRET: "home-loop-test-id-secret", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1",
  RN_DIGEST: "0", RN_SCHEDULER: "0", RN_UI3: "on", RN_PATHS: "on", RN_GOOGLE: "1", RN_FREE_COMPANY: "off", RN_PODS: "1", RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_homeloop", STRIPE_WEBHOOK_SECRET: "whsec_test_homeloop", STRIPE_PRICE_MONTH: "price_month_homeloop", STRIPE_PRICE_YEAR: "price_year_homeloop",
});
export const WORLD_UNSET = ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_SIGNALS", "RN_EMAIL_REPLY_TO", "RESEND_API_KEY", "ANTHROPIC_API_KEY"];
