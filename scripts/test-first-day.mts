/**
 * The first day (RN_FIRSTDAY, lib/firstday.ts; owner, Dec 30, 2026): what "Unlock company" charges, what the three answers earn, when the
 * trial starts, and what the two pages say. In process, on the made-up world of scripts/firstdayWorld.mts.
 *
 *   npx tsx scripts/test-first-day.mts      exits 1 on any failure
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ICP, ID, TOK, WORLD_UNSET, worldEnv, type Who } from "./homeLoopWorld.mts";
import { writeFirstday } from "./firstdayWorld.mts";

let failures = 0;
let passes = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `  (${JSON.stringify(detail)?.slice(0, 700)})`}`);
};
const dir = mkdtempSync(path.join(tmpdir(), "rn-firstday-"));
writeFirstday(dir, (s, seed) => {
  // The boss of the companies with an opening: Ivo in California, Nora asked to be left out (no name), Vic at Cobalt decides.
  seed.contacts = [
    ...seed.contacts.filter((c: any) => c.companyId !== "c_lpbrightline"),
    { id: "p_cali", companyId: "c_lpbrightline", fields: { name: "Cali Shoremade", title: "CEO", relationship: "Decision maker", person_location: "San Diego, California" } },
  ];
  s.members = [...(s.members ?? []), { id: "mem_free_test", name: "Vera Testmade", email: "vera.testmade@example.com", token: "tok-loop-vera-0001", joinedAt: new Date(Date.now() - 86_400_000).toISOString(), test: { by: "mem_loop_dana", plan: "free" } }];
});
Object.assign(process.env, worldEnv(dir), { RN_FIRSTDAY: "1" });
for (const k of [...WORLD_UNSET, "RN_FIRST_REPLY", "RN_SETUP3", "RN_HOME3"]) delete process.env[k];

const T = await import("../lib/table");
const { firstdayStep, firstdayHome } = await import("../lib/firstdayPage");
const { stepOpen, firstdayOf } = await import("../lib/firstday");
const { performPipeline } = await import("../lib/pipelineActions");
const { homeDay } = await import("../lib/dayList");
const H = 3_600_000;
const tokOf = (k: Who | "VERA") => (k === "VERA" ? "tok-loop-vera-0001" : TOK[k]);
const idOf = (k: Who | "VERA") => (k === "VERA" ? "mem_free_test" : ID[k]);
type K = Who | "VERA";
const act = async (k: K, a: Record<string, unknown>): Promise<string> => {
  try {
    return (await T.perform(tokOf(k), a as never)).message;
  } catch (e) {
    return `refused: ${(e as Error).message}`;
  }
};
const me = async (k: K) => (await T.buildView(tokOf(k))).me!;
const credits = async (k: K) => (await me(k)).credits;
const st = async () => T.loadState();
const lines = async (k: K, reason: string) => (await st()).ledger.filter((l) => l.memberId === idOf(k) && l.reason === reason);
/** Set-up: a client of theirs, typed, then the end of it. */
const client = async (k: K, name: string, more: Record<string, string> = {}) =>
  act(k, { type: "add", company: name, newEngagement: true, engagementFields: { operator: (await me(k)).name, function: "Sales", role: "Fractional CRO", status: "Active", start: "2026-02", ...more }, operatorMemberId: "me" });
const finish = (k: K, more: Record<string, unknown> = { firstday: true }) => act(k, { type: "profile", function: "Sales", icp: ICP, setupLater: false, ...more });
const unlock = (id: string) => ({ type: "unlock", entity: "company", id, field: "identity", setup: "firstday" });
const answer = (q: { entity: string; id: string; field: string; options: string[] }, n = 1) => ({ type: "fill", entity: q.entity, id: q.id, field: q.field, value: q.options[n], first: true });
const done = (k: K) => act(k, { type: "firstday", op: "done" });
const trialOn = async (k: K) => !!(await st()).billing?.members[idOf(k)]?.trialEndsAt && Date.parse((await st()).billing!.members[idOf(k)]!.trialEndsAt!) > Date.now();

