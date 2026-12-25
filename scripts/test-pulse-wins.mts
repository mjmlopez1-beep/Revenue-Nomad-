/**
 * The new Evidence Bank, part 2 (RN_PULSE_WINS): the record of wins, kept per client. Every name and number is made up.
 *
 *   npx tsx scripts/test-pulse-wins.mts      (PULSE_WINS_PORT=5895 by default; the served part needs `next build`)
 *   PULSE_WINS_HTTP=0                         the in-process part alone
 *   SHOTS_DIR=<dir>                           keeps a picture of each screen at 390 and 1280
 *
 *   1  Off: the route, the bank's answer and the connector are as they were.
 *   2  Adding, changing and removing, by hand: the client by its seat or as typed, the day, who may see it, the limits.
 *   3  From the member's own Claude: where it came from is kept, only the member sees it, the same win is kept once.
 *   4  Build the case study: the picked wins word for word, nothing taken from the case study that is there.
 *   5  Private: another member, the plan, the export, the shared table, the log, a closed account, a merged company.
 *   6  Served: the screens at 390 and 1280.
 */
import { rmSync } from "node:fs";
import path from "node:path";
import { readFileSync } from "node:fs";
import { AI_NAMES, AI_WORD, EM_DASH } from "./copyRules.mts";
import { DAY, ROOT, call, catchLog, check, count, findPlaywright, logged, newDir, ownEnv, refused, say, shotsDir, startApp, switchTo, tok, writeData } from "./pulseRig.mts";

catchLog();
const dir = newDir("pulsewins");
writeData(dir);
ownEnv(dir);
const NOW = Date.now();
const d = (back: number) => new Date(NOW - back * DAY).toISOString().slice(0, 10);
const V = tok("vera");

