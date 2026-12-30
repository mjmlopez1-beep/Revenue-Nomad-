/**
 * Owner beta feedback on My Network, Warm Paths and the pop-up sheets (branch fb2-netw, 2026-12-04). Pure checks and
 * source checks: nothing runs a server and nothing leaves the machine. Every person and company here is made up.
 *
 *   npx tsx scripts/test-netw-beta.mts      exits 1 on any failure
 *
 * Covered:
 *   1. Sheets open centered above phone width: the shared Sheet (post.css .tp-sheet-wrap) and the new look's dialogs
 *      (.m-scrim): only the phone's More menu rises from the bottom.
 *   2. Warm Paths says where its paths come from and what to connect for more (importModel.ts warmSourceLine), offers
 *      "See all N warm paths", lists every company in its picker, and reads its list again when the member comes back.
 *   3. Every way in: the trial's open button reads "Open free", the plan shows beside it ("Trial: 38 opens left today"),
 *      and the side panel's buttons wrap inside it.
 *   4. Who to write to follows the member's function (lib/decidesTitle.ts pickDecider): a Marketing fractional at a
 *      large company gets the CMO, never the CTO; the CEO comes first only at a small company.
 *   5. My Network names its counts exactly, says what would make an opportunity, and opens on the first list with
 *      something in it.
 *   6. Names read from a page lose stray quotes and possessives ("Tosh'"), and fragments are refused.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");
let fails = 0;
let passes = 0;
const check = (name: string, ok: boolean, extra?: unknown) => {
  if (ok) passes++;
  else {
    fails++;
    console.log(`FAIL ${name}${extra !== undefined ? `: ${JSON.stringify(extra)}` : ""}`);
  }
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

/* ---------- 1. sheets centered above phone width ---------- */
{
  const post = read("app/post/post.css");
  const m = /@media \(min-width: 720px\) \{\s*\.tp-sheet-wrap \{\s*align-items: center;\s*justify-content: center;/.exec(post);
  check("every shared sheet is centered at 720px and up, not only the dialog ones", !!m);
  check("no sheet is centered only with the dialog flag any more", !/\.tp-sheet-wrap\.tp-sheet-dialog \{\s*align-items: center/.test(post));
  const ui = read("app/post/ui.tsx");
  check("the grabber's drag is off wherever the sheet is a centered dialog", /if \(window\.matchMedia\("\(min-width: 720px\)"\)\.matches\) return;/.test(ui));
  const shell = read("app/post/ui3/shell.css");
  check("the new look's dialogs are not pushed to the bottom on every screen", !/\.ui3 (div)?\.m-scrim \{[^}]*place-items: end center/.test(shell));
  check("only the phone's More menu rises from the bottom", /\.ui3 \.m-scrim:has\(> \.u3-more\) \{ place-items: end center;/.test(shell));
  const ui3 = read("app/post/ui3/ui3.css");
  check("the new look's dialogs are centered by default", /\.ui3 \.m-scrim \{[^}]*place-items: center/.test(ui3));
  check("phones keep the bottom sheet", /@media \(max-width: 760px\)[\s\S]*\.ui3 \.m-scrim \{ place-items: end center; padding: 0; \}/.test(ui3));
}

/* ---------- 2. Warm Paths: where paths come from, every one a tap away, read again ---------- */
{
  const M = await import("../app/post/ui3/importModel");
  eq(
    "Google and a LinkedIn file, with fellows: says so and asks for the contacts file",
    M.warmSourceLine({ google: true, linkedin: 120, csv: null }, { fit: 12, fellows: true }).line,
    "12 companies that fit you have a way in, from your Google contacts and calendar, your LinkedIn file and fellow fractionals on Merlin. Add a contacts file for more.",
  );
  eq("nothing connected: what to connect", M.warmSourceLine({ google: false, linkedin: null, csv: null }, { fit: 0 }).line, "No ways in yet. Connect Google, your LinkedIn file or a contacts file to find them.");
  eq(
    "a contacts file at companies not opened yet: says so, and where the rest are",
    M.warmSourceLine({ google: false, linkedin: null, csv: 48 }, { fit: 0, locked: 24 }).line,
    "Your contacts and connections open a way into 24 companies you haven't opened yet, from your contacts file. Connect Google and add your LinkedIn file for more.",
  );
  eq(
    "fit and locked together, and My Network for the rest",
    M.warmSourceLine({ google: false, linkedin: 5, csv: null }, { fit: 2, locked: 1, knownCos: 24 }).line,
    "2 companies that fit you have a way in, and 1 more waits until you open it, from your LinkedIn file. Connect Google and add a contacts file for more. You have contacts or connections at 24 companies in all.",
  );
  eq("every source on: nothing more to ask", M.warmSourceLine({ google: true, linkedin: 3, csv: 4 }, { fit: 1 }).missing, []);
  for (const x of [M.warmSourceLine({ google: true, linkedin: 1, csv: null }, { fit: 2, fellows: true }).line, M.warmSourceLine({ google: false, linkedin: null, csv: null }, { fit: 0 }).line])
    check(`no em dash, no "we": ${x}`, !/—/.test(x) && !/\bwe\b/i.test(x));
  const w = read("app/post/ui3/Warm.tsx");
  // My Network is part of Warm Paths (owner, 2026-12-11): the network strip at the top names every source, on or a Connect
  // action, and Every way in says what it counts (every company that fits, warm or not), never a second warm-path number.
  const nwS = read("app/post/ui3/Network.tsx"), gmS = read("app/post/ui3/GrowMap.tsx");
  check("Warm Paths' strip names each source, connected or Connect, and Every way in says what it counts", /data-net-strip/.test(nwS) && /"Add your LinkedIn connections"/.test(nwS) && /"Add a contacts file"/.test(nwS) && /Connect Google/.test(nwS) && /<span data-every-way=\{every \?\? undefined\}>\{every != null \? everyWayWords\(every\) : "All companies"\}<\/span>/.test(gmS) && /<WarmHome\s+onEvery=\{\(\) => setView\("all"\)\}/.test(w));
  check("the locked companies a way in waits at are all listed in place, never cut at five", /const shownCos = allShown \? cos : cos\.slice\(0, 5\);/.test(w) && /`Show all \$\{cos\.length\.toLocaleString\("en-US"\)\}`/.test(w));
  check("and the plan shows beside them", /<span className="wp-plan3" data-plan-state>/.test(w));
  check("the picker lists every company with a warm path, never the first 40", !/rows\.slice\(0, 40\)/.test(w) && /\{rows\.map\(\(r\) => \{/.test(w));
  check("Warm Paths reads its list again when the member comes back to the tab", /addEventListener\("visibilitychange", back\)/.test(w) && /void loadWarm\(true\);\s*void loadKnown\(true\);/.test(w));
  check("and when a file is imported or removed here", /if \(pathsV !== firstV\.current\) void loadWarm\(true\);/.test(w));
  const all = read("app/post/network/WarmPaths.tsx");
  check("Every way in reads again when the member comes back", /addEventListener\("visibilitychange", back\)/.test(all) && /void w\.reload\(\);/.test(all));
}

/* ---------- 3. Every way in: Open free, the plan beside it, no overflow ---------- */
{
  const D = await import("../app/post/display");
  const base = { credits: 7, freeCompany: false, unlocksLeft: 25 } as const;
  eq("trial with opens left", D.planStateWords({ ...base, proOpens: { left: 38, of: 40 } }), "Trial: 38 opens left today");
  eq("trial with one open left", D.planStateWords({ ...base, proOpens: { left: 1, of: 40 } }), "Trial: 1 open left today");
  eq("trial used up today", D.planStateWords({ ...base, proOpens: { left: 0, of: 40 } }), "Trial: today's 40 opens are used. More open tomorrow.");
  eq("Pro", D.planStateWords({ ...base, openAll: true }), "Pro: every company is open");
  eq("Free with credits", D.planStateWords(base), "Free plan: a company opens for 3 credits. You have 7 credits.");
  eq("Free with the free company of the day", D.planStateWords({ ...base, freeCompany: true }), "Free plan: 1 company opens free today. You have 7 credits.");
  eq("the short open button", D.OPEN_FREE_SHORT, "Open free");
  const un = read("app/post/company/sections/Unlock.tsx");
  check("the short button says Open free in the trial", /short && ui\.me\.proOpens \? OPEN_FREE_SHORT : unlockFreeWords\(ui\.me\)/.test(un));
  const all = read("app/post/network/WarmPaths.tsx");
  check("Every way in's side panel uses the short button and shows the plan", /<UnlockCompany id=\{r\.id\} rate=\{false\} roles=\{r\.hiringNow\} short \/>/.test(all) && /planStateWords\(ui\.me\)/.test(all));
  check("and the plan shows in the bar while any company there is locked", /planStateWords\(c\.me\)/.test(all));
  const css = read("app/post/network/warm.css");
  check("the side panel's buttons wrap inside it", /\.wp-aside \.btn,\s*\.wp-aside button \{[^}]*white-space: normal;[^}]*overflow-wrap: anywhere;/.test(css));
}

/* ---------- 4. who to write to follows the member's function ---------- */
{
  const DT = await import("../lib/decidesTitle");
  type P = { name: string; title: string };
  const intuitLike: P[] = [
    { name: "Ceri Tolland", title: "Chief Technology Officer" },
    { name: "Ezra Vantly", title: "Chief Executive Officer" },
    { name: "Mara Quell", title: "Chief Marketing Officer" },
    { name: "Rob Senn", title: "Chief Revenue Officer" },
    { name: "Fen Okoro", title: "Chief Financial Officer" },
  ];
  const pick = (list: P[], fn: string | null, size: string | null) => DT.pickDecider(list, (x) => x.title, fn, size)?.name ?? null;
  eq("Marketing at 1,000+: the CMO, never the CTO", pick(intuitLike, "Marketing", "10,001+"), "Mara Quell");
  eq("Marketing with no CMO: a VP of Marketing", pick([intuitLike[0], intuitLike[1], { name: "Val Prent", title: "VP Marketing" }, intuitLike[3]], "Marketing", "1,001-5,000"), "Val Prent");
  eq("Marketing with no marketing leader: the Chief Commercial Officer", pick([intuitLike[0], { name: "Cora Mell", title: "Chief Commercial Officer" }, intuitLike[1]], "Marketing", "1,001-5,000"), "Cora Mell");
  eq("Marketing with only a CRO: the CRO", pick([intuitLike[0], intuitLike[1], intuitLike[3]], "Marketing", "1,001-5,000"), "Rob Senn");
  eq("Marketing at a large company with only the CEO and the CTO: nobody named, never the CTO", pick([intuitLike[0], intuitLike[1]], "Marketing", "1,001-5,000"), null);
  eq("Marketing, size not on file, only the CEO and the CTO: the CEO", pick([intuitLike[0], intuitLike[1]], "Marketing", null), "Ezra Vantly");
  eq("Marketing at a small company with only the CEO and the CTO: the CEO", pick([intuitLike[0], intuitLike[1]], "Marketing", "11-50"), "Ezra Vantly");
  eq("Marketing with only the CTO on file: nobody named (whoever decides)", pick([intuitLike[0]], "Marketing", "1,001-5,000"), null);
  eq("Marketing at a small company: the CEO first (they hire the fractional), as the company page says", pick([intuitLike[1], { name: "Val Prent", title: "VP Marketing" }], "Marketing", "11-50"), "Ezra Vantly");
  eq("Marketing at a small company with no CEO on file: the head of Marketing", pick([intuitLike[0], { name: "Val Prent", title: "VP Marketing" }], "Marketing", "11-50"), "Val Prent");
  eq("Marketing at a mid-size company: the head of Marketing before the CEO", pick([intuitLike[1], { name: "Val Prent", title: "VP Marketing" }], "Marketing", "51-200"), "Val Prent");
  eq("Sales: the CRO", pick(intuitLike, "Sales", "10,001+"), "Rob Senn");
  eq("Sales with no CRO: the VP of Sales", pick([intuitLike[2], { name: "Sid Harl", title: "VP of Sales" }, intuitLike[1]], "Sales", "201-500"), "Sid Harl");
  eq("Finance: the CFO", pick(intuitLike, "Finance", "10,001+"), "Fen Okoro");
  eq("Technology: the CTO", pick(intuitLike, "Technology", "10,001+"), "Ceri Tolland");
  eq("no function: the caller's order holds", pick(intuitLike, null, "10,001+"), "Ceri Tolland");
  eq("a fractional on file is never first", pick([{ name: "Ivo Lark", title: "Fractional CMO" }, intuitLike[2]], "Marketing", "51-200"), "Mara Quell");
  check("small company: 11-50 is small, 1,000+ and 51-200 are not", DT.smallCompany("11-50") && DT.smallCompany("1–10") && !DT.smallCompany("51-200") && !DT.smallCompany("1,000+") && !DT.smallCompany(null));
  check("an enterprise: 1,000+ and 1,001-5,000 are, 51-200, 11-50 and no size are not", DT.largeCompany("1,000+") && DT.largeCompany("1,001-5,000") && !DT.largeCompany("51-200") && !DT.largeCompany("11-50") && !DT.largeCompany(null));
  eq("a mid-size company with only the CEO and the CTO: the CEO", pick([intuitLike[0], intuitLike[1]], "Marketing", "51-200"), "Ezra Vantly");
  eq(
    "someone on file under a seat in the member's own function decides, whatever their title (a CFO the Sales seat reported to)",
    DT.pickDecider([intuitLike[1], { name: "Rina Vale", title: "CFO", own: true }], (x: P & { own?: boolean }) => x.title, "Sales", "201-500", (x) => !!x.own)?.name,
    "Rina Vale",
  );
  check("Marketing's head by title takes a Chief Commercial Officer and a CRO", DT.decidesByTitle("Chief Commercial Officer", "Marketing") && DT.decidesByTitle("CRO", "Marketing") && !DT.decidesByTitle("CTO", "Marketing"));
  const ways = read("lib/paths/ways.ts");
  check("Warm Paths' routes pick who decides by the member's function and the company's size", /pickDecider\(ranked, \(x\) => titleOf\(x\.l\.id\), cx\.fn, co \? \(T\.live\(co, cx\.s, "employees"\) \?\? null\) : null, \(x\) => ownSeat\(x\.l\)\)/.test(ways));
  const co = read("app/post/ui3/coIntel.ts");
  check("the company page's hiring manager uses the same ranked heads", /const head = headOf\(leaders, fn\);/.test(co) && /FN_HEADS\[fn\]/.test(co));
  check("and never falls back to the head of another function on file", /const stand = \(x: CoPerson\) => deciderRank\(recTitle\(x\) \|\| null, fn, small, largeCompany\(size\), size\);\s+const fits = \(x: CoPerson\) => stand\(x\) !== null;/.test(co));
}

/* ---------- 5. My Network's counts ---------- */
{
  const src = read("app/post/ui3/Network.tsx");
  const GA = await import("../app/post/network/googleAdded");
  const fnOf = (name: string) => {
    const at = src.indexOf(`export function ${name}(`);
    const end = src.indexOf("\n}\n", at);
    return src.slice(at, end + 2);
  };
  // The two helpers are pure: run them from the source, without the page's imports.
  const strip = (code: string) => code.replace(/^export /, "").replace(/\((\w+): number, (\w+): (number|string \| null)\): string/, "($1, $2)");
  // The summary is the shared counts' sentence (network/googleAdded.ts knownWords), the same on Home, Settings and Warm Paths.
  const netSummary = (p: number, c: number) => GA.knownWords({ people: p, companies: c, fit: null });
  const oppLine = new Function(`${strip(fnOf("oppLine"))}; return oppLine;`)() as (n: number, fn: string | null) => string;
  check("My Network's summary reads the shared counts", /netSummaryOf\(people, cos\.length, googleAdded\(net\), k\.known\?\.count \?\? null\)/.test(src) && /knownWords\(/.test(src));
  eq("the summary names each count", netSummary(50, 17), "50 people you know at 17 companies on Merlin.");
  eq("one of each", netSummary(1, 1), "1 person you know at 1 company on Merlin.");
  eq("nobody at a company on Merlin", netSummary(3, 0), "3 people you know. None of them is at a company on Merlin yet.");
  eq(
    "zero opportunities says what would change it",
    oppLine(0, "Marketing"),
    "No opportunities yet: none of your contacts and connections is at a company hiring in Marketing now or showing demand. One shows here when a company they work at posts a fractional role or starts to show demand.",
  );
  eq("some opportunities", oppLine(2, null), "2 contacts and connections are at a company hiring now or showing demand.");
  check("the tabs are named exactly", /\["all", "Contacts and connections", knownCount\(k\.known\) \?\? people\.length\]/.test(src) && /\["cos", "Companies on Merlin", cos\.length\]/.test(src));
  check("the page opens on the first list with something in it", /const tab: Tab = tabSet \?\? \(oppN \? "opps" : people\.length \? "all" : "cos"\);/.test(src));
  check("company logos come from the app's one logo (CoLogo)", (src.match(/<CoLogo /g) ?? []).length >= 3);
}

/* ---------- 6. names read from a page ---------- */
{
  const L = await import("../lib/leaders/extract");
  eq("a trailing apostrophe goes", L.tidyName("Tosh' Kumar"), "Tosh Kumar");
  eq("quotes around a nickname go", L.tidyName("‘Tosh’ Kumar"), "Tosh Kumar");
  eq("a possessive on the last word goes", L.tidyName("Jane Doe's"), "Jane Doe");
  eq("a plural possessive goes", L.tidyName("Ana Jones'"), "Ana Jones");
  eq("an apostrophe inside a name stays", L.tidyName("Sean O'Brien"), "Sean O'Brien");
  eq("kept as tidied", L.keptName("Tosh' Kumar"), "Tosh Kumar");
  eq("a one-word fragment is refused", L.keptName("Tosh'"), undefined);
  eq("an initial for a first name is refused", L.keptName("T. Kumar"), undefined);
  eq("an initial for a last name is refused", L.keptName("Tosh K."), undefined);
  check("a middle initial is fine", L.keptName("Jane Q. Doe") === "Jane Q. Doe");
  check("still a name: Ludwig van Beethoven", L.looksLikeName("Ludwig van Beethoven"));
  const TF = await import("../lib/tableFields");
  check("a stored name never ends in a quote", !TF.PERSON_NAME_RE.test("Tosh' Kumar") && !TF.PERSON_NAME_RE.test("Jane Doe'") && TF.PERSON_NAME_RE.test("Sean O'Brien") && TF.PERSON_NAME_RE.test("J. R. Smith"));
  const PT = await import("../lib/partners");
  eq("a greeting never keeps a stray quote", PT.firstOf("Tosh' Kumar"), "Tosh");
  eq("nor an opening one", PT.firstOf("‘Tosh’"), "Tosh");
  const PI = await import("../lib/paths/index");
  eq("a name that isn't whole still shows without its quote", PI.shownName("Tosh'"), "Tosh");
}

console.log(`netw-beta: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
