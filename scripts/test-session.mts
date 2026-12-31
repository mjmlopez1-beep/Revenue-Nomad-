/**
 * The guided first session (RN_SESSION, lib/session.ts; owner, Dec 30, 2026): who gets it, what ticks a stop, what "Later" does, what its
 * pages say, and that Free sees no locked name. In process, on the made-up world of scripts/sessionWorld.mts.
 *
 *   npx tsx scripts/test-session.mts      exits 1 on any failure
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ID, TOK, WORLD_UNSET, worldEnv, type Who } from "./homeLoopWorld.mts";
import { FIVE, writeSession } from "./sessionWorld.mts";

let failures = 0;
let passes = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `  (${JSON.stringify(detail)?.slice(0, 700)})`}`);
};
const dir = mkdtempSync(path.join(tmpdir(), "rn-session-"));
writeSession(dir);
Object.assign(process.env, worldEnv(dir), { RN_FIRSTDAY: "1", RN_SESSION: "1" });
for (const k of [...WORLD_UNSET, "RN_FIRST_REPLY", "RN_SETUP3", "RN_HOME3", "RN_GOOGLE_VERIFIED", "GOOGLE_CLIENT_ID", "SLACK_CLIENT_ID"]) delete process.env[k];

const S = await import("../lib/session");
const T = await import("../lib/table");
const { sessionView, sessionPeople, sessionLead } = await import("../lib/sessionPage");
const { firstdayStep } = await import("../lib/firstdayPage");
const act = async (k: Who, a: Record<string, unknown>): Promise<string> => {
  try {
    return (await T.perform(TOK[k], a as never)).message;
  } catch (e) {
    return `refused: ${(e as Error).message}`;
  }
};
const me = async (k: Who) => (await T.buildView(TOK[k])).me!;
const stops = async (k: Who) => (await me(k)).session?.stops.map((t) => `${t.k}:${t.s}`).join() ?? null;
const setUp = async (k: Who) => {
  const name = (await me(k)).name;
  await act(k, { type: "add", company: "Harborline Data", newEngagement: true, engagementFields: { operator: name, function: "Sales", role: "Fractional CRO", status: "Active", start: "2026-02" }, operatorMemberId: "me" });
  await act(k, { type: "profile", function: "Sales", icp: { industries: ["SaaS"], employees: ["11–50", "51–200"], countries: ["United States"], businessModel: ["B2B"] }, setupLater: false, firstday: true });
  const p = (await firstdayStep(TOK[k]))?.picks[0];
  if (p) await act(k, { type: "unlock", entity: "company", id: p.id, field: "identity", setup: "firstday" });
  await act(k, { type: "firstday", op: "done" });
};

console.log("\n1. The rules");
{
  const x = { at: "2026-12-30T10:00:00.000Z" };
  const now = Date.parse("2026-12-30T10:10:00.000Z");
  const of = (s: object, did: object, o: object = {}) => S.sessionOf({ ...x, ...s } as never, did, { nowMs: now, ...o });
  check("five stops, the company behind them, the note next", of({}, {}).next === "note" && of({}, {}).stops.length === 5 && of({}, {}).stops[0].s === "done");
  check("a stop done elsewhere is ticked, also after Later", of({ later: ["alerts"] }, { slack: "on" }).stops.find((t) => t.k === "alerts")!.s === "done");
  check("Later on all of them leaves nothing next", of({ later: ["note", "people", "alerts", "invite"] }, {}).next === null);
  check("asked LinkedIn today: it waits, and is not next", of({ later: ["note"] }, {}, { asked: "2026-12-30T09:00:00.000Z" }).next === "alerts");
  check("a day on: asked for, after Later too", of({ later: ["note", "people", "alerts", "invite"] }, {}, { asked: "2026-12-29T09:00:00.000Z" }).next === "people");
  check("a company in the pipeline is not a note: only sent, or copied, ticks it", of({}, { pipeline: true }).next === "note" && of({}, { note: true }).next === "people" && of({ copied: true }, {}).next === "people");
  const next = Date.parse("2026-12-31T15:00:00.000Z");
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const back = (s: object, at = next) => S.backOf(of({ laterAt: { people: x.at, invite: x.at }, later: ["people", "invite"], done: x.at, ...s }, { note: true, slack: "on" }).stops, { ...x, laterAt: { people: x.at, invite: x.at }, ...s } as never, at, day);
  check("a stop put off: not back the same day, back the next, one at a time", back({}, now) === null && back({}) === "people" && back({ never: ["people"] }) === "invite" && back({ never: ["people", "invite"] }) === null);
  check("no note to offer: four stops", of({ noNote: true }, {}).stops.length === 4);
  check("minutes: only of one sitting", S.sittingMinutes({ at: x.at, done: "2026-12-30T10:06:10.000Z" }) === 6 && S.sittingMinutes({ at: x.at, done: "2026-12-30T11:06:00.000Z" }) === null && S.sittingMinutes({ at: x.at }) === null);
  check("a made-up address opens nothing", S.screenOf("people") === "people" && S.screenOf("evil") === null && S.screenOf(null) === null);
  check("the way back carries one plain word", S.sessionBack("people", "google", "denied") === "/?session=people&google=denied" && S.sessionBack("alerts", "slack", "//evil.example") === "/?session=alerts&slack=failed");
  const on = (v: string | undefined, who: { owner: boolean; ownersTest: boolean }) => ((process.env.RN_SESSION = v ?? ""), S.sessionOn(who));
  const plain = { owner: false, ownersTest: false }, test = { owner: false, ownersTest: true }, owner = { owner: true, ownersTest: false };
  check("off, the owner's test members, everyone new; never the owner", !on("", test) && on("owner", test) && !on("owner", plain) && on("1", plain) && !on("1", owner) && !on("owner", owner));
  process.env.RN_SESSION = "1";
}

console.log("\n2. A new member in the trial");
{
  check("before set-up is done: none", (await stops("NEW")) === null);
  await setUp("NEW");
  check("it starts as set-up ends", (await stops("NEW")) === "company:done,note:open,people:open,alerts:open,invite:open", await stops("NEW"));
  const v = (await sessionView(TOK.NEW))!;
  check("five companies by name, the first with its note", v.five.length === 5 && v.five.every((c) => c.name) && !!v.lead?.note, v.five.map((c) => c.name));
  check("nobody is said to be known, a fractional who worked there is", v.people.known.n === 0 && v.people.past?.at === "five" && v.people.past.rows.some((r) => r.who === "Theo Lindmade" && r.co.name === "Larkfield Energy"), v.people.past);
  check("no Google and no Slack here: neither is offered", v.people.google === "off" && !v.slack.can && v.slack.state === "ask");
  const top = await sessionLead(TOK.NEW);
  check("Slack's first alert is about the company on their screen", top?.name === v.lead?.name && !top?.why?.startsWith(top.name!), top);
  await act("NEW", { type: "session", op: "later", stop: "people" });
  await act("NEW", { type: "session", op: "later", stop: "people" });
  check("Later is kept, once", (await stops("NEW"))!.includes("people:later") && (await T.loadState()).profiles[ID.NEW].session!.later!.length === 1);
  await act("NEW", { type: "session", op: "back", stop: "people" });
  check("and taken back", (await stops("NEW"))!.includes("people:open"));
  await act("NEW", { type: "session", op: "later", stop: "nonsense" });
  check("a stop that isn't one changes nothing", !(await T.loadState()).profiles[ID.NEW].session!.later?.length);
  await act("NEW", { type: "journeyMark", what: "slackEmail" });
  check("alerts by email tick the stop", (await stops("NEW"))!.includes("alerts:done"));
  await act("NEW", { type: "linkedinRequested" });
  check("asked LinkedIn: it waits", (await stops("NEW"))!.includes("people:wait"));
  await act("NEW", { type: "session", op: "done" });
  const s = (await me("NEW")).session!;
  check("done is kept, and the website is not asked for the same day", !!s.done && !s.site, s);
}

console.log("\n3. Free");
{
  await setUp("FREE");
  const v = (await sessionView(TOK.FREE))!;
  const hidden = FIVE.filter((n) => !v.five.some((c) => c.name === n));
  check("the locked ones go out by their industry", hidden.length === 4 && v.five.filter((c) => !c.name).every((c) => !!c.kind), v.five);
  check("no locked name anywhere in the answer", !hidden.some((n) => JSON.stringify(v).includes(n)));
  const again = JSON.stringify(await sessionPeople(TOK.FREE));
  check("nor in the part that is asked again", !hidden.some((n) => again.includes(n)));
  check("a fractional at a locked company is not told", !v.people.past?.rows.some((r) => !r.co.name || hidden.includes(r.co.name)), v.people.past);
}

console.log("\n4. Nobody else");
{
  check("a member from before it: no session, no answer", (await stops("LONG")) === null && (await sessionView(TOK.LONG)) === null && (await sessionPeople(TOK.LONG)) === null);
  await act("LONG", { type: "session", op: "done" });
  check("and nothing they send starts one", (await T.loadState()).profiles[ID.LONG]?.session === undefined);
  await act("LONG", { type: "profile", function: "Sales", setupLater: false });
  check("saving their profile doesn't either", (await T.loadState()).profiles[ID.LONG]?.session === undefined);
  await act("LONG", { type: "profile", function: "Sales", setupLater: false, firstday: true });
  check("nor does set-up saved again, whatever is sent with it", !(await T.loadState()).profiles[ID.LONG]?.session && !(await T.loadState()).profiles[ID.LONG]?.firstday);
  check("signed out: nothing", (await sessionView(null)) === null && (await sessionView("nonsense")) === null);
  process.env.RN_SESSION = "";
  check("switched off: gone for those who had it", (await stops("NEW")) === null && (await sessionView(TOK.NEW)) === null);
  await setUp("CAL");
  process.env.RN_SESSION = "1";
  check("set up while it was off: never", (await stops("CAL")) === null);
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
