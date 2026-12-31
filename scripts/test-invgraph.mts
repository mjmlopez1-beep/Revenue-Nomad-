/**
 * The investor graph (lib/investors/graph.ts, RN_INVESTOR_GRAPH=1 and RN_INVESTOR_HISTORY=1): the firm list grows on its
 * own (a company's own site, a portfolio page's co-investor line, the admin's import), each firm once (by domain, else
 * name), a new firm's portfolio page found from its homepage, the reverse lookup (a company three firms back lists all
 * three), the member's history firms from their own seats and the companies sharing a backer, the history signal (named
 * for that member alone, shown outside the ideal client and tagged), the admin's counts, the caps, counts-only logs, and
 * the switches off: nothing new read or kept. Every firm and company is made up. No network.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const out = console.log;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  out(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

const dir = mkdtempSync(path.join(tmpdir(), "rn-invgraph-"));
const seed = {
  builtAt: "2026-10-01T00:00:00.000Z",
  members: [
    { id: "m1", name: "Rita Revops", email: "rita@example.com", title: "Fractional VP RevOps", token: "tok-rita" },
    { id: "m2", name: "Nate Other", email: "nate@example.com", title: "Fractional VP RevOps", token: "tok-nate" },
    { id: "adm", name: "Ada Admin", email: "ada@example.com", title: "Admin", token: "tok-admin", admin: true },
  ],
  companies: [
    { id: "c_quill", fields: { name: "Quillfeather Analytics", website: "quillfeather.example", hq: "Austin, TX", industry: "SaaS" } },
    { id: "c_marrow", fields: { name: "Marrowgate Labs", website: "marrowgatelabs.example", hq: "Boston, MA", industry: "SaaS" } },
    { id: "c_fern", fields: { name: "Fernhollow Supply", website: "fernhollow.example", hq: "Denver, CO", industry: "Manufacturing" } },
  ],
  engagements: [
    { id: "e_quill", companyId: "c_quill", fields: { source: "Published engagement", operator: "Rita Revops", function: "RevOps", type: "Fractional", start: "2025-01", status: "Ended", end: "2026-06" } },
  ],
  contacts: [],
};
writeFileSync(path.join(dir, "seed.json"), JSON.stringify(seed));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_ADMIN_EMAILS: "ada@example.com" });
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_INVESTORS", "RN_INVESTOR_GRAPH", "RN_INVESTOR_HISTORY", "RN_PEOPLE_MOVES"]) delete process.env[k];
// Everything the code logs is kept, to check that no firm or company is ever named in it.
const logged: string[] = [];
console.log = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
console.error = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
console.warn = () => {};

const graph = await import("../lib/investors/graph");
const types = await import("../lib/investors/types");
const read = await import("../lib/investors/read");
const store = await import("../lib/investors/store");
const run = await import("../lib/investors/run");
const about = await import("../lib/about/run");
const t = await import("../lib/table");
const sig = await import("../lib/radar/signals");
const match = await import("../lib/radar/match");
const rtypes = await import("../lib/radar/types");
const made = await import("./portfolio-pages.mts");
const ways = await import("../lib/paths/graphWays");
const waysState = await import("../lib/paths/graphWaysState");
const portal = await import("../lib/adminPortal");

const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const on = (k: string) => (process.env[k] = "1");
const off = (k: string) => delete process.env[k];

/* ---------- 1. a company's own site ---------- */

out("\n1. A company's own site names its backers");
const SITE = `<html><body><nav><a href="/about">About</a><a href="https://www.linkedin.com/company/quill">LinkedIn</a></nav><main>
  <h1>Quillfeather Analytics</h1><p>Revenue analytics for growing teams. Backed by science and our customers.</p>
  <section><h2>Backed by</h2><div class="logos">
    <a href="https://www.northfieldcap.example/"><img src="/n.png" alt="Northfield Capital logo"></a>
    <a href="https://harborpine.example/team"><img src="/h.png" alt=""></a>
    <a href="https://twitter.com/quill">Follow us</a>
    <a href="https://quillfeather.example/careers">Careers</a>
    <img src="/l.png" alt="Lanternridge Ventures">
  </div></section>
  <section><h3>News</h3><p>Quillfeather raised a $20M Series B led by Brambleton Partners, with participation from Northfield Capital and Cobalt Reed Equity.</p></section>
</main><footer><a href="https://partner-site.example/">A partner</a></footer></body></html>`;
const found = graph.backersOnSite(SITE, "https://quillfeather.example/", "quillfeather.example", "Quillfeather Analytics");
eq("a backers section: each linked firm, a logo's alt with a firm word, and the funding line's firms, each once", found.map((b) => [b.name, b.site ?? null, b.how]), [
  ["Northfield Capital", "northfieldcap.example", "section"],
  ["Harborpine", "harborpine.example", "section"],
  ["Lanternridge Ventures", null, "section"],
  ["Brambleton Partners", null, "press"],
  ["Cobalt Reed Equity", null, "press"],
]);
check("  never social, the company's own site, the footer, or 'backed by science'", !found.some((b) => /twitter|quillfeather|partner-site|science|customers/i.test(`${b.name} ${b.site ?? ""}`)), found);
eq("a funding line: led by, with participation from, '&' kept inside a name", graph.pressBackers("Acme closed a Series A round led by Northfield Capital, with participation from Harbor & Pine Partners and existing investors Quillstone Ventures.").map((b) => b.name), ["Northfield Capital", "Harbor & Pine Partners", "Quillstone Ventures"]);
eq("  a line with no round word names nobody", graph.pressBackers("Our support team is led by Dana Kim."), []);
eq("  stock phrases are never a firm", graph.pressBackers("The seed round was led by existing investors and new investors."), []);
eq("a page with no backers names none", graph.backersOnSite("<html><body><h2>Our customers</h2><a href='https://acme.example/'>Acme</a></body></html>", "https://quillfeather.example/", "quillfeather.example"), []);

