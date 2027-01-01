/**
 * Companies in Money and in Deals (owner, Dec 30, 2026): "+ Add a deal" beside "+ Add a client", a logo and a website behind every
 * name, a name that opens its company and never does nothing, "Change company", and one look for every Add on the facts card. The
 * built app in a browser, on made-up members (scripts/biWorld.mts).
 *
 *   npm run build && MN_PORT=4915 npx tsx scripts/test-money-names.mts
 *   MN_WALK=names    only the walks with this in their name
 *   MN_SHOT=<folder> a picture of each step
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BI_DAY, addBoard } from "./biWorld.mts";
import { chromium, moneyApp } from "./moneyApp.mts";
import { moneyMember } from "./moneyWorld.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, saw?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok && saw !== undefined) console.log(`     saw ${JSON.stringify(saw)?.slice(0, 500)}`);
};
const PORT = Number(process.env.MN_PORT ?? 4915);
const SHOT = process.env.MN_SHOT;
if (SHOT) mkdirSync(SHOT, { recursive: true });
const KEY = "biDrawn";

/** A plain colored square, as the icon of a made-up website. */
const png = (await import("node:zlib")).default;
function square(r: number, g: number, b: number): string {
  const crcOf = (buf: Buffer) => {
    let c = ~0;
    for (const x of buf) for (let k = ((c ^= x), 0); k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    return ~c >>> 0;
  };
  const chunk = (t: string, d: Buffer) => {
    const body = Buffer.concat([Buffer.from(t), d]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(d.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crcOf(body), body.length + 4);
    return out;
  };
  const N = 64;
  const head = Buffer.alloc(13);
  head.writeUInt32BE(N, 0), head.writeUInt32BE(N, 4), (head[8] = 8), (head[9] = 2);
  const row = Buffer.concat([Buffer.from([0]), ...Array.from({ length: N }, (_, i) => Buffer.from(i > 16 && i < 48 ? [255, 255, 255] : [r, g, b]))]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", png.deflateSync(Buffer.concat(Array(N).fill(row)))), chunk("IEND", Buffer.alloc(0))]).toString("base64");
}

function world(dir: string) {
  addBoard(dir, KEY);
  const file = (n: string) => path.join(dir, n);
  const seed = JSON.parse(readFileSync(file("intel-seed.json"), "utf8"));
  const state = JSON.parse(readFileSync(file("intel.json"), "utf8"));
  const co = (id: string, name: string, website?: string) => seed.companies.push({ id, fields: { name, ...(website ? { website } : {}), industry: "SaaS", hq: "Denver, CO" } });
  co("c_mncoppervale", "Coppervale Health", "coppervalehealth.example");
  co("c_mnnorwood", "Norwood Dental");
  co("c_mnbirch2", "Birchmoor Foods", "birchmoorfoods.example");
  // Two are linked to their company, one of them with no website. The third is only a name, as one typed long ago is.
  const [a, b] = state.money[moneyMember(KEY)].clients;
  (a.companyId = "c_mncoppervale"), (b.companyId = "c_mnnorwood");
  state.flags = { ...state.flags, lostNamed: true };
  writeFileSync(file("intel-seed.json"), JSON.stringify(seed));
  writeFileSync(file("intel.json"), JSON.stringify(state));
  mkdirSync(file("icons"), { recursive: true });
  [
    ["coppervalehealth.example", 176, 92, 48],
    ["birchmoorfoods.example", 60, 120, 70],
    ["harborlinedata.example", 40, 88, 160],
    ["larkfieldenergy.example", 210, 160, 30],
    ["kvqdigital.example", 120, 60, 160],
    ["norwooddental.example", 30, 130, 150],
  ].forEach(([domain, r, g, bl]) => writeFileSync(file(`icons/${createHash("sha256").update(String(domain)).digest("hex").slice(0, 32)}.json`), JSON.stringify({ domain, at: `${BI_DAY}T10:00:00.000Z`, type: "image/png", b64: square(r as number, g as number, bl as number), rules: 4 })));
}

const br = await chromium().launch();
const app = await moneyApp(br, PORT, BI_DAY, [KEY], { RN_BI: "1" }, world);
const words = async (p: any, sel: string) => (((await p.locator(sel).first().innerText({ timeout: 4000 }).catch(() => "")) as string) ?? "").replace(/\s+/g, " ").trim();
const shot = async (p: any, name: string) => SHOT && (await p.waitForTimeout(350), await p.screenshot({ path: path.join(SHOT, `${name}.png`) }));
const wide = (p: any) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Drawn, once its row is on screen: a picture below the fold waits to load until then. */
const logoIn = async (p: any, sel: string): Promise<boolean> => {
  const img = p.locator(`${sel} img[src*="/api/logo/"]`).first();
  await img.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
  for (const end = Date.now() + 4000; Date.now() < end; await p.waitForTimeout(100)) if (await img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 1 && e.getBoundingClientRect().width > 0, undefined, { timeout: 500 }).catch(() => false)) return true;
  return false;
};
/** Money as it opens on this account: the page with the chart. */
async function money(w: number): Promise<any> {
  const p = await app.open(KEY, w, { money: false });
  p.setDefaultTimeout(8000);
  const there = p.locator(".bi-act", { hasText: "+ Add a client" });
  const no = p.getByRole("button", { name: "Not now" });
  const to = p.locator('.u3-half[data-half="money"]:visible, .bi-halves button:text-is("Money"):visible, .pn-tabs button[data-tab="money"]:visible').first();
  for (const end = Date.now() + 30_000; Date.now() < end; await p.waitForTimeout(150)) {
    if (await no.isVisible()) await no.click().catch(() => {});
    if (await there.isVisible()) break;
    if (await to.isVisible()) await to.click({ timeout: 2000 }).catch(() => {}), await p.waitForTimeout(400);
  }
  await there.waitFor({ timeout: 10_000 });
  return p;
}
async function walk(name: string, f: () => Promise<void>) {
  if (process.env.MN_WALK && !name.includes(process.env.MN_WALK)) return;
  try {
    await f();
  } catch (e) {
    check(`${name}: walked to its end`, false, String(e).slice(0, 400));
  }
}
const parts = new Set<string>();
const row = (p: any, name: string) => p.locator(".bi-tab tbody tr", { hasText: name }).first();
const typeCo = async (p: any, root: string, text: string) => {
  const box = p.locator(`${root} input[role=combobox], ${root} .cof input, ${root} input[aria-autocomplete]`).first();
  await box.click();
  await box.pressSequentially(text, { delay: 25 });
  return box;
};

for (const w of [1440, 1280, 390])
  await walk(`head ${w}`, async () => {
    const p = await money(w);
    const names = (await p.locator(".bi-act button").allInnerTexts()).map((t: string) => t.trim());
    check(`${w}: both ways to add are in the header`, names.includes("+ Add a client") && names.includes("+ Add a deal"), names);
    check(`${w}: the header has Add a client, Add a deal and Find a client, and no goal button`, names.join() === "+ Add a client,+ Add a deal,Find a client", names);
    const gap = p.locator(".bi-k > div", { hasText: "Gap to goal" });
    check(`${w}: Change goal is a link in the Gap to goal card, once on the page`, (await gap.getByRole("button", { name: "Change goal" }).count()) === 1 && (await p.getByRole("button", { name: "Change goal" }).count()) === 1);
    check(`${w}: one lime button in it`, (await p.locator(".bi-act .is-lime, .bi-act .lime").count()) === 1, await p.locator(".bi-act").innerHTML());
    check(`${w}: nothing goes past the screen`, (await wide(p)) <= 0, await wide(p));
    await shot(p, `money-${w}`);
    await p.context().close();
  });

for (const w of [1440, 390])
  await walk(`names ${w}`, async () => {
    const p = await money(w);
    await row(p, "Coppervale Health").waitFor();
    check(`${w}: a client linked to its company has its real logo`, await logoIn(p, '.bi-tab tr:has-text("Coppervale")'));
    check(`${w}: its name is a button`, (await row(p, "Coppervale").locator("button.bi-who[data-co]").count()) === 1);
    check(`${w}: a name with no company behind it is plain text`, (await row(p, "Pinecrest").locator("button.bi-who").count()) === 0 && /Add website/.test(await row(p, "Pinecrest").innerText()));
    check(`${w}: a client with a company and no website says Add website too`, /Add website/.test(await row(p, "Norwood").innerText()));
    check(`${w}: one that has a website does not`, !/Add website/.test(await row(p, "Coppervale").innerText()));
    await row(p, "Pinecrest").scrollIntoViewIfNeeded();
    await shot(p, `add-website-row-${w}`);
    // The month stays open behind the company's page.
    if (w === 1440) {
      await p.locator('[data-month="2027-08"]').click();
      const month = await words(p, ".bi-side h2");
      check("a month opens beside the chart", month === "August 2027", month);
      const at = () => p.evaluate(() => document.querySelector(".mo")?.closest("main")?.scrollTop ?? 0);
      await p.locator('.bi-parts button[data-co]', { hasText: "Coppervale" }).scrollIntoViewIfNeeded();
      const y = await at();
      await p.locator('.bi-parts button[data-co]', { hasText: "Coppervale" }).click();
      await p.waitForSelector("[data-co-facts], .cop-card, #co-facts-h", { timeout: 15_000 });
      check("a name in the month opens the company", /Coppervale Health/.test(await p.locator("body").innerText()));
      await p.goBack();
      await p.waitForSelector(".bi-side h2");
      await p.waitForTimeout(500);
      check("Back has the same month open", (await words(p, ".bi-side h2")) === "August 2027", await words(p, ".bi-side h2"));
      check("...at the same place", Math.abs((await at()) - y) < 6, [y, await at()]);
      await p.locator(".bi-rowname[data-co]", { hasText: "Coppervale" }).click();
      await p.waitForSelector("#co-facts-h");
      check("a name beside the chart opens the company", true);
      await p.goBack();
      await p.waitForSelector(".bi-act");
      await row(p, "Coppervale").locator("button.bi-who").focus();
      await p.keyboard.press("Enter");
      await p.waitForSelector("#co-facts-h");
      check("a name in the table opens it from the keyboard", true);
      await p.goBack();
      await p.waitForSelector(".bi-act");
      await row(p, "Coppervale").locator("td").nth(1).click();
      await p.waitForSelector(".bi-kv");
      check("the rest of the row opens the client", /Coppervale/.test(await words(p, ".bi-side")));
    } else {
      const at = () => p.evaluate(() => window.scrollY);
      const b = row(p, "Coppervale").locator("button.bi-who");
      await b.scrollIntoViewIfNeeded();
      const y = await at();
      await b.click();
      await p.waitForSelector("#co-facts-h");
      check("a phone: a name opens the company", true);
      await shot(p, "company-390");
      await p.goBack();
      await p.waitForSelector(".bi-act");
      await p.waitForTimeout(600);
      check("a phone: Back is at the same place", Math.abs((await at()) - y) < 6, [y, await at()]);
    }
    await p.context().close();
  });

await walk("facts", async () => {
  const p = await money(1440);
  await row(p, "Coppervale").locator("button.bi-who").click();
  await p.waitForSelector("#co-facts-h");
  const look = (sel: string) => p.locator(sel).first().evaluate((e: Element) => ((s) => [e.className, s.borderTopStyle, s.backgroundColor, s.color, s.fontSize, s.height, s.textDecorationLine, (e.textContent ?? "").trim()])(getComputedStyle(e)));
  const more = p.getByRole("button", { name: /See all|Show all|All facts/i }).first();
  if (await more.count()) await more.click().catch(() => {});
  const lead = await look("[data-who-leads]");
  const other = await look(".cop-facts button.add:not([data-who-leads])");
  check("Leads Sales has the same Add as its neighbours", JSON.stringify(lead) === JSON.stringify(other), [lead, other]);
  // Owner, Dec 30, 2026: every Add for a credit on the page is that button, whichever card it is on.
  const css = (a: unknown[]) => JSON.stringify([a[0], a[1], a[2], a[3], a[4], a[5], a[6]]);
  for (const [k, says] of [["person", "+ Add a person+1"], ["seat", "+ Add a seat+1"]]) {
    const b = await look(`[data-co-add=${k}]`);
    check(`People: ${says.replace("+1", " +1")} is the same button`, css(b) === css(other) && b[7] === says, [b, other]);
  }
  check("no pill beside an underlined Add is left on the page", (await p.locator(".m-give").evaluateAll((l: Element[]) => l.filter((e) => /\badd\b/i.test(e.textContent ?? "")).length)) === 0);
  await p.locator("[data-co-add=person]").evaluate((e: Element) => e.closest("section")!.scrollIntoView({ block: "start" }));
  await shot(p, "facts-1440");
  await p.context().close();
  const q = await money(390);
  await row(q, "Coppervale").locator("button.bi-who").click();
  await q.waitForSelector("[data-co-facts]");
  await q.locator("[data-co-facts]").scrollIntoViewIfNeeded();
  await shot(q, "facts-390");
  await q.context().close();
});

for (const w of [1440, 390])
  await walk(`deal ${w}`, async () => {
    const p = await money(w);
    const best = await words(p, ".bi-k");
    await p.getByRole("button", { name: "+ Add a deal" }).click();
    const box = ".pl2-drawer";
    await p.waitForSelector(box);
    check(`${w}: Proposal is chosen`, (await p.locator(`${box} [role=radio][aria-checked=true]`).allInnerTexts()).includes("Proposal"));
    const name = w === 1440 ? "Birchmoor Foods" : "Wrenfold Labs";
    await typeCo(p, box, w === 1440 ? "birchmoor" : name);
    await p.waitForTimeout(700);
    if (w === 1440) {
      check("the company comes up with its logo and website", (await logoIn(p, ".pl2-drawer [role=option]")) && /birchmoorfoods\.example/.test(await words(p, `${box} [role=listbox]`)), await words(p, `${box} [role=listbox]`));
      await shot(p, "deal-suggest-1440");
      await p.locator(`${box} [role=option]`, { hasText: "Birchmoor" }).first().click();
    } else await p.keyboard.press("Enter");
    await p.waitForTimeout(900);
    if (w === 390) check("a name nobody has is asked for its Website", /Website/.test(await words(p, box)), await words(p, box));
    await p.getByRole("button", { name: "Add deal" }).click();
    check(`${w}: with no price it says so`, /Add a price first/.test(await words(p, `${box} #pl2-aco-err`)), await words(p, `${box} #pl2-aco-err`));
    await p.locator(`${box} .pn-money input`).fill("5000");
    await p.locator(`${box} [aria-label="Start date"] button`).nth(1).click();
    await p.locator(`${box} [data-length] button[data-k="6"]`).click();
    await p.locator(`${box} [aria-label="What happens after that?"] button`, { hasText: "It ends" }).click();
    const lengths = p.locator(`${box} [data-length] .pn-choices button`);
    check(`${w}: the lengths, with Other last`, (await lengths.allInnerTexts()).join() === "3 months,6 months,12 months,Ongoing,Other", await lengths.allInnerTexts());
    check(`${w}: a length that is a button is not said twice`, (await p.locator(`${box} .ln-step`).count()) === 0);
    await p.locator(`${box} [data-length] button[data-k="other"]`).click();
    await p.locator(`${box} .ln-step input`).fill("4");
    check(`${w}: Other takes any length`, (await p.locator(`${box} .ln-step input`).inputValue()) === "4" && (await p.locator(`${box} [data-length] [aria-pressed="true"]`).allInnerTexts()).join() === "Other");
    await p.locator(`${box} [data-length] button[data-k="6"]`).click();
    check(`${w}: ...and a button closes it`, (await p.locator(`${box} .ln-step`).count()) === 0);
    check(`${w}: the sheet fits`, (await wide(p)) <= 0);
    await p.locator(`${box}`).evaluate((e: Element) => (e.scrollTop = 0));
    await shot(p, `deal-sheet-${w}`);
    await p.locator(`${box} [data-length]`).evaluate((e: Element) => e.scrollIntoView({ block: "start" }));
    await shot(p, `deal-sheet-low-${w}`);
    await p.getByRole("button", { name: "Add deal" }).click();
    await p.locator(box).waitFor({ state: "detached" });
    await row(p, name).waitFor();
    check(`${w}: still in Money, with the deal in the list`, /\$5,000/.test(await row(p, name).innerText()) && (await p.locator(".bi-act").count()) === 1, await row(p, name).innerText());
    check(`${w}: the numbers count it`, (await words(p, ".bi-k")) !== best, best);
    await shot(p, `deal-added-${w}`);
    await p.context().close();
  });

await walk("marker", async () => {
  const p = await money(1440);
  const at = p.locator(".bi-mark button").first();
  const says = await at.innerText();
  await at.click();
  await p.waitForSelector(".pl2-drawer");
  check("the marker on the chart opens Add a deal at Proposal", /to proposal pipeline/.test(says) && (await p.locator(".pl2-drawer [role=radio][aria-checked=true]").allInnerTexts()).includes("Proposal"), says);
  const tabs = (await p.locator(".pl2-drawer").innerText()).replace(/\s+/g, " ");
  check("Add company and Pick from your list", tabs.includes("Add company") && tabs.includes("Pick from your list") && !/One company|Any company you are|Type a company/.test(tabs), tabs);
  await p.locator(".pl2-drawer").getByText("Pick from your list", { exact: true }).click();
  await p.waitForTimeout(900);
  await shot(p, "deal-list-1440");
  await p.context().close();
});

await walk("find", async () => {
  const p = await money(1440);
  await p.locator(".bi-act button", { hasText: "Find a client" }).click();
  await p.waitForFunction(() => /find/.test(location.href) || /Companies/.test(document.querySelector("h1")?.textContent ?? ""));
  check("Find a client opens Companies, not Add a deal", (await p.locator(".pl2-drawer").count()) === 0);
  await p.waitForTimeout(1500);
  check("...on the ones that fit", (await p.locator('.m-tab[data-tab="all"][aria-selected=true]').count()) === 1 && /Matches most of my ideal client/.test(await p.locator("body").innerText()) && !/No opportunities yet/.test(await p.locator("body").innerText()));
  // Owner, Dec 30, 2026: from that button the companies are what they see first.
  const first = p.locator("#tp-results [role=row], .m-table.tg [role=row], .m-table.tg [data-list-empty]").nth(1);
  const top = await first.boundingBox({ timeout: 4000 }).catch(() => null);
  check("...with the first company on the screen at 1440 by 900", !!top && top.y + top.height <= 900 && (await p.locator(".m-qcards").count()) === 0, top);
  check("...and no client of theirs offered", !(await p.locator('.m-table.tg [role=row]:has-text("Coppervale") [data-co-act=pipeline]:has-text("Add to pipeline")').count()));
  await shot(p, "find-client-1440");
  await p.locator('.m-tab[data-tab="opps"]').click();
  await p.locator(".m-qcards").waitFor();
  check("another list brings the questions back", true);
  await p.locator('.m-tab[data-tab="all"]').click();
  await p.locator(".m-chip.am").click().catch(() => {});
  await p.context().close();
});

for (const w of [1440, 390])
  await walk(`theirs ${w}`, async () => {
    const p = await money(w);
    await row(p, "Coppervale").locator("button.bi-who").click();
    await p.locator("[data-co-top]:not([data-co-top=wait])").waitFor();
    const card = await words(p, "[data-co-top]");
    check(`${w}: a client's page says they are a client, and since when`, /has been your client since [A-Z][a-z]{2} \d{4}\./.test(card) && !/targets/i.test(card), card);
    check(`${w}: nothing on it offers them as a target`, (await p.getByRole("button", { name: /Add to (my )?targets/ }).count()) === 0);
    check(`${w}: ...said once on the page`, ((await p.locator("main").innerText()).match(/your client since/gi) ?? []).length === 1);
    check(`${w}: it fits`, (await wide(p)) <= 0);
    await shot(p, `client-page-${w}`);
    await p.getByRole("button", { name: "Open in Money" }).click();
    await p.waitForSelector(".bi-kv");
    check(`${w}: the way to Money opens that client`, /Coppervale/.test(await words(p, ".bi-side")), await words(p, ".bi-side"));
    // Each Change opens the form at its own line, with the cursor in it.
    const labels = await p.locator(".bi-side .bi-kv dt").allInnerTexts();
    for (const [i, l] of labels.entries()) {
      await p.locator(".bi-side .bi-kv .bi-lk").nth(i).click();
      await p.waitForSelector(".mo-h1");
      await p.waitForTimeout(350);
      const at = await p.evaluate(() => {
        const e = document.activeElement as HTMLElement;
        const r = e.getBoundingClientRect();
        return { part: e.closest<HTMLElement>("[data-part]")?.dataset.part ?? "", tag: e.tagName, seen: r.top >= 0 && r.bottom <= innerHeight };
      });
      check(`${w}: Change at ${l} opens there`, !!at.part && at.seen, at);
      parts.add(`${l}:${at.part}`);
      if (/Notice/.test(l)) await shot(p, `terms-notice-${w}`);
      await p.goBack();
      await p.waitForSelector(".bi-side .bi-kv");
    }
    check(`${w}: each at a place of its own`, new Set([...parts].map((x) => x.split(":")[1])).size === new Set([...parts]).size, [...parts]);
    await p.context().close();
  });

for (const w of [1440, 390])
  await walk(`check-in ${w}`, async () => {
    const p = await money(w);
    const b = p.getByRole("button", { name: "Write a check-in" }).first();
    await b.scrollIntoViewIfNeeded();
    await b.click();
    await p.waitForSelector("[role=dialog] textarea", { timeout: 15_000 });
    // The subject is one too: the note is the longest.
    const text = (await p.locator("[role=dialog] textarea").evaluateAll((l: HTMLTextAreaElement[]) => l.map((e) => e.value).sort((a, b) => b.length - a.length)))[0] ?? "";
    check(`${w}: Write a check-in opens the draft`, /\n/.test(text) && text.length > 60, text);
    check(`${w}: ...and it fits`, (await wide(p)) <= 0);
    await shot(p, `check-in-${w}`);
    await p.context().close();
  });

for (const w of [1440, 390])
  await walk(`every name ${w}`, async () => {
    const p = await money(w);
    const split = p.locator(".bi-split li button", { hasText: "Coppervale" }).first();
    await split.scrollIntoViewIfNeeded();
    if (w === 1440) {
      await split.hover();
      check("a name under Active clients is underlined under the hand", await split.evaluate((e: Element) => getComputedStyle(e).textDecorationLine === "underline" && getComputedStyle(e).cursor === "pointer"));
    }
    await split.click();
    await p.waitForSelector("#co-facts-h, .cop-card");
    check(`${w}: a name under Active clients opens the company`, /Coppervale Health/.test(await p.locator("body").innerText()));
    await p.goBack();
    await p.locator(".bi-act").waitFor();
    // Every name and logo of a client with a company opens it: none opens the client.
    const bad = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".bi button")].filter((b) => /^(?:C\s*)?Coppervale(?: Health)?(?:\s|$)/.test(b.innerText.trim()) && !b.dataset.co).map((b) => b.outerHTML.slice(0, 160)));
    check(`${w}: every button that is a client's name opens the company`, !bad.length, bad);
    await p.context().close();
  });

