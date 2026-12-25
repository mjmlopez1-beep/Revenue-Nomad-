/**
 * Tap a line to take it out (RN_P3_TEMPLATES, app/post/proposals3/template/Templates.tsx), in a browser on its own server
 * and a made-up seed, at 320, 390 and 1280 wide:
 *  - the whole line is the tap; it stays in place, struck through, "Taken out", with Undo;
 *  - a line Merlin doubts is marked with its reason and stays in until it is tapped;
 *  - the rules on paying have the same tap;
 *  - Undo is there after the section was closed, after a save that failed and with no connection;
 *  - by keyboard the focus goes to Undo, and what happened is said;
 *  - "Taken out" lists the same lines, and a line put back there is back here, and the other way round;
 *  - what is saved is what the screen showed.
 *
 *   npx next build && npx tsx scripts/test-p3-lines.mts      PICS=<folder> keeps the pictures
 */
import { check, done, opened, served, won } from "./p3PageWorld.mts";

await served(Number(process.env.P3_LINES_PORT ?? 4748), { RN_P3_TEMPLATES: "1" }, async ({ base }) => {
  for (const w of [320, 390, 1280]) {
    console.log(`\n${w} wide`);
    const { p, view, start, file, shot, api } = await opened(base, w);
    await start();
    await file(won());
    await view("check");
    const line = (t: string) => p.locator(".tpl-in .tpl-tap", { hasText: t });
    const row = (t: string) => p.locator(".tpl-row", { hasText: t });
    const [cash, ship, fern, due] = ["ten week view", "shipyard", "Fern Hollow", "Bills are due"].map(line);
    await shot("doubt");
    check("the section with a doubted line is open, the line marked with its reason, and still in", /May be about Larkfield/.test(await ship.innerText()) && (await ship.locator("[data-tpl-strike]").count()) === 1);
    const [tap, li] = [await cash.locator("button").boundingBox(), await cash.boundingBox()];
    check("the whole line is the tap, tall enough for a thumb", !!tap && !!li && Math.abs(tap.width - li.width) < 2 && tap.height >= 44, [tap, li]);
    await cash.locator("button").focus();
    await p.keyboard.press("Enter");
    await shot("taken-out");
    check("by keyboard: out, Undo has the focus, and it is said", /Taken out/.test(await cash.innerText()) && (await p.evaluate(() => !!document.activeElement?.hasAttribute("data-tpl-undo"))) && (await p.locator('.tpl [role="status"]', { hasText: "Line taken out" }).count()) === 1);
    await row("The first 90 days").click();
    const shut = await cash.count();
    await row("The first 90 days").click();
    check("the section closed and opened: Undo is still there", shut === 0 && (await cash.locator("[data-tpl-undo]").count()) === 1);
    const sheet = async (t: string) => {
      await p.click("[data-tpl-out]");
      const x = p.locator(".tpl-lines li", { hasText: t });
      const n = await x.count();
      if (n) await x.locator("button").click();
      await p.keyboard.press("Escape");
      return n;
    };
    check('"Taken out" lists the line, and put back there it is back here', (await sheet("ten week view")) === 1 && (await cash.locator("[data-tpl-strike]").count()) === 1);
    await row("How we work together").click();
    check("a line Merlin took out, put back there, stands here in its place", (await fern.count()) === 0 && (await sheet("Fern Hollow")) === 1 && (await fern.locator("[data-tpl-strike]").count()) === 1);
    await fern.locator("button").click();
    check("  a tap takes it out again, with Undo", (await fern.locator("[data-tpl-undo]").count()) === 1);
    await fern.locator("button").click();
    await row("Fees").click();
    await due.locator("button").click();
    await shot("rules");
    check("the rules on paying have the same tap", (await due.locator("[data-tpl-undo]").count()) === 1 && (await line("Extra hours").locator("[data-tpl-strike]").count()) === 1);
    await cash.locator("button").click();
    await p.context().setOffline(true);
    await p.click("[data-tpl-keep]");
    await p.locator(".tpl-foot .tpl-err").waitFor();
    await shot("no-connection");
    check("no connection: said beside the button, and every tap is still there", (await cash.locator("[data-tpl-undo]").count()) === 1 && (await due.locator("[data-tpl-undo]").count()) === 1);
    await p.context().setOffline(false);
    await ship.locator("button").click();
    await p.click("[data-tpl-keep]");
    await view("saved");
    const id = (await api({ op: "sell" })).kinds.find((k: { id?: string }) => k.id)?.id;
    const all = JSON.stringify(await api({ op: "openTemplate", id }));
    check("saved as the screen showed it", !/ten week view|shipyard|Bills are due/.test(all) && ["Read a year of bills", "Sit with the desk", "Extra hours are agreed", "Fern Hollow prints"].every((t) => all.includes(t)), all.slice(0, 400));
    await p.context().close();
  }
  console.log("\na doubted line that was never on the screen");
  const { p, start, file, view, api } = await opened(base, 390);
  await start();
  const more = Array.from({ length: 14 }, (_, i) => `- Write down step ${"abcdefghijklmn"[i]} of the month end`).join("\n");
  await file(won(["- Rank the vendors", `${more}\n- Rank the vendors`]));
  await view("check");
  await p.click("[data-tpl-keep]");
  const last = p.locator('[role="dialog"] .tpl-tap', { hasText: "shipyard" });
  await last.waitFor();
  check("shown once before anything is saved", (await p.locator("[data-tpl-save]").count()) === 1 && (await p.getAttribute(".tpl", "data-view")) === "check");
  await last.locator("[data-tpl-strike]").click();
  await p.click("[data-tpl-save]");
  await view("saved");
  const id = (await api({ op: "sell" })).kinds.find((k: { id?: string }) => k.id)?.id;
  check("  and a tap there takes it out", !JSON.stringify(await api({ op: "openTemplate", id })).includes("shipyard"));
});
await done();