/* ---------- 2. a portfolio card's co-investors ---------- */

out("\n2. A portfolio page's co-investors, only when stated");
eq("'Co-invested with X and Y'", graph.statedCoInvestors("Co-invested with Harbor Pine Partners and Quillstone Ventures"), ["Harbor Pine Partners", "Quillstone Ventures"]);
eq("'Co-investors: X, Y'", graph.statedCoInvestors("Co-investors: Lanternridge Ventures, Brambleton Partners"), ["Lanternridge Ventures", "Brambleton Partners"]);
eq("a description that mentions partners is no co-investor line", graph.statedCoInvestors("We partner with founders to build great companies"), []);
const card = (name: string, host: string, extra = "") => `<div class="co"><h4>${name}</h4>${extra}<a href="https://${host}/">Website</a></div>`;
const PORT = `<html><body><main><section class="grid">${card("Quillfeather Analytics", "quillfeather.example", "<p>Co-invested with Harbor Pine Partners</p>")}${card("Marrowgate Labs", "marrowgatelabs.example")}${card("Fernhollow Supply", "fernhollow.example")}</section></main></body></html>`;
const offRead = read.portfolioOf(PORT, "https://northfieldcap.example/portfolio", "northfieldcap.example");
const onRead = read.portfolioOf(PORT, "https://northfieldcap.example/portfolio", "northfieldcap.example", { graph: true });
check("with the graph off the read is exactly as before (no co-investors)", JSON.stringify(offRead.items) === JSON.stringify(onRead.items.map(({ coInvestors: _c, ...x }) => x)) && offRead.items.every((x) => !("coInvestors" in x)), offRead.items);
eq("with it on, the card's co-investor is read", onRead.items.map((x) => x.coInvestors ?? null), [["Harbor Pine Partners"], null, null]);

/* ---------- 3. each firm once ---------- */

out("\n3. Each firm once: by domain, else name; never refused");
const st: import("../lib/investors/types").InvestorsState = { firms: {} };
let n = 0;
const nid = (name: string) => `inv_${types.foldFirm(name).replace(/ /g, "")}${n++}`;
const a = graph.keepFirm(st, { name: "Northfield Capital", website: "https://www.northfieldcap.example/portfolio" }, "site", iso(NOW), nid)!;
const b = graph.keepFirm(st, { name: "NORTHFIELD CAP", website: "northfieldcap.example" }, "import", iso(NOW), nid)!;
const c = graph.keepFirm(st, { name: "The Northfield Capital, LLC" }, "portfolio", iso(NOW), nid)!;
check("the same domain (any form) and the same name (legal words aside) are one firm", a.added && !b.added && !c.added && b.id === a.id && c.id === a.id, [a, b, c]);
const named = graph.keepFirm(st, { name: "Harbor Pine Partners" }, "portfolio", iso(NOW), nid)!;
const linked = graph.keepFirm(st, { name: "Harbor Pine Partners", website: "harborpine.example" }, "site", iso(NOW), nid)!;
check("a firm named before without a website gets it, once", named.added && !linked.added && st.firms[named.id].website === "harborpine.example");
eq("  each with its source and when it was added", [st.firms[a.id].source, st.firms[named.id].source, !!st.firms[a.id].addedAt], ["site", "portfolio", true]);
const odd = graph.keepFirm(st, { name: "Q2 Fund" }, "site", iso(NOW), nid);
check("a short odd name is still taken", !!odd?.added);

/* ---------- 4. a new firm's portfolio page ---------- */

out("\n4. A new firm's portfolio page, found from its homepage");
eq("the homepage's Portfolio link", read.portfolioUrlOf(`<nav><a href="/about">About</a><a href="/our-companies">Our Companies</a><a href="/news">News</a></nav>`, "https://harborpine.example/", "harborpine.example"), "https://harborpine.example/our-companies");
eq("  none linked: null (the reader then tries the usual addresses)", read.portfolioUrlOf(`<a href="/team">Team</a>`, "https://harborpine.example/", "harborpine.example"), null);

/* ---------- 5. the admin's import ---------- */