console.log("\n1. The whole step: unlock, earn back, then the trial");
{
  check("set-up still to do reads new", (await me("NEW")).firstday === "new");
  const said = await client("NEW", "Harborline Data");
  check("the client goes in", !/^refused/.test(said), said);
  check("a client typed in set-up earns nothing", (await credits("NEW")) === 25, await credits("NEW"));
  await finish("NEW");
  check("then the step is open", (await me("NEW")).firstday === "step");
  check("and no trial runs yet", !(await trialOn("NEW")) && !(await me("NEW")).plan?.hadTrial);
  await T.billingVisit(TOK.NEW);
  check("nor after a visit", !(await trialOn("NEW")));
  const f = (await firstdayStep(TOK.NEW))!;
  check("three companies, 3 credits of 25, and the trial starts after", f.picks.length === 3 && f.price === 3 && f.credits === 25 && f.trial && !f.skip, f);
  check("none is named, in any part of the answer", f.picks.every((p) => p.name === null && /^This company/.test(p.head)) && !/Northwind|Brightline|Cobalt|Fernhill|Mapleton|Marshmade/i.test(JSON.stringify(f)), f.picks);
  check("the first has someone on file who decides", (await st()).profiles[ID.NEW].firstday!.picks![0] === "c_lpnorthwind", (await st()).profiles[ID.NEW].firstday);
  check("nothing is asked, and nothing earned, before the unlock", !f.asks.length && f.earned === 0 && !f.addClient);
  const again = (await firstdayStep(TOK.NEW))!;
  check("the same three the next time", JSON.stringify(again.picks) === JSON.stringify(f.picks));
  const freeOne = (await st()).moves?.[ID.NEW]?.free?.id;
  check("today's free company is not one they pay for", !!freeOne && !f.picks.some((p) => p.id === freeOne), { freeOne });
  check("it is refused, whatever a page sends", /^refused/.test(await act("NEW", unlock(freeOne!))) && (await credits("NEW")) === 25);
  check("so is a company that is not on the screen", /^refused/.test(await act("NEW", unlock(T.tableInternals.pubId("c_lpwillowbk")))) && (await credits("NEW")) === 25);
  await Promise.all([act("NEW", unlock(f.picks[0].id)), act("NEW", unlock(f.picks[0].id))]);
  await act("NEW", unlock(f.picks[1].id));
  check("a double tap, and a second browser on another company, are one charge of 3", (await credits("NEW")) === 22 && (await lines("NEW", "unlock")).filter((l) => l.delta).length === 1, await lines("NEW", "unlock"));
  check("a retry after a lost answer charges nothing", !/^refused/.test(await act("NEW", unlock(f.picks[0].id))) && (await credits("NEW")) === 22);
  const o = (await firstdayStep(TOK.NEW))!;
  check("the payoff: its name, who decides, the open role, 3 spent, 22 left", o.opened?.name === "Northwind Labs" && o.opened.who?.name === "Tom Marshmade" && /Head of Sales/.test(o.opened.role ?? "") && o.opened.spent === 3 && o.credits === 22, o.opened);
  check("three questions about their own client, none on file yet", o.asks.length === 3 && o.asks.every((q) => q.co.name === "Harborline Data" && q.options.length > 2) && o.asks.map((q) => q.field).join() === "dealSize,salesCycle,sourced", o.asks);
  const [a, b, c] = o.asks;
  await Promise.all([act("NEW", answer(a)), act("NEW", answer(a)), act("NEW", answer(a, 2))]);
  check("an answer earns 1 at once, once, over two browsers too", (await credits("NEW")) === 23, await credits("NEW"));
  await act("NEW", answer(b));
  const mid = (await firstdayStep(TOK.NEW))!;
  check("a closed tab comes back to the last question", mid.asks.length === 1 && mid.asks[0].field === "sourced" && mid.earned === 2, mid);
  await act("NEW", answer(c));
  const end = (await firstdayStep(TOK.NEW))!;
  check("3 earned, 25 again, nothing more to ask", end.earned === 3 && end.credits === 25 && !end.asks.length && !end.addClient, end);
  // A fourth.
  const co = a.id;
  const four = await act("NEW", { type: "fill", entity: "company", id: co, field: "motion", value: "PLG", first: true });
  check("a fourth waits for the client to be confirmed", (await credits("NEW")) === 25 && !/^refused/.test(four), four);
  // Taken back and typed again.
  const seat = c.id;
  await act("NEW", { type: "retract", entity: "engagement", id: seat, field: "sourced" });
  check("a fact taken back takes its credit with it", (await credits("NEW")) === 24, await credits("NEW"));
  await act("NEW", answer(c));
  check("typed again it earns nothing", (await credits("NEW")) === 24, await credits("NEW"));
  await client("NEW", "Juniper Field");
  const more = (await firstdayStep(TOK.NEW))!;
  check("another made-up client gives nothing more", !more.asks.length && (await credits("NEW")) === 24, more);
  check("the first Home is not there yet", (await firstdayHome(TOK.NEW)) === null);
  await Promise.all([done("NEW"), done("NEW")]);
  check("done: the trial starts, and the first Home opens", (await trialOn("NEW")) && (await me("NEW")).firstday === "home");
  const ends = (await st()).billing!.members[ID.NEW]!.trialEndsAt!;
  check("a whole trial, from now", Math.abs(Date.parse(ends) - Date.now() - 14 * 24 * H) < H, ends);
  await done("NEW");
  check("said again it changes nothing", (await st()).billing!.members[ID.NEW]!.trialEndsAt === ends);
  check("the step is over: nothing opens or earns there", (await firstdayStep(TOK.NEW))!.skip === true && /^refused/.test(await act("NEW", unlock(f.picks[2].id))));
}

