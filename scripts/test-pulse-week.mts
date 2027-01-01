/**
 * The new Evidence Bank, part 3 (RN_PULSE): one client's week from the calls with them, and the email to the client. Every
 * name, number and call is made up (pulseFakes.mts), and Granola, the reader and the mail are local servers.
 *
 *   npx tsx scripts/test-pulse-week.mts      (PULSE_WEEK_PORT=5896 by default; the served part needs `next build`)
 *   PULSE_WEEK_HTTP=0                         the in-process part alone
 *   SHOTS_DIR=<dir>                           keeps a picture of each screen at 390 and 1280
 *
 *   1  Off: the routes, the bank's answer, Settings and the connector are as they were.
 *   2  Which call is whose, and the checks a line must pass, on their own.
 *   3  The yes: nothing is read before it, and one tap off stops a reading under way.
 *   4  Reading: only the client's calls leave Merlin, blanked; a line that wasn't said isn't there.
 *   5  The member's answers: who did it, "Was this Larkfield Energy?", what was left out, praise.
 *   6  The email: to the people tapped, once, in the member's name; the wins kept; stopping it.
 *   7  Friday: read by itself, never sent by itself. A quiet week, an old week.
 *   7b "Send it by itself" (RN_PULSE_AUTO, part 4): only a sure week, only after the hour, and every way it stops.
 *   8  The member's own Claude: no yes, no cost, nothing sent.
 *   9  What goes and what stays: Granola disconnected, a merged company, a backup put back, a closed account.
 *  10  The words. 11 Served. 12 Served with part 4 on.
 */
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { AI_NAMES, AI_WORD, EM_DASH } from "./copyRules.mts";
import { KEY, oldCall, startFakes, weekCalls } from "./pulseFakes.mts";
import { DAY, ROOT, WEB, call, catchLog, check, count, findPlaywright, logged, newDir, noticesTwice, ownEnv, refused, say, shotsDir, startApp, switchTo, tok, watchNotices, writeData } from "./pulseRig.mts";

catchLog();
const HOUR = 3_600_000;
const dir = newDir("pulseweek");
// The last Friday there was, at 8 in the evening UTC: a whole week behind it, whatever day the suite runs.
const FRI = (() => {
  const t = new Date();
  t.setUTCHours(20, 0, 0, 0);
  while (t.getUTCDay() !== 5 || t.getTime() > Date.now()) t.setTime(t.getTime() - DAY);
  return t.getTime();
})();
const MON = FRI - 4 * DAY - 20 * HOUR;
writeData(dir, {}, FRI);
ownEnv(dir);
const V = tok("vera");
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

