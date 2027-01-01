/**
 * What the privacy page promises about admins (lib/adminPromise.ts): until a member is told (lib/policy/steps.ts), usage as totals only, and never a member's network,
 * pipeline, notes or Money. So nothing an admin sees beside a member's name may come from those before their day:
 *  - named steps come with the wording, member by member, and go when they turn it off;
 *  - every named place (a member's page, who needs a look, the members list, the invite list, who brings people in) reads
 *    the same with and without every member's pipeline, network, notes and Money, so nothing in it can come from them;
 *  - no named line uses a deal's words;
 *  - a test account made in Admin, the team's own and one that can't receive mail keep their steps; a mark by hand alone
 *    doesn't open a member's;
 *  - the totals over everyone still count deals;
 *  - the download leaves with no trace of a member's deals, in a profile either.
 * In process, on a made-up seed. Every person here is made up.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-admin-promise-"));
const DAY = 86_400_000;
const t0 = Date.now();
const ago = (d: number) => new Date(t0 - d * DAY).toISOString();
const M = (id: string, name: string, email = `${id}@example.com`) => ({ id, name, email, title: "Fractional CMO", token: `tok-${id}` });
const J = (id: string, name: string, d: number, extra: Record<string, unknown> = {}) => ({ ...M(id, name), at: ago(d), ...extra });

const seedMembers = [M("mem_owner", "Olive Owner", "owner-ap@example.com"), M("mem_ana", "Ana Ruiz")];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: ago(90), members: seedMembers, companies: [], engagements: [], contacts: [] }));
const deal = (id: string) => ({
  id, companyId: `co_${id}`, stage: "won", channel: "email", to: {}, source: "you",
  dates: { reach: ago(9), sent: ago(8), replied: ago(7), meeting: ago(6), proposal: ago(5), won: ago(4) },
  via: {}, due: null, follow: 0, lastOut: ago(8), seen: {}, notes: [], log: [], createdAt: ago(9), updatedAt: ago(4),
});
const real = ["mem_ana", "mem_quiet", "mem_pro", "mem_marked", "mem_new"];
const all = [...real, "mem_made", "mem_nomail", "mem_owner"];
const state = {
  companies: [], engagements: [], contacts: [], values: {}, unlocks: {}, verifications: {}, follows: {}, ledger: [], signals: [], referralPaid: [], reportLog: [], held: [], benchRates: [], notMine: {},
  members: [
    J("mem_quiet", "Quinn Quiet", 30), J("mem_pro", "Pru Pro", 40), J("mem_marked", "Max Mark", 20), J("mem_new", "Nia New", 5),
    J("mem_made", "Pat Probe", 3, { test: { plan: "free", by: "mem_owner" } }),
    { ...J("mem_nomail", "Ned Mail", 3), email: "ned@mail.invalid" },
  ],
  profiles: Object.fromEntries(all.map((id) => [id, { onboarded: true, milestones: { sent: ago(8), replied: ago(7), won: ago(4) }, journey: { invite: ago(3), podMailed: ago(2), explore: ago(9), exploreCo: "co_secret", draft: ago(8), start: { at: ago(10), pipeline: 777 } } }])),
  seen: { mem_ana: ago(1), mem_quiet: ago(12), mem_pro: ago(20), mem_marked: ago(1), mem_owner: ago(0), mem_made: ago(1), mem_nomail: ago(1) },
  firstOpen: { mem_ana: ago(10), mem_quiet: ago(29), mem_pro: ago(39), mem_marked: ago(19) },
  planOpens: { mem_quiet: { co_a: ago(29), co_b: ago(28) } },
  billing: { members: { mem_pro: { paidSince: ago(30), proUntil: new Date(t0 + 20 * DAY).toISOString() } } },
  testMarks: { mem_marked: { at: ago(1), by: "mem_owner" } },
  pipeline: Object.fromEntries(all.map((id) => [id, { entries: [deal(id)], intros: [{ id: `i-${id}`, companyId: null, introducer: { name: "X" }, status: "made", askedAt: ago(5), madeAt: ago(4) }] }])),
  companyNotes: { mem_ana: { co_a: { text: "secret-note", at: ago(3) } } },
  // What their clients pay (Money).
  money: Object.fromEntries(all.map((id) => [id, { clients: [{ id: "mc_1", name: "secret-client", terms: [{ id: "mt_1", kind: "retainer", cents: 1234500, next: "2026-11-01" }], from: "won", at: ago(4) }] }])),
  grow: { cap: {}, pairs: [], noMail: [], noInvite: [], offer: {}, swept: {}, mapSeen: {}, invites: [{ id: "i1", by: "mem_ana", to: "h", src: "one", at: ago(2), path: "/", joined: "mem_new", joinedAt: ago(1) }] },
};
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ADMIN_EMAILS: "owner-ap@example.com", RN_JOBS: "0", RN_BILLING: "1" });
delete process.env.DATABASE_URL;

let bad = 0;
const check = (name: string, ok: unknown, got?: unknown) => {
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     ${JSON.stringify(got)?.slice(0, 900)}`}`);
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const DEAL = /pipeline|outreach|repl(y|ied)|meeting|proposal|\bwon\b|intro|\bdeal|sent a note/i;

try {
  const T = await import("../lib/table");
  const P = await import("../lib/adminPortal");
  const L = await import("../lib/adminMembers");
  const { namedStepsOk } = await import("../lib/adminPromise");
  type S = Awaited<ReturnType<typeof T.loadState>>;
  const seed = await T.loadSeed();
  const loaded = await T.loadState();
  // The members of this suite keep their steps to themselves on whichever day it runs: from January 1, 2027 that is the switch off.
  const s = { ...loaded, grow: { ...loaded.grow!, steps: { off: Object.fromEntries(real.map((id) => [id, ago(3)])) } } } as typeof loaded;

  check("a member with the switch off: totals only, today and in ten years", real.every((id) => !namedStepsOk(s, id, t0) && !namedStepsOk(s, id, t0 + 3650 * DAY)));

  {
    const bare = { ...s, pipeline: {}, network: {}, companyNotes: {}, money: {}, profiles: Object.fromEntries(Object.entries(s.profiles).map(([id, p]) => [id, { onboarded: p.onboarded }])) } as unknown as S;
    const seen = (x: S) => {
      const r = P.portalReport(seed, x, t0);
      return {
        attention: r.attention,
        inviters: r.network.inviters,
        invites: r.network.inviteLog,
        members: L.membersListOf(seed.members, x, t0).rows,
        pages: real.map((id) => P.memberDetail(seed, x, id, t0, r)),
      };
    };
    const full = seen(s);
    const none = seen(bare);
    for (const k of Object.keys(full) as (keyof typeof full)[]) check(`${k}: the same with and without every member's pipeline, network, notes and Money`, same(full[k], none[k]), { full: full[k], none: none[k] });
    check("the checks looked at something: 5 pages, a row for the one gone quiet and one for Pro", full.pages.every((p) => !!p && p.timeline.length > 0 || p?.memberId === T.pubId("mem_ana")) && full.attention.some((x) => x.kind === "openedQuiet") && full.attention.some((x) => x.kind === "proQuiet"), full.attention);
    const lines = [...full.attention.map((x) => x.why), ...full.pages.flatMap((p) => p!.timeline.map((e) => e.what))];
    check("no line beside a member's name uses a deal's words", !lines.some((l) => DEAL.test(l)), lines.filter((l) => DEAL.test(l)));
    const steps = (id: string) => P.memberDetail(seed, s, id, t0)!.timeline.filter((e) => DEAL.test(e.what) || e.what === "Won a client").length;
    check("made in Admin, no-mail and the team's own accounts keep their steps", ["mem_made", "mem_nomail", "mem_owner"].every((id) => steps(id) > 0), ["mem_made", "mem_nomail", "mem_owner"].map(steps));
    check("a mark by hand doesn't open a member's steps", steps("mem_marked") === 0, steps("mem_marked"));
    // From before: totals only until January 1, 2027, then their steps show, the switch being on (lib/policy/steps.ts).
    const on = (off: Record<string, string> = {}) => ({ ...s, grow: { ...s.grow!, steps: { off } } }) as unknown as S;
    const start = Date.parse("2027-01-01T12:00:00Z");
    const named = (x: S, id: string, at: number) => P.memberDetail(seed, x, id, at)!.timeline.filter((e) => DEAL.test(e.what) || e.what === "Won a client").length;
    check("the moment before January 1: still totals only", real.every((id) => named(on(), id, start - 1) === 0));
    check("the day itself: their own steps show, with no company named", named(on(), "mem_ana", start) > 0 && named(on(), "mem_pro", start) > 0 && !JSON.stringify(P.memberDetail(seed, on(), "mem_ana", start)).includes("co_"));
    check("one who turned it off: totals only still, and nobody else's change", named(on({ mem_ana: ago(0) }), "mem_ana", start) === 0 && named(on({ mem_ana: ago(0) }), "mem_pro", start) > 0);
    check("the totals still count deals", P.portalReport(seed, s, t0).windows.all.deals === 4, P.portalReport(seed, s, t0).windows.all);
  }

  const out = await T.exportState();
  const prof = JSON.stringify(out.profiles);
  check("the download has no member's pipeline, network, notes or Money", !("pipeline" in out) && !("network" in out) && !("companyNotes" in out) && !("money" in out) && !/secret-note|secret-client/.test(JSON.stringify(out)));
  // 777 is the pipeline count put in above; the thousandths of a second of a kept date (".777Z") are not it.
  check("and no deal dates or companies left in a profile", !/milestones|exploreCo|co_secret|"draft"|777(?!Z)/.test(prof), prof);
  check("the journey's other marks stay in it (no email goes twice after a restore)", !!out.profiles.mem_ana?.journey?.podMailed && !!out.profiles.mem_ana?.journey?.start?.at);
  check("the state itself is untouched", !!(await T.loadState()).profiles.mem_ana.milestones?.won);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(bad ? `\n${bad} failed` : "\nAll good");
process.exit(bad ? 1 : 0);