out("\n5. The admin's import: a CSV of firm name and website");
const csv = graph.parseFirmCsv(`Website,Firm name\nhttps://www.northfieldcap.example/,Northfield Capital\nnorthfieldcap.example,Northfield dup\n,Lanternridge Ventures\nharborpine2.example,"Harbor, Pine & Co"\nbrambleton.example,\n,\n`);
check("a header in any order, quotes and commas kept, each firm once, blank rows skipped", csv.ok && JSON.stringify(csv.rows) === JSON.stringify([
  { name: "Northfield Capital", website: "northfieldcap.example" },
  { name: "Lanternridge Ventures", website: null },
  { name: "Harbor, Pine & Co", website: "harborpine2.example" },
  { name: "Brambleton", website: "brambleton.example" },
]) && csv.skipped === 2, csv);
eq("no header: name then website", graph.parseFirmCsv("Quillstone Ventures, quillstone.example\nmapleton.example").ok && (graph.parseFirmCsv("Quillstone Ventures, quillstone.example\nmapleton.example") as { rows: unknown }).rows, [{ name: "Quillstone Ventures", website: "quillstone.example" }, { name: "Mapleton", website: "mapleton.example" }]);
check("an empty file says how to fill it", !graph.parseFirmCsv("").ok);
const denied = await t.importInvestorFirms("tok-rita", "Northfield Capital,northfieldcap.example");
check("only an admin can import", !denied.ok, denied);
const imp = await t.importInvestorFirms("tok-admin", "name,website\nNorthfield Capital,northfieldcap.example\nBrambleton Partners,brambleton.example\nnorthfieldcap.example,\n");
eq("the import adds each firm once and says counts only", imp, { ok: true, added: 2, known: 0, skipped: 1 });
const imp2 = await t.importInvestorFirms("tok-admin", "Northfield Capital LLC,https://northfieldcap.example\nHarbor Pine Partners,harborpine.example");
eq("  again: the known firm is matched, the new one added", imp2, { ok: true, added: 1, known: 1, skipped: 0 });
let s = await t.loadState();
const firmBy = (name: string) => Object.values(s.investors!.firms).find((f) => f.name === name)!;
eq("  imported firms carry the source", ["Northfield Capital", "Brambleton Partners", "Harbor Pine Partners"].map((x) => firmBy(x)?.source), ["import", "import", "import"]);

/* ---------- 5b. a long list ---------- */

out("\n5b. A long list goes in 1,000 firms a change: read between two changes, and stopped between them");
{
  // Two firms were on file by name alone: one gets its website with the first part, the other with the last.
  const list = Array.from({ length: 2500 }, (_, i) => (i === 10 ? "Early Kestrel Capital,earlykestrel.example" : i === 2400 ? "Late Kestrel Capital,latekestrel.example" : `Listed${i} Equity,listed${i}.example`)).join("\n");
  const listFile = path.join(dir, "list.csv");
  writeFileSync(listFile, list);
  const script = path.join(dir, "import.mts");
  writeFileSync(script, `
    const T = await import(${JSON.stringify(path.resolve("lib/table.ts"))});
    const fs = await import("node:fs");
    const how = process.argv[2];
    const file = process.env.RN_DATA_DIR + "/intel.json";
    const wrote = () => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
    if (!(await T.loadState()).investors) await T.importInvestorFirms("tok-admin", "Early Kestrel Capital\\nLate Kestrel Capital");
    process.env.RN_INVESTOR_IMPORT = fs.readFileSync(${JSON.stringify(listFile)}, "utf8");
    const was = wrote();
    const reads = [];
    let last, counts;
    const job = T.importInvestorFirmsFromEnv().then((r) => (counts = r));
    // A member reading at every turn, as the list goes in.
    while (counts === undefined) {
      const s = await T.loadState();
      if (s !== last) reads.push(JSON.stringify(Object.values((last = s).investors.firms)));
      const between = reads.length > 1 && !s.investors.envImport;
      if (between && how === "restart") process.exit(0);
      if (between && how === "crash" && wrote() > was) process.kill(process.pid, "SIGKILL");
      await new Promise((r) => setImmediate(r));
    }
    await job;
    fs.writeFileSync(process.env.RN_DATA_DIR + "/reads.json", JSON.stringify({ counts, reads: reads.map((x) => JSON.parse(x)) }));
    process.exit(0);`);
  type Firm = { name: string; website: string | null; by: string; source?: string; companies: unknown[] };
  const go = (name: string, how: string) => {
    const at = path.join(dir, name);
    mkdirSync(at, { recursive: true });
    const r = spawnSync(process.execPath, ["--import", "tsx", script, how], { encoding: "utf8", env: { ...process.env, RN_DATA_DIR: at, RN_INVESTOR_GRAPH: "1" } });
    const kept = JSON.parse(readFileSync(path.join(at, "intel.json"), "utf8")).investors as { firms: Record<string, Firm>; envImport?: string };
    const firms = Object.values(kept.firms);
    const seen = existsSync(path.join(at, "reads.json")) ? (JSON.parse(readFileSync(path.join(at, "reads.json"), "utf8")) as { counts: { added: number; known: number }; reads: Firm[][] }) : null;
    return { ended: r.signal ?? r.status, firms, hash: kept.envImport ?? null, seen };
  };
  const text = (f: Firm) => JSON.stringify([f.name, f.website, f.by, f.source, f.companies]);
  const whole = go("whole", "whole");
  eq("the list went in whole: 2,498 added, the 2 on file known", [whole.ended, whole.seen?.counts, whole.firms.length, !!whole.hash], [0, { added: 2498, known: 2 }, 2500, true]);
  eq("  in three changes, each read in between", whole.seen?.reads.map((x) => x.length), [2, 1001, 2001, 2500]);
  const [before, ...later] = whole.seen!.reads;
  const old = new Set(before.map(text));
  const done = new Set(whole.firms.map(text));
  check("  a firm read in between is as it was or as it will be, never half of it", later.flat().every((f) => old.has(text(f)) || done.has(text(f))) && later[0].filter((f) => old.has(text(f)) && !done.has(text(f))).length === 1);
  for (const how of ["crash", "restart"]) {
    const cut = go(how, how);
    check(`a ${how} between two parts: some of the list is on file, each firm as it was or as it will be, and the list isn't marked as in`, (how === "crash" ? cut.ended === "SIGKILL" : cut.ended === 0) && !cut.seen && !cut.hash && [1001, 2001].includes(cut.firms.length) && cut.firms.every((f) => old.has(text(f)) || done.has(text(f))), { ended: cut.ended, firms: cut.firms.length, hash: cut.hash });
    const again = go(how, "whole");
    eq("  the next run starts the list over and ends as if it had never stopped", [again.ended, again.seen?.counts, again.firms.map(text).join() === whole.firms.map(text).join(), again.hash === whole.hash], [0, { added: 2500 - cut.firms.length, known: cut.firms.length }, true, true]);
  }
  for (const x of ["whole", "crash", "restart"]) rmSync(path.join(dir, x), { recursive: true, force: true });
}

