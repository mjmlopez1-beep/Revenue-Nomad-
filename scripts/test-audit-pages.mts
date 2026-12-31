/**
 * The owner's first-time audit (2026-12-03), the app pages: My Network, Companies, Warm Paths,
 * Rate benchmarks, Pipeline, Workflows, Contracts and Fractionals. In process: the open-role rule runs
 * on made-up records; the rest reads the pages' source and styles.
 *
 *   npx tsx scripts/test-audit-pages.mts      exits 1 on any failure
 *
 * Covered:
 *   1. Companies: a recruiter posting ("GTM Recruiter", "Talent Acquisition Partner") is never an
 *      open role or a hiring signal (ui3/model.ts openRole); Opportunities sort by fit first (data.ts).
 *   2. Laptop width (1,024 to 1,040px): My Network's four cards go two by two and its list takes the
 *      width; Companies' table shares the width (no sideways scroll) and its buttons wrap.
 *   3. My Network with no filter on says "Connect your network" with its button, never "these filters" (renamed 2026-12-04, owner).
 *   4. Warm Paths: one label scheme for a path; the picker says "Loading the company" while it loads.
 *   5. Rate benchmarks: the page heading stays; no Pro badge on Company size outside Free.
 *   6. Pipeline: Add from a list once on screen. Workflows: names wrap to two lines, room under the title.
 *      Contracts: one Send for signature on an empty page.
 *   7. Community: one row of tabs (Messages, Fractionals, Referrals, Pods), every feature kept, the
 *      credit rules behind one How credits work link.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${!ok && detail !== undefined ? `\n        ${JSON.stringify(detail)}` : ""}`);
};
const read = (f: string) => readFileSync(path.join(import.meta.dirname, "..", f), "utf8");

/* ---------- 1. Companies ---------- */
console.log("\n1. Companies: recruiter postings and the order");
{
  const UM = await import("../app/post/ui3/model.ts");
  const cell = (v: string) => ({ s: "value" as const, v, ver: 1 });
  const eng = (id: string, role: string, fn: string, since: string) => ({ id, source: "Demand scan", closed: false, cells: { role: cell(role), function: cell(fn), status: cell("Open role"), start: cell(since) } });
  const co = (engs: unknown[]) => ({ c: { id: "c1", hidden: false }, engs, people: [] }) as unknown as Parameters<typeof UM.openRole>[0];
  check("a GTM Recruiter posting is a recruiter posting", UM.isRecruiterPosting(eng("e1", "GTM Recruiter", "Sales", "2026-11-20")));
  check("so are Talent Acquisition Partner, Technical Recruiter and Senior Sourcer", ["Talent Acquisition Partner", "Technical Recruiter", "Senior Sourcer", "Recruiting Coordinator"].every((t) => UM.isRecruiterPosting(eng("e", t, "Sales", "2026-11-20"))));
  check("a sales seat is not", !["Fractional VP of Sales", "Head of Revenue Operations", "Fractional CMO"].some((t) => UM.isRecruiterPosting(eng("e", t, "Sales", "2026-11-20"))));
  check("a company whose only open posting is a recruiter has no open role (no hiring signal)", UM.openRole(co([eng("e1", "GTM Recruiter", "Sales", "2026-11-20")]), "Sales") === null);
  const both = UM.openRole(co([eng("e1", "GTM Recruiter", "Sales", "2026-11-28"), eng("e2", "Fractional VP of Sales", "Sales", "2026-11-01")]), "Sales");
  check("beside a real seat, the real seat is the open role even when the recruiter posting is newer", both?.title === "Fractional VP of Sales" && both.mine, both?.title);
  const data = read("app/post/ui3/data.ts");
  check("Opportunities: Merlin's whole picks first, then best fit, then hiring in the member's function", /\.sort\(\(a, b\) => \(b\.rank \?\? 0\) - \(a\.rank \?\? 0\) \|\| b\.fit\.order - a\.fit\.order \|\| Number\(b\.hire\) - Number\(a\.hire\) \|\|/.test(data + read("app/post/ui3/targetsModel.ts")));
}

/* ---------- 2. Laptop width ---------- */
console.log("\n2. Laptop width (1,024 to 1,040px)");
{
  const css = read("app/post/ui3/auditPages.css");
  // Owner, 2026-12-11: the four cards repeated the counts line; gone, so nothing can sit under its number at any width.
  check("My Network: no four cards (the counts line says them), so no label under a number at any width", !/m-kpis|m-kpi\b/.test(read("app/post/ui3/Network.tsx")) && !/\.u3-nw \.m-kpi/.test(css));
  check("My Network: the list takes the width under 1,280px, the side cards below it", /@media \(max-width: 1280px\) and \(min-width: 761px\) \{\s*\.u3p\.u3-nw \.nw-grid \{ grid-template-columns: minmax\(0, 1fr\); \}/.test(css));
  check("My Network: the tab row wraps, never clipped", /\.u3p\.u3-nw \.nw-main \.tg-bar \{ flex-wrap: wrap;/.test(css) && /\.u3p\.u3-nw \.nw-main \.m-tabs \{ flex-wrap: wrap;/.test(css));
  check("the page carries the class the rules read", /<PageShell template="list" className="u3-nw"/.test(read("app/post/ui3/Network.tsx")) && /<PageShell template="list" className="u3-tg"/.test(read("app/post/ui3/Targets.tsx")) && /tp-main tp-main-page\$\{legacy \? "" : " u3 u3p"\}/.test(read("app/post/ui3/frames.tsx")));
  check("both pages load the styles", /import "\.\/auditPages\.css";/.test(read("app/post/ui3/Network.tsx")) && /import "\.\/auditPages\.css";/.test(read("app/post/ui3/Targets.tsx")));
  // At 1,040px: 212px navigation, 28px padding a side, the table's own 18px padding a side. Columns that can shrink to nothing
  // (minmax(0, ...)) plus the fixed fit column and the gaps must fit, so nothing scrolls sideways.
  const m = css.match(/@media \(max-width: 1300px\) and \(min-width: 761px\) \{\s*\.u3p\.u3-tg \.tg \.m-thead, \.u3p\.u3-tg \.tg \.m-tr \{ grid-template-columns: ([^!]+) !important; column-gap: (\d+)px; \}/);
  const cols = m ? m[1].trim().split(/\s(?![^(]*\))/) : [];
  const minW = cols.reduce((n, c) => n + (/^\d+px$/.test(c) ? parseInt(c, 10) : /^minmax\(0,/.test(c) ? 0 : 9999), 0) + (cols.length - 1) * Number(m?.[2] ?? 0) + 36;
  check("Companies at 1,040px: the four columns fit the 772px beside the navigation (no sideways scroll)", !!m && cols.length === 4 && minW < 1040 - 212 - 56, { cols, minW });
  check("Companies: the actions take their own line under 1,180px, the empty header cell hidden", /\.u3p\.u3-tg \.tg \.m-tr > \.m-rowact \{ grid-column: 1 \/ -1;/.test(css) && /\.u3p\.u3-tg \.tg \.m-thead > span:last-child \{ display: none; \}/.test(css));
  check("Companies: the tab row wraps with its buttons (Full table never cut off)", /\.u3p\.u3-tg \.tg-bar \{ flex-wrap: wrap-reverse;/.test(css) && /\.u3p\.u3-tg \.tg-bar \.m-toolbar \{ flex-wrap: wrap;/.test(css));
}

/* ---------- 3. My Network's empty list ---------- */
console.log("\n3. My Network with no filter on");
{
  const nw = read("app/post/ui3/Network.tsx");
  check("a filter is a card, a quick filter or a source (the Opportunities tab alone is not one)", /const filtered = !!\(g \|\| sf \|\| q\);/.test(nw));
  // On the Opportunities tab with people already in, the list is empty for another reason: "No opportunities yet." (fb2-netw).
  check("no filter on: says your contacts aren't here yet (No opportunities yet on Opportunities once people are in), with Connect your network", /\) : filtered \? \([\s\S]*Nobody here with these filters\.[\s\S]*\) : \([\s\S]*<b>(?:Your contacts aren't here yet\.|\{tab === "opps" && people\.length \? "No opportunities yet\." : "Your contacts aren't here yet\."\})<\/b>[\s\S]*onClick=\{\(\) => setImporting\(true\)\}[\s\S]*Connect your network/.test(nw));
  // My Network is part of Warm Paths (owner, 2026-12-11): its crumb is Warm Paths', under Explore.
  check("Warm Paths' first view's crumb is its menu group, Explore", /useUi3Head\(\[\{ label: "Explore" \}\], "Warm Paths"\)/.test(nw));
}

/* ---------- 4. Warm Paths ---------- */
console.log("\n4. Warm Paths");
{
  const w = read("app/post/ui3/Warm.tsx");
  // FUNC-4: the chip is the one label of the path's level and hand-offs (lib/paths/rank.ts routeLabel), still one chip and never the route type beside it.
  check("the path's chip names the kind of way in, never a warmth band beside a relationship band", /const kindWord: string \| null = type && level \? routeLabel\(\{ between, level \}\) : null;/.test(w) && /export function routeLabel\(r: \{ between: number; level: PathLevel \}\): string \{\s*(?:\/\/[^\n]*\n\s*)?if \(r\.level === "cold"\) return r\.between > 0 \? "Long shot" : "Direct outreach";/.test(read("lib/paths/rank.ts")) && /\{kindWord\}\s*<\/span>/.test(w) && !/>\s*\{type\}\s*<\/span>/.test(w));
  check("the route type stays on the page for what reads it", /data-route-type=\{type\}/.test(w));
  check("the picker says Loading the company while it loads, never a lowercase this company", /"Loading the company"/.test(w) && /<b>\{pickName\}<\/b>/.test(w));
}

/* ---------- 5. Rate benchmarks ---------- */
console.log("\n5. Rate benchmarks");
{
  const r = read("app/post/rates/RatesPage.tsx");
  check("the page's heading is drawn with the figures (and with none yet)", (r.match(/\{pageH\}/g) ?? []).length === 2 && /<h1 className="m-display m-h1 rt-h1">Rate benchmarks<\/h1>/.test(r));
  check("Company size shows Pro only where it is locked (Free), never in the trial", /Company size \{b\.limited && <ProTag plan=\{me\.plan\} \/>\}/.test(r) && !/Company size <ProTag/.test(r));
}

/* ---------- 6. Pipeline, Workflows, Contracts ---------- */
console.log("\n6. Pipeline, Workflows and Contracts");
{
  const pc = read("app/post/ui3/work/pipeline/pipeline.css");
  check("Pipeline: the column's Add from a list only on a phone (the toolbar's elsewhere)", /\.ui3 \.w3 \.pl3-pick \{ align-self: flex-start; display: none; \}/.test(pc) && /@media \(max-width: 760px\) \{ \.ui3 \.w3 \.pl3-pick \{ display: inline-flex; \} \}/.test(pc));
  const pl = read("app/post/ui3/work/pipeline/PipelinePage.tsx");
  check("…and the toolbar's is hidden on a phone, so one shows at any width", /className="m-btn m-btn-sm m-btn-secondary w-hide-ph" onClick=\{\(\) => setPanel\(\{ kind: "pick" \}\)\}/.test(pl));
  const wc = read("app/post/ui3/work/workflows/workflows.css");
  check("Workflows: names wrap to two lines", /\.ui3 \.w3 \.wf-mine \.m-co \.m-name span,[\s\S]*?\{ white-space: normal;[^}]*-webkit-line-clamp: 2;/.test(wc));
  check("Workflows: room between the title and the line under it", /\.ui3 \.w3 \.wf3-head \.m-sub \{ margin-top: 10px; \}/.test(wc));
  const ct = read("app/post/ui3/work/contracts/ContractsPage.tsx");
  check("Contracts: the band's Send for signature only once something was sent (the empty state has its own)", /extra=\{v\.rows\.length \? send : undefined\}/.test(ct) && /title="Nothing sent for signature yet"[\s\S]*Send for signature/.test(ct));
}

/* ---------- 7. Fractionals ---------- */
console.log("\n7. Fractionals");
{
  const D = "app/post/ui3/work/community/";
  const page = read(D + "CommunityPage.tsx");
  const fv = read(D + "FractionalsView.tsx");
  const rv = read(D + "ReferralsView.tsx");
  const cp = [page, fv, rv, read(D + "pieces.tsx"), read(D + "MessagesTab.tsx")].join("\n");
  // Owner, Dec 23, 2026: one row of tabs for all of Community, each its own page.
  check("one row of tabs over Community: Messages, Fractionals, Referrals, Pods", (await import("../app/post/ui3/navGroups.ts")).VIEWS.community.map((v) => v.label).join("|") === "Messages|Fractionals|Referrals|Pods");
  check("no second row of tabs on the page", !/<Tabs\b|role="tab"/.test(page + fv + rv));
  check("every feature kept: the list, muted, referrals, team-ups, circle, teams and referral partners", /<FractionalsView records=/.test(page) && /<MutedList list=\{peers\.muted\} \/>/.test(fv) && /<ReferralsView peers=\{peers\}/.test(page) && /<CircleSection /.test(rv) && /<Teams teams=/.test(rv) && /<Partners groups=/.test(rv) && /k === "w:messages"\) return <Messages \/>/.test(read("app/post/ui3/work/WorkPage.tsx")));
  check("the credit rules sit behind one How credits work link", /<HowThis label="How credits work">/.test(cp) && /\{PASS_CREDIT\} credits/.test(cp) && /\{PASS_DAILY\} referrals a day/.test(cp) && /\{INVITE_EARN_RULE\}/.test(cp));
  check("no credit rule spread over the screen: no chip on Invite, no 5 credits line, the daily limit only when it is near", !/\{INVITE_EARN\}/.test(cp) && !/You earn 5 credits/.test(cp) && /peers\.passesLeft <= 3 &&/.test(rv));
  check("the copy: no dashes", !/[–—]/.test(cp));
}

console.log(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