await walk("early deal", async () => {
  const p = await money(1440);
  await p.getByRole("button", { name: "+ Add a deal" }).click();
  await typeCo(p, ".pl2-drawer", "Thornbury Labs");
  await p.waitForTimeout(700);
  await p.keyboard.press("Enter");
  await p.waitForTimeout(900);
  await p.locator(".pl2-drawer [role=radio]", { hasText: /^Meeting$/ }).click();
  check("an earlier stage asks no start month", (await p.locator('.pl2-drawer [aria-label="Start date"]').count()) === 0);
  await p.getByRole("button", { name: "Add deal" }).click();
  const b = p.getByRole("button", { name: "Open the deal", exact: true });
  await b.waitFor();
  check("it says where the deal is", /The deal with Thornbury Labs is at Meeting\./.test(await p.locator("body").innerText()));
  await shot(p, "deal-early-1440");
  await b.click();
  await p.waitForSelector(".pn-dh");
  check("...and the button opens it", /Thornbury/.test(await words(p, ".pn-dh")));
  await p.context().close();
});

for (const w of [1440, 390])
  await walk(`client ${w}`, async () => {
    const p = await money(w);
    await p.getByRole("button", { name: "+ Add a client" }).click();
    await p.locator('[data-way="add"]').click();
    await p.waitForSelector(".mo-narrow");
    await typeCo(p, ".mo-narrow", "harborl");
    await p.waitForTimeout(700);
    check(`${w}: a client is found with logo and website as it is typed`, (await logoIn(p, "[role=option]")) && /harborlinedata\.example/.test(await words(p, "[role=listbox]")), await words(p, "[role=listbox]"));
    await shot(p, `client-suggest-${w}`);
    await p.locator(".mo-narrow input[role=combobox], .mo-narrow .cof input").first().fill("");
    const name = w === 1440 ? "KVQ Solutions" : "Ellerby Works";
    await typeCo(p, ".mo-narrow", name);
    await p.waitForTimeout(700);
    await p.keyboard.press("Enter");
    await p.waitForSelector(".site-ask");
    check(`${w}: a name that matches nothing is taken, and asked for its website`, /Website/.test(await words(p, ".site-ask")) && (await p.locator(".site-ask button", { hasText: "Skip" }).count()) === 1);
    await shot(p, `client-website-${w}`);
    await p.locator(".site-ask input").fill("harborl");
    await p.waitForTimeout(900);
    check(`${w}: the website step suggests too, with a logo`, await logoIn(p, ".site-ask .likely"), await words(p, ".site-ask"));
    await shot(p, `client-website-suggest-${w}`);
    await p.locator(".site-ask button", { hasText: "Skip" }).click();
    check(`${w}: it can be left empty`, (await p.locator(".site-ask").count()) === 0);
    await p.context().close();
  });