/* ---------- 6. the switches off: nothing new ---------- */

out("\n6. With RN_INVESTOR_GRAPH off, nothing new is read or kept");
const homePage = { ok: true as const, url: "https://quillfeather.example/", host: "quillfeather.example", status: 200, html: SITE, truncated: false };
const fetched: string[] = [];
const fetchHome = async (d: string) => (fetched.push(d), d.includes("quillfeather") ? homePage : { ok: false as const, kind: "failed" as const, reason: "404" });
const aOff = await about.aboutOne({ companyId: "c_quill", name: "Quillfeather Analytics", domain: "quillfeather.example" } as never, {}, fetchHome as never, 0);
check("the About read has no backers and asks for nothing more", !("backers" in aOff) && fetched.length === 1, { keys: Object.keys(aOff), fetched });
await t.saveAbout([{ ...aOff, backers: found, backersUrl: "https://quillfeather.example/" }], null, iso(NOW));
s = await t.loadState();
check("  backers handed in while off are not kept", !s.investors?.mentions && Object.keys(s.investors!.firms).length === 3);
const runOff = await run.runInvestors({ nowMs: NOW - 40 * 86_400_000, delayMs: 0, read: { fetchHome: async () => ({ ok: false, kind: "failed", reason: "offline" }) as never } });
check("the reader's run counts exactly as before (no new keys)", JSON.stringify(Object.keys(runOff)) === JSON.stringify(["firms", "read", "found", "failed"]), runOff);
check("  and the admin counts carry no graph", !("graph" in store.investorAdminOf(s, NOW)) && !("investorGraph" in portal.portalReport(seed as never, s, NOW)));
const targetsOff = await t.investorTargets();
check("  no firm is followed (nobody follows one, history is off)", targetsOff.every((f) => !f.followed));

/* ---------- 7. the switch on: discovery from sites and portfolios ---------- */

out("\n7. With RN_INVESTOR_GRAPH on: firms found on company sites and portfolio pages");
on("RN_INVESTOR_GRAPH");
fetched.length = 0;
const aOn = await about.aboutOne({ companyId: "c_quill", name: "Quillfeather Analytics", domain: "quillfeather.example" } as never, {}, fetchHome as never, 0);
eq("the About read carries the backers its page names", aOn.backers?.map((x) => x.name), found.map((x) => x.name));
await t.saveAbout([aOn], null, iso(NOW - 5 * 86_400_000));
s = await t.loadState();
eq("  each is a firm on file (one firm per domain or name), the known ones matched", Object.values(s.investors!.firms).map((f) => [f.name, f.source ?? "member"]).sort(), [
  ["Brambleton Partners", "import"], ["Cobalt Reed Equity", "site"], ["Harbor Pine Partners", "import"], ["Lanternridge Ventures", "site"], ["Northfield Capital", "import"],
].sort());
eq("  and each a backer of the company", (s.investors!.mentions!.c_quill ?? []).length, 5);
// A page with no backers section links its own investors page: read once, on the same site.
const pagesSeen: string[] = [];
const viaPage = await about.backersRead({ domain: "marrowgatelabs.example", name: "Marrowgate Labs" }, { ...homePage, url: "https://marrowgatelabs.example/", host: "marrowgatelabs.example", html: `<nav><a href="/investors">Investors</a><a href="https://elsewhere.example/investors">Investors</a></nav>` }, {}, async (u: string) => {
  pagesSeen.push(u);
  return { ok: true as const, url: u, host: "marrowgatelabs.example", status: 200, html: `<h2>Our investors</h2><ul><li>Quillstone Ventures</li><li>Our amazing customers</li></ul>`, truncated: false };
});
eq("an investors page the homepage links is read once, on its own site", [pagesSeen, viaPage.backers?.map((x) => x.name)], [["https://marrowgatelabs.example/investors"], ["Quillstone Ventures"]]);

