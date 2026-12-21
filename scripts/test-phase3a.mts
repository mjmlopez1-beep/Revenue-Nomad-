/**
 * Phase 3a (the readiness audit's Delight and retention, items 1, 3, 4, 5 and the deal moves): on a made-up seed, in process.
 *
 *   1. A first move on Home, always: Home leads with one company (the best of today's moves, the one Merlin can
 *      draft a note for first) and one clear next tap; an empty latest day falls back to what Crystal Ball still
 *      holds (lib/movesView.ts); with nothing that fits, it says so and offers one action that creates value.
 *   2. Next best moves on open deals (lib/dealMoves.ts): only from real proposal and contract events (opened,
 *      signed, stalled N business days), at most 3, each opening a drafted follow-up the member sends themselves.
 *   3. Free's banner (app/post/display.ts freeToday): the member's own numbers today and what the trial or Pro
 *      opens, one button, never on the trial, Pro or Close, closed for the day in this browser.
 *   4. A company opened from Companies or the Companies table keeps its row and is highlighted, scrolled
 *      into view (app/post/keepOpened.ts), with reduced motion respected.
 *   5. The first note sent, first reply and first win (lib/milestones.ts): from the member's own pipeline, the
 *      furthest along first, fresh only, recorded once seen (the milestoneSeen action), reduced motion respected.
 *
 *   npx tsx scripts/test-phase3a.mts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const rd = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || detail === undefined ? "" : `\n     ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};

const DAY = 86_400_000;
const dir = mkdtempSync(path.join(tmpdir(), "rn-phase3a-"));

/* ---------- a made-up seed and state ---------- */

const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
const co = (id: string, name: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } });
const companies = [co("c_drift", "Driftwood Analytics"), co("c_lark", "Larkspur Labs"), co("c_fern", "Fernhill Foods"), co("c_quay", "Quayside Labs")];
const member = (id: string, name: string) => ({ id, name, email: `${id.slice(4)}.p3a@example.com`, title: "Fractional CMO", token: `tok-${id.slice(4)}-p3a` });
const members = [member("mem_new", "Nora New"), member("mem_snt", "Sam Sent"), member("mem_won", "Wynn Won"), member("mem_old", "Olive Old"), member("mem_deal", "Dee Deals")];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members, companies, engagements: [], contacts: [] }));

const entry = (id: string, companyId: string, dates: Record<string, string>, stage: string) => ({
  id,
  companyId,
  stage,
  channel: "email",
  to: { name: "Dana Reed", role: "CEO" },
  source: "move",
  dates,
  via: Object.fromEntries(Object.keys(dates).map((k) => [k, "you"])),
  lastOut: dates.sent ?? Object.values(dates)[0],
  due: null,
  follow: 0,
  seen: { seats: [] },
  notes: [],
  log: [],
  createdAt: Object.values(dates)[0],
  updatedAt: Object.values(dates).slice(-1)[0],
});
const send = (o: { sentAt: string; views?: string[]; signed?: string; mode?: "after" | "before"; member?: string }) => ({
  id: `snd_${Math.random().toString(36).slice(2, 8)}`,
  version: 1,
  signer: { name: "Dana Reed", email: "dana@drift.example" },
  sentAt: o.sentAt,
  expiresAt: null,
  events: [{ kind: "sent", at: o.sentAt }, ...(o.views ?? []).map((at) => ({ kind: "viewed", at }))],
  ...(o.signed ? { signed: { name: "Dana Reed", at: o.signed } } : {}),
  ...(o.mode ? { memberMode: o.mode } : {}),
  ...(o.member ? { member: { at: o.member } } : {}),
});
const proposal = (id: string, memberId: string, companyId: string, s: ReturnType<typeof send>) => ({ id, memberId, companyId, title: "Fractional CMO, Q1", version: 1, createdAt: s.sentAt, updatedAt: s.sentAt, sends: [s] });

writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: Object.fromEntries(members.map((m) => [m.id, iso(-3600_000)])),
    profiles: Object.fromEntries(members.map((m) => [m.id, { function: "Marketing", onboarded: true }])),
    pipeline: {
      // A first note sent yesterday.
      mem_snt: { entries: [entry("pl_s1", "c_drift", { sent: iso(-DAY) }, "sent")], intros: [] },
      // Sent, replied and won, all this week: the win is the one marked.
      mem_won: { entries: [entry("pl_w1", "c_drift", { sent: iso(-5 * DAY), replied: iso(-4 * DAY), won: iso(-DAY) }, "won")], intros: [] },
      // Her firsts were long ago: nothing to mark now.
      mem_old: { entries: [entry("pl_o1", "c_drift", { sent: iso(-90 * DAY), replied: iso(-80 * DAY) }, "replied")], intros: [] },
      // Three open deals with proposals out, and one with nothing out.
      mem_deal: {
        entries: [
          entry("pl_d1", "c_drift", { sent: iso(-20 * DAY), proposal: iso(-12 * DAY) }, "proposal"),
          entry("pl_d2", "c_lark", { sent: iso(-20 * DAY), proposal: iso(-12 * DAY) }, "proposal"),
          entry("pl_d3", "c_fern", { sent: iso(-20 * DAY), proposal: iso(-12 * DAY) }, "proposal"),
          entry("pl_d4", "c_quay", { sent: iso(-2 * DAY) }, "sent"),
        ],
        intros: [],
      },
    },
    proposals: [
      // Opened an hour ago: follow up today.
      proposal("pr_1", "mem_deal", "c_drift", send({ sentAt: iso(-10 * DAY), views: [iso(-3 * DAY), iso(-3600_000)] })),
      // Signed by the client, waiting on the member's countersignature.
      proposal("pr_2", "mem_deal", "c_lark", send({ sentAt: iso(-10 * DAY), views: [iso(-9 * DAY)], signed: iso(-2 * DAY), mode: "after" })),
      // Out ten days and never opened.
      proposal("pr_3", "mem_deal", "c_fern", send({ sentAt: iso(-10 * DAY) })),
    ],
  }),
);

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-not-real",
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-p3a@example.com",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_BILLING", "RN_GOOGLE"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

