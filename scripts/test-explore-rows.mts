/**
 * People, Seats and the Full table on Companies: taps that go where they say (owner's walk, Dec 31, 2026). On People the company's
 * name opens the company and the rest of the row the person; Back from Full table is Companies as it was left; a price never sits
 * over a long company name; a header that sorts always moves the rows when they read differently, and never vanishes from under the click.
 *
 *   npm run build && PORT=4933 npx tsx scripts/test-explore-rows.mts
 *   READY_ROOT=<another build> runs it on that build        SHOTS=<folder> keeps pictures
 *
 * Every person and company is invented (homeLoopWorld.mts, and the long names below).
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import * as W from "./homeLoopWorld.mts";
import { nap, rig } from "./readyRig.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
type P = any;
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const LONG = ["Alderbrook Labs of the Northern Harbor", "Birchwell Software and Systems Group", "Coppervale Health Partners of Denver", "Dunmere Freight and Logistics Company", "Harborline Data and Analytics Works", "Juniper Field Learning Collective", "Kestrel Bio Research Laboratories", "Larkfield Energy Storage Holdings", "Millbrook AI Tooling for Hospitals", "Norwood Dental Supply Cooperative"];
const PEOPLE = ["Vera Tran", "Marcus Bell", "Renee Oduya", "Dana Whitfield"];

const r = await rig("explore-rows", Number(process.env.PORT ?? 4933), {
  world: (_s, seed) => {
    LONG.forEach((name, k) => {
      const id = `c_xr${k}`;
      seed.companies.push({ id, fields: { name, website: `xr${k}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", businessModel: "B2B", hq: "Denver, CO" } });
      seed.engagements.push({ id: `e_xr${k}`, companyId: id, verified: true, fields: { source: k % 2 ? "Seat scan" : "Member success story", role: "Fractional VP of Sales", function: "Sales", type: "Fractional", status: "Ended", start: "2025-03", end: "2026-09", operator: PEOPLE[(k + 1) % 4] } });
      // No email or phone is open to anyone. Some are on file, some can be added.
      seed.contacts.push({ id: `p_xr${k}`, companyId: id, fields: { name: PEOPLE[k % 4], title: "CEO", relationship: "Decision maker", ...(k % 3 ? { email: `p${k}@xr${k}.example` } : {}), ...(k % 2 ? { phone: "+1 555 010 0000" } : {}), ...(k % 4 ? { linkedin: `https://www.linkedin.com/in/made-up-${k}` } : {}) } });
    });
    // More people than one page shows, with nothing on file to reach them by.
    for (let k = 0; k < 60; k++) seed.contacts.push({ id: `p_xm${k}`, companyId: "c_xr9", fields: { name: `${PEOPLE[k % 4].split(" ")[0]} Extramade${k}`, title: "VP Sales", relationship: "Worked with" } });
  },
});
const ROW = "tr[data-row]";
const table = async (who: W.Who, t: "people" | "seats", o = {}): Promise<P> => {
  const p = await r.open(W.TOK[who], `/?p=table&t=${t}`, o);
  if (t === "people") await p.getByRole("tab", { name: /^Everyone/ }).first().click();
  await p.locator(ROW).nth(2).waitFor();
  await nap(700);
  return p;
};
const shot = (p: P, n: string) => SHOTS && p.screenshot({ path: path.join(SHOTS, `${n}.png`) });
const ats = (p: P) => new URL(p.url()).searchParams;
const step = async (name: string, go: () => Promise<void>) => {
  try {
    await go();
  } catch (e) {
    r.check(name, false, String((e as Error).message).slice(0, 400));
  }
};

/* ---------- People: the company's name ---------- */
for (const who of ["LONG", "TRIAL"] as const)
  await step(`People, ${who}: the company's name opens the company`, async () => {
    const p = await table(who, "people");
    await p.getByRole("tab", { name: /^Decision makers/ }).first().click();
    await p.locator(ROW).filter({ hasText: "Birchwell Software" }).first().waitFor();
    const row = p.locator(ROW).filter({ hasText: "Birchwell Software" }).first();
    await shot(p, `people-${who.toLowerCase()}`);
    // Where the eye reads the name, not the middle of the cell.
    await row.locator(".wb-td-co .tp-co-name").first().click({ position: { x: 30, y: 8 } });
    await r.until(() => !!ats(p).get("c"), 4000);
    await nap(800);
    r.check(`People, ${who}: the company's name opens the company`, !!ats(p).get("c") && /Birchwell/.test(await p.locator("main").first().innerText()), p.url());
    r.check(`People, ${who}: and not the person too`, (await p.locator('.ppl-bubble:visible, [role="dialog"][aria-label*="Marcus"]:visible').count()) === 0);
    if (ats(p).get("c")) await p.goBack();
    else await p.keyboard.press("Escape");
    await p.locator(ROW).filter({ hasText: "Birchwell Software" }).first().waitFor();
    await nap(500);
    const opened = p.url();
    await p.locator(ROW).filter({ hasText: "Birchwell Software" }).first().locator("td").nth(2).click({ position: { x: 5, y: 5 } });
    await nap(700);
    r.check(`People, ${who}: the rest of the row still opens the person`, !ats(p).get("c") && (await p.locator('[role="dialog"]:visible').count()) > 0, [opened, p.url()]);
    r.check(`People, ${who}: no button sits inside a link`, (await p.locator("main a button").count()) === 0);
    await p.context().close();
  });