/* ---------- 8. the reader's run: cadence, caps, counts ---------- */

out("\n8. The reader: discovered firms every 30 days, history firms daily, the caps, counts only");
const nf = firmBy("Northfield Capital");
const portfolioPages = (html: string) => ({
  fetchHome: async (d: string) => ({ ok: true as const, url: `https://${d}/`, host: d, status: 200, html: `<a href="/portfolio">Portfolio</a>`, truncated: false }),
  fetchPage: async (u: string) => (u.includes("northfieldcap") ? { ok: true as const, url: u, host: new URL(u).host, status: 200, html, truncated: false } : { ok: false as const, kind: "failed" as const, reason: "404" }),
});
logged.length = 0;
const r1 = await run.runInvestors({ nowMs: NOW - 4 * 86_400_000, delayMs: 0, read: portfolioPages(PORT) });
check("the run counts discovered firms and firms with no website", typeof r1.discovered === "number" && typeof r1.noSite === "number" && r1.noSite! >= 2, r1);
s = await t.loadState();
check("  the co-investor its page names is a backer of that company", (s.investors!.mentions!.c_quill ?? []).some((m) => m.source === "co-investor" && s.investors!.firms[m.firmId]?.name === "Harbor Pine Partners") || (s.investors!.mentions!.c_quill ?? []).some((m) => s.investors!.firms[m.firmId]?.name === "Harbor Pine Partners"));
eq("  Northfield's portfolio page was found and kept", s.investors!.firms[nf.id].portfolioUrl, "https://northfieldcap.example/portfolio");
const names = [...Object.values(s.investors!.firms).map((f) => f.name), ...s.companies.map((x) => x.name), ...seed.companies.map((x) => x.fields.name)];
check("  the run's log names no firm and no company", !logged.some((l) => names.some((nm) => nm && l.includes(nm))), logged);
// Seventy due firms: one run reads at most RUN_BATCH.
await t.importInvestorFirms("tok-admin", Array.from({ length: 70 }, (_, i) => `Batch Firm ${i} Capital,batchfirm${i}.example`).join("\n"));
let readsAsked = 0;
const r2 = await run.runInvestors({ nowMs: NOW, delayMs: 0, read: { fetchHome: async () => (readsAsked++, { ok: false, kind: "failed", reason: "offline" }) as never, fetchPage: async () => ({ ok: false, kind: "failed", reason: "offline" }) as never } });
check(`one run reads at most ${types.RUN_BATCH} firms`, r2.firms === types.RUN_BATCH && readsAsked <= types.RUN_BATCH, [r2, readsAsked]);
// The owner's starter list from RN_INVESTOR_IMPORT: in once, again only when the list changes.
process.env.RN_INVESTOR_IMPORT = "name,website\\nEnvlist Capital,envlistcap.example\\nNorthfield Capital,northfieldcap.example";
const env1 = await t.importInvestorFirmsFromEnv(iso(NOW));
eq("the env list adds new firms and matches known ones", env1, { added: 1, known: 1 });
eq("  the same list again does nothing", await t.importInvestorFirmsFromEnv(iso(NOW)), null);
process.env.RN_INVESTOR_IMPORT = "Envlist Capital,envlistcap.example\nSecond Envlist Partners,secondenvlist.example";
eq("  a changed list goes in once more", await t.importInvestorFirmsFromEnv(iso(NOW)), { added: 1, known: 1 });
delete process.env.RN_INVESTOR_IMPORT;
eq("a discovered firm is due every 30 days, not daily", [types.firmDue({ lastRead: { at: iso(NOW - 2 * 86_400_000), v: types.READER_V } }, false, NOW), types.firmDue({ lastRead: { at: iso(NOW - 31 * 86_400_000), v: types.READER_V } }, false, NOW)], [false, true]);

/* ---------- 9. the reverse lookup ---------- */

out("\n9. The reverse lookup: every firm behind a company");
s = await t.loadState();
const qb = graph.backersOf(s.investors, "c_quill");
check("Quillfeather lists every firm behind it: the portfolio page's and every site mention (5 or more)", qb.length >= 5 && new Set(qb.map((x) => x.firmId)).size === qb.length, qb.length);
eq("  the firm's own page is the strongest source", qb.find((x) => x.firmId === nf.id)?.source, "portfolio");
const three: import("../lib/investors/types").InvestorsState = {
  firms: {
    f1: { id: "f1", name: "One Capital", website: "one.example", by: "seed", at: iso(NOW), companies: [{ companyId: "cx", name: "X Co", firstSeen: iso(NOW - 9e8), source: { kind: "portfolio", url: "" }, acquired: "2025-02-01" }] },
    f2: { id: "f2", name: "Two Ventures", website: "two.example", by: "seed", at: iso(NOW), companies: [{ companyId: "cx", name: "X Co", firstSeen: iso(NOW - 5e8), source: { kind: "press", url: "" }, status: "realized" }] },
    f3: { id: "f3", name: "Three Partners", website: null, by: "graph", at: iso(NOW), companies: [] },
  },
  mentions: { cx: [{ firmId: "f3", at: iso(NOW - 1e8), source: "site" }, { firmId: "f1", at: iso(NOW - 2e9), source: "site" }] },
};
const ix = graph.backersOf(three, "cx");
eq("a company backed by three firms (two rounds and a co-investor) lists all three, earliest sighting first", ix.map((x) => [x.firmId, x.source, x.dealDate ?? null, !!x.past]), [["f1", "portfolio", "2025-02-01", false], ["f2", "press", null, true], ["f3", "site", null, false]]);
eq("  the earliest sighting is kept across sources", ix[0].firstSeen, iso(NOW - 2e9));

