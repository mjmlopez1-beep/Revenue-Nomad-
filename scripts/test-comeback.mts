/**
 * A deal and a workflow as the member left them, in a browser on the built app (scripts/readyRig.mts, everything made up):
 *  - Undo of a move brings back the stage and the snoozed day, and a reload says the same;
 *  - Rate benchmarks and the route come back to the open deal, on the Pipeline members have and on the new one;
 *  - days are the member's own: an evening in Los Angeles is never the day after;
 *  - a follow-up with nobody named says the company;
 *  - Advanced stays Advanced after Runs, and no step says Credits on a plan where it is free.
 *
 *   npm run build && npx tsx scripts/test-comeback.mts      PICS=<folder> keeps the pictures
 */
import path from "node:path";
import { localDay } from "../lib/localDay.ts";
import * as SM from "../lib/workflows/simple.ts";
import * as W from "./homeLoopWorld.mts";
import { nap, rig } from "./readyRig.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const [T, ID] = [W.TOK.LONG, W.ID.LONG];
const PICS = process.env.PICS;
const DAY = 864e5;
const LA = "America/Los_Angeles";
const iso = (ms: number) => new Date(ms).toISOString();
const words = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
/** 4 in the morning in UTC, 5 days ago: the evening before, in Los Angeles. */
const EVENING = `${iso(Date.now() - 5 * DAY).slice(0, 10)}T04:00:00.000Z`;
const [THERE, UTC] = [words(localDay(Date.parse(EVENING), LA)), words(EVENING.slice(0, 10))];
let name = "";
const world = (s: any, seed: any, t0: number) => {
  const old = s.pipeline[ID].entries[0];
  name = seed.companies.find((c: any) => c.id === old.companyId).fields.name;
  s.pipeline[ID].entries[0] = { ...old, stage: "proposal", dates: { reach: iso(t0 - 20 * DAY), sent: iso(t0 - 10 * DAY), proposal: EVENING }, via: { reach: "you", sent: "you", proposal: "you" }, to: {}, due: localDay(t0 + 6 * DAY, LA), follow: 1, value: 9000, log: [{ at: EVENING, text: "Moved to Proposal" }], notes: [], createdAt: iso(t0 - 20 * DAY), updatedAt: EVENING };
  (s.zones ??= {})[ID] = LA;
  s.billing.members[ID] = { ...(s.billing.members[ID] ?? {}), proUntil: iso(t0 + 20 * DAY), paidSince: iso(t0 - DAY) };
};
const port = Number(process.env.COMEBACK_PORT ?? 4636);
let failed = 0;

