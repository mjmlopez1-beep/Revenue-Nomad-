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
 * can then move to a plain check.
 *
 * In process:
 *   1. A website in every form reads as one word: bare, www., https://, trailing slash, uppercase, a path, a query.
 *   2. Only spaces, one letter, regex and injection-looking text never throw.
 *   3. KNOWN gaps: a LinkedIn company link, letters with accents, a typo, page names.
 *   4. The box: a combobox with a label, Up/Down/Enter/Escape, a debounce, the add offer truncated.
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

/* ---------- 3. known gaps ---------- */
console.log("\n3. Gaps found in QA (KNOWN until fixed)");
{
  const li = M.searchWords("https://www.linkedin.com/company/salesfield-qast");
  gap("a LinkedIn company link keeps the company (not just linkedin.com, which matches every company whose website is on LinkedIn)", !(li.length === 1 && li[0] === "linkedin.com"), li);
  const hay = "zoë ångström-qast josé núñez qast café lumière";
  const t = M.searchWords("Jose Nunez");
  gap("letters with accents match without them (Jose Nunez finds José Núñez)", t.every((w) => hay.includes(w)), t);
  gap("a near miss finds the company (salesfroce)", false, "no fuzzy match: model.ts searchTest is substring only");
  const gs = read("app/post/search/GlobalSearch.tsx");
  gap("the box covers pages and actions (settings, pipeline, credits, invite)", /settings|pipeline/i.test(gs.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")), "searchAll reads companies, people and seats only; 'settings' offers Add settings as a company");
  const find = read("app/ui/find.ts");
  gap("a refused lookup (the day's limit, too many a minute) is said in the box, not read as no such company", /error/.test(gs.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")), "found.error is dropped: GlobalSearch shows isn't on Merlin yet");
  gap("a failed lookup (network) ends the Looking for line", !/catch \{\s*return null;/.test(find), "findCompany returns null on a throw; finding stays true");
  gap("typing alone does not spend lookups: one per pause after 3 letters (Zep, Zepp, Zeppe ...) counts toward 50 misses a day and 30 a minute", !/useExactFind\(gq, boxNeedsFind/.test(read("app/post/TradingPost.tsx")), "TradingPost useExactFind(gq, boxNeedsFind ...) with a 700 ms delay");
  gap("the trial's named companies (CompanyRec.shownName) are found by name in the box", /shownName/.test(read("app/post/search/searchModel.ts")) || /shownName/.test(read("app/post/model.ts")), "nameHay is empty for hidden, companyLabel ignores shownName");
  gap("the phone's search layer closes after a pick or Enter", /setOpen\(false\)/.test(read("app/post/ui3/Shell.tsx").split("export function Ui3MobileTop")[1]?.split("const TABS")[0] ?? ""), "Ui3MobileTop keeps open=true");
}

/* ---------- 4. the box ---------- */
console.log("\n4. The box: roles, keys, debounce");
{
  const gs = read("app/post/search/GlobalSearch.tsx");
  check("a combobox with a label and a listbox", /role="combobox"/.test(gs) && /aria-label="Search companies, seats and people"/.test(gs) && /role="listbox"/.test(gs));
  check("aria-activedescendant follows the highlight", /aria-activedescendant=\{open && active >= 0/.test(gs));
  check("Up, Down, Enter and Escape are handled", ["ArrowDown", "ArrowUp", "Enter", "Escape"].every((k) => gs.includes(`"${k}"`)));
  const d = /SEARCH_DEBOUNCE_MS = (\d+)/.exec(gs);
  check("debounce between 100 and 300 ms", !!d && +d[1] >= 100 && +d[1] <= 300, d?.[1]);
  check("the Add offer is cut at 40 letters", /slice\(0, 40\)/.test(gs));
  gap("the no-results line is cut too (a 5,000 letter paste fills the list and hides Add)", /gs-none[\s\S]{0,400}slice\(0,/.test(gs), "the text in “...” isn’t on Merlin yet is the whole input");
  const tp = read("app/post/TradingPost.tsx");
  check("Cmd+K and Ctrl+K open the search", /\(e\.metaKey \|\| e\.ctrlKey\)[^\n]*"k"/.test(tp));
}

/* ---------- with a server ---------- */
const BASE = process.env.BASE;
if (!BASE) console.log("\n(BASE not set: the live checks 5 to 8 are skipped)");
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
      if (q5) gap("a word that is the whole of a name's last word ranks above longer ones (qaco5 lists Qaco5 before Qaco54)", top("qaco5").includes(q5.c.id), top("qaco5"));
      gap("a state by name finds its companies (Texas finds TX)", all("Texas").companies.length > 0);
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
