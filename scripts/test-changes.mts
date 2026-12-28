/**
 * What is new in the privacy settings, and "Let Merlin record what I do" (lib/policy/changes.ts, lib/policy/steps.ts,
 * app/post/ChangesCard.tsx; owner, Dec 23, 2026). The card in a browser: scripts/test-changes-web.mts.
 *
 *   npx tsx scripts/test-changes.mts      exits 1 on any failure
 *
 *  1. When recording may start: joined with 1.9, from joining; everyone else 14 full days after the card was on their
 *     screen, never without it; the switch off stops both.
 *  2. Asking for a page marks nothing. The first mark counts, on whichever device; an admin looking as a member marks
 *     nothing; closing is for good.
 *  3. The list is general: one card for every change not closed, newest first, none for who joined with it.
 *  4. The words, and nothing of the email left.
 *
 * In process, on made-up people. No network, no email.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-steps-"));
const DAY = 86_400_000;
const at = (d: string) => Date.parse(d);
const M = (id: string, name: string) => ({ id, name, email: `${id}@merlin-people.co`, title: "Fractional CMO", token: `tok-${id}` });
let now = at("2026-12-28T20:00:00Z");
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
    grow: { cap: {}, invites: [], pairs: [], noMail: [], noInvite: [], offer: {}, swept: {}, mapSeen: {}, agreed: { m_new: { v: "1.9", at: "2026-12-24T00:00:00Z", how: "join" }, m_eight: { v: "1.8", at: "2026-12-23T00:00:00Z", how: "join" } } },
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
  const C = await import("../lib/policy/changes");
  const W = await import("../lib/policy/words");
  const st = () => t.loadState();
  const me = async (id: string) => (await t.buildView(`tok-${id}`)).me!.steps!;
  const card = async (id: string, asMember = false) => ((await t.buildView(`tok-${id}`, { asMember })).me!.changes ?? []).map((x) => x.id).join();
  /** The steps card alone: the policy's line goes with it on the page and has its own checks. */
  const stepsCard = async (id: string) => (await card(id)).split(",").filter((x) => x === "steps").join();
  const seenOf = async (id: string) => (await st()).grow?.changes?.[id];
  const say = (id: string, a: object, asMember = false) => t.perform(`tok-${id}`, { type: "settings", ...a } as never, undefined, { asMember });

  console.log("\n1. When it may start");
  {
    const w = (shown?: string, more: object = {}) => ({ grow: { agreed: {}, ...(shown ? { changes: { x: { shown: { steps: shown } } } } : {}), ...more } }) as never;
    const far = at("2036-01-01T00:00:00Z");
    check("never shown the card: never", !S.recordsNow(w(), "x", far) && !S.recordsNow({} as never, "x", far) && !S.recordsNow({ grow: { changes: { x: { closed: { steps: "2026-12-28T00:00:00Z" } } } } } as never, "x", far));
    let least = Infinity;
    let most = 0;
    for (let h = 0; h < 24 * 60; h++) {
      const shown = at("2026-12-24T00:00:00Z") + h * 3_600_000;
      const s0 = w(new Date(shown).toISOString());
      if (S.recordsNow(s0, "x", shown + 14 * DAY - 1)) least = -1;
      const first = at(`${S.dayFor(shown)}T12:00:00Z`);
      if (S.recordsNow(s0, "x", first - 1) || !S.recordsNow(s0, "x", first)) least = -1;
      least = Math.min(least, first - shown);
      most = Math.max(most, first - shown);
    }
    check("whenever the card shows, it starts 14 full days later or more, and never past the 15th", least >= 14 * DAY && most <= 15 * DAY, { least: least / DAY, most: most / DAY });
    const s = await st();
    check("joined with 1.9: from joining. Joined with 1.8: like everyone from before", S.recordsNow(s, "m_new", now) && !S.recordsNow(s, "m_eight", far));
    check("the switch off: nothing, for someone who joined with 1.9 too", !S.recordsNow({ grow: { ...s.grow!, steps: { off: { m_new: "x" } } } }, "m_new", far));
    check("the switch off before their day: never recorded", !S.recordsNow(w("2026-12-28T00:00:00Z", { steps: { off: { x: "2026-12-30T00:00:00Z" } } }), "x", far));
  }

  console.log("\n2. The card, once");
  check("a card for everyone from before, and the steps one never for who joined with 1.9", (await card("m_ana")) === "policy,steps" && (await card("m_eight")) === "policy,steps" && (await card("m_new")) === "policy");
  {
    const g = (v: string | null, closed = false) => ({ grow: { agreed: v ? { x: { v, at: "2026-12-28T00:00:00Z", how: "join" } } : {}, changes: closed ? { x: { closed: { policy: "2026-12-28T10:00:00Z" } } } : {} } }) as never;
    const of = (v: string | null, closed?: boolean) => C.changesFor(g(v, closed), "x", now).map((x) => x.id).join();
    check("the policy is updated: told once to everyone who joined before 1.11, and nobody else", of("1.9") === "policy" && of("1.10") === "policy" && of("1.11") === "" && of(null) === "policy,steps" && of(null, true) === "steps" && of("1.10", true) === "", [of("1.9"), of("1.10"), of("1.11"), of(null)]);
    await say("m_new", { changesClosed: ["policy"] });
    check("closed by the member: gone for good, and what they agreed to is as it was", (await card("m_new")) === "" && (await st()).grow!.agreed!.m_new.v === "1.9");
    check("its words fit the card, and ask for nothing", W.POLICY_CARD.head === "The privacy policy is updated." && [W.POLICY_CARD.line("December 31"), W.POLICY_CARD.lineNow].every((x) => x.split(" ").length <= 12 && /Nothing to agree to/.test(x)) && W.POLICY_CARD.line("December 31") === "The new one starts December 31. Nothing to agree to.");
  }
  for (let i = 0; i < 3; i++) await t.buildView("tok-m_ana");
  check("asking for the page marks nothing: someone who never reaches Home is never recorded", !(await seenOf("m_ana")) && JSON.stringify(await me("m_ana")) === '{"on":true}');
  await say("m_admin", { changesShown: ["steps"] }, true);
  await say("m_admin", { changesClosed: ["steps"] }, true);
  check("an admin looking as a member marks nothing, and still has their own card", !(await seenOf("m_admin")) && (await card("m_admin")) === "policy,steps");
  await say("m_admin", { changesShown: ["steps"] });
  check("the same admin as themselves is marked", !!(await seenOf("m_admin"))?.shown?.steps);
  await say("m_cy", { changesShown: ["steps"] }, true);
  check("a member who isn't an admin is marked, whatever their browser says", !!(await seenOf("m_cy"))?.shown?.steps);
  await say("m_ana", { changesShown: ["steps"] });
  const first = (await seenOf("m_ana"))!.shown!.steps;
  check("shown: their own day is in Settings, and the card stays until they answer it", (await me("m_ana")).from === S.dayFor(now) && (await stepsCard("m_ana")) === "steps", await me("m_ana"));
  now += 3 * DAY;
  await say("m_ana", { changesShown: ["steps"] });
  check("a second device doesn't move the day", (await seenOf("m_ana"))!.shown!.steps === first);
  await say("m_ana", { changesClosed: ["steps"] });
  const closed = (await seenOf("m_ana"))!.closed!.steps;
  now += DAY;
  await say("m_ana", { changesClosed: ["steps"] });
  await say("m_ana", { changesShown: ["steps"] });
  check("closed on one device: gone on every one, for good, and nothing after it counts", (await stepsCard("m_ana")) === "" && (await seenOf("m_ana"))!.closed!.steps === closed && (await seenOf("m_ana"))!.shown!.steps === first && (await me("m_ana")).on);
  await say("m_bo", { changesClosed: ["steps"] });
  check("closed before the page could say it showed: that is when it showed", !!(await seenOf("m_bo"))?.shown?.steps && (await me("m_bo")).from === S.dayFor(now));
  await t.perform("tok-m_mark", { type: "journeyMark", what: "start", warm: 3, changesShown: ["other"] } as never);
  check("set-up's start mark with something not on their card: nothing kept about a card", !(await seenOf("m_mark")));
  await t.perform("tok-m_mark", { type: "journeyMark", what: "start", warm: 3, changesShown: ["steps"] } as never);
  check("set-up's start mark takes the card's with it, in one save, though its own is already kept", (await seenOf("m_mark"))?.shown?.steps === new Date(now).toISOString() && (await stepsCard("m_mark")) === "steps", await seenOf("m_mark"));
  for (const bad of [["other"], "steps", [1], { steps: 1 }]) await say("m_mark", { changesShown: bad });
  await say("m_new", { changesShown: ["steps"] });
  check("anything not on their card is not kept", JSON.stringify(Object.keys((await seenOf("m_mark"))!.shown!)) === '["steps"]' && !(await seenOf("m_new"))?.shown?.steps);
  const offSay = await say("m_eight", { steps: false });
  check("turned off in Settings first: no card, and never recorded", offSay.message === W.STEPS_SWITCH.turnedOff && (await stepsCard("m_eight")) === "" && JSON.stringify(await me("m_eight")) === '{"on":false}', offSay);
  await say("m_eight", { steps: true });
  check("turned back on with no card seen: the card comes, and nothing is recorded before it", (await stepsCard("m_eight")) === "steps" && JSON.stringify(await me("m_eight")) === '{"on":true}');
  now = at("2027-03-01T00:00:00Z");
  check("their day came: recording for who was shown it, not for who wasn't", (await me("m_ana")).now === true && (await me("m_bo")).now === true && !(await me("m_eight")).now);
  await say("m_ana", { steps: false });
  check("off: at once", !(await me("m_ana")).now);
  await say("m_ana", { steps: true });
  check("turned back on: from then", (await me("m_ana")).now === true);
  const { purgeGrow } = await import("../lib/growCore");
  await say("m_ana", { steps: false });
  const g = structuredClone((await st()).grow!);
  purgeGrow(g, "m_ana");
  check("a deleted account leaves nothing of it", JSON.stringify((await st()).grow).includes("m_ana") && !JSON.stringify([g.steps, g.changes]).includes("m_ana"));

  console.log("\n3. The next change");
  {
    const one = C.SETTING_CHANGES[0];
    const list = [one, { ...one, id: "next" as never, day: "2027-02-10", version: "2.0", line: "New: something else." }];
    const s0 = { grow: { agreed: { nia: { v: "1.9", at: "2027-01-01T00:00:00Z", how: "join" }, zed: { v: "2.0", at: "2027-02-11T00:00:00Z", how: "join" } }, changes: { ana: { closed: { steps: "2027-01-02T00:00:00Z" } } } } } as never;
    const of = (id: string, day = "2027-02-12") => C.changesFor(s0, id, at(`${day}T00:00:00Z`), list).map((x) => x.id).join();
    check("one card holds everything not closed, newest first; closed ones stay closed; who joined with it has none", of("bo") === "next,steps" && of("ana") === "next" && of("nia") === "next" && of("zed") === "", [of("bo"), of("ana"), of("nia"), of("zed")]);
    check("no card before the change's own day", of("ana", "2027-02-09") === "");
    C.markChanges(s0, "bo", ["next"], true, at("2027-02-12T00:00:00Z"), list);
    check("closing takes only what the card showed", of("bo") === "steps");
    check("each entry: its own id, a real day, a policy version, a line of 12 words or fewer, a switch that is in Settings", new Set(C.SETTING_CHANGES.map((c) => c.id)).size === C.SETTING_CHANGES.length && C.SETTING_CHANGES.every((c) => !!Date.parse(c.day) && /^\d+\.\d+$/.test(c.version) && c.line.split(" ").length <= 12 && c.line.startsWith("New: ") && readFileSync(path.join(ROOT, "app/post/settings/SettingsPage.tsx"), "utf8").includes(`id="${c.row}"`)));
    check("the recording change is the version that says it", one.version === S.STEPS_SINCE);
  }

  console.log("\n4. The words");
  check("the card for more than one change", W.CHANGES_CARD.tab === "Privacy" && W.CHANGES_CARD.head === "Your privacy settings are updated." && W.CHANGES_CARD.see === "See settings" && W.CHANGES_CARD.later === "Not now" && C.SETTING_CHANGES[0].line === "New: choose if Merlin records the steps you take.");
  check("the steps card: what starts, their own day, and that it can go off", W.STEPS_CARD.head === "Merlin will start recording the steps you take." && W.STEPS_CARD.line("January 8") === "Starts January 8. Turn it off any time." && W.STEPS_CARD.headNow === "Merlin records the steps you take.");
  check("their day is the one on their own calendar", S.startWords("2027-01-08", false, "America/Los_Angeles") === "January 8" && S.startWords("2027-01-08", false, "Pacific/Honolulu") === "January 8" && S.startWords("2027-01-08", false, "Pacific/Auckland") === "January 9");
  const words = [...Object.values(W.STEPS_SWITCH), ...Object.values(W.CHANGES_CARD), ...Object.values(W.STEPS_CARD), ...Object.values(W.POLICY_CARD), ...Object.values(W.YES_SETTING), ...Object.values(W.WF_ASK), ...C.SETTING_CHANGES.map((c) => c.line)].map((x) => (typeof x === "function" ? x("January 18") : x));
  check("no em dash, no \"we\", no tool words, no email promised", !words.some((x) => /\u2014|\bwe\b|\bour\b|\bAI\b|email/i.test(x)));
  const files = (d: string): string[] => readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${d}/${f.name}`) : /\.tsx?$/.test(f.name) ? [`${d}/${f.name}`] : []));
  const left = [...files("lib"), ...files("app")].filter((f) => /stepsNotice|StepsNotice|steps-notice|STEPS_START|stepsEmail/.test(readFileSync(path.join(ROOT, f), "utf8")));
  check("nothing is left of the email, its Send card or the fixed date", !left.length, left);
} catch (e) {
  failed++;
  console.error(e);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
