/**
 * People and Seats as a table or cards (RN_TABLES2), beside the Companies page (owner, Dec 31, 2026). All three pages reach their
 * table in one tap, for Pro, Free and a new member; the choice is kept page by page; what opens over the page opens in the middle
 * of the screen, across and up and down; a contact of the member's own shows where it came from; no next step does nothing; and
 * with the switch off both pages are as they were.
 *
 *   npm run build && PORT=4934 npx tsx scripts/test-tables2.mts
 *   SHOTS=<folder> keeps pictures
 *
 * Every person and company is invented (homeLoopWorld.mts, and the ones below).
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import * as W from "./homeLoopWorld.mts";
import { nap, rig } from "./readyRig.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
type P = any;
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PORT = Number(process.env.PORT ?? 4934);
const DAY = 86_400_000;
const CO = ["Alderbrook Labs", "Birchwell Software", "Coppervale Health", "Dunmere Freight", "Harborline Data", "Juniper Field", "Kestrel Bio", "Larkfield Energy", "Millbrook AI", "Norwood Dental", "Pinecrest Labs"];
const FN = ["Sales", "Marketing", "Finance", "RevOps"];
const REL = ["Decision maker", "Hiring for the seat", "Reported to"];
const mon = (t0: number, back: number) => new Date(t0 - back * 30.4 * DAY).toISOString().slice(0, 7);
const email = (n: string) => `${n.toLowerCase().replace(/[^a-z]+/g, ".")}@people.example`;
/** Who decides at each company, in its order above. */
const BOSS = ["Renee Oduya", "Marcus Bell", "Vera Tran", "Dana Whitfield", "Renee Bell", "Marcus Tran", "Vera Oduya", "Dana Bell", "Renee Whitfield", "Marcus Oduya", "Vera Whitfield"];

const world = async (s: any, seed: any, t0: number) => {
  const SEAL = (await import("../lib/google/crypto")).seal;
  const iso = (d: number) => new Date(t0 - d * DAY).toISOString();
  CO.forEach((name, k) => {
    const id = `c_t${k}`;
    seed.companies.push({ id, fields: { name, website: `t${k}.example`, industry: "SaaS", employees: ["11–50", "51–200", "201–500"][k % 3], revenue: "$5M–$20M", businessModel: "B2B", hq: "Denver, CO" } });
    const ended = k % 3 !== 1;
    seed.engagements.push({
      id: `e_t${k}`, companyId: id, verified: k % 2 === 0,
      fields: {
        source: k % 2 ? "Seat scan" : "Member success story", role: `Fractional ${["VP Sales", "CMO", "CFO", "Head of RevOps"][k % 4]}`, function: FN[k % 4], type: ["Fractional", "Interim"][k % 2], status: ended ? "Ended" : "Active", start: mon(t0, 14 + k),
        ...(ended ? { end: mon(t0, 1 + (k % 3)) } : {}), ...(k % 4 === 3 ? {} : { operator: ["Dana Whitfield", "Vera Tran", "Marcus Bell"][k % 3] }), ...(k % 3 ? { rate: `$${7 + k},000 / month`, hours: String(10 + k) } : {}), ...(k % 2 ? { reason: "New market" } : {}),
      },
    });
    seed.contacts.push({ id: `p_t${k}`, engagementId: `e_t${k}`, companyId: id, fields: { name: BOSS[k], title: ["CEO", "COO", "CFO"][k % 3], relationship: REL[k % 3], ...(k % 3 === 1 ? { email: email(BOSS[k]) } : {}), ...(k % 4 === 0 ? { phone: "+1 555 010 0000" } : {}), ...(k % 2 ? { linkedin: `https://www.linkedin.com/in/made-up-${k}` } : {}) } });
  });
  // More rows than one page shows.
  for (let k = 0; k < 60; k++) seed.contacts.push({ id: `p_tm${k}`, companyId: `c_t${k % 11}`, fields: { name: `${["Vera", "Marcus", "Renee", "Dana"][k % 4]} Extramade${k}`, title: "VP Sales", relationship: k % 2 ? "Worked with" : "Decision maker" } });
  // LONG knows four of them: one in Google, one in LinkedIn, one in both, one typed by hand.
  const row = (k: number, at: string) => ({ f: BOSS[k].split(" ")[0], l: BOSS[k].split(" ")[1], c: CO[k], p: "CEO", d: at, u: `made-up-known-${k}` });
  const met = (k: number, src: string) => ({ domain: `t${k}.example`, meetings: 5, first: iso(120).slice(0, 10), last: iso(10 + k).slice(0, 10), people: [{ key: `boss${k}@t${k}.example`, email: `boss${k}@t${k}.example`, name: BOSS[k], title: "CEO", meetings: 5, months: 3, both: true, emails: 8, first: iso(120).slice(0, 10), last: iso(10 + k).slice(0, 10), src: [src], ...(src === "claude" ? { app: "claude" } : {}) }] });
  const L = W.ID.LONG;
  s.paths[L].linkedin.rows = [...s.paths[L].linkedin.rows, row(1, "2024-02-01"), row(2, "2024-02-01")];
  s.network[L] = {
    ...s.network[L],
    google: { token: SEAL("made-up"), email: "jordan.loop@example.com", status: "ok", scopes: ["https://www.googleapis.com/auth/calendar.events.readonly"], connectedAt: iso(5), syncedAt: iso(0) },
    cal: { ...s.network[L].cal, companies: { ...s.network[L].cal.companies, c_t0: met(0, "calendar"), c_t1: met(1, "calendar"), c_t2: met(2, "calendar") } },
    claude: { at: iso(1), companies: { c_t4: met(4, "claude") }, unmatched: 0, real: 0, saves: [iso(1)], named: [] },
  };
  s.unlocks = { ...s.unlocks, "c_t1.identity": [W.ID.FREE] };
};

