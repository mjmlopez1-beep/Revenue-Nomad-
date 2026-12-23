/**
 * "Let Merlin record what I do" before anything is recorded (lib/policy/steps.ts, lib/stepsNotice.ts; owner, Dec 23, 2026).
 *
 *   npx tsx scripts/test-steps-notice.mts      exits 1 on any failure
 *
 *  1. When recording may start: joined with 1.9, from joining; everyone else never without the email, never sooner than 14
 *     full days after it, never before the one date; the switch off stops both.
 *  2. The email goes only when an admin sends it, once to each member, never to a test or team account, a closed one, one
 *     who turned it off or one who joined knowing. Refused may be tried again; no answer is never written to twice.
 *  3. It is not marketing: no place in the weekly limit, no unsubscribe.
 *  4. Its words, its day, and its links; the card and the switch.
 *  5. Nothing sends it but the admin route.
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
Date.now = () => now;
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
const says = (f: () => Promise<unknown>) => f().then(() => "ok", (e: Error) => e.message);

try {
  const t = await import("../lib/table");
  const S = await import("../lib/policy/steps");
  const N = await import("../lib/stepsNotice");
  const W = await import("../lib/policy/words");
  const st = () => t.loadState();
  const me = async (id: string) => (await t.buildView(`tok-${id}`)).me!.steps!;
  const ADMIN = "tok-m_admin";

  console.log("\n1. When it may start");
  {
    const w = (told?: object, more: object = {}) => ({ grow: { agreed: {}, steps: { ...(told ? { told: { x: told } } : {}), ...more } } }) as never;
    const far = at("2036-01-01T00:00:00Z");
    check("nobody emailed them: never", !S.recordsNow(w(), "x", far) && !S.recordsNow({} as never, "x", far));
    check("the email never went out (no ok): never", !S.recordsNow(w({ at: "2026-12-28T00:00:00Z", day: "2027-01-18" }), "x", far));
    const early = w({ at: "2026-12-28T20:00:00Z", day: "2027-01-18", ok: true });
    check("emailed in time: from the one date, not a moment before", !S.recordsNow(early, "x", at("2027-01-18T11:59:59Z")) && S.recordsNow(early, "x", at("2027-01-18T12:00:00Z")));
    let least = Infinity;
    for (let h = 0; h < 24 * 60; h++) {
      const sent = at("2026-12-24T00:00:00Z") + h * 3_600_000;
      const day = S.dayFor(sent);
      least = Math.min(least, at(`${day}T12:00:00Z`) - sent);
      if (day < S.STEPS_START) least = -1;
    }
    check("whenever the email goes, the day it names is 14 full days away or more, and never before the one date", least >= 14 * DAY, least / DAY);
    check("a day on file that is too soon doesn't count", !S.recordsNow(w({ at: "2027-02-01T00:00:00Z", day: "2027-02-02", ok: true }), "x", at("2027-02-10T00:00:00Z")));
    const s = await st();
    check("joined with 1.9: from joining. Joined with 1.8: like everyone from before", S.recordsNow(s, "m_new", now) && !S.recordsNow(s, "m_eight", far));
    check("the switch off: nothing, for someone who joined with 1.9 too", !S.recordsNow({ grow: { ...s.grow!, steps: { off: { m_new: "x" } } } }, "m_new", far));
  }

  console.log("\n2. Who gets it, and once");
  await t.perform("tok-m_off", { type: "settings", steps: false } as never);
  const look = await N.stepsNoticeLook(ADMIN);
  check("counts: 4 to email, 1 turned off, 1 joined knowing, nobody emailed yet", look.left === 4 && look.off === 1 && look.joined === 1 && look.sent === 0, look);
  check("looking sends and marks nothing", !(await st()).grow?.steps?.told);
  check("only an admin", (await says(() => N.stepsNoticeLook("tok-m_ana"))) === N.NOT_ADMIN_STEPS && (await says(() => N.stepsNoticeSend("tok-m_ana", 4))) === N.NOT_ADMIN_STEPS && (await says(() => N.stepsNoticeSend(null, 4))) === N.NOT_ADMIN_STEPS);
  check("email off on this server: nothing goes, nobody is marked", /isn't set up/.test(await says(() => N.stepsNoticeSend(ADMIN, 4))) && !(await st()).grow?.steps?.told);
  const mails: { to: string; subject: string; text: string; html: string; opts: Record<string, unknown> }[] = [];
  const answer: Record<string, string[]> = { "m_bo@merlin-people.co": ["refused"], "m_cy@merlin-people.co": ["error", "error"] };
  const send = async (to: string, subject: string, text: string, html: string, opts: object) => {
    mails.push({ to, subject, text, html, opts: opts as Record<string, unknown> });
    const o = answer[to]?.shift() ?? "sent";
    return { ok: o === "sent", outcome: o } as never;
  };
  check("a number that isn't what is left: nothing goes", /changed/.test(await says(() => N.stepsNoticeSend(ADMIN, 9, { send }))) && !mails.length);
  const [one, two] = await Promise.all([N.stepsNoticeSend(ADMIN, 4, { send }), says(() => N.stepsNoticeSend(ADMIN, 4, { send }))]);
  check("two taps at once: one sends, the other finds nobody left", one.sent === 2 && one.failed === 1 && one.unsure === 1 && /changed/.test(two), { one, two });
  const tos = mails.map((m) => m.to.split("@")[0]);
  check("to the four alone: no test, team, marked or closed account, none who turned it off or joined knowing", JSON.stringify([...new Set(tos)].sort()) === JSON.stringify(["m_ana", "m_bo", "m_cy", "m_eight"]), tos);
  const cy = mails.filter((m) => m.to.startsWith("m_cy"));
  check("no answer: asked once more under the same name, so it can't arrive twice", cy.length === 2 && !!cy[0].opts.onceKey && cy[0].opts.onceKey === cy[1].opts.onceKey);
  let s = await st();
  const told = s.grow!.steps!.told!;
  check("kept for each: when, the day named, and that it went", told.m_ana.ok === true && told.m_ana.day === "2027-01-18" && !!told.m_eight.ok && !told.m_cy.ok && !told.m_bo, told);
  now += DAY;
  const l2 = await N.stepsNoticeLook(ADMIN);
  check("the next day: only the refused one is left", l2.left === 1 && l2.sent === 2 && l2.unsure === 1, l2);
  mails.length = 0;
  await N.stepsNoticeSend(ADMIN, 1, { send });
  check("tried again, it goes to that one alone", mails.length === 1 && mails[0].to.startsWith("m_bo"));
  check("nobody is left, and sending to nobody sends nothing", (await N.stepsNoticeLook(ADMIN)).left === 0 && (await N.stepsNoticeSend(ADMIN, 0, { send })).sent === 0 && mails.length === 1);
  check("the one with no answer is never recorded by it", !S.recordsNow(await st(), "m_cy", at("2030-01-01T00:00:00Z")));

  console.log("\n3. Not marketing");
  s = await st();
  check("it takes no place in the weekly email limit", Object.keys(s.grow!.cap).length === 0, s.grow!.cap);
  check("no unsubscribe link or header", mails.every((m) => !m.opts.unsubscribeUrl && !/unsubscribe/i.test(m.html + m.text)));

  console.log("\n4. The words, the card and the switch");
  const m = mails[0];
  check("the subject says the day and the fact", m.subject === "From January 18, Merlin records the steps you take", m.subject);
  for (const [k, v] of [["html", m.html], ["text", m.text]] as const) {
    check(`${k}: the button opens the switch, and the policy part is linked`, v.replace(/&amp;/g, "&").includes("https://merlin.example.com/?p=settings&sec=priv") && v.includes("https://merlin.example.com/privacy#steps"));
    check(`${k}: what is never recorded, that it can be turned off now, and what then happens`, ["Your contacts", "Your notes and messages", "What you search for", "Which companies are in your pipeline", "You can turn it off now, or any time. Merlin then deletes what it recorded."].every((x) => v.includes(x)));
  }
  check("sent late, it names a later day", N.stepsEmail({ day: S.dayFor(at("2027-01-20T09:00:00Z")), base: "https://x.co" }).subject === "From February 3, Merlin records the steps you take");
  const words = [m.subject, m.text, ...Object.values(W.STEPS_SWITCH), ...Object.values(W.STEPS_CARD)].map((x) => (typeof x === "function" ? x("January 18") : x));
  check("no em dash, no \"we\", no tool words", !words.some((x) => /\u2014|\bwe\b|\bour\b|\bAI\b/i.test(x)));
  check("the card's line is 12 words or fewer", W.STEPS_CARD.line("January 18").split(" ").length <= 12);
  const ana = await me("m_ana");
  check("emailed: the card on Home, the switch on, and the day", ana.card === true && ana.on && ana.from === "2027-01-18" && !ana.now, ana);
  check("not emailed: no card, and no day", JSON.stringify(await me("m_mark")) === '{"on":true}' && JSON.stringify(await me("m_cy")) === '{"on":true}');
  await t.perform("tok-m_ana", { type: "settings", stepsSeen: true } as never);
  check("closed: the card is gone, the switch stays on", !(await me("m_ana")).card && (await me("m_ana")).on);
  const offSay = await t.perform("tok-m_eight", { type: "settings", steps: false } as never);
  check("Turn off: off at once, the card gone, and said so", offSay.message === W.STEPS_SWITCH.turnedOff && JSON.stringify(await me("m_eight")) === '{"on":false}', offSay);
  now = at("2027-02-01T00:00:00Z");
  check("their day came: recording for one who left it on, not for one who turned it off", (await me("m_ana")).now === true && !(await me("m_eight")).now);
  await t.perform("tok-m_eight", { type: "settings", steps: true } as never);
  check("turned back on: from then", (await me("m_eight")).now === true);
  await t.tableInternals.mutate((x) => (x.grow!.steps!.off = { ...x.grow!.steps!.off, m_ana: "x" }));
  const { purgeGrow } = await import("../lib/growCore");
  const g = structuredClone((await st()).grow!);
  purgeGrow(g, "m_ana");
  check("a deleted account leaves nothing of it", !JSON.stringify(g.steps).includes("m_ana"));

  console.log("\n5. Nothing else sends it");
  const files = (d: string): string[] => readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${d}/${f.name}`) : /\.tsx?$/.test(f.name) ? [`${d}/${f.name}`] : []));
  const users = [...files("lib"), ...files("app")].filter((f) => f !== "lib/stepsNotice.ts" && /stepsNoticeSend|stepsEmail\(/.test(readFileSync(path.join(ROOT, f), "utf8")));
  check("the admin route alone", JSON.stringify(users) === '["app/api/admin/steps-notice/route.ts"]', users);
  const { NextRequest } = await import("next/server");
  const R = await import("../app/api/admin/steps-notice/route");
  const call = (body: object, cookie: string) => R.POST(new NextRequest("https://merlin.example.com/api/admin/steps-notice", { method: "POST", body: JSON.stringify(body), headers: { cookie, "content-type": "application/json", origin: "https://merlin.example.com" } }), undefined as never);
  const codes = [];
  for (const [b, c] of [[{ op: "send", count: 0 }, "rn_table=tok-m_ana"], [{ op: "look" }, ""], [{ op: "send", count: 0 }, `rn_table=${ADMIN}; rn_as_member=1`], [{ op: "other" }, `rn_table=${ADMIN}`], [{ op: "look" }, `rn_table=${ADMIN}`]] as const) codes.push((await call(b, c)).status);
  check("a member, nobody, and an admin seeing Merlin as a member are refused; an admin looks", JSON.stringify(codes) === "[403,403,403,400,200]", codes);
} catch (e) {
  failed++;
  console.error(e);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
