/**
 * Investors you work with (lib/investors): the member's own list of private equity and venture firms,
 * the firm field (a name or a website in any form, suggestions, an unknown firm added), the portfolio
 * reader on fixture pages, the diff (a new company is news, an unchanged page is none, the first read
 * is a baseline), the investor-new-company and investor-add-on signals (High for a follower above an
 * ordinary open role, capped and unnamed for anyone else), Free's lock rules (a locked company is
 * described, never named), the RevOps private equity path, the admin counts, the connector's fields
 * and the words. Every firm and company is made up. No network.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

/* ---------- a scratch table ---------- */

const dir = mkdtempSync(path.join(tmpdir(), "rn-investors-"));
const seed = {
  builtAt: "2026-10-01T00:00:00.000Z",
  members: [
    { id: "m1", name: "Rita Revops", email: "rita@example.com", title: "Fractional VP RevOps", token: "tok-rita" },
    { id: "m2", name: "Nate Other", email: "nate@example.com", title: "Fractional VP RevOps", token: "tok-nate" },
  ],
  companies: [
    { id: "c_quill", fields: { name: "Quillfeather Analytics", website: "quillfeather.com", hq: "Austin, TX", industry: "SaaS" } },
    // A platform with its last Sales leader gone: the RevOps private equity path.
    { id: "c_marrow", fields: { name: "Marrowgate Labs", website: "marrowgatelabs.com", hq: "Boston, MA", industry: "SaaS" } },
  ],
  engagements: [
    { id: "e_quill", companyId: "c_quill", fields: { source: "Published engagement", operator: "Rita Revops", function: "RevOps", type: "Fractional", start: "2025-01", status: "Active", end: "Ongoing" } },
    { id: "e_marrow_sales", companyId: "c_marrow", fields: { source: "Published engagement", operator: "Pat Past", role: "Fractional VP Sales", function: "Sales", type: "Fractional", start: "2025-06", status: "Ended", end: "2026-10" } },
  ],
  contacts: [],
};
writeFileSync(path.join(dir, "seed.json"), JSON.stringify(seed));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1" });
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_INVESTORS"]) delete process.env[k];
console.error = process.env.INVESTORS_DEBUG ? console.error : () => {};
console.warn = () => {};
console.log = ((log) => (...a: unknown[]) => (/^(PASS|FAIL|\n|[0-9]+ passed)/.test(String(a[0])) ? log(...a) : undefined))(console.log);

const types = await import("../lib/investors/types");
const read = await import("../lib/investors/read");
const store = await import("../lib/investors/store");
const run = await import("../lib/investors/run");
const t = await import("../lib/table");
const sig = await import("../lib/radar/signals");
const match = await import("../lib/radar/match");
const present = await import("../lib/radar/present");
const rtypes = await import("../lib/radar/types");
const schedule = await import("../lib/schedule");

/* ---------- the firm field ---------- */

console.log("\nThe firm field: a name or a website, in any form");
const firms = [
  { id: "f1", name: "Northfield Capital", website: "northfieldcap.com" },
  { id: "f2", name: "Harbor & Pine Partners", website: "harborpine.com" },
  { id: "f3", name: "Lantern Ridge Equity", website: null },
];
eq("'north' suggests Northfield Capital", types.suggestFirms(firms, "north").map((f) => f.name), ["Northfield Capital"]);
eq("'www.northfieldcap.com/' resolves to the same firm", types.suggestFirms(firms, "www.northfieldcap.com/").map((f) => f.name), ["Northfield Capital"]);
eq("  and 'https://NorthfieldCap.com/portfolio' too", types.firmFor(firms, "https://NorthfieldCap.com/portfolio")?.id, "f1");
eq("'harbor and pine' finds Harbor & Pine Partners", types.suggestFirms(firms, "harbor and pine").map((f) => f.id), ["f2"]);
eq("one letter suggests nothing yet", types.suggestFirms(firms, "n"), []);
eq("a website alone names the firm from it", types.cleanFirmInput({ website: "www.brambleton-partners.com" }), { name: "Brambleton Partners", website: "brambleton-partners.com" });
check("an empty entry is the only one refused", types.cleanFirmInput({ name: "  " }) === null && types.cleanFirmInput({ name: "Q2" }) !== null);
eq("the short name", [types.shortFirm("Northfield Capital"), types.shortFirm("The Harbor Group"), types.shortFirm("Capital Partners")], ["Northfield", "Harbor", "Capital Partners"]);

