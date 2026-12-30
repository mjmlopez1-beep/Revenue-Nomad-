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
 *   4  Build the case study: the page a buyer sees from the picked wins, word for word, nothing taken from the one that is there.
 *   5  Private: another member, the plan, the export, the shared table, the log, a closed account, a merged company.
 *   6  Served: the screens at 390 and 1280.
 */
import { rmSync } from "node:fs";
import path from "node:path";
import { readFileSync } from "node:fs";
import { AI_NAMES, AI_WORD, EM_DASH } from "./copyRules.mts";
import { DAY, ROOT, call, catchLog, check, count, findPlaywright, logged, newDir, noticesTwice, ownEnv, refused, say, shotsDir, startApp, switchTo, tok, watchNotices, writeData } from "./pulseRig.mts";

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
  const SH = await import("../lib/caseShare/store");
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

  say("\n2b. Names that may not be printed");
  const named = await W.addWin(V, { client: "Juniper Field", day: d(2), what: "Renee Oduya signed the plan", detail: "Renee said so. Marcus Bell agreed" }, {}, NOW);
  const praised = await T.tableInternals.mutate((s, sd) => W.saveWinsIn(s, "mem_vera", { companyId: "c_juni", name: "Juniper Field" }, [{ day: d(2), what: "Best month we ever had", detail: "Renee Oduya, COO", from: { by: "hand" }, see: "you", said: true }], NOW) && !!sd);
  const recNow = async () => (await W.winsView(V, {}, NOW)).clients.find((x) => x.companyId === pub("c_juni"))!.wins;
  check("nobody asked: as the member wrote it", praised && JSON.stringify(await recNow()).includes("Renee Oduya signed the plan") && named.added);
  await T.nameOffByName("Renee Oduya", "Juniper Field");
  const rec = await recNow();
  check("someone at the client took their name off: the record doesn't print it, everyone else's stays", !JSON.stringify(rec).includes("Renee") && rec.some((x) => x.what === "Someone there signed the plan" && x.detail === "Someone there said so. Marcus Bell agreed") && rec.some((x) => x.said && x.detail === "The COO"), rec);
  await T.tableInternals.mutate((s) => void delete s.leadersRemoved);
  check("  asked each time", JSON.stringify(await recNow()).includes("Renee Oduya"));
  for (const x of await recNow()) if (/signed the plan|Best month/.test(x.what)) await W.removeWin(V, x.id, {}, NOW);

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
  const B = await import("../lib/wins/caseOf");
  const previewOf = async (id: string, hide = false) => (await SH.pagePreview(V, { caseId: id, hideClient: hide }, {}, NOW)).case!;
  for (const [what, want] of [
    ["12 meetings in the first month", "12|meetings in the first month"],
    ["$40K in new business", "$40K|in new business"],
    ["Demo rate went from 20% to 34%", "Demo rate:20%>34%"],
    ["Compared 9 competitors", ""],
    ["2026 plan agreed", ""],
    ["90 day plan agreed", ""],
    ["1 on 1 calls with every rep", ""],
  ] as const) {
    const f = B.figureOf(what);
    check(`the figure in "${what}": ${want || "none, so it stays a line"}`, (!f ? "" : "pair" in f ? `${f.pair.k}:${f.pair.before}>${f.pair.after}` : `${f.n}|${f.k}`) === want, f);
  }
  const add = async (client: string, what: string, day: string, detail = "", see = "client") => {
    const r = await W.addWin(V, { client, what, day, detail, see }, {}, NOW);
    return { id: r.id, c: r.clientId };
  };
  const w = [
    await add("Dunmere Freight", "New market picked", "2024-03-12", "At the team's offsite."),
    await add("Dunmere Freight", "Demo rate went from 20% to 34%", "2024-06-02", "Said by the founder"),
    await add("Dunmere Freight", "100 meetings in 90 days", "2024-09-20", "Most came from phone calls"),
    await add("Dunmere Freight", "First sales playbook written", "2024-10-04", "Reviewed by the team"),
    await add("Dunmere Freight", "Two reps moved teams", "2024-10-05", "", "you"),
  ];
  const built = await call(WR.POST, { op: "build", client: w[0].c, wins: w.slice(0, 4).map((x) => x.id) }, "vera");
  const st = built.j.study as Awaited<ReturnType<typeof E.saveCase>>;
  check("a new case study is the member's own draft, with the facts of their seat there", built.status === 200 && st.status === "draft" && st.client.name === "Dunmere Freight" && st.role === "Fractional VP Sales" && st.industry === "Freight & Trucking" && !!st.seatId, built.text);
  check("its title is the newest win with a figure, word for word", st.title === "100 meetings in 90 days", st.title);
  check("its dates are the first and the last win's", st.dates === "Mar 2024 to Oct 2024", st.dates);
  check("each win is one line, never glued together", st.answers.did === "New market picked · At the team's offsite\nFirst sales playbook written · Reviewed by the team" && st.answers.numbers === "Demo rate went from 20% to 34% · Said by the founder\n100 meetings in 90 days · Most came from phone calls", st.answers);
  check("nothing it doesn't know is filled in", st.answers.problem === "" && !st.quote && st.took === "");
  check("in a proposal each win reads as a sentence", st.text.includes("ew market picked · At the team's offsite. First sales playbook written · Reviewed by the team.") && st.text.includes("emo rate went from 20% to 34% · Said by the founder. 100 meetings in 90 days · Most came from phone calls."), st.text);
  check("the win only the member sees isn't on it unless they pick it", !JSON.stringify(st).includes("Two reps moved"));
  const pg = await previewOf(st.id);
  check("the page: the title's detail under it, the other numbers big, the rest a line each", pg.kit!.lead === "Most came from phone calls" && JSON.stringify(pg.kit!.big) === '[{"n":"20% to 34%","k":"Demo rate","d":"Said by the founder"}]' && JSON.stringify(pg.kit!.wins) === JSON.stringify([{ what: "New market picked", detail: "At the team's offsite" }, { what: "First sales playbook written", detail: "Reviewed by the team" }]) && pg.did === "" && pg.kit!.words === "", pg);
  const on = JSON.stringify([pg.title, pg.kit, pg.did, pg.problem]);
  check("no win is on the page twice", ["100 meetings", "Demo rate", "New market", "sales playbook"].every((x) => on.split(x).length === 2), on);
  const again2 = await W.buildCase(V, { client: w[0].c, wins: w.map((x) => x.id) }, {}, NOW);
  check("built again: the same case study, with only the new line added", again2.study.id === st.id && again2.study.answers.did === `${st.answers.did}\nTwo reps moved teams` && again2.study.answers.numbers === st.answers.numbers && again2.study.outcomes.length === 1, again2.study.answers);
  const fin = await E.saveCase(V, { id: st.id, answers: { problem: "The founder ran every sale alone and deals went quiet." }, status: "ready" }, {}, NOW);
  check("the one missing answer makes it ready", fin.status === "ready" && (await previewOf(st.id)).problem.startsWith("The founder ran"));
  await E.saveCase(V, { id: st.id, title: "Sales at Dunmere Freight", answers: { did: st.answers.did.replace("New market picked", "Picked the Texas market at Dunmere Freight") } }, {}, NOW);
  const ed = await previewOf(st.id, true);
  check("a line the member changes is their own words, and the old title's win is a number again", ed.did === "Picked the Texas market at the client · At the team's offsite" && ed.kit!.big.some((x) => x.n === "100" && x.k === "meetings in 90 days") && ed.kit!.wins!.length === 1, ed);
  check("a hidden client's name is nowhere on the page", !JSON.stringify(ed).includes("Dunmere"), ed);
  const mineK = await E.saveCase(V, { clientName: "Kestrel Bio", title: "My own title", answers: { problem: "My words", did: "What I wrote", numbers: "Win rate went from 22% to 31%." } }, {}, NOW);
  const kb = await add("Kestrel Bio", "12 demos booked", "2026-02-03");
  const kept = (await W.buildCase(V, { client: kb.c, wins: [kb.id] }, {}, NOW)).study;
  check("what is on a case study stays", kept.id === mineK.id && kept.title === "My own title" && kept.answers.problem === "My words" && kept.answers.did === "What I wrote" && kept.answers.numbers === "Win rate went from 22% to 31%.\n12 demos booked" && (await previewOf(kept.id)).kit!.big.length === 2, kept);
  const one = await add("Pinecrest Labs", "Hired the first rep", "2026-05-03");
  const ps = (await W.buildCase(V, { client: one.c, wins: [one.id] }, {}, NOW)).study;
  check("one win: one month, and the win as its title", ps.dates === "May 2026" && ps.title === "Hired the first rep", ps);
  for (const [name, body, code] of [["no win picked", { op: "build", client: w[0].c, wins: [] }, 400], ["a win of another client", { op: "build", client: w[0].c, wins: [kb.id] }, 400], ["a client that isn't there", { op: "build", client: "wc_none", wins: [kb.id] }, 404]] as const) check(`${name}: refused in words`, (await call(WR.POST, body, "vera")).status === code);
  check("another member can't build from it", (await call(WR.POST, { op: "build", client: w[0].c, wins: [w[0].id] }, "dana")).status === 404);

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
  const texts = ["app/post/ui3/work/evidence/wins/WinsCard.tsx", "app/post/ui3/work/evidence/wins/CasePageSheet.tsx", "app/post/ui3/work/evidence/wins/api.ts", "lib/wins/store.ts", "lib/wins/types.ts"].map((p) => readFileSync(path.join(ROOT, p), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""));
  check("no em dash, no word for the tool", texts.every((x) => !EM_DASH.test(x) && !AI_WORD.test(x)) && !AI_NAMES.test(texts[0]));
  check("each short note is one sentence", (texts[0].match(/toast\([^)]*\)/g) ?? []).every((x) => !/[.!?]\s+[A-Z]/.test(x)));
}