async function inProcess() {
  const f = await startFakes([oldCall(MON - 3 * DAY), ...weekCalls((n) => MON + (n % 5) * DAY - (n === 5 ? -4 * DAY : 0) + (9 + n / 10) * HOUR)]);
  Object.assign(process.env, f.env);
  const T = await import("../lib/table");
  const P = await import("../lib/pulse/store");
  const Y = await import("../lib/pulse/types");
  const F = await import("../lib/pulse/find");
  const C = await import("../lib/pulse/check");
  const K = await import("../lib/pulse/tick");
  const E = await import("../lib/evidence/store");
  const G = await import("../lib/granola");
  const W = await import("../lib/wins/store");
  const R = await import("../app/api/pulse/route");
  const S = await import("../app/api/pulse/stop/route");
  const { weeklyPulseTool } = await import("../lib/mcp/pulse");
  const { AGENT_TOOLS } = await import("../lib/mcp/agentTools");
  const pub = (id: string) => T.tableInternals.pubId(id);
  const state = () => T.loadState();
  const mine = async () => (await state()).pulse?.mem_vera ?? [];
  const lark = async () => (await mine()).find((c) => c.name === "Larkfield Energy")!;

  say("\n1. Off");
  switchTo(process.env, 2);
  check("the routes aren't there", (await call(R.POST, { op: "list" }, "vera")).status === 404 && (await S.GET(new Request("https://post.example.com/api/pulse/stop?t=x"))).status === 404 && (await S.POST(new Request("https://post.example.com/api/pulse/stop?t=x", { method: "POST" }))).status === 404);
  const off = await E.listEvidence(V, { reveal: true }, FRI);
  check("the bank's answer has no pulse", !!off.kit && !("pulse" in off.kit));
  check("Settings' answer is as it was", !("weekly" in (await G.granolaStatus(V, FRI))!));
  check("a write from anywhere else is refused, and nothing is kept", (await refused(P.sayYes(V, { client: "Larkfield Energy" }, {}, FRI)))?.message === P.PULSE_WORDS.off && !(await state()).pulse);
  check("Friday does nothing", (await K.pulseTick(FRI)) === 0);
  check("weekly_pulse is in Agent access only with the switch", AGENT_TOOLS.some((x) => x.key === "weekly_pulse" && x.needs === "pulse"));
  switchTo(process.env, 3);

  say("\n2. Which call is whose, and what a line must pass");
  const L = { name: "Larkfield Energy", names: [], domain: "larkfield.example" };
  const O = [{ name: "Coppervale Health", names: [], domain: "coppervale.example" }];
  const which = (title: string, notes: string, ...emails: string[]) => F.whichCall({ title, notes, with: emails.map((email) => ({ name: "", email })) }, L, O).is;
  check("someone at the client on the invite: theirs", which("Sync", "", "a@larkfield.example") === "sure" && which("Sync", "", "a@eu.larkfield.example") === "sure");
  check("no invite, the client in the title or twice in the notes: theirs", which("Larkfield weekly", "") === "sure" && which("New note", "Larkfield ads. Larkfield plan.") === "sure");
  check("named once, or another client beside it: asked", which("New note", "Larkfield came up") === "ask" && which("Larkfield and Coppervale", "") === "ask");
  check("misheard spellings are asked about, as they were heard", ["Lark Field", "Larkfeeld", "Larkfild"].every((x) => (F.whichCall({ title: "New note", notes: `${x} asked for a list`, with: [] }, L, O) as { is: string; heard?: string }).heard === x));
  check("another company's people on the invite: not theirs", which("Pipeline review", "Larkfield Larkfield Larkfield", "d@coppervale.example") === "no");
  check("anything else: not theirs, and no word is taken for the name by chance", which("Dentist", "Moved to Larch street, talk to Clark") === "no");
  check("a one-to-one by its title", ["1:1 with Marcus", "Marcus 1-on-1", "one on one", "Vera / Marcus 1on1"].every(F.isOneToOne) && !["Weekly sales sync", "Phase 1 on track", "11:15 review"].some(F.isOneToOne), ["Phase 1 on track", "11:15 review"].map(F.isOneToOne));
  check("emails, phones and links are blanked, prices and years are not", C.blanked("a.b@x.example (303) 555-0142 +44 20 7946 0958 https://x.example/a $1,200,000 in 2026") === "[email] [phone] [phone] [link] $1,200,000 in 2026", C.blanked("a.b@x.example (303) 555-0142 +44 20 7946 0958 https://x.example/a $1,200,000 in 2026"));
  check("numbers are the same however they are written, and only those said", C.numbersIn("$60,000 in 12 weeks", "sixty thousand dollars in twelve weeks") && C.numbersIn("60k", "$60,000") && !C.numbersIn("14 meetings", "12 meetings") && !C.numbersIn("30%", "a third"));
  check("private by its words: prices, staffing, another client, health, a person", C.leftKind("15% discount", { client: "x", others: [] }) === "price" && C.leftKind("Let Sam go", { client: "x", others: [] }) === "staffing" && C.leftKind("Coppervale Health is ahead", { client: "x", others: ["Coppervale Health"] }) === "client" && C.leftKind("Out for surgery", { client: "x", others: [] }) === "private" && C.leftKind("Sam is underperforming", { client: "x", others: [] }) === "person");
  check("a health client's own work is not a health matter", C.leftKind("Coppervale Health signed two health systems", { client: "Coppervale Health", others: [] }) === null);
  check("the week a day is in, a weekend with the week before it", Y.weekOf("2026-12-16").start === "2026-12-14" && Y.weekOf("2026-12-20").start === "2026-12-14" && Y.rangeWords({ start: "2026-12-14", end: "2026-12-18" }) === "Dec 14 to 18" && Y.rangeWords({ start: "2026-11-30", end: "2026-12-04" }) === "Nov 30 to Dec 4");

  say("\n3. The yes");
  check("without Granola there is no yes to give", (await refused(P.sayYes(V, { client: "Larkfield Energy" }, {}, FRI)))?.message === P.PULSE_WORDS.granola);
  await G.connectGranola(V, KEY, FRI);
  check("connecting Granola reads no call by itself", (await K.pulseTick(FRI)) === 0 && !f.asked.length && !f.transcripts.length);
  const yes = await P.sayYes(V, { company: pub("c_lark"), client: "Larkfield Energy" }, {}, FRI);
  const id = yes.clientId;
  check("the yes is kept with its day, at that client alone", (await lark()).on && (await lark()).yesAt === new Date(FRI).toISOString() && (await mine()).length === 1 && (await lark()).companyId === "c_lark");
  check("the client's id is the company's own, as a public id", yes.clients[0].companyId === pub("c_lark") && !JSON.stringify(yes).includes("c_lark"));
  await P.turnOff(V, id, {}, FRI);
  check("off: no reading, asked or by itself", (await refused(P.readNow(V, id, {}, FRI)))?.message === P.PULSE_WORDS.yes && (await K.pulseTick(FRI)) === 0 && !f.asked.length);
  await P.sayYes(V, { client: "larkfield energy inc" }, {}, FRI);
  check("the same client typed another way is the same one", (await mine()).length === 1 && (await lark()).on);
  f.during = () => ((f.during = null), P.turnOff(V, id, {}, FRI));
  check("turned off while Merlin reads: nothing is kept", (await refused(P.readNow(V, id, {}, FRI)))?.status === 409 && (await lark()).weeks.length === 0);
  await P.sayYes(V, { client: "Larkfield Energy" }, {}, FRI);
  f.break.reader = true;
  check("a reader that fails keeps nothing and says so", (await refused(P.readNow(V, id, {}, FRI)))?.message === P.PULSE_WORDS.failed && (await lark()).weeks.length === 0);
  f.break.reader = false;
  f.asked.length = f.transcripts.length = 0;

  say("\n4. Reading");
  const read = await P.readNow(V, id, {}, FRI);
  const w = read.clients[0].week!;
  const by = (what: string) => w.lines.find((l) => l.what === what);
  const sent = f.asked.join("\n");
  check("two small requests, no more", f.asked.length === 2, f.asked.length);
  check("only the client's calls leave Merlin", !/SECRETCOPPER|SECRETONEONE|SECRETDENTIST|SECRETLASTWEEK|SECRETPRIVATE|dealer/i.test(sent) && f.transcripts.every((x) => /syncweek|newnote/.test(x)), f.transcripts);
  check("emails, phones and links don't", !/@larkfield|555-0142|docs\.example/.test(sent) && sent.includes("[email]"));
  check("the whole transcript doesn't: the first request holds the notes alone", !f.asked[0].includes("Good morning both"));
  check("the week holds the two calls that are surely theirs", w.calls.map((x) => x.title).join() === "Weekly sales sync,New note" && w.calls[0].names.includes("Renee Oduya"), w.calls);
  check("every line points to its call", w.lines.length > 0 && w.lines.every((l) => w.calls.some((x) => x.id === l.call)));
  check("done, and by whom, as the call says", by("12 meetings booked")?.state === "done" && by("12 meetings booked")?.who === "you" && by("12 meetings booked")?.detail === "All from phone calls" && by("Two new deals closed")?.who === "team" && by("First ad running")?.state === "going", w.lines);
  check("a line nobody said and a number nobody said aren't there", !w.lines.some((l) => /logo|14 meetings/.test(l.what)));
  check("a discount is left out, whatever the reader called it", !by("15% discount on the smaller deal") && w.left.some((x) => x.kind === "price"), w.left);
  check("the one-to-one is named among what was left out, never read", w.left.some((x) => x.kind === "one" && x.what === "1:1 with Marcus"));
  check("who did it is asked when the call doesn't say", by("Sales playbook finished")?.ask === "who", by("Sales playbook finished"));
  check("what comes next, with its day as it was said", by("New website with videos")?.kind === "next" && by("New website with videos")?.due === "by Friday");
  check("praise word for word, and nobody guessed", w.praise.length === 1 && w.praise[0].quote === "This is the best month we have had, great job on the calls." && w.praise[0].by === undefined, w.praise);
  check("a call Merlin isn't sure of is asked about", w.ask.length === 1 && w.ask[0].heard === "Lark Feeld", w.ask);
  const disk = readFileSync(path.join(dir, "intel.json"), "utf8");
  await T.tableInternals.mutate(() => undefined, { durable: true });
  const kept = readFileSync(path.join(dir, "intel.json"), "utf8");
  check("nothing of a call's words stays, on the disk or in the log", ![disk, kept, logged.filter((x) => !/^(ok {2}|FAIL)/.test(x)).join("\n")].some((t) => /Good morning both|SECRET|it went to everyone|Talked through the/.test(t)));
  check("the log names no client and no line", !logged.some((x) => !/^(ok {2}|FAIL)/.test(x) && /Larkfield|meetings booked/.test(x)));
  const s1 = await state();
  check("the reading is charged to the member's use and the month's spend", JSON.stringify(s1.aiUsage ?? {}).includes("mem_vera") && Object.values(s1.spend?.months ?? {}).some((m) => Object.values(m.runs).some((x) => x > 0)), s1.spend);
  const again = f.asked.length;
  await P.readNow(V, id, {}, FRI);
  check("read again with no new call: nothing leaves, nothing doubles", f.asked.length === again && (await lark()).weeks.length === 1 && (await lark()).weeks[0].lines.length === w.lines.length);

  say("\n5. The member's answers");
  const at = { id, week: w.id };
  const v2 = await P.thisCall(V, { ...at, call: w.ask[0].id, yes: true }, {}, FRI);
  const w2 = v2.clients[0].week!;
  check("yes: that call is read into the week, and the spelling is theirs from now on", w2.lines.some((l) => l.what === "Dealer list ready") && !w2.ask.length && (await lark()).names.includes("Lark Feeld") && w2.calls.length === 3, w2.lines);
  const pb = w2.lines.find((l) => l.what === "Sales playbook finished")!;
  const mailNow = async () => Y.mailOf(await lark(), (await lark()).weeks.at(-1)!);
  check("a line that waits for an answer isn't in the email", !(await mailNow()).rows.some((r) => r.what === pb.what));
  await P.changeLine(V, { ...at, line: pb.id, who: "team" }, {}, FRI);
  check("answered, it is", (await mailNow()).rows.some((r) => r.what === pb.what && r.mark === "team"));
  const deal = w2.lines.find((l) => l.what === "Two new deals closed")!;
  await P.changeLine(V, { ...at, line: deal.id, see: false }, {}, FRI);
  check("a line kept to the member isn't in the email", !(await mailNow()).rows.some((r) => r.what === deal.what));
  const price = w2.left.find((x) => x.kind === "price")!;
  const one = w2.left.find((x) => x.kind === "one")!;
  check("a one-to-one can't be put in", (await refused(P.putIn(V, { ...at, left: one.id }, {}, FRI)))?.status === 404);
  const put = await P.putIn(V, { ...at, left: price.id }, {}, FRI);
  check("what was left out goes in by the member's tap", put.clients[0].week!.lines.some((l) => l.what === price.what) && !put.clients[0].week!.left.some((x) => x.id === price.id));
  await P.changeLine(V, { ...at, line: put.clients[0].week!.lines.find((l) => l.what === price.what)!.id, remove: true }, {}, FRI);
  await P.whoSaid(V, { ...at, praise: w2.praise[0].id, by: "Renee Oduya" }, {}, FRI);
  check("who said it is the member's answer", (await lark()).weeks[0].praise[0].by === "Renee Oduya");
  await P.setGoal(V, id, "50 meetings a month", {}, FRI);
  await P.addLine(V, { ...at, what: "Sales deck rewritten" }, {}, FRI);
  const m1 = await mailNow();
  check("the email: the goal, done before under way, what comes next", m1.goal === "50 meetings a month" && m1.rows[0].what === "12 meetings booked" && m1.rows[1].mark === "going" && m1.next[0].due === "by Friday" && m1.rows.some((r) => r.what === "Sales deck rewritten"), m1);
  check("a line of another member's week can't be reached", (await refused(P.changeLine(tok("dana"), { ...at, line: deal.id, see: true }, {}, FRI)))?.status === 404);

  await P.addLine(V, { ...at, what: "Renee Oduya signed the new plan", detail: "Renee starts Monday" }, {}, FRI);

  say("\n6. The email");
  check("nothing has been sent by all this", f.mails.length === 0);
  check("nobody tapped: nothing goes", (await refused(P.sendWeek(V, { ...at, to: [] }, {}, FRI)))?.message === P.PULSE_WORDS.who);
  const a1 = await P.addPerson(V, id, { name: "Renee Oduya", email: "Renee@Larkfield.example" }, {}, FRI);
  const a2 = await P.addPerson(V, id, { name: "Marcus Bell", email: "marcus@larkfield.example" }, {}, FRI);
  check("their own address isn't a client's", (await refused(P.addPerson(V, id, { name: "Me", email: "vera.pulserig@example.com" }, {}, FRI)))?.message === P.PULSE_WORDS.own);
  f.break.mail = true;
  check("a refused email is said, and the week still waits", (await refused(P.sendWeek(V, { ...at, to: [a1.personId] }, {}, FRI)))?.message === P.PULSE_WORDS.mail && (await lark()).weeks[0].state === "ready" && !(await lark()).weeks[0].sent.length);
  f.break.mail = false;
  const went = await P.sendWeek(V, { ...at, to: [a1.personId] }, { origin: "https://post.example.com" }, FRI);
  const m = f.mails[0];
  check("one email, to the person tapped alone", f.mails.length === 1 && m.to === "renee@larkfield.example" && went.sentNow.join() === "Renee Oduya");
  check("in the member's name, and replies go to the member", m.from === '"Vera Tran" <post@example.com>' && m.reply === "vera.pulserig@example.com", [m.from, m.reply]);
  check("it says what the member saw", m1.rows.every((r) => m.text.includes(r.what) && m.html.includes(r.what)) && m.text.includes("The goal: 50 meetings a month") && !/discount|1:1|best month|Two new deals/.test(m.text + m.html));
  const plain = m.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  check("done and under way are said in words, in the email and in its plain text", /12 meetings booked Done/.test(plain) && /First ad running Under way/.test(plain) && m.text.includes("Done: 12 meetings booked") && m.text.includes("Under way: First ad running"), plain);
  check("the footer: where a reply goes, who sent it, how to stop", m.text.includes("Reply and it goes to Vera") && m.text.includes("Sent by Merlin for Vera") && m.html.includes("Stop these emails"));
  const links = [...m.html.matchAll(/(?:href|src)="([^"]+)"/g)].map((x) => x[1]);
  check("no picture and no link but the one that stops it: opens aren't counted", !/<img/i.test(m.html) && links.length > 0 && links.every((x) => /\/api\/pulse\/stop\?t=/.test(x)), links);
  check("one tap to stop in the mail app too", /\/api\/pulse\/stop\?t=/.test(m.headers["List-Unsubscribe"]) && m.headers["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click");
  check("no em dash, no word for the tool", !EM_DASH.test(m.text) && !AI_WORD.test(m.text));
  const wins = (await W.winsView(V, {}, FRI)).clients[0].wins;
  check("the week is in the record of wins, each with its call", wins.some((x) => x.what === "12 meetings booked" && x.source === `From your call Weekly sales sync, ${new Date(MON + DAY).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}` && x.see === "client"), wins);
  check("what is under way isn't a win; what only the member sees stays so", !wins.some((x) => x.what === "First ad running") && wins.find((x) => x.what === deal.what)?.see === "you");
  check("the praise is kept as words, with who said it, for the member alone", wins.some((x) => x.said && x.detail === "Renee Oduya" && x.see === "you"));
  const cs = (await W.buildCase(V, { client: (await W.winsView(V, {}, FRI)).clients[0].id, wins: wins.map((x) => x.id) }, {}, FRI)).study;
  check("a case study takes it as its quote, never as a result", cs.quote?.by === "Renee Oduya" && cs.quote.text.includes("best month") && !JSON.stringify([cs.answers, cs.title]).includes("best month"), cs);
  check("the same person can't get it twice", (await refused(P.sendWeek(V, { ...at, to: [a1.personId] }, {}, FRI)))?.message === P.PULSE_WORDS.went && f.mails.length === 1);
  check("a name in a line is printed while nobody asked otherwise", m.text.includes("Renee Oduya signed the new plan"));
  const T9 = await import("../lib/table");
  await T9.nameOffByName("Renee Oduya", "Larkfield Energy");
  const seenOff = (await P.pulseView(V, {}, FRI)).clients[0];
  check("someone at the client took their name off: the week doesn't print it", !JSON.stringify([seenOff.week!.lines, seenOff.week!.praise, seenOff.week!.calls, seenOff.goal]).includes("Renee") && seenOff.week!.lines.some((l) => l.what === "Someone there signed the new plan" && l.detail === "Someone there starts Monday"), seenOff.week);
  await P.sendWeek(V, { ...at, to: [a2.personId] }, {}, FRI);
  const m2 = f.mails[1];
  check("  nor does the email that goes out after", m2.to === "marcus@larkfield.example" && !/Renee|Oduya/.test(m2.text + m2.html) && m2.text.includes("Someone there signed the new plan"), m2.text);
  await T9.tableInternals.mutate((s) => void delete s.leadersRemoved);
  check("someone else still can, and the wins aren't doubled", f.mails.length === 2 && (await W.winsView(V, {}, FRI)).clients[0].wins.length === wins.length);

  const link = links[0].replace(/&amp;/g, "&");
  const post = (b?: string) => S.POST(new Request(link, { method: "POST", ...(b ? { body: b, headers: { "content-type": "application/x-www-form-urlencoded" } } : {}) }));
  const page = await S.GET(new Request(link)).then((r) => r.text());
  check("opening the link names the member, never the week, and changes nothing by itself", page.includes("Vera Tran") && !page.includes("Larkfield") && !(await lark()).people[0].stoppedAt);
  await post("do=stop");
  check("the tap stops it, and the member's bell says so", !!(await lark()).people[0].stoppedAt && JSON.stringify((await state()).inbox?.mem_vera ?? []).includes("Renee Oduya stopped your weekly email"));
  check("someone who stopped gets nothing, however they are added", (await refused(P.sendWeek(V, { ...at, to: [a1.personId] }, {}, FRI)))?.message.includes("stopped") && (await P.addPerson(V, id, { name: "Renee", email: "renee@larkfield.example" }, {}, FRI)).clients[0].people[0].stopped && (await refused(P.removePerson(V, id, a1.personId, {}, FRI)))?.status === 409);
  await post("do=start");
  check("they can start it again", !(await lark()).people[0].stoppedAt);
  check("the mail app's own button stops it", (await post("List-Unsubscribe=One-Click")).status === 200 && !!(await lark()).people[0].stoppedAt);
  check("a made-up key does nothing", (await S.POST(new Request("https://post.example.com/api/pulse/stop?t=" + "a".repeat(32), { method: "POST" }))).status === 404);

  say("\n7. Friday");
  const next = FRI + 7 * DAY;
  f.calls = weekCalls((n) => MON + 7 * DAY + (n % 5) * DAY + (n === 5 ? 4 * DAY : 0) + (9 + n / 10) * HOUR);
  // New calls, with ids of their own.
  for (const c of f.calls) c.id = c.id.replace(/\d{4}$/, "0099");
  const before = f.mails.length;
  await T.tableInternals.mutate((s) => void ((s.zones ??= {}).mem_vera = "America/New_York"));
  check("not before two in the afternoon where the member is", (await K.pulseTick(next - 2 * HOUR)) === 0);
  f.break.reader = true;
  check("a week that can't be read waits for the next look but one", (await K.pulseTick(next)) === 0 && (await K.pulseTick(next + 60_000)) === 0);
  f.break.reader = false;
  const n0 = f.asked.length;
  check("then it is read by itself, once", (await K.pulseTick(next + HOUR)) === 1 && f.asked.length === n0 + 2 && (await K.pulseTick(next + 2 * HOUR)) === 0);
  check("the bell says so, and nothing is sent", JSON.stringify((await state()).inbox?.mem_vera ?? []).includes("Your week at Larkfield Energy is ready") && f.mails.length === before);
  check("last week's open goal and next step are what this week is read against", f.asked[n0].includes("First ad running") && f.asked[n0].includes("New website with videos"));
  const open = (await lark()).weeks.at(-1)!.ask;
  check("the spelling is known now: a call that says it once is asked about as any other", open.length === 1 && open[0].heard === undefined, open);
  f.calls = [];
  await K.pulseTick(next + 7 * DAY + HOUR);
  const q = await lark();
  check("a quiet week says so, and asks nothing to be sent", q.weeks.at(-1)!.state === "quiet" && (await refused(P.sendWeek(V, { id, week: q.weeks.at(-1)!.id, to: [a2.personId] }, {}, next + 7 * DAY + HOUR)))?.message === P.PULSE_WORDS.empty && f.mails.length === before);
  check("the week nobody opened is kept as wins, for the member alone", q.weeks.at(-2)!.state === "kept" && (await W.winsView(V, {}, FRI)).clients[0].wins.filter((x) => x.day > day(FRI)).every((x) => x.see === "you"));

  say("\n7b. Send it by itself");
  // Each week is made ready by hand, as the Friday reading leaves it: the same Friday each time, with a week of its own.
  const autoWeek = async (n: number, change: (w: Awaited<ReturnType<typeof lark>>["weeks"][number]) => void = () => undefined, hour = 20.5) => {
    const t = FRI - 20 * HOUR + 14 * DAY + hour * HOUR;
    const wk = Y.weekOf(day(t));
    await T.tableInternals.mutate((s) => {
      const c = s.pulse!.mem_vera.find((x) => x.id === id)!;
      const w: (typeof c.weeks)[number] = { id: `pw_auto${n}`, ...wk, state: "ready", readAt: new Date(t).toISOString(), by: "merlin", calls: [{ id: "k1", title: "Weekly sales sync", day: wk.start, names: [] }], ask: [], not: [], lines: [{ id: "l1", kind: "goal", state: "done", what: "Ten demos held", who: "you", call: "k1", see: true }], praise: [], left: [], sent: [] };
      change(w);
      c.weeks = [...c.weeks.filter((x) => x.start < wk.start), w];
    });
    return t;
  };
  const last = async () => (await lark()).weeks.at(-1)!;
  const bell = async () => JSON.stringify((await state()).inbox?.mem_vera ?? []);
  const auto = (to: unknown) => P.setHow(V, id, "auto", { to }, FRI);
  check("switched off: it can't be turned on", (await refused(auto([a2.personId])))?.message === P.PULSE_WORDS.off);
  switchTo(process.env, 4);
  check("it needs someone to get it, and not one who stopped", (await refused(auto([])))?.message === P.PULSE_WORDS.who && (await refused(auto([a1.personId])))?.message === P.PULSE_WORDS.who && (await lark()).send === "check");
  const a2email = "marcus@larkfield.example";
  const n1 = f.mails.length;
  const t0 = await autoWeek(3);
  await K.pulseTick(t0);
  await K.pulseTick(t0 + HOUR);
  check("a client it isn't turned on for never goes", (await last()).state === "ready" && !(await last()).goesAt && f.mails.length === n1);
  await auto([a2.personId]);
  const t1 = await autoWeek(4);
  await K.pulseTick(t1);
  const told = f.mails.at(-1)!;
  const v1 = (await P.pulseView(V, {}, t1)).clients.find((c) => c.id === id)!;
  check("a sure week: the member alone is told, by email and by the bell", f.mails.length === n1 + 1 && told.to.includes("vera.pulserig@example.com") && / gets your week at Larkfield Energy at \d+:\d\d [AP]M/.test(told.subject) && (await bell()).includes(told.subject), told);
  check("that email holds no line of the week", !`${told.text}${told.html}`.includes("Ten demos"));
  check("it goes one hour after that, and the page says when", v1.week!.goesAt === new Date(t1 + HOUR).toISOString());
  await K.pulseTick(t1 + HOUR - 60_000);
  check("not a minute before the hour is over", f.mails.length === n1 + 1);
  await K.pulseTick(t1 + HOUR);
  await K.pulseTick(t1 + HOUR + 60_000);
  check("then once, to the person picked, in the member's name", f.mails.length === n1 + 2 && f.mails.at(-1)!.to.includes(a2email) && f.mails.at(-1)!.text.includes("Ten demos held") && f.mails.at(-1)!.reply === "vera.pulserig@example.com" && (await last()).state === "sent", f.mails.at(-1));
  let k = 5;
  const waits = async (name: string, change: Parameters<typeof autoWeek>[1], during?: (t: number) => Promise<unknown>, hour?: number, mails = 0, later = HOUR) => {
    const was = f.mails.length;
    const t = await autoWeek(k++, change, hour);
    await K.pulseTick(t);
    await during?.(t);
    await K.pulseTick(t + later);
    await K.pulseTick(t + later + HOUR);
    const w = await last();
    check(name, w.state === "ready" && !w.goesAt && f.mails.length === was + mails && !f.mails.slice(was).some((m) => m.to.includes(a2email)), { w, mails: f.mails.length - was });
  };
  const cur = async () => ({ id, week: (await last()).id });
  await waits("a week with no call in it: it waits", (w) => void (w.calls = []));
  // The real reading, on a Friday with no call at all.
  const quietFri = FRI + 21 * DAY;
  const nMails = f.mails.length;
  await K.pulseTick(quietFri);
  await K.pulseTick(quietFri + HOUR);
  await K.pulseTick(quietFri + 2 * HOUR);
  check("read by Merlin and no calls that week: nobody gets anything, the member no notice", (await last()).state === "quiet" && !(await last()).goesAt && f.mails.length === nMails, await last());
  await T.tableInternals.mutate((s) => void (s.pulse!.mem_vera.find((c) => c.id === id)!.weeks.pop()));
  // The plan ends: before the look, and in the hour after it.
  const plan = (await state()).billing!.members.mem_vera;
  const setPlan = (x: typeof plan) => T.tableInternals.mutate((s) => void (s.billing!.members.mem_vera = x));
  const ended = (await state()).billing!.members.mem_free;
  await setPlan(ended);
  await waits("the member's plan had ended: nothing goes, and nobody is told", undefined);
  await setPlan(plan);
  await waits("the plan ended in the hour: it doesn't go", undefined, async () => setPlan(ended), undefined, 1);
  await setPlan(plan);
  const stopKey = (await lark()).people.find((p) => p.id === a2.personId)!.stop;
  const tapStop = (d: string) => S.POST(new Request(`https://post.example.com/api/pulse/stop?t=${stopKey}`, { method: "POST", body: `do=${d}`, headers: { "content-type": "application/x-www-form-urlencoded" } }));
  await waits("the client tapped Stop these emails in the hour: it doesn't go", undefined, async () => tapStop("stop"), undefined, 1);
  await waits("  nor any week after it, and the member isn't told one will", undefined);
  await tapStop("start");
  await waits("a line left to answer: it waits", (w) => void (w.lines[0].ask = "right"));
  await waits("a call not known to be theirs: it waits", (w) => void w.ask.push({ id: "k2", title: "New note", day: w.start }));
  await waits("a kind word with nobody's name: it waits", (w) => void w.praise.push({ id: "p1", quote: "Great week", call: "k1" }));
  await waits("answered later, it still waits for the tap", (w) => void (w.lines[0].ask = "right"), async (t) => P.changeLine(V, { ...(await cur()), line: "l1", right: true }, {}, t));
  await waits("read by the member's own Claude: it waits", (w) => ((w.by = "agent"), void (w.app = "Claude")));
  await waits("too late on Friday to give an hour's notice: it waits", undefined, undefined, 24.5);
  await waits("stopped in the hour: it waits", undefined, async (t) => P.holdWeek(V, await cur(), {}, t), undefined, 1);
  await waits("a doubt that came up in the hour: it waits", undefined, async () => T.tableInternals.mutate((s) => void (s.pulse!.mem_vera.find((c) => c.id === id)!.weeks.at(-1)!.lines[0].ask = "who")), undefined, 1);
  await waits("Merlin was down past the hour: it waits", undefined, undefined, undefined, 1, 5 * HOUR);
  f.break.mail = true;
  await waits("the member couldn't be told: it waits", undefined);
  f.break.mail = false;
  const was = f.mails.length;
  const t2 = await autoWeek(k++);
  await K.pulseTick(t2);
  switchTo(process.env, 3);
  await K.pulseTick(t2 + HOUR);
  check("switched back off in the hour: nothing goes, and the page says nothing of it", f.mails.length === was + 1 && (await P.pulseView(V, {}, t2)).clients.find((c) => c.id === id)!.week!.goesAt === null);
  switchTo(process.env, 4);
  await waits("back to checking first in the hour: it waits", undefined, async (t) => P.setHow(V, id, "check", {}, t), undefined, 1);
  check("and turning it on again needs the people again", !(await lark()).autoTo);
  await auto([a2.personId]);
  await waits("the person taken off the list in the hour: it waits", undefined, async (t) => P.removePerson(V, id, a2.personId, {}, t), undefined, 1);
  const back2 = await P.addPerson(V, id, { name: "Marcus Bell", email: a2email }, {}, FRI);
  await auto([back2.personId]);
  await waits("the client turned off in the hour: it waits, and it is checked first from then on", undefined, async (t) => P.turnOff(V, id, {}, t), undefined, 1);
  check("reading turned on again doesn't bring it back", (await P.sayYes(V, { client: "Larkfield Energy" }, {}, FRI)).clients.find((c) => c.id === id)!.send === "check");
  await auto([back2.personId]);
  const on = { m: [{ ...(await lark()) }] };
  Y.stopReading(on, "m", "2026-01-01");
  check("Granola disconnected or a backup put back: it needs a new yes", on.m[0].send === "check" && !on.m[0].autoTo);
  await P.setHow(V, id, "check", {}, FRI);
  switchTo(process.env, 3);

  say("\n8. The member's own Claude");
  const ctx = { member: T.tableInternals.memberIndex(await T.loadSeed(), await state()).byId.get("mem_vera")!, origin: "https://post.example.com", app: "Claude" } as unknown as Parameters<typeof weeklyPulseTool>[0];
  const asks = f.asked.length;
  const mailed = f.mails.length;
  const kit = (await weeklyPulseTool(ctx, { client: "Coppervale Health" })) as { client: string; goals: string[] };
  check("asked with the client alone it answers what to read for, and makes nothing", kit.client === "Coppervale Health" && (await mine()).length === 1, kit);
  const now = day(Date.now());
  const own = (await weeklyPulseTool(ctx, { client: "Coppervale Health", lines: [{ kind: "other", what: "3 demos held", who: "me", call_title: "Pipeline review", call_day: now }, { kind: "other", what: "20% discount agreed", call_title: "Pipeline review", call_day: now }, { kind: "other", what: "No call behind it", call_title: "", call_day: now }] })) as { lines_saved: number; kept_private: number };
  const cop = (await mine()).find((c) => c.name === "Coppervale Health")!;
  check("its week waits for the member: private lines left out, a line with no call not taken", own.lines_saved === 1 && own.kept_private === 1 && cop.weeks[0].by === "agent" && cop.weeks[0].app === "Claude", own);
  check("no yes is taken from it, nothing read or sent by Merlin", !cop.on && f.asked.length === asks && f.mails.length === mailed);

  say("\n9. What goes and what stays");
  const exp = await T.exportState();
  check("the admin's export has none of it", !("pulse" in (exp as object)) && !/renee@larkfield|meetings booked/.test(JSON.stringify(exp)));
  check("on Free it says which plan it is on", (await call(R.POST, { op: "list" }, "free")).status === 403);
  check("signed out it says so", (await call(R.POST, { op: "list" })).status === 401);
  const other = await call(R.POST, { op: "list" }, "dana");
  check("another member sees none of it", other.status === 200 && (other.j.clients as unknown[]).length === 0);
  const mk = (cid: string, on: boolean, email: string, stoppedAt?: string) => ({ id: cid, companyId: cid, name: cid, on, names: [], people: [{ id: `p${cid}`, name: "P", email, addedAt: "", stop: "s", ...(stoppedAt ? { stoppedAt } : {}) }], seen: [], send: "check" as const, weeks: [] });
  const two = { m: [mk("c1", true, "a@x.example"), mk("c2", false, "a@x.example", "2026-01-01")] };
  Y.mergeCompanyPulse(two, "c2", "c1");
  check("two records of one company become one: off if either was, stopped if either was", two.m.length === 1 && !two.m[0].on && !!(two.m[0].people[0] as { stoppedAt?: string }).stoppedAt);
  const back = { m: [mk("c1", true, "a@x.example")] };
  check("a backup put back: no reading and nobody on the list until the member says so", Y.settleRestored(back, "2026-01-01") && !back.m[0].on && !back.m[0].people.length && !Y.settleRestored(back, "2026-01-01"));
  await G.disconnectGranola(V, FRI);
  check("Granola disconnected: every client is off, the weeks stay", (await mine()).every((c) => !c.on) && (await lark()).weeks.length > 0);
  const gone = await P.forgetClient(V, id, {}, FRI);
  check("a client taken off: their weeks and people go, their wins stay", !gone.clients.some((c) => c.id === id) && (await W.winsView(V, {}, FRI)).clients.length === 1);
  await T.tableInternals.mutate((st, sd) => void T.tableInternals.purgeMember(st, sd, "mem_vera", new Date(FRI).toISOString()));
  check("a closed account keeps none", !(await state()).pulse?.mem_vera && !(await state()).wins?.mem_vera);
  check("and a link in an email sent before has ended", (await S.GET(new Request(link))).status === 404);
  f.stop();

  say("\n10. The words");
  const ui = "app/post/ui3/work/evidence/pulse";
  const texts = [`${ui}/PulseArea.tsx`, `${ui}/SendSheets.tsx`, `${ui}/api.ts`, "lib/pulse/store.ts", "lib/pulse/types.ts", "lib/pulse/mail.ts", "app/api/pulse/stop/route.ts"].map((p) => readFileSync(path.join(ROOT, p), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""));
  check("no em dash, no word for the tool", texts.every((x) => !EM_DASH.test(x) && !AI_WORD.test(x)) && !AI_NAMES.test(texts[1]), texts.map((x) => x.match(AI_WORD)?.[0]));
}

async function served() {
  say("\n11. Served");
  const PORT = Number(process.env.PULSE_WEEK_PORT || process.env.PORT || 5896);
  const sdir = newDir("pulseweek-http");
  writeData(sdir);
  const now = Date.now();
  // This week's calls, all over by now, on any day the suite runs: in the last hours, but never before Monday began, and on Friday when it runs at a weekend.
  const monday = Date.parse(`${day(now - ((new Date(now).getUTCDay() + 6) % 7) * DAY)}T00:00:00Z`);
  const f = await startFakes(weekCalls((n) => Math.max(monday + n * 60_000, Math.min(now, monday + 5 * DAY - 60 * 60_000) - (9 - n) * 30 * 60_000), 1));
  const pw = findPlaywright();
  check("Playwright is here", !!pw);
  const shots = shotsDir();
  let srv = await startApp(PORT, sdir, 2, f.env);
  const post = (url: string, body: unknown) => fetch(`${srv.base}${url}`, { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${V}`, origin: srv.base }, body: JSON.stringify(body) });
  try {
    const b = await post("/api/evidence", { op: "list", reveal: true }).then((x) => x.text());
    check("off: no route and no trace", (await post("/api/pulse", { op: "list" })).status === 404 && !b.includes('"pulse"'));
  } finally {
    await srv.stop();
  }
  srv = await startApp(PORT, sdir, 3, f.env);
  try {
    if (!pw) throw new Error("no browser");
    const browser = await pw.chromium.launch();
    try {
      for (const width of [390, 1280]) {
        await post("/api/integrations/granola/disconnect", {});
        for (const c of ((await post("/api/pulse", { op: "list" }).then((x) => x.json())) as { clients: { id: string }[] }).clients) await post("/api/pulse", { op: "forget", id: c.id });
        const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 800 }, deviceScaleFactor: 2, userAgent: WEB, timezoneId: "UTC" });
        await ctx.addCookies([{ name: "rn_table", value: V, url: srv.base }]);
        const p = await ctx.newPage();
        await watchNotices(p);
        const errs: string[] = [];
        p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
        p.on("pageerror", (e) => errs.push(String(e)));
        const shot = async (name: string, sel?: string) => {
          if (!shots) return;
          await p.waitForTimeout(400);
          // A toast still up from the tap before is not part of the picture.
          for (const x of await p.locator(".toasts button").all()) await x.click({ timeout: 500 }).catch(() => undefined);
          await p.waitForTimeout(300);
          if (!sel) return void (await p.screenshot({ path: path.join(shots, `${name}-${width}.png`) }));
          await p.setViewportSize({ width, height: 2600 });
          await p.evaluate(() => window.scrollTo(0, 0));
          const l = p.locator(sel).first();
          const y = await l.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height };
          });
          await p.screenshot({ path: path.join(shots, `${name}-${width}.png`), fullPage: true, clip: { x: Math.max(0, y.x - 16), y: Math.max(0, y.y - 28), width: y.width + 32, height: y.height + 44 } });
          await p.setViewportSize({ width, height: width === 390 ? 844 : 800 });
        };
        const flat = async (name: string) => check(`${name} at ${width}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
        const go = async () => {
          await p.goto(`${srv.base}/?p=evidence`);
          await p.locator("[data-wins]").waitFor({ timeout: 30_000 });
        };
        await go();
        const start = p.locator("[data-pulse-card]");
        check(`no Granola at ${width}: one card that connects it`, (await start.count()) === 1 && (await start.getByRole("link", { name: "Connect Granola" }).count()) === 1, await start.allInnerTexts());
        await shot("p1-connect", "[data-pulse-card]");
        await post("/api/integrations/granola/connect", { key: KEY });
        await go();
        await start.getByRole("button", { name: "Larkfield Energy" }).click();
        check(`the ask at ${width} names the client and where the words go`, /Read my Larkfield Energy calls every week\?/.test(await start.innerText()) && /Anthropic/.test(await start.innerText()), await start.innerText());
        const asked0 = f.asked.length;
        await flat("the ask");
        await shot("p2-yes", "[data-pulse-card]");
        await start.getByRole("button", { name: "Yes, read them" }).click();
        const card = p.locator("[data-pulse-week]");
        await card.waitFor();
        // From Friday at two, and through the weekend, any visit lets Merlin read a week that is due (lib/pulse/tick.ts): before that, only the tap does.
        const t = new Date();
        const byItself = [0, 6].includes(t.getUTCDay()) || (t.getUTCDay() === 5 && t.getUTCHours() >= 14);
        check("the yes reads nothing by itself", byItself || f.asked.length === asked0);
        await shot("p3-waiting", "[data-pulse-week]");
        await card.getByRole("button", { name: "Read this week now" }).click();
        const ready = p.locator("[data-pulse-week][data-state=ready]");
        // When Merlin's own look got there first the tap is told so (a 409), and the week is on the page the next time it opens.
        const first = p.locator(".toast-t", { hasText: "Merlin is reading this week now" });
        await ready.or(first).first().waitFor({ timeout: 30_000 });
        if (byItself && !(await ready.count())) for (let i = errs.length - 1; i >= 0; i--) if (/status of 409/.test(errs[i])) errs.splice(i, 1);
        for (let i = 0; byItself && i < 20 && !(await ready.count()); i++) {
          await p.waitForTimeout(1_000);
          await go();
          await card.waitFor();
        }
        await ready.waitFor({ timeout: 5_000 });
        const words = await card.innerText();
        check(`the week at ${width}: what was done, who sees it, from which calls`, /Your week is ready for (Marcus|Renee)/.test(words) && words.includes("12 meetings booked") && words.includes("From 2 calls this week"), words);
        await flat("the week");
        await shot("p4-week", "[data-pulse-week]");
        check("each line's button is tall enough to tap", (await card.locator(".pu-eye").evaluateAll((b) => b.map((x) => (x as HTMLElement).getBoundingClientRect().height))).every((h) => h >= 40));
        await shot("p5-below", ".pu-area");
        const eye = card.locator("[data-line]", { hasText: "Two new deals closed" }).locator(".pu-eye");
        await eye.click();
        await p.waitForFunction(() => [...document.querySelectorAll("[data-line].off")].some((x) => x.textContent?.includes("Two new deals")));
        check("a tap keeps a line to the member", (await eye.innerText()) === "Only you");
        await card.getByRole("button", { name: "The team", exact: true }).click();
        await p.waitForFunction(() => !document.querySelector("[data-asks]"));
        await p.locator("[data-praise]").getByRole("button", { name: "Renee Oduya" }).click();
        await p.locator('[data-praise] [aria-pressed="true"]').waitFor();
        await p.locator("[data-pulse-ask]").getByRole("button", { name: "Yes, it was" }).click();
        await p.locator("[data-pulse-ask]").waitFor({ state: "detached", timeout: 30_000 });
        await card.getByText("12 meetings booked").click();
        const sheet = p.locator(".m-sheet");
        await sheet.waitFor();
        check("a line opened says its call", (await sheet.innerText()).includes("From your call Weekly sales sync"), await sheet.innerText());
        await shot("p6-line");
        await sheet.getByRole("button", { name: "Close" }).click();
        await card.getByRole("button", { name: /email$/ }).click();
        await sheet.locator("[data-pulse-mail]").waitFor();
        await sheet.getByRole("button", { name: "Add the goal" }).click();
        await sheet.getByPlaceholder("50 meetings a month").fill("50 meetings a month");
        await sheet.getByRole("button", { name: "Save", exact: true }).click();
        await sheet.locator(".pu-goal").waitFor();
        const seen = await sheet.locator("[data-pulse-mail]").innerText();
        check("the preview holds what the client gets, not what is the member's alone", seen.includes("50 meetings a month") && seen.includes("Dealer list ready") && !seen.includes("Two new deals"), seen);
        await p.waitForTimeout(2500);
        await shot("p7-email");
        const inMail = await sheet.locator(".pu-mbody li").allInnerTexts();
        check("the preview says in words what is done and what is under way", inMail.some((x) => /12 meetings booked\s+Done/.test(x)) && inMail.some((x) => /First ad running\s+Under way/.test(x)), inMail);
        const clear = await sheet.evaluate((el) => {
          el.scrollTop = el.scrollHeight;
          return el.querySelector(".m-acts")!.getBoundingClientRect().top - [...el.querySelectorAll(".pu-foot")].at(-1)!.getBoundingClientRect().bottom;
        });
        check(`at ${width}: scrolled down, the email's last line is clear of the button`, clear >= 16, clear);
        await shot("p7-email-end");
        await sheet.getByRole("button", { name: "Choose who gets it" }).click();
        await sheet.getByRole("button", { name: "+ Renee Oduya" }).click();
        await sheet.locator("[data-send]", { hasText: "Send to Renee" }).waitFor();
        check("send by itself isn't offered", (await sheet.locator("[data-how]").count()) === 2);
        await flat("who gets it");
        await shot("p8-who");
        const n = f.mails.length;
        await sheet.locator("[data-send]").click();
        await p.locator("[data-pulse-week][data-state=sent]").waitFor({ timeout: 20_000 });
        check("the tap sends it, once, and the card says who has it", f.mails.length === n + 1 && f.mails[n].to === "renee@larkfield.example" && /Renee has your week/.test(await card.innerText()), await card.innerText());
        await p.locator("[data-wins] li", { hasText: "12 meetings booked" }).waitFor({ timeout: 20_000 });
        await shot("p9-sent", ".pu-area");
        if (shots && width === 390) {
          const e = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
          await e.setContent(f.mails[n].html);
          await e.screenshot({ path: path.join(shots, "p10-mail-390.png"), fullPage: true });
          await e.setViewportSize({ width: 1280, height: 800 });
          await e.screenshot({ path: path.join(shots, "p10-mail-1280.png"), fullPage: true });
          await e.close();
        }
        const stop = /https?:\/\/[^\s"]+\/api\/pulse\/stop\?t=[\w-]+/.exec(f.mails[n].text)![0].replace(/^https?:\/\/[^/]+/, srv.base);
        const guest = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 2, userAgent: WEB });
        // A person's own browser: not the flag an automated one carries.
        await guest.addInitScript({ content: `Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false })` });
        const g = await guest.newPage();
        await g.goto(stop);
        await g.getByRole("heading", { name: /are stopped/ }).waitFor({ timeout: 15_000 });
        check(`one tap on the link stops it at ${width}`, true);
        if (shots) await g.screenshot({ path: path.join(shots, `p11-stop-${width}.png`) });
        await guest.close();
        await card.getByRole("switch").click();
        await p.locator('[data-pulse-week] [role="switch"][aria-checked="false"]').waitFor();
        check("one tap turns the reading off", true);
        check(`no error in the page at ${width}`, errs.length === 0, errs);
        const said = await noticesTwice(p);
        check(`every notice at ${width} is one sentence, said once`, said.seen.length >= 1 && said.bad.length === 0, said);
        await ctx.close();
      }
    } finally {
      await browser.close();
    }
  } finally {
    await srv.stop();
    f.stop();
    if (!process.env.SHOTS_DIR) rmSync(sdir, { recursive: true, force: true });
  }
}

