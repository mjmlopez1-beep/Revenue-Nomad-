/**
 * Who a reply is put down to (owner's reviewers, Dec 25, 2026): Lena answers, and no page or email says Omar did.
 *
 *   npx tsx scripts/test-who-replied.mts
 *
 * The bell, the morning email, the Pipeline card, the company's page, Home and the way in, with RN_FIRST_REPLY off and on. And
 * once an introduction was made, nothing asks for it again. Every person and company is made up (scripts/firstReplyWorld.mts).
 */
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { WORLD_UNSET } from "./homeLoopWorld.mts";
import { FR_ID as ID, FR_TOK as TOK, OMAR, firstReplyEnv, oneDay, writeFirstReplyWorld } from "./firstReplyWorld.mts";
import type { PipelineEntry, PipelineView, Stage } from "../lib/pipeline";
import type { InboxItem } from "../lib/inbox";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};
const DAY = 86_400_000;
const dir = mkdtempSync(path.join(tmpdir(), "rn-who-replied-"));
const world = path.join(dir, "world");
mkdirSync(world);
await oneDay();
writeFirstReplyWorld(world);
Object.assign(process.env, firstReplyEnv(world));
for (const k of WORLD_UNSET) delete process.env[k];
delete process.env.RN_FIRST_REPLY;
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
const T = await import("../lib/table");
const PA = await import("../lib/pipelineActions");
const { homeDay } = await import("../lib/dayList");
const { companyRecords } = await import("../lib/company/records");
const { dealLines } = await import("../lib/inbox");
const { nextOf } = await import("../app/post/pipeline/model");
const { topOf } = await import("../app/post/ui3/company/pageModel");
const { noteSentTo } = await import("../lib/paths/wrote");
const { draftFollowUp } = await import("../lib/pipelineNote");
const { mutate } = T.tableInternals;

const CO = "c_lpquarryan";
const [LENA, OMARS] = ["lena@quarryanalytics.example", "omar@quarryanalytics.example"];
const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
type Mail = { received?: number; sent?: number; first?: string; last?: string; name?: string };
const at = (stage: Stage, o: { people?: Record<string, Mail>; inBy?: string | null; more?: number; to?: PipelineEntry["to"]; via?: string | null } = {}) =>
  mutate((s) => {
    const e = s.pipeline![ID.SEEN].entries.find((x) => x.id === "fre1")!;
    const c = s.network![ID.SEEN].gm!.companies[CO] as unknown as Record<string, unknown>;
    e.stage = stage;
    e.to = o.to ?? { ...OMAR };
    const back = ago(1);
    e.dates = { sent: ago(3), replied: back, ...(stage === "meeting" || stage === "proposal" ? { [stage]: ago(1) } : {}) };
    e.via = { sent: "note", replied: "gmail", [stage]: stage === "replied" ? "gmail" : "you" } as PipelineEntry["via"];
    if (o.via === null) delete e.via.replied;
    else if (o.via) e.via.replied = o.via as never;
    e.due = ago(0).slice(0, 10);
    e.lastOut = ago(3);
    c.inAt = back;
    c.outAt = c.outFirstAt = ago(3);
    if (o.inBy) c.inBy = o.inBy;
    else delete c.inBy;
    if (o.more) c.more = o.more;
    else delete c.more;
    const day = (d: number) => ago(d).slice(0, 10);
    const people = o.people ?? { [LENA]: { received: 1, first: day(1), last: day(1), name: "Lena Foxmade" }, [OMARS]: { sent: 1, first: day(3), last: day(3), name: "Omar Haddad" } };
    c.people = Object.entries(people).map(([key, p]) => ({ key, email: key, src: ["gmail"], ...p }));
    return "" as never;
  });
const day = (d: number) => ago(d).slice(0, 10);
async function says() {
  const v = (await PA.pipelineViewFor(TOK.SEEN)) as PipelineView;
  const e = v.entries.find((x) => x.id === "fre1")!;
  const today = day(0);
  const rec = (await companyRecords(TOK.SEEN, [e.company])).get(e.company)!;
  const h = (await homeDay(TOK.SEEN, "UTC", Date.now() + Math.floor(Math.random() * 1000)))!;
  const line = (kind: "reply" | "meeting") => dealLines({ items: [{ id: "x", at: "", kind, line: "", href: null, deal: e.id, read: false } as unknown as InboxItem], unread: 1 }, v).items[0]?.line ?? "";
  const mail = (await PA.dueFollowUpsFor(ID.SEEN)).find((x) => x.entryId === e.id);
  const due = v.due.find((x) => x.id === e.id);
  return {
    bell: line("reply"),
    bellMeeting: line("meeting"),
    mail: `${mail?.title} ${mail?.line}`,
    pipelineDue: `${due?.title} ${due?.who}`,
    card: nextOf(e, today).title,
    page: topOf({ name: e.name, locked: false, record: rec, deal: e, daysSince: () => 1 }).head,
    step: rec.nextStep.label,
    home: h.follow.filter((f) => f.entry === e.id).map((f) => `${f.title} ${f.button}`).join(" | "),
  };
}
const omar = (w: Record<string, string>) => Object.entries(w).filter(([, v]) => /Omar/.test(v));