async function served() {
  say("\n7. Served");
  const PORT = Number(process.env.PULSE_WINS_PORT || process.env.PORT || 5895);
  const sdir = newDir("pulsewins-http");
  /** Wins of one day are read newest written first: the ones listed first here. */
  let made = 0;
  const at = (day: string, what: string, detail = "", more = {}) => ({ id: `wn_${what.replace(/\W/g, "").slice(0, 12)}`, day, what, detail, from: { by: "hand" }, see: "client", createdAt: `${day}T12:${59 - made++}:00.000Z`, ...more });
  const yr = new Date(NOW).getUTCFullYear();
  /** That many days back, and never last year's: in the first days of January they are all January 1. */
  const here = (back: number) => (d(back) < `${yr}-01-01` ? `${yr}-01-01` : d(back));
  writeData(sdir, {
    wins: {
      mem_vera: [
        {
          id: "wc_lark",
          companyId: "c_lark",
          name: "Larkfield Energy",
          wins: [
            at(here(0), "Compared 9 competitors", "Shown to Marcus and the team"),
            at(here(3), "100 meetings in 90 days", "Most came from phone calls", { from: { by: "agent", app: "Claude", call: { title: "Weekly sales sync", day: here(3) } } }),
            at(here(5), "Two reps moved to the new team", "", { see: "you" }),
            at(`${yr - 1}-12-11`, "Reply rate went from 2% to 8%", "After the new first email"),
            at(`${yr - 1}-12-02`, "12 demos booked in one week"),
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
        await watchNotices(p);
        await p.addInitScript({ content: `try { localStorage.setItem("x", "1") } catch {}` });
        await p.goto(`${srv.base}/?p=evidence`);
        const card = p.locator("[data-wins]");
        await card.waitFor({ timeout: 30_000 });
        const words = await card.innerText();
        check(`the record at ${width}: the year, the client, newest first`, new RegExp(`Your ${yr} wins at Larkfield Energy`).test(words) && words.indexOf("Compared 9 competitors") < words.indexOf("100 meetings in 90 days") && !words.includes("playbook"), words);
        await card.scrollIntoViewIfNeeded();
        await flat("the record");
        await shot("w1-record");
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
        await sheet.getByPlaceholder("12 meetings in the first month").fill(`Weekly report ${width === 390 ? "started" : "agreed"}`);
        await flat("the form");
        await shot("w3-add");
        const small = await sheet.locator("button").evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent && e.getBoundingClientRect().height < 40 && !e.matches(".m-iconbtn, .m-more")).map((e) => e.textContent));
        check(`every button of the form at ${width} is tall enough to tap`, small.length === 0, small);
        await sheet.getByRole("button", { name: "Save the win" }).click();
        await sheet.waitFor({ state: "detached" });
        await card.getByRole("button", { name: "Add a win" }).click();
        await sheet.getByPlaceholder("12 meetings in the first month").fill(`Weekly report ${width === 390 ? "started" : "agreed"}`);
        await sheet.getByRole("button", { name: "Save the win" }).click();
        await sheet.waitFor({ state: "detached" });
        check(`one field and one tap add a win at ${width}`, (await card.innerText()).includes(`Weekly report ${width === 390 ? "started" : "agreed"}`) && Date.now() - t0 < 60_000);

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
        await shot("w4-clients");

        await card.getByRole("button", { name: "Build the case study" }).click();
        await p.locator("[data-wins-build]").waitFor();
        const off = await p.locator("[data-wins-build] input:not(:checked)").count();
        check(`the picker at ${width}: a win only the member sees is left out`, off === 1 && (await p.locator("[data-wins-build]").innerText()).includes("Only you see it"));
        await shot("w5-pick");
        await sheet.getByRole("button", { name: /^Use \d+ wins$/ }).click();
        const pageEl = p.locator("[data-page-preview]");
        await pageEl.waitFor();
        const seen = await pageEl.innerText();
        const count1 = (x: string) => seen.split(x).length - 1;
        check(`the page a buyer sees opens at ${width}: a title, the dates, each win once and not the private one`, (await pageEl.locator("h1").innerText()) === "100 meetings in 90 days" && new RegExp(`Sep ${yr - 1} to`).test(seen) && ["100 meetings in 90 days", "New market picked", "First sales playbook written", "Compared 9 competitors", "Weekly report"].every((x) => count1(x) >= 1) && count1("100 meetings in 90 days") === 1 && !seen.includes("Two reps moved"), seen);
        check(`each win at ${width} is a line of its own`, (await pageEl.locator(".cd-wins li").count()) >= 3 && !/picked\. At/.test(seen));
        check(`the results at ${width} are numbers`, JSON.stringify(await pageEl.locator(".cd-nums li > b").allInnerTexts()) === '["2% to 8%","12"]', await pageEl.locator(".cd-nums").innerText());
        check(`the whole page shows at ${width}, nothing cut off`, await pageEl.evaluate((e) => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1));
        await flat("the page");
        await shot("w6-page");
        if (width === 390) {
          const need = p.locator("[data-case-need]");
          check("only the one missing thing is asked for", (await need.count()) === 1 && (await need.locator("h3").innerText()) === "What was wrong before you started?" && (await need.locator("textarea, input").count()) === 1);
          await need.locator("textarea").fill("Too short");
          await need.getByRole("button", { name: "Add it" }).click();
          check("a word or two isn't enough, and it says so", (await need.innerText()).includes("Write one full sentence."));
          await need.locator("textarea").fill("The founder ran every sale alone and deals went quiet");
          await need.getByRole("button", { name: "Add it" }).click();
        }
        await p.locator("[data-case-done]").waitFor();
        await p.waitForFunction(() => /Before/.test(document.querySelector("[data-page-preview]")?.textContent ?? ""));
        await p.locator(".toasts").getByRole("button").first().click({ timeout: 1500 }).catch(() => null);
        await shot("w7-ready");
        await p.locator("[data-case-done]").getByRole("button", { name: "Change it" }).click();
        await p.locator(".ev-form").waitFor();
        check(`Change it at ${width} opens the form with the title and dates filled`, (await p.locator(".ev-form input").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value).join("|"))).includes("100 meetings in 90 days"));
        const n = await noticesTwice(p);
        check(`every notice at ${width} is one sentence, said once`, n.seen.length >= 2 && n.bad.length === 0, n);
        const real = errs.filter((e) => !/favicon|Failed to load resource/.test(e));
        check(`no error in the browser at ${width}`, real.length === 0, real.slice(0, 3));
        await ctx.close();
      }
      for (const who of ["vera", "dana", "admin"]) {
        const table = await fetch(`${srv.base}/api/table`, { headers: { cookie: `rn_table=${tok(who)}` } }).then((x) => x.text());
        // Vera's own ready case study is in her own table, as before; the record it came from never is.
        check(`the shared table for ${who} has no win in it`, table.length > 1000 && !(who === "vera" ? /Two reps moved|Weekly sales sync|"wins"/ : /Compared 9|100 meetings|Two reps moved|Weekly sales sync/).test(table), table.length);
      }
      check("one case study came of it, private to the member", !(await fetch(`${srv.base}/api/evidence`, { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${V}` }, body: '{"op":"list","reveal":true}' }).then((x) => x.json()).then((x: { cases: unknown[] }) => x.cases.length !== 1)));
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