/* ---------- the member's list ---------- */

console.log("\nThe member's list: added, never refused, private");
const add1 = await t.perform("tok-rita", { type: "investor", op: "add", name: "Northfield Capital", website: "northfieldcap.com", rel: "know" });
check("a firm Merlin never saw is added to Merlin", /^Added Northfield Capital\./.test(add1.message) && !!add1.id, add1);
const nfId = add1.id!;
const again = await t.perform("tok-rita", { type: "investor", op: "add", name: "www.northfieldcap.com", rel: "placed" });
check("the same firm typed as a website is the same firm, with the new relationship", again.id === nfId && /on your list already/.test(again.message), again);
const add2 = await t.perform("tok-rita", { type: "investor", op: "add", website: "https://www.brambleton-partners.com/about", rel: "pitched" });
check("a website alone adds the firm by its name", /^Added Brambleton Partners\./.test(add2.message), add2);
let s0 = await t.loadState();
eq("both firms are on Merlin", Object.values(s0.investors?.firms ?? {}).map((f) => [f.name, f.website]).sort(), [["Brambleton Partners", "brambleton-partners.com"], ["Northfield Capital", "northfieldcap.com"]]);
const ritaView = await t.buildView("tok-rita", { fresh: true });
eq("the member sees their own list, with how they know each", ritaView.me?.investors?.map((x) => [x.name, x.rel]), [["Northfield Capital", "placed"], ["Brambleton Partners", "pitched"]]);
const nateView = await t.buildView("tok-nate", { fresh: true });
eq("another member sees none of it", nateView.me?.investors ?? [], []);
const sugg = await t.firmMatches("tok-nate", "northf");
eq("the field suggests the firm on file to anyone, never who follows it", sugg, [{ id: nfId, name: "Northfield Capital", website: "northfieldcap.com" }]);
eq("  and nothing signed out", await t.firmMatches(null, "northf"), []);
const brId = Object.values((await t.loadState()).investors!.firms).find((f) => f.name === "Brambleton Partners")!.id;
const rm = await t.perform("tok-rita", { type: "investor", op: "remove", firmId: brId });
check("remove takes it off their list", /^Removed Brambleton Partners/.test(rm.message) && (await t.buildView("tok-rita", { fresh: true })).me?.investors?.length === 1, rm);
const bad = await t.perform("tok-rita", { type: "investor", op: "rel", firmId: nfId, rel: "best friends" }).catch((e: Error) => e);
check("a relationship that isn't offered is refused with the choices", bad instanceof Error, bad);

/* ---------- the portfolio reader ---------- */