// A page's words on file (lib/companyNet.ts): they back nobody, and a second row of a company counts at the company.
const X: import("../lib/investors/types").InvestorsState = {
  firms: {
    f1: { id: "f1", name: "One Capital", website: "one.example", by: "seed", at: iso(NOW), companies: [
      { companyId: "cs", name: "Acquired by Bigbarn", firstSeen: iso(NOW - 9e8), source: { kind: "portfolio", url: "" }, scrap: { kind: "sale", at: iso(NOW) } },
      { companyId: "cy", name: "View Alder Pump company page", firstSeen: iso(NOW - 8e8), source: { kind: "portfolio", url: "" } },
      { companyId: "cx", name: "Alder Pump", firstSeen: iso(NOW - 7e8), source: { kind: "portfolio", url: "" } },
      { companyId: "cn", name: "Series A, 1998", firstSeen: iso(NOW - 6e8), source: { kind: "portfolio", url: "" } },
    ] },
    f2: { id: "f2", name: "Two Ventures", website: "two.example", by: "graph", at: iso(NOW), companies: [] },
  },
  mentions: { cy: [{ firmId: "f2", at: iso(NOW - 1e8), source: "site" }], cn: [{ firmId: "f2", at: iso(NOW - 1e8), source: "site" }] },
};
const marks = { ...X, aside: { cy: "cx", cn: null } };
const firmsAt = (inv: typeof X, id: string) => graph.backersOf(inv, id).map((x) => x.firmId);
eq("a sale note on a portfolio page backs nobody, marks or not", [firmsAt(X, "cs"), firmsAt(marks, "cs")], [[], []]);
eq("before any row is set aside each row has its own backers", [firmsAt(X, "cy"), firmsAt(X, "cx"), firmsAt(X, "cn")], [["f1", "f2"], ["f1"], ["f1", "f2"]]);
eq("  a second row of a company set aside: its backers stand at the company, each once", [firmsAt(marks, "cy"), firmsAt(marks, "cx")], [[], ["f1", "f2"]]);
eq("  a row that is no company, set aside: none", firmsAt(marks, "cn"), []);
eq("the 12 shapes and the hard pages read the same with the graph on", [...made.SCRAP_PAGES, ...made.HARD_PAGES, ...made.MORE_PAGES].filter((p) => { const r = (g: boolean) => read.portfolioOf(p.html, made.PAGE_AT, made.PAGE_FIRM, { graph: g }).items.map((x) => x.name); return JSON.stringify(r(true)) !== JSON.stringify(r(false)); }).length, 0);

/* ---------- 10. history firms and sister companies ---------- */

out("\n10. History: the firms behind the member's own seats, and the companies they share");
s = await t.loadState();
const sd = await t.loadSeed();
const hist = t.historyFirmsOf(sd, s, "m1");
check("Rita held a seat at Quillfeather: its backers are her history firms, marked derived", hist.length >= 5 && hist.every((h) => h.derived && h.via.includes("c_quill")), hist);
check("  her typed list stays empty (history is never written to it)", !s.profiles.m1?.investors);
eq("Nate held no seat: no history", t.historyFirmsOf(sd, s, "m2"), []);
const sisters = t.sisterCompaniesOf(sd, s, "m1");
eq("companies sharing Northfield with Quillfeather are sisters; Quillfeather itself never", sisters.map((x) => x.companyId).sort(), ["c_fern", "c_marrow"]);
check("  each names the shared firm and the seat it comes through", sisters.every((x) => x.firmIds.includes(nf.id) && x.via.includes("c_quill")));
const targetsOn = await t.investorTargets();
const nfT = targetsOn.find((f) => f.id === nf.id)!;
check("with the graph on, a firm behind a member's seat is a history firm (read every 2 days)", nfT?.history === true && !nfT.followed, nfT);
const readAt = { lastRead: { at: iso(NOW - 47 * 3_600_000), v: types.READER_V } };
check("  due at 2 days, not at 1; any other firm at 30 days", types.firmDue(readAt, false, NOW, true) && !types.firmDue({ lastRead: { at: iso(NOW - 20 * 3_600_000), v: types.READER_V } }, false, NOW, true) && !types.firmDue(readAt, false, NOW, false) && types.READ_HISTORY_DAYS === 2);
const histIds = new Set(hist.map((h) => h.firmId));
check("  a firm behind no seat and followed by no one stays on the 30-day read", targetsOn.some((f) => !histIds.has(f.id) && !f.followed && !f.history), targetsOn.map((f) => [f.id, f.followed]));

