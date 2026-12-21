/**
 * The a100 audit's onboarding fixes (2026-12-06, team onb):
 *
 *   npx tsx scripts/test-onbfix.mts      exits 1 on any failure
 *
 *   1  a typed name or website is the company on file (name, website, www, any case), never a second company; the
 *      field suggests as you type and settles on the one company a name starts, waiting for Merlin's answer
 *   2  set-up never pays for typed names: seats wait to be confirmed, and the earn line says so
 *   3  the function pickers show every function and say "Pick up to 3" the moment a tap meets the limit
 *   4  Home's first move is never the member's own client, and at the trial's cap it needs no open or says the cap
 *   5  one Getting started list and one count; step 1's screen (Crystal Ball) has Add to pipeline
 *   6  sign-in names the link and the 6-digit code, and the code box shows from the start
 *
 * No server and no network: lib/table.ts runs in process on a made-up seed in a temporary data folder,
 * removed at the end. Every person and company is made up.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 600)}`);
};
const src = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
/** A file's code without its comments, so a check reads what runs. */
const code = (p: string) => src(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const HOUR = 3_600_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(NOW + ms).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-onbfix-"));

const co = (id: string, name: string, site: string) => ({ id, fields: { name, website: site, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } });
const companies = [
  co("c_quill", "Quill Analytics", "quill.example"),
  co("c_cop", "Copperleaf Logistics", "copperleaf.example"),
  co("c_harb", "Harborline Pay", "harborline.example"),
  co("c_tw1", "Twinpeak Labs", "twinpeak.example"),
  co("c_tw2", "Twinpeak Foods", "twinpeakfoods.example"),
];
const engagements = [{ id: "e_cop", companyId: "c_cop", verified: false, fields: { source: "Seat scan", role: "Fractional CFO", function: "Finance", type: "Fractional", start: "2025-01", status: "Active", end: "Ongoing" } }];
const members = [{ id: "mem_ona", name: "Ona Newfield", email: "ona.newfield@example.com", title: "", token: "tok-ona-ob" }];
const seed = { builtAt: iso(-60 * 24 * HOUR), members, companies, engagements, contacts: [] };
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: {}, profiles: {} }));

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-not-real",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_BILLING", "RN_DIGEST", "RN_GOOGLE"]) delete process.env[k];

