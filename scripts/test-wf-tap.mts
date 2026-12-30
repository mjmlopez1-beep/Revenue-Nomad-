/**
 * A workflow's note that waits for the member's tap, in a browser on the built app (scripts/readyRig.mts, everything made up):
 *  - a real run is approved, edited, undone and skipped from Runs, and from Messages, and the run follows each tap;
 *  - a test ends by itself, done, and never sits with the runs that wait; so does a test saved before that.
 *
 *   npm run build && npx tsx scripts/test-wf-tap.mts      PICS=<folder> keeps the pictures
 */
import path from "node:path";
import { seal } from "../lib/google/crypto.ts";
import * as W from "./homeLoopWorld.mts";
import { nap, rig } from "./readyRig.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const [T, ID] = [W.TOK.LONG, W.ID.LONG];
const PICS = process.env.PICS;
const r = await rig("wf-tap", Number(process.env.WFTAP_PORT ?? 4634), {
  env: { RN_WORKFLOWS: "1", RN_WORKFLOWS_V2: "1", RN_SEND: "1", GOOGLE_CLIENT_ID: "client-test.apps.example", GOOGLE_CLIENT_SECRET: "secret-test", RN_ULTRA: "on", RN_PROPOSALS: "on" },
  world: (s, _seed, t0) => {
    s.billing.members[ID] = { ...(s.billing.members[ID] ?? {}), proUntil: new Date(t0 + 20 * 864e5).toISOString(), paidSince: new Date(t0 - 864e5).toISOString() };
    const at = new Date(t0).toISOString();
    (s.outbox ??= {})[ID] = { yes: at, items: [], sent: [], grant: { token: seal("REFRESH-made-up"), email: "jordan@example.com", scopes: ["https://www.googleapis.com/auth/gmail.send"], connectedAt: at, status: "ok" } };
  },
});
const { check } = r;
let failed = 1;
try {
  const N = (id: string, type: string, settings: any = {}) => ({ id, type, name: id === "s" ? "I approve" : id, on: true, settings, pos: { x: 0, y: 0 } });
  const E = (from: string, to: string, out = "main") => ({ id: `e_${from}_${out}_${to}`, from, out, to });
  const post = async (body: any) => {
    const a = await r.call(T, "POST", "/api/workflows2", body);
    if (a.status !== 200) throw new Error(`${body.op}: ${JSON.stringify(a.j)}`);
    return a.j;
  };
  const mk = async (name: string, to: string, ask = false) => {
    const nodes = [N("t", "trig.manual"), ...(ask ? [N("q", "logic.ask", { question: "Go ahead?" })] : []), N("s", "act.send", { to, subject: "Hello from Jordan", body: "Hi Vera, a short hello." }), N("ok", "notify.bell", { text: "Sent" }), N("sk", "notify.bell", { text: "Skipped" })];
    const edges = [...(ask ? [E("t", "q"), E("q", "s", "yes")] : [E("t", "s")]), E("s", "ok", "sent"), E("s", "sk", "skipped")];
    const { id } = await post({ op: "save", name, mode: "advanced", version: { nodes, edges } });
    await post({ op: "live", id });
    await post({ op: "on", id, on: true });
    return id as string;
  };
  const wf = await mk("Say hello", "vera@coppervale.example");
  const bare = await mk("Say hello, no address", "", true);
  const runs = () => ((r.state().workflows[ID].graphRuns ?? []) as any[]).filter((x) => x.wf === wf && !x.test);
  const took = (id: string) => runs().find((x) => x.id === id)?.nodes.find((n: any) => n.node === "s")?.out;
  const box = () => r.state().outbox[ID].items as any[];
  const make = async () => {
    const had = new Set(runs().map((x) => x.id));
    await post({ op: "run", id: wf });
    await r.until(() => runs().some((x) => !had.has(x.id) && x.wait?.outbox));
    const x = runs().find((y) => !had.has(y.id));
    return { id: x.id as string, note: x.wait.outbox as string };
  };
  const p = await r.open(T, "/?p=alerts");
  const sheet = p.getByRole("dialog");
  const openRuns = async (name: string) => {
    await p.goto(`${r.BASE}/?p=alerts`, { waitUntil: "load" });
    await p.locator(".m-tr", { has: p.getByText(name, { exact: true }) }).getByRole("button", { name: /Runs/ }).click();
    await p.getByRole("table", { name: "Runs" }).waitFor();
  };
  const review = async () => {
    await openRuns("Say hello");
    await p.getByRole("button", { name: "Review and approve" }).first().click();
    await sheet.getByRole("button", { name: "Approve and send" }).waitFor();
  };

  console.log("A real run, from Runs");
  const a = await make();
  await review();
  await sheet.getByLabel("Subject").fill("Edited subject");
  await sheet.locator("textarea").fill("Edited words.");
  await sheet.getByRole("button", { name: "Approve and send" }).click();
  await r.until(() => box().find((x) => x.id === a.note)?.status === "queued" && took(a.id) === "sent");
  const na = box().find((x) => x.id === a.note);
  check("edited and approved: that note is on its way, in the member's words, and the run went on", na.status === "queued" && na.subject === "Edited subject" && na.body === "Edited words." && took(a.id) === "sent", na);
  await sheet.getByRole("button", { name: "Undo" }).click();
  check("Undo: nothing goes, and the run stops there", await r.until(() => box().find((x) => x.id === a.note)?.status === "cancelled" && runs().find((x) => x.id === a.id)?.status === "stopped"));
  const b = await make();
  await review();
  await sheet.getByRole("button", { name: "Skip" }).click();
  check("skipped: nothing goes, and the run takes Skipped", await r.until(() => box().find((x) => x.id === b.note)?.status === "cancelled" && took(b.id) === "skipped"), runs().find((x) => x.id === b.id));

  console.log("\nA real run, from Messages");
  const c = await make();
  const d = await make();
  const m = await r.open(T, "/?p=messages");
  const rows = m.locator(".sd-row");
  await rows.first().waitFor({ timeout: 30_000 });
  check("both notes are there", (await rows.count()) === 2, await rows.allInnerTexts());
  await rows.first().getByRole("button", { name: "Remove" }).click();
  await r.until(() => [c, d].some((x) => took(x.id) === "skipped"));
  const [gone, left] = took(c.id) === "skipped" ? [c, d] : [d, c];
  check("removed: nothing goes, and its run takes Skipped", box().find((x) => x.id === gone.note).status === "cancelled" && runs().find((x) => x.id === left.id).status === "waiting");
  await r.until(async () => (await rows.count()) === 1);
  await rows.first().locator(".sd-row-b").click();
  await m.getByRole("dialog").getByLabel("Subject").fill("Edited in Messages");
  await m.getByRole("dialog").getByRole("button", { name: /Approve and send/ }).click();
  check("edited and approved: on its way, and its run went on", await r.until(() => box().find((x) => x.id === left.note)?.status === "queued" && took(left.id) === "sent"), box().find((x) => x.id === left.note));
  check("...with the member's words", box().find((x) => x.id === left.note)?.subject === "Edited in Messages");

  console.log("\nA test");
  const before = box().length;
  for (const id of [wf, bare]) {
    const { run } = await post({ op: "test", id });
    check("it ends by itself, done", run.status === "done" && !run.wait && run.nodes.at(-1).node === "s" && run.nodes.every((n: any) => n.status === "done"), run.nodes.map((n: any) => [n.node, n.status, n.note]));
  }
  check("nothing was made to approve", box().length === before);
  await openRuns("Say hello");
  const chip = p.getByRole("button", { name: /Waiting for you/ });
  check("Waiting for you counts none", /\b0\)?$/.test((await chip.innerText()).trim()), await chip.innerText());
  const row = p.getByRole("row").filter({ hasText: "Test" }).first();
  check("its row says Done, with nothing to approve", /Done/.test(await row.innerText()) && (await p.getByRole("button", { name: "Review and approve" }).count()) === 0, await row.innerText());
  await row.click();
  await sheet.getByText("The test is done.").waitFor();
  const said = (await sheet.innerText()) as string;
  check("opened, it says done and what a live run does there", /Test: a live run waits here for your tap\./.test(said) && !/Waiting/.test(said), said);
  await nap(400);
  if (PICS) await p.screenshot({ path: path.join(PICS, "wf-test-1440.png") });
  check("no page errors", r.errors.length === 0, r.errors);
} catch (e) {
  check("the suite ran to its end", false, [String(e), r.log().slice(-600)]);
} finally {
  failed = await r.end();
}
process.exit(failed ? 1 : 0);