/* ---------- 11. the history signal ---------- */

out("\n11. Crystal Ball: a history firm's new company, for that member alone");
// Northfield adds a company outside Rita's ideal client.
await t.saveInvestorRead(nf.id, { ok: true, url: "https://northfieldcap.example/portfolio", items: [...onRead.items, { name: "Pinecrest Optics", site: "pinecrestoptics.example" }] }, iso(NOW - 3_600_000));
s = await t.loadState();
const signals = sig.detectSignals(await t.loadSeed(), s, NOW - 30 * 86_400_000, NOW).filter((x) => rtypes.isInvestorKind(x.kind));
const pine = signals.find((x) => x.kind === "investor-new-company" && x.inv?.firmId === nf.id)!;
check("the new company is a signal", !!pine, signals.map((x) => x.kind));
if (!pine) {
  out(`\n${passed} passed, ${failed} failed`);
  process.exit(1);
}
const icp = { industries: ["Healthcare"], employees: [], revenue: [], countries: [] };
const pOff = { ...match.profileOf(await t.loadSeed(), s, "m1", "RevOps"), icp };
check("history off: nothing about her seat, and outside her ideal client it is not hers", !pOff.history && match.matchWhy(pine, pOff) === null);
on("RN_INVESTOR_HISTORY");
const pOn = { ...match.profileOf(await t.loadSeed(), s, "m1", "RevOps"), icp };
const why = match.matchWhy(pine, pOn);
eq("history on: the reason names the history", why, "Northfield backed Quillfeather Analytics, where you held a seat. Often bought through Northfield's operating team.");
const scored = match.scoreFor(pine, pOn, { nowMs: NOW })!;
check("  shown outside her ideal client, tagged outside, above an ordinary signal", !!scored && scored.outside === true && scored.seatBacker?.via === "c_quill" && scored.score >= match.INVESTOR_HISTORY_P * match.FIT_BASE - 1e-9, scored && { outside: scored.outside, score: scored.score, band: scored.band });
eq("  counts of fits leave it out", match.fitsOnly([scored]).length, 0);
check("  the copy: no em dash, the subject named", !/\u2014/.test(why ?? "") && !/^(It|This)\b/.test(why ?? ""));
const pNate = { ...match.profileOf(await t.loadSeed(), s, "m2", "RevOps"), icp };
check("Nate (no seat there) never sees her history", !pNate.history && match.matchWhy(pine, pNate) === null);
eq("  beside the daily signals, never in them (owner call 1)", [match.signalsFor([pine], pOn, { nowMs: NOW }).length, match.besideFor([pine], pOn, { nowMs: NOW }).length], [0, 1]);

out("\n11b. The headline: what the source says, and nothing more (owner call 5)");
eq("a buyout, a minority stake, both or neither", ["Buyout", "Majority recapitalization", "Minority investment", "Growth equity", "Minority and majority", "Healthcare services"].map(graph.statedStake), ["control", "control", "minority", "minority", undefined, undefined]);
eq("just acquired, just invested in, just added", [
  graph.dealHeadline("Northfield Capital", "Pinecrest Optics", { deal: "platform" }),
  graph.dealHeadline("Northfield Capital", "Pinecrest Optics", { stake: "control" }),
  graph.dealHeadline("Northfield Capital", "Pinecrest Optics", { stake: "minority" }),
  graph.dealHeadline("Northfield Capital", "Pinecrest Optics", {}),
], ["Northfield Capital just acquired Pinecrest Optics.", "Northfield Capital just acquired Pinecrest Optics.", "Northfield Capital just invested in Pinecrest Optics.", "Northfield Capital just added Pinecrest Optics to its portfolio."]);
eq("  a card's stake is read with the graph on", read.portfolioOf(`<html><body><main><ul class="portfolio">${["Pinecrest Optics|Buyout", "Ashgrove Tools|Minority investment", "Bellmere Foods|Consumer"].map((x) => `<li class="portfolio-item"><a href="https://${x.split("|")[0].split(" ")[0].toLowerCase()}.example/"><h3>${x.split("|")[0]}</h3></a><span class="tag">${x.split("|")[1]}</span></li>`).join("")}</ul></main></body></html>`, "https://northfieldcap.example/portfolio", ["northfieldcap.example"], { graph: true }).items.map((x) => [x.name, x.stake ?? null]), [["Pinecrest Optics", "control"], ["Ashgrove Tools", "minority"], ["Bellmere Foods", null]]);

