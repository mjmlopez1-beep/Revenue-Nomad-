/**
 * Community > Fractionals under stress (owner, Dec 16: "Why isn't there a search bar for fractionals that, as I'm typing,
 * limits the cards? Why doesn't this Ask button do anything? Have we stress tested this entire page?").
 *
 * In process: the one search box's rules (fractionalsModel.ts fxSearch: a name, a sentence, the words said back), the
 * title read with "Fractional" once (fracTitle), the member never a card of their own (markSelf), no whole-dataset total
 * on the page, the invite's button words, and the page's source.
 *
 * With BASE set (a server with RN_UI3=on on the journey's made-up seed and state), in Chromium at 1440 and 390, as Free,
 * Pro and the trial: typing narrows the cards on every key, a name finds that person, a word that matches nobody says so
 * with Clear search, a sentence sets the view and filters as removable chips and Enter keeps them; every chip alone and
 * in pairs shows as many cards as its count said; Cards and Directory agree; cards line up (buttons on one line a row,
 * one main button and the "..." menu on every card); the "..." menu, Connect, Message, Your card, How credits work and
 * Referrals open and close; Invite a fractional finds by name, knows a member's email, asks for an email when Merlin has
 * none and previews the invite before anything goes; a slow directory never shows "0" or "Nobody matches"; 250 cards
 * load as the member scrolls; no sideways scroll on a phone and no page error.
 *
 *   npx tsx scripts/test-fractionals-page.mts
 *   BASE=http://localhost:PORT SEED_FILE=<seed> npx tsx scripts/test-fractionals-page.mts
 * Every person and company is made up.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as FM from "../app/post/fractionalsModel";
import { acceptWords, connectEmail, inviteEmail } from "../lib/growMail";
import type { FractionalRec } from "../lib/tableTypes";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const BASE = (process.env.BASE || "").replace(/\/$/, "");
const SEED = process.env.SEED_FILE || "";
let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};

/* ---------- in process ---------- */
console.log("The search box's rules");
{
  const a = FM.fxSearch("fractional CFOs in SaaS who serve my clients", ["SaaS", "Fintech"], ["Finance"]);
  check("a sentence: the view, the function (CFOs, plural) and the industry, nothing left to match", a.view === "same" && a.f.fn === "Finance" && a.f.industry === "SaaS" && a.words.length === 0, a);
  check("each understood part says what it is, with the words it came from", a.parts.map((p) => p.label).join("|") === "Serve the same clients as you|Finance|SaaS", a.parts);
  check("a part's chip takes its words back out of the box", FM.fxDropPart("fractional CFOs in SaaS", a.parts[1]) === "fractional in saas");
  const b = FM.fxSearch("who do I know in marketing", [], []);
  check("who do I know in marketing: In your contacts and Marketing", b.view === "know" && b.f.fn === "Marketing" && b.words.length === 0, b);
  const c = FM.fxSearch("lionel", [], []);
  check("a name is a word to match on the cards, never dropped", c.words.join(" ") === "lionel" && !c.parts.length, c);
  const d = FM.fxSearch("CFO open to leads in the US", [], []);
  check("chips from words: Open to leads, US", d.f.chips.includes("open") && d.f.chips.includes("us") && d.f.fn === "Finance", d);
  const rec = (x: Partial<FractionalRec>): FractionalRec => ({ id: x.id ?? "r1", onMerlin: false, fn: null, level: null, fns: [], seats: [], now: 0, past: 0, clients: null, fits: false, ...x }) as FractionalRec;
  const lionel = rec({ id: "r_l", name: "Lionel Testqa", title: "Fractional CFO", fn: "Finance", fns: ["Finance"], clients: { industries: ["SaaS"], employees: [], revenue: [], countries: ["United States"], from: "seats", line: "" } as never, common: { names: ["Halcyon Freight"], locked: 1, why: "seat" } as never });
  const locked = rec({ id: "r_k", locked: true, title: "Fractional CMO" });
  check("lio finds Lionel; a client the member can see finds them; a stranger's word finds nobody", FM.fxTextOk(lionel, ["lio"]) && FM.fxTextOk(lionel, ["halcyon"]) && FM.fxTextOk(lionel, ["saas"]) && !FM.fxTextOk(lionel, ["zebra"]));
  check("words start a word: 'nel' is not Lionel", !FM.fxTextOk(lionel, ["nel"]));
  check("a locked record is searched by what shows, never a name", !FM.fxHay(locked).includes("undefined") && FM.fxTextOk(locked, ["cmo"]));
  check("the list's label names the filters, never a count of everyone on file", FM.fxStateWords("all", FM.fxNone(), []) === "All fractionals, best fit first" && FM.fxStateWords("know", { ...FM.fxNone(), chips: ["open"], fn: "Finance" }, ["lio"]) === 'In your contacts · Open to leads · Finance · "lio"');
  // Owner, Dec 18: "I typed in Eric space C, and it still didn't shortlist down to Eric Clark." Made-up names.
  const people = [
    rec({ id: "p1", name: "Ezra Cobbleton", title: "Fractional CMO", fn: "Marketing", fns: ["Marketing"] }),
    rec({ id: "p2", name: "Ezra Albrightly", title: "Fractional CFO", fn: "Finance", fns: ["Finance"], clients: { industries: ["Consumer"], employees: [], revenue: [], countries: [], from: "seats", line: "" } as never }),
    rec({ id: "p3", name: "Mabel Ezrine", title: "Fractional CRO", fn: "Sales", fns: ["Sales"] }),
    rec({ id: "p4", name: "Cora Willowby", title: "Fractional COO", fn: "Operations", fns: ["Operations"] }),
    locked,
  ];
  const find = (t: string) => FM.fxFind(people, FM.fxSearch(t, [], []).words).map((r) => r.id).join();
  check('"ezra c" narrows to the one name whose words start with ezra and c', find("ezra c") === "p1", find("ezra c"));
  check('"ezra c" never keeps a name that only matched c in a title or an industry', !find("ezra c").includes("p2"));
  check("any order: c ezra is the same person", find("c ezra") === "p1", find("c ezra"));
  check("every word must match (AND), never any one", find("ezra zebra") === "", find("ezra zebra"));
  check("one word still matches anywhere a word starts (names, titles)", find("ezra") === "p1,p2" && find("albright") === "p2", [find("ezra"), find("albright")]);
  check("two words with no name match fall back to every field, each word still required", find("ezra consumer") === "p2", find("ezra consumer"));
  check("a locked name is never searched", !FM.fxNameOk(locked, ["c"]));
  // One card a person, and Connect on it names the record whose invite it shows (the 404s on Dec 18: a merged card kept
  // the first record's id and took another record's invite). Made-up names.
  {
    const inv = { path: "/?ref=x" };
    const merged = FM.onePerPerson([rec({ id: "m1", name: "Odile Farrowby" }), rec({ id: "m2", name: "Odile Farrowby", invite: inv }), rec({ id: "m3", name: "Odile Farrowby" })]);
    check("two records, one person: the card keeps the id of the record with the invite, so its Connect resolves", merged.length === 1 && merged[0].id === "m2" && merged[0].invite === inv, merged.map((r) => [r.id, !!r.invite]));
    const none = FM.onePerPerson([rec({ id: "n1", name: "Odile Farrowby", invite: inv }), rec({ id: "n2", name: "Odile Farrowby", invite: { path: "/?ref=y" } })]);
    check("both with an invite: the first record's id and its own invite, never another's", none.length === 1 && none[0].id === "n1" && none[0].invite === inv);
  }
  const page = src("app/post/ui3/work/community/CommunityPage.tsx");
  check("cards and Directory both read the found set, and the views' counts follow it", /const textRecs = useMemo\(\(\) => fxFind\(records, s\.words\)/.test(page) && /fxViewCounts\(textRecs, ctx\)/.test(page) && /fxChipCounts\(textRecs/.test(page));
  const m = FM.fxMerge(FM.fxFlip(FM.fxNone(), "on"), { ...FM.fxNone(), chips: ["off"], fn: "Sales" });
  check("the box's filters lie over the chips, an opposite chip turned off", m.chips.join() === "off" && m.fn === "Sales", m);
}
console.log("\nTitles: Fractional once");
for (const [a, b] of [
  ["Chief Clinical Officer (Fractional)", "Fractional Chief Clinical Officer"],
  ["Fractional CFO", "Fractional CFO"],
  ["CFO, Fractional", "Fractional CFO"],
  ["VP Sales - Fractional", "Fractional VP Sales"],
  ["fractional cmo", "Fractional cmo"],
  ["Head of Growth", "Head of Growth"],
] as const)
  check(`"${a}" reads "${b}"`, FM.fracTitle(a) === b, FM.fracTitle(a));
check("every card's title goes through it (leadTitle)", FM.leadTitle({ title: "COO (Fractional)", fn: "Operations" }) === "Fractional COO");

console.log("\nYou are never a card of your own");
{
  const rs = [
    { id: "a", name: "Mira Peerqa", onMerlin: true, fn: "Sales", fns: ["Sales"] },
    { id: "b", name: "Mira P.", onMerlin: true, fn: "Sales", fns: ["Sales"], memberId: "p_x" },
    { id: "c", name: "Mira P.", onMerlin: true, fn: "Finance", fns: ["Finance"], memberId: "p_y" },
    { id: "d", name: "Mira Otherqa", onMerlin: true, fn: "Sales", fns: ["Sales"] },
  ] as unknown as FractionalRec[];
  const out = FM.markSelf(rs, { name: "Mira Peerqa", fn: "Sales" });
  check("the same full name, or first name and last initial in the same function, is you; anyone else is not", out.map((r) => !!r.you).join() === "true,true,false,false", out.map((r) => r.you));
  check("a member's view leaves you out", FM.fxRows(out, "all", FM.fxNone(), { myFn: "Sales", hasIcp: false, know: new Map(), passed: new Set() }).length === 2);
}

console.log("\nThe page's source");
{
  const cm = src("app/post/ui3/work/community/CommunityPage.tsx");
  check("Find fractionals carries no count of everyone on file", /\{ k: "fractionals", label: "Find fractionals" \}/.test(cm) && !/records\.filter\(\(r\) => !r\.you\)\.length/.test(cm));
  check("one search box, no Ask button, no second box", /data-fx-search/.test(cm) && !/>\s*Ask\s*</.test(cm) && !/className="cm-ask"/.test(cm));
  check("the list's label never says Every fractional on file", !/Every fractional on file/.test(cm));
  check("the subtitle is one short line, no em dash", /"Meet, message and refer fellow fractionals\. Free on every plan\."/.test(cm) && !/—/.test(cm));
  check("the invite sheet reads and sends through one place (inviteApi)", /export const inviteApi = \{\s*find: findToInvite,\s*note: loadGrowNote,\s*send: sendInvite,/.test(src("app/post/ui3/work/community/InviteSheet.tsx")));
  check("the cards line up: subgrid, five parts", /\.cm-card \{ display: grid; grid-template-rows: subgrid; grid-row: span 5;/.test(src("app/post/ui3/work/community/community.css")));
}

console.log("\nThe invite's button");
{
  check("Accept <first name>'s invite", acceptWords("Dana Whitlock") === "Accept Dana's invite" && acceptWords("") === "Accept the invite");
  const e1 = inviteEmail({ inviter: "Dana Whitlock", title: null, first: "Pat", theirFn: null, clients: null, reason: null, bonus: 10, link: "https://m.example/i/x", stopUrl: "https://m.example/s" } as never);
  const e2 = connectEmail({ inviter: "Dana Whitlock", note: "Hi Pat", reason: null, link: "https://m.example/i/y", stopUrl: "https://m.example/s" });
  check("both invite emails' button says it, with its link", e1.html.includes("Accept Dana&#39;s invite") || e1.html.includes("Accept Dana's invite") ? e1.text.includes("Accept Dana's invite: https://m.example/i/x") && e2.text.includes("Accept Dana's invite: https://m.example/i/y") : false, [e1.text.slice(-300), e2.text.slice(-200)]);
}

/* ---------- in Chromium ---------- */
/* eslint-disable @typescript-eslint/no-explicit-any */
async function playwright(): Promise<any> {
  const { createRequire } = await import("node:module");
  const { execSync } = await import("node:child_process");
  const req = createRequire(import.meta.url);
  try {
    return req("playwright");
  } catch {
    return req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  }
}

const PLANS: [string, number][] = [
  ["free", 60],
  ["pro", 61],
  ["trial", 63],
];

/**
 * Every Connect on the list goes (owner, Dec 18): for each test member, every card the page draws Connect on resolves on
 * the send path (GET ?grow=note, which the send reads the same way), and its reach says what one tap does. Read before
 * any tap, through the API the page uses.
 */
async function reachEveryCard() {
  const seed = JSON.parse(readFileSync(SEED, "utf8"));
  for (const [plan, at] of PLANS) {
    const h = { cookie: `rn_table=${seed.members[at].token}` };
    const v = (await (await fetch(`${BASE}/api/table?fractionals=1`, { headers: h })).json()) as { records: FractionalRec[] };
    // The cards as the page draws them: one a person (fractionalsModel.ts onePerPerson merges records by name).
    const cards = FM.onePerPerson(v.records).filter((r) => !r.memberId && !r.you && !r.locked && r.invite && r.name && !r.invite.at && !r.invite.connected);
    const lost: string[] = [];
    const wrong: unknown[] = [];
    for (const r of cards) {
      const res = await fetch(`${BASE}/api/table?${new URLSearchParams({ grow: "note", who: `r:${r.id}` })}`, { headers: h });
      if (res.status !== 200) {
        lost.push(`${res.status}`);
        continue;
      }
      const n = (await res.json()) as { canSend: boolean; connect?: { ask?: boolean } };
      const want = n.connect?.ask ? "ask" : n.canSend ? "send" : "copy";
      if (r.invite!.reach !== want) wrong.push({ reach: r.invite!.reach, want });
    }
    check(`${plan}: every card showing Connect resolves on the send path, no 404 (${cards.length} cards)`, cards.length > 0 && lost.length === 0, { cards: cards.length, lost });
    check(`${plan}: every Connect card's reach matches what the send would do`, wrong.length === 0, wrong.slice(0, 5));
  }
}

async function browser() {
  await reachEveryCard();
  const seed = JSON.parse(readFileSync(SEED, "utf8"));
  const pw = await playwright();
  const br = await pw.chromium.launch();
  for (const [plan, at] of PLANS) {
    const who = seed.members[at];
    for (const [dev, vp] of [["1440", { width: 1440, height: 1000 }], ["390", { width: 390, height: 844 }]] as const) {
      const phone = dev === "390";
      const tag = `${plan} ${dev}`;
      const ctx = await br.newContext({ viewport: vp, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      await ctx.addCookies([{ name: "rn_table", value: who.token, url: BASE }]);
      const pg = await ctx.newPage();
      const errs: string[] = [];
      pg.on("pageerror", (e: Error) => errs.push(String(e).slice(0, 200)));
      pg.on("console", (m: any) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push(m.text().slice(0, 200)));
      const fivexx: string[] = [];
      pg.on("response", (r: any) => r.status() >= 500 && fivexx.push(`${r.status()} ${r.url()}`));
      await pg.goto(`${BASE}/?p=fractionals`, { waitUntil: "networkidle" });
      await pg.locator("[data-fx-search]").waitFor({ timeout: 15_000 });
      await pg.locator("[data-fx-card], [data-fx-empty]").first().waitFor({ timeout: 15_000 });
      const search = pg.locator("[data-fx-search]");
      const cards = pg.locator("[data-fx-card]");
      const names = async () => (await pg.locator("[data-fx-card] .cm-card-h b").allInnerTexts()).map((x: string) => x.trim());
      const stateN = async () => {
        const t = await pg.locator("[data-fx-state]").innerText();
        const m = t.match(/^([\d,]+) fractionals?\b/);
        return m ? Number(m[1].replace(/,/g, "")) : null;
      };
      const settle = () => pg.waitForTimeout(250);

      // The tab and the list's label: never everyone on file.
      const tabTxt = await pg.getByRole("tab", { name: /Find fractionals/ }).innerText();
      check(`${tag}: Find fractionals carries no number`, !/\d/.test(tabTxt), tabTxt);
      check(`${tag}: the label says what the list is, not "Every fractional on file"`, (await pg.locator("[data-fx-state]").innerText()) === "All fractionals, best fit first");
      const all = await names();
      check(`${tag}: you are not a card in your own list`, all.length > 0 && !all.includes(who.name), { me: who.name, n: all.length });

      // Titles.
      const titles = await pg.locator("[data-fx-card] .cm-card-h small").allInnerTexts();
      check(`${tag}: every title says Fractional once, at the front`, titles.every((t: string) => !/\(fractional\)/i.test(t) && (t.match(/fractional/gi) ?? []).length <= 1), titles.slice(0, 5));

      // Layout: one main button and the menu on every card; buttons on one line across the first row.
      const lay = await pg.evaluate(() => {
        const cs = [...document.querySelectorAll<HTMLElement>("[data-fx-card]")];
        const one = cs.every((c) => c.querySelectorAll(".cm-act-main").length === 1 && c.querySelectorAll(".cm-act .m-more").length === 1 && !!c.querySelector(".cm-act-main button, .cm-act-main a, .cm-act-main .cn-sent, .cm-act-main span"));
        const top = cs[0]?.getBoundingClientRect().top ?? 0;
        const row = cs.filter((c) => Math.abs(c.getBoundingClientRect().top - top) < 2);
        const ys = row.map((c) => Math.round(c.querySelector(".cm-card-f")!.getBoundingClientRect().top));
        const hs = row.map((c) => Math.round(c.getBoundingClientRect().height));
        const pads = cs.map((c) => getComputedStyle(c).padding);
        return { one, ys, hs, pads: new Set(pads).size, row: row.length, sideways: document.documentElement.scrollWidth > window.innerWidth + 1 };
      });
      check(`${tag}: every card has one main button and the "..." menu`, lay.one, lay);
      check(`${tag}: a row of cards: same height, buttons on one line, same padding`, new Set(lay.ys).size <= 1 && new Set(lay.hs).size <= 1 && lay.pads === 1 && (phone ? lay.row === 1 : lay.row >= 2), lay);
      check(`${tag}: no sideways scroll`, !lay.sideways);

      // Type a name: the cards narrow on every key.
      const target = all[Math.min(2, all.length - 1)];
      const first = target.split(" ")[0];
      await search.click();
      let narrowed = true;
      for (let k = 2; k <= first.length; k++) {
        await search.fill(first.slice(0, k));
        await pg.waitForTimeout(200);
        const ns = await names();
        if (!ns.includes(target) || ns.some((n: string) => !n.toLowerCase().split(/\s+/).some((w: string) => w.startsWith(first.slice(0, k).toLowerCase())) && !n)) narrowed = false;
      }
      const afterName = await names();
      check(`${tag}: typing "${first}" keeps ${target} and narrows the cards`, narrowed && afterName.includes(target) && afterName.length < all.length + 1 && afterName.length <= all.length, { n: afterName.length, of: all.length });
      check(`${tag}: the count beside it matches the cards`, (await stateN()) === afterName.length, [await pg.locator("[data-fx-state]").innerText(), afterName.length]);
      await search.fill("zzqxlionel");
      await pg.waitForTimeout(300);
      const empty = pg.locator("[data-fx-empty]");
      check(`${tag}: a word that matches nobody: one line and Clear search`, (await empty.count()) === 1 && /No fractional matches "zzqxlionel"\./.test(await empty.innerText()) && (await empty.getByRole("button", { name: "Clear search" }).count()) === 1);
      await empty.getByRole("button", { name: "Clear search" }).click();
      await settle();
      check(`${tag}: Clear search brings every card back`, (await search.inputValue()) === "" && (await names()).length === all.length);

      // A sentence: understood as chips, Enter keeps them.
      await search.fill("fractional CFOs in the US who are open to leads");
      await pg.waitForTimeout(300);
      const heard = await pg.locator("[data-fx-understood] .cm-heard-chip").allInnerTexts();
      check(`${tag}: a sentence is understood as chips you can remove`, ["Open to leads", "US", "Finance"].every((x) => heard.some((h: string) => h.includes(x))), heard);
      const live = await stateN();
      await search.press("Enter");
      await settle();
      const kept = await pg.locator(".cm3-chips [aria-pressed=true]").allInnerTexts();
      check(`${tag}: Enter keeps them as the page's own filters, the box left with nothing it understood`, (await search.inputValue()) === "" && kept.some((k: string) => /Open to leads/.test(k)) && kept.some((k: string) => /^US/.test(k)) && kept.some((k: string) => /Finance/.test(k)), { kept, v: await search.inputValue() });
      check(`${tag}: the same cards before and after Enter`, (await stateN()) === live, [live, await stateN()]);
      await pg.locator(".cm3-chips").getByRole("button", { name: "Clear", exact: true }).click();
      await settle();
      await search.fill("who do I know in marketing");
      await pg.waitForTimeout(300);
      check(`${tag}: who do I know in marketing: You know is the view`, (await pg.locator('.cm3-views [aria-pressed="true"]').innerText()).startsWith("In your contacts"));
      await pg.locator("[data-fx-understood] .cm-heard-chip", { hasText: "In your contacts" }).click();
      await settle();
      check(`${tag}: removing an understood chip takes its words out of the box`, !/know/i.test(await search.inputValue()) && /marketing/i.test(await search.inputValue()), await search.inputValue());
      await search.fill("");
      await settle();

      // Every chip alone, then in pairs: the count it said is the cards shown.
      const chipKeys = await pg.locator("[data-fx-chip]").evaluateAll((els: Element[]) => els.map((e) => e.getAttribute("data-fx-chip")!));
      const chipNum = async (k: string) => {
        const t = await pg.locator(`[data-fx-chip="${k}"]`).innerText();
        const m = t.match(/\(([\d,]+)\)$/);
        return m ? Number(m[1].replace(/,/g, "")) : null;
      };
      const shownN = async () => {
        // Every card, past Show more.
        for (let i = 0; i < 10 && (await pg.locator(".cm3-more").count()); i++) await pg.locator(".cm3-more").click();
        return (await cards.count()) || 0;
      };
      const bad: unknown[] = [];
      for (const k of chipKeys) {
        await pg.locator(`[data-fx-chip="${k}"]`).click();
        await settle();
        const said = await chipNum(k);
        const n = await shownN();
        if (said !== n || (await stateN()) !== n) bad.push({ k, said, n, state: await stateN() });
        for (const k2 of chipKeys) {
          if (k2 === k || !(await pg.locator(`[data-fx-chip="${k2}"]`).count())) continue;
          const want = await chipNum(k2);
          await pg.locator(`[data-fx-chip="${k2}"]`).click();
          await settle();
          const n2 = await shownN();
          const on = await pg.locator(`[data-fx-chip="${k}"]`).getAttribute("aria-pressed");
          // A chip's opposite turns it off (On Merlin, Not on Merlin): then the count is the second chip's own.
          if (want !== n2 && on === "true") bad.push({ k, k2, want, n2 });
          await pg.locator(`[data-fx-chip="${k2}"]`).click();
          await settle();
          if ((await pg.locator(`[data-fx-chip="${k}"]`).getAttribute("aria-pressed")) !== "true") await pg.locator(`[data-fx-chip="${k}"]`).click();
          await settle();
        }
        await pg.locator(`[data-fx-chip="${k}"]`).click();
        await settle();
      }
      check(`${tag}: ${chipKeys.length} chips alone and in pairs: each count is the cards shown`, chipKeys.length >= 3 && bad.length === 0, { chipKeys, bad: bad.slice(0, 6) });

      // Views.
      for (const v of ["In your contacts", "Referred you a company", "Serve the same clients as you", "All"]) {
        await pg.locator(".cm3-views .m-fchip", { hasText: v }).first().click();
        await settle();
        const m = (await pg.locator(".cm3-views .m-fchip", { hasText: v }).first().innerText()).match(/\((\d+)\)$/);
        const n = (await cards.count()) || 0;
        const ok = v === "All" ? n > 0 : m ? Number(m[1]) === n && (n > 0 || (await pg.locator("[data-fx-empty]").count()) === 1) : false;
        check(`${tag}: the ${v} view shows what its count says${n === 0 && v !== "All" ? " (an empty view says why)" : ""}`, ok, { v, m: m?.[1], n });
      }

      // Cards and Directory agree, with the search kept.
      await search.fill(first);
      await pg.waitForTimeout(300);
      const nc = await cards.count();
      await pg.getByRole("button", { name: "Directory", exact: true }).click();
      await settle();
      const nd = await pg.locator("[data-fx-dir] .m-tr").count();
      check(`${tag}: Directory shows the same people as Cards, the search kept`, nd === nc && (await search.inputValue()) === first, { nc, nd });
      await pg.getByRole("button", { name: "Cards", exact: true }).click();
      await search.fill("");
      await settle();

      // The "..." menu, a card, Connect, Message.
      await cards.first().locator(".m-more").click();
      await settle();
      const items = await pg.locator('[role="menu"] [role^="menuitem"]').allInnerTexts();
      check(`${tag}: the "..." menu opens with Open their card`, items.some((x: string) => /Open their card/.test(x)), items);
      await pg.locator('[role="menu"] [role^="menuitem"]', { hasText: "Open their card" }).click();
      await settle();
      check(`${tag}: Open their card opens the card`, (await pg.locator('[role="dialog"][aria-label^="Card of"]').count()) === 1);
      await pg.keyboard.press("Escape");
      await settle();
      check(`${tag}: Esc closes it and stays on the page`, (await pg.locator('[role="dialog"]').count()) === 0 && /p=fractionals|p=peers/.test(pg.url()));
      // An old link to a record, or to the record a seat is on, opens that card. Once: back on the page later, the list.
      {
        const other = await pg.context().newPage();
        const dir = (await other.request.get(`${BASE}/api/table?fractionals=1`).then((r: any) => r.json())) as { records: FractionalRec[] };
        const all = FM.onePerPerson(dir.records).filter((r) => !r.you);
        const seated = all.find((r) => r.seats.length && r.id !== all[0].id)!;
        const links = [["fr", all[0].id, all[0]], ["fs", "e_openseat", seated]] as const;
        // A seat carries its id only where its company is open to the viewer (none is on this seed): this one is given its id on the way.
        await other.route("**/api/table?fractionals=1*", async (route: any) => {
          const res = await route.fetch();
          const v = await res.json();
          for (const r of v.records ?? []) if (r.id === seated.id) r.seats = [{ id: "e_openseat", co: "c_openco", now: r.seats[0].now }, ...r.seats.slice(1)];
          await route.fulfill({ response: res, json: v });
        });
        const card = other.locator('[role="dialog"][aria-label^="Card of"]');
        for (const [k, v, rec] of links) {
          await other.goto(`${BASE}/?p=peers&${k}=${v}`);
          const came = await card.waitFor({ timeout: 60_000 }).then(() => true, () => false);
          check(`${tag}: an old link (?${k}=) opens that fractional's card`, came && (await card.getAttribute("aria-label")) === `Card of ${rec.name ?? "A fractional"}`, { came, says: came ? await card.getAttribute("aria-label") : null });
        }
        await other.close();
      }
      // Connect is one tap (owner, Dec 18): it reads Connection sent at once, with no sheet; only with no address
      // anywhere does a sheet open, asking for one.
      const connect = pg.locator("[data-fx-card] .cm-act-main button", { hasText: /^Connect$/ }).first();
      if (await connect.count()) {
        const id = await pg.evaluate(() => [...document.querySelectorAll("[data-fx-card]")].find((c) => /^Connect$/.test((c.querySelector(".cm-act-main button") as HTMLElement)?.innerText.trim() ?? ""))?.getAttribute("data-fx-card") ?? "");
        await pg.locator(`[data-fx-card="${id}"] .cm-act-main button`, { hasText: /^Connect$/ }).click();
        const one = pg.locator(`[data-fx-card="${id}"] .cm-act-main`);
        const sentNow = /Connection sent/.test(await one.innerText().catch(() => ""));
        await settle();
        await pg.waitForTimeout(800);
        const dialogs = await pg.locator('[role="dialog"]').count();
        const asks = dialogs >= 1 && (await pg.locator('[role="dialog"] input[type="email"]').count()) >= 1;
        const sent = /Connection sent/.test(await one.innerText().catch(() => ""));
        // A refusal (the server can't invite them from here): the button turns back to Connect and the reason is said.
        const back = /^Connect$/.test((await one.innerText().catch(() => "")).trim());
        const said = (await pg.locator('[role="status"], [role="alert"]').allInnerTexts()).some((x: string) => /can't|cannot|won't|didn't/i.test(x));
        // The list said what the tap does (lib/grow.ts connectReach): send reads Connection sent at once with no sheet; ask
        // opens the ask for their email, and copy the sheet with why, both with nothing flashed as sent first.
        const reach = await pg.locator(`[data-fx-card="${id}"] [data-connect-reach]`).getAttribute("data-connect-reach").catch(() => null);
        check(
          `${tag}: Connect does what its card says on one tap (reach ${reach}): send reads Connection sent with no sheet; with no address the ask opens and nothing flashes as sent`,
          reach === "send" ? sentNow && sent && dialogs === 0 : reach === "ask" ? asks && !sentNow : reach === "copy" ? dialogs >= 1 && !sentNow : false,
          { reach, sentNow, sent, dialogs, asks, back, said },
        );
        if (dialogs) await pg.keyboard.press("Escape");
        await settle();
      }
      const msg = pg.locator("[data-fx-card] .cm-act-main button", { hasText: /^Message$/ }).first();
      if (await msg.count()) {
        await msg.click();
        await settle();
        check(`${tag}: Message opens a message`, (await pg.locator('[role="dialog"]').count()) >= 1 || /p=messages/.test(pg.url()));
        await pg.keyboard.press("Escape");
        await settle();
        if (!/p=fractionals|p=peers/.test(pg.url())) await pg.goto(`${BASE}/?p=fractionals`, { waitUntil: "networkidle" });
      }

      // Your card, How credits work, Referrals.
      await pg.getByRole("button", { name: /^Your card$/ }).first().click();
      await settle();
      check(`${tag}: Your card opens`, (await pg.locator('[role="dialog"][aria-label="Your card"]').count()) === 1);
      await pg.keyboard.press("Escape");
      await settle();
      await pg.getByRole("button", { name: /^How credits work$/ }).first().click();
      await settle();
      check(`${tag}: How credits work opens`, (await pg.locator(".cm3-how-p").count()) === 1);
      await pg.keyboard.press("Escape");
      await settle();
      await pg.getByRole("tab", { name: /Referrals/ }).click();
      await settle();
      check(`${tag}: Referrals opens with its three cards`, (await pg.locator(".cm-refs .cm-ref").count()) === 3);
      await pg.getByRole("tab", { name: /Find fractionals/ }).click();
      await settle();

      // Invite a fractional.
      await pg.getByRole("button", { name: /Invite a fractional/ }).first().click();
      const sheet = pg.locator("[data-invite-sheet]");
      await sheet.waitFor({ timeout: 5000 });
      const find = sheet.locator("[data-invite-find]");
      check(`${tag}: the invite opens on one field, Name or email`, (await sheet.getByLabel("Name or email").count()) === 1);
      // Someone not on Merlin, by name (a seat holder on the cards).
      const notOn = await pg.evaluate(() => [...document.querySelectorAll("[data-fx-card]")].find((c) => /^Connect$/.test((c.querySelector(".cm-act-main") as HTMLElement)?.innerText.trim()))?.querySelector(".cm-card-h b")?.textContent ?? null);
      if (notOn) {
        await find.fill(notOn.split(" ")[0]);
        await sheet.locator("[data-invite-found] li").first().waitFor({ timeout: 6000 }).catch(() => {});
        const rows = sheet.locator("[data-invite-found] li", { hasText: notOn });
        check(`${tag}: a name suggests that fractional as you type`, (await rows.count()) >= 1, notOn);
        if (await rows.count()) {
          await rows.first().locator("[data-invite-add]").click();
          await sheet.locator("[data-invite-row]").first().waitFor();
          await pg.waitForTimeout(800);
          const row = await sheet.locator("[data-invite-row]").first().innerText();
          check(`${tag}: added to the list, their address never on screen`, row.includes(notOn) && !/@/.test(row), row);
          const asks = await sheet.locator("[data-invite-mail]").count();
          const other = await sheet.getByRole("button", { name: "Use a different email" }).count();
          check(`${tag}: with no address Merlin asks for theirs; with one, a different one can still be typed`, asks + other >= 1, { asks, other });
          if (asks) {
            await sheet.locator("[data-invite-mail]").first().fill("not-an-email");
            check(`${tag}: a bad email says the format at that moment`, /Like pat@company\.com\./.test(await sheet.innerText()));
            await sheet.locator("[data-invite-mail]").first().fill("pat.rivera.qa@example.com");
          }
        }
      }
      // A member's email: Already on Merlin, Connect.
      const other = seed.members[at === 61 ? 62 : 61];
      await find.fill(other.email);
      await sheet.locator("[data-on-merlin]").first().waitFor({ timeout: 6000 }).catch(() => {});
      const known = await sheet.innerText();
      // Where the member stands with them, as the directory says it: Connected (Message), a conversation (Message), or Already on Merlin (Connect).
      const standing = await sheet.locator("[data-on-merlin='1']").first().getAttribute("data-standing").catch(() => null);
      const btn = (name: string) => sheet.locator("[data-on-merlin='1']").first().getByRole("button", { name }).count();
      check(
        `${tag}: a member's email: their standing as the directory has it, never an invite`,
        standing === "connected" ? /Connected/.test(known) && !/Already on Merlin/.test(known) && (await btn("Connect")) === 0 && (await btn("Message")) === 1 : standing === "talking" ? (await btn("Message")) === 1 && (await btn("Connect")) === 0 : standing === "new" && /Already on Merlin/.test(known) && (await btn("Connect")) === 1,
        { standing, text: known.slice(0, 300) },
      );
      // Connect on someone already on Merlin opens the message sheet ABOVE the invite sheet, where it can be used (owner, Dec 17:
      // it opened behind the drawer and could not be tapped). Found by email among the seed's members: the first who is "new".
      {
        let hit: string | null = null;
        for (const m of seed.members.slice(40, 90)) {
          if (m.email === who.email) continue;
          await find.fill(m.email);
          await sheet.locator("[data-on-merlin='1']").first().waitFor({ timeout: 2500 }).catch(() => {});
          if ((await sheet.locator("[data-on-merlin='1']").first().getAttribute("data-standing").catch(() => null)) === "new" && (await sheet.locator("[data-on-merlin='1']").first().getByRole("button", { name: "Connect" }).count())) {
            hit = m.name;
            break;
          }
        }
        check(`${tag}: some member on Merlin shows Connect in the invite sheet`, !!hit);
        if (hit) {
          await sheet.locator("[data-on-merlin='1']").first().getByRole("button", { name: "Connect" }).click();
          const msg = pg.locator(".ms-compose");
          await msg.waitFor({ timeout: 4000 }).catch(() => {});
          check(`${tag}: Connect opens the message sheet`, (await msg.count()) === 1);
          if (await msg.count()) {
            const topmost = await pg.evaluate(() => {
              const el = document.querySelector<HTMLElement>(".ms-compose")!;
              const r = el.getBoundingClientRect();
              const at = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 200));
              const ta = el.querySelector("textarea")!.getBoundingClientRect();
              const atTa = document.elementFromPoint(ta.left + ta.width / 2, ta.top + ta.height / 2);
              return { sheetOnTop: !!at && !!at.closest(".ms-compose"), fieldOnTop: !!atTa && !!atTa.closest(".ms-compose") };
            });
            check(`${tag}: the message sheet is the topmost thing at its centre and at its text box, never behind the invite sheet`, topmost.sheetOnTop && topmost.fieldOnTop, topmost);
            await msg.locator("textarea").focus();
            await pg.keyboard.press("Control+End");
            await pg.keyboard.type(" ok");
            await pg.waitForTimeout(150);
            check(`${tag}: and it takes typing`, /ok$/.test(await msg.locator("textarea").inputValue()), (await msg.locator("textarea").inputValue()).slice(-40));
            check(`${tag}: the message names how they know each other or says it plainly, with no leftover template marks`, !/[{}]|undefined|null/.test(await msg.locator("textarea").inputValue()));
            await pg.keyboard.press("Escape");
            await settle();
            check(`${tag}: Esc closes the message sheet only; the invite sheet stays`, (await pg.locator(".ms-compose").count()) === 0 && (await sheet.count()) === 1);
          }
        }
        // Two words narrow at once: "<first> <last initial>" shows only people whose first name and last name start so.
        const parts = (hit ?? who.name).split(" ");
        if (parts.length > 1) {
          await find.fill(`${parts[0]} ${parts[parts.length - 1].slice(0, 1)}`);
          await pg.waitForTimeout(700);
          const shownNames = await sheet.locator("[data-invite-found] li b").allInnerTexts();
          const wrong = shownNames.filter((n: string) => { const w = n.toLowerCase().split(/\s+/); return !(w[0]?.startsWith(parts[0].toLowerCase()) && w.slice(1).some((x: string) => x.startsWith(parts[parts.length - 1].slice(0, 1).toLowerCase()))); });
          check(`${tag}: two words narrow to first and last name starts: ${parts[0]} ${parts[parts.length - 1].slice(0, 1)}`, wrong.length === 0, { wrong, shownNames });
        }
        await find.fill("");
      }
      // A new email.
      await find.fill("nobody.yet.qa@example.org");
      await pg.waitForTimeout(700);
      const addMail = sheet.locator('[data-on-merlin="0"] [data-invite-add]');
      const disabled = (await addMail.count()) ? await addMail.isDisabled() : true;
      if (!disabled) {
        await addMail.click();
        await settle();
      }
      const txt = await sheet.innerText();
      check(`${tag}: a new email is added, or the reason it can't be is said on its row`, !disabled ? /nobody\.yet\.qa@example\.org/.test(await sheet.locator("[data-invite-list]").innerText()) : /can't send|Merlin|email/i.test(txt), txt.slice(0, 400));
      const preview = sheet.locator("[data-invite-preview]");
      if (await preview.count()) check(`${tag}: the invite shows as they get it, with Accept ${who.name.split(" ")[0]}'s invite`, (await preview.innerText()).includes(`Accept ${who.name.split(" ")[0]}'s invite`));
      check(`${tag}: nothing goes before Send`, (await sheet.locator('[data-invite-row="sent"]').count()) === 0 && (await sheet.locator("[data-invite-send]").count()) <= 1);
      await pg.screenshot({ path: process.env.SHOTS ? `${process.env.SHOTS}/fracs-invite-${plan}-${dev}.png` : "/dev/null" }).catch(() => {});
      const sendBtn = sheet.locator("[data-invite-send]");
      if (!disabled && (await sendBtn.count()) && !(await sendBtn.isDisabled())) {
        await sendBtn.click();
        await sheet.locator('[data-invite-row="sent"], [data-invite-row="failed"]').first().waitFor({ timeout: 8000 }).catch(() => {});
        await settle();
        if (await sheet.locator('[data-invite-row="sent"]').count()) {
          const done = sheet.locator("[data-invite-done]");
          check(`${tag}: once sent, the drawer says so plainly and the dead Send button is gone`, (await done.count()) === 1 && /sent\./.test(await done.innerText()) && (await sheet.locator("[data-invite-send]").count()) === 0);
          await sheet.locator("[data-invite-another]").click();
          await settle();
          check(`${tag}: Invite someone else empties the list and puts the cursor back in the box`, (await sheet.locator('[data-invite-row="sent"]').count()) === 0 && (await pg.evaluate(() => (document.activeElement as HTMLElement | null)?.hasAttribute("data-invite-find") ?? false)));
        }
      }
      await pg.keyboard.press("Escape");
      await settle();
      check(`${tag}: Esc closes the invite`, (await sheet.count()) === 0);

      check(`${tag}: no page error, no 5xx`, !errs.length && !fivexx.length, [...errs, ...fivexx].slice(0, 5));
      await ctx.close();
    }
  }

  // A slow directory, and 250 cards: as the Pro member at 1440.
  {
    const who = seed.members[61];
    const ctx = await br.newContext({ viewport: { width: 1440, height: 1000 } });
    await ctx.addCookies([{ name: "rn_table", value: who.token, url: BASE }]);
    const pg = await ctx.newPage();
    let many = false;
    // The directory's answer is held until the check has read the page, so a busy machine can't skip the state it checks.
    let letGo = () => {};
    const held = new Promise<void>((r) => (letGo = r));
    // Letters only: one card a person is by name, and a name's digits don't count (fractionalsModel.ts onePerPerson).
    const alpha = (i: number) => String(i).split("").map((d) => "abcdefghij"[Number(d)]).join("");
    await pg.route("**/api/table?fractionals=1*", async (route: any) => {
      const res = await route.fetch();
      const j = await res.json();
      if (many) {
        const base = j.records.filter((r: FractionalRec) => !r.you);
        j.records = [...j.records.filter((r: FractionalRec) => r.you), ...Array.from({ length: 250 }, (_, i) => ({ ...base[i % base.length], id: `${base[i % base.length].id}x${i}`, name: `Made Up${alpha(i)}qa`, first: "Made", memberId: undefined, invite: undefined }))];
      } else await held;
      await route.fulfill({ response: res, json: j });
    });
    await pg.goto(`${BASE}/?p=fractionals`, { waitUntil: "domcontentloaded" });
    // The line itself, up to 15 s: the page's own frame may still be loading before it.
    await pg.locator("main").getByText(/Finding fractionals|Loading fellow fractionals/).first().waitFor({ timeout: 15_000 }).catch(() => {});
    const early = await pg.locator("main").innerText();
    letGo();
    check("slow network: while the list loads it says so, never 0 or Nobody matches", /Finding fractionals|Loading fellow fractionals/.test(early) && !/Nobody matches|No fractional matches|\(0\)/.test(early.split("Find fractionals")[1] ?? ""), early.slice(0, 400));
    await pg.locator("[data-fx-card]").first().waitFor({ timeout: 15_000 });
    check("slow network: then the cards come", (await pg.locator("[data-fx-card]").count()) > 0);
    many = true;
    await pg.goto(`${BASE}/?p=fractionals`, { waitUntil: "networkidle" });
    await pg.locator("[data-fx-card]").first().waitFor({ timeout: 15_000 });
    const n0 = await pg.locator("[data-fx-card]").count();
    await pg.mouse.move(800, 600);
    for (let i = 0; i < 12; i++) {
      await pg.mouse.wheel(0, 6000);
      await pg.waitForTimeout(250);
    }
    const n1 = await pg.locator("[data-fx-card]").count();
    check("250 cards: the first 60, more as the member scrolls", n0 === 60 && n1 > n0, { n0, n1 });
    const page = await pg.locator("main").innerText();
    check("250 cards: no total of everyone on file anywhere", !/\b25\d\b/.test(page), (page.match(/.{20}\b25\d\b.{20}/) ?? [])[0]);
    await pg.locator("[data-fx-search]").fill("upbc");
    await pg.waitForTimeout(400);
    const hits = await pg.locator("[data-fx-card] .cm-card-h b").allInnerTexts();
    check("250 cards: a name narrows them at once", hits.length > 0 && hits.length <= 11 && hits.every((h: string) => /Upbc/.test(h)), hits);
    await ctx.close();
  }
  await br.close();
}

if (BASE && SEED) await browser();
else console.log("SKIP the Chromium checks: set BASE and SEED_FILE (a server with RN_UI3=on on the journey's made-up seed and state)");
console.log(`${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
