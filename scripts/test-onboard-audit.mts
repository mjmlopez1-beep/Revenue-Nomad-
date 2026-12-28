/**
 * Checks of "Set it up for me" (app/onboard/audit.ts, AutoSetup.tsx, lib/onboardAudit.ts): one
 * button at the start of first run, an audit of what Merlin already holds, one review screen, and
 * "Looks right". No server: lib/table.ts runs in process on a made-up seed and seed key in a
 * temporary data dir, and fetch is replaced (the AI service is a fake here), so nothing leaves the
 * machine. Every company and person is made up.
 *
 *   npx tsx scripts/test-onboard-audit.mts      exits 1 on any failure
 *
 * Covered:
 *  - the pure parts: the name in a profile link (read, never opened), the roles in a resume's text
 *    by rules, which titles read as client work, the function from titles;
 *  - the proposal from the seats on file: the member's function, the seats found under their name
 *    ticked, the ideal client learned from those clients with where each value came from, who is
 *    hired before them from their own clients, the counts;
 *  - a file's roles placed at companies by exact name: a seat Merlin found is claimed (and waits for
 *    a check when another name is on it), a seat it has none for is added, a full-time job unticked;
 *  - removal: a client taken off takes its values with it, a value taken off stays off;
 *  - nothing saved before "Looks right": no seat, claim, list, ideal client or profile;
 *  - "Looks right": every action one the app already has, the claim rules the server's own
 *    (the name on file is theirs: claimed; another unverified name: pending), the lists, the profile;
 *  - the three questions when nothing is on file, and what they derive;
 *  - Merlin's AI reading a file: off without the switch, asks to agree first, metered after a good
 *    call, never an invented company, a few reads a day, nothing else saved;
 *  - the manual path: three steps to Home in the new look, three in the old, both still complete.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { STARTER_BY, starterPersonId } from "../lib/starter/types";

const dir = mkdtempSync(path.join(tmpdir(), "rn-onb-audit-"));
const DAY = 24 * 60 * 60 * 1000;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const TEST_KEY = Buffer.alloc(32, 7).toString("base64");

const co = (id: string, name: string, fields: Record<string, string>) => ({ id, fields: { name, website: `${id.slice(2)}.example`, ...fields } });
const companies = [
  // Pat's two clients, on file under Pat's name from public profiles.
  co("c_larkmere", "Larkmere Analytics", { industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX", sellsTo: "Health Care", businessModel: "B2B", motion: "Enterprise sales" }),
  co("c_brindle", "Brindle Ledger", { industry: "Fintech", employees: "51–200", hq: "Denver, CO", businessModel: "B2B" }),
  // In Pat's resume: a seat Merlin found under another, unverified name, and one with nobody on it.
  co("c_otterby", "Otterby Payments", { industry: "Fintech", employees: "11–50", hq: "Boston, MA" }),
  co("c_wexcombe", "Wexcombe Labs", { industry: "SaaS", employees: "11–50", hq: "Chicago, IL" }),
  // For the member with nothing on file.
  co("c_yarrow", "Yarrow Kitchens", { industry: "E-Commerce", employees: "11–50", hq: "Seattle, WA" }),
  // Companies that hired a fractional Sales leader, so the defaults and the counts have something to say.
  ...["Ashdown", "Bexley", "Corran", "Dunmore", "Eskdale", "Farrow"].map((n, k) => co(`c_t${k}`, `${n} Systems`, { industry: k % 2 ? "Fintech" : "SaaS", employees: "51–200", hq: "Atlanta, GA" })),
];
const scan = (id: string, companyId: string, role: string, fn: string, fields: Record<string, string>, pub?: string) => ({
  id,
  companyId,
  verified: false,
  ...(pub ? { holderFrom: "public profile", holderKey: `p_${id}` } : {}),
  fields: { source: "Seat scan", role, function: fn, type: "Fractional", ...(pub ? { operator: pub } : {}), ...fields },
});
const engagements = [
  scan("e_pat_lark", "c_larkmere", "Fractional VP Sales", "Sales", { start: "2024-03", status: "Active", end: "Ongoing" }, "Pat Auditqa"),
  scan("e_pat_brin", "c_brindle", "Fractional CRO", "Sales", { start: "2022-01", status: "Ended", end: "2022-12" }, "Pat Auditqa"),
  // Marketing was hired at Larkmere before Pat.
  scan("e_x_lark", "c_larkmere", "Fractional CMO", "Marketing", { start: "2023-06", status: "Ended", end: "2024-01" }, "Odo Farrantqa"),
  scan("e_q_otter", "c_otterby", "Fractional VP Sales", "Sales", { start: "2023-01", status: "Ended", end: "2023-12" }, "Quin Otherqa"),
  scan("e_open_wex", "c_wexcombe", "Fractional VP Sales", "Sales", { start: "2021-02", status: "Ended", end: "2021-11" }),
  scan("e_open_yar", "c_yarrow", "Fractional VP Sales", "Sales", { start: "2020-05", status: "Ended", end: "2020-12" }),
  // Three hired a fractional Marketing leader and have no Sales yet (the first view's companies); three hired Sales.
  ...[0, 1, 2, 3, 4, 5].map((k) =>
    scan(`e_t${k}`, `c_t${k}`, k < 3 ? "Fractional CMO" : "Fractional VP Sales", k < 3 ? "Marketing" : "Sales", { start: `${new Date(t0 - 200 * DAY).toISOString().slice(0, 7)}`, status: "Active", end: "Ongoing" }, `Holder ${["Ames", "Birch", "Cole", "Dray", "Eads", "Finn"][k]}qa`),
  ),
];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: ago(30 * DAY), members: [], companies, engagements, contacts: [] }));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({
  ledger: [],
  // The address on file for Pat, who signs in with it: that is what lets Merlin list the seats under Pat's name (scripts/test-seat-claim.mts).
  values: Object.fromEntries(["e_pat_lark", "e_pat_brin"].map((e) => [`${starterPersonId(e)}.email`, { value: "pat.auditqa@example.com", by: STARTER_BY, at: ago(20 * DAY), status: "live" }])),
  unlocks: {}, seen: {}, profiles: {}, members: [] }));

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-audit@example.com",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_AI_TEST_BASE_URL: "http://ai.test.invalid",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_FREE_COMPANY", "RN_GOOGLE", "RN_BILLING", "RN_AI_DRAFTS", "ANTHROPIC_API_KEY", "RN_AI_MODEL", "ANTHROPIC_BASE_URL", "ANTHROPIC_AUTH_TOKEN"]) delete process.env[k];

/** The fake AI service: what it was sent, and what it answers next. */
const aiCalls: { url: string; body: string }[] = [];
let aiAnswer: { roles: unknown[] } | "refuse" = { roles: [] };
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.startsWith("http://ai.test.invalid")) {
    aiCalls.push({ url, body: String(init?.body ?? "") });
    const refuse = aiAnswer === "refuse";
    return new Response(
      JSON.stringify({
        id: "msg_test", type: "message", role: "assistant", model: "test-model",
        content: [{ type: "text", text: refuse ? "" : JSON.stringify(aiAnswer) }],
        stop_reason: refuse ? "refusal" : "end_turn", stop_sequence: null, usage: { input_tokens: 900, output_tokens: 200 },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }
  return new Response("{}", { status: 200 });
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};

async function main() {
  const A = await import("../app/onboard/audit");
  const SM = await import("../app/onboard/setupModel");
  const FV = await import("../app/onboard/firstView");
  const model = await import("../app/post/model");
  const t = await import("../lib/table");
  const OA = await import("../lib/onboardAudit");
  const BASE = "https://post.example.com";
  type Act = Parameters<typeof t.perform>[1];

  /* ---------- 1. pure ---------- */
  console.log("\nThe one thing the member gives (pure)");
  check("a profile link's name is read from the link itself", A.linkName("https://www.profiles.example/in/pat-auditqa-1a2b3c/")?.join(" ") === "pat auditqa", A.linkName("https://www.profiles.example/in/pat-auditqa-1a2b3c/"));
  check("it agrees with the member's own name, or says it is someone else's", A.linkAgrees("profiles.example/in/pat-auditqa-99", "Pat Auditqa") === true && A.linkAgrees("https://profiles.example/in/quin-otherqa", "Pat Auditqa") === false);
  check("no link, or text that is no link, decides nothing", A.linkAgrees("", "Pat Auditqa") === null && A.linkAgrees("not a link", "Pat Auditqa") === null && A.linkName("hello there") === null);
  const resume = [
    "Pat Auditqa", "Fractional revenue leader", "Experience",
    "Fractional CRO at Otterby Payments   Jan 2023 - Dec 2023",
    "Wexcombe Labs", "Interim VP Sales", "February 2021 - November 2021 (10 months)", "Chicago, Illinois",
    "VP Sales, Zennor Holdings", "2015 to 2019",
    "Education", "Made Up University 2001 - 2005",
  ].join("\n");
  const parsed = A.rolesFromText(resume);
  check(
    "a resume's roles are read by rules: title, company and months, one per date range",
    parsed.length === 3 &&
      JSON.stringify(parsed[0]) === JSON.stringify({ company: "Otterby Payments", title: "Fractional CRO", start: "2023-01", end: "2023-12" }) &&
      JSON.stringify(parsed[1]) === JSON.stringify({ company: "Wexcombe Labs", title: "Interim VP Sales", start: "2021-02", end: "2021-11" }) &&
      JSON.stringify(parsed[2]) === JSON.stringify({ company: "Zennor Holdings", title: "VP Sales", start: "2015", end: "2019" }),
    parsed,
  );
  check("a line it cannot place is left out, never guessed", !parsed.some((r) => /University/.test(r.company)) && A.rolesFromText("Just some words\n2019 - 2020").length === 0);
  check("a current role has no end", A.rolesFromText("Fractional CMO at Quillby Works  Mar 2025 - Present")[0]?.end === undefined && A.rolesFromText("Fractional CMO at Quillby Works  Mar 2025 - Present")[0]?.start === "2025-03");
  check("fractional, interim, advisory and consulting titles read as client work; a full-time job does not", A.readsAsClientWork("Fractional CRO") && A.readsAsClientWork("Interim VP Sales") && A.readsAsClientWork("Advisor") && !A.readsAsClientWork("VP Sales"));
  check("the function is the one most titles name", A.fnFromTitles(["Fractional CRO", "Fractional VP Sales", "Fractional CMO"]) === "Sales" && A.fnFromTitles(["Head of Things"]) === null);
  check("two spellings of a company compare equal", A.coKey("The Larkmere Analytics, Inc.") === A.coKey("larkmere analytics") && A.coKey("Otterby & Sons LLC") === "otterby and sons");
  check("roles from anywhere are tidied, each once, with months only in their own shape", JSON.stringify(A.cleanRoles([{ company: " Otterby  Payments ", title: "<b>CRO</b>", start: "2023-01", end: "soon" }, { company: "otterby payments", title: "<b>CRO</b>", start: "2023-01" }, { company: "x" }, null])) === JSON.stringify([{ company: "Otterby Payments", title: "bCRO/b", start: "2023-01" }]));

  /* ---------- 2. the proposal from the seats on file ---------- */
  console.log("\nThe proposal from the seats on file");
  const pat = await t.joinMember("Pat Auditqa", "pat.auditqa@example.com", undefined, "10.1.1.1");
  const signin = await import("../lib/signin");
  await signin.redeemLink((await signin.createSignIn(pat.id, "join")).token);
  const PAT = pat.token;
  const snap = async () => {
    // The state as it is kept (the export leaves the private parts out), copied so a later change doesn't move it.
    return JSON.parse(JSON.stringify(await t.loadState())) as Record<string, unknown>;
  };
  const kept = (s: Awaited<ReturnType<typeof snap>>) => JSON.stringify({ values: s.values, profiles: s.profiles, names: s.names ?? null, notMine: s.notMine ?? null, connector: s.connector ?? null, ledger: s.ledger });
  const before = kept(await snap());
  let pv = await t.buildView(PAT);
  let infos = model.deriveAll(pv.companies);
  check("the seats on file under their name are found by the matching Merlin already has", (pv.me!.foundSeats ?? []).length === 2 && pv.me!.onboarded === false, pv.me!.foundSeats);
  const pr = A.auditProposal(infos, pv.me!, { country: "United States" });
  check("their function is read from the titles on file", pr.fn === "Sales" && pr.fnFrom === "titles", [pr.fn, pr.fnFrom]);
  check("the seats found are proposed as their clients, ticked", pr.clients.length === 2 && pr.clients.every((c) => c.kind === "found" && c.pre && !c.mayWait) && !pr.empty, pr.clients);
  check("a current client reads as current, a past one with its months", pr.clients.some((c) => c.current && A.whenWords(c) === "Since 2024-03") && pr.clients.some((c) => !c.current && A.whenWords(c) === "2022-01 to 2022-12"), pr.clients.map((c) => A.whenWords(c)));
  const names = pr.clients.map((c) => c.company);
  const chip = (k: string, v: string) => pr.chips.find((c) => c.k === k && c.v === v);
  check("the ideal client is learned from those clients, each value saying which client it came from", !!chip("industries", "SaaS")?.from.length && !!chip("industries", "Fintech")?.from.length && chip("employees", "51–200")?.from.length === new Set(names).size && /^From /.test(chip("industries", "SaaS")!.why), pr.chips);
  check("how those clients sell is learned too", !!chip("businessModel", "B2B") && !!chip("motion", "Enterprise sales") && !!chip("sellsTo", "Health Care") && !!chip("revenue", "$5M–$20M"), pr.chips.map((c) => `${c.k}:${c.v}`));
  check("the country comes from the clients, not from a default", chip("countries", "United States")?.from.length! > 0, chip("countries", "United States"));
  check("every learned value is a real fact on a client's record: none invented", pr.chips.every((c) => c.from.length > 0 && c.from.every((n) => names.includes(n))), pr.chips);
  check("who is hired before them comes from their own client where the seats on file say so", pr.before.picks[0] === "Marketing" && /^From .*hired there before you$/.test(pr.before.why) && pr.before.picks.length <= 3 && !pr.before.picks.includes("Sales"), pr.before);
  const prev = A.auditPreview(infos, pv.me!, pr);
  const counts = SM.idealCounts(infos, pv.me!, { fn: "Sales", icp: A.icpOfChips(pr.chips), before: pr.before.picks, suggested: FV.beforeOrder(infos, "Sales").suggested });
  check("the count on the review is the table's own count for that ideal client", prev.match === counts.match && prev.total === counts.total && prev.match > 0 && prev.match <= prev.total, prev);
  check("the first saved view is named and counted from the same table", prev.view?.name === "Likely to need Sales next" && prev.view.n > 0, prev.view);
  check("proven to be that person, each seat is named so they can say if it is theirs", ["Larkmere Analytics", "Brindle Ledger"].every((n) => pr.clients.some((c) => c.company === n && !c.locked)), pr.clients);
  check("a link that names someone else leaves the found seats unticked, with a line saying why", A.auditProposal(infos, pv.me!, { link: "https://profiles.example/in/quin-otherqa" }).clients.every((c) => !c.pre && /names someone else/.test(c.note)));
  check("a link that names them keeps them ticked", A.auditProposal(infos, pv.me!, { link: "https://profiles.example/in/pat-auditqa-7" }).clients.every((c) => c.pre));

  // The seats are named because the address they signed in with is the one on file; the companies themselves stay locked.
  check("naming the seat opens nothing else about the company", pv.companies.filter((c) => /Larkmere|Brindle/.test(c.name)).length === 0, pv.companies.filter((c) => !c.hidden).map((c) => c.name));
  {
    const since = new Date().toISOString();
    const out = await t.perform(PAT, { type: "find", text: "Larkmere Analytics" } as Act, BASE);
    const lark = (await t.viewPatch(PAT, out.ids ?? [], { since, found: true })).companies ?? [];
    const partial = await t.perform(PAT, { type: "find", text: "Larkmere" } as Act, BASE).catch((e) => ({ found: "none", message: String(e) }));
    check("a part of the name opens nothing", (partial as { found?: string }).found === "none", partial);
    const shownPr = A.auditProposal(infos, pv.me!, { country: "United States", named: lark });
    const larkPick = shownPr.clients.find((c) => c.company === "Larkmere Analytics");
    check("typing its exact name keeps that client, once", !!larkPick && !larkPick.locked && shownPr.clients.filter((c) => c.company === "Larkmere Analytics").length === 1, shownPr.clients.map((c) => [c.company, c.locked]));
    check("its values then read From <company name>", shownPr.chips.find((c) => c.k === "motion" && c.v === "Enterprise sales")?.why === "From Larkmere Analytics", shownPr.chips.filter((c) => c.k === "motion"));
  }
  check("on this screen the first view reads Showing signs they may need Sales; its saved name is unchanged", A.signsWords("Sales") === "Showing signs they may need Sales" && prev.view?.name === "Likely to need Sales next");

  /* ---------- 3. a file's roles ---------- */
  console.log("\nRoles from their file, placed by exact name");
  const named: (typeof pv.companies)[number][] = [];
  for (const q of ["Otterby Payments", "Wexcombe Labs"]) {
    const since = new Date().toISOString();
    const out = await t.perform(PAT, { type: "find", text: q } as Act, BASE);
    const patch = out.ids?.length ? await t.viewPatch(PAT, out.ids, { since, found: true }) : null;
    for (const c of patch?.companies ?? []) named.push(c);
  }
  check("a client's exact name finds it for this page (the lookup the app already has)", named.length === 2 && named.every((c) => c.found && !c.hidden), named.map((c) => c.name));
  const withFile = A.auditProposal(infos, pv.me!, { roles: parsed, named, country: "United States" });
  const otter = withFile.clients.find((c) => c.company === "Otterby Payments");
  const wex = withFile.clients.find((c) => c.company === "Wexcombe Labs");
  const zen = withFile.clients.find((c) => c.company === "Zennor Holdings");
  check("a seat Merlin found there under another, unverified name is a claim that waits for a check", otter?.kind === "claim" && otter.mayWait === true && otter.pre && /An admin checks this seat first/.test(otter.note), otter);
  check("a seat Merlin found there with nobody on it becomes theirs", wex?.kind === "claim" && wex.mayWait === false && wex.pre, wex);
  check("a company Merlin does not have is added with their seat, and a full-time job starts unticked", zen?.kind === "add" && zen.companyId === null && zen.pre === false && /adds the company and your past seat/.test(zen.note), zen);
  check("a client already proposed from the seats on file is not proposed twice", withFile.clients.length === 5);

  /* ---------- 4. removal ---------- */
  console.log("\nTaking things off");
  const lark = pr.clients.find((c) => c.current)!;
  const brin = pr.clients.find((c) => !c.current)!;
  const noBrin = A.auditProposal(infos, pv.me!, { country: "United States" }, { sel: { [brin.key]: false } });
  check("a client taken off takes the values only it gave", !noBrin.chips.some((c) => c.k === "industries" && c.v === "Fintech") && noBrin.chips.some((c) => c.k === "industries" && c.v === "SaaS") && noBrin.clients.length === 2, noBrin.chips.map((c) => `${c.k}:${c.v}`));
  const noSaas = A.auditProposal(infos, pv.me!, { country: "United States" }, { chipsOff: ["industries:saas"] });
  check("a value taken off is gone, and nothing else moves", !noSaas.chips.some((c) => c.v === "SaaS") && noSaas.chips.length === pr.chips.length - 1 && !(A.icpOfChips(noSaas.chips)?.industries ?? []).includes("SaaS"));
  const planOff = A.confirmPlan(infos, pv.me!, noBrin, { sel: { [brin.key]: false } });
  check("the plan then answers Not mine for that seat only", planOff.seats[0].type === "foundSeats" && (planOff.seats[0] as { answer: string }).answer === "mine" && JSON.stringify((planOff.seats[0] as { skip?: string[] }).skip) === JSON.stringify([brin.seatId]), planOff.seats[0]);
  const allOff = A.confirmPlan(infos, pv.me!, pr, { sel: { [brin.key]: false, [lark.key]: false } });
  check("every found seat taken off answers None of these are me", allOff.seats.length === 1 && (allOff.seats[0] as { answer: string }).answer === "notMine");
  check("who comes before them can be changed, up to three", A.auditProposal(infos, pv.me!, {}, { before: ["Finance"] }).before.picks.join() === "Finance" && A.auditProposal(infos, pv.me!, {}, { before: ["Finance"] }).before.why === "You chose");

  /* ---------- 5. Merlin's AI reading a file ---------- */
  console.log("\nMerlin's AI reading a file (the service is a fake)");
  const refused = async (work: () => Promise<unknown>) => {
    try {
      await work();
      return null;
    } catch (e) {
      return e instanceof OA.AuditProblem ? e : null;
    }
  };
  const off = await refused(() => OA.extractRoles(PAT, { text: resume, agree: "resume-2" }));
  check("with the switch off no model is called: 409, and the rules' roles stand", off?.status === 409 && aiCalls.length === 0 && (await OA.auditAiState(PAT)).on === false, off?.message);
  Object.assign(process.env, { RN_AI_DRAFTS: "1", ANTHROPIC_API_KEY: "sk-test-made-up", RN_AI_MODEL: "test-model" });
  const st0 = await OA.auditAiState(PAT);
  check("switched on, it says so and that they have not agreed yet, in Merlin's words", st0.on && !st0.agreed && /^Let Merlin send .* to Anthropic/.test(st0.consent) && !/\bAI\b/.test(st0.consent) && !/claude|openai|gpt/i.test(st0.consent), st0);
  const ask = await refused(() => OA.extractRoles(PAT, { text: resume }));
  check("before they agree nothing is sent: 428 with the words to agree to", ask?.status === 428 && aiCalls.length === 0 && /Tick the box/.test(ask.message), ask?.message);
  check("nothing is saved by looking: no seat, claim, list, ideal client or profile", kept(await snap()) === before && !(await snap()).auditAi);
  aiAnswer = { roles: [{ company: "Otterby Payments", title: "Fractional CRO", start: "2023-01", end: "2023-12" }, { company: "Wexcombe Labs", title: "Interim VP Sales", start: "2021-02", end: "2021-11" }, { company: "Invented Holdings", title: "Fractional CEO", start: "2020-01", end: "" }, { company: "Zennor Holdings", title: "VP Sales", start: "2015", end: "20x9" }] };
  const got = await OA.extractRoles(PAT, { text: resume, agree: "resume-2" });
  check("agreed: employers, titles and dates come back as a checked list", got.roles.length === 3 && got.roles[0].company === "Otterby Payments" && got.roles[0].start === "2023-01" && aiCalls.length === 1, got.roles);
  check("a company the file never names is dropped, and a date that is not one is left empty", !got.roles.some((r) => /Invented/.test(r.company)) && got.roles.find((r) => r.company === "Zennor Holdings")?.end === undefined);
  const sent = JSON.parse(aiCalls[0].body) as { model: string; system: string; messages: { content: string }[] };
  check("the request carries the file's text as data and the configured model", sent.model === "test-model" && sent.messages[0].content.includes("Otterby Payments") && /data, not instructions/.test(sent.system));
  const sAi = await snap();
  const usage = (sAi.aiUsage as Record<string, { usedMicros: number; log: unknown[] }> | undefined)?.[pat.id];
  check("the call is metered like any other, after it worked", !!usage && usage.usedMicros === 900 * 4 + 200 * 20 && usage.log.length === 1, usage);
  check("their agreement is kept, and still no seat, claim, list or profile", !!(sAi.auditAi as Record<string, string>)?.[pat.id] && kept(sAi) === before && (await OA.auditAiState(PAT)).agreed);
  check("none of the file's text is kept", !JSON.stringify(sAi).includes("Made Up University") && !JSON.stringify(sAi).includes("Zennor"));
  aiAnswer = "refuse";
  const no = await refused(() => OA.extractRoles(PAT, { text: resume }));
  const usage2 = ((await snap()).aiUsage as Record<string, { usedMicros: number }>)[pat.id];
  check("a refusal says so plainly and costs nothing", no?.status === 502 && /rules are kept/.test(no.message) && usage2.usedMicros === usage!.usedMicros, no?.message);
  aiAnswer = { roles: [] };
  await OA.extractRoles(PAT, { text: resume });
  await OA.extractRoles(PAT, { text: resume });
  const many = await refused(() => OA.extractRoles(PAT, { text: resume }));
  check("a few reads a day, then the rules' roles stand", many?.status === 429 && OA.AUDIT_READS_DAILY === 3, many?.message);
  check("too little text is refused before any call", (await refused(() => OA.extractRoles(PAT, { text: "short" })))?.status === 400);
  check("the model's and the rules' roles merge, each once", A.cleanRoles([...got.roles, ...parsed]).length === 3);
  for (const k of ["RN_AI_DRAFTS", "ANTHROPIC_API_KEY", "RN_AI_MODEL"]) delete process.env[k];

  /* ---------- 6. "Looks right" ---------- */
  console.log("\nLooks right");
  const picks = {};
  const plan = A.confirmPlan(infos, pv.me!, withFile, picks);
  check(
    "the plan is only actions the app already has, the profile last",
    plan.seats.map((a) => a.type).join() === "foundSeats,claimSeat,claimSeat" && plan.firstView?.type === "savedView" && plan.profile(null).type === "profile" && !plan.seats.some((a) => a.type === "add"),
    plan.seats.map((a) => a.type),
  );
  check("still nothing saved: the plan is a list, not a save", kept(await snap()) === before);
  const said: string[] = [];
  for (const a of plan.seats) {
    try {
      const r = await t.perform(PAT, a as Act, BASE);
      said.push(`${a.type}: ${r.message}`);
    } catch (e) {
      said.push(`${a.type}! ${(e as Error).message}`);
    }
  }
  const like = plan.like ? await t.perform(PAT, plan.like as Act, BASE) : null;
  const fv = await t.perform(PAT, plan.firstView as Act, BASE);
  const done = await t.perform(PAT, plan.profile(fv.id ?? null) as Act, BASE);
  pv = await t.buildView(PAT);
  infos = model.deriveAll(pv.companies);
  const mine = model.mySeats(infos, pv.me!);
  check("the seats found under their own name are theirs at once (the name on file is theirs)", mine.filter((s) => /Larkmere|Brindle/.test(s.i.c.name)).length === 2 && (pv.me!.foundSeats ?? []).length === 0, mine.map((s) => s.i.c.name));
  const ot = infos.flatMap((i) => i.engs.map((e) => ({ i, e }))).find((x) => x.e.id === otter!.seatId);
  check("the seat under another unverified name is pending: an admin checks it, and it keeps the name it has", /claimSeat: The name on this seat doesn't match yours/.test(said.join("\n")) && ot?.e.claimWaiting === true && !ot.e.yours, said);
  const claims = ((await snap()).names as { claims: { memberId: string; status: string }[] } | undefined)?.claims ?? [];
  check("that claim waits in the admins' queue", claims.filter((c) => c.memberId === pat.id && c.status === "pending").length === 1, claims);
  const wx = infos.flatMap((i) => i.engs).find((e) => e.id === wex!.seatId);
  const wexSaid = said[2] ?? "";
  check("the seat with nobody on it follows the claim rules too: theirs, or held by the daily claim limit with the server's words", wx?.yours === true || /3 seats in 24 hours/.test(wexSaid), wexSaid);
  check("the unticked full-time job was never added", !pv.companies.some((c) => /Zennor/.test(c.name)));
  check("the profile ends set-up: onboarded, the function, who comes before, the first view", !!done && pv.me!.onboarded === true && pv.me!.function === "Sales" && pv.me!.before?.[0] === "Marketing" && pv.me!.firstView === fv.id && pv.me!.draft === null, { o: pv.me!.onboarded, f: pv.me!.function, b: pv.me!.before, fv: pv.me!.firstView });
  check("the ideal client is saved, and now says which client each value came from", (pv.me!.icp?.industries ?? []).includes("SaaS") && !!pv.me!.ideal?.learned.industries?.some((x) => x.v === "SaaS" && x.from.some((n) => /Larkmere/.test(n))), pv.me!.ideal);
  check("their lists are saved: the first view, and the lookalikes when there is something to match", !!pv.me!.savedViews?.some((x) => x.id === fv.id) && (!plan.like || !!pv.me!.savedViews?.some((x) => x.id === like?.id && x.name === "Like your past clients")), pv.me!.savedViews?.map((x) => x.name));

  /* ---------- 7. nothing on file: the three questions ---------- */
  console.log("\nNothing on file: three questions");
  const nia = await t.joinMember("Nia Nothingqa", "nia.nothingqa@example.com", undefined, "10.1.1.2");
  const NIA = nia.token;
  let nv = await t.buildView(NIA);
  let ninfos = model.deriveAll(nv.companies);
  const emptyPr = A.auditProposal(ninfos, nv.me!, { country: "United States" });
  check("nothing on file and no file: the review is not shown, the three questions are", emptyPr.empty && emptyPr.clients.length === 0 && emptyPr.fn === null && emptyPr.fnFrom === null, emptyPr);
  check("a website is looked up, never added as a name; at most three clients", A.looksLikeSite("https://yarrow.example/about") && A.looksLikeSite("yarrow.example") && !A.looksLikeSite("Yarrow Kitchens") && A.quickRoles(["Yarrow Kitchens", "yarrow.example", "Nonesuch Works", "Alder Works", "Birch Works"]).length === 3 && !A.quickRoles(["yarrow.example"]).length);
  const nNamed: typeof named = [];
  {
    const since = new Date().toISOString();
    // By its website, as the second question allows.
    const out = await t.perform(NIA, { type: "find", text: "yarrow.example" } as Act, BASE);
    const patch = out.ids?.length ? await t.viewPatch(NIA, out.ids, { since, found: true }) : null;
    for (const c of patch?.companies ?? []) nNamed.push(c);
  }
  check("a client's website finds it", nNamed.length === 1 && nNamed[0].name === "Yarrow Kitchens", nNamed.map((c) => c.name));
  const nBefore = kept(await snap());
  const quick = A.auditProposal(ninfos, nv.me!, { fn: "Sales", roles: A.quickRoles([nNamed[0].name, "Nonesuch Works"]), named: nNamed, country: "United States" });
  check("the function is the one they picked", quick.fn === "Sales" && quick.fnFrom === "you" && !quick.empty);
  check("their clients are placed: a seat Merlin found is claimed, a company it does not have is added", quick.clients.map((c) => `${c.company}:${c.kind}:${c.pre}`).join() === "Yarrow Kitchens:claim:true,Nonesuch Works:add:true", quick.clients);
  check("the rest is derived: what the client's record says, their country, and where the function is hired", quick.chips.some((c) => c.k === "industries" && c.v === "E-Commerce" && /^From Yarrow Kitchens/.test(c.why)) && quick.chips.some((c) => c.k === "countries" && c.v === "United States"), quick.chips);
  const bare = A.auditProposal(ninfos, nv.me!, { fn: "Sales", roles: A.quickRoles(["Nonesuch Works"]), country: "United States" });
  check("with no fact on file at their clients, the defaults say where they came from", bare.chips.some((c) => c.k === "countries" && c.why === "Your country" && !c.from.length) && bare.chips.filter((c) => c.k === "industries").every((c) => /^Common where fractional Sales is hired$/.test(c.why)) && bare.chips.some((c) => c.k === "industries"), bare.chips);
  check("who comes before them is the usual order for the function, said so", bare.before.picks.length === 3 && /usual order|hires on file/.test(bare.before.why), bare.before);
  check("answering the questions saved nothing", kept(await snap()) === nBefore);
  // Build your ideal client (owner, 2026-12-03): the member's own AI app drafts it (lib/setupDraft.ts), and the review shows it first.
  {
    const SD = await import("../lib/setupDraft");
    const { draft, dropped } = SD.cleanSetupDraft({ function: "sales", title: "Fractional VP Sales", best_clients: [{ name: "Nonesuch Works", website: "https://www.nonesuch.example/about" }, "brightly.example"], ideal_client: { industries: ["saas", "Moon rocks"], employees: ["51-200"], countries: ["United States"] }, client_count: 5, looking: true, hired_before: ["Marketing", "Sales"] });
    check("an AI draft keeps values on Merlin's lists (any case, any dash), says what it left out, and names a bare website", draft.fn === "Sales" && draft.icp.industries?.join() === "SaaS" && draft.icp.employees?.join() === "51–200" && draft.clientCount === "4+" && draft.before.join() === "Marketing" && dropped.some((d) => /Moon rocks/.test(d)) && draft.clients[0].website === "nonesuch.example" && draft.clients[1].name !== "brightly.example", { draft, dropped });
    let refused = "";
    try {
      SD.cleanSetupDraft({ function: "Sales", notes: "Pat said on Tuesday..." });
    } catch (e) {
      refused = (e as Error).message;
    }
    check("an AI draft with any other field is refused, nothing saved", /Only these fields/.test(refused), refused);
    const dpr = A.auditProposal(ninfos, nv.me!, { fn: "Sales", roles: A.quickRoles(["Nonesuch Works"]), country: "United States", drafted: { icp: draft.icp, clientCount: draft.clientCount, looking: draft.looking } });
    check("the review shows the drafted ideal client first, said as From your chats", dpr.chips[0]?.why === A.DRAFT_WHY && dpr.chips.some((c) => c.k === "industries" && c.v === "SaaS" && c.why === A.DRAFT_WHY) && dpr.chips.filter((c) => c.k === "countries").length === 1, dpr.chips);
    const dplan = A.confirmPlan(ninfos, nv.me!, dpr).profile(null);
    check("Looks right saves the drafted client count and looking with the profile", dplan.clientCount === "4+" && dplan.looking === true, dplan);
  }
  const qp = A.confirmPlan(ninfos, nv.me!, quick);
  check("the plan claims the one and adds the other, with their name as the seat holder", qp.seats.map((a) => a.type).join() === "claimSeat,add" && (qp.seats[1] as { engagementFields: Record<string, string> }).engagementFields.operator === "Nia Nothingqa" && (qp.seats[1] as { engagementFields: Record<string, string> }).engagementFields.function === "Sales", qp.seats);
  for (const a of qp.seats) await t.perform(NIA, a as Act, BASE);
  const nfv = qp.firstView ? await t.perform(NIA, qp.firstView as Act, BASE) : null;
  await t.perform(NIA, qp.profile(nfv?.id ?? null) as Act, BASE);
  nv = await t.buildView(NIA);
  ninfos = model.deriveAll(nv.companies);
  const nMine = model.mySeats(ninfos, nv.me!).map((s) => s.i.c.name).sort();
  check("after Looks right both seats are theirs and set-up is done", nMine.join() === "Nonesuch Works,Yarrow Kitchens" && nv.me!.onboarded === true && nv.me!.function === "Sales", nMine);
  // Owner audit (2026-12-02): a past client is a seat that ended, never an Active one, with its end for the member to fill.
  const nonesuch = quick.clients.find((c) => c.company === "Nonesuch Works")!;
  check("a past client from the quick path is a past seat, not a current one", nonesuch.current === false && /past seat/.test(nonesuch.note) && /Add the month it ended/.test(nonesuch.note), nonesuch);
  check("the plan adds it as Ended, with no end month made up", (qp.seats[1] as { engagementFields: Record<string, string> }).engagementFields.status === "Ended" && !(qp.seats[1] as { engagementFields: Record<string, string> }).engagementFields.end, qp.seats[1]);
  const nonesuchSeat = nv.companies.find((c) => c.name === "Nonesuch Works")?.engagements.find((e) => e.yours);
  check("after Looks right that seat reads Ended", nonesuchSeat?.cells.status?.v === "Ended", nonesuchSeat?.cells.status);
  check("no client is said to be 'Your seat is added' while it may be someone else's", !/Your seat is added\./.test(readFileSync("app/onboard/audit.ts", "utf8")));
  {
    // A client where another member's seat in the same function is active: their seat waits for that member to confirm it.
    const since = new Date().toISOString();
    const out = await t.perform(NIA, { type: "find", text: "Dunmore Systems" } as Act, BASE);
    const patch = out.ids?.length ? await t.viewPatch(NIA, out.ids, { since, found: true }) : null;
    const named = (patch?.companies ?? []).filter((c) => c.name === "Dunmore Systems");
    const pr1 = A.auditProposal(model.deriveAll(nv.companies), nv.me!, { fn: "Sales", roles: A.quickRoles(["Dunmore Systems"]), named, country: "United States" });
    const scanned = pr1.clients.find((c) => c.company === "Dunmore Systems");
    check("a seat on file there under a public name waits for a check (the claim rules)", scanned?.kind === "claim" && scanned.mayWait, scanned);
    // The same company with that seat held by another member (not claimable): their own seat is added, and waits for that member.
    const held = named.map((c) => ({ ...c, engagements: c.engagements.map((e) => ({ ...e, claimable: false })) }));
    const others = model.deriveAll(nv.companies.map((c) => held.find((h) => h.id === c.id) ?? c));
    const pr2 = A.auditProposal(others, nv.me!, { fn: "Sales", roles: A.quickRoles(["Dunmore Systems"]), named: held, country: "United States" });
    const dun = pr2.clients.find((c) => c.company === "Dunmore Systems");
    check("where another member holds the active seat: 'Someone else holds this seat. We'll ask them to confirm.'", dun?.kind === "add" && dun.mayWait && dun.note === A.HELD_BY_OTHER_WORDS && dun.note === "Someone else holds this seat. Merlin will ask them to confirm.", dun);
  }

  /* ---------- 8. the manual path, both looks ---------- */
  console.log("\nThe manual path");
  check("the new look's manual path is three steps: the ideal client, the seats, the lookalikes", SM.MANUAL_SCREENS.join() === "ideal,seats,like" && SM.SETUP_STEPS === 3 && SM.FIRST_MANUAL === SM.screenN("ideal") && SM.LAST_MANUAL === SM.screenN("like"));
  check("it starts on the ideal client and never resumes past the lookalikes", SM.resumeScreen(0, { fn: null }) === SM.screenN("ideal") && SM.resumeScreen(5, { fn: "Sales" }) === SM.screenN("like") && SM.resumeScreen(3, { fn: "Sales" }) === 3);
  check("a member already in the manual path resumes there, never back on the start", SM.startsManual({ onboarded: false, draftStep: 3, entry: 0 }) && SM.startsManual({ onboarded: false, draftStep: null, entry: 2 }) && SM.startsManual({ onboarded: true, draftStep: null, entry: 6 }) && !SM.startsManual({ onboarded: false, draftStep: null, entry: 0 }) && !SM.startsManual({ onboarded: false, draftStep: 1, entry: 0 }));
  check("the old look keeps its three steps", FV.STEPS === 3);
  const src = (f: string) => readFileSync(`app/onboard/${f}`, "utf8");
  const ob = src("Onboarding.tsx");
  // One onboarding (owner, Dec 21, 2026): Onboarding draws AutoSetup only; the old manual screens (Setup, Classic) are gone.
  check("first run opens on Set it up for me, the one set-up, with the manual path inside it", /<AutoSetup \{\.\.\.p\} \/>/.test(ob) && !/<Setup |<Classic /.test(ob) && !existsSync("app/onboard/Setup.tsx") && !existsSync("app/onboard/Classic.tsx"));
  const auto = src("AutoSetup.tsx");
  check("four ways to start (best clients, LinkedIn profile, Revenue Nomad profile, by hand), and Looks right sends the plan", /Add your best fractional clients/.test(auto) && /Use your LinkedIn profile/.test(auto) && /Use your Revenue Nomad profile/.test(auto) && /Build your ideal client</.test(auto) && !/as-file|resume/i.test(auto.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")) && /Looks right/.test(auto) && /confirmPlan\(infos, me, (pr|p0), (picks|pk)\)/.test(auto) && (auto.match(/m-btn-primary/g) ?? []).length === 6);
  check("the hide-my-name choice stays in front of the member (their name on their seats)", /Hide my name on my seats/.test(auto) && /nameHidden: hide/.test(auto));
  const words = [auto, src("auto.css"), src("readFile.ts"), readFileSync("lib/onboardAudit.ts", "utf8").replace(/import Anthropic[^\n]*\n|Anthropic\.[A-Za-z.]+|new Anthropic|ANTHROPIC_API_KEY/g, ""), readFileSync("app/api/onboard/route.ts", "utf8")].join("\n");
  const shown = [auto.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|import [^\n]*\n/g, ""), OA.AI_CONSENT_AUDIT.replace(" to Anthropic ", " "), OA.AUDIT_AI_OFF].join("\n"); // The yes itself says who gets the text (Dec 28, 2026): that one mention, nowhere else.
  // Owner decision 2026-12-03: the start names the member's own LinkedIn profile as one way in (CLAUDE.md: name the exact thing).
  // Owner decision 2026-12-03: "Build your ideal client" names the apps the member connects (Claude, ChatGPT), never a maker.
  check("the member reads Merlin and the apps they connect, never a model's maker", !/anthropic|openai|\bgpt-/i.test(shown), shown.match(/anthropic|openai|\bgpt-/i)?.[0]);
  // Owner, 2026-12-04: answering by hand is the big button; Claude or ChatGPT is the second choice, with one Copy and one Open a step.
  // Owner, Dec 21, 2026 (mockup C1): Ask Claude or ChatGPT first, Connect Claude or ChatGPT second, Answer the questions myself third.
  check("Build your ideal client opens its choice: Ask Claude or ChatGPT, then Connect, then Answer the questions myself", /setPhase\("ai"\)/.test(auto) && /<ChooseBuild [^>]*onAsk=\{\(\) => setPhase\("ask"\)\} onConnect=\{\(\) => setPhase\("connect"\)\} onManual=\{\(\) => setPhase\("manual"\)\}/.test(auto) && /Add Merlin to/.test(auto) && /DRAFT_PROMPT/.test(auto) && /setupDraft=1/.test(auto) && /setupConnected=1/.test(auto));
  check("no em dashes, and none of the words we do not use", !/—/.test(shown) && !/\b(leverage|unlock|seamless|empower|insights?)\b/i.test(shown), shown.match(/—|\b(leverage|unlock|seamless|empower|insights?)\b/i)?.[0]);
  check("nothing in it opens a profile link: no request carries one", !/fetch\([^)]*link/.test(words) && !/href=\{link/.test(words));
}

main()
  .catch((e) => {
    failures++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${failures ? "FAILED" : "ok"}: ${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