try {
  const T = await import("../lib/table");
  const P = await import("../lib/pipeline");
  const DM = await import("../lib/dealMoves");
  const MS = await import("../lib/milestones");
  const PA = await import("../lib/pipelineActions");
  const N = await import("../lib/pipelineNote");
  const D = await import("../app/post/display");
  const md = await import("../app/post/ui3/model");
  const HM = await import("../app/post/ui3/homeMovesModel");

  /* ---------- 1. a first move on Home, always ---------- */
  {
    const HOME = rd("app/post/ui3/Home.tsx");
    const HMs = rd("app/post/ui3/HomeMoves.tsx");
    const first = HOME.indexOf("<FirstMove");
    // The activation journey leads (CLAUDE.md, owner 2026-12-03), then the first move, before Free's banner and the panels.
    const journey = HOME.indexOf("<JourneyPanel");
    check("1. Home leads with the journey, then the first move: after the greeting, before Free's banner and the panels", journey > HOME.indexOf("<Band") && journey < first && first < HOME.indexOf("<FreeToday") && first < HOME.indexOf('className="h-cols"'));
    // leadMove: the best move Merlin can draft a note for, else the best move.
    const me = { name: "Nora New", title: "Fractional CMO", function: "Marketing", icp: null, voice: null } as never;
    const row = { id: "c1", kinds: ["role"], lines: ["Hiring a Fractional CMO"] } as never;
    const move = (id: string, d: string, extra: Record<string, unknown> = {}) => ({ m: { id, name: `Co ${id}`, hidden: false, facts: "", hiring: false, open: null, band: "High", why: "", do: d, title: "t", line: "l", find: null, way: { kind: "none" }, ...extra } as never, w: { id, row } as never });
    const role = { kind: "role", title: "Fractional CMO", posting: "https://jobs.example/1", posted: null, rate: null, hours: null };
    const list = [move("a", "record"), move("b", "reply", { way: role, open: role }), move("c", "reply", { way: role, open: role })];
    check("1. the lead is the best move with a note Merlin can draft (the second here), not simply the first", HM.leadMove(list, me)?.m.id === "b", HM.leadMove(list, me)?.m);
    check("1. with no draftable move, the best move leads; with none, nothing", HM.leadMove([move("a", "record"), move("x", "find")], me)?.m.id === "a" && HM.leadMove([], me) === null);
    check("1. a locked company never drafts (the note waits until it opens)", HM.leadMove([move("h", "open", { hidden: true, name: null })], me)?.m.id === "h");
    // Changed (production audit, Dec 21, 2026): no fitting move: the Day 1 journey's next step, never the old six-step checklist.
    const nx = { key: "network" as const, go: "Connect your network", gives: "Warm paths into companies that fit." };
    check("1. nothing fits: the journey's next step, its own button and payoff; none left, no button", JSON.stringify(HM.emptyAction(nx)) === JSON.stringify({ key: "network", label: "Connect your network", line: "Warm paths into companies that fit." }) && HM.emptyAction(null) === null);
    check("1. it says so honestly (never \"no company fits\" beside Home's count of companies to talk to), and its button runs the journey's step", /No company fits your ideal client\$\{fn \? ` and \$\{fn\}` : ""\} today\./.test(HMs) && /talkN > 0 \? `Nothing new at your \$\{talkN\}/.test(HMs) && /talkN: opps\.length/.test(HOME) && /emptyAction\(c\.start\.hidden \? null : c\.start\.card\.next\)/.test(HMs) && /c\.start\.runJourney\(a\.key\)/.test(HMs) && !/start\.six/.test(HMs) && !/"Save a list with an alert"/.test(rd("app/post/ui3/homeMovesModel.ts")));
    check("1. the old six steps are gone: no sixSteps, no start.six, no tp_six_done, no Checklist", !/sixSteps|tp_six_done|\bsix,\n/.test(rd("app/post/TradingPost.tsx")) && !/\bsix: SixSteps/.test(rd("app/post/shell/pages.tsx")) && !/export function sixSteps/.test(rd("app/post/getStarted.ts")) && !/export function Checklist/.test(rd("app/post/Guide.tsx")));
    // Changed (owner, 2026-12-16): Free's free open is Today's first move.
    check("1. one clear next tap: Review your note (the drafted note), Open your free move (Free's first move, the trial's), or the move itself", /Review your note/.test(HMs) && /Open your free move/.test(HMs) && /rowOpensFree\(me, m\.id\)/.test(HMs) && /\{m\.title\}/.test(HMs));
    check("1. the note is drafted and sent only by the member: the sheet's own buttons, then the move is logged as sent", /<NoteSheet/.test(HMs) && /onSent=\{\(channel\) =>/.test(HMs) && !/fetch\(/.test(HMs) && !/setInterval|setTimeout\([^)]*send/i.test(HMs));
    // Changed (owner, 2026-12-16): Free sees moves 2 and 3 described, each with its unlock, and Free leads with its free move.
    check("1. its moves leave Needs you today (never twice), Free's locked moves show with their unlock, and Free leads with its free move", /if \(lead && w\.id === lead\.w\.id\) continue;/.test(HOME) && /unlock: true/.test(HOME) && /<UnlockCoButton i=\{m\.i\} crystal/.test(HOME) && /x\.w\.id === wire\?\.free/.test(HOME));
    check("1. an empty latest day falls back to what Crystal Ball still holds (the list onboarding showed), a day of moves done stays done", /if \(rv\.ready && !\(rv\.rows\.length && !open\.length\)\)/.test(rd("lib/movesView.ts")) && /radarView\(token, null, new Date\(nowMs\)\.toISOString\(\), "auto"\)/.test(rd("lib/movesView.ts")));
  }

  /* ---------- 2. next best moves on open deals ---------- */
  {
    const NOW = Date.parse("2026-12-02T15:00:00Z"); // a Wednesday
    check("2. business days skip the weekend: Friday to Wednesday is 3", DM.businessDaysSince("2026-11-27T10:00:00Z", NOW) === 3 && DM.businessDaysSince("2026-12-02T01:00:00Z", NOW) === 0 && DM.businessDaysSince("2026-11-29T10:00:00Z", NOW) === 3);
    const rec = (id: string, name: string | null, stage: string, paper: Record<string, unknown> | null) => ({ id, company: `c_${id}`, name, stage, paper: paper ? { kind: "proposal", id: `pr_${id}`, title: "T", state: "", log: [], ...paper } : undefined }) as never;
    const list = [
      rec("a", "Driftwood", "proposal", { tone: "live", sentAt: "2026-11-20T10:00:00Z", openedAt: "2026-12-02T09:00:00Z", opens: 2 }),
      rec("b", "Larkspur", "proposal", { tone: "live", sentAt: "2026-11-20T10:00:00Z", opens: 0, openedAt: null }),
      rec("c", "Fernhill", "proposal", { tone: "you", sentAt: "2026-11-20T10:00:00Z", opens: 1, openedAt: "2026-11-21T10:00:00Z", signedAt: "2026-11-30T10:00:00Z" }),
      rec("d", "Quayside", "proposal", { tone: "live", sentAt: "2026-11-20T10:00:00Z", opens: 1, openedAt: "2026-11-24T10:00:00Z" }),
      rec("e", "Won Co", "won", { tone: "live", sentAt: "2026-11-01T10:00:00Z", opens: 0 }),
      rec("f", "Drafty", "proposal", { tone: "draft" }),
      rec("g", "Closed", "proposal", { tone: "closed", sentAt: "2026-11-01T10:00:00Z" }),
      rec("h", "Fresh", "proposal", { tone: "live", sentAt: "2026-12-01T10:00:00Z", opens: 0 }),
      rec("i", "NoPaper", "meeting", null),
    ];
    const out = DM.dealMoves(list, NOW);
    check("2. at most 3, best first: a signature waiting on you, then an open today, then a stalled paper", out.length === 3 && out.map((x) => x.kind).join(",") === "countersign,opened,stalled", out);
    const opened = out.find((x) => x.kind === "opened")!;
    check('2. "Your proposal to Driftwood was opened. Follow up today?" with a Follow up that opens the drafted follow-up', opened.title === "Your proposal to Driftwood was opened. Follow up today?" && opened.act === "followup" && opened.label === "Follow up" && opened.line === "Opened Dec 2, twice in all. Not signed yet.", opened);
    const all = DM.dealMoves(list, NOW, 9);
    check("2. only real events: a draft, a closed paper, a won deal, a deal with no paper and one sent yesterday give no move", !all.some((x) => ["f", "g", "e", "i", "h"].includes(x.id)) && all.length === 4, all.map((x) => [x.id, x.kind]));
    check("2. stalled N business days says how many, and never opened says so", all.find((x) => x.id === "d")?.title === "Your proposal to Quayside hasn't moved in 6 business days. Check in?" && all.find((x) => x.id === "b")?.title === "Your proposal to Larkspur hasn't been opened in 8 business days. Nudge them?", all.map((x) => x.title));
    check("2. a signature waiting on the member opens the paper, a fully signed one on an open deal opens the deal", all.find((x) => x.id === "c")?.act === "paper" && DM.dealMoves([rec("z", "Zed", "proposal", { tone: "done", signedAt: "2026-12-01T10:00:00Z" })], NOW)[0]?.act === "deal");
    check("2. a locked company is never named: the words say a company in your pipeline", /a company in your pipeline/.test(DM.dealMoves([rec("y", null, "proposal", { tone: "live", sentAt: "2026-11-02T10:00:00Z", opens: 0 })], NOW)[0]?.title ?? ""));
    // The events come from the member's own proposals (papersFor), on the made-up state.
    const s = await T.loadState();
    const papers = PA.papersFor(s, "mem_deal", Date.now());
    const p1 = papers.get("c_drift");
    const p2 = papers.get("c_lark");
    const p3 = papers.get("c_fern");
    check("2. a proposal's events: when it went, the last open and how many, the client's signature", !!p1 && p1.opens === 2 && p1.openedAt === iso(-3600_000) && !!p1.sentAt && p2?.tone === "you" && p2?.signedAt === iso(-2 * DAY) && p3?.opens === 0 && p3?.openedAt === null, { p1, p2, p3 });
    check("2. another member's proposals never count", PA.papersFor(s, "mem_snt", Date.now()).size === 0);
    const view = await PA.pipelineViewFor("tok-deal-p3a");
    const mv = DM.dealMoves(view?.entries ?? []);
    check("2. on the member's pipeline: Larkspur waits on the countersignature, Driftwood was opened, Fernhill was never opened", mv.map((x) => [x.kind, x.company]).join(";") === `countersign,${T.tableInternals.pubId("c_lark")};opened,${T.tableInternals.pubId("c_drift")};unopened,${T.tableInternals.pubId("c_fern")}`, mv);
    // The drafted follow-up: the member's own words to edit, about the proposal or the agreement, never that Merlin saw them open it.
    const fu = N.draftFollowUp({ to: "Dana Reed", company: "Driftwood", stage: "proposal", channel: "email", days: 4, follow: 0, me: { first: "Nora", name: "Nora New", fn: "Marketing" } });
    const fc = N.draftFollowUp({ to: "Dana Reed", company: "Driftwood", stage: "proposal", channel: "email", days: 4, follow: 0, me: { first: "Nora", name: "Nora New", fn: "Marketing" }, paper: "contract" });
    check("2. the follow-up is about the proposal (or the agreement), and never says it was seen opened", /proposal I sent/.test(fu.body) && /agreement I sent/.test(fc.body) && fc.subject === "The agreement for Driftwood" && !/open(ed)? it|saw you/i.test(fu.body + fc.body), { fu, fc });
    const HMs = rd("app/post/ui3/HomeMoves.tsx");
    const FUS = rd("app/post/FollowUpSheet.tsx");
    check("2. Home's button opens the drafted follow-up (FollowUpSheet), which sends only on the member's own tap", /<FollowUpSheet/.test(HMs) && /if \(d\.act === "followup"\) return setOpen\(d\);/.test(HMs) && /approve\.go\(/.test(FUS) && /onClick=\{approveIt\}|approveIt\(\)/.test(FUS));
    check("2. Home shows them above the first move, and a follow-up they cover isn't listed twice", rd("app/post/ui3/Home.tsx").indexOf("<DealMoves") < rd("app/post/ui3/Home.tsx").indexOf("firstInStep ? journey : bestTop ? <FirstMove") && /filter\(\(d\) => !dealCos\.has\(d\.company\)(\)| &&)/.test(rd("app/post/ui3/Home.tsx")));
  }

  /* ---------- 3. Free's banner ---------- */
  {
    const base = { credits: 12, earned24h: 5, earnCap: 25 };
    const free = { ...base, plan: { name: "free", hadTrial: false } as never, crystal: "one" as const };
    const w = D.freeToday(free, "Crystal Ball");
    const tile = (x: typeof w, k: string) => x?.tiles.find((t) => t.key === k);
    check("3. Free: three bite-sized tiles, from the member's own numbers (1 free move, 12 credits, 20 to earn)", !!w && w.tiles.map((t) => `${t.n} ${t.label}`).join("|") === "1 free move today|12 credits|20 to earn today" && tile(w, "crystal")!.tip === "Today's first move opens free, with all but rates, emails and phones." && tile(w, "earn")!.tip === "Up to 20 more credits to earn today by adding what you know.", w);
    check("3. one short line of what credits buy, and one button to the trial (what it opens in its title)", !!w && w.buys === "A company opens for 3 credits, an email or phone for 1." && w.button === "Start your free trial" && w.tip === "The trial opens up to 40 companies a day in full, free.", w);
    const used = D.freeToday({ ...base, credits: 1, earned24h: 25, plan: { name: "free", hadTrial: true } as never, crystal: "used" }, "Crystal Ball");
    check("3. after the day's free company and the day's earning, it says so; after a trial, the Pro button", !!used && used.tiles.map((t) => `${t.n} ${t.label}`).join("|") === "0 free moves left today|1 credit|0 left to earn today" && tile(used, "crystal")!.tip === "Today's first move is open. Tomorrow's opens free too." && tile(used, "earn")!.tip === "Today's 25 credits are earned. Earning opens again tomorrow." && /^Pro opens every company/.test(used.tip) && used.button === "Open every company with Pro", used);
    const trial = D.freeToday({ ...base, plan: { name: "trial" } as never, proOpens: { left: 40, of: 40 } }, "Crystal Ball");
    const pro = D.freeToday({ ...base, plan: { name: "pro", tier: "pro" } as never, openAll: true }, "Crystal Ball");
    const close = D.freeToday({ ...base, plan: { name: "pro", tier: "close" } as never, openAll: true }, "Crystal Ball");
    const off = D.freeToday({ ...base }, "Crystal Ball");
    check("3. never on the trial, Pro, Close, or with billing off", trial === null && pro === null && close === null && off === null);
    const HMs = rd("app/post/ui3/HomeMoves.tsx");
    check("3. closed for today in this browser (the day's key, every storage call in try/catch), back tomorrow", /localStorage\.getItem\(FREE_OFF_KEY\) === today\(\)/.test(HMs) && /try \{\s*localStorage\.setItem\(FREE_OFF_KEY, today\(\)\);/.test(HMs) && /Hide for today/.test(HMs));
    check("3. one button (the plans for the card's own state, button audit #23), and no counts but the member's", (HMs.slice(HMs.indexOf("export function FreeToday"), HMs.indexOf("/* ---------- a first's moment")).match(/m-btn-primary/g) ?? []).length === 1 && /openPlans\(w\.plans\)/.test(HMs) && w?.plans === "trial" && used?.plans === "locked");
  }

  /* ---------- 4. an opened company keeps its place and is shown again ---------- */
  {
    const rows = ["a", "b", "c", "d"].map((id) => ({ id }));
    const resorted = [{ id: "b" }, { id: "c" }, { id: "d" }, { id: "a" }];
    check("4. the opened row stays where it was while the list sorts again", md.keepPlace(resorted, (r) => r.id, new Map([["a", 0]])).map((r) => r.id).join("") === "abcd" && md.keepPlace(rows, (r) => r.id, new Map()).length === 4);
    const TG = rd("app/post/ui3/Targets.tsx");
    const WB = rd("app/post/workbench/CompaniesWorkbench.tsx");
    const KO = rd("app/post/keepOpened.ts");
    check("4. Companies: opened in its row it is highlighted; opened to its page, it is shown again on the way back", /useFlashRow\("targets", rows\.length > 0\)/.test(TG) && /onOpened=\{\(away\) => \(away \? markOpened\("targets", r\.i\.c\.id\) : flash\(r\.i\.c\.id\)\)\}/.test(TG) && /data-row=\{i\.c\.id\}/.test(TG) && /row-flash/.test(TG));
    check("4. the Companies table: the opened row keeps its place (keepPlace) and is highlighted (rowClass)", /keepPlace\(colSort\.rows, \(r\) => r\.key, pinned\)/.test(WB) && /markOpened\(`wb\.\$\{type\}`, r\.key\)/.test(WB) && /"row-flash"/.test(WB) && /"wb-opened"/.test(WB));
    check("4. scrolled into view only when off screen, gliding unless the member asked for reduced motion", /prefers-reduced-motion: reduce/.test(KO) && /behavior: reduced\(\) \? "auto" : "smooth"/.test(KO) && /block: "center"/.test(KO));
    check("4. the highlight fades, and is still with reduced motion", /\.u3p \.m-tr\.row-flash \{ animation: u3-row-flash/.test(rd("app/post/ui3/pages.css")) && /prefers-reduced-motion: reduce\) \{\s*\.u3p \.m-tr\.row-flash \{ animation: none/.test(rd("app/post/ui3/pages.css")) && /tr\.row-flash td \{ animation: none/.test(rd("app/post/workbench/workbench.css")));
  }

  /* ---------- 5. firsts ---------- */
  {
    const now = Date.now();
    const e = (dates: Record<string, string>) => ({ companyId: "c1", dates });
    check("5. nothing in the pipeline, nothing to mark", MS.milestoneDue([], undefined, now) === null && MS.milestoneDue(undefined, undefined, now) === null);
    check("5. a first note sent this week", MS.milestoneDue([e({ sent: iso(-DAY) })], undefined, now)?.kind === "sent");
    check("5. the furthest along first: a win outranks a reply and a note", MS.milestoneDue([e({ sent: iso(-3 * DAY), replied: iso(-2 * DAY) }), { companyId: "c2", dates: { won: iso(-DAY) } }], undefined, now)?.kind === "won");
    check("5. a reply counts from a later stage too (a meeting after it)", MS.milestoneDue([e({ meeting: iso(-DAY) })], { sent: iso(-DAY) }, now)?.kind === "replied");
    check("5. seen once, never again", MS.milestoneDue([e({ sent: iso(-DAY) })], { sent: iso(-1000) }, now) === null);
    check("5. a first long ago gets no moment today", MS.milestoneDue([e({ sent: iso(-30 * DAY) })], undefined, now) === null);
    check("5. it is the first: the earliest date across the pipeline", MS.milestoneDue([e({ sent: iso(-DAY) }), { companyId: "c0", dates: { sent: iso(-3 * DAY) } }], undefined, now)?.companyId === "c0");
    check("5. seeing one marks the firsts before it", JSON.stringify(Object.keys(MS.milestonesSeen({}, "replied", "x")).sort()) === '["replied","sent"]' && !("won" in MS.milestonesSeen({}, "replied", "x")));
    // On the made-up state: the member's own Me, the action, and nothing for anyone else.
    const v = (tok: string) => T.buildView(tok);
    const snt = (await v("tok-snt-p3a")).me!;
    const won = (await v("tok-won-p3a")).me!;
    const old = (await v("tok-old-p3a")).me!;
    const nw = (await v("tok-new-p3a")).me!;
    check("5. Sam's first note, Wynn's first win (it outranks the rest), none for Olive (long ago) or Nora (nothing yet)", snt.milestone?.kind === "sent" && snt.milestone.company === T.tableInternals.pubId("c_drift") && won.milestone?.kind === "won" && old.milestone === null && nw.milestone === null, { snt: snt.milestone, won: won.milestone, old: old.milestone, nw: nw.milestone });
    const r = await T.perform("tok-won-p3a", { type: "milestoneSeen", kind: "won" } as never, "https://post.example.com");
    const after = (await v("tok-won-p3a")).me!;
    const s2 = await T.loadState();
    const marks = (s2.profiles as Record<string, { milestones?: Record<string, string> }>).mem_won?.milestones ?? {};
    check("5. recorded once shown: it and the firsts before it, and the action's Me clears it", (r as { me?: { milestone?: unknown } }).me?.milestone === null && after.milestone === null && !!marks.won && !!marks.replied && !!marks.sent, { r: (r as { me?: unknown }).me, marks });
    check("5. Sam's moment is still his to see", (await v("tok-snt-p3a")).me!.milestone?.kind === "sent");
    let refused = false;
    try {
      await T.perform("tok-snt-p3a", { type: "milestoneSeen", kind: "everything" } as never, "https://post.example.com");
    } catch {
      refused = true;
    }
    check("5. an unknown first is refused", refused);
    const HMs = rd("app/post/ui3/HomeMoves.tsx");
    check("5. Home marks it with a small moment once: recorded on show, kept until closed, no confetti", /type: "milestoneSeen", kind: ms\.kind/.test(HMs) && /<Firsts me=\{me\} pipe=\{pipe\} \/>/.test(rd("app/post/ui3/Home.tsx")) && !/confetti/i.test(HMs) && /role="status"/.test(HMs));
    check("5. its motion is one short rise and one twinkle, and none with reduced motion", /\.u3p \.h-firsts \{[^}]*animation: u3-rise \.5s ease-out both/.test(rd("app/post/ui3/pages.css")) && /u3-twinkle 1\.1s ease-out \.2s 1 both/.test(rd("app/post/ui3/pages.css")) && /\.u3p \.h-firsts, \.u3p \.h-firsts \.hfs-ic svg \{ animation: none; \}/.test(rd("app/post/ui3/pages.css")));
    check("5. the words: first note, first reply, first win", /Your first note is out, to/.test(HMs) && /Your first reply, from/.test(HMs) && /Your first win:/.test(HMs) && /: "Your first win\."/.test(HMs) && /: "Your first note is out\."/.test(HMs));
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// Home on Free always says so: the title band's eyebrow carries "Free plan" (the day banner can be hidden for the day, and shows only after load).
check("Home's title band says Free plan for a Free member, always", /eyebrow=\{planKind\(me\) === "free" \? `\$\{today\} · Free plan` : today\}/.test(readFileSync(path.join(import.meta.dirname, "..", "app/post/ui3/Home.tsx"), "utf8")));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