console.log("\n2. The first Home in the trial");
{
  const h = (await firstdayHome(TOK.NEW))!;
  check("the company they opened leads, worked out", h.lead?.name === "Northwind Labs" && h.lead.who?.name === "Tom Marshmade" && !!h.lead.note?.body && /^Hi Tom/.test(h.lead.note.body), h.lead);
  check("the others are named too, for no credits", h.more.length === 4 && h.more.every((c) => !!c.name) && h.credits === 24, h.more);
  check("each has someone to write to, or a way to find them", h.more.every((c) => !!c.who || /^https:\/\/www\.linkedin\.com\/search/.test(c.find ?? "")));
  check("someone in California is not who decides", !JSON.stringify(h).includes("Shoremade"));
  check("no rate with nobody behind it", !h.lead?.pay && !h.lead?.payPro);
  check("the counts are this member's", (h.counts.roles ?? 0) === 5 && (h.counts.fit ?? 0) >= 5, h.counts);
  check("their own client says why", h.lead?.why?.ticks.some((t) => /Hiring for Sales/.test(t)) === true, h.lead?.why);
  const opens = (await lines("NEW", "unlock")).filter((l) => l.why === "plan").length;
  await firstdayHome(TOK.NEW);
  check("reading it twice opens nothing more", (await lines("NEW", "unlock")).filter((l) => l.why === "plan").length === opens && opens === 4, opens);
  await performPipeline(TOK.NEW, { type: "pipeline.add", companyIds: [h.lead!.id] } as never);
  check("the note used: the company is in the pipeline, and the page has the deal, not sent yet", !!(await firstdayHome(TOK.NEW))!.lead?.deal && !(await firstdayHome(TOK.NEW))!.lead?.sent);
  await performPipeline(TOK.NEW, { type: "pipeline.sent", companyId: h.lead!.id, from: "record", to: { name: "Tom Marshmade", role: null }, channel: "email", mark: true } as never);
  check("they say they sent it: the page knows", (await firstdayHome(TOK.NEW))!.lead?.sent === true, (await firstdayHome(TOK.NEW))!.lead);
  const opened = await T.perform(TOK.NEW, { type: "firstday", op: "seen" } as never);
  check("the five it opened go to the page's own table with their names", (opened as { ids?: string[] }).ids?.length === 5, opened);
}