console.log("\nThe portfolio reader (fixture pages, no network)");
const PORTFOLIO_1 = `
<html><body><nav><a href="/about">About</a><a href="https://www.linkedin.com/company/northfield">LinkedIn</a></nav>
<div class="co"><a href="https://quillfeather.com">Quillfeather Analytics</a><p>Investment date: March 2025</p></div>
<div class="co"><a href="https://www.cobaltreed.com/"><img src="x.png" alt="Cobalt Reed logo"></a></div>
<div class="co"><a href="/portfolio/tidewater-foods">Tidewater Foods</a></div>
</body></html>`;
const PORTFOLIO_2 = PORTFOLIO_1.replace(
  "</body>",
  `<div class="co"><a href="https://marrowgatelabs.com">Marrowgate Labs</a><p>Platform · Acquired Dec 12, 2026</p></div>
   <div class="co"><a href="https://fernhollow.com">Fernhollow Supply</a><p>Add-on to Marrowgate Labs</p></div></body>`,
);
const items = read.extractPortfolio(PORTFOLIO_1, "https://northfieldcap.com/portfolio", "northfieldcap.com");
eq("companies from a portfolio page: off-site links and own company pages, never social or menu links", items.map((x) => x.name), ["Quillfeather Analytics", "Cobalt Reed", "Tidewater Foods"]);
eq("  a stated month is kept as its first day", items[0].acquired, "2025-03-01");
const items2 = read.extractPortfolio(PORTFOLIO_2, "https://northfieldcap.com/portfolio", "northfieldcap.com");
eq("a platform and an add-on, only as the page states them", items2.slice(3).map((x) => [x.name, x.deal ?? null, x.addOnTo ?? null, x.acquired ?? null]), [["Marrowgate Labs", "platform", null, "2026-12-12"], ["Fernhollow Supply", "add-on", "Marrowgate Labs", null]]);
const pages: Record<string, string> = { "https://northfieldcap.com/": `<a href="/portfolio">Our portfolio</a>`, "https://northfieldcap.com/portfolio": PORTFOLIO_1 };
const asked: string[] = [];
const fake = (src: Record<string, string>) => ({
  fetchHome: async (domain: string) => ({ ok: true as const, url: `https://${domain}/`, host: domain, status: 200, html: src[`https://${domain}/`] ?? "", truncated: false }),
  fetchPage: async (url: string) => {
    asked.push(url);
    const html = src[url.replace(/\/+$/, "")] ?? src[url];
    return html ? { ok: true as const, url: url.replace(/\/+$/, ""), host: new URL(url).host, status: 200, html, truncated: false } : { ok: false as const, kind: "failed" as const, reason: "404" };
  },
});
const r1 = await read.readPortfolio("northfieldcap.com", fake(pages));
eq("the reader finds the portfolio page from the homepage's link", [r1.ok, r1.url, r1.items.length], [true, "https://northfieldcap.com/portfolio", 3]);
const r0 = await read.readPortfolio("emptyfirm.com", fake({ "https://emptyfirm.com/": "<p>Hello</p>" }));
check("no portfolio page: a miss, never a throw, and only the guessed pages tried", !r0.ok && asked.filter((u) => u.includes("emptyfirm")).length <= read.PAGE_CAP + 2, r0);
check("  each guess is one of the usual addresses", asked.filter((u) => u.includes("emptyfirm")).every((u) => read.PORTFOLIO_GUESSES.some((g) => u.endsWith(g))));

/* ---------- the diff and the signal ---------- */