const WHO = [["Pro", "LONG"], ["Free", "FREE"], ["New member", "DAY1"]] as const;
const PAGES = ["companies", "people", "seats"] as const;
const ROW = "tr[data-row]";
const r = await rig("tables2", PORT, { env: { RN_TABLES2: "1", RN_NEED: "1", RN_HOME4: "1" }, world });
const shot = (p: P, n: string) => SHOTS && p.screenshot({ path: path.join(SHOTS, `${n}.png`) });
const step = async (name: string, go: () => Promise<void>) => {
  try {
    await go();
  } catch (e) {
    r.check(name, false, String((e as Error).message).slice(0, 500));
  }
};
const face = (p: P, l: "Cards" | "Table") => p.locator(".cg3-face").getByRole("button", { name: l });
const go = async (who: W.Who, t: string, o = {}): Promise<P> => {
  const p = await r.open(W.TOK[who], `/?p=table&t=${t}`, o);
  p.setDefaultTimeout(15_000);
  await p.locator(".cg3-face").waitFor();
  await p.locator(`${ROW}, .cg3-card, [data-empty], .t2-connect`).first().waitFor();
  await nap(700);
  return p;
};
/** How far the middle of a window is from the middle of the screen. */
const off = (p: P, sel: string) => p.locator(sel).last().evaluate((x: Element) => { const b = x.getBoundingClientRect(); return [Math.round(b.left + b.width / 2 - innerWidth / 2), Math.round(b.top + b.height / 2 - innerHeight / 2), Math.round(b.top), Math.round(innerHeight - b.bottom)]; });
const centered = ([x, y, top, bottom]: number[]) => Math.abs(x) <= 9 && Math.abs(y) <= 2 && top >= 0 && bottom >= 0;

