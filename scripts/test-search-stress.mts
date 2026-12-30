/**
 * The top bar's search under stress (search/GlobalSearch.tsx, searchModel.ts, model.ts searchWords,
 * the exact lookup GET /api/table?find=). Written from the release QA pass of 2026-12-05.
 *
 *   npx tsx scripts/test-search-stress.mts                       in process only
 *   BASE=http://127.0.0.1:5600 npx tsx scripts/test-search-stress.mts
 *                                                                also against a local test server
 *                                                                started on a made-up seed
 *                                                                (scripts/make-test-seed.mjs)
 *
 * Exits 1 on a FAIL. A KNOWN line is a gap the QA pass found that is not fixed yet: it never fails
 * the run, and it turns into "ok (fixed)" by itself the day the behaviour is right, so the check
 * can then move to a plain check. Every gap of the 2026-12-05 pass is fixed now (2026-12-06) and checked plainly.
 *
 * In process:
 *   1. A website in every form reads as one word: bare, www., https://, trailing slash, uppercase, a path, a query.
 *   2. Only spaces, one letter, regex and injection-looking text never throw.
 *   3. The fixes: a LinkedIn company link, letters with accents, a typo, pages and actions, the lookup's
 *      limits said in the box, typing that spends no lookups, the trial's names, the phone's layer, ranking, states.
 *   4. The box: a combobox with a label, Up/Down/Enter/Escape, a debounce, the add offer truncated, a live region.
 * With BASE (the made-up seed's members, tok-ci-qaNN-...):
 *   5. Matching on the real view: name, part of a name, website forms, title, function, industry, HQ.
 *   6. Privacy on Free: no locked company named or its website sent, no email or phone value sent.
 *   7. The exact lookup: every form of a website, a part of a name finds nothing, junk is refused politely.
 *   8. Load: 20 members x 25 table loads in parallel, no error, p90 under 1.5 s.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

let passed = 0;
let failed = 0;
let known = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${!ok && detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 400)}` : ""}`);
};
/** A gap found in QA and not fixed yet: reported, never failing. */
const gap = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) {
    passed++;
    console.log(`  ok   (fixed) ${name}`);
    return;
  }
  known++;
  console.log(`  KNOWN ${name}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 300)}` : ""}`);
};
const read = (f: string) => readFileSync(path.join(import.meta.dirname, "..", f), "utf8");

const M = await import("../app/post/model.ts");
const SM = await import("../app/post/search/searchModel.ts");
const TF = await import("../lib/tableFields.ts");
const shown = M.shown as (c: unknown) => string | null;

/* ---------- 1. websites in every form ---------- */
console.log("\n1. A website in every form reads as the same word");
{
  const forms = ["salesfield.example", "www.salesfield.example", "https://www.salesfield.example", "https://www.salesfield.example/", "http://salesfield.example/pricing?x=1", "SALESFIELD.EXAMPLE", "  https://WWW.Salesfield.example/About  ", "salesfield.example/"];
  for (const f of forms) check(`"${f}" -> salesfield.example`, JSON.stringify(M.searchWords(f)) === '["salesfield.example"]', M.searchWords(f));
  check("the lookup compares the same forms as one site", new Set(forms.map((f) => TF.siteKey(f))).size === 1, forms.map((f) => TF.siteKey(f)));
  check("two LinkedIn companies are two sites for the lookup", TF.siteKey("https://www.linkedin.com/company/a-co") !== TF.siteKey("linkedin.com/company/b-co"));
}

/* ---------- 2. junk never throws ---------- */
console.log("\n2. Junk and edge input");
{
  const junk = ["", "   ", "a", "%", "\\", ".*(", "[", "(?<x", "' OR 1=1 --", "<script>alert(1)</script>", "😀", "שלום", "a".repeat(5000), "\u0000", "%%%", "$(rm -rf)"];
  let threw: unknown = null;
  for (const j of junk) {
    try {
      M.searchWords(j);
      TF.siteKey(j);
      M.searchTest(j);
    } catch (e) {
      threw = { j: j.slice(0, 20), e: String(e) };
    }
  }
  check("no input throws in searchWords, siteKey or searchTest", threw === null, threw);
  check("only spaces is no search at all", M.searchWords("   ").length === 0 && M.searchTest("   ") === null);
}

/* ---------- 3. the fixes (gaps of the 2026-12-05 pass) ---------- */
console.log("\n3. Fixed gaps from the QA pass");
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
{
  const li = M.searchWords("https://www.linkedin.com/company/salesfield-qast");
  check("a LinkedIn company link keeps the company (not just linkedin.com)", JSON.stringify(li) === '["linkedin.com/company/salesfield-qast"]', li);
  check("every form of a LinkedIn company link is one key", new Set(["https://www.linkedin.com/company/Salesfield-Qast/about/?trk=x", "linkedin.com/company/salesfield-qast", "uk.linkedin.com/company/salesfield-qast/"].map((f) => TF.siteKey(f))).size === 1);
  check("linkedin.com alone is no company's website", TF.siteKey("linkedin.com") === null && TF.siteKey("https://www.linkedin.com/") === null);
  const hay = "zoë ångström-qast josé núñez qast café lumière";
  const folded = M.fold(hay);
  for (const q of ["Jose Nunez", "zoe", "angstrom", "José Núñez", "Ångström"]) {
    const t = M.searchWords(q);
    check(`letters with accents fold on both sides ("${q}")`, t.every((w) => folded.includes(w)), t);
  }
  check("a typo of one letter or a swap counts as near (salesfroce, salesfeild)", M.oneEdit("salesfroce", "salesforce") && M.oneEdit("salesfeild", "salesfield") && !M.oneEdit("salesfx", "salesforce"));

  // A made-up table: what the box matches and in what order.
  const v = (x: string) => ({ s: "value", v: x });
  const co = (id: string, name: string, site: string, extra: Record<string, unknown> = {}) => ({
    id, name, iconDomain: null, people: [], engagements: [], friendly: { functions: [], score: 0 },
    cells: { website: v(site), industry: v("SaaS"), hq: v("Austin, TX"), linkedin: v(`https://www.linkedin.com/company/${id}`) }, ...extra,
  });
  const recs = [
    co("salesfield-qast", "Salesfield Qast", "salesfield.example"),
    co("zoe-qast", "Zoë Ångström Qast", "zoe-qast.example"),
    co("qast5", "Saltmarsh Health Qast5", "qast5.example"),
    co("qast54", "Brine Works Qast54", "qast54.example"),
    co("hidden-trial", "Locked company", "", { hidden: true, shownName: "Trialname Widgets Qast", cells: { industry: v("SaaS"), hq: v("TX") } }),
    co("hidden-free", "Locked company", "", { hidden: true, cells: { industry: v("SaaS"), hq: v("TX") } }),
  ];
  const infos = M.deriveAll(recs as never);
  const me = { icp: null } as never;
  const names = (q: string) => SM.searchAll(infos, q, me).companies.map((r) => SM.companyLabel(r.i));
  check("a LinkedIn link finds that company and only it", JSON.stringify(names("https://www.linkedin.com/company/salesfield-qast/")) === '["Salesfield Qast"]', names("https://www.linkedin.com/company/salesfield-qast/"));
  check("a typo finds the company (salesfeild)", names("salesfeild")[0] === "Salesfield Qast", names("salesfeild"));
  check("Zoe and Angstrom find Zoë Ångström", names("zoe")[0] === "Zoë Ångström Qast" && names("angstrom")[0] === "Zoë Ångström Qast");
  check("the exact word ranks first (qast5 before Qast54)", names("qast5")[0] === "Saltmarsh Health Qast5", names("qast5"));
  check("a state by name finds its companies (Texas finds TX)", names("Texas").length === recs.length, names("Texas"));
  check("the trial's named company is found and labelled by the name it shows", names("trialname")[0] === "Trialname Widgets Qast", names("trialname"));
  check("a locked company with no name shown is described, never named", names("saas").includes("A locked SaaS company") && !names("saas").includes("Locked company"), names("saas"));
  check("its exact name, then the start of its name, then a word of it, then a typo, and the middle of a word last", (() => {
    const r = SM.searchAll(infos, "Salesfield Qast", me).companies[0];
    return !!r && M.matchTier(r, "Salesfield Qast") === 0 && M.matchTier(r, "sales") === 1 && M.matchTier(r, "qast") === 2 && M.matchTier(r, "salesfeild") === 4 && M.matchTier(r, "alesfi") === 5;
  })());

  // Owner, Dec 30, 2026: three letters put people with them inside a surname first, then the companies those people are at.
  {
    const person = (id: string, name: string) => ({ id: `p_${id}`, cells: { name: v(name), title: v("CRO") } });
    const seat = (id: string, who: string) => ({ id: `e_${id}`, people: [], cells: { role: v("Fractional CRO"), function: v("Sales"), operator: v(who), status: v("Active") } });
    const list = [
      co("t-one", "Tidewell Mobile", "tidewell.example", { people: [person("1", "Ada McKvqinnis")], engagements: [seat("1", "Ada McKvqinnis")] }),
      co("s-one", "Seagrove Lines", "seagrove.example", { people: [person("2", "Lee Kvqern")] }),
      co("later", "Northern KVQ Works", "northern.example"),
      co("starts", "Kvquist Freight", "kvquist.example"),
      co("exact", "KVQ", "kvq.example", { engagements: [seat("9", "Vera Tran")] }),
      co("middle", "Backvqend Labs", "middle.example"),
    ];
    const world = M.deriveAll(list as never);
    const g = SM.searchAll(world, "kvq", me);
    const order = g.companies.map((r) => r.i.c.name);
    check("three letters: the exact name first, then names that start with them, then words that do", JSON.stringify(order.slice(0, 3)) === '["KVQ","Kvquist Freight","Northern KVQ Works"]', order);
    check("...a match in the middle of a word is not shown at all, for a company, a person or a seat", !order.includes("Backvqend Labs") && !order.includes("Tidewell Mobile") && g.people.length === 1 && !g.seats.some((r) => r.i.c.name === "Tidewell Mobile"), [order, g.people.length, g.seats.length]);
    check("...a company found only through its people comes after those named so", order.at(-1) === "Seagrove Lines", order);
    const four = SM.searchAll(world, "kvqe", me).companies.map((r) => r.i.c.name);
    check("four letters: the middle of a word still finds it, last", four.at(-1) === "Backvqend Labs" && four.includes("Seagrove Lines"), four);
    check("companies come before people and seats when one matches by its own name", M.matchTier(g.companies[0], "kvq") < M.matchTier(g.people[0], "kvq") && M.matchTier(g.companies[2], "kvq") <= M.matchTier(g.people[0], "kvq"), [g.companies, g.people].map((x) => x.map((r) => M.matchTier(r, "kvq"))));
  }

  const P = await import("../app/post/search/pages.ts");
  const gs = read("app/post/search/GlobalSearch.tsx");
  const pages = [{ key: "settings", label: "Settings" }, { key: "pipeline", label: "Pipeline" }, { key: "credits", label: "Credits and usage" }, { key: "proposals", label: "Proposals" }];
  for (const [q, want] of [["settings", "settings"], ["pipeline", "pipeline"], ["credits", "credits"], ["invite", "act:invite"], ["add company", "act:add"], ["proposal", "proposals"]]) {
    check(`"${q}" finds the ${want} page or action`, P.pageMatches(q, pages).some((p) => p.key === want), P.pageMatches(q, pages));
  }
  for (const q of ["settings", "pipeline", "credits", "invite", "add company", "proposal", "Texas", "new york", "12345"]) check(`"${q}" is never offered as a company to add`, P.notACompany(q));
  for (const q of ["Salesforce", "Upgrade", "Driftwood Kitchens"]) check(`"${q}" can still be added`, !P.notACompany(q));
  check("the box lists pages above companies", /group\("Pages", pgs\)\s*\}\s*\{order\.map/.test(gs));
  const find = read("app/ui/find.ts");
  const F = await import("../app/ui/find.ts");
  check("a refused lookup (the day's limit, too many a minute) is said in the box in the server's words", /lookup\?\.error\) return <p role="alert">\{lookup\.error\}/.test(gs));
  check("a failed lookup (network) ends the Looking for line with a retry", !/catch \{\s*return null;/.test(find) && /retry: true/.test(find) && /Try again/.test(gs));
  check("typing alone does not spend lookups: a pause asks only for a whole name or a website, after 1.2 s", /useExactFind\(gq, [^\n]*findNow, 1200, looksLikeFullName\)/.test(read("app/post/TradingPost.tsx")));
  check("a word being typed is not a whole name (Zep, Zepp, Zeppelin)", ["Zep", "Zepp", "Zeppelin", "sale"].every((w) => !F.looksLikeFullName(w)) && F.looksLikeFullName("Driftwood Kitchens") && F.looksLikeFullName("www.salesforce.com"));
  check("a pause never asks for the start of a text already asked (deleting letters), and an answer is kept", /asked\.current\.some\(\(x\) => x\.startsWith\(k\)\)/.test(find) && /answers\.get/.test(find));
  // Past the day's misses every lookup is refused, a real name too (else a hit and a miss would still tell names apart): the box says so in the server's words.
  check("only a lookup that matched nothing counts toward the day's misses", /if \(!hits\.length\) \{\s*missFor\(s, me\.id, nowMs\);/.test(strip(read("lib/table.ts"))));
  check("the server compares a LinkedIn link with the company's LinkedIn", /siteKey\(live\(c, s, "linkedin"\)\) === site/.test(read("lib/table.ts")));
  // Owner, Dec 12, 2026 (audit b4, Dec 15: never while the companies failed to load or are still loading; Dec 22: nor while the exact-name look-up is out, scripts/test-search-add.mts): no exact match offers "Add it to Merlin" at once (never "isn't on Merlin", which a locked company would make untrue); the hint is only for text that is no company.
  check("no exact match offers Add it to Merlin, first when nothing matches; the hint only for text that is no company", /const target = ready && !noCompany && !exact && !down && !waiting && !holdAdd \? addTarget\(text\) : null;/.test(gs) && /target && !records\.length \? \[\{ kind: "add" as const \}\]/.test(gs) && /if \(target\) return null;\s*if \(waiting\) return <p>\{SEARCH_WAITS\}<\/p>;\s*return <p>\{FIND_HINT\}<\/p>;/.test(gs) && !/isn&rsquo;t on Merlin yet/.test(gs) && !/by its full name/.test(gs));
  check("the results page offers the same Add, big, and the hint only for text that is no company", /exactCompany\(\[\.\.\.found, \.\.\.infos\], text\)/.test(read("app/post/search/SearchResults.tsx")) && /btn btn-lg btn-pine sr-add/.test(read("app/post/search/SearchResults.tsx")) && /FIND_HINT/.test(read("app/post/search/SearchResults.tsx")));
  check("the trial's named companies (CompanyRec.shownName) are found by name in the box", /shownName/.test(read("app/post/search/searchModel.ts")) && /c\.shownName \?\? ""/.test(read("app/post/model.ts")));
  check("the phone's search layer closes after a pick or Enter", /setOpen\(false\)/.test(read("app/post/ui3/Shell.tsx").split("export function Ui3MobileTop")[1]?.split("const TABS")[0] ?? ""));
  check("the groups go in the order of their best match (a person's full name lists the person first)", /matchTier\(rows\[0\], text\)/.test(gs));
}

/* ---------- 4. the box ---------- */
console.log("\n4. The box: roles, keys, debounce");
{
  const gs = read("app/post/search/GlobalSearch.tsx");
  check("a combobox with a label and a listbox", /role="combobox"/.test(gs) && /PLACEHOLDER = "Search companies, seats and people"/.test(gs) && /role="listbox"/.test(gs));
  check("the label and the placeholder say the same thing", /aria-label=\{placeholder\}/.test(gs) && !/placeholder: phone \? "Search"/.test(read("app/post/TopBar.tsx")));
  check("the input takes at most 200 letters", /SEARCH_MAX = 200/.test(gs) && /maxLength=\{SEARCH_MAX\}/.test(gs));
  check("a polite live region says how many match", /aria-live="polite"/.test(gs) && /matches/.test(gs));
  check("one letter asks for another", /Type 2 or more letters\./.test(gs));
  check("the highlight resets when the list closes", /if \(!open\) setActive\(-1\)/.test(gs));
  check("the phone's Search button is 44 by 44", /\.m-iconbtn\.u3-msbtn \{ width: 44px; height: 44px/.test(read("app/post/ui3/shell.css")));
  check("aria-activedescendant follows the highlight", /aria-activedescendant=\{open && active >= 0/.test(gs));
  check("Up, Down, Enter and Escape are handled", ["ArrowDown", "ArrowUp", "Enter", "Escape"].every((k) => gs.includes(`"${k}"`)));
  const d = /SEARCH_DEBOUNCE_MS = (\d+)/.exec(gs);
  check("debounce between 100 and 300 ms", !!d && +d[1] >= 100 && +d[1] <= 300, d?.[1]);
  check("the Add offer is cut at 40 letters", /slice\(0, 40\)/.test(gs) && /Add \{short\(target\.company\)\} to Merlin/.test(gs));
  check("the Looking for line is cut too (a 5,000 letter paste fills the list and hides Add)", /const short = \(t: string\) => \(t\.length > 40/.test(gs) && /Looking for a company named &ldquo;\{short\(text\)\}&rdquo;/.test(gs));
  const tp = read("app/post/TradingPost.tsx");
  check("Cmd+K and Ctrl+K open the search", /\(e\.metaKey \|\| e\.ctrlKey\)[^\n]*"k"/.test(tp));
}

/* ---------- with a server ---------- */
const BASE = process.env.BASE;
if (!BASE) console.log("\nSKIP the live checks 5 to 8: BASE is not set");
else {
  const tok = (i: number) => `tok-ci-qa${String(i).padStart(2, "0")}-${(i * 7919 + 104729).toString(36)}0000`;
  const get = async (i: number, p: string) => {
    const r = await fetch(BASE + p, { headers: { cookie: `rn_table=${tok(i)}` } });
    return { status: r.status, text: await r.text() };
  };
  const pct = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];
  /** The journey members (scripts/test-journey.mjs): 60 Free, 61 Pro, 62 Close, 63 trial. */
  const PRO = 62;
  const FREE = 60;

  console.log("\n5. Matching on the real view (Close member)");
  {
    const v = JSON.parse((await get(PRO, "/api/table")).text);
    const infos = M.deriveAll(v.companies);
    const co = infos.find((i) => !i.c.hidden && /Qaco0$/.test(i.c.name));
    check("the view has companies and the Close member sees names", infos.length > 50 && !!co, { n: infos.length });
    if (co) {
      const name = co.c.name;
      const site = co.domain ?? "";
      const all = (q: string) => SM.searchAll(infos, q, v.me);
      const top = (q: string) => all(q).companies.slice(0, 5).map((r) => r.i.c.id);
      check(`full name finds it first`, top(name)[0] === co.c.id, top(name));
      check(`part of the name finds it (first word)`, all(name.split(" ")[0]).companies.some((r) => r.i.c.id === co.c.id));
      check(`lowercase name`, top(name.toLowerCase())[0] === co.c.id);
      for (const f of [site, `www.${site}`, `https://www.${site}/`, site.toUpperCase(), `${site}/about`]) check(`website as "${f}"`, top(f)[0] === co.c.id, top(f));
      check("a title finds people (CEO)", all("CEO").people.length > 0);
      check("a function finds seats (Marketing)", all("Marketing").seats.length > 0);
      check("an industry finds companies (SaaS)", all("SaaS").companies.length > 0);
      check("a city finds companies (Austin)", all("Austin").companies.length > 0);
      const q5 = infos.find((i) => !i.c.hidden && /Qaco5$/.test(i.c.name));
      if (q5) check("a word that is the whole of a name's last word ranks first (qaco5 lists Qaco5 before Qaco54)", top("qaco5")[0] === q5.c.id, top("qaco5"));
      check("a state by name finds its companies (Texas finds TX)", all("Texas").companies.length > 0 && all("Texas").companies.length === all("TX").companies.length, [all("Texas").companies.length, all("TX").companies.length]);
      const li = shown(co.c.cells.linkedin);
      if (li) {
        check(`a LinkedIn company link finds it first (${li})`, top(li)[0] === co.c.id && all(li).companies.length === 1, top(li));
        check("the LinkedIn link in another form finds it too", top(li.replace(/^https?:\/\/(www\.)?/, "").toUpperCase() + "/about/")[0] === co.c.id);
      }
      const typo = name.replace(/(\w)(\w)(\w*)$/, (_m: string, a: string, b: string, rest: string) => b + a + rest);
      const word = name.split(" ").find((w: string) => w.length >= 5);
      if (word) {
        const swapped = word.slice(0, 2) + word[3] + word[2] + word.slice(4);
        check(`a typo of the name finds it (${swapped})`, all(swapped).companies.some((r) => r.i.c.id === co.c.id), { swapped, typo });
      }
      const person = all("CEO").people.find((r) => shown(r.p?.cells.name));
      if (person) {
        const pn = shown(person.p!.cells.name)!;
        const r = all(pn);
        const bestPerson = r.people.length ? M.matchTier(r.people[0], pn) : 9;
        const bestCo = r.companies.length ? M.matchTier(r.companies[0], pn) : 9;
        check(`a person's full name ranks the person above companies (${pn})`, bestPerson === 0 && bestPerson < bestCo, { bestPerson, bestCo });
      }
    }
  }

  console.log("\n6. Privacy on Free: nothing locked travels");
  {
    const r = await get(FREE, "/api/table");
    const v = JSON.parse(r.text);
    const hidden = (v.companies as { hidden?: boolean; name: string }[]).filter((c) => c.hidden);
    check("Free sees locked companies", hidden.length > 0);
    const named = hidden.filter((c) => /Qaco\d|\.example/i.test(JSON.stringify(c)));
    check("no locked company's name or website is in the view", named.length === 0, named.slice(0, 3).map((c) => JSON.stringify(c).slice(0, 200)));
    const emails = (r.text.match(/[\w.+-]+@[\w-]+\.example/g) ?? []).filter((e) => !/\.member@example/.test(e));
    check("no contact email in the view", emails.length === 0, emails.slice(0, 5));
    check("no phone number in the view", !/\+1 555 0\d{3}/.test(r.text));
    const infos = M.deriveAll(v.companies);
    const leaked = SM.searchAll(infos, "Qaco", v.me).companies.length;
    check("searching a locked name's word finds no locked company (no way to tell which it is)", leaked === 0, leaked);
    const typoLeak = SM.searchAll(infos, "Qacoo", v.me).companies.length + SM.searchAll(infos, "linkedin.com/company/qaco1", v.me).companies.length;
    check("a typo or a LinkedIn link finds no locked company in the browser either", typoLeak === 0, typoLeak);
    check("a locked company is labelled by what it is, never named", infos.filter((i) => i.c.hidden).every((i) => !/Qaco/.test(SM.companyLabel(i))));
  }

  console.log("\n7. The exact lookup (GET ?find=), as a made-up member");
  {
    const MEMBER = 41;
    const v = JSON.parse((await get(PRO, "/api/table")).text);
    const co = M.deriveAll(v.companies).find((i) => /Qaco0$/.test(i.c.name))!;
    const site = co.domain ?? "";
    for (const f of [co.c.name, co.c.name.toUpperCase(), site, `https://www.${site}/`, `${site}/pricing?x=1`]) {
      const j = JSON.parse((await get(MEMBER, `/api/table?find=${encodeURIComponent(f)}`)).text);
      check(`"${f}" finds ${co.c.name}`, (j.companies ?? []).some((c: { name: string }) => c.name === co.c.name), j.message ?? j.error);
    }
    const part = JSON.parse((await get(MEMBER, `/api/table?find=${encodeURIComponent(co.c.name.split(" ")[0])}`)).text);
    check("a part of a name finds nothing", part.found === "none", part);
    const liLink = shown(co.c.cells.linkedin);
    if (liLink) {
      for (const f of [liLink, `${liLink}/about/?trk=x`, liLink.replace(/^https?:\/\/(www\.)?/, "")]) {
        const j = JSON.parse((await get(MEMBER, `/api/table?find=${encodeURIComponent(f)}`)).text);
        check(`the LinkedIn link "${f}" finds ${co.c.name} and nothing else`, (j.companies ?? []).filter((c: { found?: boolean }) => c.found).length >= 1 && (j.companies ?? []).every((c: { name: string; found?: boolean }) => !c.found || c.name === co.c.name), j.message ?? j.error);
      }
    }
    const bare = JSON.parse((await get(MEMBER, `/api/table?find=${encodeURIComponent("https://www.linkedin.com/")}`)).text);
    check("linkedin.com alone finds no company", bare.found === "none" || !!bare.error, bare);
    const short = await get(MEMBER, `/api/table?find=${encodeURIComponent("%")}`);
    check("one letter is refused with words, not a crash", short.status === 400 && /full name or website/.test(short.text), short);
    const junk = await get(MEMBER, `/api/table?find=${encodeURIComponent("<script>alert(1)</script>")}`);
    check("injection-looking text is a plain miss", junk.status === 200 && /none/.test(junk.text), junk.status);
    const big = await get(MEMBER, `/api/table?find=${encodeURIComponent("a".repeat(5000))}`);
    check("5,000 letters is a plain miss", big.status === 200, big.status);
  }

  console.log("\n8. Load: 20 members x 25 table loads at once");
  {
    const ms: number[] = [];
    const codes: Record<number, number> = {};
    await Promise.all(
      Array.from({ length: 20 }, async (_, w) => {
        for (let i = 0; i < 25; i++) {
          const t = performance.now();
          const r = await get(20 + w, "/api/table");
          codes[r.status] = (codes[r.status] ?? 0) + 1;
          ms.push(performance.now() - t);
        }
      }),
    );
    check("every answer 200", (codes[200] ?? 0) === 500, codes);
    check("p90 under 1.5 s", pct(ms, 90) < 1500, { p50: Math.round(pct(ms, 50)), p90: Math.round(pct(ms, 90)) });
  }
}

console.log(`\n${passed} passed, ${failed} failed, ${known} known gaps`);
process.exit(failed ? 1 : 0);
