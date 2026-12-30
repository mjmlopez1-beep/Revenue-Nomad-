/**
 * Fresh-eyes fixes, truth and consistency (docs/fresh-eyes.md, the first run's findings): screens that disagreed with
 * each other or with what is true.
 *
 *   1. google-what-changed-1  what Google added is counted one way (app/post/network/googleAdded.ts) and said in the
 *                             same words on Home, Settings › Connections, Warm Paths and My Network
 *   2. google-what-changed-2  Google is "your Google contacts and calendar", never "mail"
 *   3. new-cmo-warm-intro-3   a locked email reads "Jules's email: 3 credits to see it." on the way in and in the note
 *   4. trial-decider-email-1  the trial's open toast says emails and phone numbers still cost 3 credits each
 *   5. new-cmo-warm-intro-4   a locked company whose name shows never says its name is locked
 *   6. cross-brand            facts come "From Merlin's own research"; set-up names the fractional directory profile
 *   7. new-cmo-warm-intro-7   inside the trial no other plan is named, and nothing says "everything" while emails cost
 *   8. the smaller ones       See email on the spend button, "headquarters" in the fix question, "It fits" at 2 of 2,
 *                             the fix chip on a derived row, one fit count on Companies, the facts you added,
 *                             the join page's promise
 *
 * Pure and source checks: npx tsx scripts/test-fresh-a.mts
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { transformSync } from "esbuild";
import { CONTACT_SAY } from "../lib/priceWords";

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
/** A pure arrow function exported from a source file, run without the file's imports. */
const fnFrom = (file: string, name: string, uses: Record<string, unknown> = {}) => {
  const src = read(file);
  const at = src.indexOf(`export const ${name} = `);
  if (at < 0) throw new Error(`${name} not in ${file}`);
  const end = src.indexOf(";\n", at);
  const js = transformSync(src.slice(at + "export ".length, end + 1), { loader: "ts" }).code;
  return new Function(...Object.keys(uses), `${js} return ${name};`)(...Object.values(uses));
};

