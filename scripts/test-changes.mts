/**
 * "Let Merlin record what I do" (lib/policy/steps.ts; owner, Dec 29, 2026), and that nothing on Home or in a member's table
 * announces a policy. In a browser: scripts/test-changes-web.mts.
 *
 *   npx tsx scripts/test-changes.mts      exits 1 on any failure
 *
 *  1. When recording starts: joined with 1.9 or later, from joining; everyone else on January 1, 2027 and not before, card or
 *     no card; the switch off stops both, always.
 *  2. The server says so member by member, across the day itself. What members saw or closed of the old cards stays as it was.
 *  3. Turning it off deletes, and nothing recorded before a member's start is kept.
 *  4. The words, and nothing left of the card.
 *
 * In process, on made-up people. No network, no email.
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-steps-"));
const at = (d: string) => Date.parse(d);
const M = (id: string, name: string) => ({ id, name, email: `${id}@merlin-people.co`, title: "Fractional CMO", token: `tok-${id}` });
let now = at("2026-12-29T20:00:00Z");
// The whole clock, `new Date()` too: the server reads it both ways.
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...a: unknown[]) {
    super(...((a.length ? a : [now]) as [number]));
  }
  static now() {
    return now;
  }
} as DateConstructor;
const J = (id: string, name: string, more: object = {}) => ({ ...M(id, name), at: "2026-11-01T10:00:00Z", proven: true, ...more });
writeFileSync(path.join(dir, "seed.json"), JSON.stringify({ builtAt: "2026-10-01T00:00:00Z", members: [M("m_admin", "Olive Owner"), M("m_ana", "Ana Ruiz")], companies: [], engagements: [], contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    companies: [], engagements: [], contacts: [], values: {}, unlocks: {}, verifications: {}, follows: {}, ledger: [], signals: [], referralPaid: [], reportLog: [], held: [], benchRates: [], notMine: {}, profiles: {}, seen: {},
    members: [J("m_bo", "Bo Lane"), J("m_cy", "Cy Park"), J("m_new", "Nia New"), J("m_eight", "Ed Eight"), J("m_off", "Ola Off"), J("m_shut", "Sam Shut"), J("m_made", "Pat Probe", { test: { plan: "free", by: "m_admin" } }), J("m_mark", "Max Mark")],
    testMarks: { m_mark: { at: "2026-12-01T00:00:00Z", by: "m_admin" } },
    closures: { m_shut: { at: "2026-12-20T00:00:00Z", by: "member" } },
    grow: { cap: {}, invites: [], pairs: [], noMail: [], noInvite: [], offer: {}, swept: {}, mapSeen: {}, agreed: { m_new: { v: "1.9", at: "2026-12-24T00:00:00Z", how: "join" }, m_eight: { v: "1.8", at: "2026-12-23T00:00:00Z", how: "join" } }, changes: { m_bo: { shown: { steps: "2026-12-24T09:00:00Z" }, closed: { steps: "2026-12-24T10:00:00Z", policy: "2026-12-29T10:00:00Z" } } } },
  }),
);
for (const k of Object.keys(process.env)) if (/^(RN_|DATABASE_URL|RESEND_)/.test(k)) delete process.env[k];
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ADMIN_EMAILS: "m_admin@merlin-people.co", RN_JOBS: "0", RN_PUBLIC_URL: "https://merlin.example.com" });
globalThis.fetch = (async () => {
  throw new Error("no network in this suite");
}) as typeof fetch;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got)?.slice(0, 700)}`}`);
};

try {
  const t = await import("../lib/table");
  const S = await import("../lib/policy/steps");
  const W = await import("../lib/policy/words");
  const st = () => t.loadState();
  const me = async (id: string) => (await t.buildView(`tok-${id}`)).me!.steps!;
  const seenOf = async (id: string) => (await st()).grow?.changes?.[id];
  const say = (id: string, a: object, asMember = false) => t.perform(`tok-${id}`, { type: "settings", ...a } as never, undefined, { asMember });

  console.log("\n1. When it starts");
  const START = at("2027-01-01T12:00:00Z");
  const far = at("2036-01-01T00:00:00Z");
  {
    const w = (more: object = {}) => ({ grow: { agreed: {}, ...more } }) as never;
    const joined = (v: string, how = "join") => w({ agreed: { x: { v, at: "2026-12-24T00:00:00Z", how } } });
    check("the day is January 1, 2027, and Privacy 1.12 starts on it, whichever day a later version does", S.STEPS_DAY === "2027-01-01" && (await import("../lib/policy/core")).POLICY_112.starts === S.STEPS_DAY);
    check("never shown a card: recorded from January 1, and not a moment before", [w(), {} as never].every((s0) => !S.recordsNow(s0, "x", START - 1) && S.recordsNow(s0, "x", START) && S.recordsNow(s0, "x", far)));
    check("...the same for who saw it, whenever they did", ["2026-12-24T00:00:00Z", "2026-12-31T23:00:00Z"].every((d) => { const s0 = w({ changes: { x: { shown: { steps: d } } } }); return !S.recordsNow(s0, "x", START - 1) && S.recordsNow(s0, "x", START); }));
    check("it is January 1 by then in every state of the US", ["America/New_York", "America/Los_Angeles", "Pacific/Honolulu"].every((timeZone) => new RealDate(START).toLocaleDateString("en-US", { timeZone }) === "1/1/2027"));
    check("joined with 1.9 or later: from joining, as now", ["1.9", "1.10", "1.11", "1.12", "1.13", "1.14", "1.15", "1.16", "1.17", "1.18"].every((v) => S.recordsNow(joined(v), "x", now)));
    check("joined with 1.8, or a yes to names alone: like everyone from before", [joined("1.8"), joined("1.9", "switch")].every((s0) => !S.recordsNow(s0, "x", START - 1) && S.recordsNow(s0, "x", START)));
    check("the switch off, before or after the day: never, whoever they are", ["2026-12-28T00:00:00Z", "2027-02-01T00:00:00Z"].every((d) => [{}, { agreed: { x: { v: "1.12", at: d, how: "join" } } }].every((m) => !S.recordsNow(w({ ...m, steps: { off: { x: d } } }), "x", far))));
  }

  console.log("\n2. Member by member");
  const kept = JSON.stringify((await st()).grow!.changes);
  check("before the day: on, with the day it starts", JSON.stringify(await me("m_ana")) === '{"on":true,"from":"2027-01-01"}' && JSON.stringify(await me("m_bo")) === '{"on":true,"from":"2027-01-01"}', await me("m_ana"));
  check("...and running for who joined with 1.9", (await me("m_new")).now === true);
  for (const id of ["m_admin", "m_ana", "m_bo", "m_new"]) {
    const v = (await t.buildView(`tok-${id}`)).me!;
    check(`no card, nothing new to answer: ${id}`, !("changes" in v));
  }
  const offSay = await say("m_eight", { steps: false });
  check("turned off before the day", offSay.message === W.STEPS_SWITCH.turnedOff && JSON.stringify(await me("m_eight")) === '{"on":false}', offSay);
  // A page left open since Home had the card still says it.
  for (const a of [{ changesShown: ["steps"] }, { changesClosed: ["policy"] }]) check("an old page's word about a card: taken quietly, nothing kept", (await say("m_cy", a)).message === "" && !(await seenOf("m_cy")));
  await t.perform("tok-m_mark", { type: "journeyMark", what: "start", warm: 3, changesShown: ["steps"] } as never);
  check("...with set-up's start mark too, which is still kept", !(await seenOf("m_mark")) && !!(await st()).profiles.m_mark?.journey?.start);
  now = START - 1;
  check("the moment before: nobody from before is recorded", !(await me("m_ana")).now && !(await me("m_bo")).now);
  now = START;
  check("the day itself: recorded, never having seen a card", (await me("m_ana")).now === true && (await me("m_cy")).now === true && (await me("m_bo")).now === true && !(await me("m_ana")).from);
  check("who turned it off is not, that day or years on", JSON.stringify(await me("m_eight")) === '{"on":false}' && !S.recordsNow(await st(), "m_eight", far));
  check("what members saw and closed of the old cards is as it was", JSON.stringify((await st()).grow!.changes) === kept, (await st()).grow!.changes);

  console.log("\n3. Off, and back on");
  await say("m_ana", { steps: false });
  check("off: at once", !(await me("m_ana")).now);
  now += 60_000;
  await say("m_ana", { steps: true });
  check("turned back on: from then, and nothing from before it", (await me("m_ana")).now === true && S.stepsKeptFrom(await st(), "m_ana") === now);
  const store = readFileSync(path.join(ROOT, "lib/steps/store.ts"), "utf8");
  check("a step is kept only when its own moment is after the member's start", store.includes("recordsNow(s, id, at) && at >= stepsKeptFrom(s, id)"));
  const { purgeGrow } = await import("../lib/growCore");
  await say("m_bo", { steps: false });
  const g = structuredClone((await st()).grow!);
  purgeGrow(g, "m_bo");
  check("a deleted account leaves nothing of it, the old cards' record too", JSON.stringify((await st()).grow!.changes).includes("m_bo") && !JSON.stringify([g.steps, g.changes]).includes("m_bo"));

  console.log("\n4. The words");
  check("the switch says the day, plainly", W.STEPS_SWITCH.from(S.startWords(S.STEPS_DAY)) === "Starts January 1." && !("soon" in W.STEPS_SWITCH));
  check("their day is the one on their own calendar", S.startWords("2027-01-08", false, "America/Los_Angeles") === "January 8" && S.startWords("2027-01-08", false, "Pacific/Honolulu") === "January 8" && S.startWords("2027-01-08", false, "Pacific/Auckland") === "January 9");
  const words = [...Object.values(W.STEPS_SWITCH), ...Object.values(W.YES_SETTING), ...Object.values(W.WF_ASK)].map((x) => (typeof x === "function" ? x("January 18") : x));
  check("no em dash, no \"we\", no tool words, no email promised", !words.some((x) => /\u2014|\bwe\b|\bour\b|\bAI\b|email/i.test(x)));
  const files = (d: string): string[] => readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${d}/${f.name}`) : /\.tsx?$/.test(f.name) ? [`${d}/${f.name}`] : []));
  const left = [...files("lib"), ...files("app")].filter((f) => /stepsNotice|StepsNotice|steps-notice|STEPS_START|stepsEmail|ChangesCard|SETTING_CHANGES|changesFor|markChanges|POLICY_CARD|STEPS_CARD|STEPS_NOTICE/.test(readFileSync(path.join(ROOT, f), "utf8")));
  check("nothing is left of the card, its email or its 14 days", !left.length && !existsSync(path.join(ROOT, "app/post/ChangesCard.tsx")), left);
} catch (e) {
  failed++;
  console.error(e);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
