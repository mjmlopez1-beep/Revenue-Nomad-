/**
 * Find is retired (owner, 2026-12-15). Its plain-words search is Ask Merlin at the top of Companies, Lookalikes is a
 * view of Crystal Ball with a company search, and every old way into Find lands on Companies. In process: the rules
 * run on the real functions; the rest reads the pages' source.
 *
 *   npx tsx scripts/test-find-out.mts      exits 1 on any failure
 *
 * Covered:
 *   1. No Find in the sidebar, the new look's nav, the search page list or Settings.
 *   2. Old ways in still work: ?p=find, openPage("find"), MCP lands and What's new open Companies; the page and its
 *      CSS are gone, nothing imports them.
 *   3. Companies has the plain-words bar, and its words set Companies' own filters.
 *   4. Crystal Ball has Lookalikes, with a company search that seeds it from any company, added when not on file.
 *   5. Saved lists still save, with their alerts, on Companies, People, Seats and Hiring now.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${!ok && detail !== undefined ? `\n        ${JSON.stringify(detail)}` : ""}`);
};
const ROOT = path.join(import.meta.dirname, "..");
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const has = (f: string) => existsSync(path.join(ROOT, f));
const walk = (d: string): string[] =>
  readdirSync(path.join(ROOT, d)).flatMap((n) => {
    const f = `${d}/${n}`;
    return statSync(path.join(ROOT, f)).isDirectory() ? walk(f) : /\.(tsx?|css)$/.test(n) ? [f] : [];
  });

/* ---------- 1. no Find in the nav ---------- */
console.log("1. No Find in the nav");
{
  const ng = await import("../app/post/ui3/navGroups");
  const G = ng.UI3_GROUP_KEYS as unknown as Record<string, readonly string[]>;
  const all = Object.values(G).flat();
  check("the sidebar has no Find item in any group", !all.includes("find"), G);
  check("the menu is the six places (owner, Dec 22, 2026)", G.main.join(",") === "today,radar,companies,warm,pipeline,community", G.main);
  check("no Find label", !("find" in ng.UI3_LABEL));
  const nm = read("app/post/navModel.ts");
  check("the new look's nav lists no Find item", !/key: "find"/.test(nm));
  const nav = await import("../app/post/navModel");
  check("an old Find place marks Companies as current", nav.currentKey2({ page: "find", recordType: "companies", tab: "all" } as never) === "companies");
  const { SEARCH_PAGES } = (await import("../app/post/search/pages")) as unknown as { SEARCH_PAGES?: { key: string; words?: string[] }[] };
  const sp = read("app/post/search/pages.ts");
  check("the search page list has no Find entry", SEARCH_PAGES ? !SEARCH_PAGES.some((p) => p.key === "find") : !/key: "find"/.test(sp));
  check("typing find or lookalikes in search still lands somewhere", /"search companies"/.test(sp) && /"lookalikes"/.test(sp));
  check("Settings lists no Find", !/>Find</.test(read("app/post/settings/SettingsPage.tsx")) && !/label="Find"/.test(read("app/post/settings/SettingsPage.tsx")));
  check("the new design's shell draws no Find icon", !/find: \(/.test(read("app/post/ui3/Shell.tsx")));
}

/* ---------- 2. old ways in ---------- */
console.log("\n2. Old ways in land on Companies");
{
  check("the Find page and its styles are gone", !has("app/post/find/Find.tsx") && !has("app/post/find/find.css") && !has("app/post/find/start.ts"));
  const dead = [...walk("app"), ...walk("lib")].filter((f) => /from "[^"]*find\/(Find|start)"|find\/find\.css/.test(read(f)));
  check("nothing imports the Find page", !dead.length, dead);
  const pages = read("app/post/shell/pages.tsx");
  check("the find key stays as Companies' placeholder, so ?p=find never 404s", /\n  find: \{ title: "Companies", placeholder: "table" \}/.test(pages) && !/find2:/.test(pages));
  const tp = read("app/post/TradingPost.tsx");
  check("openPage(\"find\") opens the Companies table", /\(p as string\) === "find"\) \{[^}]*setRecordType\("companies"\)[^}]*setPage\("table"\)/.test(tp));
  check("the find address is Companies' address", /find: tableHref\("companies"/.test(tp));
  const tools = read("lib/mcp/agentTools.ts");
  check("agent tools land on Companies, never Find", !/land: "find"/.test(tools) && /land: "companies"/.test(tools));
  check("Agent access's Companies landing opens Companies", /companies: \{ page: "find", label: "Open Companies" \}/.test(read("app/post/agent/AgentAccess.tsx")));
  const rn = await import("../app/post/shell/releaseNotes");
  check("What's new says Companies, not Find", rn.WHATS_NEW.every((x) => !/\bFind\b/.test(x.text) && !/\bFind\b/.test(x.go)));
  check("Lookalikes' old buttons open Crystal Ball's Lookalikes", /export function openLookalikes[\s\S]{0,200}setCrystalView\("lookalikes"\)[\s\S]{0,80}openPage\("radar"\)/.test(pages) && /openLookalikes\(c\)/.test(read("app/post/seatsPage/YourSeats.tsx")) && /openLookalikes\(c\)/.test(read("app/post/ui3/Targets.tsx")));
  check("Ask's company lookup opens that company, or Add a company", /export async function lookupGo[\s\S]{0,1200}findCompany[\s\S]{0,600}openAdd\(\{ query/.test(pages));
  const { ask } = await import("../lib/ask");
  const p = ask("Companies where a fractional CRO just left", { myFn: "Sales" });
  check("Ask names Companies as where a company list lands", p.where === "Companies, with 2 filters set", p.where);
}

/* ---------- 3. Companies' plain-words bar ---------- */
console.log("\n3. Companies has Ask Merlin at the top");
{
  const ca = read("app/post/CompaniesAsk.tsx");
  check("the bar is a full-width Ask bar with Search", /data-companies-ask/.test(ca) && /variant="bar"/.test(ca) && /goLabel="Search"/.test(ca));
  check("the new design's Companies draws it", /<CompaniesAsk \/>/.test(read("app/post/ui3/Targets.tsx")));
  check("the workbench draws it at the top, applying to itself", /<CompaniesAsk apply=/.test(read("app/post/shell/workbenchPage.tsx")) && /wb-askbar/.test(read("app/post/workbench/CompaniesWorkbench.tsx")));
  check("a companies answer stays on Companies; anything else goes where Ask says", /plan\.page === "find" && plan\.kind === "companies"/.test(ca) && /if \(!askHere\(plan\)\) return askGo/.test(ca));
  check("words with nothing to set search the list or open the company", /looksLikeFullName\(text\)\) return void lookupGo/.test(ca) && /c\.table\.setQuery\(text\)/.test(ca));
  const { ask } = await import("../lib/ask");
  const { filtersFromAsk } = await import("../app/post/find/findModel");
  const plan = ask("SaaS under 500 people hiring a sales leader", { myFn: "Sales" });
  check("plain words read as a companies list", plan.page === "find" && plan.kind === "companies" && !plan.company, plan);
  const f = filtersFromAsk(plan.filters, false) as unknown as Record<string, unknown>;
  const set = Object.entries(f).filter(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== null && v !== false && v !== undefined && v !== ""));
  check("and set Companies' own filters", set.length >= 2, set);
  check("the filters open on the full table (openList)", /openList: \(x: \{ type: RecordType; filters: Filters; sort: SortKey \| null \}\) => void/.test(read("app/post/shell/pages.tsx")) && /c\.table\.openList\(\{/.test(read("app/post/shell/pages.tsx")) && /openList,?/.test(read("app/post/TradingPost.tsx")));
  check("no AI words or dashes on the bar", !/\bAI\b|[–—]/.test(ca.replace(/\/\*\*[\s\S]*?\*\//g, "")));
}

/* ---------- 4. Crystal Ball's Lookalikes ---------- */
console.log("\n4. Crystal Ball has Lookalikes with a company search");
{
  const cr = read("app/post/ui3/Crystal.tsx");
  check("Crystal Ball switches between Signals and Lookalikes", /data-crystal-views/.test(cr) && /data-crystal-lookalikes/.test(cr) && /\n\s+Signals\n/.test(cr) && /\n\s+Lookalikes\n/.test(cr));
  check("the Lookalikes view draws the Lookalikes page", /<Lookalikes /.test(cr) && /cview === "lookalikes"/.test(cr));
  const cv = await import("../app/post/ui3/crystalView");
  let heard = 0;
  const off = cv.onCrystalView(() => heard++);
  cv.setCrystalView("lookalikes");
  check("the view is kept between pages", cv.crystalView() === "lookalikes" && heard === 1);
  cv.setCrystalView("signals");
  off();
  check("Companies no longer holds Lookalikes", !/"lookalikes"/.test(read("app/post/ui3/targetsMode.ts")) && !/ui3\/Lookalikes|"\.\/Lookalikes"/.test(read("app/post/ui3/Targets.tsx")));
  const lk = read("app/post/ui3/Lookalikes.tsx");
  check("Lookalikes has the company search", /<LikeSearch onPick=\{pick\} \/>/.test(lk));
  check("a picked company seeds it, any company on file", /c\.byId\.get\(seedId\)/.test(lk));
  check("past clients stay the default seeds", /defaultSeeds|past/.test(lk));
  const ls = read("app/post/ui3/LikeSearch.tsx");
  check("the search is the suggest-as-you-type company field", /<CompanyField/.test(ls));
  check("a website or name resolves to the company on file", /dealCompany/.test(ls) && /findCompany/.test(ls));
  check("a company not on file is added, never refused", /type: "add"/.test(ls) && /Added \$\{/.test(ls));
  check("the field names what it wants", /A company to find lookalikes of/.test(ls) && /Type a company or its website/.test(ls));
  check("no AI words or dashes on Lookalikes", ![lk, ls].some((s) => /\bAI\b|[–—]/.test(s.replace(/\/\*\*[\s\S]*?\*\//g, ""))));
}

/* ---------- 5. saved lists ---------- */
console.log("\n5. Saved lists still save with their alerts");
{
  check("Companies saves a list", /<SaveViewSheet[^>]*onSave=\{saveList\}/.test(read("app/post/workbench/CompaniesWorkbench.tsx")));
  check("People saves a list", /<SaveViewSheet[^>]*onSave=\{saveList\}/.test(read("app/post/people/People.tsx")));
  check("Seats saves a list", /<SaveViewSheet[^>]*onSave=\{saveList\}/.test(read("app/post/seatsPage/SeatsData.tsx")));
  check("Hiring now saves an alert", /const saveAlert = async/.test(read("app/post/hiring/HiringNow.tsx")) && /type: "savedView"/.test(read("app/post/hiring/HiringNow.tsx")));
  check("the table saves a list", /saveView\(name, email\)/.test(read("app/post/TradingPost.tsx")));
  check("Workflows says where lists are saved, without Find", /Companies, People or Seats/.test(read("app/post/alerts/Workflows.tsx") + read("app/post/alerts/Alerts.tsx")) && !/\bFind\b/.test(read("app/post/alerts/Workflows.tsx")));
}

console.log(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
