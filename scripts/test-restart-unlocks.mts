/**
 * Unlock company and Unlock email tapped on a company's page as Merlin restarts, then Home and set-up through a restart, on the built app.
 * One charge each time, and the member sees what they paid for. Every walk runs twice: with RN_ONCE off, as it is live, and on.
 *
 *   npm run build && RESTART_PORT=7480 npx tsx scripts/test-restart-unlocks.mts      exits 1 on any failure
 *
 * Every person and company is made up (scripts/homeLoopWorld.mts).
 */
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Locator, Page } from "playwright";
import { ID, TOK, WORLD_UNSET, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";
import { WEB, check, count, findPlaywright, newDir, say, shotsDir } from "./pulseRig.mts";
import { restartRig, sleep } from "./restartRig.mts";

const PORT = Number(process.env.RESTART_PORT ?? 7480);
const AWAY = 10_000;
const pw = findPlaywright();
if (!pw) {
  say("FAIL Playwright is missing");
  process.exit(1);
}
const browser = await pw.chromium.launch();
const shots = shotsDir();
type Line = { memberId: string; delta: number; reason: string; ref: string };

for (const [n, once] of ["", "1"].entries()) {
  const on = once ? "RN_ONCE on" : "RN_ONCE off";
  say(`\n${on}`);
  const dir = newDir(`restart-unlocks-${n}`);
  writeWorld(dir);
  const file = path.join(dir, "intel.json");
  const s = JSON.parse(readFileSync(file, "utf8"));
  // Set-up still to do. FREE is on Free with it behind them, NEW on Pro with one target.
  delete s.profiles[ID.CAL];
  delete s.pipeline[ID.CAL];
  writeFileSync(file, JSON.stringify(s));
  const seedFile = path.join(dir, "intel-seed.json");
  const seed = JSON.parse(readFileSync(seedFile, "utf8"));
  for (const c of seed.contacts) c.fields.email = `${c.fields.name.split(" ")[0].toLowerCase()}@made-up.example`;
  writeFileSync(seedFile, JSON.stringify(seed));

  const env: NodeJS.ProcessEnv = { ...process.env, ...worldEnv(dir, ""), RN_UI2: "on", RN_JOBS: "0", RN_ONCE: once };
  for (const k of [...WORLD_UNSET, "RN_FIRST_REPLY", "RN_SETUP3", "RN_HOME3", "DATABASE_URL"]) delete env[k];
  const rig = restartRig(PORT + n * 4, () => env);
  const base = rig.base;
  const me = async (k: Who) => ((await fetch(`${base}/api/table`, { headers: { cookie: `rn_table=${TOK[k]}`, "user-agent": WEB } }).then((r) => r.json())) as { me: { credits: number } }).me;
  const paid = (k: Who, end: string) => (JSON.parse(readFileSync(file, "utf8")).ledger as Line[]).filter((l) => l.memberId === ID[k] && l.reason === "unlock" && l.ref.endsWith(end) && l.delta < 0);
  const text = (p: Page) => p.locator("body").innerText();
  const open = async (k: Who, width: number, to = "/") => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: "UTC", reducedMotion: "reduce" });
    await ctx.addCookies([{ name: "rn_table", value: TOK[k], url: base }]);
    await ctx.route((x) => !x.href.startsWith(base) && !/^(data|blob):/.test(x.href), (r) => r.abort());
    const p = await ctx.newPage();
    p.setDefaultTimeout(60_000);
    await p.goto(base + to, { waitUntil: "domcontentloaded" });
    return p;
  };
  const pic = async (p: Page, name: string) => void (shots && (await p.screenshot({ path: path.join(shots, `${name}-once${once || 0}.png`) })));
  /** The next save that says `match` loses its connection, and Merlin restarts. Gives the wait for Merlin to be back. */
  const restartOn = (how: "before" | "after", match = /"unlock"/) => {
    let back: Promise<void> | null = null;
    rig.cut = { how, match, then: () => (back = rig.update(AWAY)) };
    return async () => {
      for (let i = 0; i < 200 && !back; i++) await sleep(50);
      if (!back) throw new Error("the save was never sent");
      await back;
      rig.cut = null;
    };
  };
  const run = async (name: string, f: () => Promise<void>) => {
    try {
      await f();
    } catch (e) {
      const p = browser.contexts().flatMap((x) => x.pages()).at(-1);
      check(`${on}, ${name}: walked to the end`, false, `${String(e).slice(0, 500)}\n${p ? (await text(p).catch(() => "")).slice(0, 500) : ""}\n${rig.log.slice(-400)}`);
      if (rig.away()) await rig.start();
    }
    rig.cut = null;
    for (const c of browser.contexts()) await c.close();
  };
  const table = async (k: Who) => (await fetch(`${base}/api/table`, { headers: { cookie: `rn_table=${TOK[k]}`, "user-agent": WEB } }).then((r) => r.json())) as { me: Record<string, unknown>; companies: { id: string; name: string; hidden?: boolean }[] };
  const gone = (l: Locator) => l.waitFor({ state: "detached" }).then(() => true, () => false);
  const quiet = async (p: Page) => !/didn't save|isn't sure|Try again/i.test(await text(p));

  try {
    await rig.start();

    const locked = (await table("FREE")).companies.filter((c) => c.hidden).map((c) => c.id);
    const shut = (p: Page) => p.locator("[data-co-unlock]").filter({ visible: true }).first();
    /** A locked company's page. Today's free one says so, and has no price: the next one then. */
    const page = async (width: number) => {
      for (let id = locked.pop(); id; id = locked.pop()) {
        const p = await open("FREE", width, `/?c=${id}`);
        if (await shut(p).filter({ hasText: "3 credits" }).waitFor({ timeout: 12_000 }).then(() => true, () => false)) return await sleep(1500), p;
        await p.context().close();
      }
      throw new Error("no locked company left");
    };
    const lines = () => paid("FREE", ".identity").length;

    for (const how of ["after", "reload", "before"] as const)
      await run(`a company's page, Unlock company, ${how}`, async () => {
        const p = await page(how === "after" ? 390 : 1280);
        const [was, n0] = [(await me("FREE")).credits, lines()];
        const back = restartOn(how === "before" ? "before" : "after");
        await shut(p).click();
        await confirm(p);
        if (how === "reload") {
          // Merlin is asked to stop once it has the save. Never waited for without an end: what the page and Merlin are at is said then.
          for (const t0 = Date.now(); !rig.away(); await sleep(50))
            if (Date.now() - t0 > 60_000) throw new Error(`Merlin never went away: ${JSON.stringify({ credits: (await me("FREE")).credits, was, lines: lines() - n0, posts: rig.posts.slice(-3) })}`);
          await p.reload({ waitUntil: "domcontentloaded" }).catch(() => null);
          check("a company's page, reloaded while Merlin is away: the host's own page", /failed to respond/.test(await text(p)), (await text(p)).slice(0, 200));
          await back();
          await p.reload({ waitUntil: "domcontentloaded" });
          await p.locator("h1").filter({ visible: true }).first().waitFor();
          await sleep(2500);
        } else if (how === "before") {
          await back();
          await p.getByText(/Try again\./).filter({ visible: true }).first().waitFor();
          await pic(p, "company-lost");
          check("a tap lost before Merlin had it: nothing is paid, and the button is there", (await me("FREE")).credits === was && lines() === n0 && (await shut(p).isEnabled()));
          await shut(p).click();
          await confirm(p);
        } else await back();
        const ok = await gone(shut(p));
        check({ after: "Unlock company, taken just before a restart: the page opens by itself", reload: "...reloaded once more, Merlin back: the company is open", before: "...the next tap opens it" }[how], ok && !/Locked company|This company/.test(await p.locator("h1").filter({ visible: true }).first().innerText()), (await text(p)).slice(0, 600));
        if (how === "after") check("...and nothing asks for another tap", await quiet(p), (await text(p)).slice(0, 600));
        await pic(p, `company-${how}`);
        const now = (await me("FREE")).credits;
        check("...paid once: 3 credits", now === was - 3 && lines() === n0 + 1, { was, now, lines: lines() - n0 });
      });

    await run("a company's page, Unlock email", async () => {
      const id = (await table("NEW")).companies.find((c) => c.name === "Halcyon Freight")!.id;
      const p = await open("NEW", 1280, `/?c=${id}`);
      const btn = p.getByRole("button", { name: /Unlock .*email/ }).filter({ visible: true }).first();
      await btn.waitFor();
      await sleep(1500);
      const was = (await me("NEW")).credits;
      const back = restartOn("after");
      await btn.click();
      await confirm(p);
      await back();
      check("Unlock email, taken just before a restart: the button is Write to Ana", await p.getByRole("button", { name: "Write to Ana" }).first().waitFor().then(() => true, () => false), (await text(p)).slice(0, 900));
      check("...and nothing asks for another tap", await quiet(p), (await text(p)).slice(0, 600));
      await pic(p, "email");
      const ana = await p.evaluate(async () => {
        const v = await fetch("/api/table").then((r) => r.json());
        return v.companies.flatMap((c: { people: { cells: Record<string, { v?: string }> }[] }) => c.people).map((x: { cells: Record<string, { v?: string }> }) => x.cells.email?.v).filter(Boolean);
      });
      check("...and their address is theirs to see", ana.some((x: string) => x.startsWith("ana@")), ana);
      const [l, now] = [paid("NEW", ".email"), (await me("NEW")).credits];
      check("...paid once: 3 credits", l.length === 1 && l[0].delta === -3 && now === was - 3, { l, was, now });
    });

    await run("Home, open it free", async () => {
      const p = await open("FREE", 390);
      const go = p.locator("[data-pick-open]").first();
      await go.waitFor();
      await sleep(2500);
      const was = (await me("FREE")).credits;
      const id = await p.locator("[data-pick]:has([data-pick-open])").first().getAttribute("data-pick");
      const back = restartOn("after");
      await go.click();
      await back();
      const named = await gone(p.locator(`[data-pick="${id}"] [data-pick-open]`));
      const its = (await table("FREE")).companies.find((c) => c.id === id)?.name;
      check("Home: today's free company, opened just before a restart: Home names it, for nothing", named && !!its && (await text(p)).includes(its) && (await me("FREE")).credits === was, [its, (await text(p)).slice(0, 700)]);
      await pic(p, "home-free");
    });

    await run("Home, Add to pipeline", async () => {
      const p = await open("NEW", 1280);
      const add = p.locator("[data-pick-add]").first();
      await add.waitFor();
      await sleep(2500);
      const id = await p.locator("[data-pick]:has([data-pick-add])").first().getAttribute("data-pick");
      const deals = () => (JSON.parse(readFileSync(file, "utf8")).pipeline[ID.NEW].entries as unknown[]).length;
      const n0 = deals();
      const back = restartOn("after", /pipeline\.add/);
      await add.click();
      await back();
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.locator("[data-day-head]").first().waitFor();
      await sleep(2500);
      check("Home: Add to pipeline, taken just before a restart: one deal, and Home doesn't ask for it again", deals() === n0 + 1 && (await p.locator(`[data-pick="${id}"] [data-pick-add]`).count()) === 0, { n0, now: deals() });
      await pic(p, "home-add");
    });

    await run("set-up", async () => {
      const p = await open("CAL", 390);
      const btn = (name: RegExp) => p.getByRole("button", { name }).first();
      await btn(/Build your ideal client/).waitFor();
      await sleep(1500);
      await btn(/Build your ideal client/).click();
      await btn(/Answer the questions myself/).click();
      await p.getByRole("radio", { name: /^Sales$/ }).first().click();
      const main = p.locator("main");
      const unsure = /^Not sure/;
      await main.getByRole("button", { name: unsure }).or(main.getByRole("radio", { name: unsure })).or(main.getByRole("checkbox", { name: unsure })).last().click();
      await btn(/Next: check and save/i).click();
      await btn(/Looks right/).waitFor();
      await sleep(500);
      const back = rig.update(AWAY);
      while (!rig.away()) await sleep(50);
      await p.reload({ waitUntil: "domcontentloaded" }).catch(() => null);
      await back;
      await p.reload({ waitUntil: "domcontentloaded" });
      await btn(/Looks right/).waitFor();
      check("set-up: reloaded over a restart, it is at the check, with their function", /Sales/.test(await p.locator("section[aria-label='Your function']").innerText()), (await text(p)).slice(0, 500));
      await sleep(1000);
      const saved = restartOn("after", /"type":"profile"/);
      await btn(/Looks right/).click();
      await saved();
      const next = p.getByText(/Know when a company may need you/).filter({ visible: true }).first();
      const gotOn = () => next.waitFor({ timeout: 25_000 }).then(() => true, () => false);
      // Merlin says the answer was lost: Looks right is there to tap again.
      if (!(await gotOn())) await pic(p, "setup-lost"), await btn(/Looks right/).click();
      check("set-up: Looks right, taken just before a restart: at most one more tap, then the next step", await gotOn(), (await text(p)).slice(0, 600));
      const m = (await table("CAL")).me;
      check("...saved as they answered", m.onboarded === true && m.function === "Sales", [m.onboarded, m.function]);
      await pic(p, "setup-next");
    });
  } finally {
    await rig.end();
    rmSync(dir, { recursive: true, force: true });
  }
}
/** Merlin asks before it spends, where it does. */
async function confirm(p: Page) {
  const yes = p.getByRole("dialog").getByRole("button", { name: /^(Unlock|Open)/ }).filter({ visible: true }).first();
  await yes.waitFor({ timeout: 2500 }).then(() => yes.click(), () => undefined);
}
await browser.close();
say(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
