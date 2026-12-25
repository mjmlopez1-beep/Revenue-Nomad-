/**
 * The template screens in a browser (RN_P3_TEMPLATES, app/post/proposals3/template/Templates.tsx), on their own servers and a
 * made-up seed, phone and desk:
 *  - a proposal that won, uploaded as a PDF, checked and saved without a key pressed; the old client is on no screen's own words and in nothing saved;
 *  - "Which one is your price?" and "Who was this for?", each answered with a tap;
 *  - a section left out, and a line put back;
 *  - Merlin's own kinds; a file that can't be read; no connection, with every tap still there;
 *  - Anthropic's question (RN_P3_SECOND): a no sends nothing; Settings gives the yes and takes it back, and Merlin asks again;
 *  - a page from a template: one question for each fact, one answer in every place, "Take it out" and every answer changed later;
 *  - with the switch off none of it is there.
 *
 *   npx next build && npx tsx scripts/test-p3-page.mts      PICS=<folder> keeps the pictures
 */
import { check, done, nap, opened, served, won } from "./p3PageWorld.mts";

const PORT = Number(process.env.P3_PAGE_PORT ?? 4744);
await served(PORT, { RN_P3_TEMPLATES: "1" }, async ({ base, kept, log }) => {
  for (const w of [390, 1280]) {
    console.log(`\n${w} wide`);
    const x = await opened(base, w);
    const { p, view, shot } = x;
    let keys = 0;
    await p.exposeFunction("keyed", () => void keys++);
    await p.evaluate(() => addEventListener("keydown", () => (window as unknown as { keyed: () => void }).keyed()));

    await x.start();
    await shot("start");
    await x.file("");
    await p.locator(".tpl-err").waitFor();
    check("a file with nothing in it: said in words, and still on the start", /empty/i.test(await p.innerText(".tpl-err")) && (await p.getAttribute(".tpl", "data-view")) === "start");

    await x.file(won(["The fee is $9,000 a month for 6 months.", "The fee is $9,000 a month.\nThe fee is $4,200 a week."]));
    await view("price");
    await shot("price");
    const taps = await p.locator("[data-tpl-price]").allInnerTexts();
    check("two amounts it could be: which one, each in its own words", /Which one is your price\?/.test(await p.innerText("h1")) && taps.some((t: string) => t.includes("$9,000 a month")) && taps.some((t: string) => t.includes("$4,200 a week")) && taps.some((t: string) => /None of these/.test(t)), taps);
    await p.locator("[data-tpl-price]", { hasText: "$9,000" }).click();
    await view("check");
    check("  and the tapped one is the price", (await p.innerText("[data-tpl-charge]")).includes("$9,000 a month"));
    await p.locator(".tpl button", { hasText: "Back" }).first().click();
    await view("start");

    await x.file("# Fractional CFO\n## What we heard\nKestrel Bio and Larkfield Energy share one desk, and vendors get paid three weeks late.\n## The first 90 days\n- Read a year of bills and list what is late\n- Set up a ten week view of cash\n## Fees\nThe fee is $9,000 a month for 6 months.\n");
    await view("who");
    await shot("who");
    const names = await p.locator("[data-tpl-who]").allInnerTexts();
    check("two companies it could be: who it was for", ["Kestrel Bio", "Larkfield Energy", "None of these"].every((n) => names.some((t: string) => t.includes(n))), names);
    await p.locator("[data-tpl-who]", { hasText: "Larkfield Energy" }).click();
    await view("check");
    check("  answered with a tap, and neither company is left", !/Larkfield|Kestrel/.test(await p.innerText(".tpl-rows")));
    await p.locator(".tpl button", { hasText: "Back" }).first().click();
    await view("start");

    await x.file("# Fractional CFO\nPrepared for Larkfield Energy\n## What we heard\nLarkfield Energy closes its books three weeks late.\n## The first 90 days\n- Read a year of bills and list what is late\n- Set up a ten week view of cash\n## Fees\nThe fee is £8,400 a month for 6 months.\n");
    await view("check");
    await shot("pounds");
    const charge = await p.innerText("[data-tpl-charge]");
    check("a price in pounds is shown in pounds, with one line that new ones ask for dollars", charge.includes("£8,400 a month") && !charge.includes("$") && (await p.innerText("[data-tpl-dollars]")).includes("will ask for your price"), charge);
    await p.locator(".tpl button", { hasText: "Back" }).first().click();
    await view("start");

    await x.pdf(won());
    await view("check");
    await shot("check");
    // A long list of open sections, on this height and on a small laptop's: nothing of it shows under the bar with "Looks right".
    const tall = p.viewportSize()!;
    for (const [wide, height] of w < 600 ? [[w, tall.height]] : [[w, tall.height], [w, 620], [900, 620]]) {
      await p.setViewportSize({ width: wide, height });
      if (wide !== w) await p.waitForTimeout(600);
      const under = await p.evaluate(async () => {
        const bar = document.querySelector<HTMLElement>(".tpl-foot")!;
        const out: string[] = [];
        // The page's own column scrolls, not the window.
        let box: Element | null = bar.parentElement;
        while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 1)) box = box.parentElement;
        const on = box ?? document.documentElement;
        const free = getComputedStyle(on).paddingBottom;
        const end = on.scrollHeight - on.clientHeight;
        for (const y of [0, end / 3, end / 2, end - 40, end].map((n) => Math.max(0, Math.round(n)))) {
          on.scrollTo({ top: y, behavior: "instant" });
          await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
          const { top, bottom, left, right } = bar.getBoundingClientRect();
          for (let at = Math.max(0, top) + 2; at < innerHeight; at += 4)
            for (const x of [left + 40, (left + right) / 2, right - 40]) {
              const hit = document.elementFromPoint(x, at);
              if (hit?.closest(".tpl-card")) out.push(`${y}: ${Math.round(at)} of ${innerHeight}, bar ${Math.round(top)} to ${Math.round(bottom)}`);
            }
        }
        on.scrollTo({ top: 0, behavior: "instant" });
        return { out: out.slice(0, 4), scrolls: end, free, on: on.className };
      });
      check(`nothing of the sections shows under the bar, ${wide} by ${height}`, under.out.length === 0 && (height > 700 || under.scrolls > 100), under);
    }
    if (tall.width >= 600) await shot("check-tablet");
    await p.setViewportSize(tall);
    if (tall.width >= 600) await p.waitForTimeout(600);
    const own = await p.locator(".tpl-rows").innerText();
    check("their section titles, and the old client only as the reason beside a doubted line", own.includes("The first 90 days") && own.includes("How we work together") && !/Larkfield|Marcus/.test(own.replaceAll("May be about Larkfield Energy", "")), own);
    await p.click("[data-tpl-out]");
    await shot("out");
    const fern = p.locator(".tpl-lines li", { hasText: "Fern Hollow" });
    await fern.locator("[data-tpl-line]").click();
    check("a line that came out is back with one tap", (await fern.locator('[data-tpl-line][aria-pressed="true"]').count()) === 1);
    await p.keyboard.press("Escape");
    keys = 0;
    await p.locator(".tpl-foot button", { hasText: "Change" }).click();
    await p.locator('button[aria-label="Leave Terms out"]').click();
    await p.locator(".tpl-foot button", { hasText: "Done" }).click();
    check("a section left out says so", (await p.locator(".tpl-row", { hasText: "Terms" }).innerText()).includes("Left out"));

    // The thumbnail of the page has a title of its own.
    const said = () => p.locator('.tpl[data-view="saved"] h1[tabindex]').last().innerText();
    const keep = async () => {
      await p.click("[data-tpl-keep]");
      await nap(300);
      if (await p.locator("[data-tpl-save]").count()) await p.click("[data-tpl-save]");
    };
    await p.context().setOffline(true);
    await keep();
    await p.locator(".tpl-err").first().waitFor();
    await shot("offline");
    check("no connection: said in words, and what they changed is still there", (await p.locator(".tpl-row", { hasText: "Terms" }).innerText()).includes("Left out"));
    await p.context().setOffline(false);
    if (await p.locator("[data-tpl-save]").count()) await p.click("[data-tpl-save]");
    else await keep();
    await view("saved");
    await shot("saved");
    check("saved: it is ready, without a key pressed", /is ready/.test(await said()) && keys === 0, [await said(), keys]);
    const id = (await x.api({ op: "sell" })).kinds.find((k: { id?: string }) => k.id)?.id;
    const t = JSON.stringify(await x.api({ op: "openTemplate", id }));
    check("what is kept: their words, the line they put back, and not the section they left out", t.includes("Set up a ten week view of cash") && t.includes("Fern Hollow prints") && !t.includes("30 days of notice"), t.slice(0, 300));
    check("  and nowhere the old client", !/Larkfield|Marcus Bell/.test(t));
    await p.locator(".tpl button", { hasText: "Use it now" }).click();
    await p.locator(".tpl").waitFor({ state: "detached" });
    check("Use it now leaves for the next proposal", (await p.locator(".tpl").count()) === 0);

    await p.goto(`${base}/?p=proposals`, { waitUntil: "load" });
    await p.evaluate(() => addEventListener("keydown", () => (window as unknown as { keyed: () => void }).keyed()));
    await x.start();
    await p.click('[data-way="ready"]');
    await view("ready");
    await shot("ready");
    check("Merlin's six kinds", (await p.locator('.tpl[data-view="ready"] .tpl-way').count()) === 6);
    await p.locator(".tpl-way", { hasText: "90 day sprint" }).click();
    await view("check");
    await shot("ready-check");
    await keep();
    await view("saved");
    check("  one of them is saved with two taps", /sprint is ready/.test(await said()), await said());
    await p.context().close();
  }
  check("the PDF was read in a thread of its own, in a real build", !/its thread did not start/.test(log()), log().slice(-400));
  await nap(1_500);
  check("on the disk: no old client of theirs", kept().includes("ten week view of cash") && !/Larkfield Energy|Marcus Bell/.test(kept()));
});