console.log("\nThe diff: a new company is news, an unchanged page is none");
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const first = await t.saveInvestorRead(nfId, { ok: true, url: "https://northfieldcap.com/portfolio", items }, iso(NOW - 3 * 86_400_000));
eq("the first read is the baseline: every company kept, none news", first.added, 3);
const since = NOW - 30 * 86_400_000;
const detect = async () => sig.detectSignals(await t.loadSeed(), await t.loadState(), since, NOW).filter((x) => rtypes.isInvestorKind(x.kind));
eq("  no signal from a first read", (await detect()).length, 0);
let st = await t.loadState();
const quill = st.investors!.firms[nfId].companies.find((c) => c.name === "Quillfeather Analytics")!;
eq("a company on file is linked, never made twice", quill.companyId, "c_quill");
const madeUp = st.investors!.firms[nfId].companies.find((c) => c.name === "Cobalt Reed")!;
check("a company Merlin didn't have is added to Merlin", !!madeUp.companyId && !!(await t.loadState()).companies.find((c) => c.id === madeUp.companyId));
const same = await t.saveInvestorRead(nfId, { ok: true, url: "https://northfieldcap.com/portfolio", items }, iso(NOW - 2 * 86_400_000));
eq("the same page again: nothing new", [same.added, (await detect()).length], [0, 0]);
const second = await t.saveInvestorRead(nfId, { ok: true, url: "https://northfieldcap.com/portfolio", items: items2 }, iso(NOW - 3_600_000));
eq("a new read with two more: both kept with their first-seen day", second.added, 2);
st = await t.loadState();
const marrow = st.investors!.firms[nfId].companies.find((c) => c.name === "Marrowgate Labs")!;
const fern = st.investors!.firms[nfId].companies.find((c) => c.name === "Fernhollow Supply")!;
eq("  the platform, its stated day and its source", [marrow.companyId, marrow.deal, marrow.acquired, marrow.source.kind], ["c_marrow", "platform", "2026-12-12", "portfolio"]);
eq("  the add-on, under its platform", [fern.deal, fern.platformOf], ["add-on", "c_marrow"]);
const found = await detect();
eq("each new company is a signal, and the stated add-on one at its platform", found.map((x) => [x.kind, x.companyId === "c_marrow" ? "marrow" : x.companyId === fern.companyId ? "fern" : x.companyId]).sort(), [["investor-add-on", "marrow"], ["investor-new-company", "fern"], ["investor-new-company", "marrow"]].sort());
const mSig = found.find((x) => x.kind === "investor-new-company" && x.companyId === "c_marrow")!;
eq("  dated by the day the page states", [mSig.happened, mSig.inv?.firm, mSig.inv?.deal], ["2026-12-12", "Northfield Capital", "platform"]);
eq("  and the Sales seat that ended rides along", mSig.inv?.sales, "left");
const gone = await t.saveInvestorRead(nfId, { ok: true, url: "https://northfieldcap.com/portfolio", items: items2.filter((x) => x.name !== "Tidewater Foods") }, iso(NOW - 1_800_000));
eq("a company gone from the page is marked gone, never news", [gone.gone, (await detect()).length], [1, 3]);
const failedRead = await t.saveInvestorRead(nfId, { ok: false, why: "blocked", items: [] }, iso(NOW - 600_000));
eq("a failed read changes nothing but the note", [failedRead.added, failedRead.gone, (await t.loadState()).investors!.firms[nfId].lastRead?.ok], [0, 0, false]);
const old = types.isNewHolding({ firstSeen: iso(NOW), acquired: "2024-05-01" }, NOW);
check("a company the page says was bought years ago is never news", !old);

/* ---------- who it is for ---------- */

console.log("\nHigh for the member who works with the firm, never for anyone else");
const seedNow = await t.loadSeed();
st = await t.loadState();
const pRita = match.profileOf(seedNow, st, "m1", "RevOps");
const pNate = { ...match.profileOf(seedNow, st, "m2", "RevOps"), any: true };
check("the member's profile carries their firms", pRita.investors?.get(nfId) === "placed");
const ritaS = match.scoreFor(mSig, { ...pRita, any: true }, { nowMs: NOW });
const nateS = match.scoreFor(mSig, pNate, { nowMs: NOW });
eq("the follower: High", ritaS?.band, "High");
check("  ranked above an ordinary open role, even at a Hot path", (ritaS?.score ?? 0) > match.ROLE_P * 1.6, ritaS?.score);
eq("  the warm path and who buys", ritaS?.why, "Northfield placed you before. Often bought through Northfield's operating team.");
check("anyone else: never High", !!nateS && nateS.band !== "High", nateS);
check("  and the firm is not named to them", !JSON.stringify([nateS?.why, nateS?.whyNow]).includes("Northfield"), nateS);
const noFn = match.scoreFor(mSig, { ...pRita, fn: null, any: true }, { nowMs: NOW });
check("no function set: nothing", noFn === null);

/* ---------- RevOps and the private equity path ---------- */