/** Part 4 on its own server: turning it on, the card in the hour before, and stopping it. The week and its hour are written by hand, so it runs on any day. */
async function servedAuto() {
  say("\n12. Served: send it by itself");
  const PORT = Number(process.env.PULSE_WEEK_PORT || process.env.PORT || 5896);
  const sdir = newDir("pulseweek-auto");
  const { weekOf } = await import("../lib/pulse/types");
  const now = Date.now();
  const wk = weekOf(day(now));
  const line = (id: string, what: string, detail?: string) => ({ id, kind: "goal", state: "done", what, ...(detail ? { detail } : {}), who: "you", call: "k1", see: true });
  const week = { id: "pw_a", ...wk, state: "ready", readAt: new Date(now).toISOString(), by: "merlin", calls: [{ id: "k1", title: "Weekly sales sync", day: wk.start, names: [] }], ask: [], not: [], lines: [line("l1", "12 meetings booked", "Most came from phone calls"), line("l2", "Dealer list ready")], praise: [], left: [], sent: [] };
  const person = (id: string, name: string, email: string) => ({ id, name, email, addedAt: week.readAt, stop: id.repeat(16).slice(0, 32) });
  const client = { id: "pc_a", companyId: "c_lark", name: "Larkfield Energy", on: true, yesAt: week.readAt, names: [], people: [person("p1", "Renee Oduya", "renee@larkfield.example"), person("p2", "Marcus Bell", "marcus@larkfield.example")], seen: [] };
  const goesAt = new Date(now + 50 * 60_000).toISOString();
  writeData(sdir, { pulse: { mem_vera: [{ ...client, send: "check", weeks: [week] }], mem_dana: [{ ...client, send: "auto", autoTo: ["p1"], weeks: [{ ...week, goesAt, told: true }] }] } });
  const f = await startFakes([]);
  const pw = findPlaywright();
  const shots = shotsDir();
  const srv = await startApp(PORT, sdir, 4, f.env);
  try {
    if (!pw) throw new Error("no browser");
    const browser = await pw.chromium.launch();
    try {
      for (const width of [390, 1280]) {
        for (const who of ["vera", "dana"]) {
          const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 800 }, deviceScaleFactor: 2, userAgent: WEB, timezoneId: "UTC" });
          await ctx.addCookies([{ name: "rn_table", value: tok(who), url: srv.base }]);
          const p = await ctx.newPage();
          await watchNotices(p);
          const api = (body: unknown) => p.evaluate((b) => fetch("/api/pulse", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json()), body) as Promise<{ clients: { send: string; autoTo: string[]; week: { goesAt: string | null } }[] }>;
          const shot = async (name: string) => {
            if (!shots) return;
            await p.waitForTimeout(500);
            await p.screenshot({ path: path.join(shots, `${name}-${width}.png`) });
          };
          await p.goto(`${srv.base}/?p=evidence`);
          const card = p.locator("[data-pulse-week]");
          await card.waitFor({ timeout: 30_000 });
          if (who === "vera") {
            await card.getByRole("button", { name: "See Renee's email" }).click();
            await p.getByRole("button", { name: "Choose who gets it" }).click();
            await p.locator('[data-how="auto"]').click();
            await p.getByRole("button", { name: "Marcus Bell", exact: true }).click();
            check(`the choice alone turns nothing on at ${width}`, (await api({ op: "list" })).clients[0].send === "check");
            check(`at ${width}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
            await shot("q1-choose");
            await p.locator("[data-send]", { hasText: "Turn it on" }).click();
            await p.locator("[data-pulse-who]").waitFor({ state: "detached" });
            const v = (await api({ op: "list" })).clients[0];
            check("the button does, for the people picked, and sends nothing", v.send === "auto" && v.autoTo.join() === "p1" && f.mails.length === 0, v);
            await api({ op: "how", id: "pc_a", how: "check" });
          } else if (width === 390) {
            check("the card says who gets it and when", /Renee gets your week at \d+:\d\d [AP]M/.test(await card.innerText()), await card.innerText());
            await shot("q2-goes");
          } else {
            await shot("q2-goes");
            await card.locator("[data-hold]").click();
            await card.locator("[data-hold]").waitFor({ state: "detached" });
            const v = (await api({ op: "list" })).clients[0];
            check("one tap stops this week, and the weeks after it still go", v.week.goesAt === null && v.send === "auto" && /Your week is ready for Renee/.test(await card.innerText()), v);
            await shot("q3-stopped");
          }
          const said = await noticesTwice(p);
          check(`every notice is one sentence, said once (${who}, ${width})`, said.bad.length === 0, said);
          await ctx.close();
        }
      }
      if (shots) {
        const { goesEmail } = await import("../lib/pulse/mail");
        const m = goesEmail({ client: "Larkfield Energy", to: "Renee", time: "3:05 PM EST", url: "https://post.example.com/?p=evidence" });
        for (const width of [390, 1280]) {
          const e = await browser.newPage({ viewport: { width, height: 700 }, deviceScaleFactor: 2 });
          await e.setContent(m.html);
          await e.screenshot({ path: path.join(shots, `q4-told-${width}.png`) });
          await e.close();
        }
      }
    } finally {
      await browser.close();
    }
  } finally {
    await srv.stop();
    f.stop();
    if (!process.env.SHOTS_DIR) rmSync(sdir, { recursive: true, force: true });
  }
}

await inProcess();
if (process.env.PULSE_WEEK_HTTP !== "0") {
  await served();
  await servedAuto();
}
rmSync(dir, { recursive: true, force: true });
say(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