await walk("row website", async () => {
  const p = await money(1440);
  await row(p, "Pinecrest").getByRole("button", { name: /Add website/ }).click();
  await p.locator(".site-ask input").fill("www.pinecrestlabs.example/about");
  await shot(p, "row-website-1440");
  await p.locator(".site-ask .go").click();
  await row(p, "Pinecrest").locator("button.bi-who[data-co]").waitFor({ timeout: 15_000 });
  check("once its website is saved, the name opens its company", /\$1,500/.test(await row(p, "Pinecrest").innerText()));
  await row(p, "Pinecrest").locator("button.bi-who").click();
  await p.waitForSelector("#co-facts-h, .cop-card, .co-head", { timeout: 15_000 });
  check("...and it does", /Pinecrest Labs/.test(await p.locator("body").innerText()));
  await p.context().close();
  const q = await money(390);
  await row(q, "Norwood").getByRole("button", { name: /Add website/ }).click();
  await q.waitForTimeout(500);
  check("a phone: the website box in a row fits", (await wide(q)) <= 0);
  await row(q, "Norwood").scrollIntoViewIfNeeded();
  await shot(q, "row-website-390");
  await q.context().close();
});

/** The sheet's title, as drawn. */
const sizes: string[] = [];
const titleOf = (p: any) => p.locator("h1, h2").filter({ hasText: /^Change company for / }).first().evaluate((e: Element) => ((s) => `${s.fontSize} ${s.fontWeight} ${s.lineHeight}`)(getComputedStyle(e))) as Promise<string>;
await walk("change client", async () => {
  const p = await money(1440);
  const before = await words(p, ".bi-k");
  await row(p, "Coppervale").locator("td").nth(1).click();
  await p.locator(".bi-side").getByRole("button", { name: /^Change company/ }).click();
  await p.waitForSelector(".chg-co");
  await typeCo(p, ".chg-co", "Norwood Dental");
  await p.waitForTimeout(800);
  await p.keyboard.press("Enter");
  await p.waitForTimeout(400);
  await p.locator(".chg-co .row .go").click();
  await p.locator(".chg-co [role=alert]").waitFor();
  check("a company they have already is said, with the way to it", /Norwood Dental is on your list already/.test(await words(p, ".chg-co")) && /Open Norwood Dental/.test(await words(p, ".chg-co")), await words(p, ".chg-co"));
  await shot(p, "change-client-twin-1440");
  await p.locator('.chg-co button:text-is("Change")').first().click();
  await typeCo(p, ".chg-co", "KVQ Digital");
  await p.waitForTimeout(800);
  await p.keyboard.press("Enter");
  await p.waitForTimeout(400);
  check("a new name is asked for its website", /Website/.test(await words(p, ".chg-co")));
  await p.locator(".chg-co .site-ask input").fill("kvqdigital.example");
  sizes.push(await titleOf(p));
  await shot(p, "change-client-1440");
  await p.locator(".chg-co .row .go").click();
  await row(p, "KVQ Digital").waitFor();
  check("the client has the new company, with the same money", /\$4,000/.test(await row(p, "KVQ Digital").innerText()) && (await words(p, ".bi-k")) === before, await row(p, "KVQ Digital").innerText());
  await shot(p, "changed-client-1440");
  await p.getByRole("button", { name: "Undo" }).first().click();
  await row(p, "Coppervale").waitFor();
  check("Undo puts the old one back", true);
  await p.context().close();
});