console.log("\nRevOps: the private equity path reads whole");
check("a new platform with its Sales leader gone: the VP RevOps line", /as a platform on Dec 12, after its last Sales leader left · a new platform usually hires its VP RevOps next$/.test(ritaS?.whyNow ?? ""), ritaS?.whyNow);
const openWay = match.investorWhyNow({ kind: "investor-new-company", inv: { firmId: nfId, firm: "Northfield Capital", day: "2026-12-12", deal: "platform", sales: "open" } }, "RevOps", true);
eq("  and with a Sales search open", openWay, "Joined Northfield Capital's portfolio as a platform on Dec 12, with a Sales leader search open · a new platform usually hires its VP RevOps next");
const plain = match.investorWhyNow({ kind: "investor-new-company", inv: { firmId: nfId, firm: "Northfield Capital", day: "2026-12-12" } }, "RevOps", true);
check("no platform or Sales search: a weaker line", plain.endsWith("new owners usually rebuild the revenue engine") && !plain.includes("VP RevOps"), plain);
const addOn = found.find((x) => x.kind === "investor-add-on")!;
const addS = match.scoreFor(addOn, { ...pRita, any: true }, { nowMs: NOW });
check("two brands merging: a VP RevOps job", /two brands to merge onto one revenue system, a VP RevOps job/.test(addS?.whyNow ?? ""), addS?.whyNow);
const mkt = match.investorWhyNow({ kind: "investor-new-company", inv: { firmId: nfId, firm: "Northfield Capital", day: "2026-12-12", deal: "platform", sales: "open" } }, "Marketing", true);
check("another function: the general line", mkt.endsWith("new owners usually bring in operators fast"), mkt);
check("the why-now never names the company", !JSON.stringify([ritaS?.whyNow, addS?.whyNow]).includes("Marrowgate") && !JSON.stringify(addS?.whyNow).includes("Fernhollow"));

/* ---------- the card: Free's lock rules ---------- */

console.log("\nThe card: a locked company described, never named");
const ctx = { cardId: (x: string) => x, coId: (x: string) => x, url: "/x" };
const ms = { ...ritaS!, why: ritaS!.why, whyNow: ritaS!.whyNow, follows: "placed" };
eq("seen: the firm adds the company, on the day", present.cardOf(ms, { ...ctx, visible: () => true }).headline, "Northfield Capital added Marrowgate Labs to its portfolio as a platform on Dec 12");
const locked = present.cardOf(ms, { ...ctx, visible: () => false });
check("locked: the company described, never named", !JSON.stringify(locked).includes("Marrowgate") && locked.headline.includes("Northfield Capital"), locked.headline);
const nateCard = present.cardOf({ ...nateS!, why: nateS!.why }, { ...ctx, visible: () => false });
check("  anyone else, locked: neither the company nor the firm", !/Marrowgate|Northfield/.test(JSON.stringify(nateCard)), nateCard.headline);
const addCardLocked = present.cardOf({ ...addS!, why: addS!.why, follows: "placed" }, { ...ctx, visible: (id: string) => id === "c_marrow" });
check("an add-on: the other company is named only where the member may see it", !JSON.stringify(addCardLocked).includes("Fernhollow") && addCardLocked.headline.includes("another company"), addCardLocked.headline);
eq("the day's view line", present.viewLine(ms), `Added to Northfield Capital's portfolio as a platform on Dec 12 · ${ms.why}`);

/* ---------- the job ---------- */

console.log("\nThe job: daily for followed firms, every 30 days for the rest, off unless switched on");
eq("due: a followed firm after a day, another after 30", [types.firmDue({ lastRead: { at: iso(NOW - 2 * 86_400_000) } }, true, NOW), types.firmDue({ lastRead: { at: iso(NOW - 2 * 86_400_000) } }, false, NOW), types.firmDue({ lastRead: { at: iso(NOW - 31 * 86_400_000) } }, false, NOW), types.firmDue({}, false, NOW)], [true, false, true, true]);
check("a scheduled job like the others", (schedule.JOBS as readonly string[]).includes("investors"));
check("  off by default: the due check does nothing", (await run.maybeInvestors(NOW)) === false);
const runRes = await run.runInvestors({ nowMs: NOW + 2 * 86_400_000, delayMs: 0, read: fake({ "https://northfieldcap.com/": `<a href="/portfolio">Portfolio</a>`, "https://northfieldcap.com/portfolio": PORTFOLIO_2, "https://brambleton-partners.com/": "<p>No portfolio here</p>" }) });
eq("a run reads each due firm, followed first, and counts", [runRes.firms, runRes.read, runRes.failed], [2, 1, 1]);
check("  and notes the run", !!(await t.loadState()).investors?.last);