async function inProcess() {
  const T = await import("../lib/table");
  const W = await import("../lib/wins/store");
  const Y = await import("../lib/wins/types");
  const E = await import("../lib/evidence/store");
  const WR = await import("../app/api/wins/route");
  const { addWinTool } = await import("../lib/mcp/wins");
  const { AGENT_TOOLS } = await import("../lib/mcp/agentTools");
  const pub = (id: string) => T.tableInternals.pubId(id);
  const member = async (id: string) => T.tableInternals.memberIndex(await T.loadSeed(), await T.loadState()).byId.get(`mem_${id}`)!;

  say("\n1. Off");
  switchTo(process.env, 1);
  check("the route isn't there", (await call(WR.POST, { op: "list" }, "vera")).status === 404 && (await call(WR.POST, { op: "add", client: "Larkfield Energy", day: d(1), what: "x" }, "vera")).status === 404);
  const off = await E.listEvidence(V, { reveal: true }, NOW);
  check("the bank's answer has no wins", !!off.kit && !("wins" in off.kit));
  check("a write from anywhere else is refused, and nothing is kept", (await refused(W.addWin(V, { client: "Larkfield Energy", day: d(1), what: "A win" })))?.message === W.WINS_WORDS.off && !(await T.loadState()).wins);
  check("add_win is in Agent access only with the switch", AGENT_TOOLS.some((x) => x.key === "add_win" && x.needs === "wins"));
  switchTo(process.env, 2);

  say("\n2. By hand");
  const a = await call(WR.POST, { op: "add", company: pub("c_lark"), client: "Larkfield Energy", day: d(2), what: "12 meetings in the first month", detail: "All from phone calls" }, "vera");
  const c0 = (a.j.clients as { id: string; companyId: string; name: string; wins: Record<string, string>[] }[])[0];
  check("a win is kept with its day, its detail and where it came from", a.status === 200 && c0.name === "Larkfield Energy" && c0.wins[0].day === d(2) && c0.wins[0].detail === "All from phone calls" && c0.wins[0].source === "You added it" && c0.wins[0].see === "client", a.text);
  check("the client's id is the company's own, as a public id", c0.companyId === pub("c_lark") && !a.text.includes("c_lark"), a.text);
  const typed = await W.addWin(V, { client: "  larkfield energy, inc ", day: d(30), what: "First sales playbook written" }, {}, NOW);
  check("the same client typed another way is the same record", typed.clients.length === 1 && typed.clients[0].wins.length === 2 && typed.clients[0].name === "Larkfield Energy", typed.clients);
  check("newest first", typed.clients[0].wins[0].day > typed.clients[0].wins[1].day);
  const free = await W.addWin(V, { client: "Kestrel Bio", day: d(1), what: "Hired the first two reps", see: "you" }, {}, NOW);
  check("a client Merlin doesn't know is taken as typed, with no company", free.clients[0].name === "Kestrel Bio" && free.clients[0].companyId === null && free.clients[0].wins[0].see === "you", free.clients[0]);
  const juni = await W.addWin(V, { company: pub("c_juni"), client: "Some other name", day: d(1), what: "A win" }, {}, NOW);
  const jc = juni.clients.find((x) => x.id === juni.clientId)!;
  check("a company's id under another name is never linked, and its name never told", jc.companyId === null && !JSON.stringify(juni).includes("Juniper"), jc);
  check("an id with no name is refused the same way", (await refused(W.addWin(V, { company: pub("c_juni"), day: d(1), what: "A win" }, {}, NOW)))?.message === W.WINS_WORDS.client);
  const linked = await W.addWin(V, { company: pub("c_juni"), client: "Juniper Field", day: d(1), what: "A second win" }, {}, NOW);
  check("under its own name it is linked", linked.clients.find((x) => x.name === "Juniper Field")?.companyId === pub("c_juni"));
  const again = await W.addWin(V, { client: "Kestrel Bio", day: d(1), what: "hired the first two reps." }, {}, NOW);
  check("the same win on the same day is kept once", again.added === false && again.clients.find((x) => x.name === "Kestrel Bio")!.wins.length === 1);
  for (const [name, x, words] of [
    ["no client", { day: d(1), what: "x" }, W.WINS_WORDS.client],
    ["no words", { client: "Kestrel Bio", day: d(1), what: "  " }, W.WINS_WORDS.what],
    ["no day", { client: "Kestrel Bio", what: "x" }, W.WINS_WORDS.day],
    ["a day that isn't one", { client: "Kestrel Bio", day: "2026-02-31", what: "x" }, W.WINS_WORDS.day],
    ["a day to come", { client: "Kestrel Bio", day: d(-5), what: "x" }, W.WINS_WORDS.later],
  ] as const) check(`${name}: says what is missing`, (await refused(W.addWin(V, x, {}, NOW)))?.message === words);
  const long = await W.addWin(V, { client: "Kestrel Bio", day: d(3), what: `Line one\nline two ${"x".repeat(400)}`, detail: "y".repeat(999) }, {}, NOW);
  const lw = long.clients.find((x) => x.name === "Kestrel Bio")!.wins.find((x) => x.day === d(3))!;
  check("long words are cut to one line that fits", lw.what.length <= Y.WINS_KEEP.what && !lw.what.includes("\n") && lw.detail.length === Y.WINS_KEEP.detail);
  const id = c0.wins[0].id;
  const ch = await call(WR.POST, { op: "change", id, day: d(4), what: "14 meetings in the first month", detail: "", see: "you" }, "vera");
  const cw = (ch.j.clients as typeof typed.clients).flatMap((x) => x.wins).find((x) => x.id === id)!;
  check("a win can be changed, and keeps where it came from", cw.what === "14 meetings in the first month" && cw.day === d(4) && cw.detail === "" && cw.see === "you" && cw.source === "You added it", cw);
  check("a refused change leaves it as it was", (await refused(W.changeWin(V, id, { what: "" }, {}, NOW)))?.message === W.WINS_WORDS.what && JSON.stringify(await W.winsView(V, {}, NOW)).includes("14 meetings"));
  const gone = await call(WR.POST, { op: "remove", id: lw.id }, "vera");
  check("a removed win is gone", gone.status === 200 && !gone.text.includes(lw.id));
  check("removing it twice says so", (await call(WR.POST, { op: "remove", id: lw.id }, "vera")).status === 404);
  for (const b of ["{", "[]", '"x"', JSON.stringify({ op: "nothing" }), "x".repeat(9000), '{"op":"add","__proto__":{"client":"Z"}}']) {
    const r = await call(WR.POST, b, "vera");
    check(`a body that makes no sense is refused in words: ${b.slice(0, 24)}`, r.status >= 400 && r.status < 500 && typeof r.j.error === "string", r.text);
  }

  say("\n3. From the member's own Claude");
  const ctx = async (id: string) => ({ member: await member(id), origin: "", app: "claude.ai" }) as never;
  const t1 = await addWinTool(await ctx("vera"), { client: "Coppervale Health", day: d(6), what: "Demo rate went from 20% to 34%", detail: "Said by the founder", call_title: "Weekly sales sync", call_day: d(6) });
  const w1 = (t1.wins_there as Record<string, string>[])[0];
  check("the call it came from is kept by its title and day", w1.from === `Claude added it from your call Weekly sales sync, ${Y.dayWords(d(6))}` && t1.saved === true, t1);
  check("only the member sees it until they say their client may", w1.who_sees_it === "Only the member");
  const t2 = await addWinTool(await ctx("vera"), { client: "Coppervale Health", day: d(6), what: "Demo rate went from 20% to 34%" });
  check("saved again: kept once", t2.saved === false && (t2.wins_there as unknown[]).length === 1);
  const t3 = await addWinTool(await ctx("vera"), { client: "Coppervale Health", day: d(5), what: "Pipeline review every Monday", client_may_see: true });
  check("with their word, the client may see it", (t3.wins_there as Record<string, string>[])[0].who_sees_it === "The member and the client");
  check("no internal id in the answer", !/c_copper|mem_vera|wn_|wc_/.test(JSON.stringify([t1, t2, t3])));
  check("a member without the plan is told how to get it", /Evidence Bank is on/.test((await refused(addWinTool(await ctx("free"), { client: "Kestrel Bio", day: d(1), what: "x" })))?.message ?? ""));
  const tool = readFileSync(path.join(ROOT, "lib/mcp/wins.ts"), "utf8");
  check("the tool says: every number exactly as it was said, never one nobody said", /every number exactly as it was said: never round, add up, estimate or make one up/.test(tool));

  say("\n4. Build the case study");
  const v = (what: string, detail = "", day = d(1)) => ({ id: what, day, what, detail, see: "client" as const, source: "" });
  const ans = Y.answersFrom([v("Hired the first two reps", "In March", d(1)), v("12 meetings in the first month", "All from phone calls", d(9)), v("First sales playbook written.", "", d(20))]);
  check("wins with a figure are the numbers, the others what the member did, oldest first, word for word", ans.did === "First sales playbook written.\nHired the first two reps. In March." && ans.numbers === "12 meetings in the first month. All from phone calls." && ans.problem === "", ans);
  const kept = Y.answersFrom([v("Hired the first two reps"), v("A new one")], { problem: "My words", did: "Hired the first two reps.", numbers: "Mine" });
  check("what is on the case study stays, and no line goes on twice", kept.problem === "My words" && kept.did === "Hired the first two reps.\nA new one." && kept.numbers === "Mine", kept);
  check("a line that doesn't fit is left out whole", Y.answersFrom([v("z".repeat(60))], undefined, 40).did === "");
  const saved = await E.saveCase(V, { clientName: "Larkfield Energy", answers: ans }, {}, NOW);
  check("the case study is a draft until the member says it is ready", saved.status === "draft");

  say("\n5. Private");
  check("signed out: nothing", (await call(WR.POST, { op: "list" })).status === 401);
  const dana = await call(WR.POST, { op: "list" }, "dana");
  check("another member sees none of it, and can't change it", (dana.j.clients as unknown[]).length === 0 && (await call(WR.POST, { op: "change", id, what: "theirs" }, "dana")).status === 404 && (await call(WR.POST, { op: "remove", id }, "dana")).status === 404);
  const fr = await call(WR.POST, { op: "add", client: "Kestrel Bio", day: d(1), what: "x" }, "free");
  check("on Free it says which plan it is on, with the way there", fr.status === 403 && typeof fr.j.upgrade === "string", fr.text);
  const marks = ["12 meetings", "14 meetings", "Hired the first two", "Demo rate", "Weekly sales sync"];
  const leaks = (x: unknown) => marks.filter((m) => JSON.stringify(x ?? null).includes(m));
  const s = await T.loadState();
  const exp = await T.exportState();
  check("the admin's export has none of it", leaks(exp).length === 0 && !("wins" in (exp as object)), Object.keys(exp).slice(0, 5));
  check("the log names no win and no client", !logged.some((x) => /Larkfield|Kestrel|Coppervale|meetings/.test(x.replace(/^(ok {2}|FAIL).*/s, ""))));
  const two = { mem_x: [{ id: "a", companyId: "c1", name: "One", wins: [{ id: "1", day: d(1), what: "A", from: { by: "hand" as const }, see: "client" as const, createdAt: "" }] }, { id: "b", companyId: "c2", name: "Two", wins: [{ id: "2", day: d(1), what: "A", from: { by: "hand" as const }, see: "client" as const, createdAt: "" }, { id: "3", day: d(1), what: "B", from: { by: "hand" as const }, see: "client" as const, createdAt: "" }] }] };
  Y.mergeCompanyWins(two, "c2", "c1");
  check("two records of one company become one client's, no win twice", two.mem_x.length === 1 && two.mem_x[0].wins.map((w) => w.what).join() === "A,B", two);
  Y.forgetCompanyWins(two, "c1");
  check("a company removed from Merlin: the wins keep the name and lose the link", !two.mem_x[0].companyId && two.mem_x[0].name === "One");
  check("they were kept until now", (s.wins?.mem_vera ?? []).length >= 4);
  await T.tableInternals.mutate((st, sd) => void T.tableInternals.purgeMember(st, sd, "mem_vera", new Date(NOW).toISOString()));
  check("a closed account keeps none", !(await T.loadState()).wins?.mem_vera);

  say("\n6. The words");
  const texts = ["app/post/ui3/work/evidence/wins/WinsCard.tsx", "app/post/ui3/work/evidence/wins/api.ts", "lib/wins/store.ts", "lib/wins/types.ts"].map((p) => readFileSync(path.join(ROOT, p), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""));
  check("no em dash, no word for the tool", texts.every((x) => !EM_DASH.test(x) && !AI_WORD.test(x)) && !AI_NAMES.test(texts[0]));
  check("each short note is one sentence", (texts[0].match(/toast\([^)]*\)/g) ?? []).every((x) => !/[.!?]\s+[A-Z]/.test(x)));
}

