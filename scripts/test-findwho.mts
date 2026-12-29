/**
 * Checks of "Find who I know" on Warm Paths (RN_FINDWHO, lib/google/find.ts, lib/paths/findwho.ts), on the made-up world in
 * scripts/findwho-world.mts and a fake Google on 127.0.0.1:
 *
 *   npx tsx scripts/test-findwho.mts
 *
 * Off, Google connects and reads as it did. On, what a look finds counts nowhere until Keep, only the member sees it, who is
 * left out stays out and is kept as a hash only, one person can be kept alone, and Disconnect deletes all of it.
 */
import { execFile } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import * as F from "./findwho-world.mts";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  ok ? passed++ : failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 900)}`);
};
const dir = mkdtempSync(path.join(tmpdir(), "rn-findwho-"));
F.writeWorld(dir);
const g = await F.fakeGoogle();
for (const k of ["RN_PATHS", "RN_SUGGEST", "RESEND_API_KEY", "RN_BILLING", "RN_SEND", "RN_BACKUP_S3_ENDPOINT", "RN_FINDWHO", "RN_GOOGLE_GMAIL", "DATABASE_URL"]) delete process.env[k];
Object.assign(process.env, F.X.ENV, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_WARM2: "1", RN_UI3: "on", RN_SCAN_TEST: "1", RN_GOOGLE_API_TEST: g.base, RN_STARTER_CREDITS: "25", RN_GOOGLE_SYNC_SLOW_MS: "120" });

type Core = typeof import("../lib/paths/findwhoCore.ts");
type Row = import("../lib/paths/findwhoCore.ts").FwRow;
type Results = import("../lib/paths/findwhoCore.ts").FwResults;
type Now = import("../lib/paths/findwhoCore.ts").FwNow;
type St = import("../lib/paths/findwhoCore.ts").FwState;
type Ways = import("../lib/paths/findwhoCore.ts").FwWays;
type People = import("../lib/paths/findwhoCore.ts").FwPeople;

const ORIGIN = "https://post.example.com";
const TOK = F.X.TOK(F.ME);
const MEM = `mem_${F.ME}`;
const copies: string[] = [];
const copyOf = (d: string) => {
  const to = mkdtempSync(path.join(tmpdir(), "rn-findwho-copy-"));
  copies.push(to);
  cpSync(d, to, { recursive: true });
  return to;
};
const J = (v: unknown) => JSON.stringify(v) ?? "";
const refuses = (p: Promise<unknown>, re: RegExp) => p.then(() => false, (e: Error) => re.test(e.message));

async function main() {
  const K: Core = await import("../lib/paths/findwhoCore.ts");
  const find = await import("../lib/google/find.ts");
  const W = await import("../lib/paths/findwho.ts");
  const W2 = await import("../lib/paths/warm2.ts");
  const G = await import("../lib/google/index.ts");
  const t = await import("../lib/table.ts");
  const tools = await import("../lib/mcp/tools.ts");
  void tools;
  const { emptyPipeline } = await import("../lib/pipeline.ts");
  const T = t.tableInternals;
  type Net = import("../lib/google/types.ts").MemberNetwork;
  const net = async () => ((await t.loadState()) as unknown as { network?: Record<string, Net> }).network?.[MEM];
  const idle = async () => {
    for (let i = 0; i < 600 && G.isSyncing(MEM); i++) await new Promise((r) => setTimeout(r, 15));
  };
  const connect = async (from: string) => {
    const st = await G.startConnect(TOK, ORIGIN, "google", from);
    if (!st.ok) throw new Error("no start");
    const done = await G.finishConnect(TOK, { state: st.state, code: "made-up", error: null }, st.state, ORIGIN);
    return { url: st.url, done };
  };
  const st = async () => (await W.fwState(TOK)) as St;
  const now = async () => ((await W.fwNow(TOK)) as Now).now;
  const found = async (k = "best") => (await W.fwFound(TOK, k, 0)) as Results;
  const every = async (k = "best") => {
    const first = await found(k);
    const rows = [...first.rows];
    while (rows.length < first[k as "best" | "rest"].n) {
      const next = ((await W.fwFound(TOK, k, rows.length)) as Results).rows;
      if (!next.length) break;
      rows.push(...next);
    }
    return rows;
  };
  const by = (l: Row[], w: { name: string }) => l.find((x) => x.name === w.name);
  const P = F.PEOPLE;
  const disk = () => readFileSync(path.join(dir, "intel.json"), "utf8");

  console.log("\nOff");
  const meOff = (await t.buildView(TOK)) as { me?: { findwho?: true } } | null;
  check("off: the member's page has no switch", !meOff?.me?.findwho);
  for (const [n, v] of [["state", await W.fwState(TOK)], ["now", await W.fwNow(TOK)], ["ways", await W.fwWays(TOK, 0)], ["found", await W.fwFound(TOK, "best", 0)], ["people", await W.fwPeople(TOK, 0)]] as const) check(`off: ${n} answers only that it is off`, J(v) === '{"on":false}', v);
  for (const f of [() => W.fwLook(TOK), () => W.fwNot(TOK), () => W.fwKeep(TOK, {}), () => W.fwOne(TOK, {})]) check("off: nothing can be looked for or kept", await refuses(f(), /isn't on/));
  const offUrl = (await connect("findwho")).url;
  await idle();
  const n0 = await net();
  check("off: Google comes in as it always did, whatever the page asked", !!n0?.cal && !!n0.con && !n0.look && !n0.find, Object.keys(n0 ?? {}));
  await G.disconnectAll(TOK);

  console.log("\nThe button");
  process.env.RN_FINDWHO = "1";
  for (const [k, v] of [["RN_WARM2", "0"], ["RN_UI3", "off"], ["RN_GOOGLE", "0"]] as const) {
    const was = process.env[k];
    process.env[k] = v;
    check(`it stands on ${k}`, !find.findWhoOn());
    process.env[k] = was;
  }
  check("on: the member's page has the switch", !!((await t.buildView(TOK)) as { me?: { findwho?: true } }).me?.findwho);
  const s0 = await st();
  check("nothing connected: the button", s0.phase === "start" && s0.google === "can" && !s0.parts.length, s0);
  const before = await now();
  check("signed out: no answer", (await W.fwState("nobody")) === null && (await W.fwNow("nobody")) === null && (await W.fwFound("nobody", "best", 0)) === null);
  check("a look needs Google", await refuses(W.fwLook(TOK), /Connect Google/));

  console.log("\nThe look");
  const c = await connect("findwho");
  const scopes = (u: string) => new URL(u).searchParams.get("scope");
  check("Google is asked for exactly what it is asked for today", !!scopes(c.url) && scopes(c.url) === scopes(offUrl), [scopes(c.url), scopes(offUrl)]);
  check("it goes back to Warm Paths", c.done.outcome === "connected" && c.done.from === "findwho", c.done);
  const seen: St[] = [];
  for (let i = 0; i < 400 && G.isSyncing(MEM); i++) {
    seen.push(await st());
    await new Promise((r) => setTimeout(r, 10));
  }
  const looking = seen.filter((x) => x.phase === "looking");
  check("while it reads, the page says so", looking.length > 0);
  const full = looking.reduce((a, x) => (x.parts.length > a.length ? x.parts : a), [] as St["parts"]);
  check("three parts, each with its own count", J(full.map((x) => x.k)) === '["calendar","contacts","gmail"]', full);
  const lastParts = looking[looking.length - 1]?.parts ?? [];
  const met = new Set(F.google.events.map((e) => (e as { attendees: { email: string }[] }).attendees[1].email)).size;
  check("the counts are the people themselves", lastParts[0]?.n === met && lastParts[1]?.n === F.google.connections.length, [lastParts, met]);
  check("the counts name nobody", !/@|Marcus/.test(J(seen)));
  await idle();
  const n1 = await net();
  check("what it found waits, and nothing is in the network", !!n1?.look?.cal && !n1.cal && !n1.con && !!n1.find?.hold, Object.keys(n1 ?? {}));
  check("the page shows who is there", (await st()).phase === "results");
  check("no number moved", J(await now()) === J(before), [before, await now()]);
  const w2 = J([await W2.w2Home(TOK), await W2.w2Map(TOK), await W2.w2Search(TOK, "Marcus"), await G.networkView(TOK), await t.buildView(TOK)]);
  check("no other page of theirs names anyone found", !/Oyelaran|Whitlock|Petrov|@quill/.test(w2), /.{60}(Oyelaran|Whitlock|Petrov|@quill).{60}/.exec(w2)?.[0]);
  check("My Network's What Merlin found does not open over it", !!n1?.found);
  const calls = F.google.calls;
  const wait = await G.syncMember(MEM);
  check("the daily read waits for the member", wait.error === "waiting" && F.google.calls === calls, wait);

  console.log("\nWho is there");
  const best = await every("best");
  const rest = await every("rest");
  const r0 = await found();
  check("each person once", new Set([...best, ...rest].map((x) => x.id)).size === best.length + rest.length);
  check("every row of a tab is reachable a page at a time", best.length === r0.best.n && rest.length === r0.rest.n && r0.rows.length === Math.min(K.FW_PAGE, r0.best.n), [best.length, r0.best, rest.length, r0.rest]);
  check("no address reaches the page", !/@/.test(J([best, rest])), /.{40}@.{40}/.exec(J([best, rest]))?.[0]);
  check("no meeting title is anywhere", !/Secretqa meeting/.test(J([best, rest]) + disk()));
  check("the member is not a person they know", !by([...best, ...rest], P.me));
  check("someone they blocked is not listed", !by([...best, ...rest], P.rex));
  const m = by(best, P.marcus)!;
  check("Marcus: met 3 times, hiring, title and company", m?.how.say === "Met 3 times" && m.how.ic === "calendar" && /Hiring a fractional/.test(m.why?.say ?? "") && m.why?.short === "Hiring now" && m.title === "CEO" && m.co?.name === "Quillmere Robotics" && m.tick && m.saved, m);
  check("Dana: met once, on its day", /^Met [A-Z][a-z]{2} \d+$/.test(by(best, P.dana)?.how.say ?? ""), by(best, P.dana));
  check("Dana's company hires fractionals", by(best, P.dana)?.why?.say === "Hires fractionals", by(best, P.dana)?.why);
  const tom = by(best, P.tom);
  check("an address Gmail saved is never called an email sent", tom?.how.say === "Saved in your Gmail" && !tom.mail, tom);
  check("a saved contact says so", by(best, P.renee)?.how.say === "In your contacts", by(best, P.renee));
  check("a company that fits", by(best, P.joel)?.why?.say === "Fits your ideal client", by(best, P.joel));
  check("a member of Merlin", by(best, P.cleo)?.why?.say === "On Merlin", by(best, P.cleo));
  check("Best matches come ticked, Everyone else does not", best.every((x) => x.tick) && rest.every((x) => !x.tick) && r0.best.ticked === best.length && r0.rest.ticked === 0);
  check("a company that doesn't fit, and one Merlin has never heard of, are under Everyone else", !!by(rest, P.lena) && !by(rest, P.lena)!.why && !!by(rest, P.sam) && !by(rest, P.sam)!.co?.id, [by(rest, P.lena), by(rest, P.sam)]);
  check("nobody else can open it", J(await W.fwFound(F.X.TOK("jo"), "best", 0)) === '{"none":true}');

  console.log("\nKeep one and write");
  const one = await W.fwOne(TOK, { at: r0.at, id: m.id });
  const n2 = await net();
  const inNet = async (w: { email: string }) => J([(await net())?.cal, (await net())?.con]).includes(w.email);
  check("the one person is in, everyone else still waits", (await inNet(P.marcus)) && !(await inNet(P.dana)) && !!n2?.look && !!n2.find?.hold, Object.keys(n2 ?? {}));
  const co = one.co ? await W2.w2Company(TOK, one.co) : null;
  check("the note has somewhere to open", !!one.person && /Marcus/.test(J(co)) && (co as { ways?: { who: { id: string } }[] })?.ways?.some((x) => x.who.id === one.person) === true, [one, J(co).slice(0, 300)]);
  check("someone who isn't there is refused", await refuses(W.fwOne(TOK, { at: r0.at, id: "k0" }), /changed/));

  console.log("\nKeep");
  const dana = by(best, P.dana)!;
  const lena = by(rest, P.lena)!;
  const bests = await every("best");
  check("a list that changed is refused", await refuses(W.fwKeep(TOK, { at: "2020-01-01T00:00:00.000Z" }), /changed/));
  check("the one kept alone counts already, and is no part of before", (await now()).people === before.people + 1, [before, await now()]);
  const kept = await W.fwKeep(TOK, { at: r0.at, best: "std", rest: "std", flip: [dana.id] });
  await new Promise((r) => setTimeout(r, 300));
  const n3 = await net();
  check("it keeps the ticked and says how many", kept.kept === bests.length - 1 && kept.message === `Kept ${bests.length - 1} people.`, kept);
  check("the look is gone and the page is the page after", !n3?.look && !n3?.find?.hold && (await st()).phase === "after", Object.keys(n3 ?? {}));
  check("who was left out is nowhere on file", !disk().includes(P.dana.email) && !disk().includes("Dana Whitlock"));
  check("nor is someone they blocked", !(await inNet(P.rex)));
  check("nor is anyone never ticked", !disk().includes(P.lena.email) && !disk().includes(P.sam.email));
  const a = (await W.fwNow(TOK)) as Now;
  check("the numbers rise, with what they were", a.now.people > before.people && a.now.cos > before.cos && J(a.before) === J(before), [a, before]);
  check("the sidebar's number is the headline's", (await W2.w2Now(TOK)) === a.now.cos, [await W2.w2Now(TOK), a.now.cos]);
  check("the headline", K.reachHead(a) === `${a.now.cos} companies you can get into.`);
  const ways = (await W.fwWays(TOK, 0)) as Ways;
  check("each way in names who, and how", ways.n === a.now.cos && ways.rows.length === Math.min(ways.n, K.FW_PAGE) && ways.rows.some((x) => x.line === "You met Marcus Oyelaran, their CEO, 3 times"), ways.rows.map((x) => x.line));
  check("one main button, to someone", !!a.top?.way && !a.top.way.asked);
  const ppl = (await W.fwPeople(TOK, 0)) as People;
  check("People counts who the number says", ppl.n === a.now.people && !/@/.test(J(ppl)), [ppl.n, a.now.people]);

  const ids = ((s) => s.size)(new Set(ppl.rows.map((x) => x.id)));
  check("each person once there too", ids === ppl.rows.length);

  console.log("\nThe days after");
  await G.syncMember(MEM);
  check("a daily read brings nobody back", !(await inNet(P.dana)) && !(await inNet(P.lena)) && (await inNet(P.marcus)));
  const newbie = { name: "Vera Tran", email: "vera@kest.example" };
  F.meet(1, newbie);
  await G.syncMember(MEM);
  check("someone new comes in with it", await inNet(newbie));
  await T.mutate((s) => {
    const p = ((s as unknown as { pipeline: Record<string, unknown> }).pipeline ??= {});
    const DEAL = { stage: "reach", channel: "email", to: {}, source: "you", dates: { reach: F.X.ago(1) }, via: { reach: "you" }, due: null, follow: 0, lastOut: F.X.ago(1), seen: {}, notes: [], log: [] };
    p[MEM] = { ...emptyPipeline(), entries: [{ id: "d1", companyId: F.cid("far"), ...DEAL }, { id: "d2", companyId: F.cid("voss"), ...DEAL }] };
  });
  await G.syncMember(MEM);
  check("someone only passed over comes in once their company is a deal", await inNet(P.lena));
  check("someone left out by hand never does", !(await inNet(P.dana)));

  console.log("\nLook again");
  await W.fwLook(TOK);
  await W.fwLook(TOK).catch(() => check("a second tap is no error", false));
  await idle();
  const again = await every("best");
  const d2 = by(again, P.dana);
  check("who was left out is there, not ticked", !!d2 && !d2.tick, d2);
  check("their company is on the pipeline now", d2?.why?.say === "In your pipeline" && d2.why.tone === "b", d2?.why);
  check("who was kept is ticked", !!by(again, P.marcus)?.tick);
  const full1 = J(await net().then((x) => [x?.cal, x?.con]));
  await W.fwNot(TOK);
  check("Not now changes nothing", J(await net().then((x) => [x?.cal, x?.con])) === full1 && !(await net())?.look && (await st()).phase === "after");
  await W.fwLook(TOK);
  await idle();
  const r2 = await found();
  await W.fwKeep(TOK, { at: r2.at, best: "all", rest: "none", flip: [] });
  check("Best matches all, Everyone else none", (await inNet(P.dana)) && !(await inNet(P.sam)));
  F.google.down = true;
  await W.fwLook(TOK);
  await idle();
  const bad = await st();
  check("Google not answering: said, and nothing lost", bad.failed && bad.phase === "after" && (await inNet(P.marcus)), bad);
  F.google.down = false;
  await W.fwLook(TOK);
  await idle();
  check("the next one is not called failed", !(await st()).failed);
  await T.mutate((s) => {
    (s as unknown as { network: Record<string, Net> }).network[MEM].look!.at = F.X.ago(find.LOOK_DAYS + 1);
  });
  check("a look nobody kept is not shown past its days", (await st()).phase === "after");
  await G.expireRevoked();
  check("and is deleted", !(await net())?.look);

  console.log("\nDisconnect");
  await W.fwLook(TOK);
  await idle();
  await G.disconnectAll(TOK);
  await new Promise((r) => setTimeout(r, 200));
  check("everything goes: who was kept, who waited, who was left out", !(await net()) && !/quill\.example|Oyelaran/.test(disk().replace(/"website":"[^"]+"/g, "")));
  await connect("findwho");
  await idle();
  delete process.env.RN_FINDWHO;
  check("switched off while a look waits: the daily read comes in as before", (await G.syncMember(MEM)).ok && (await inNet(P.marcus)));
  process.env.RN_FINDWHO = "1";
  await G.disconnectAll(TOK);
  await connect("findwho");
  await idle();
  await connect("");
  await idle();
  check("connected from anywhere else, it comes in at once", (await inNet(P.sam)) && !(await net())?.look && !(await net())?.find?.hold);
  await G.disconnectAll(TOK);

  console.log("\nA restart while it looks");
  await connect("findwho");
  const mid = (await st()).phase;
  // Another process on the same files: what a deploy leaves it.
  const cold = JSON.parse(await new Promise<string>((ok, no) => execFile(process.execPath, ["--import", "tsx", "-e", `(async () => { const W = await import("./lib/paths/findwho.ts"); const G = await import("./lib/google/index.ts"); const s = await W.fwState(${J(TOK)}); const r = await G.syncMember(${J(MEM)}); await W.fwLook(${J(TOK)}); while (G.isSyncing(${J(MEM)})) await new Promise((x) => setTimeout(x, 20)); const z = await W.fwState(${J(TOK)}); console.log("ANSWER" + JSON.stringify([s, r, z])); process.exit(0); })()`], { cwd: path.join(import.meta.dirname, ".."), env: { ...process.env, RN_DATA_DIR: copyOf(dir) }, encoding: "utf8" }, (e, out) => (e ? no(e) : ok(out.split("ANSWER")[1]))))) as [St, { error?: string }, St];
  check("after it the button is back, Google still connected, nothing half read", mid === "looking" && cold[0].phase === "start" && cold[0].google === "connected" && !cold[0].parts.length, [mid, cold[0]]);
  check("the daily read still waits, and one tap looks again", cold[1].error === "waiting" && cold[2].phase === "results", cold);
  await idle();
  await G.disconnectAll(TOK);

  console.log("\nCompanies still locked for the member (Free)");
  const FREE = F.X.TOK("free");
  const f0 = await G.startConnect(FREE, ORIGIN, "google", "findwho");
  if (!f0.ok) throw new Error("no start");
  await G.finishConnect(FREE, { state: f0.state, code: "made-up", error: null }, f0.state, ORIGIN);
  for (let i = 0; i < 600 && G.isSyncing("mem_free"); i++) await new Promise((r) => setTimeout(r, 15));
  const pub = (k: string) => T.pubId(F.cid(k));
  const coName = async (k: string) => ((await W2.w2Company(FREE, pub(k))) as { co?: { name: string | null }; locked?: boolean });
  const row = async (w: { name: string }) => {
    for (let i = 0, n = 1; i < n; ) {
      const l = (await W.fwFound(FREE, "best", i)) as Results;
      n = l.best.n;
      const x = by(l.rows, w);
      if (x || !l.rows.length) return x;
      i += l.rows.length;
    }
  };
  const fr = (await W.fwFound(FREE, "best", 0)) as Results;
  const [fj, fd] = [await row(P.joel), await row(P.dana)];
  check("someone at a locked company is listed with it: knowing them opens it", !!fj?.tick && fj.co?.name === "Harborline Data" && !!fd, [fj, fd]);
  check("until Keep the company stays locked everywhere else", (await coName("harb")).locked === true && (await coName("harb")).co?.name === null, await coName("harb"));
  await W.fwKeep(FREE, { at: fr.at, best: "none", rest: "none", flip: [fj!.id] });
  const hb = await coName("harb");
  check("Keep opens the company of who was kept, by name", !hb.locked && hb.co?.name === "Harborline Data", hb);
  check("the company of someone left out stays locked", (await coName("lark")).locked === true && (await coName("lark")).co?.name === null, await coName("lark"));
  const pages = J([await W.fwWays(FREE, 0), await W.fwPeople(FREE, 0), await W.fwNow(FREE), await W2.w2Home(FREE), await W2.w2Map(FREE)]);
  const others = F.FIRMS.filter(([k, n]) => k !== "harb" && pages.includes(n)).map(([, n]) => n);
  check("no other locked company is named on the page after", !others.length && pages.includes("Harborline Data"), others);
  const shut = ((await W.fwWays(FREE, 0)) as Ways).rows.filter((x) => !x.co.name);
  check("a locked way in names nobody and has one thing to do", shut.length > 0 && shut.every((x) => !x.way && !x.co.site && x.line === "Open this company to see who"), shut);
  await G.disconnectAll(FREE);

  console.log("\nWords");
  check("a source is only called emailed once Gmail itself was read", !(await st()).mail && J(K.sourcesOf(false)).includes("People saved in Gmail") && !/emailed/i.test(J(K.sourcesOf(false))) && /People you emailed/.test(J(K.sourcesOf(true))));
  const N = Date.now();
  const d = (x: number) => new Date(N - x * 86_400_000).toISOString().slice(0, 10);
  check("met once long ago has its year", /^Met [A-Z][a-z]{2} \d{4}$/.test(K.howOf({ met: 1, last: d(700), emailed: false, saved: false }, N).say));
  check("Gmail itself showed an email", K.howOf({ met: 0, last: null, emailed: true, saved: false }, N).say === "You emailed them");
  check("a former employee is never their CEO", K.wayLine({ name: "Lena Voss", title: "CEO", there: "knows someone there" }, null, "linkedin", N) === "Lena Voss knows someone there");
  check("keep words", K.keepSay(1) === "Keep 1 person" && K.keepSay(0) === "Keep nobody");
  check("ticks", K.tickOf(true, "std", false) && !K.tickOf(true, "std", true) && K.tickOf(false, "all", false) && !K.tickOf(true, "none", false) && K.tickOf(false, "none", true));
  check("no em dash in the page's words", !/—/.test(["lib/paths/findwhoCore.ts", "app/post/ui3/warm2/find/FindHome.tsx", "app/post/ui3/warm2/find/Results.tsx"].map((f) => readFileSync(path.join(import.meta.dirname, "..", f), "utf8")).join("")));
}
main()
  .catch((e) => (failed++, console.error(e)))
  .finally(() => {
    g.close();
    for (const d of [dir, ...copies]) rmSync(d, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