/* ---------- admin and the connector ---------- */

console.log("\nAdmin counts and the connector");
const adm = store.investorAdminOf(await t.loadState(), NOW + 2 * 86_400_000);
eq("admin: firms members work with, and new portfolio companies in 7 days, the first read left out (counts only)", adm, { followed: 1, newCompanies7: 2 });
const tools = await import("../lib/mcp/tools");
const rita = (await t.memberForToken("tok-rita"))!;
const acct = (await tools.myAccount({ member: rita, origin: "https://merlin.example.com" })) as { investors?: unknown[] };
eq("my_account lists the member's investors", acct.investors, [{ investor_id: nfId, name: "Northfield Capital", website: "northfieldcap.com", relationship: "Placed me before", portfolio_companies_found: 5 }]);
const nate = (await t.memberForToken("tok-nate"))!;
eq("  and another member's none", ((await tools.myAccount({ member: nate, origin: "https://merlin.example.com" })) as { investors?: unknown[] }).investors, []);
const al = (await tools.alerts({ member: rita, origin: "https://merlin.example.com" }, { action: "list" } as never)) as { investor_alerts?: { signals: string[] } };
eq("alerts names the investor signals", al.investor_alerts?.signals, ["investor-new-company", "investor-add-on"]);
check("every surface knows the kinds", rtypes.RADAR_KINDS.includes("investor-new-company") && rtypes.RADAR_KINDS.includes("investor-add-on"));

/* ---------- the words ---------- */

console.log("\nThe words");
const files = ["lib/investors/types.ts", "lib/investors/store.ts", "app/post/InvestorsCard.tsx"].map((f) => readFileSync(f, "utf8"));
check("no em dashes", files.every((x) => !x.includes("\u2014")));
const card = files[2];
const buttons = [...card.matchAll(/<button[\s\S]*?>\s*([A-Z][^<{]*?)\s*<\/button>/g)].map((m) => m[1].trim()).filter(Boolean);
check("the card's buttons say 2 to 4 words", buttons.length >= 2 && buttons.every((b) => b.split(/\s+/).length >= 2 && b.split(/\s+/).length <= 4), buttons);
check("the relationship choices say 2 to 4 words", Object.values(types.INVESTOR_REL_WORDS).every((w) => w.split(/\s+/).length >= 2 && w.split(/\s+/).length <= 4));
const lines = [types.INVESTORS_TITLE, types.INVESTORS_LINE, types.INVESTOR_FIELD_LABEL, types.INVESTORS_MAX_SAY, add1.message, rm.message, types.warmWords("know", "Northfield Capital"), types.whoBuysWords("Northfield Capital"), ritaS!.whyNow ?? "", nateS!.whyNow ?? ""];
check("no line opens with a bare It or This", lines.every((l) => !/^(It|This)\b/.test(l)), lines);
check("the supporting line is 12 words or fewer", types.INVESTORS_LINE.split(/\s+/).length <= 12);
check("no tool or AI words", lines.every((l) => !/\b(AI|scrap|crawl|bot|LLM)\b/i.test(l)));
eq("the warm path in the owner's words", types.warmWords("know", "Northfield Capital"), "You know Northfield's team.");
check("card font sizes are tokens only", !/font-size:\s*\d/.test(readFileSync("app/post/investors.css", "utf8")));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