console.log("\n3. Free: a trial they had before, and a test member on Free");
{
  await client("FREE", "Coppervale Health");
  await finish("FREE");
  const f = (await firstdayStep(TOK.FREE))!;
  check("the same 3 credits, and no trial is promised", f.price === 3 && f.picks.length === 3 && !f.trial, f);
  await Promise.all([act("FREE", unlock(f.picks[0].id)), act("FREE", unlock(f.picks[1].id))]);
  check("two companies at the same moment from two browsers: one charge", (await credits("FREE")) === 22, await credits("FREE"));
  await done("FREE");
  const h = (await firstdayHome(TOK.FREE))!;
  check("the one they opened leads", !!h.lead?.name && h.lead.payPro === true && !h.lead.pay, h.lead);
  check("the other four are described, never named", h.more.length === 4 && h.more.every((c) => c.name === null && !c.who && !c.find && /^This company/.test(c.head)), h.more);
  const names = ["Northwind", "Brightline", "Cobalt", "Fernhill", "Mapleton"].filter((n) => !h.lead!.name!.startsWith(n));
  check("no locked name is anywhere in the answer", !names.some((n) => JSON.stringify(h).toLowerCase().includes(n.toLowerCase())), names);
  check("no trial", !(await trialOn("FREE")));
  await finish("VERA");
  const v = (await firstdayStep(tokOf("VERA")))!;
  check("a test member on Free is not told a trial starts", !!v && !v.trial, v);
  await done("VERA");
  check("and gets none", !(await trialOn("VERA")));
}

console.log("\n4. Nobody stuck");
{
  await finish("CALM");
  check("too few credits: straight on, nothing charged", (await firstdayStep(TOK.CALM))!.skip === true && (await credits("CALM")) === 2);
  await client("CALM", "Kestrel Bio");
  const own = (await st()).engagements.find((e) => e.by === ID.CALM)!;
  for (const [entity, id, field, value] of [["engagement", own.id, "sourced", "Referral"], ["company", own.companyId, "motion", "PLG"]] as const)
    check(`an answer about ${field} is taken, and earns nothing before a company is opened`, !/^refused/.test(await act("CALM", { type: "fill", entity, id: T.tableInternals.pubId(id), field, value, first: true })) && (await credits("CALM")) === 2, await credits("CALM"));
  await done("CALM");
  check("and the trial starts", await trialOn("CALM"));
  // No client named.
  await finish("DAY1");
  const f = (await firstdayStep(TOK.DAY1))!;
  await act("DAY1", unlock(f.picks[0].id));
  const o = (await firstdayStep(TOK.DAY1))!;
  check("no client named: they can add one, and nothing is asked", o.addClient === true && !o.asks.length, o);
  await client("DAY1", "Dunmere Freight");
  check("adding one there earns nothing by itself", (await credits("DAY1")) === 22, await credits("DAY1"));
  const n = (await firstdayStep(TOK.DAY1))!;
  check("then its three questions", n.asks.length === 3 && !n.addClient, n);
  // The company they opened reads locked again: an answer is kept, and earns nothing until it is open.
  const all = (await st()).unlocks;
  const key = Object.keys(all).find((k) => all[k].includes(ID.DAY1))!;
  await T.tableInternals.mutate((s) => void (s.unlocks[key] = s.unlocks[key].filter((x) => x !== ID.DAY1)));
  await act("DAY1", { type: "fill", entity: "company", id: n.asks[0].id, field: "motion", value: "PLG", first: true });
  check("nothing is earned while the company is locked", (await credits("DAY1")) === 22, await credits("DAY1"));
  await T.tableInternals.mutate((s) => void s.unlocks[key].push(ID.DAY1));
  for (const q of n.asks) await act("DAY1", answer(q));
  check("and 3 credits", (await credits("DAY1")) === 25, await credits("DAY1"));
  // The client is refused.
  await T.tableInternals.mutate((s) => void (s.profiles[ID.DAY1].firstday!.done = new Date().toISOString()));
  process.env.RN_ADMIN_EMAILS = "loop-long@example.com";
  const seat = (await st()).engagements.find((e) => e.by === ID.DAY1)!;
  await act("LONG", { type: "adminRemove", entity: "engagement", id: T.tableInternals.pubId(seat.id), field: "operator" });
  check("a refused client takes all 3 back", (await credits("DAY1")) === 22, await credits("DAY1"));
  delete process.env.RN_ADMIN_EMAILS;
  // Not now, then finished later: the trial runs already.
  await act("CAL", { type: "profile", setupLater: true, firstday: true });
  check("Not now: the unlock step comes all the same, and the trial waits for it", !(await trialOn("CAL")) && (await me("CAL")).firstday === "step" && (await me("CAL")).setupLater === true, await me("CAL").then((m) => [m.firstday, m.setupLater]));
  await T.billingVisit(TOK.CAL);
  check("nor does a visit start it", !(await trialOn("CAL")));
  const nn = (await firstdayStep(TOK.CAL))!;
  check("with nothing answered: three open roles, and nobody says they fit", nn.picks.length === 3 && !nn.skip && nn.plain === true && nn.trial, nn);
  await act("CAL", unlock(nn.picks[0].id));
  check("one opens for the same 3 credits, and a client can be added there", (await credits("CAL")) === 22 && (await firstdayStep(TOK.CAL))!.addClient === true);
  await done("CAL");
  check("the trial starts after it, and the first Home opens", (await trialOn("CAL")) && (await me("CAL")).firstday === "home");
  await finish("CAL");
  check("set-up finished later: the first Home still, nothing to pay again", (await me("CAL")).firstday === "home" && !(await me("CAL")).setupLater && (await firstdayStep(TOK.CAL))!.skip === true && (await credits("CAL")) === 22);
  const h = (await firstdayHome(TOK.CAL))!;
  check("with its five companies", !!h.lead?.name && h.more.length === 4, h);
  // Set up long ago, before the first day was there: it never begins.
  await T.tableInternals.mutate((s) => void delete s.profiles[ID.CAL].firstday);
  await finish("CAL");
  check("finished before: set-up saved again starts no first day", (await me("CAL")).firstday === undefined && !(await st()).profiles[ID.CAL].firstday);
  await finish("AWAY");
  check("Pro: the first Home at once", (await me("AWAY")).firstday === "home");
  // A closed tab.
  await finish("LONG");
  await T.tableInternals.mutate((s) => void (s.profiles[ID.LONG].firstday!.at = new Date(Date.now() - 25 * H).toISOString()));
  check("a step left for a day closes by itself", (await me("LONG")).firstday === undefined);
  await T.billingVisit(TOK.LONG);
  check("and the trial starts on the next visit", await trialOn("LONG"));
}