// Nothing can leave: the only address the server may ask is one on this machine where nobody listens.
console.log("\nAnthropic's question, and Settings");
await served(PORT + 1, { RN_P3_TEMPLATES: "1", RN_P3_SECOND: "1", RN_AI_DRAFTS: "1", RN_AI_MODEL: "made-up", ANTHROPIC_API_KEY: "made-up", RN_AI_TEST_BASE_URL: "http://127.0.0.1:9" }, async ({ base }) => {
  const x = await opened(base, 390);
  await x.start();
  await x.file(won());
  await x.view("agree");
  await x.shot("agree");
  check("asked before anything is sent", /Can Anthropic read your proposal/.test(await x.p.innerText("h1")));
  await x.p.click('[data-tpl-say="no"]');
  await x.view("check");
  check("a no: Merlin does it alone", (await x.p.locator(".tpl-rows").innerText()).includes("The first 90 days"));

  await x.shot("alone");
  const every = await x.p.locator(".tpl-in .tpl-tap").count();
  check("  and tells them to check every line, with all of them on the screen and none marked as fine", (await x.p.innerText("[data-tpl-alone] h2")) === "Check every line before you save it" && every >= 9 && (await x.p.locator(".tpl-pill.yours").count()) === 0 && !/Your words|Looks right/.test(await x.p.innerText(".tpl")), every);
  await x.p.click("[data-tpl-out]");
  check("  nothing says that every name is out", !/is out of your words/.test(await x.p.innerText('[role="dialog"]')));
  await x.p.keyboard.press("Escape");

  const s = await opened(base, 390, "/?p=settings&sec=data");
  const sw = s.p.locator("#won-reads");
  await sw.waitFor({ timeout: 60_000 });
  await sw.scrollIntoViewIfNeeded();
  await s.shot("settings");
  check("Settings: off after a no", (await sw.getAttribute("aria-checked")) === "false");
  check("  the page names who reads in that one title only", (await s.p.innerText("body")).split("Anthropic").length === 2 && (await sw.locator("xpath=ancestor-or-self::*[contains(., 'Anthropic reads proposals you won')][1]").count()) === 1);
  await sw.click();
  await s.p.locator('#won-reads[aria-checked="true"]').waitFor();
  await s.p.reload({ waitUntil: "load" });
  await s.p.locator('#won-reads[aria-checked="true"]').waitFor({ timeout: 60_000 });
  check("  a yes given there stays", true);
  await sw.click();
  await s.p.locator('#won-reads[aria-checked="false"]').waitFor();
  await s.p.reload({ waitUntil: "load" });
  await s.p.locator('#won-reads[aria-checked="false"]').waitFor({ timeout: 60_000 });
  check("  and taken back stays taken back", true);
  await x.p.goto(`${base}/?p=proposals`, { waitUntil: "load" });
  await x.start();
  await x.file(won());
  await x.view("agree");
  check("  the next proposal asks again", true);
});