async function main() {
  const T = await import("../lib/table");
  const CM = await import("../app/ui/companyMatch");
  const FV = await import("../app/onboard/firstView");
  const SM = await import("../app/onboard/setupModel");
  const HM = await import("../app/post/ui3/homeMovesModel");
  const J = await import("../app/post/journey");
  const PL = await import("../app/onboard/profileLink");
  check("set-up's step count never goes back: choosing how to build is still step 1, before the step-by-step's Step 1 of 3", /<Steps at=\{1\} \/>\s*<span className="m-eyebrow forest">Build your ideal client<\/span>\s*<h1[^>]*>\s*How do you want to build it\?/.test(code("app/onboard/AutoSetup.tsx")));
  {
    // Stress test (Dec 21, 2026): "A first look" rows opened on the same facts and cut the evidence off behind them.
    const v = (x: string) => ({ s: "value", v: x });
    const row = SM.lookRow({ c: { id: "c1", name: "", hidden: true, cells: { industry: v("Fintech"), employees: v("51–200"), revenue: v("$5M–$20M") } }, fnState: { hired: ["Marketing", "Finance"] } } as never);
    check("A first look: the evidence leads, the company's few facts under it, no revenue", row.head === "Hired fractional Marketing and Finance" && row.sub === "Fintech · 51–200 people", row);
    check("A first look draws lookRow's headline and line", /<strong>\{look\.head\}<\/strong>/.test(code("app/onboard/Setup.tsx")));
  }
  // Stress test (Dec 21, 2026): a website that is not LinkedIn, pasted in the LinkedIn step, advanced to an empty form.
  check("profile link: another site in the LinkedIn step is named as not LinkedIn, and stops there", PL.linkSay("linkedin", "acme.com/about") === PL.LINK_NOT_LINKEDIN && PL.linkSay("linkedin", "https://www.linkedin.com/company/acme") === PL.LINK_NOT_LINKEDIN && PL.linkSay("linkedin", "not a link") === PL.LINK_SHAPE);
  check("profile link: a LinkedIn profile, any form, passes", [ "linkedin.com/in/sam-rivera", "https://www.linkedin.com/in/sam-rivera/", "uk.linkedin.com/in/sam" ].every((l) => PL.linkSay("linkedin", l) === null) && PL.linkSay("linkedin", "") === null);
  check("profile link: the Revenue Nomad step takes only a revenuenomad.com link", PL.linkSay("rn", "revenuenomad.com/operators/sam") === null && PL.linkSay("rn", "linkedin.com/in/sam") === PL.LINK_NOT_RN);
  check("profile link: Find my clients checks the link for its way in first", /if \(linkSay\(way, link\)\) \{/.test(code("app/onboard/AutoSetup.tsx")));
  const TF = await import("../lib/tableFields");
  const TOK = "tok-ona-ob";
  const act = (a: Record<string, unknown>) =>
    T.perform(TOK, a as never, "https://post.example.com").then(
      (r) => ({ ok: true as const, r }),
      (e) => ({ ok: false as const, e: String(e) }),
    );
  const seat = { status: "Ended", function: "Finance", operator: "Ona Newfield", start: "2024-01", end: "2025-06" };
  const add = (company: string, extra: Record<string, unknown> = {}) => act({ type: "add", company, newEngagement: true, engagementFields: seat, operatorMemberId: "me", ...extra });
  const coCount = async () => (await T.loadState()).companies?.length ?? 0;

  /* ---------- 1. one company, never a duplicate ---------- */
  const quill = await T.companyMatches(TOK, "quill");
  check('1. "quill" suggests the company on file (Quill Analytics), described while locked', quill.length === 1 && quill[0].name === null && quill[0].industry === "SaaS", quill);
  check('1. ...its whole name starts with "quill", but that is not its whole name', quill[0]?.starts === true && quill[0]?.exact === false);
  check("1. a name that only starts a company on file is asked about, never settled on (re-audit R2)", JSON.stringify(CM.settleOnFile(quill)) === JSON.stringify({ ask: true }));
  const whole = await T.companyMatches(TOK, "quill analytics");
  const settled = CM.settleOnFile(whole);
  check("1. the whole name, any case, settles on the company on file", whole[0]?.exact === true && !!settled && "pick" in settled && settled.pick.id === quill[0].id, settled);
  const bySite = await T.companyMatches(TOK, "www.Quill.example");
  check("1. a website typed finds the company on file at that website, as the exact match", bySite.length === 1 && bySite[0].id === quill[0].id && bySite[0].exact === true, bySite);
  const logist = await T.companyMatches(TOK, "logist");
  check("1. a word inside a name is suggested, but never settled on silently", logist.length === 1 && logist[0].starts === false && CM.settleOnFile(logist) === null, logist);
  const twins = await T.companyMatches(TOK, "twinpeak");
  check("1. two companies a name starts: the field asks, never a guess", twins.length === 2 && JSON.stringify(CM.settleOnFile(twins)) === JSON.stringify({ ask: true }), twins);
  check("1. ...in words", /Pick yours from the list, or add it as you typed it\./.test(CM.PICK_ONE_SAY));
  check("1. nothing on file: taken as typed (never refuse a reasonable entry)", CM.settleOnFile(await T.companyMatches(TOK, "zzzzz")) === null);
  check("1. a locked company reads by its facts, never its name", CM.lockedWords({ industry: "SaaS" }) === "A SaaS company" && CM.lockedWords({ industry: null }) === "A company on Merlin");

  const before = await coCount();
  const picked = await add("A SaaS company", { companyId: quill[0].id });
  check("1. an add by the id picked from the list lands on Quill Analytics, no second copy", picked.ok && (await coCount()) === before, picked);
  // Re-audit R1: a locked company picked from the list (named nowhere) stays locked until the seat is confirmed.
  {
    const st = await T.loadState();
    const p = (st.pendingSeats ?? []).find((x) => x.memberId === "mem_ona");
    check("R1. the seat waits, marked picked while locked", !!p && p.blind === true, st.pendingSeats);
    const again = await T.companyMatches(TOK, "quill");
    check("R1. ...and the company still reads by its facts, never its name", again[0]?.name === null && again[0]?.website === null, again);
    check("R1. ...and the member is told why", picked.ok && /The company opens for you once another member confirms it, or an admin checks it\./.test(String((picked.r as { message?: string })?.message ?? JSON.stringify(picked.r))), picked);
  }
  // Second-account test, 2026-12-12: in set-up, with billing live and the trial about to start, the field names the
  // companies on file (the trial's view names them a minute later), never their website. Billing off: still described.
  {
    const BILL = { RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: "whsec_made_up", STRIPE_PRICE_MONTH: "price_m", STRIPE_PRICE_YEAR: "price_y" };
    Object.assign(process.env, BILL);
    const named = await T.companyMatches(TOK, "twinpeak");
    for (const k of Object.keys(BILL)) delete process.env[k];
    check("1b. set-up before the trial: a partial name suggests companies on file by name, no website", named.length === 2 && named.every((m) => !!m.name && /twinpeak/i.test(m.name) && m.website === null), named);
    const off = await T.companyMatches(TOK, "twinpeak");
    check("1b. ...and with billing off (no trial ahead) they are described, never named", off.every((m) => m.name === null), off);
  }
  check("1. the exact name in any case is the company on file", (await add("HARBORLINE PAY")).ok && (await coCount()) === before);
  check("1. a website with www, any case, is the company on file", (await add("WWW.Copperleaf.example")).ok && (await coCount()) === before);
  check("1. a website with https and a path is the company on file", (await add("Twinpeak", { website: "https://www.twinpeak.example/about" })).ok && (await coCount()) === before);
  check("1. a genuinely new company is added (never refuse a reasonable entry)", (await add("Fernhollow Studio")).ok && (await coCount()) === before + 1);

  const field = code("app/ui/CompanyField.tsx");
  const auto0 = () => code("app/onboard/AutoSetup.tsx");
  check("1. the field asks Merlin for on-file matches as you type", /\/api\/table\/lookup\?name=/.test(field));
  check("1. leaving the field waits for Merlin's answer before taking a name as typed", /const settle = async \(\) =>/.test(field) && /settleOnFile\(namedOnFile\(await askFile\(nq\)\)\)/.test(field));
  check("1. Enter waits for that answer too", /nameQ\.length >= 3 && !Array\.isArray\(fileRef\.current\[nameQ\]\)\) void enterLate\(\)/.test(field) && /const list = await askFile\(nameQ\);/.test(field));
  // Fix3 #1: "sale" + Enter added a chip "A company on Merlin", because locked matches led the suggestions, described.
  {
    const locked = [0, 1, 2].map((k) => ({ id: `c${k}`, name: null, website: null, industry: null, employees: null, starts: true, exact: false }));
    const dir = [{ name: "Salesforce", domain: "salesforce.com" }];
    const o = CM.fieldOptions({ text: "sale", host: null, onFile: locked, known: [], directory: dir });
    check('1. "sale" with only locked companies on file: Enter takes Salesforce, never "A company on Merlin"', o[0]?.name === "Salesforce" && o.every((x) => !/company on Merlin|^An? .* company$/.test(x.name)) && o[o.length - 1].name === "sale", o);
    const mixed = CM.fieldOptions({ text: "sale", host: null, onFile: [locked[0], { ...locked[1], id: "c9", name: "Salebright", website: "salebright.example" }], known: [{ name: "Wholesale Works", domain: null }, { name: "Hidden Sale", domain: null, hidden: true }], directory: dir });
    check("1. named matches come first: on Merlin by name, the member's own, then well-known ones, then the words typed", mixed.map((x) => x.name).join("|") === "Salebright|Wholesale Works|Salesforce|sale", mixed.map((x) => x.name));
    // Stress test (Dec 21, 2026): the field briefly offered to add a company as new before its match on file landed.
    const wait = CM.fieldOptions({ text: "Quill Analytics", host: null, onFile: null, known: [], directory: [], waiting: true });
    const wsite = CM.fieldOptions({ text: "www.quill.example", host: "quill.example", onFile: null, known: [], directory: [], siteName: "quill.example", waiting: true });
    check("1. while Merlin's answer is on its way, no \"add it\" row, by name or by website", wait.length === 0 && wsite.length === 0, [wait, wsite]);
    check("1. Find your seats: \"Use\" waits for Merlin's answer too", /\{exact \|\| asking \? null/.test(code("app/onboard/FindSeats.tsx")) && /const asking = fq\.length >= 3 && !onFile\[fq\]/.test(code("app/onboard/FindSeats.tsx")));
    check("1. the field waits on a website's match too, and settles on the company on file there", /const waiting = \(fileQ\.length >= 3/.test(field) && /namedOnFile\(await askFile\(host\)\)\[0\]/.test(field));
    check("1. no suggestion is a company the member cannot identify", CM.namedOnFile(locked).length === 0 && mixed.every((x) => x.name.length > 0));
    check("1. a brand-new name is offered as typed, first (never refused)", CM.fieldOptions({ text: "Zzyzx Fabrication", host: null, onFile: [], known: [], directory: [] })[0]?.sub === "Add it as you typed it");
    check("1. a website is taken in any form", CM.fieldOptions({ text: "www.zzyzx.example", host: "zzyzx.example", siteName: "Zzyzx", onFile: null, known: [], directory: [] })[0]?.website === "zzyzx.example");
    check("1. the field draws no locked row and hands on no locked chip", !/lockedWords\(m\)/.test(field) && !/locked: true/.test(field));
    check("1. set-up names a client typed by its whole name through the lookup by exact name", /findCompany\(v\.name\)\)\?\.recs\.find\(\(c\) => c\.found && !c\.hidden && c\.id === on\.pick\.id\)/.test(auto0()));
    // fix3 #7: "Three quick questions" kept nothing a reload could bring back, so every company typed was gone.
    {
      const a = auto0();
      const f = code("app/ui/CompanyField.tsx");
      check("7. the picked companies and the words still in each box are kept with the rest of set-up", /writeKept\(\{ id: me\.id, phase, roles, link, fn, country, picks, hide, drafted, quick, quickText \}\)/.test(a) && /init\?\.quick\?\.\[k\] \?\? null/.test(a) && /init\.quickText\[k\]/.test(a));
      check("7. each box starts with its kept words and tells set-up as they change", /draft=\{quickText\[k\]\}/.test(a) && /onDraft=\{/.test(a) && /useState\(draft \?\? ""\)/.test(f) && /tell\.current\?\.\(text\)/.test(f));
      check("7. Continue takes a box with words and no pick as typed, never drops it", /q \?\? typedCompany\(quickText\[k\] \?\? ""\)/.test(a));
      check("7. typed words read as the member meant them: a name, or the company at a website", JSON.stringify([CM.typedCompany("  Zzyzx Fabrication "), CM.typedCompany("www.zzyzx.example"), CM.typedCompany("z"), CM.typedCompany("")]) === JSON.stringify([{ name: "Zzyzx Fabrication", website: null }, { name: CM.typedCompany("zzyzx.example")!.name, website: "zzyzx.example" }, null, null]), [CM.typedCompany("www.zzyzx.example")]);
    }
    // fix3 #8: Not now on set-up's first screens kept the answers in this browser only, so Finish setting up in another one
    // came back at "Pick one way to start" with the function gone.
    {
      const AU = await import("../app/onboard/audit");
      const a = auto0();
      const d = AU.startDraft({ fn: "Sales", country: "United States", companies: ["Salesforce", " Zzyzx Fabrication ", "", "Salesforce"] }, "2026-12-09T00:00:00.000Z")!;
      check("8. Not now sends what was given as the server's draft: the function, the country, the companies by name", d.step === 1 && d.function === "Sales" && JSON.stringify(d.clients) === JSON.stringify(["name:Salesforce", "name:Zzyzx Fabrication"]) && JSON.stringify(d.icp?.countries) === JSON.stringify(["United States"]), d);
      check("8. nothing given sends nothing", AU.startDraft({ fn: null, country: "United States", companies: [" "] }) === null);
      check("8. the draft reads back to the same answers", JSON.stringify(AU.startFromDraft(d)) === JSON.stringify({ fn: "Sales", country: "United States", companies: ["Salesforce", "Zzyzx Fabrication"] }));
      check("8. a draft of the step-by-step path (step 2 and on) is that path's, never read here", AU.startFromDraft({ ...d, step: 2 }) === null && AU.startFromDraft(null) === null);
      check("8. set-up opens on the three questions with them when this browser kept nothing", /const kept = readKept\(me\.id\);\s*if \(kept\) return kept;[\s\S]{0,200}startFromDraft\(me\.draft\)/.test(a) && /phase: "quick", roles: \[\], link: "", fn: d\.fn, country: d\.country/.test(a) && /quick: \[0, 1, 2\]\.map\(\(k\) => typedCompany\(d\.companies\[k\] \?\? ""\)\)/.test(a));
      check("8. words in a box count as a company given, so the button to go on is never dead with a company typed", /const anyCo = quick\.some\(Boolean\) \|\| quickText\.some\(\(t\) => t\.trim\(\)\.length > 1\);/.test(a) && /disabled=\{!fn \|\| !anyCo \|\| !!busy \|\| !ready\}/.test(a));
      check("8. Not now posts the draft before it puts set-up off", /const draft = startDraft\(\{ fn, country, companies:[^\n]+\n\s*if \(draft\) await post\(\{ action: \{ type: "onboardDraft", draft \} \}\);\s*const done = await act\(\{ type: "profile", setupLater: true \}/.test(a));
    }
  }
  const auto = code("app/onboard/AutoSetup.tsx");
  check("1. set-up's best clients resolve a part of a name to the company on file, by id", /settleOnFile\(/.test(auto) && /companyId: on\.pick\.id/.test(auto));
  const seats = code("app/onboard/FindSeats.tsx");
  check("1. Find your seats suggests on-file companies too (a locked one described)", /\/api\/table\/lookup\?name=/.test(seats) && /lockedWords\(m\)/.test(seats));
  check("1. ...and a seat added there goes to the company on file by its id", /companyId \? \{ companyId \} : \{\}/.test(seats));

  /* ---------- 2. no credits for typed names ---------- */
  for (const n of ["Bramblecrest Holdings", "Ottervale Systems", "Pinecove Partners"]) await add(n);
  const s = await T.loadState();
  const fills = s.ledger.filter((l) => l.memberId === "mem_ona" && l.reason === "fill");
  check("2. set-up's typed companies and seats earn nothing yet (every fill pending, 0 credits)", fills.length > 0 && fills.every((l) => l.delta === 0 && l.why === "pending"), fills.map((l) => [l.delta, l.why]));
  const view = await T.buildView(TOK);
  check("2. the balance is the starting 25, nothing minted", view!.me!.credits === 25, view!.me!.credits);
  check('2. "You added N facts" counts none of them', view!.me!.added === 0, view!.me!.added);
  check("2. the earn line is honest: a typed name earns nothing, a seat earns once confirmed, within the daily limit", SM.SETUP_EARN_LINE === `Typing a company's name earns nothing. A seat you add earns once another member confirms it: then 1 credit for each new fact, up to ${TF.EARN_CAP} credits in any 24 hours.`, SM.SETUP_EARN_LINE);
  check("2. Your seats in set-up reads that line, never 'each fact you add earns a credit'", /SETUP_EARN_LINE/.test(code("app/onboard/SetupSeats.tsx")) && !/each fact you add (to a seat )?earns a credit/i.test(code("app/onboard/SetupSeats.tsx")) && !/at a company already on Merlin earns one/.test(code("app/onboard/SetupSeats.tsx")));
  check("2. set-up's side card never promises a credit per answer", !/Each answer you add earns 1 credit/.test(code("app/onboard/Setup.tsx")) && /SETUP_EARN_LINE/.test(code("app/onboard/Setup.tsx")));

  /* ---------- 3. the function pickers ---------- */
  const t1 = FV.tapBefore(["Sales", "Marketing", "RevOps"], "Growth");
  check("3. a fourth pick meets the limit: nothing dropped, nothing added, and the page is told", t1.full && t1.next.join() === "Sales,Marketing,RevOps", t1);
  const t2 = FV.tapBefore(["Sales", "Marketing"], "Growth");
  check("3. under the limit a tap adds it", !t2.full && t2.next.join() === "Sales,Marketing,Growth", t2);
  check("3. a tap on a pick takes it off, even at the limit", FV.tapBefore(["Sales", "Marketing", "RevOps"], "Sales").next.join() === "Marketing,RevOps");
  check('3. the limit in words: "Pick up to 3."', FV.BEFORE_FULL_SAY.startsWith(`Pick up to ${FV.BEFORE_MAX}.`) && FV.BEFORE_MAX === 3, FV.BEFORE_FULL_SAY);
  for (const f of ["app/onboard/AutoSetup.tsx", "app/onboard/Setup.tsx", "app/onboard/Classic.tsx", "app/post/Hunt.tsx"]) {
    const t = code(f);
    check(`3. ${f}: a tap past the limit says it (BEFORE_FULL_SAY), never a silent no-op`, /tapBefore\(/.test(t) && /BEFORE_FULL_SAY/.test(t) && !/full \? undefined/.test(t) && !/>= BEFORE_MAX \? undefined/.test(t));
    check(`3. ${f}: every function shows, none hidden behind "Other functions"`, !/Other functions/.test(t));
  }
  check("3. set-up's function you sell lists every function on the platform, Other included", /const fns = FUNCTIONS;/.test(auto) && /const fns = FUNCTIONS;/.test(code("app/onboard/Setup.tsx")) && TF.FUNCTIONS.includes("Other"));
  check('3. the one-pick question says "Pick one."', /Pick one\./.test(src("app/onboard/AutoSetup.tsx")) && /Pick one\./.test(src("app/onboard/Setup.tsx")));

  /* ---------- 4. Home's first move ---------- */
  const st = await T.moveState(TOK, NOW);
  const pub = (q: string) => T.companyMatches(TOK, q).then((m) => m[0]?.id);
  const [pq, pc, ph] = await Promise.all([pub("quill"), pub("copperleaf"), pub("harborline")]);
  check("4. today's moves leave out every company where the member holds or held a seat (pending ones too)", !!st && st.hidden.has(pq!) && st.hidden.has(pc!) && st.hidden.has(ph!), st && [...st.hidden]);
  const labs = await pub("twinpeak lab");
  const foods = (await T.companyMatches(TOK, "twinpeak")).find((m) => m.id !== labs)?.id;
  check("4. ...a company with no seat of theirs is still a move", !!st && !!foods && !st.hidden.has(foods), foods);

  const me = { name: "Ona Newfield", title: "Fractional CFO", function: "Finance", icp: null, voice: null } as never;
  const row = { id: "c1", kinds: ["role"], lines: ["Hiring a Fractional CFO"] } as never;
  const move = (id: string, extra: Record<string, unknown> = {}, yours = false) => ({
    m: { id, name: `Co ${id}`, hidden: false, facts: "", hiring: false, open: null, band: "High", why: "", do: "record", title: "t", line: "l", find: null, way: { kind: "none" }, ...extra } as never,
    w: { id, row } as never,
    i: { c: { engagements: yours ? [{ yours: true }] : [{ yours: false }] } },
  });
  check("4. the member's own client is never the first move", HM.leadMove([move("own", {}, true), move("b")], me)?.m.id === "b");
  check("4. only own clients: no first move at all", HM.leadMove([move("own", {}, true)], me) === null);
  const capped = { ...(me as object), plan: { name: "trial", tier: "close" }, proOpens: { left: 0, of: 40 } } as never;
  check("4. at the trial's cap, a move that needs no open leads", HM.leadMove([move("locked", { hidden: true, name: null }), move("open")], capped)?.m.id === "open");
  check("4. below the cap, the best move leads as before", HM.leadMove([move("locked", { hidden: true, name: null }), move("open")], { ...(capped as object), proOpens: { left: 3, of: 40 } } as never)?.m.id === "locked");
  check("4. at the cap with only locked moves, the first one shows", HM.leadMove([move("locked", { hidden: true, name: null })], capped)?.m.id === "locked");
  check("4. ...and says the cap in the one sentence", HM.trialCapLine(40) === "Today's 40 free opens are used. More open tomorrow." && HM.trialCapped(capped) && !HM.trialCapped(me));
  const hm = code("app/post/ui3/HomeMoves.tsx");
  check("4. the first move card says trialCapLine at the cap, with no Open it free", /(trialCapLine|cappedCount)\(me\.proOpens\?\.of\)/.test(hm) && /m\.hidden && capped \?/.test(hm));

  /* ---------- 5. one Getting started ---------- */
  const jMe = { started: { note: false, network: false }, added: 0, invited: 0 } as never;
  const j = J.journeySteps(jMe);
  const card = J.journeyCard(j);
  check("5. one list: the card is the journey, same steps, same count", card.of === j.of && card.steps.map((x) => x.key).join() === j.steps.map((x) => x.key).join() && J.journeyCount(card) === `0 of ${j.of} done`);
  check("5. a page's step number reads the same total", J.stepWords(j, "network") === `Step 1 of ${j.of}`);
  check("5. CLAUDE.md's order (owner 2026-12-19, Day 1): network, invite, explore, pipeline, unlock, draft, sent; the seat beside it", j.steps.map((x) => x.key).join() === "network,invite,explore,pipeline,unlock,draft,sent" && (j.extras ?? []).map((x) => x.key).join() === "enrich");
  for (const f of ["app/post/settings/SettingsPage.tsx", "app/post/shell/GettingStarted.tsx", "app/post/Home2.tsx", "app/onboard/Setup.tsx", "app/post/network/WarmPaths.tsx", "app/post/seatsPage/YourSeats.tsx"])
    check(`5. ${f} counts from the journey, never a number of its own`, !/\b(five|six|seven) steps\b/i.test(code(f)) && !/Step \d of \d/.test(code(f)));
  check("5. Explore opens Home's warm ways in, and Move to pipeline happens on Day 1's company", /if \(k === "explore"\) return ui3 \? openShellPage\("today"\)/.test(code("app/post/TradingPost.tsx")) && /Explore a company you have a warm way into/.test(src("app/post/journey.ts")) && /setCompanyIntent\(target, "day1"\)/.test(code("app/post/TradingPost.tsx")));
  const crystal = code("app/post/ui3/Crystal.tsx");
  check("5. every Crystal Ball row the member can add has Add to pipeline: open ones, and locked ones that open free", (crystal.match(/Add to pipeline\n|\{CO_ACT_WORDS\.pipeline\}\n|label: CO_ACT_WORDS\.pipeline,/g) ?? []).length >= 2 && /lockedAdd\s*\?/.test(crystal) && /openAndAdd/.test(crystal));
  const TM = await import("../app/post/todayModel");
  check("5. a locked row adds in one tap only where opening it is free (never a spend unasked)", TM.pipeAddable({ crystal: "all", proOpens: { left: 3, of: 40 } }) && !TM.pipeAddable({ crystal: "all", proOpens: { left: 0, of: 40 } }) && TM.pipeAddable({ crystal: "one", freeMove: "c_a" }, "c_a") && !TM.pipeAddable({ crystal: "one", freeMove: "c_a" }, "c_b") && !TM.pipeAddable({ crystal: "none" } as never));

  /* ---------- 6. sign-in ---------- */
  const signIn = src("app/landing/SignIn.tsx");
  // One step at a time (tester, 2026-12-12): the email first, then the code; "code" said throughout, never "link" for the box.
  check('6. the dialog says "Merlin emails you a 6-digit code."', /SIGN_IN_SUB = "Merlin emails you a 6-digit code\. There is no password\."/.test(signIn) && /emailOn \? SIGN_IN_SUB/.test(signIn));
  check("6. step 1 is the email and Email me a code, with no code box beside it", /mailState === "sent" \? \(\s*<form onSubmit=\{signInWithCode\}/.test(signIn) && />\s*Your email\s*</.test(signIn) && /"Email me a code"/.test(signIn) && !/mailState !== "sent" \? \(\s*<form onSubmit=\{signInWithCode\}/.test(signIn));
  check("6. a member who already has a code reaches the code box from step 1", /Already have a code\?/.test(signIn) && /const haveCode = \(\) =>/.test(signIn));
  check('6. sent: the privacy-safe words, and they say "code"', /CODE_SENT = "If that email is on Merlin, a 6-digit code is on its way\./.test(signIn));
  check("6. after the code, the panel says Signing you in until the app is on screen (no flash of the public page)", /if \(!leaving\.current\) close\.current\(\)/.test(signIn) && /Signing you in\. Your Merlin opens in a moment\./.test(signIn));
  check("6. the code box takes the phone's one-time code", /autoComplete="one-time-code"/.test(signIn) && /inputMode="numeric"/.test(signIn));

  /* Audit item 5 (2026-12-21): after the first company opens, the strip on the company page and the Companies table
   * offered "save a list with an alert", a step the Day 1 journey no longer has. Both now offer the journey's next step. */
  {
    const jy = await import("../app/post/journey");
    const card = jy.journeyCard(jy.journeySteps({ started: { note: false, network: false }, added: 0, invited: 0 } as never));
    const after = jy.nextAfter(card, "unlock");
    check("5. after a company opens, the next step offered is the journey's first open step, never unlock itself", !!after && after.key !== "unlock" && after.key === card.steps.find((x) => !x.done && x.key !== "unlock")!.key);
    const allDone = { ...card, steps: card.steps.map((x) => ({ ...x, done: true })) };
    check("5. with every step done, nothing is offered", jy.nextAfter(allDone, "unlock") === null);
    for (const f of ["app/post/company/CompanyPage.tsx", "app/post/workbench/CompaniesWorkbench.tsx"]) {
      const t = src(f);
      check(`5. ${f}: no "save a list with an alert" next step; its button runs the journey's next step`, !/save (a|this) list with an alert/i.test(t) && !/>\s*Save (a list )?with an alert\s*</.test(t) && /nextAfter\(app\.start\.card, "unlock"\)/.test(t) && /runJourney\(afterOpen\.key\)/.test(t));
    }
    check("5. Crystal Ball's opened strip already offers the journey's network step", /runJourney\("network"\)/.test(src("app/post/crystal/CrystalBall.tsx")) && !/save a list with an alert/i.test(src("app/post/crystal/CrystalBall.tsx")));
  }
  check("4. skipping the seats with nothing for lookalikes to match says it opens Home", /!linkStep && nextManual\(screen, \{ likeEmpty: !!like\.empty \}\) === "end" \? "Skip and open Home" : "Skip this step"/.test(src("app/onboard/Setup.tsx")));
  /* Speed: once set-up saves the ideal client, Home's first screen is worked out in the background (lib/warmHome.ts). */
  {
    const W = await import("../lib/warmHome");
    check("warm: set-up's profile with a function or an ideal client warms Home", W.warmsHome({ type: "profile", function: "Sales" }) && W.warmsHome({ type: "profile", icp: { industries: ["SaaS"] } }));
    check("warm: Finish later, other actions and a profile with neither do not", !W.warmsHome({ type: "profile", icp: {}, setupLater: true }) && !W.warmsHome({ type: "settings" }) && !W.warmsHome({ type: "profile" }));
    const route = src("app/api/table/route.ts");
    check("warm: POST /api/table starts it after the save, never for an admin viewing as a member", /if \(warmsHome\(action as never\) && token && me\?\.id && !asMember\) warmHome\(token, me\.id\);/.test(route));
    const w = src("lib/warmHome.ts");
    check("warm: it only reads, through Home's own paths (todayView, firstWinView), one run per member at a time", /await todayView\(token\)/.test(w) && /await firstWinView\(token\)/.test(w) && !/perform\(|mutate\(|saveState/.test(w) && /r\.again = true/.test(w));
  }
}

main()
  .catch((e) => {
    failed++;
    console.log("FAIL threw:", e instanceof Error ? e.stack : e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