/* ---------- one tap to the table, and the choice is kept page by page ---------- */
for (const [say, who] of WHO)
  await step(`${say}: the table in one tap`, async () => {
    for (const t of PAGES) {
      const p = await go(who, t);
      if (t !== "companies") r.check(`${say}, ${t}: opens on the table`, (await p.locator(ROW).count()) > 0);
      await face(p, "Cards").click();
      await p.locator(".cg3-card").first().waitFor();
      await shot(p, `${t}-cards-${who.toLowerCase()}`);
      await face(p, "Table").click();
      r.check(`${say}, ${t}: one tap on Table shows the table`, await r.until(async () => (await p.locator(ROW).count()) > 0 && (await p.locator(".cg3-card").count()) === 0));
      await nap(300);
      await shot(p, `${t}-table-${who.toLowerCase()}-1440`);
      r.check(`${say}, ${t}: the page never scrolls sideways`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (t !== "companies") r.check(`${say}, ${t}: every column fits at 1440`, await p.evaluate(() => { const x = document.querySelector(".cg3-scroll")!; return x.scrollWidth <= x.clientWidth + 1; }), await p.evaluate(() => { const x = document.querySelector(".cg3-scroll")!; return [x.scrollWidth, x.clientWidth]; }));
      await p.context().close();
      if (t !== "companies" && SHOTS) {
        const wide = await go(who, t, { w: 2000, h: 1000 });
        await shot(wide, `${t}-table-${who.toLowerCase()}-2000`);
        await wide.context().close();
      }
    }
  });
await step("the choice is kept page by page", async () => {
  const p = await go("LONG", "people");
  await face(p, "Cards").click();
  await p.locator(".cg3-card").first().waitFor();
  await p.goto(`${r.BASE}/?p=table&t=seats`);
  await p.locator(ROW).first().waitFor();
  r.check("cards on People leaves Seats a table", (await p.locator(".cg3-card").count()) === 0);
  await p.goto(`${r.BASE}/?p=table&t=people`);
  await p.locator(".cg3-card").first().waitFor();
  r.check("People is still cards after leaving it", (await p.locator(ROW).count()) === 0);
  await p.context().close();
});

/* ---------- the logos of where a contact came from ---------- */
await step("the source logos", async () => {
  const p = await go("LONG", "people");
  await p.getByRole("tab", { name: /^People I Know/ }).click();
  await p.locator(ROW).first().waitFor();
  await nap(500);
  await shot(p, "people-known-long-1440");
  const says = async (name: string) => p.locator(ROW).filter({ hasText: name }).first().evaluate((x: Element) => [...x.querySelectorAll('td[data-col="know"] [aria-label], td[data-col="know"] img[alt]')].map((y) => y.getAttribute("aria-label") ?? y.getAttribute("alt")).filter(Boolean).join("|"));
  r.check("a contact from Google shows Google", /^From Google$/.test(await says("Renee Oduya")), await says("Renee Oduya"));
  r.check("a contact in both shows both", /^From Google and LinkedIn$/.test(await says("Marcus Bell")), await says("Marcus Bell"));
  r.check("a contact Claude saved shows Claude", /^From Claude$/.test(await says("Renee Bell")), await says("Renee Bell"));
  await p.context().close();
});

await step("a disconnected source", async () => {
  // CAL's Google has to be connected again: the same contact, without the logo.
  const p = await go("CAL", "people");
  await p.getByLabel("Search people").fill("Lena Ortiz");
  const label = () => p.locator(`${ROW} td[data-col="know"]`).first().evaluate((x: Element) => [...x.querySelectorAll("[aria-label], img[alt]")].map((y) => y.getAttribute("aria-label") ?? y.getAttribute("alt")).filter(Boolean).join("|"));
  r.check("Google disconnected: no Google logo, and LinkedIn stays", await r.until(async () => (await label()) === "From LinkedIn"), await label());
  await p.context().close();
});

/* ---------- what opens is in the middle, and every next step does something ---------- */
await step("a person opens in the middle", async () => {
  const p = await go("LONG", "people");
  await p.getByRole("tab", { name: "Everyone" }).click();
  await p.getByLabel("Search people").fill("Marcus Bell");
  const row = p.locator(ROW).filter({ hasText: "Marcus Bell" }).first();
  await row.waitFor();
  await row.locator("button.t2-who").click();
  await p.locator(".ui3 .pc").waitFor();
  await nap(500);
  const o = await off(p, ".ui3 .pc");
  r.check("People: the person opens in the middle of the screen", centered(o), o);
  await shot(p, "person-open-1440");
  await p.keyboard.press("Escape");
  await row.locator(".cg3-co").first().click();
  r.check("People: the company's name opens the company", await r.until(() => !!new URL(p.url()).searchParams.get("c")));
  await p.context().close();
});
await step("a seat opens in the middle", async () => {
  for (const [w, h] of [[1440, 900], [2000, 1100]]) {
    const p = await go("LONG", "seats", { w, h });
    await p.getByLabel("Search seats").fill("Birchwell");
    const row = p.locator(ROW).filter({ hasText: "Birchwell Software" }).first();
    await row.waitFor();
    await row.locator("button.t2-who").first().click();
    await p.locator(".t2-win").waitFor();
    await nap(400);
    const o = await off(p, ".t2-win");
    r.check(`Seats at ${w}: the seat opens in the middle of the screen`, centered(o), o);
    r.check(`Seats at ${w}: it names the person on it, with their next step`, (await p.locator(".t2-win .t2-pr").filter({ hasText: "Marcus Bell" }).locator("button, a").count()) > 1);
    await shot(p, `seat-open-${w}`);
    await p.locator(".t2-win .t2-pr button.t2-who").first().click();
    await p.locator(".ui3 .pc").waitFor();
    await nap(400);
    r.check(`Seats at ${w}: the person opens over the seat, in the middle`, centered(await off(p, ".ui3 .pc")) && (await p.locator(".ui3 .pc").evaluate((x: Element) => { const b = x.getBoundingClientRect(); return x.contains(document.elementFromPoint(b.left + b.width / 2, b.top + 20)); })));
    await shot(p, `seat-person-${w}`);
    await p.keyboard.press("Escape");
    await nap(300);
    r.check(`Seats at ${w}: Escape closes the person and leaves the seat`, (await p.locator(".ui3 .pc").count()) === 0 && (await p.locator(".t2-win").count()) === 1);
    await p.keyboard.press("Escape");
    await nap(300);
    r.check(`Seats at ${w}: and once more closes the seat`, (await p.locator(".t2-win").count()) === 0);
    await p.context().close();
  }
});
for (const [say, who] of WHO)
  for (const t of ["people", "seats"] as const)
    await step(`${say}, ${t}: the next steps`, async () => {
      const p = await go(who, t);
      const acts: string[] = await p.locator(`${ROW} [data-t2-act]`).evaluateAll((xs: Element[]) => [...new Set(xs.map((x) => x.getAttribute("data-t2-act")!))]);
      r.check(`${say}, ${t}: every row has one next step`, await p.evaluate(() => [...document.querySelectorAll("tr[data-row]")].every((x) => x.lastElementChild!.querySelectorAll("button, a").length === 1)));
      for (const a of acts) {
        const before = await p.evaluate(() => `${location.href}|${document.querySelectorAll('[role=dialog], [role=status], [role=alert]').length}|${document.body.innerText.length}`);
        await p.locator(`${ROW} [data-t2-act="${a}"]`).first().click();
        r.check(`${say}, ${t}: "${a}" does something`, await r.until(async () => (await p.evaluate(() => `${location.href}|${document.querySelectorAll('[role=dialog], [role=status], [role=alert]').length}|${document.body.innerText.length}`)) !== before));
        await nap(500);
        await shot(p, `next-${t}-${who.toLowerCase()}-${a}`);
        await p.goto(`${r.BASE}/?p=table&t=${t}`);
        await p.locator(ROW).first().waitFor();
        await nap(500);
      }
      await p.context().close();
    });

/* ---------- the Tools menu and the filters: whole on screen ---------- */
await step("tools and filters", async () => {
  const p = await go("LONG", "seats");
  await p.locator(".cg3-rt").getByRole("button", { name: /^Tools/ }).click();
  await nap(300);
  r.check("Tools: nothing in the menu is cut off", await p.evaluate(() => { const m = document.querySelector(".t2-tools")!.closest(".cg3-pop")!.getBoundingClientRect(); return [...document.querySelectorAll(".t2-tools button, .t2-tools input, .t2-tools textarea")].every((x) => { const b = x.getBoundingClientRect(); return b.left >= m.left && b.right <= m.right; }); }));
  await shot(p, "seats-tools-1440");
  await p.keyboard.press("Escape");
  await p.locator(".cg3-filters").getByRole("button", { name: /^Company/ }).click();
  await p.locator(".t2-win .t2-x").waitFor();
  r.check("Filters: the X is on top and can be tapped", await p.evaluate(() => { const x = document.querySelector(".t2-win .t2-x")!; const b = x.getBoundingClientRect(); return x.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)); }));
  await shot(p, "seats-filters-1440");
  await p.locator(".t2-win .t2-x").click();
  r.check("  and it closes them", await r.until(async () => (await p.locator(".t2-win").count()) === 0));
  await p.context().close();
});