/* ---------- 1 and 2. what Google added, one count, one sentence ---------- */
{
  const GA = await import("../app/post/network/googleAdded");
  const person = (k: string, hidden = false) => ({ key: k, hidden });
  const co = (id: string, n: number, fit: boolean | null, extra: Record<string, unknown> = {}) => ({ id, people: Array.from({ length: n }, (_, i) => person(`${id}${i}`)), more: 0, set: null, fit, ...extra });
  // 8 people at 8 companies, 2 that fit; one company set aside and one hidden person are never counted.
  const view = {
    google: { status: "ok" },
    companies: [
      co("a", 1, true),
      co("b", 1, true),
      ...["c", "d", "e", "f", "g"].map((id) => co(id, 1, false)),
      co("h", 2, false, { people: [person("h0"), person("h1", true)] }),
      co("x", 3, true, { set: { why: "vendor" } }),
    ],
  } as unknown as Parameters<typeof GA.googleAdded>[0];
  const n = GA.googleAdded(view)!;
  eq("Google's counts: people, companies, and those that fit, set-aside and hidden left out", n, { people: 8, companies: 8, fit: 2 });
  eq("the one sentence", GA.googleAddedWords(n), "Google added 8 people you know at 8 companies on Merlin. 2 of those companies fit you.");
  eq("no ideal client: nothing said about fit", GA.knownWords({ people: 3, companies: 2, fit: null }), "3 people you know at 2 companies on Merlin.");
  eq("none fits", GA.knownWords({ people: 3, companies: 2, fit: 0 }), "3 people you know at 2 companies on Merlin. None of those companies fits your ideal client yet.");
  eq("one fits", GA.knownWords({ people: 3, companies: 2, fit: 1 }), "3 people you know at 2 companies on Merlin. 1 of those companies fits you.");
  eq("nobody found", GA.googleAddedWords({ people: 0, companies: 0, fit: null }), "Nobody in your Google contacts or calendar is at a company on Merlin yet.");
  check("without Google connected there is nothing to count", GA.googleAdded({ google: null, companies: [] } as never) === null);

  // Home: the network step's result is that same sentence, never a second count of warm paths.
  const J = await import("../app/post/journey");
  const me = { started: { note: false, network: true, google: true }, added: 0 } as unknown as Parameters<typeof J.journeySteps>[0];
  const net = J.journeySteps(me, new Set(), { net: { google: n, warm: 8 } }).steps.find((x) => x.key === "network");
  eq("Home says what Google added in the shared words", net?.result, GA.googleAddedWords(n));
  check("Home never says the warm-path count beside it", !/warm path/.test(net?.result ?? ""), net?.result);
  const wait = J.journeySteps(me, new Set(), { net: { google: null, warm: 8 } }).steps.find((x) => x.key === "network");
  check("Google in, counts not read yet: no other count stands in", !/8 warm paths/.test(wait?.result ?? ""), wait?.result);
  const tp = read("app/post/TradingPost.tsx");
  check("Home reads the counts from googleAdded", /google: googleAdded\(network\)/.test(tp) && !/googlePeople/.test(tp));

  // Warm Paths: with Google the only source, its line is the same sentence.
  const M = await import("../app/post/ui3/importModel");
  const w = M.warmSourceLine({ google: true, linkedin: null, csv: null }, { fit: 2, google: n, knownCos: 8 }).line;
  check("Warm Paths leads with what Google added", w.startsWith(GA.googleAddedWords(n)), w);
  check("Warm Paths asks for the other sources", /Add your LinkedIn file and add a contacts file for more\./.test(w), w);
  const both = M.warmSourceLine({ google: true, linkedin: 5, csv: null }, { fit: 3, google: n }).line;
  check("with a file too, the paths come from your Google contacts and calendar, never mail", /from your Google contacts and calendar and your LinkedIn file/.test(both) && !/mail/i.test(both), both);
  // My Network is part of Warm Paths (owner, 2026-12-11): its People you know summary passes Google's counts.
  check("Warm Paths passes Google's counts", /netSummaryOf\(people, cos\.length, googleAdded\(net\)/.test(read("app/post/ui3/Network.tsx")));

  // Settings › Connections: the same counts, no warm-path row that disagrees.
  const conn = read("app/post/settings/Connections.tsx");
  check("Settings shows the shared sentence and counts", /googleAddedWords\(added\)/.test(conn) && /\["People you know", \(added\?\.people/.test(conn) && /\["At companies on Merlin", \(added\?\.companies/.test(conn) && /\["That fit you", added\.fit/.test(conn));
  check("Settings no longer counts warm paths beside them", !/\["Warm paths", \(v\.warm/.test(conn) && !/Companies you know people at/.test(conn));

  // My Network: the same sentence; with Google the only source, Google's counts.
  const nw = read("app/post/ui3/Network.tsx");
  check("My Network's summary is the shared sentence", /netSummaryOf\(people, cos\.length, googleAdded\(net\)(, k\.known\?\.count \?\? null)?\)/.test(nw) && (/knownWords\(googleOnly \? google! :/.test(nw) || (/if \(googleOnly\) return knownWords\(google!\);/.test(nw) && /return knownWords\(\{ people: people\.length, companies: cos, fit: null \}\);/.test(nw))));
  check("My Network's filter is Contacts and calendar", /l: GOOGLE_FILTER/.test(nw) && GA.GOOGLE_FILTER === "Contacts and calendar" && !/"Mail and calendar"/.test(nw));
  for (const f of ["app/post/ui3/Warm.tsx", "app/post/ui3/Network.tsx", "app/post/ui3/Company.tsx", "app/post/ui3/importModel.ts"]) {
    const code = read(f).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
    check(`${f}: no "mail and calendar" for what Google gives`, !/Google mail|[Mm]ail and calendar/.test(code));
  }
}

/* ---------- 3. a locked email, one line ---------- */
{
  const lockedEmailWords = ((f: string | null) => fnFrom("app/post/NoEmail.tsx", "lockedEmailWords", { CONTACT_SAY })(f)) as (f: string | null) => string;
  eq("the line", lockedEmailWords("Jules"), "Jules's email: 3 credits to see it.");
  eq("no first name", lockedEmailWords(null), "Their email: 3 credits to see it.");
  const ne = read("app/post/NoEmail.tsx");
  check("the note's no-email line says it when the email is locked", /\{locked \? heldEmailWords\(first\) : noEmailWords\(first\)\}/.test(ne) && /<ContactUnlock id=\{personId\} field="email"/.test(ne));
  check("the note's To says it", /\$\{lockedEmailWords\(first\)\} Or copy the note\./.test(read("app/post/MoveNote.tsx")) && !/is on Merlin: unlock it for 1 credit/.test(read("app/post/MoveNote.tsx")));
  const wi = read("app/post/company/sections/WayIn.tsx");
  check("the company's way in says it", /Their email is on Merlin\. The note is ready either way\./.test(wi) && !/Their email is on file/.test(wi));
}

/* ---------- 4 and 7. the trial says what it gives ---------- */
{
  const T = await import("../lib/table");
  const line = T.proOpenLine(39);
  eq("the trial's toast line", line, "Free in your trial. Emails and phone numbers are 3 credits each, where one is on file. 39 of today's 40 companies left.");
  check("the last one says so too", /Emails and phone numbers are 3 credits each, where one is on file\. That was the last of today's 40/.test(T.proOpenLine(0)));
  const tbl = read("lib/table.ts");
  check("the open toast never says everything is open", /message = only \? `Opened \$\{named\}\. \$\{line\}`/.test(tbl) && !/opened with everything on \$\{trialCos/.test(tbl) && !/`Opened \$\{named\} with everything/.test(tbl));
  const F = await import("../lib/tableFields");
  check("the trial's rule names what costs a credit, not everything", F.TRIAL_RULE === "Your trial opens up to 40 companies a day, free. Only emails and phone numbers cost credits, where one is on file." && !/everything/.test(F.TRIAL_RULE));
  eq("the trial in set-up, without a plan's name", F.trialWords(14), "Your 14-day trial");
  const auto = read("app/onboard/AutoSetup.tsx");
  check("set-up's Your setup: no Close trial", /\{trialWords\((?:plan\?\.founding \? FOUNDING_TRIAL_DAYS : )?TRIAL_DAYS\)\} starts (?:\{me\.firstday \? "when you finish set-up" : )?"?when you confirm"?\}?, no card\. \{TRIAL_RULE\}/.test(auto) && !/TRIAL_LABEL/.test(auto));
  const gate = read("app/post/company/CompanyPage.tsx");
  check("the company gate in the trial names no other plan", /<strong>Free in your trial\.<\/strong> Your \{plural\(ui\.me\.credits/.test(gate) && !/Free in your trial,<\/strong> with everything on it/.test(gate) && !/as they are\. Pro opens everything\./.test(gate));
  check("set-up's why-locked line in the trial names no other plan", !/each with everything on it\. Pro opens everything/.test(read("app/onboard/AutoSetup.tsx") + read("app/onboard/AskApp.tsx")));
}

/* ---------- 5. a named locked company ---------- */
{
  const lockedLine = fnFrom("app/post/ui3/model.ts", "lockedLine") as (named: boolean) => string;
  check("named: the name is not said to be locked", !/name/i.test(lockedLine(true).replace("company", "")) && /Its website, people and seats open with it\./.test(lockedLine(true)), lockedLine(true));
  check("unnamed: its name opens with it", /Its name, website and people open with it\./.test(lockedLine(false)));
  // Owner 2026-12-14: the company page's head has no explanatory line under a locked company's facts: its Unlock button says it.
  check("the company view no longer draws it under the head", !/lockedLine/.test(read("app/post/ui3/Company.tsx")));
}

/* ---------- 6. one brand ---------- */
{
  const F = await import("../lib/tableFields");
  eq("seat scan and Clay rows read as Merlin's own research", [F.SOURCE_LABEL["Seat scan"], F.SOURCE_LABEL.Clay], ["Merlin's own research", "Merlin's own research"]);
  check("a fact from the records", /records: "From Merlin's own research"/.test(read("app/post/ui.tsx")) && /"From Merlin's own research\."/.test(read("app/ui/shared.tsx")));
  const facts = read("app/post/company/sections/Facts.tsx");
  check("the fact sheet names one source", (facts.match(/"From Merlin's own research"/g) ?? []).length === 2 && !/Revenue Nomad/.test(facts));
  check("the record's last line", /"Seat scan": "Merlin's own research"/.test(read("app/post/company/sections/env.tsx")));
  check("Your seats keeps Merlin's capital", /\.toLowerCase\(\)\.replace\(\/\^merlin\/, "Merlin"\)/.test(read("app/post/seatsPage/SeatsData.tsx")));
  const auto = read("app/onboard/AutoSetup.tsx").replace(/\/\*[\s\S]*?\*\//g, "");
  check("set-up: your Revenue Nomad profile, by the name members know, and never \"directory profile\" or \"engagements\"", /Use your Revenue Nomad profile/.test(auto) && /Your Revenue Nomad profile link/.test(auto) && !/directory profile|engagements it has/.test(auto));
  for (const f of ["app/onboard/setupModel.ts", "app/post/Seats.tsx", "app/post/Fractionals.tsx", "app/post/fractionals/FractionalsPage.tsx"])
    check(`${f}: no second brand`, !/Revenue Nomad/.test(read(f).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")));
}

/* ---------- 8. the smaller ones ---------- */
{
  const spendGo = fnFrom("app/post/ui.tsx", "spendGo") as (what: string, fb: string) => string;
  eq("the spend button for an email", spendGo("their email", "Open"), "Unlock email");
  eq("for a phone", spendGo("their phone number", "Open"), "Unlock phone");
  eq("anything else keeps the page's word", spendGo("the seat's rate", "Open"), "Open");
  // A company's dialog says "Open", the one verb for a company (messaging audit 2026-12-06, item 5); the rest use spendGo.
  // Gate audit: a company's button says the row's words, "Open for 2 credits"; the rest use spendGo.
  check("the spend dialog uses it", /\{x\.go \?\? spendGo\(x\.what, say\("Unlock"\)\)\}/.test(read("app/post/ui.tsx")) && /Open for <span className="num">\{plural\(x\.cost, "credit"\)\}<\/span>/.test(read("app/post/ui.tsx")));

  const factWord = fnFrom("app/post/company/sections/Facts.tsx", "factWord") as (l: string) => string;
  eq("the fix question says headquarters", `What's the right ${factWord("HQ")}?`, "What's the right headquarters?");
  eq("other facts in lower case", factWord("Industry"), "industry");
  check("the HQ example no longer looks like a value", /placeholder: "City and state, like Denver, CO"/.test(read("lib/tableFields.ts")));

  const fitSentence = fnFrom("app/post/ui3/model.ts", "fitSentence") as (f: { band: string; of: number; n?: number }) => string;
  eq("2 of 2 is a fit, never mostly", fitSentence({ band: "Good opportunity", of: 2, n: 2 }), "It fits your ideal client.");
  eq("1 of 2 still mostly", fitSentence({ band: "Good opportunity", of: 2, n: 1 }), "It mostly fits your ideal client.");

  const fixChip = fnFrom("app/post/ui3/FactTap.tsx", "fixChip") as (c: unknown, of?: string) => string | null;
  const fixed = { s: "value", v: "United States", fix: { mine: true, v: "Boston, MA" } };
  eq("a fix to the headquarters, on the Country row, names the headquarters", fixChip(fixed, "headquarters"), "Your headquarters fix, waiting");
  eq("on the fact itself, as before", fixChip(fixed), "Your fix, waiting");
  check("the headquarters is its own fact on the page, with its own fix", /k === "hq" \? "Headquarters"/.test(read("app/post/ui3/company/Cards.tsx")) && /<FactTap companyId=\{i\.c\.id\} field=\{k\}/.test(read("app/post/ui3/company/Cards.tsx")));

  const tg = read("app/post/ui3/Targets.tsx");
  check("Companies counts fit one way: the chip is the headline's fit", /\{ k: "fit", l: "Matches most of your ideal client", ic: "diamond", f: \(r\) => isGoodFit\(r\.fit\) \}/.test(tg) && !/High fit/.test(tg));
  // fix3 #5: set-up said 78 fit, Targets' tile 2,445 "match most" and its chip "Fits your ideal client (1)": three numbers, two
  // definitions, one wording. The wide count is named for what it is everywhere, and the strict one is said beside it.
  {
    const TM = await import("../app/post/ui3/targetsModel");
    eq("never \"of all N companies\": a member never learns how many companies Merlin holds (owner decision 2026-12-13)", TM.idealTileWords(56, 16), "56 companies match most of your ideal client, from the facts on file. 16 fit every part.");
    eq("the tile names both counts, each for what it is", TM.idealTileWords(2445, 78), "2,445 companies match most of your ideal client, from the facts on file. 78 fit every part.");
    eq("one, and none", [TM.idealTileWords(1, 1), TM.idealTileWords(3, 0), TM.idealTileWords(3, null)], ["1 company matches most of your ideal client, from the facts on file. 1 fits every part.", "3 companies match most of your ideal client, from the facts on file. None fits every part.", "3 companies match most of your ideal client, from the facts on file."]);
    const tmSrc = read("app/post/ui3/targetsModel.ts");
    check("the strict count is the one function set-up, Home and Find count fit with (icpFitCount, fitsIcp)", /fit: icpFitCount\(l\.all\.filter\(\(r\) => isGoodFit\(r\.fit\) && !r\.own\)\.map\(\(r\) => r\.i\), me\.icp\)/.test(tmSrc) && /idealTileWords\(ideal\.length, counts\?\.fit \?\? null\)/.test(tg) && !/Fits your ideal client/.test(tg));
  }
  // fix3 #10: the past client's main button said "Reconnect"; the summary tiles' "Write to Dana" and "Connect your network" were text.
  {
    const co = read("app/post/ui3/Company.tsx");
    const M3 = await import("../app/post/ui3/model");
    check("the main button says what it does", M3.RECONNECT_SAY === "Write a note" && /button: nextStep\.label/.test(read("app/post/ui3/company/pageModel.ts")) && !/"Reconnect"/.test(co));
    check("the way in is one button, the page's own", /act: "way", button: nextStep\.label/.test(read("app/post/ui3/company/pageModel.ts")) && !/data-way-go/.test(co));
    check("with nobody known there, Connect your network is the real button (the picker opens here)", /knowsNobody \? <ConnectContacts className="cop-link" \/>/.test(read("app/post/ui3/company/People.tsx")));
  }

  const J = await import("../app/post/journey");
  const me = { started: { note: false, network: false }, added: 3 } as unknown as Parameters<typeof J.journeySteps>[0];
  const r = (J.journeySteps(me).extras ?? []).find((x) => x.key === "enrich")?.result ?? "";
  check("the facts step names the set-up's facts", /^You added 3 facts, your set-up included\./.test(r), r);

  const JF = await import("../app/landing/JoinForm");
  eq("the join page promises what happens next", JF.LAND_LINE, "New to Merlin? Set-up takes about a minute.");
}

console.log(`${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