out("\n11c. The member's history view (lib/history/view.ts)");
const hv = await import("../lib/history/view");
const sdv = await t.loadSeed();
const rita = t.memberByToken(sdv, "tok-rita", s)!;
const locked = hv.historyViewOf(sdv, s, rita, NOW);
check("companies locked for Rita: 'this company', never a name, a site or a logo", locked.cards.length > 0 && locked.cards.every((c) => !c.co.name && !c.co.domain && !/Pinecrest|Fernhollow|Marrowgate/.test(JSON.stringify(c))), locked.cards.map((c) => c.head));
check("  'This company' heads a sentence only as itself", locked.cards.every((c) => !/^(It|This)\b/.test(c.head) || /^This company\b/.test(c.head)));
eq("  a locked company's page part: nothing", hv.companyHistoryOf(sdv, s, rita, "c_fern", NOW), null);
// Rita sees every company (as an admin does), to read the named words.
process.env.RN_ADMIN_EMAILS = "ada@example.com,rita@example.com";
const view = hv.historyViewOf(sdv, s, rita, NOW);
const ivCard = view.cards.find((c) => c.kind === "investor");
check("Rita's investor card: the headline says what the source said, the line names her seat", !!ivCard && /^Northfield Capital just (?:added Pinecrest Optics to its portfolio|bought Pinecrest Optics|invested in Pinecrest Optics)\.$/.test(ivCard.head) && ivCard.line === "Northfield backed Quillfeather Analytics, where you held a seat." && ivCard.outside, ivCard);
check("  'shares a backer' cards: the company and her seat, the firms that back both", view.cards.some((c) => c.kind === "backer" && /^(?:Fernhollow Supply|Marrowgate Labs) and Quillfeather Analytics share a backer\.$/.test(c.head) && /backs? both\.$/.test(c.line ?? "")), view.cards.filter((c) => c.kind === "backer"));
check("  never her own seat company", !view.cards.some((c) => c.co.name === "Quillfeather Analytics") && !view.ways.some((w) => w.co.name === "Quillfeather Analytics"));
check("  each card: one headline, at most one line of 12 words or fewer, no em dash, the subject named", view.cards.every((c) => (c.line ?? "").split(/\s+/).length <= 12 && !/\u2014/.test(c.head + (c.line ?? "")) && !/^(It|This)\b/.test(c.head)), view.cards.map((c) => [c.head, c.line]));
check("  the map's rows: each company once", new Set(view.ways.map((w) => w.co.id)).size === view.ways.length && view.ways.length >= 2);
const nate = t.memberByToken(sdv, "tok-nate", s)!;
eq("Nate: nothing of Rita's", hv.historyViewOf(sdv, s, nate, NOW).cards, []);
const coFern = hv.companyHistoryOf(sdv, s, rita, "c_fern", NOW);
check("a company's backers: every backer, her history firms marked with her seat", !!coFern?.backers && coFern.backers.total >= 1 && coFern.backers.rows.some((r) => r.name === "Northfield Capital" && r.seat === "Quillfeather Analytics") && coFern.backers.seat?.name === "Quillfeather Analytics", coFern);
check("  and its ways in from her history: 'Shares a backer with Quillfeather'", !!coFern?.way?.rows.some((r) => r.kind === "backer" && r.head === "Shares a backer with Quillfeather"), coFern?.way);
process.env.RN_ADMIN_EMAILS = "ada@example.com";

/* ---------- 12. the warm path ---------- */

out("\n12. The warm path 'Shares a backer'");
const gw = waysState.graphWaysIn(await t.loadSeed(), s, "m1", NOW);
check("Rita's sister companies are 'Shares a backer' ways, each through Quillfeather", gw.length >= 2 && gw.every((w) => w.kind === "backer" && w.via.includes("c_quill")), gw);
check("  never her own seat company", !gw.some((w) => w.companyId === "c_quill"));
eq("  the label", ways.GRAPH_WAY_WORDS.backer, "Shares a backer");
eq("  fitsOnly leaves out the ways outside her ideal client", ways.fitsOnly([{ outside: true }, { outside: false }]).length, 1);
off("RN_INVESTOR_HISTORY");
eq("history off: no view", (await import("../lib/history/view")).historyViewOf(await t.loadSeed(), s, t.memberByToken(await t.loadSeed(), "tok-rita", s)!, NOW), { on: { investors: false, moves: false }, cards: [], ways: [] });
eq("history off: no ways", waysState.graphWaysIn(await t.loadSeed(), s, "m1", NOW), []);

/* ---------- 13. admin counts ---------- */

out("\n13. Admin: counts only");
const ad = store.investorAdminOf(s, NOW).graph!;
check("firms total and by source", ad.firms === Object.keys(s.investors!.firms).length && ad.bySource.import >= 3 && ad.bySource.site >= 2);
check("  portfolios found, companies with one backer and with two or more", ad.withPortfolio >= 1 && ad.backed >= 3 && ad.backedMulti >= 1, ad);
const rep = portal.portalReport(seed as never, s, NOW);
check("  the portal report carries the same counts", JSON.stringify(rep.investorGraph) === JSON.stringify(ad));
check("  never a name", !names.some((nm) => nm && JSON.stringify(ad).includes(nm)));
check("the import's log is counts only", logged.filter((l) => /investor import/.test(l)).every((l) => /^investor import: \d+ rows, \d+ added, \d+ known, \d+ skipped$/.test(l)), logged.filter((l) => /investor import/.test(l)));

off("RN_INVESTOR_GRAPH");
out(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