/* ---------- picked rows, sorting, a phone ---------- */
await step("a hidden row picked", async () => {
  // Free: a hidden row that is picked opens one window, in the middle, with the unlock and its price and nothing else to press.
  const f = await go("FREE", "people");
  await f.locator(`${ROW}`).filter({ hasText: "Name hidden" }).first().locator(".t2-bx").click();
  await f.locator(".t2-pk").getByRole("button", { name: "Unlock", exact: true }).click();
  const w = f.locator(".t2-win");
  await w.waitFor();
  const btns = (await w.locator(".wb-selbar button:visible").allInnerTexts()).map((x) => x.trim());
  r.check("Free, a hidden row picked: one button, the unlock and its price", btns.length === 1 && /^Open 1 company · 3 credits$/.test(btns[0]), btns);
  await shot(f, "people-unlock-picked-1440");
  await f.context().close();
});
await step("picked rows", async () => {
  const p = await go("LONG", "seats");
  await p.locator(`${ROW} .t2-bx`).nth(0).click();
  await p.locator(`${ROW} .t2-bx`).nth(1).click();
  r.check("two ticks: the bar says 2 selected", /2 selected/.test(await p.locator(".t2-pk").innerText()));
  await shot(p, "seats-picked-1440");
  await p.getByRole("tab", { name: "Recently Ended" }).click();
  r.check("another tab clears what was picked", await r.until(async () => (await p.locator(".t2-pk").count()) === 0));
  await p.locator(ROW).first().waitFor();
  r.check("Recently Ended lists only seats that ended", await p.evaluate(() => [...document.querySelectorAll('tr[data-row] td[data-col="end"]')].every((x) => !/Still going|Open role/.test((x as HTMLElement).innerText))));
  await p.locator("thead .sh-btn").filter({ hasText: "Company" }).click();
  await nap(300);
  await shot(p, "seats-sorted-1440");
  const names = await p.locator(`${ROW} td[data-col="company"]`).allInnerTexts();
  r.check("a heading sorts the list", names.join() === [...names].sort((a, b) => a.localeCompare(b)).join() || names.join() === [...names].sort((a, b) => b.localeCompare(a)).join(), names);
  await p.context().close();
});
for (const t of ["people", "seats"] as const)
  await step(`a phone, ${t}`, async () => {
    const p = await go("LONG", t, { w: 390, h: 844 });
    await shot(p, `${t}-phone-cards`);
    r.check(`a phone, ${t}: cards first, nothing wider than the screen`, (await p.locator(".cg3-card").count()) > 0 && (await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)));
    r.check(`a phone, ${t}: every button is 44px tall`, await p.evaluate(() => [...document.querySelectorAll(".t2 button, .t2 .t2-find")].filter((x) => x.getClientRects().length).every((x) => x.getBoundingClientRect().height >= 43.5)), await p.evaluate(() => [...document.querySelectorAll(".t2 button, .t2 .t2-find")].filter((x) => x.getClientRects().length && x.getBoundingClientRect().height < 43.5).map((x) => `${x.textContent} ${x.getBoundingClientRect().height}`).slice(0, 5)));
    await face(p, "Table").click();
    r.check(`a phone, ${t}: one tap to the table`, await r.until(async () => (await p.locator(ROW).count()) > 0));
    await shot(p, `${t}-phone-table`);
    await p.context().close();
  });