/* ---------- the search finds a name on screen ---------- */
await step("People, TRIAL: a company named on screen is found by its name", async () => {
  const p = await table("TRIAL", "people");
  const named = await p.locator(`${ROW} .locked-name-shown`).first().evaluate((e: Element) => e.firstChild!.textContent!.trim());
  await p.getByPlaceholder("Search a name, company or title").first().fill(named.toLowerCase());
  await nap(900);
  const all = await p.locator(`${ROW} .wb-td-co`).allInnerTexts();
  r.check("People, TRIAL: a company named on screen is found by its name", all.length > 0 && all.every((x: string) => x.includes(named)), [named, all.length]);
  await p.context().close();
});
await step("People, FREE: a locked company is never found by its name", async () => {
  const p = await table("FREE", "people");
  await p.getByPlaceholder("Search a name, company or title").first().fill("Norwood");
  await nap(900);
  r.check("People, FREE: a locked company is never found by its name", (await p.locator(ROW).count()) === 0, await p.locator(ROW).count());
  await p.context().close();
});

/* ---------- a long name and its price ---------- */
for (const t of ["people", "seats"] as const)
  await step(`${t}: the price never sits over a long name`, async () => {
    const p = await table("TRIAL", t);
    const over = await p.evaluate(() =>
      [...document.querySelectorAll("tr[data-row] .tp-co-price")].flatMap((e) => {
        const name = e.parentElement!.querySelector(".locked-name") as HTMLElement;
        const cell = e.closest("td")!.getBoundingClientRect();
        const [a, b] = [name.getBoundingClientRect(), e.getBoundingClientRect()];
        // The letters run on past their box unless the box cuts them.
        const end = getComputedStyle(name).overflowX === "visible" ? a.left + name.scrollWidth : a.right;
        return [{ name: name.innerText.slice(0, 40), over: Math.round(end - b.left), out: Math.round(b.right - cell.right) }];
      }),
    );
    r.check(`${t}: there are long names with a price beside them`, over.filter((x: any) => x.name.length > 30).length >= 5, over);
    r.check(`${t}: the price never sits over a long name, or outside its cell`, over.every((x: any) => x.over <= 0 && x.out <= 0), over.filter((x: any) => x.over > 0 || x.out > 0));
    r.check(`${t}: the whole name is in the tip`, (await p.locator(`${ROW} .tp-hidden-name[title^="Birchwell Software and Systems Group"]`).count()) > 0);
    await shot(p, `${t}-trial-names`);
    await p.context().close();
  });