async function served() {
  say("\n7. Served");
  const PORT = Number(process.env.PULSE_WINS_PORT || process.env.PORT || 5895);
  const sdir = newDir("pulsewins-http");
  const at = (day: string, what: string, detail = "", more = {}) => ({ id: `wn_${what.replace(/\W/g, "").slice(0, 12)}`, day, what, detail, from: { by: "hand" }, see: "client", createdAt: `${day}T12:00:00.000Z`, ...more });
  const yr = new Date(NOW).getUTCFullYear();
  writeData(sdir, {
    wins: {
      mem_vera: [
        {
          id: "wc_lark",
          companyId: "c_lark",
          name: "Larkfield Energy",
          wins: [
            at(d(0), "Compared 9 competitors", "Shown to Marcus and the team"),
            at(d(3), "100 meetings in 90 days", "Most came from phone calls", { from: { by: "agent", app: "Claude", call: { title: "Weekly sales sync", day: d(3) } } }),
            at(d(5), "Two reps moved to the new team", "", { see: "you" }),
            at(`${yr - 1}-11-06`, "First sales playbook written", "Reviewed by Renee"),
            at(`${yr - 1}-09-22`, "New market picked", "At the team's offsite"),
          ],
        },
      ],
    },
  });
  const pw = findPlaywright();
  check("Playwright is here", !!pw);
  const shots = shotsDir();
  let srv = await startApp(PORT, sdir, 1);
  try {
    const r = await fetch(`${srv.base}/api/wins`, { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${V}` }, body: '{"op":"list"}' });
    const b = await fetch(`${srv.base}/api/evidence`, { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${V}` }, body: '{"op":"list","reveal":true}' }).then((x) => x.text());
    check("off: the wins that are kept are nowhere", r.status === 404 && !b.includes("competitors") && !b.includes('"wins"'));
  } finally {
    await srv.stop();
  }
  srv = await startApp(PORT, sdir, 2);
  try {
    if (!pw) throw new Error("no browser");
    const browser = await pw.chromium.launch();
    try {
      for (const width of [390, 1280]) {
        const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 800 }, deviceScaleFactor: 2 });
        await ctx.addCookies([{ name: "rn_table", value: V, url: srv.base }]);
        const p = await ctx.newPage();
        const errs: string[] = [];
        p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
        p.on("pageerror", (e) => errs.push(String(e)));
        const shot = async (name: string, sel?: string) => {
          if (!shots) return;
          await p.waitForTimeout(350);
          await (sel ? p.locator(sel).first() : p).screenshot({ path: path.join(shots, `${name}-${width}.png`) });
        };
        const flat = async (name: string) => check(`${name} at ${width}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
        await p.addInitScript({ content: `try { localStorage.setItem("x", "1") } catch {}` });
        await p.goto(`${srv.base}/?p=evidence`);
        const card = p.locator("[data-wins]");
        await card.waitFor({ timeout: 30_000 });
        const words = await card.innerText();
        check(`the record at ${width}: the year, the client, newest first`, new RegExp(`Your ${yr} wins at Larkfield Energy`).test(words) && words.indexOf("Compared 9 competitors") < words.indexOf("100 meetings in 90 days") && !words.includes("playbook"), words);
        await card.scrollIntoViewIfNeeded();
        await flat("the record");
        await shot("w1-record", "[data-wins]");
        await card.getByRole("button", { name: `See ${yr - 1}` }).click();
        check("the year before is one tap away", (await card.innerText()).includes("First sales playbook written"));
        await card.getByRole("button", { name: `See ${yr}` }).click();
        await card.getByText("100 meetings in 90 days").click();
        const sheet = p.locator(".m-sheet");
        await sheet.waitFor();
        check(`a win opened at ${width} says where it came from`, (await sheet.innerText()).includes("Claude added it from your call Weekly sales sync"), await sheet.innerText());
        await shot("w2-change");
        await sheet.getByRole("button", { name: "Close" }).click();

        await card.getByRole("button", { name: "Add a win" }).click();
        await sheet.waitFor();
        const t0 = Date.now();
        await sheet.getByPlaceholder("12 meetings in the first month").fill(`${width} calls logged`);
        await flat("the form");
        await shot("w3-add");
        const small = await sheet.locator("button").evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent && e.getBoundingClientRect().height < 40 && !e.matches(".m-iconbtn, .m-more")).map((e) => e.textContent));
        check(`every button of the form at ${width} is tall enough to tap`, small.length === 0, small);
        await sheet.getByRole("button", { name: "Save the win" }).click();
        await sheet.waitFor({ state: "detached" });
        check(`one field and one tap add a win at ${width}`, (await card.innerText()).includes(`${width} calls logged`) && Date.now() - t0 < 60_000);

        await card.getByRole("button", { name: "Add a win" }).click();
        await sheet.getByRole("button", { name: "Another client" }).click();
        await sheet.getByRole("combobox").fill(width === 390 ? "Norwood Dental" : "Pinecrest Labs");
        await p.keyboard.press("Enter");
        await sheet.getByPlaceholder("12 meetings in the first month").fill("The first price list agreed");
        await sheet.getByRole("button", { name: "Save the win" }).click();
        await sheet.waitFor({ state: "detached" });
        check(`a client typed by name at ${width} has its own record`, new RegExp(width === 390 ? "wins at Norwood Dental" : "wins at Pinecrest Labs").test(await card.innerText()), await card.innerText());
        await card.getByRole("button", { name: "Larkfield Energy" }).click();
        await card.scrollIntoViewIfNeeded();
        await shot("w4-clients", "[data-wins]");

        await card.getByRole("button", { name: "Build the case study" }).click();
        await p.locator("[data-wins-build]").waitFor();
        const off = await p.locator("[data-wins-build] input:not(:checked)").count();
        check(`the picker at ${width}: a win only the member sees is left out`, off === 1 && (await p.locator("[data-wins-build]").innerText()).includes("Only you see it"));
        await shot("w5-pick");
        await sheet.getByRole("button", { name: /^Use \d+ wins$/ }).click();
        const form = p.locator(".ev-form");
        await form.waitFor();
        const filled = await form.locator("textarea").evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value).join("\n"));
        check(`the case study at ${width} opens with the wins, word for word, and not the private one`, filled.includes("100 meetings in 90 days. Most came from phone calls.") && filled.includes("New market picked. At the team's offsite.") && !filled.includes("Two reps moved"), filled);
        await flat("the case study");
        await shot("w6-case");
        const real = errs.filter((e) => !/favicon|Failed to load resource/.test(e));
        check(`no error in the browser at ${width}`, real.length === 0, real.slice(0, 3));
        await ctx.close();
      }
      for (const who of ["vera", "dana", "admin"]) {
        const table = await fetch(`${srv.base}/api/table`, { headers: { cookie: `rn_table=${tok(who)}` } }).then((x) => x.text());
        check(`the shared table for ${who} has no win in it`, table.length > 1000 && !/Compared 9|100 meetings|Weekly sales sync/.test(table), table.length);
      }
      check("nothing was saved as a case study without a tap on Save", !(await fetch(`${srv.base}/api/evidence`, { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${V}` }, body: '{"op":"list","reveal":true}' }).then((x) => x.text())).includes("Most came from phone calls. "));
      check("the server's log names no client and no win", !/Larkfield|Norwood|meetings/.test(srv.log()));
    } finally {
      await browser.close();
    }
  } finally {
    await srv.stop();
    rmSync(sdir, { recursive: true, force: true });
  }
}

try {
  await inProcess();
  if (process.env.PULSE_WINS_HTTP !== "0") await served();
} catch (e) {
  count.failures++;
  say(`FAIL the run threw: ${(e as Error).stack ?? e}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
say(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