console.log("\n5. The first day only, and off");
{
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const at = Date.parse("2026-12-30T18:00:00Z");
  const p = { onboarded: true, firstday: { at: new Date(at).toISOString(), done: new Date(at).toISOString() } };
  check("that day: the first Home", firstdayOf(true, p, at + 5 * H, day) === "home");
  check("the next day: today's Home", firstdayOf(true, p, at + 7 * H, day) === undefined);
  const late = { onboarded: true, firstday: { at: "2026-12-30T23:30:00Z", done: "2026-12-30T23:40:00Z" } };
  check("finished at 23:40: a few hours past midnight", firstdayOf(true, late, Date.parse("2026-12-31T01:00:00Z"), day) === "home" && firstdayOf(true, late, Date.parse("2026-12-31T04:00:00Z"), day) === undefined);
  check("who finished set-up before it never meets it", firstdayOf(true, { onboarded: true }, at, day) === undefined);
  check("the step waits 24 hours", stepOpen({ at: new Date(at).toISOString() }, at + 23 * H) && !stepOpen({ at: new Date(at).toISOString() }, at + 24 * H));
  process.env.RN_FIRSTDAY = "";
  check("off: nothing on Me", (await me("NEW")).firstday === undefined && (await firstdayHome(TOK.NEW)) === null && (await firstdayStep(TOK.NEW)) === null);
  process.env.RN_FIRSTDAY = "owner";
  check("owner: a member who is not the owner's test member does not have it", (await me("CAL")).firstday === undefined);
  process.env.RN_ADMIN_EMAILS = "dana.loop@example.com";
  check("the owner's test member does", (await me("VERA")).firstday === "home");
  check("the owner, long set up, does not", (await T.buildView("tok-loop-dana-0001")).me!.firstday === undefined);
  delete process.env.RN_ADMIN_EMAILS;
  process.env.RN_FIRSTDAY = "";
  check("off: today's Home still reads", !!(await homeDay(TOK.NEW)));
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