for (const flag of [false, true]) {
  if (flag) process.env.RN_FIRST_REPLY = "1";
  console.log(`\nLena answered the note to Omar (your first reply ${flag ? "on" : "off"})`);
  await at("replied");
  let w = await says();
  check("the bell names nobody", w.bell === "They wrote back at Quarry Analytics", w.bell);
  check("the morning email names nobody", w.mail.startsWith("Book a meeting at Quarry Analytics They replied"), w.mail);
  check("the Pipeline card and its due list name nobody", w.card === "Book a meeting when you write back" && !/Omar/.test(w.pipelineDue), [w.card, w.pipelineDue]);
  check("the company's page says someone there wrote back", w.page === "Someone at Quarry Analytics wrote back yesterday." && w.step === "Write back", [w.page, w.step]);
  check("Home says the same", /^Someone at Quarry Analytics wrote back Write back/.test(w.home), w.home);
  const s = await T.loadState();
  check("a way in still knows Omar was written to, and doesn't say they talk", ((x) => !!x && !x.back)(noteSentTo(s, ID.SEEN, { name: OMAR.name }, CO)), noteSentTo(s, ID.SEEN, { name: OMAR.name }, CO));
  for (const stage of ["meeting", "proposal"] as const) {
    await at(stage);
    w = await says();
    check(`at ${stage} nobody is named either, anywhere`, !omar(w).length, omar(w));
    check(`...and the page says so: ${stage}`, w.page === (stage === "meeting" ? "You are meeting Quarry Analytics." : "Your proposal is with Quarry Analytics."), w.page);
  }
}
delete process.env.RN_FIRST_REPLY;

console.log("\nWhose reply it is");
const named = async (name: string, want: boolean, o: Parameters<typeof at>[1]) => {
  await at("replied", o);
  const w = await says();
  const said = want ? /Omar/.test(w.bell) && /Omar/.test(w.page) && /Omar/.test(w.card) : !omar(w).length;
  check(name, said, w);
};
const O = (m: Mail) => ({ [OMARS]: { name: "Omar Haddad", ...m } });
const L = (m: Mail) => ({ [LENA]: { name: "Lena Foxmade", ...m } });
await named("Omar answers: Omar is named", true, { people: O({ sent: 1, received: 1, first: day(3), last: day(1) }) });
await named("Omar answers as \"Omar H.\": Omar is named", true, { people: { [OMARS]: { name: "Omar H.", sent: 1, received: 1, first: day(3), last: day(1) } } });
await named("Omar wrote once long ago and Lena wrote now: nobody is named", false, { people: { ...O({ sent: 1, received: 1, first: day(40), last: day(3) }), ...L({ received: 1, first: day(1), last: day(1) }) } });
await named("both can have written that day: nobody is named", false, { people: { ...O({ sent: 1, received: 1, first: day(3), last: day(1) }), ...L({ received: 1, first: day(1), last: day(1) }) } });
await named("both, and Merlin knows it was Omar: Omar is named", true, { inBy: OMARS, people: { ...O({ sent: 1, received: 1, first: day(3), last: day(1) }), ...L({ received: 1, first: day(1), last: day(1) }) } });
await named("more people than Merlin keeps: nobody is named", false, { more: 2, people: O({ sent: 1, received: 1, first: day(3), last: day(1) }) });
await named("the member says so: Omar is named", true, { via: "you" });
await named("Google was disconnected since: nobody is named", false, { via: null });
await at("replied", { to: { role: "CEO" } });
let r = await says();
check("only a role on the deal, and someone else answered: not \"the CEO\"", !/CEO/.test(JSON.stringify(r)), r);
await at("replied", { to: { role: "CEO" }, people: { [OMARS]: { sent: 1, received: 1, first: day(3), last: day(1) } } });
r = await says();
check("only a role, and the one written to answered: the CEO", r.card === "Book a meeting with the CEO when you write back", r);
await at("sent");
r = await says();
check("back at Sent, the follow-up is to Omar", /Omar/.test(r.mail) && /Omar/.test(r.card), r);

console.log("\nThe introduction was made");
{
  const v = (await PA.pipelineViewFor(TOK.MADE)) as PipelineView;
  const e = v.entries.find((x) => x.id === "frm1")!;
  const base = { to: null, company: e.name ?? "the company", stage: e.stage, channel: e.channel, days: 5, follow: e.follow, me: { first: "Harper", name: "Harper Firstmade", fn: "Sales" }, nudge: true };
  const n = draftFollowUp({ ...base, intro: e.intro } as Parameters<typeof draftFollowUp>[0]);
  check("Follow up never asks for that introduction again", e.channel === "intro" && !!e.intro?.yes && !/introduction|my ask|my note/i.test(n.body) && n.body.length > 60, n);
  check("...it is a first note that says who introduced them", /^Dana (Whitmade )?suggested I reach out/m.test(n.body), n.body);
  const later = draftFollowUp({ ...base, follow: 1, intro: { ...e.intro, yes: undefined } } as Parameters<typeof draftFollowUp>[0]);
  check("...nor does a later follow-up on that deal", !/introduction|my ask/i.test(later.body) && /my note/.test(later.body), later.body);
  const open = draftFollowUp({ ...base, intro: { ...e.intro, status: "asked", yes: undefined } } as Parameters<typeof draftFollowUp>[0]);
  check("...while it is not answered, the nudge still asks", /making the introduction/.test(open.body), open.body);
}

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