r.check("no error on any page", r.errors.length === 0, r.errors);
let failed = await r.end();

/* ---------- switched off, and "owner" for a member who is not one ---------- */
for (const [say, env] of [["off", {}], ["owner only, another member", { RN_TABLES2: "owner" }]] as const) {
  const x = await rig(`tables2, ${say}`, PORT + 1, { env: { RN_NEED: "1", RN_HOME4: "1", ...env }, world });
  try {
    for (const t of ["people", "seats"]) {
      const p = await x.open(W.TOK.LONG, `/?p=table&t=${t}`);
      await p.locator(ROW).first().waitFor();
      x.check(`${t}: the page as it was`, (await p.locator(".cg3.t2, .cg3-face").count()) === 0 && (await p.locator(".wb-host, .wb-list, .wb-scroll").count()) > 0);
      await p.context().close();
    }
    const me = await x.call(W.TOK.LONG, "GET", "/api/table");
    const known = await x.call(W.TOK.LONG, "GET", "/api/paths?known=1");
    x.check("nothing about it is sent", !!me.j.me && !/"tables2"/.test(JSON.stringify(me.j)) && !/"marks"/.test(JSON.stringify(known.j)));
  } catch (e) {
    // Said as a failure, so the server below is always closed.
    x.check(`${say}: every page opened`, false, String((e as Error).message).slice(0, 300));
  }
  failed += await x.end();
}
process.exit(failed ? 1 : 0);
