/**
 * Checks of the third round of QA fixes (two new-member journeys, trial to Free and trial to paid).
 * The billing fixes (B1, B13, B14, B15, B16, B17) are checked in scripts/test-billing.mts; these are
 * the rest, in process on a made-up seed in a temporary data folder. Every company and person is
 * made up, and nothing leaves the machine.
 *
 *   npx tsx scripts/test-qafix3.mts      exits 1 on any failure
 *
 *  - B2, A23: the person card sits above its own scrim, its sections are its own whatever else loads,
 *    and a locked person has Open the company.
 *  - A42, A13, A27: a seat at a company the member added holds its facts at 0 (EngagementRec.pending):
 *    they are never counted as credits to earn (the wall, Home, the next move, the weekly email),
 *    the words say why, and the wall points at facts that pay now.
 *  - A40: a locked company's About is locked whole (table, ?about=, the connector), and the record
 *    describes it by its free facts.
 *  - A15, B9, A48: one definition of "fits your ideal client" (fitsIcp), the same count from
 *    onboarding, Set it up for me, Home, Find, Settings and Referral partners; a saved list named as itself.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-qafix3-"));
const DAY = 86_400_000;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const TEST_KEY = Buffer.alloc(32, 9).toString("base64");

const co = (id: string, name: string, fields: Record<string, string>) => ({ id, fields: { name, website: `${id.slice(2)}.example`, ...fields } });
const companies = [
  // Fits the ideal client below in full (SaaS, 51-200, $5M-$20M, United States).
  co("c_fit1", "Larkspur Tallyworks", { industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" }),
  co("c_fit2", "Quarrystone Ledger", { industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Denver, CO" }),
  // A maybe: its revenue is not on file.
  co("c_maybe", "Brackenfield Notes", { industry: "SaaS", employees: "51–200", hq: "Boston, MA" }),
  // Nothing the ideal client asks about is on file.
  co("c_blank", "Thistledown Wares", {}),
  // Conflicts: another industry.
  co("c_no", "Marrowgate Foods", { industry: "Food & Beverage", employees: "51–200", revenue: "$5M–$20M", hq: "Chicago, IL" }),
  // A locked company with an About that names its own product and town.
  co("c_about", "Glimmerreach Robotics", { industry: "SaaS", employees: "11–50", revenue: "$5M–$20M", hq: "Austin, TX", about: "Glimmerreach builds the PalletPilot arm for grocers in Round Rock." }),
];
const engagements = [
  { id: "e_fit1", companyId: "c_fit1", fields: { source: "Published engagement", function: "Marketing", role: "Fractional CMO", operator: "Holder Amesqa", start: "2025-01", status: "Active", type: "Fractional" } },
  { id: "e_about", companyId: "c_about", fields: { source: "Published engagement", function: "Sales", role: "Fractional VP Sales", operator: "Holder Birchqa", start: "2024-02", status: "Ended", type: "Fractional" } },
];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: ago(30 * DAY), members: [], companies, engagements, contacts: [] }));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: {}, profiles: {}, members: [] }));

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-qafix3@example.com",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_FREE_COMPANY", "RN_GOOGLE", "RN_BILLING", "RN_AI_DRAFTS", "ANTHROPIC_API_KEY", "RN_AI_MODEL", "ANTHROPIC_BASE_URL", "ANTHROPIC_AUTH_TOKEN"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 404 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};
const src = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

async function main() {
  const t = await import("../lib/table");
  const model = await import("../app/post/model");
  const SM = await import("../app/onboard/setupModel");
  const FM = await import("../app/post/find/findModel");
  const PM = await import("../app/post/partnersModel");
  const tools = await import("../lib/mcp/tools");

  /* ---------- B2, A23: the person card ---------- */
  console.log("\nThe person card (B2, A23)");
  const css = src("app/post/personBubble.css");
  const post = src("app/post/post.css");
  const z = (re: RegExp, s: string) => Number(re.exec(s)?.[1] ?? NaN);
  const scrimZ = z(/\.tp-pop-scrim \{[^}]*z-index: (\d+)/, post);
  const cardZ = z(/\.tp-pop\.pb \{[^}]*z-index: (\d+)/, css);
  check("the card sits above its own scrim, so its buttons take the click", cardZ > scrimZ, { cardZ, scrimZ });
  check(
    "inside the card .pb-sec, .pb-x, .pb-link, .pb-card and .pb-chips are its own (the proposal builder's same names never reach it)",
    /\.tp-pop\.pb \.pb-sec \{[^}]*display: flex;[^}]*grid-template-columns: none;/.test(css) && /\.tp-pop\.pb \.pb-x \{[^}]*position: static;/.test(css) && /\.tp-pop\.pb \.pb-link \{[^}]*color: var\(--pine/.test(css) && /\.tp-pop\.pb \.pb-card/.test(css) && /\.tp-pop\.pb \.pb-chips/.test(css),
  );
  const pb = src("app/post/PersonBubble.tsx");
  check("a locked person's card has Open the company", /\{app && !here && \(/.test(pb) && !/app && !coLocked && !here/.test(pb));

  /* ---------- the member ---------- */
  const fia = await t.joinMember("Fia Heldqa", "fia.heldqa@example.com", undefined, "10.3.3.1");
  const FIA = fia.token;
  await t.perform(FIA, { type: "profile", function: "Sales", icp: { industries: ["SaaS"], employees: ["51–200"], revenue: ["$5M–$20M"], countries: ["United States"] } } as Parameters<typeof t.perform>[1]);

  /* ---------- A42, A13, A27: facts held as pending ---------- */
  console.log("\nFacts held for a company the member added (A42, A13, A27)");
  const add = await t.perform(FIA, { type: "add", company: "Hollowmere Kilnworks", newEngagement: true, operatorMemberId: "me", engagementFields: { function: "Sales", type: "Fractional", status: "Active", operator: "Fia Heldqa" } } as Parameters<typeof t.perform>[1]);
  let v = await t.buildView(FIA);
  const mineCo = v.companies.find((c) => c.name === "Hollowmere Kilnworks");
  const seat = mineCo?.engagements.find((e) => e.yours);
  check("the seat at a company the member added is theirs and marked pending", !!add && !!seat && seat.pending === true, seat ? { yours: seat.yours, pending: seat.pending } : mineCo);
  let infos = model.deriveAll(v.companies);
  let seats = model.mySeats(infos, v.me!);
  check("its missing facts are held, never counted as credits to earn", model.seatsMissing(seats) === 0 && model.seatsHeld(seats) > 0, { missing: model.seatsMissing(seats), held: model.seatsHeld(seats) });
  const c0 = v.me!.credits;
  const fill = await t.perform(FIA, { type: "fill", entity: "engagement", id: seat!.id, field: "role", value: "Fractional VP Sales" } as Parameters<typeof t.perform>[1]);
  v = await t.buildView(FIA);
  const row = v.ledger.find((l) => l.reason === "fill");
  check("a fact added there earns 0 for now, and the ledger says it is held", !!fill && v.me!.credits === c0 && !!row && row.delta === 0 && row.pending === true, { credits: [c0, v.me!.credits], row });
  check("the words say why, plainly", model.HELD_WORDS === "Credits for a company you added arrive once a member confirms it." && !/—/.test(model.HELD_WORDS));
  const ui = src("app/post/ui.tsx");
  check(
    "the zero-credit wall's Earn one never sends them to a held seat: a fact at a company already open to them instead, with the held words",
    ui.includes("const known = ui.seats.missing > 0 ? null : ui.earnKnown;") && ui.includes('"Add a fact at a company you opened"') && ui.includes("${held}") && ui.includes("HELD_WORDS"),
  );
  const tp = src("app/post/TradingPost.tsx");
  check("the companies it picks from never include one with the member's own held seat", tp.includes("&& !i.engs.some((e) => e.pending)") && tp.includes("earnKnown: hasKnownGap ? showKnownGap : undefined"));
  const home2 = src("app/post/Home2.tsx");
  check("Home's Earn up to N counts only what pays now (the seats' pay-now count)", home2.includes("const missing = ui.seats.missing;") && /Earn up to \{plural\(Math\.min\(missing, me\.earnCap\)/.test(home2));
  const setupSeats = src("app/onboard/SetupSeats.tsx");
  check("onboarding step 2 no longer promises a tick it can't keep, and says why when a credit is held", !/watch it tick/.test(setupSeats) && setupSeats.includes("SETUP_EARN_LINE") && /earns once another member confirms it/.test(src("app/onboard/setupModel.ts")));
  const seatsPage = src("app/post/Seats.tsx");
  check("Your seats says a held seat's answers earn later, not +1 credit", seatsPage.includes('held ? "Credit held"') && seatsPage.includes("data-held") && seatsPage.includes("const earns = earnRoom(ui.me) > 0 && !held;"));
  check("the weekly email's missing facts leave held seats out", src("lib/table.ts").includes("if (holder && !(s.pendingSeats ?? []).some((x) => x.memberId === holder.id && x.companyId === e.companyId)) missing.set("));

  /* ---------- A40: the About stays behind the lock ---------- */
  console.log("\nA locked company's About (A40)");
  v = await t.buildView(FIA);
  const locked = v.companies.find((c) => c.hidden && c.cells.industry?.s === "value" && c.cells.employees?.s === "value" && c.cells.employees.v === "11–50");
  check("set-up: the company with an About is locked for Fia", !!locked);
  check("the table carries its About locked: no text, no marker to fetch", locked?.cells.about?.s === "locked", locked?.cells.about);
  const ab = await t.aboutCells(FIA, [locked!.id]);
  check("GET ?about= gives it locked, with no text", ab?.about[locked!.id]?.s === "locked" && !JSON.stringify(ab).includes("PalletPilot") && !JSON.stringify(ab).includes("Round Rock"), ab);
  check("nothing of it is anywhere in the view", !JSON.stringify(v).includes("PalletPilot") && !JSON.stringify(v).includes("Round Rock") && !JSON.stringify(v).includes("Glimmerreach"));
  const member = (await t.memberForToken(FIA))!;
  const gc = await tools.getCompany({ member, origin: "https://post.example.com" }, { company: locked!.id });
  check("the connector's get_company keeps it locked and says to describe the company by its free facts", /locked until you unlock/.test(String(gc.about)) && /free facts/.test(String(gc.about_note)) && !JSON.stringify(gc).includes("PalletPilot"), { about: gc.about, note: gc.about_note });
  const line = model.lockedAboutLine(locked!.cells);
  check("the record describes it by its free facts only", line === "A SaaS company with 11–50 employees and $5M–$20M in revenue, based in TX." && !/Glimmer/.test(line), line);
  check("the record's About section uses it for a locked company", src("app/post/company/sections/Record.tsx").includes("{lockedAboutLine(c.cells)} Its About opens with the company."));
  // Once Fia opens the company (2 credits), the About is whole again.
  await t.perform(FIA, { type: "unlock", entity: "company", id: locked!.id, field: "identity" } as Parameters<typeof t.perform>[1]);
  const abOpen = await t.aboutCells(FIA, [locked!.id]);
  check("once the company is open to them, the About reads whole", abOpen?.about[locked!.id]?.s === "value" && JSON.stringify(abOpen).includes("PalletPilot"), abOpen?.about[locked!.id]?.s);

  /* ---------- A15, B9, A48: one fit ---------- */
  console.log("\nOne count for fits your ideal client (A15, B9, A48)");
  v = await t.buildView(FIA);
  infos = model.deriveAll(v.companies);
  const me = v.me!;
  const fit = model.icpFitCount(infos, me.icp);
  const byMatch = infos.filter((i) => !model.isFirm(i.c) && model.icpMatch(me.icp, i.c) === "match").length;
  check("the definition: every free fact asked for on file and matching (the two full matches, never the maybe or the blank)", fit === 2 && fit === byMatch, { fit, byMatch });
  const ic = SM.idealCounts(infos, me, { fn: "Sales", icp: me.icp ?? null, before: null, suggested: [] });
  check("onboarding's count (and Set it up for me's, which reads the same) is that count", ic.match === fit, ic.match);
  check("Find's line: the fit, and the maybes apart", FM.icpLine(infos, me).match === fit && FM.icpLine(infos, me).maybe >= 1, FM.icpLine(infos, me));
  check("Referral partners count the same companies", PM.partnerGroups(infos, me).fits === fit, PM.partnerGroups(infos, me).fits);
  // The "Your ideal client" list (Home's starter list): its spelled filters, through the table's own filtering.
  const starter = (await import("../app/post/find/lists")).starterLists(me, infos).find((x) => x.key === "icp");
  const pl = starter ? model.placeFilters(starter.place) : null;
  const listed = pl ? model.applyFilters(model.rowsFor("companies", infos), pl.f, pl.v ?? "all", "", me, true).rows.length : -1;
  check("the Your ideal client list holds the same companies", listed === fit, { listed, fit });
  // Fix3 #3: a list saved from Find is the list its preview counted (37 in the preview was 7 in the table: the ideal
  // client was written out as hard filters, which dropped every company with a part not on file).
  {
    const on = { ...model.EMPTY_FILTERS, icp: true };
    const run = FM.findRun("companies", infos, me, on, "", "best", null);
    const saved = FM.listPlace("companies", on, "", "best", me.icp);
    const sp = model.placeFilters(saved.place);
    const inTable = model.applyFilters(model.rowsFor(sp.t ?? "companies", infos), sp.f, sp.v ?? "all", sp.q, me, true).rows.length;
    check("Find's preview count is the saved list's rows: one definition of the filter", run.n === inTable && run.n > fit, { preview: run.n, inTable, fit });
    const hard = model.applyFilters(model.rowsFor("companies", infos), model.withIcpSpelled(on, me.icp), "all", "", me, true).rows.length;
    check("...which the ideal client written out as hard filters was not (the bug)", hard < run.n, { hard, preview: run.n });
    check("...and the alert still spells the ideal client out for the email", JSON.stringify(saved.criteria) === JSON.stringify(model.criteriaOf(model.withIcpSpelled(on, me.icp), null)));
    const sx = FM.icpSplit(run.rows, on, me);
    check("the preview says what its count is: the fit (the one count), and the ones that might, apart", sx?.fit === fit && sx.fit + sx.might === run.n && /fit your ideal client, \d+ might \(a part is not on file\)/.test(FM.icpSplitWords(sx!)), sx);
    check("...and nothing with the ideal client off", FM.icpSplit(run.rows, { icp: false }, me) === null);
    const findSrc = src("app/post/find/Find.tsx");
    check("Find saves through that one definition and no longer says N in your ideal client", findSrc.includes("listPlace(p.kind, p.f, p.q, p.sort, me.icp)") && !findSrc.includes("in your ideal client\" : \"\"") && findSrc.includes("icpSplitWords(split)"));
    check("a saved list of companies opens as the list itself, in the table", tp.includes('if (x.t === "companies") setTargetsMode("table");') && src("app/post/ui3/Targets.tsx").includes("useSyncExternalStore(onTargetsMode, targetsMode"));
  }
  check("Home's market strip and Find card read it", home2.includes("const market = hasIcp ? infos.filter((i) => fitsIcp(me.icp, i.c)) : infos;") && home2.includes("icpFitCount(infos, me.icp)"));
  check("Settings reads it", src("app/post/settings/SettingsPage.tsx").includes("list.filter((i) => fitsIcp(d.icp, i.c))"));
  const wb = src("app/post/workbench/CompaniesWorkbench.tsx");
  check("Companies' Your ideal client view lists exactly those, and a saved list open by name is named as itself in the picker", wb.includes("filtered0.filter((r) => fitsIcp(me.icp, r.i.c))") && wb.includes('label: named, hint: "Your saved list"') && wb.includes("viewsShown.map((v) => ("));
}

main()
  .catch((e) => {
    failures++;
    console.log(`FAIL the suite stopped: ${(e as Error).stack ?? e}`);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${failures ? "FAILED" : "ok"}: ${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