console.log("\nthe templates on, the closer reader off");
await served(PORT + 3, { RN_P3_TEMPLATES: "1" }, async ({ base }) => {
  const { p } = await opened(base, 390, "/?p=settings&sec=data");
  await p.locator("text=Where your data goes").first().waitFor({ timeout: 60_000 });
  check("Settings has no such switch, and the name of who reads is nowhere", (await p.locator("#won-reads").count()) === 0 && !/Anthropic/.test(await p.innerText("body")));
});

/** A plan with few facts, said again and again. Made up. */
const PLAN = "# 90 day plan for Larkfield Energy\nPrepared for Marcus Bell, CEO, Larkfield Energy\n## What we heard\nLarkfield Energy sells to 40 utilities and closes one deal in nine.\n## Days 1 to 30: see it\n- Sit in on ten calls and read every open deal\n- Agree on one definition of a qualified lead with Marcus Bell\n- List what is missing, and who fixes each part\n- Write down how a deal moves from first call to signed\n## Days 31 to 60: fix it\n- Clean up the open deals so that each one has a next step\n- Run the first weekly pipeline meeting with Marcus\n- Show Marcus Bell one page of numbers each Friday\n- Build a plan to reach $2,400,000 in new sales by March 31\n## Days 61 to 90: hand it over\n- Your own manager runs the weekly meeting, and I sit at the back\n- Map the roles the team needs to reach $2,400,000\n- Marcus Bell decides what the next quarter is for\n## Investment\nThe fee is $9,000 a month for 3 months.\n";
console.log("\na page from a template: its questions");
await served(PORT + 4, { RN_P3_TEMPLATES: "1" }, async ({ base, kept }) => {
  for (const w of [390, 1280]) {
    console.log(`\n${w} wide`);
    const x = await opened(base, w);
    const { p, view, shot } = x;
    await x.start();
    await x.file(PLAN);
    await view("check");
    await p.click("[data-tpl-out]");
    for (const l of ["Build a plan to reach", "Map the roles"]) {
      const row = p.locator(".tpl-lines li", { hasText: l });
      check(`the check screen says amount for a goal, never price (${l})`, /amount/.test(await row.innerText()) && !/price/.test(await row.innerText()), await row.innerText());
      await row.locator("[data-tpl-line]").click();
    }
    await shot("goal");
    await p.keyboard.press("Escape");
    await p.click("[data-tpl-keep]");
    await nap(300);
    if (await p.locator("[data-tpl-save]").count()) await p.click("[data-tpl-save]");
    await view("saved");
    await p.goto(`${base}/?p=proposals`, { waitUntil: "load" });
    await p.locator("button", { hasText: "Create new" }).click({ timeout: 60_000 });
    await p.locator('[role="menuitem"]', { hasText: "From a saved template" }).click();
    await p.locator(".ps-sheet .pb-deal input").first().fill("Norwood Dental");
    await p.locator(".ps-sheet button", { hasText: "Create the page" }).click();

    const box = p.locator("[data-questions]");
    await box.waitFor({ timeout: 60_000 });
    const h = () => box.locator("h2").innerText();
    const tab = () => box.locator(".bq-tab").innerText();
    await nap(400);
    await shot("questions-contact");
    check("a new page opens on its questions, and the client is in the first one", (await h()) === "Who do you work with at Norwood Dental?" && (await tab()) === "3 questions left", [await h(), await tab()]);
    check("  it shows a line with the blank, and the field is ready to type in", (await box.locator("mark").first().innerText()) === "their contact" && (await box.locator("input").evaluate((e: Element) => e === document.activeElement)));
    await box.locator("input").fill("Dana Whitfield");
    await p.keyboard.press("Enter");
    await box.locator("h2", { hasText: "What amount goes here?" }).waitFor();
    await box.locator("summary").click();
    await shot("questions-amount");
    check("one answer filled 4 places, and the next question says how many it fills", (await p.locator(".pe-canvas").innerText()).split("Dana Whitfield").length === 5 && /Fill in 2 places/.test(await box.innerText()) && (await tab()) === "2 questions left", await box.innerText());
    await box.locator("input").fill("$800,000");
    await box.locator("[data-bq-fill]").click();
    await box.locator("h2", { hasText: "Which date goes here?" }).waitFor();
    await box.locator("[data-bq-show]").click();
    await shot("questions-out");
    check("\"Take it out\" shows the line first, and nothing has changed yet", (await h()) === "1 line would change" && /Build a plan to reach \$800,000/.test(await box.innerText()) && (await p.locator(".pe-canvas").innerText()).includes("[date]"), await box.innerText());
    await box.locator("[data-bq-out]").click();
    await box.locator("h2", { hasText: "Every blank is filled in" }).waitFor();
    check("  then it goes", !(await p.locator(".pe-canvas").innerText()).includes("Build a plan"));
    await nap(300);
    await shot("questions-done");
    await box.locator("[data-bq-back]").click();
    await box.locator("h2", { hasText: "Which date goes here?" }).waitFor();
    check("  and one tap puts it back, with its question", (await p.locator(".pe-canvas").innerText()).includes("Build a plan"));
    await box.locator("[data-bq-skip]").click();
    await box.locator("h2", { hasText: "1 question still open" }).waitFor();
    await shot("questions-list");
    await box.locator("button", { hasText: "Change" }).first().click();
    await box.locator("input").fill("Renee Oduya");
    await box.locator("[data-bq-fill]").click();
    await box.locator("h2", { hasText: "1 question still open" }).waitFor();
    check("an answer is changed in every place at once", (await p.locator(".pe-canvas").innerText()).split("Renee Oduya").length === 5 && !(await p.locator(".pe-canvas").innerText()).includes("Dana Whitfield"));
    await box.locator("[data-bq-page]").click();
    await box.waitFor({ state: "detached" });
    await shot("questions-page");
    check("closed, the page says what is left, one tap away", /1 question to answer/.test(await p.innerText("[data-asks]")));
    await p.locator("[data-asks] button").click();
    await box.locator("input").fill("June 30");
    await p.keyboard.press("Enter");
    await box.locator("h2", { hasText: "Every blank is filled in" }).waitFor();
    check("  and with the last one answered no blank is left", !/\[(?:date|amount|client)/.test(await p.locator(".pe-canvas").innerText()));
    const wide = await box.evaluate((e: Element) => [...e.querySelectorAll("button")].filter((b) => b.scrollWidth > b.clientWidth + 1).length);
    check("  no button's words are cut", wide === 0, wide);
    await p.context().close();
  }
  await nap(1_500);
  check("nothing on the disk says who or what the blanks stood for", kept().includes("Renee Oduya") && !/Larkfield Energy|Marcus Bell|2,400,000/.test(kept()));
});

console.log("\nthe switch off");
await served(PORT + 2, {}, async ({ base }) => {
  const { p } = await opened(base, 390);
  await p.locator(".p3").first().waitFor({ timeout: 60_000 });
  await nap(500);
  check("none of it is there", (await p.locator("[data-tpl-open]").count()) === 0);
  await p.goto(`${base}/?p=settings&sec=data`, { waitUntil: "load" });
  await p.locator("text=Where your data goes").first().waitFor({ timeout: 60_000 });
  check("  nor in Settings, where the name of who reads is nowhere", (await p.locator("#won-reads").count()) === 0 && !/Anthropic/.test(await p.innerText("body")));
});
await done();