{
  const r = await rig("the Pipeline members have, and Workflows", port, { env: { RN_WORKFLOWS: "1", RN_WORKFLOWS_V2: "1", RN_PIPE2: "" }, world });
  const { check } = r;
  const step = async (what: string, f: () => Promise<void>) => f().catch((e) => check(`${what}: ran to its end`, false, String(e).slice(0, 400)));
  const p = await r.open(T, "/?p=pipeline", { timezoneId: LA });
  p.setDefaultTimeout(9000);
  const deal = p.getByRole("dialog", { name });
  const openDeal = async () => {
    await p.goto(`${r.BASE}/?p=pipeline`, { waitUntil: "load" });
    // The same address again is a reload: the deal that was open is open still.
    await p.getByText(name, { exact: true }).first().waitFor();
    await nap(700);
    if (!(await deal.isVisible())) await p.getByText(name, { exact: true }).first().click();
    await deal.waitFor();
  };
  const due = async () => /Due (?:\w{3} )?(\w{3} \d+)/.exec(await deal.innerText())?.[1];
  const entry = () => r.state().pipeline[ID].entries.find((e: any) => e.company === undefined && e.dates?.proposal === EVENING) ?? r.state().pipeline[ID].entries[0];

  console.log("\nDays");
  await step("days", async () => {
    await openDeal();
    const text = (await deal.innerText()) as string;
    check("how Merlin knows it: the evening it was, not the day after", text.includes(`on ${THERE}`) && !text.includes(`on ${UTC}`), text.slice(0, 900));
    check("the activity too", !text.includes(UTC), text.slice(-500));
    if (PICS) await p.screenshot({ path: path.join(PICS, "deal-1440.png") });
  });

  console.log("\nUndo");
  await step("undo", async () => {
    const first = await due();
    await deal.getByRole("button", { name: "Snooze 3 days" }).click();
    await r.until(async () => (await due()) !== first);
    const later = await due();
    await deal.getByRole("button", { name: "Target", exact: true }).click();
    await r.until(() => entry().stage === "reach");
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "Undo", exact: true }).first().click();
    await r.until(() => entry().stage === "proposal");
    await openDeal();
    check("snoozed, moved to Target, Undo: Proposal, on the snoozed day, also after a reload", entry().stage === "proposal" && later !== first && (await due()) === later, { first, later, now: await due(), stage: entry().stage });
  });

  console.log("\nComing back to the deal");
  for (const [what, tap] of [["Rate benchmarks", "See what to charge"], ["the route", "See the route"]] as const)
    await step(what, async () => {
      await openDeal();
      await deal.getByRole("button", { name: tap }).click();
      await p.waitForURL((u: URL) => !u.search.includes("p=pipeline"));
      await nap(1200);
      if (tap === "See the route") {
        await p.getByRole("button", { name: /^Back/ }).first().click();
      } else await p.goBack();
      await deal.waitFor().catch(() => null);
      check(`${what}, then Back: the same deal is open`, await deal.isVisible(), [p.url(), (await p.locator("main").innerText()).slice(0, 200)]);
    });

  console.log("\nNobody named");
  await step("nobody named", async () => {
    await openDeal();
    await deal.getByRole("button", { name: "Follow up", exact: true }).click();
    const sheet = p.getByRole("dialog").last();
    await sheet.getByText(/^A follow-up to/).first().waitFor();
    const text = (await sheet.innerText()) as string;
    check("the follow-up names the company, never them", text.includes(`A follow-up to ${name}`) && !/follow-up to them|To them|for them/.test(text), text.slice(0, 400));
    if (PICS) await p.screenshot({ path: path.join(PICS, "follow-1440.png") });
  });

  console.log("\nWorkflows");
  await step("workflows", async () => {
    const N = (id: string, name: string, type: string, x: number, settings: any = {}) => ({ id, type, name, on: true, settings, pos: { x, y: 80 } });
    const post = async (body: any) => (await r.call(T, "POST", "/api/workflows2", body)).j;
    const made = await post({ op: "save", name: "Say hello", mode: "advanced", version: { nodes: [N("n1", "Start", "trig.manual", 0), N("n2", "Who decides", "find.dm", 260), N("n3", "Tell me", "notify.bell", 520, { text: "Done" })], edges: [{ id: "a", from: "n1", out: "main", to: "n2" }, { id: "b", from: "n2", out: "main", to: "n3" }] } });
    check("made", !!made.id, made);
    await p.goto(`${r.BASE}/?p=alerts`, { waitUntil: "load" });
    await p.getByText("Say hello", { exact: true }).first().click();
    const adv = p.getByRole("button", { name: "Advanced", exact: true }).or(p.getByRole("tab", { name: "Advanced", exact: true })).or(p.getByRole("radio", { name: "Advanced", exact: true })).first();
    await adv.click();
    const canvas = p.locator(".wf-badges").first();
    await canvas.waitFor({ state: "attached" });
    if (PICS) await p.screenshot({ path: path.join(PICS, "canvas-1440.png") });
    const pills = await p.locator(".wf-pill.cr").allInnerTexts();
    check("the member's plan opens who decides for free, so no step says Credits", pills.length === 0, pills);
    const plain = await post({ op: "save", name: "Be first there", mode: "simple", cap: 2, version: SM.compileSimple(SM.SIMPLE_DEFAULT) });
    check("a simple one too", !!plain.id, plain);
    await p.goto(`${r.BASE}/?p=alerts`, { waitUntil: "load" });
    await p.getByText("Be first there", { exact: true }).first().click();
    const simple = p.getByRole("button", { name: "Simple", exact: true });
    await simple.waitFor();
    check("it opens in Simple", (await simple.getAttribute("aria-pressed")) === "true");
    await adv.click();
    await canvas.waitFor({ state: "attached" });
    await p.getByRole("button", { name: /^Runs/ }).or(p.getByRole("tab", { name: /^Runs/ })).first().click();
    await nap(500);
    await p.getByRole("button", { name: /^Editor/ }).or(p.getByRole("tab", { name: /^Editor/ })).first().click();
    await nap(700);
    check("Runs and back: still Advanced", (await adv.getAttribute("aria-pressed")) === "true" && (await canvas.count()) > 0);
    await simple.click();
    await p.getByRole("button", { name: /^Runs/ }).or(p.getByRole("tab", { name: /^Runs/ })).first().click();
    await p.getByRole("button", { name: /^Editor/ }).or(p.getByRole("tab", { name: /^Editor/ })).first().click();
    await simple.waitFor();
    check("Simple, Runs and back: Simple", (await simple.getAttribute("aria-pressed")) === "true");
  });
  check("no page errors", r.errors.length === 0, r.errors);
  failed += await r.end();
}

{
  const r = await rig("the new Pipeline", port + 1, { env: { RN_PIPE2: "1" }, world: (s, seed, t0) => (world(s, seed, t0), Object.assign(s.pipeline[ID].entries[0], { stage: "meeting", value: null, dates: { reach: iso(t0 - 20 * DAY), sent: iso(t0 - 10 * DAY), meeting: EVENING }, via: { reach: "you", sent: "you", meeting: "you" } })) });
  const { check } = r;
  const p = await r.open(T, "/?p=pipeline", { timezoneId: LA });
  p.setDefaultTimeout(9000);
  const step = async (what: string, f: () => Promise<void>) => f().catch((e) => check(`${what}: ran to its end`, false, String(e).slice(0, 400)));
  for (const [what, taps] of [["Rate benchmarks", ["[data-price]", "See what to charge"]], ["the route", ["More", "See who can introduce you"]]] as const)
    await step(what, async () => {
      await p.goto(`${r.BASE}/?p=pipeline`, { waitUntil: "load" });
      await p.getByText(name, { exact: true }).first().click();
      await p.getByRole("heading", { name }).first().waitFor();
      if (PICS) await p.screenshot({ path: path.join(PICS, `new-${taps[1].slice(-6)}.png`) });
      for (const t of taps) await (t.startsWith("[") ? p.locator(t) : p.getByRole("button", { name: t }).last()).click();
      await p.waitForURL((u: URL) => !u.search.includes("p=pipeline"));
      await nap(1200);
      await p.goBack();
      await p.getByRole("heading", { name }).first().waitFor().catch(() => null);
      check(`${what}, then Back: the same deal is open`, /p=pipeline/.test(p.url()) && (await p.getByRole("heading", { name }).first().isVisible()), [p.url(), (await p.locator("body").innerText()).slice(0, 400)]);
      const text = (await p.locator("body").innerText()) as string;
      check(`${what}: no day a day ahead`, !new RegExp(`${UTC}\\b`).test(text), text.match(new RegExp(`.*${UTC}.*`))?.[0]);
    });
  check("no page errors", r.errors.length === 0, r.errors);
  failed += await r.end();
}
process.exit(failed ? 1 : 0);