await walk("change deal", async () => {
  const p = await app.open(KEY, 1440, { money: false });
  p.setDefaultTimeout(8000);
  const at = p.locator("tr", { hasText: "Harborline" }).first();
  await at.waitFor();
  check("in Deals the name is the company's", (await at.locator("button.bi-who[data-co]").count()) === 1);
  await shot(p, "deals-1440");
  await at.locator("button.bi-who").click();
  await p.waitForSelector("#co-facts-h, .cop-card");
  check("...and opens it", /Harborline Data/.test(await p.locator("body").innerText()));
  await p.goBack();
  await at.waitFor();
  await at.locator("button.bi-open").first().focus();
  await p.keyboard.press("Enter");
  await p.waitForSelector(".pn-dh");
  check("the rest of the row opens the deal, from the keyboard too", /Harborline/.test(await words(p, ".pn-dh")));
  await p.locator(".pn-dh h1 button").hover();
  check("on the deal the name is underlined under the hand", await p.locator(".pn-dh h1 button").evaluate((e: Element) => getComputedStyle(e).textDecorationLine === "underline"));
  for (const sel of [".pn-dh h1 button", ".pn-dh .pn-mark"]) {
    await p.locator(sel).click();
    await p.waitForSelector("#co-facts-h, .cop-card");
    check(`on the deal ${sel} opens the company`, /Harborline Data/.test(await p.locator("body").innerText()));
    await p.goBack();
    await p.waitForSelector(".pn-dh");
  }
  await p.locator(".pn-quick button", { hasText: "More" }).click();
  await p.getByRole("button", { name: "Change company", exact: true }).click();
  await typeCo(p, ".chg-co", "KVQ Digital");
  await p.waitForTimeout(800);
  await p.keyboard.press("Enter");
  await p.waitForTimeout(400);
  sizes.push(await titleOf(p));
  check("the title of Change company is one size in Money and in Pipeline", sizes.length === 2 && sizes[0] === sizes[1], sizes);
  await shot(p, "change-deal-1440");
  await p.locator(".chg-co .row .go").click();
  await p.waitForFunction(() => /KVQ Digital/.test(document.querySelector(".pn-dh")?.textContent ?? ""));
  check("the deal has the new company", true);
  await shot(p, "changed-deal-1440");
  await p.getByRole("button", { name: "Undo" }).first().click();
  await p.waitForFunction(() => /Harborline/.test(document.querySelector(".pn-dh")?.textContent ?? ""));
  check("...and Undo puts it back", true);
  await p.context().close();
});

await walk("search", async () => {
  const p = await money(1440);
  const box = p.locator('header input[type=search], .gs input, input[aria-label*="Search"]').first();
  await box.click();
  await box.pressSequentially("kvq", { delay: 40 });
  await p.waitForTimeout(1200);
  const list = await words(p, '.gs-pop, [role=listbox]');
  check("a company just named in Money is first in the top search, and is not offered again", /KVQ Solutions/.test(list) && !/Add .?kvq.? to Merlin/i.test(list), list);
  await shot(p, "search-1440");
  await p.context().close();
});

check("nothing broke in a page or on the server", app.errors.length === 0, app.errors);
await app.stop();
await br.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
