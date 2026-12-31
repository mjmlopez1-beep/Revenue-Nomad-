/**
 * The copy and messaging fixes of the 2026-12-06 audit (team copy), on source and pure functions (nothing real,
 * nothing leaves the machine):
 *
 *   npx tsx scripts/test-copyfix.mts      exits 1 on any failure
 *
 *   - one action set in one order on every company surface (app/post/ui3/coActs.ts): Open, Add to targets,
 *     Draft a note, Refer it, read off each surface's data-co-act;
 *   - the pipeline's "Write your note" opens the note in place (the drawer and the board), never a page change;
 *   - nothing sold that can't be bought: the alerts' status line and the agent's words without Close or proposal
 *     alerts while Proposals is Coming soon or Close is hidden; Contracts reached from the pipeline, not the top nav;
 *   - one plan label per alert and workflow card (never "Free" beside "Pro");
 *   - "from your own Gmail" only when Gmail is connected;
 *   - the price sentences (lib/priceWords.ts PRICE_SAY) on Credits; the trial email's lines; who sees a name on a seat;
 *   - the Find "I know someone there" line, the Agent access card on Free, Fractionals' Evidence link while Coming soon.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${!ok && detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 400)}` : ""}`);
};
const read = (f: string) => readFileSync(path.join(import.meta.dirname, "..", f), "utf8");

console.log("\n1. One action set, one order, on every company surface");
{
  const A = await import("../app/post/ui3/coActs.ts");
  check("the set: Open, Add to targets, Draft a note, Refer it (owner 2026-12-11: the add names where it lands, the pipeline's Target stage)", A.CO_ACTS.join() === "open,pipeline,draft,refer" && A.CO_ACT_WORDS.pipeline === "Add to targets" && A.CO_ACT_WORDS.open === "Open" && A.IN_PIPELINE === "In your targets");
  check("inActOrder: in order with gaps passes, out of order fails", A.inActOrder(["open", "draft", "refer"]) && !A.inActOrder(["draft", "pipeline"]) && !A.inActOrder(["refer", "refer"]));
  // Since RN_PIPE_START (owner, Dec 31, 2026) the add says "Add to pipeline" for the members who have it: still one set of words, from coActs, never typed in a row.
  const says = (src: string) => /CO_ACT_WORDS\.pipeline|<AddWord \/>|useAddWords\(\)|addWords\(/.test(src);
  check("the add is Add to targets, or Add to pipeline once the pages begin with the pipeline", A.addWords().add === "Add to targets" && A.addWords().in === A.IN_PIPELINE && A.addWords(true).add === "Add to pipeline" && says("<AddWord />") && /addWords/.test(read("app/post/ui3/AddWord.tsx")));
  for (const f of ["Crystal", "Targets", "Lookalikes", "ActNow", "Company"]) {
    const src = f === "Company" ? read("app/post/ui3/company/Top.tsx") + read("app/post/ui3/Company.tsx") : read(`app/post/ui3/${f}.tsx`);
    // The company page's header (owner 2026-12-11) has one lime button (Add to targets) and puts the rest in its More
    // menu, whose items carry act: "draft" and act: "refer": read the header's button first, then the menu, as on screen.
    const head = [...src.matchAll(/data-co-act(?:=|": )"([a-z]+)"/g)].map((m) => m[1]);
    const menu = [...src.matchAll(/\bact: "([a-z]+)"/g)].map((m) => m[1]);
    const keys = f === "Company" ? [...head, ...menu] : head;
    // Open and Add to pipeline are alternatives in some rows (a locked company opens, an open one is added), so the
    // order is read as: every open/pipeline before Draft a note, Draft a note before Refer it.
    const lastHead = Math.max(keys.lastIndexOf("open"), keys.lastIndexOf("pipeline"));
    const d = keys.indexOf("draft");
    const r = keys.indexOf("refer");
    check(`${f}: Add to targets and Refer it are there, in order`, keys.includes("pipeline") && r > lastHead && (d < 0 || (d > lastHead && d < r)), keys);
    check(`${f}: the words come from coActs, never Save, Add to pipeline or target list as the add verb`, (f === "Company" ? /button: addWords\(x\.pipe\)\.add/.test(read("app/post/ui3/company/pageModel.ts")) : says(src)) && !/>\s*(Save to targets|Add to pipeline|Add to target list|Target it|Save company)\s*</.test(src));
  }
  const cb = read("app/post/ui3/Crystal.tsx");
  check("Crystal Ball: Open comes before Add to targets; no Explore", cb.indexOf('data-co-act="open"') < cb.indexOf('data-co-act="pipeline"') && !/"Explore"/.test(cb));
}

console.log("\n2. Write your note opens in place on the pipeline");
{
  const dd = read("app/post/pipeline/DealDrawer.tsx");
  const bd = read("app/post/pipeline/Board.tsx");
  check("the drawer: its first note opens in place, to the one way in (NextStepSheet)", /NextStepSheet/.test(dd) && /setNoting\(true\)/.test(dd) && /noting && i && <NextStepSheet/.test(dd));
  check("the board: the strip's Write your note opens the note sheet in place", /CompanyNoteSheet/.test(bd) && /noteCo && byCo\.get\(noteCo\) && <CompanyNoteSheet/.test(bd));
  check("the drawer: Send your contract at the Proposal stage while Proposals is Coming soon", /soon && r\.stage === "proposal"/.test(dd));
}

console.log("\n3. Nothing sold that can't be bought");
{
  const S = await import("../lib/soon.ts");
  S.setPlanShow({ closeHidden: false, soon: ["proposals", "evidence"] });
  const M = await import("../app/post/alerts/model.ts");
  const { TIER_NAME } = await import("../lib/billing/rules.ts");
  const top = new RegExp(`Close|${TIER_NAME.close}`);
  const free = M.statusLine({ plan: { name: "free" } } as never, 2, 5);
  const trial = M.statusLine({ plan: { name: "trial" } } as never, 2, 5);
  const pro = M.statusLine({ plan: { name: "pro", canClose: false } } as never, 2, 5);
  check("alerts status: no Close, no proposal alerts while Proposals is Coming soon", ![free, trial, pro].some((s) => top.test(s) || /[Pp]roposal/.test(s)) && /Slack and as it happens are part of Pro\.$/.test(free), [free, trial, pro]);
  S.setPlanShow({ closeHidden: false, soon: [] });
  const freeLive = M.statusLine({ plan: { name: "free" } } as never, 2, 5);
  check("alerts status: proposal alerts of Close while both are live", freeLive.endsWith(`proposal alerts of ${TIER_NAME.close}.`), freeLive);
  S.setPlanShow({ closeHidden: true, soon: [] });
  check("alerts status: no Close while Close is hidden", !top.test(M.statusLine({ plan: { name: "free" } } as never, 2, 5)));
  check("agent tools: open already on the plans that are sold (agentPlans)", /open already on \$\{agentPlans\(\)\}/.test(read("lib/mcp/agentTools.ts")));
  const ag = read("app/post/agent/AgentAccess.tsx");
  check("agent access: proposal prompts only while Proposals is live, the tab is Win", /propSoon/.test(ag) && /\["close", "Win"\]/.test(ag) && !/\["close", "Close"\]/.test(ag));
  check("agent access on Free: names the use and the plan, no sell of proposals", /Use Merlin from Claude or your own assistant/.test(ag) && /On \{agentPlans\(\)\}\. Connecting costs no credits\./.test(ag));
  const nav = await import("../app/post/ui3/navGroups.ts");
  const groups = (nav as unknown as { GROUPS?: Record<string, string[]> }).GROUPS;
  const src = read("app/post/ui3/navGroups.ts");
  check("Contracts: in the main menu under Work (layout audit 2026-12-07), not under the gear", /work: \[[^\]]*"contracts"/.test(src) && !/more: \[[^\]]*"contracts"/.test(src), groups);
  check("Alerts: the case-study strip only while Evidence Bank is live", /!planShow\(\)\.soon\.includes\("evidence"\)/.test(read("app/post/alerts/Alerts.tsx")));
  check("Fractionals: See what it does only while Evidence Bank is live", /evidencePlan\(\) !== SOON_TAG/.test(read("app/post/fractionals/FractionalsPage.tsx")));
}

console.log("\n4. One plan label per alert and workflow");
{
  const wf = read("app/post/alerts/Workflows.tsx");
  const al = read("app/post/alerts/Alerts.tsx");
  check("workflow recipe: the plan when held, else the cost, never both", /plan && held \? <span className="al-gate">\{plan\}<\/span> : <span className=\{`al-cost/.test(wf));
  check("alert starter: the plan, else the cost, never both", /r\.plan \? <span className="al-gate">\{r\.plan\}<\/span> : <span className="al-cost free">\{r\.cost\}<\/span>/.test(al));
}

console.log("\n5. Gmail named only when it is connected");
{
  const wf = read("app/post/alerts/Workflows.tsx");
  check("drafts line: own Gmail only when granted, else how to send it", /send\.on && send\.view\?\.granted \? "[^"]*own Gmail[^"]*" : send\.on \? "[^"]*Connect your Gmail[^"]*copy one and send it yourself\."/.test(wf));
  const wp = read("app/post/ui3/work/workflows/WorkflowsPage.tsx");
  check("workflow waiting note: own Gmail only when granted", /gmail\.granted \? "Merlin sends only what you approve, from your own Gmail\.[^"]*" : "Nothing goes out until you approve it\."/.test(wp));
}

console.log("\n6. Price sentences, emails and names");
{
  const W = await import("../lib/priceWords.ts");
  check("P4: Your trial opens up to (never \"Pro trial\", test-prices)", /^Your trial opens up to /.test(W.PRICE_SAY.trial), W.PRICE_SAY.trial);
  const cm = read("app/post/credits/creditsModel.ts");
  check("Credits: the spend and earn lines are the price sentences", /PRICE_SAY\.pro\} \$\{PRICE_SAY\.contact/.test(cm) && /PRICE_SAY\.freeCompany\} \$\{PRICE_SAY\.contact/.test(cm) && /PRICE_SAY\.earn/.test(cm) && /They never expire\./.test(cm));
  const T = await import("../lib/tableFields.ts");
  check("who sees a name on a seat: plain, no 'public profile'", /^Members see your name on a seat for free/.test(T.seatNameWho(null)) && /costs other members 1 credit\.$/.test(T.seatNameWho(false)), [T.seatNameWho(null), T.seatNameWho(false)]);
  const E = await import("../lib/billing/emails.ts");
  const v = { companies: 3, facts: 2, views: 4 } as never;
  const s = E.trialSummary(v, 14);
  check("trial summary: what a company costs on Free, said once", /^After your trial ends, a company costs .+ on Free/.test(s.locks), s);
  const all = ["app/post/ui3/coActs.ts", "app/post/agent/AgentAccess.tsx", "app/post/alerts/model.ts", "app/post/credits/creditsModel.ts", "lib/tableFields.ts", "lib/billing/emails.ts"].map(read).join("\n");
  check("no em dashes in the touched copy", !/—/.test(all));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
