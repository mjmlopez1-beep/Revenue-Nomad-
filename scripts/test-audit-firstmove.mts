/**
 * The owner's first-time audit (2026-12-03), the first move and credits wording:
 *
 *   npx tsx scripts/test-audit-firstmove.mts      exits 1 on any failure
 *
 *   - No email on file: "Find <first name> on LinkedIn" copies the note and opens a LinkedIn people search
 *     (a plain https link, a new tab, the company only where the member can see it), and "Add their email"
 *     (+1 credit) opens the record's own add-a-fact editor; nothing is sent from either (NoEmail, NoteSheet,
 *     the person card);
 *   - Mark as sent, or a note used, puts the company in the pipeline at Sent: from today's move, and from a
 *     drafted note at a company outside today's moves (Home's fallback, pipeline.sent);
 *   - "Default voice · Edit" until the member sets a voice (a saved default reads as the default);
 *   - earning reads as earning (owner 2026-12-05: "Add it" with a coin reading +1 credit), and "How credits work" holds the rules in one place;
 *   - company names shown as the brand alone and capitalised, the stored name kept; "1 person you already know";
 *     a seat from 2025 to 2025 reads "2025".
 *
 * No server and no network: lib/table.ts runs in process on a made-up seed in a temporary data folder, removed
 * at the end. Every person and company is made up.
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

const HOUR = 3_600_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(NOW + ms).toISOString();
const today = iso(0).slice(0, 10);
const dir = mkdtempSync(path.join(tmpdir(), "rn-audit-fm-"));

const co = (id: string, name: string, site: string) => ({ id, fields: { name, website: site, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } });
const companies = [
  co("c_work", "WorkCompass - Easy to use Performance Management software", "workcompass.example"),
  co("c_luce", "lucen Software", "lucen.example"),
  co("c_ebay", "eBay", "ebay.example"),
  co("c_mond", "monday.com", "monday.example"),
  co("c_fluid", "FluidCloud", "fluidcloud.example"),
  co("c_harb", "Harborline Pay", "harborline.example"),
];
const members = [
  { id: "mem_ana", name: "Ana Okafor", email: "ana.okafor@example.com", title: "Fractional Head of Sales", token: "tok-ana-afm" },
  { id: "mem_ad", name: "Ada Admin", email: "ada.admin@example.com", title: "Admin", token: "tok-ad-afm" },
];
const seed = { builtAt: iso(-60 * 24 * HOUR), members, companies, engagements: [], contacts: [] };
const seedText = JSON.stringify(seed);
writeFileSync(path.join(dir, "intel-seed.json"), seedText);
const row = (m: string, c: string) => ({ k: `t:${m}:${c}`, c, kind: "adjacent", l: "Hired a fractional CMO in Dec 2025", b: "High", w: "Marketing first, sales next" });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    // A company a member typed with a dash in its name, and one a scan read off a site title (tester, 2026-12-12).
    companies: [
      { id: "c_typed", name: "Northfield Pilot - delete me", by: "mem_ad", at: iso(-HOUR) },
      { id: "c_scanned", name: "Brightline - The platform for field teams", by: "scan", at: iso(-HOUR) },
    ],
    seen: Object.fromEntries(members.map((m) => [m.id, iso(-HOUR)])),
    profiles: Object.fromEntries(members.map((m) => [m.id, { function: "Sales", onboarded: true, icp: { industries: [], employees: [], revenue: [], countries: [] } }])),
    radar: { lastRunAt: null, lastRunDay: null, members: { mem_ana: { sent: {}, days: { [today]: [row("mem_ana", "c_fluid")] } } }, stats: { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 } },
  }),
);

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-not-real",
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "ada.admin@example.com",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_BILLING", "RN_DIGEST", "RN_GOOGLE"]) delete process.env[k];

async function main() {
  const { displayCompanyName } = await import("../lib/companyDisplayName");
  const { chosenVoice, NEUTRAL_VOICE } = await import("../lib/voice");
  const { linkedinSearchLink } = await import("../lib/moveNote");
  const { seatDates } = await import("../app/post/ui3/coIntel");
  const PM = await import("../app/post/ui3/personModel");
  const { creditRules } = await import("../app/post/credits/creditsModel");

  /* ---------- names, pure ---------- */
  console.log("\ncompany names as shown");
  check("a site title's tagline dropped: WorkCompass", displayCompanyName("WorkCompass - Easy to use Performance Management software") === "WorkCompass");
  check("a | tagline and a : tagline dropped", displayCompanyName("Acme Robotics | Robots for every warehouse") === "Acme Robotics" && displayCompanyName("Brightline: The platform for field teams") === "Brightline");
  check("an en dash tagline dropped", displayCompanyName("Northwind – Freight software for small fleets") === "Northwind");
  check("a one-word tail is part of the name: Acme - Robotics stays", displayCompanyName("Acme - Robotics") === "Acme - Robotics");
  check("a hyphen inside a name stays: Coca-Cola", displayCompanyName("Coca-Cola") === "Coca-Cola");
  check("a page's words first keep the whole: Home | Acme", displayCompanyName("Home | Acme Robotics") === "Home | Acme Robotics");
  check("a lowercase slip capitalised: lucen Software", displayCompanyName("lucen Software") === "Lucen Software");
  check("brands written in lowercase keep it: eBay, iCIMS, monday.com, adidas", ["eBay", "iCIMS", "monday.com", "adidas"].every((n) => displayCompanyName(n) === n));
  check("a plain name unchanged", displayCompanyName("FluidCloud") === "FluidCloud" && displayCompanyName("Smith & Sons") === "Smith & Sons");

  /* ---------- seat dates, pure ---------- */
  console.log("\nseat dates");
  check("2025 to 2025 reads 2025", seatDates({ start: "2025", end: "2025", active: false }) === "2025", seatDates({ start: "2025", end: "2025", active: false }));
  check("a real range stays a range", seatDates({ start: "2024-03", end: "2025-06", active: false }) === "Mar 2024 to Jun 2025");
  check("the same month at both ends reads once", PM.tenureLine("2025-03", "2025-03", Date.UTC(2026, 0, 1)).startsWith("Mar 2025 ·"), PM.tenureLine("2025-03", "2025-03", Date.UTC(2026, 0, 1)));

  /* ---------- voice, pure ---------- */
  console.log("\nthe voice line");
  const at = iso(0);
  check("no voice: the default", chosenVoice(null) === null);
  check("a saved voice that is the default word for word: still the default", chosenVoice({ ...NEUTRAL_VOICE, at, by: "you" }) === null);
  check("a voice the member chose: theirs", chosenVoice({ ...NEUTRAL_VOICE, formality: "formal", at, by: "you" })?.formality === "formal");
  const voiceSrc = src("app/post/Voice.tsx");
  check("the line under a note: Default voice · Edit until one is set", /Default voice<\/span>/.test(voiceSrc) && /chosenVoice\(me\.voice/.test(voiceSrc) && !/Want these in your voice/.test(voiceSrc));
  check("Settings says Default voice too", /chosenVoice\(me\.voice\) \?/.test(src("app/post/settings/SettingsPage.tsx")) && !/Not set · neutral voice/.test(src("app/post/settings/SettingsPage.tsx")));

  /* ---------- earning reads as earning ---------- */
  console.log("\ncredits wording");
  check("EARN_WORDS: earn 1 credit", PM.EARN_WORDS.credit === "earn 1 credit" && PM.EARN_WORDS.later === "earn 1 credit once it's checked");
  const card = src("app/post/ui3/PersonCard.tsx");
  // Owner 2026-12-05: "Instead of earn 1 credit it should just show +1 credit". The words name the action; the coin
  // (data-earn from earnMark, set from the amount) reads +1 credit; the accessible name says "plus 1 credit".
  check("the person card: Add it, with the +1 credit coin from the amount (no 'earn' on the button, no '· +1')", /earnMark\(earnAmt\(s\.earn\), `Add \$\{first/.test(card) && /^\s*Add it$/m.test(card) && !/EARN_WORDS/.test(card) && !/· \+1/.test(card.replace(/\/\*\*[\s\S]*?\*\//g, "")));
  const ui3 = ["app/post/ui3/CompanyPeople.tsx", "app/post/ui3/Company.tsx", "app/post/rates/RatesPage.tsx", "app/post/Charge.tsx", "app/post/Benchmarks.tsx", "app/post/company/sections/WayIn.tsx"];
  const plus = ui3.filter((f) => /[">]\s*\+1 credit|· \+1 credit|Enrich \+1/.test(src(f)));
  check("no earning button reads '+1 credit' on the company page, rates or benchmarks", plus.length === 0, plus);
  // One label for seeing an email (button audit #15): "See Dana's email · 1 credit", never Unlock.
  check("spend labels: See Dana's email · 1 credit", /See \{first \? `\$\{first\}'s` : "their"\} \{s\.field === "email" \? "email" : "phone"\} · <span \{\.\.\.spendMark\(s\.price \?\? 1\)\}>\{creditsWord\(s\.price \?\? 1\)\}<\/span>/.test(card));
  const rules = creditRules({ earnCap: 25, proOpens: false, crystal: "none" as never });
  check("How credits work: spend, earn by adding (the member's own cap), earn by confirming, ask first", rules.length === 4 && /up to 25 credits in any 24 hours/.test(rules[1].s) && /first 3 members/.test(rules[2].s) && /asks before it spends/.test(rules[3].s), rules);
  const how = src("app/post/ui3/HowCredits.tsx");
  check("HowCreditsWork: one link that opens the rules in place, and See your credits", /How credits work/.test(how) && /aria-expanded=\{open\}/.test(how) && /creditRules\(c\.me\)/.test(how) && /openPage\("credits"\)/.test(how));

  /* ---------- no email on file ---------- */
  console.log("\nno email on file");
  const li = linkedinSearchLink("Sharad Mehta", "FluidCloud");
  check("a LinkedIn people search for the name and company, https", li === "https://www.linkedin.com/search/results/people/?keywords=Sharad%20Mehta%20FluidCloud", li);
  check("no company: the name alone; no name: none", linkedinSearchLink("Sharad Mehta", null) === "https://www.linkedin.com/search/results/people/?keywords=Sharad%20Mehta" && linkedinSearchLink("  ", "X") === null);
  const ne = src("app/post/NoEmail.tsx");
  check("Find <first> on LinkedIn: a link in a new tab, the note copied in the tap, a line saying so", /Find \{who\} on LinkedIn/.test(ne) && /target="_blank"/.test(ne) && /rel="noopener noreferrer"/.test(ne) && /copyText\(find\.note\)/.test(ne) && /Your note is copied\. Paste it in a LinkedIn message/.test(ne));
  check("Add their email (+1 credit coin): the record's own add-a-fact editor", /earnMark\(earnAmt\(earn\), `Add \$\{first/.test(ne) && /^\s*Add their email$/m.test(ne) && /ui\.edit\(e\.currentTarget, \{ entity: "contact", id: personId, field: "email" \}\)/.test(ne));
  // 2026-12-13 warm note: the one act allowed is the member's own free email finder on the record ({ type: "findEmail" }); it looks, it never sends.
  check("nothing is sent from it: no fetch, no act but the free find on the record", !/fetch\(/.test(ne) && (ne.match(/\.act\(/g) ?? []).length === (ne.match(/\.act\(\{ type: "findEmail", id: personId! \}\)/g) ?? []).length);
  const mn = src("app/post/MoveNote.tsx");
  check("the drafted note offers both, the company only where it shows, the note as it reads now", /find=\{to\?\.name \? \{ name: to\.name, company: m\.hidden \? null : m\.name, note: body(, profile: way\.kind === "know" \? way\.person\.profile \?\? null : null)? \} : null\}/.test(mn) && /onUsed=\{(record|\(\) => record\(\))\}/.test(mn) && /addAt=\{ways\.addAt\}/.test(mn) && /emptyByMove = way\.kind === "buyer" && !!way\.name && way\.email === null/.test(src("app/post/recipient.ts"))); // Dec 21: through useEmailWays
  check("the person card offers it beside No email on file, a locked company never named", /<FindOnLinkedIn/.test(card) && /company: i && !i\.c\.hidden \? i\.c\.name : null/.test(card));
  check("No paid email lookup was added (an owner decision)", !/lookupEmail|emailFinder|findEmail\(/.test(ne + mn));

  /* ---------- names, plural ---------- */
  // Changed (the daily loop, owner Dec 21, 2026): the count of people known left Home; its counts read one and many all the same.
  const DT = await import("../lib/dayTypes");
  check("Home: 1 target is, 2 targets are; 1 thing needs, 2 things need", DT.targetsHead(1) === "1 target is waiting for your first note." && DT.targetsHead(2) === "2 targets are waiting for your first note." && DT.followHead([{ late: 0 }]) === "1 thing needs you." && DT.followHead([{ late: 0 }, { late: 0 }]) === "2 things need you.", [DT.targetsHead(1), DT.followHead([{ late: 0 }])]);
  check("the graph shows the clean name and keeps the stored one", /name: displayCompanyName\(c\.fields\.name \?\? ""\)/.test(src("lib/table.ts")) && /: displayCompanyName\(c\.name\)/.test(src("lib/table.ts")));
  check("a name a member typed is shown whole (\"TEST - delete me\" never reads \"TEST\"): only a scan's or a review's name loses a tagline", /const typed = c\.by !== "scan" && c\.by !== "review";/.test(src("lib/table.ts")) && /name: typed \? c\.name/.test(src("lib/table.ts")));

  /* ---------- in process: names in the view, the pipeline after a note ---------- */
  const T = await import("../lib/table");
  const PA = await import("../lib/pipelineActions");
  const ORIGIN = "https://post.example.com";
  const ANA = "tok-ana-afm";
  const AD = "tok-ad-afm";
  const pub = (id: string) => T.tableInternals.pubId(id);
  const act = (tok: string, a: Record<string, unknown>) => T.perform(tok, a as never, ORIGIN);
  const refused = async (p: Promise<unknown>) => p.then(() => null, (e: Error) => e.message);

  console.log("\nnames in the view");
  const adView = await T.buildView(AD);
  const nameOf = (id: string) => adView.companies.find((c) => c.id === pub(id))?.name;
  check("WorkCompass shows as WorkCompass", nameOf("c_work") === "WorkCompass", nameOf("c_work"));
  check("lucen Software shows as Lucen Software", nameOf("c_luce") === "Lucen Software", nameOf("c_luce"));
  check("a name a member typed shows whole: Northfield Pilot - delete me", nameOf("c_typed") === "Northfield Pilot - delete me", nameOf("c_typed"));
  check("a scan's site title loses its tagline: Brightline", nameOf("c_scanned") === "Brightline", nameOf("c_scanned"));
  check("eBay and monday.com unchanged", nameOf("c_ebay") === "eBay" && nameOf("c_mond") === "monday.com");
  check("the stored seed is not rewritten", readFileSync(path.join(dir, "intel-seed.json"), "utf8") === seedText && !/"name":"WorkCompass"/.test(readFileSync(path.join(dir, "intel.json"), "utf8")));

  console.log("\nthe pipeline after a note");
  const entries = async () => (await PA.pipelineViewFor(ANA))!.entries;
  check("before: an empty pipeline", (await entries()).length === 0);
  // Today's move marked as sent (Home's first move): the company is in the pipeline at Sent.
  const r1 = await refused(act(ANA, { type: "move", id: pub("c_fluid"), op: "sent", channel: "email", to: { name: "Sharad Mehta", role: "CEO" } }));
  const e1 = (await entries()).find((e) => e.company === pub("c_fluid"));
  check("Mark as sent on the first move: FluidCloud at Sent", r1 === null && e1?.stage === "sent", { r1, e1 });
  // A note at a company outside today's moves (Home's fallback, the company page, the person card): pipeline.sent with mark.
  const visible = !adView.companies.find((c) => c.id === pub("c_harb"))?.hidden;
  const r2 = await refused(act(AD, { type: "pipeline.sent", companyId: pub("c_harb"), from: "record", channel: "email", to: { name: "Dana Reyes", role: "CEO" }, mark: true }));
  const e2 = (await PA.pipelineViewFor(AD))!.entries.find((e) => e.company === pub("c_harb"));
  check("Mark as sent from a drafted note outside today's moves: at Sent too", visible && r2 === null && e2?.stage === "sent", { visible, r2, e2 });
  // Used twice: still one deal.
  await act(AD, { type: "pipeline.sent", companyId: pub("c_harb"), from: "record", channel: "email" });
  check("a note used again: still one deal", (await PA.pipelineViewFor(AD))!.entries.filter((e) => e.company === pub("c_harb")).length === 1);
  // Changed (the daily loop, owner Dec 21, 2026): a target's note is the shared sheet (DraftSheet), which logs pipeline.sent itself; nothing depends on the day's move.
  check("Home's notes: sent, marked sent, or a yes to Did you send it goes into the pipeline (pipeline.sent)", /<DraftSheet/.test(src("app/post/ui3/HomeLoop.tsx")) && /onUsed=\{onMaybe \? \(\) => onMaybe\(\{ type: "pipeline\.sent"/.test(card) && /pipelineAct\(\{ \.\.\.maybe, mark: true \}/.test(src("app/post/ui3/HomeLoop.tsx")) && /markAsSent\(toast, \{ type: "pipeline\.sent"/.test(card));
  check("the person card: a note copied or taken to LinkedIn asks Did you send it?, and only a yes goes into the pipeline", /const used = \(before = ""\) => \{\s*if \(i && !i\.c\.hidden && note\) askSent\(toast, \(\) => markAsSent\(toast, \{ type: "pipeline\.sent"/.test(card) && /if \(ok\) used\("Note copied\."\);/.test(card));
}

main()
  .catch((e) => {
    failed++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
