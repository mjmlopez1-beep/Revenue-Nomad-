/**
 * Evidence Bank's results and who to share with (RN_EVBANK, lib/evbank). Every person and company is made up (scripts/evbankWorld.mts).
 *
 *   npx tsx scripts/test-evbank.mts      (EVBANK_PORT; the browser part needs `next build`; EVBANK_ONLY=lib skips it; SHOTS=<dir> keeps pictures)
 *
 * In process: readers from every source joined to the Pipeline by company, who is named and who never is, numbers over the same 30 days,
 * the matches and their reasons, the note, a link for many people, the bell and Slack once a reader a day, and nothing at all while off.
 * Over HTTP and in Chromium: the page with results, before any, and before a case study, the Share panel, Home, at 1440 and 390.
 */
import { execSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EID, ETOK, writeEvbankWorld } from "./evbankWorld.mts";
import { WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PORT = Number(process.env.EVBANK_PORT ?? 7731);
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS;
const ONLY = process.env.EVBANK_ONLY;
const DAY = 86_400_000;
const MIN = 60_000;
let passes = 0;
let failures = 0;
const check = (name: string, ok: unknown, got?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && got !== undefined ? `\n     got ${JSON.stringify(got)?.slice(0, 900)}` : ""}`);
};
const dir = mkdtempSync(path.join(tmpdir(), "rn-evbank-"));
const web = mkdtempSync(path.join(tmpdir(), "rn-evbank-web-"));
// Noon, so an hour either side is the same day.
const t0 = Math.floor(Date.now() / DAY) * DAY + 12 * 60 * MIN - (Date.now() % DAY < 12 * 60 * MIN ? DAY : 0);
writeEvbankWorld(dir, t0);
writeEvbankWorld(web, Date.now());
const FLAGS = { RN_CASES: "1", RN_PULSE_CASE: "1", RN_EVBANK: "1", RN_EVBANK_SLACK: "1", RN_JOBS: "0", RN_UI2: "on", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x", STRIPE_PRICE_MONTH: "price_m", STRIPE_PRICE_YEAR: "price_y" };
for (const k of WORLD_UNSET) delete process.env[k];
Object.assign(process.env, worldEnv(dir, "https://merlin.example.com"), FLAGS);

const slack: Any[] = [];
const realFetch = globalThis.fetch;
async function lib() {
  globalThis.fetch = (async (u: unknown, init?: RequestInit) => {
    if (!String(u).startsWith("https://hooks.slack.com/")) throw new Error(`nothing else may leave: ${String(u)}`);
    slack.push(JSON.parse(String(init?.body ?? "{}")));
    return new Response("ok");
  }) as typeof fetch;
  const T = await import("../lib/table");
  const E = await import("../lib/evbank/store");
  const S = await import("../lib/caseShare/store");
  const W = await import("../lib/evbank/words");
  const N = await import("../lib/evbank/note");
  const K = await import("../lib/evbank/slack");
  const fails = async (p: Promise<unknown>) => p.then(() => null, (e: Any) => ({ status: e.status, message: e.message, upgrade: e.upgrade }));

  console.log("The words that wait for a Privacy version");
  const P = await import("../lib/policy/uses119");
  const src = execSync("git ls-files app lib", { cwd: ROOT, encoding: "utf8" }).split("\n").filter((f) => /\.tsx?$/.test(f) && f !== "lib/policy/uses119.ts" && existsSync(path.join(ROOT, f))).map((f) => readFileSync(path.join(ROOT, f), "utf8")).join("\n");
  const wait = [...P.EVBANK_119, P.EVBANK_SLACK_119].flatMap((x) => x.split(/(?<=\.) /));
  check("no page prints one, and no page reads them", !wait.some((x) => src.includes(x)) && !/EVBANK(_SLACK)?_119/.test(src), wait.filter((x) => src.includes(x)));

  console.log("Who read them");
  const v = await E.evView(ETOK.VERA, t0);
  const heads = v.readers.map((r) => r.head);
  check("the first link's reader is named by the name typed, with how long they read", v.readers[0].head === "Dana read the Dunmere Freight case study for 4 minutes." && v.readers[0].line === "Opened 3 times, last today" && v.readers[0].btn?.t === "Follow up", v.readers[0]);
  check("a reader is joined to the deal at their company", v.readers[0].deal?.id === "evv_1" && v.readers[0].deal.company === "Birchwell Software", v.readers[0]);
  const fwd = v.readers.find((r) => r.kind === "new");
  check("a second reader is nobody by name, and the first probably forwarded it", fwd?.head === "Someone new opened Priya’s link." && fwd.line === "Priya probably forwarded it" && fwd.btn?.t === "Write to Priya", fwd);
  const left = v.readers.find((r) => /Pinecrest/.test(r.head));
  check("someone who left after 20 seconds is said to have left, and is offered another one", left?.head === "Tom left the Pinecrest Labs case study after 20 seconds." && left.btn?.t === "Send another one", left);
  const many = v.readers.find((r) => r.kind === "many");
  check("a post's link says how often, never who, and never forwarded", many?.head === "Your LinkedIn post link was opened 7 times." && many.name === null && many.deal === null && !/forward/i.test(many.line), many);
  check("newest first", heads[0].startsWith("Dana") && /Priya/.test(heads[1]), heads);
  check("nothing from before the 30 days", !heads.some((h) => /Ola/.test(h)));
  check("the lead comes with its words, its title and its deal", v.wants.length === 1 && v.wants[0].first === "Renee" && v.wants[0].role === "COO, Larkfield Energy" && v.wants[0].deal?.id === "evv_4" && v.wants[0].study === "your Dunmere Freight case study" && /January/.test(v.wants[0].note ?? ""), v.wants);
  const sum = (k: "opens" | "ends" | "asks") => Object.values(v.cases).reduce((n, c) => n + c[k], 0);
  check("the three numbers are the sum of the case studies' own", v.nums.opens === sum("opens") && v.nums.ends === sum("ends") && v.nums.asks === sum("asks"));
  check("and they count the last 30 days alone", v.nums.opens === 13 && v.nums.ends === 2 && v.nums.asks === 1, v.nums);

  console.log("A tap on Talk with no form");
  await T.tableInternals.mutate((s) => void (s.caseShare![EID.VERA][0].asks = [{ at: new Date(t0 - 20 * MIN).toISOString(), r: 0 }]));
  const v2 = await E.evView(ETOK.VERA, t0);
  check("they want to talk, by the name typed, and are not said twice", v2.wants[0].name === "Dana Whitfield" && v2.wants[0].lead === null && v2.wants[0].note === null && !v2.readers.some((r) => r.kind === "person" && /^Dana/.test(r.head)), v2.wants);
  check("the tap is in the number", v2.nums.asks === 2 && v2.cases.ev_dunmere0001.asks === 2, v2.nums);
  await T.tableInternals.mutate((s) => void (s.proof!.by[EID.VERA].leads![0].linkId = s.caseShare![EID.VERA][0].id));
  const v3 = await E.evView(ETOK.VERA, t0);
  check("once their form is in, the tap that opened it is not told or counted beside it", v3.wants.length === 1 && v3.wants[0].lead === "ld_evrenee0001" && v3.nums.asks === 1, [v3.wants, v3.nums]);
  await T.tableInternals.mutate((s) => (delete s.proof!.by[EID.VERA].leads![0].linkId, void (s.caseShare![EID.VERA][0].asks = [{ at: new Date(t0 - 20 * MIN).toISOString(), r: 1 }])));
  const v4 = await E.evView(ETOK.VERA, t0);
  check("a second reader who taps Talk has no name", v4.wants[0].name === "Someone new on Dana’s link" && v4.wants[0].other === true, v4.wants[0]);
  await T.tableInternals.mutate((s) => void delete s.caseShare![EID.VERA][0].asks);

  console.log("Who a case study fits");
  const s = await E.evView(ETOK.SENT, t0);
  const dun = s.fits.ev_dunmere0001 ?? [];
  const names = (xs: Any[]) => xs.map((x) => x.company);
  check("an open role in the same function comes first, and says so", dun[0]?.company === "Birchwell Software" && dun[0].why === "Hiring a fractional VP Sales" && dun[0].person?.first === "Dana", dun);
  check("the same industry and size are said when they are on file", dun.find((x) => x.company === "Juniper Field")?.why === "Same size and industry", dun);
  check("never a lost deal, a client, or the company the case study is about", !names(Object.values(s.fits).flat()).some((x) => ["Coppervale Health", "Dunmere Freight", "Harborline Data"].includes(x)), names(Object.values(s.fits).flat()));
  check("every one has a reason", Object.values(s.fits).flat().every((x) => x.why.length > 3));
  check("a company that was sent this case study is not offered it again", !names(v.fits.ev_dunmere0001 ?? []).includes("Birchwell Software"), v.fits);
  const a = await E.evView(ETOK.ALONE, t0);
  check("a case study that fits nobody offers nobody", !Object.keys(a.fits).length && a.lead === null, a.fits);
  const f = await E.evView(ETOK.FREE, t0);
  check("Free: matches for its one case study, and none for the ones that are shut", !f.links && !f.fits.ev_freeshut001, f.fits);

  console.log("The note");
  const p = await E.shareView(ETOK.SENT, "ev_dunmere0001", t0);
  const body = p.people[0].note.body;
  check("the note is the facts on file and the case study's own numbers", body === `Hi Dana,\n\nI saw Birchwell Software is hiring a fractional VP Sales. I was the fractional CRO at Dunmere Freight last year. Their win rate went from 18% to 31%.\n\nSee how we did it: ${N.LINK}\n\nDo you have 20 minutes this week?\n\nVera`, body);
  check("no need on file: the note does not make one up", !/I saw/.test(p.people.find((x) => x.company === "Juniper Field")!.note.body));
  check("no day and no date in any note", p.people.every((x) => !/\b(monday|tuesday|wednesday|thursday|friday|jan|feb|\d{1,2}(st|th))\b/i.test(x.note.body)));
  check("reading the notes makes no link", !(await T.loadState()).caseShare?.[EID.SENT]?.length);
  await T.tableInternals.mutate((d) => void (d.evidence![EID.SENT][0].clientNamed = false));
  const hid = await E.shareView(ETOK.SENT, "ev_dunmere0001", t0);
  check("a hidden client is not in the note or its subject", hid.people.every((x) => !/Dunmere/i.test(x.note.body + x.note.subject)) && /at a freight company/.test(hid.people[0].note.body), hid.people[0].note);
  await T.tableInternals.mutate((d) => void (d.evidence![EID.SENT][0].clientNamed = true));
  const fp = await E.shareView(ETOK.FREE, "ev_dunmere0001", t0);
  check("Free: the note goes with the PDF and has no link in it", !fp.links && fp.people.length === 1 && fp.people.every((x) => !x.note.body.includes(N.LINK) && /attached/.test(x.note.body)), fp);

  console.log("The link in a note");
  const L1 = await E.dealLink(ETOK.SENT, { caseId: "ev_dunmere0001", deal: "evs_1" }, {}, t0);
  const L2 = await E.dealLink(ETOK.SENT, { caseId: "ev_dunmere0001", deal: "evs_1" }, {}, t0);
  check("the same person and case study keep one link", L1.id === L2.id && L1.to.name === "Dana Whitfield" && L1.to.company === "Birchwell Software" && !L1.to.email, L1);
  check("a deal that is not theirs makes none", (await fails(E.dealLink(ETOK.SENT, { caseId: "ev_dunmere0001", deal: "evv_1" }, {}, t0)))?.status === 404);
  check("Free is told what the plan does", (await fails(E.dealLink(ETOK.FREE, { caseId: "ev_dunmere0001", deal: "evf_1" }, {}, t0)))?.status === 403);
  check("making one puts the example behind them for good", (await E.evView(ETOK.SENT, t0)).begun && !!(await T.loadState()).profiles[EID.SENT].evBegun);

  console.log("A link for many people");
  const post = await S.createLink(ETOK.SENT, { caseId: "ev_dunmere0001", name: "LinkedIn post", many: true }, {}, t0);
  check("its address has the client and not the words typed", post.many === true && !/linkedin/i.test(post.url), post.url);
  const page = (id: string) => decodeURIComponent(id).split("/c/")[1];
  const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125 Safari/537.36";
  const read = async (url: string, cookie: string | null, ms: number, events: Any[] = [{ t: "open" }], me: string | null = null) => S.recordBeacon({ token: page(url), events, cookie, ua: UA, memberToken: me }, ms);
  for (let i = 0; i < 24; i++) await read(post.url, null, t0 + i * MIN);
  const many2 = (await E.evView(ETOK.SENT, t0 + 30 * MIN)).readers.find((r) => r.kind === "many");
  check("it counts every open, past the most readers a link keeps", many2?.head === "Your LinkedIn post link was opened 24 times.", many2);
  const kept = (await T.loadState()).caseShare![EID.SENT].find((l) => l.many)!;
  check("and keeps no more about them than before", kept.readers.length <= 20 && Object.keys(kept.days!).length === 1, kept.readers.length);

  console.log("The bell, once a reader a day");
  const bell = async (id: string) => ((await T.loadState()).inbox?.[id] ?? []).filter((x) => x.alert === "case-share");
  check("one line for a post in a day", (await bell(EID.SENT)).length === 1 && (await bell(EID.SENT))[0].line === "Someone opened your LinkedIn post link.", await bell(EID.SENT));
  await read(L1.url, null, t0, [{ t: "open" }], ETOK.SENT);
  check("the member's own visit rings nothing", (await bell(EID.SENT)).length === 1);
  const ck = (await read(L1.url, null, t0)).cookie!;
  await read(L1.url, ck, t0 + 60 * MIN);
  await read(L1.url, ck, t0 + 3 * 60 * MIN);
  const dana = (await bell(EID.SENT)).filter((x) => /Dana/.test(x.line));
  check("three opens in a day are one line, with their company in the Pipeline", dana.length === 1 && dana[0].line === "Dana opened your Dunmere Freight case study." && dana[0].sub === "Birchwell Software is in your Pipeline", dana);
  await read(L1.url, ck, t0 + DAY);
  check("the next day is a new line", (await bell(EID.SENT)).filter((x) => /^Dana opened/.test(x.line)).length === 2);
  await read(L1.url, null, t0 + DAY + MIN);
  check("a second reader is nobody by name", (await bell(EID.SENT))[0].line === "Someone new opened Dana’s link." && (await bell(EID.SENT))[0].sub === "Dana probably forwarded it", (await bell(EID.SENT))[0]);
  await T.tableInternals.mutate((d) => void (d.evidence![EID.SENT][0].clientNamed = false));
  await read(L1.url, ck, t0 + 2 * DAY);
  check("a hidden client is not in the bell", (await bell(EID.SENT))[0].line === "Dana opened your case study.", (await bell(EID.SENT))[0]);

  console.log("Slack");
  await T.tableInternals.mutate((d) => void (d.integrations = { members: { [EID.SENT]: { slack: { id: "sl1", kind: "slack", url: "https://hooks.slack.com/services/T0/B0/x", addedAt: new Date(t0).toISOString(), on: true } }, [EID.VERA]: { slack: { id: "sl2", kind: "slack", url: "https://hooks.slack.com/services/T0/B0/y", addedAt: new Date(t0).toISOString(), on: true } } }, stats: { sent: {}, failed: 0 } } as Any));
  await K.evbankTick(t0);
  const said = JSON.stringify(slack[0] ?? {});
  check("one post for the reader who left, with the whole name typed", slack.length === 1 && said.includes("Dana Whitfield read your Dunmere Freight case study for 4 minutes.") && said.includes("Birchwell Software is in your Pipeline."), slack);
  check("its two buttons", said.includes("Follow up") && said.includes("See what they read"));
  await K.evbankTick(t0 + 5 * MIN);
  check("never twice in a day", slack.length === 1);
  console.log("The form on a private link (RN_CASE_TALK)");
  process.env.RN_CASE_TALK = "1";
  const late = t0 + 3 * DAY;
  check("a post's link opens an empty form: nobody is called LinkedIn post", ((f) => !!f && !JSON.stringify(f).includes("LinkedIn"))((await S.casePage(page(post.url), late)).form));
  const tomLink = await S.createLink(ETOK.SENT, { caseId: "ev_harborline1", name: "Tom Ashby", company: "Juniper Field" }, {}, late);
  const form = (await S.casePage(page(tomLink.url), late)).form!;
  const sent = await S.takeTalk({ token: page(tomLink.url), sent: { name: "Tom Ashby", email: "tom.ashby@gmail.com", note: "Can we talk this week?", web: "", t: form.stamp }, memberToken: null }, () => false, () => false, late + MIN);
  await (await import("../lib/proof/leads")).settleLead(EID.SENT, (sent as Any).lead, late + MIN);
  const told = await E.evView(ETOK.SENT, late + 2 * MIN);
  check("who sent it wants to talk: once, with their words, their email and the deal", told.wants.length === 1 && told.wants[0].linkId === tomLink.id && told.wants[0].note === "Can we talk this week?" && told.wants[0].email === "tom.ashby@gmail.com" && told.wants[0].deal?.company === "Juniper Field" && !told.readers.some((r) => r.linkId === tomLink.id), told.wants);
  check("and is one ask in the numbers", told.nums.asks === 1 && told.cases.ev_harborline1.asks === 1, told.nums);
  delete process.env.RN_CASE_TALK;
  delete process.env.RN_EVBANK_SLACK;
  await T.tableInternals.mutate((d) => void delete d.caseShare![EID.VERA][0].posted);
  check("nothing while Slack waits on its sentence", (await K.evbankTick(t0)) === 0 && slack.length === 1);
  process.env.RN_EVBANK_SLACK = "1";

  console.log("Words");
  check("a post, a newsletter and a website are for many; a person is not", ["LinkedIn post", "My newsletter", "Our website"].every(W.forMany) && !["Dana, Larkfield Energy", "Priya Raman", "Webb Listman"].some(W.forMany));
  check("a company with nobody's name", W.readHead({ to: "Larkfield Energy", co: true, opens: 1, secs: 130 }, W.yourStudy(null)) === "Someone at Larkfield Energy read your case study for 2 minutes.");

  console.log("Off, nothing is new");
  delete process.env.RN_EVBANK;
  check("the page's answer is not there", (await fails(E.evView(ETOK.VERA, t0)))?.status === 404);
  const one = await S.createLink(ETOK.SENT, { caseId: "ev_harborline1", name: "LinkedIn post", many: true }, {}, t0);
  check("a link for many is an ordinary link", one.many === undefined);
  process.env.RN_EVBANK = "owner";
  check("owner: a member who is not the owner does not have it", (await fails(E.evView(ETOK.VERA, t0)))?.status === 404);
  process.env.RN_EVBANK = "1";
  globalThis.fetch = realFetch;
}

try {
  if (ONLY !== "web") await lib();
  if (ONLY !== "lib") await (await import("./evbankWeb.mts")).pages({ check, web, BASE, PORT, ROOT, FLAGS, SHOTS });
} catch (e) {
  failures++;
  console.log(`FAIL it stopped: ${(e as Error).stack}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
  rmSync(web, { recursive: true, force: true });
}
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