/* ---------- headers ---------- */
/** One click on a header: the rows in order, and what aria-sort says. */
const click = async (p: P, head: string) => {
  await p.locator("main thead .sh-btn").filter({ hasText: new RegExp(`^${head}$`) }).first().click({ timeout: 4000 });
  await nap(350);
  return p.evaluate((h: string) => {
    const ths = [...document.querySelectorAll("main thead th")] as HTMLElement[];
    const k = ths.findIndex((x) => x.innerText.trim() === h);
    return { aria: k < 0 ? "gone" : ths[k].getAttribute("aria-sort"), rows: [...document.querySelectorAll("tr[data-row]")].map((x) => (x as HTMLElement).dataset.row).join(), says: k < 0 ? [] : [...document.querySelectorAll("tr[data-row]")].map((x) => (x.children[k] as HTMLElement).innerText.replace(/\s+/g, " ").trim()) };
  }, head);
};
/** Rows that say the same thing sit together: each wording starts once. */
const runs = (says: string[]) => says.filter((x, k) => k === 0 || says[k - 1] !== x).length;
for (const head of ["Email", "Phone", "Public profile"])
  await step(`People: ${head} sorts by what its cells say`, async () => {
    const p = await table("LONG", "people");
    const [one, two] = [await click(p, head), await click(p, head)];
    const kinds = new Set(one.says).size;
    r.check(`People: ${head} reads more than one way here`, kinds > 1, one.says);
    r.check(`People: ${head}, one click puts the same words together`, runs(one.says) <= kinds + 1, one.says);
    r.check(`People: ${head}, the second click turns the order around`, one.rows !== two.rows && one.aria !== two.aria && !!two.aria, [one.says, two.says]);
    if (head === "Public profile") r.check("People: the Sort line says it in words", /missing first/i.test(await p.locator("main button:visible").filter({ hasText: /^Sort/ }).first().innerText()));
    // The member's own emails stay on top, so Email never fills a page with blanks here.
    if (head !== "Email") r.check(`People: ${head} is still there with a page of blanks on top`, two.aria !== "gone" && two.says.length >= 50 && two.says.every((x) => /\+ Add|No value/.test(x)), [two.aria, two.says.length, [...new Set(two.says)]]);
    if (head === "Email") await shot(p, "people-email-sorted");
    await p.context().close();
  });
/* ---------- Full table and back ---------- */
for (const [w, h] of [[1440, 900], [390, 844]])
  await step(`Full table (${w}): Back is Companies`, async () => {
    const p = await r.open(W.TOK.LONG, "/", { w, h });
    await p.waitForTimeout(1200);
    const home = await p.locator("h1:visible").first().innerText().catch(() => "");
    // From another page of Merlin, as a member gets there.
    await p.evaluate(() => (document.querySelector('a[href*="p=table"], [data-page="table"]') as HTMLElement | null)?.click());
    if (!(await r.until(() => ats(p).get("p") === "table", 2500))) await p.goto(`${r.BASE}/?p=table`);
    const full = () => p.getByRole("button", { name: /Full table/ }).locator("visible=true").first();
    const back = () => p.getByRole("button", { name: "Back to Companies" });
    const isList = () => r.until(async () => (await back().count()) === 0 && (await full().count()) > 0 && ats(p).get("p") === "table", 6000);
    for (const [how, go] of [["the browser's Back", () => p.goBack()], ["Back to Companies", () => back().first().click()]] as [string, () => Promise<void>][]) {
      await full().click();
      await back().waitFor();
      await go();
      r.check(`Full table (${w}): ${how} is Companies`, await isList(), [home, p.url()]);
    }
    await p.goForward();
    r.check(`Full table (${w}): Forward is the table again`, await r.until(async () => (await back().count()) > 0, 6000), p.url());
    await p.reload();
    await back().waitFor();
    await back().first().click();
    r.check(`Full table (${w}): after a reload, Back to Companies still is`, await isList(), p.url());
    await p.context().close();
  });

r.check("nothing broke on the page", r.errors.length === 0, r.errors.slice(0, 3));
process.exit((await r.end()) ? 1 : 0);
