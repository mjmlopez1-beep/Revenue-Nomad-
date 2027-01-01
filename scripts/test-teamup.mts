/**
 * Checks of searching and inviting from the Team up and Refer it sheets (lib/peers.ts peerFind,
 * peerInviteTo, the peer.invite action and the join that follows; lib/peersCore.ts): no server.
 * lib/table.ts runs in process on a made-up seed and seed key in a temporary data dir, with email on
 * and its endpoint, and every other fetch, replaced: nothing leaves the machine. Every person and
 * company is made up.
 *
 *   npx tsx scripts/test-teamup.mts      exits 1 on any failure
 *
 * Covered:
 *  - search: members and fractionals not on Merlin yet, by name and by function, functions that work
 *    beside the member's first then the name match, at most 20 with "Type more of the name to narrow
 *    it", 2 letters before it runs, never an email;
 *  - privacy: never someone outside the US, a Californian (by their own location), a name taken off
 *    with Remove my name, someone known only from companies locked for the member (Free), a member out
 *    of the directory, or a test account ("Test T.", a throwaway inbox), in search or in Peers;
 *  - the invite step: the member's own link (the seat's claim link with their invite code), their
 *    address only when they have it, the note naming the company and why;
 *  - the invite kept with the company and the intent, each way the member sent it, no email, no
 *    message, nothing sent by Merlin; a refusal for someone who can't be invited;
 *  - a join: through the member's invite code with the invited name, or by claiming the invited seat;
 *    the inviter's alert ("<Name> joined Merlin. Team up on <Company>."), the team-up or referral
 *    waiting for the new member with the note as its first message, Close.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-teamup-"));
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const TEST_KEY = Buffer.alloc(32, 9).toString("base64");

const co = (id: string, name: string, hq: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq } });
const companies = [
  co("c_acme", "Acme Robotics", "Denver, CO"),
  co("c_dune", "Dune Robotics", "Austin, TX"),
  co("c_cove", "Covewell Health", "Austin, TX"),
  co("c_rill", "Rillstone Data", "Austin, TX"),
  co("c_tt", "Tidewater Logic", "Austin, TX"),
  co("c_york", "Yorkline Labs", "Toronto, Canada"),
  co("c_lock", "Lockwell Systems", "Boston, MA"),
  co("c_sj", "Sanjo Data", "San Jose, CA"),
  // One company each for the 25 below (many fractionals at one company would read as a firm).
  ...Array.from({ length: 25 }, (_, i) => co(`c_ok${i}`, `Okco ${String.fromCharCode(65 + i)} Works`, "Chicago, IL")),
];
const seat = (id: string, companyId: string, operator: string | null, role: string, fn: string, pub = false) => ({
  id,
  companyId,
  verified: false,
  fields: { source: pub ? "Seat scan" : "Member success story", ...(operator ? { operator } : {}), role, function: fn, type: "Fractional", start: "2025-03", status: "Active", end: "Ongoing" },
  ...(pub ? { holderFrom: "public profile" } : {}),
});
const OKAFOR = ["Bea", "Cy", "Dax", "Eli", "Fay", "Gil", "Hana", "Ira", "Jo", "Kip", "Lux", "Mae", "Nia", "Odo", "Pia", "Quin", "Ros", "Sol", "Tia", "Uma", "Vic", "Wren", "Xia", "Yael", "Zoe"];
const engagements = [
  seat("e_cara_acme", "c_acme", "Cara Diaz", "Fractional CMO", "Marketing"),
  // Not on Merlin yet, from public profiles: invitable ones at Dune (US, open for Ana).
  seat("e_lena_dune", "c_dune", "Lena Marsh", "Fractional CMO", "Marketing", true),
  seat("e_carmen_dune", "c_cove", "Carmen Lowe", "Fractional CMO", "Marketing", true),
  seat("e_ravi_dune", "c_rill", "Ravi Stone", "Fractional CFO", "Finance", true),
  seat("e_tt_dune", "c_tt", "Test Tester", "Fractional CFO", "Finance", true),
  // Outside the US: never shown.
  seat("e_yuri_york", "c_york", "Yuri Pell", "Fractional CFO", "Finance", true),
  // Known only from a company locked for Ana: never named to her.
  seat("e_lou_lock", "c_lock", "Lou Brandt", "Fractional CFO", "Finance", true),
  // At a California company: Cal is a Californian by his own location (never shown), Cleo isn't (shown).
  seat("e_cal_sj", "c_sj", "Cal Ito", "Fractional CFO", "Finance", true),
  seat("e_cleo_sj", "c_sj", "Cleo Ito", "Fractional CFO", "Finance", true),
  // 25 more, for the cap.
  ...OKAFOR.map((f, i) => seat(`e_ok${i}`, `c_ok${i}`, `${f} Okafor`, "Fractional CFO", "Finance", true)),
];
const M = (id: string, name: string, title: string, email = `${id}@example.com`) => ({ id, name, email, title, token: `tok-${id}` });
const members = [
  M("mem_ana", "Ana Ruiz", "Fractional VP Sales"),
  M("mem_cara", "Cara Diaz", "Fractional CMO"),
  M("mem_carl", "Carl Vance", "Fractional VP Sales"),
  M("mem_theo", "Theo Park", "Fractional VP Sales"),
  M("mem_rae", "Rae Quinn", "Fractional Head of RevOps"),
];
const seed = { builtAt: ago(30 * DAY), members, companies, engagements, contacts: [] };
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

const ICP = { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: ["United States"] };
const P = (fn: string, title: string, extra: Record<string, unknown> = {}) => ({ onboarded: true, function: fn, title, fractionals: true, icp: ICP, ...extra });
// Two joined accounts that read as test ones: a "Test T." and a throwaway inbox.
const joined = [
  { id: "j_testt", name: "Test T.", email: "someone@gmail.com", title: "Fractional CMO", token: "tok-j_testt", at: ago(5 * DAY), ipHash: "x1" },
  { id: "j_mara", name: "Mara Quill", email: "mara@mailinator.com", title: "Fractional CMO", token: "tok-j_mara", at: ago(5 * DAY), ipHash: "x2" },
];
const ids = [...members.map((m) => m.id), ...joined.map((m) => m.id)];
const unlock = (c: string, who: string[]) => ({ [`${c}.identity`]: who });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {
      // Cal's name, from public profiles, with his own location in California (as an import may keep it).
      "e_cal_sj.operator": { value: "Cal Ito", by: "seed", at: ago(30 * DAY), status: "live", pub: true, california: true, location: "San Jose, California" },
    },
    unlocks: { ...unlock("c_acme", ["mem_ana", "mem_theo"]), ...unlock("c_dune", ["mem_ana", "mem_theo"]), ...unlock("c_cove", ["mem_ana"]), ...unlock("c_rill", ["mem_ana"]), ...unlock("c_tt", ["mem_ana"]), ...unlock("c_york", ["mem_ana"]), ...unlock("c_sj", ["mem_ana"]), ...unlock("c_lock", ["mem_theo"]), ...Object.assign({}, ...OKAFOR.map((_, i) => unlock(`c_ok${i}`, ["mem_ana"]))) },
    seen: Object.fromEntries(ids.map((id) => [id, ago(HOUR)])),
    profiles: {
      mem_ana: P("Sales", "Fractional VP Sales"),
      mem_cara: P("Marketing", "Fractional CMO"),
      mem_carl: P("Sales", "Fractional VP Sales"),
      mem_theo: P("Sales", "Fractional VP Sales"),
      mem_rae: P("RevOps", "Fractional Head of RevOps", { fractionals: false }),
      j_testt: P("Marketing", "Fractional CMO"),
      j_mara: P("Marketing", "Fractional CMO"),
    },
    members: joined,
    // Ana's own LinkedIn: Lena, with her address.
    paths: { mem_ana: { linkedin: { at: ago(DAY), skipped: 0, rows: [{ f: "Lena", l: "Marsh", c: "Dune Robotics", p: "Fractional CMO", e: "lena.marsh@dunemail.example" }] } } },
    conversations: [],
    peers: { passes: [], teams: [], circles: [], mutes: {}, seen: {} },
  }),
);

const mails: { to: string; subject: string }[] = [];
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RESEND_API_KEY: "re_test_teamup",
  RN_EMAIL_FROM: "Merlin <merlin@example.com>",
  RN_EMAIL_API_URL: "https://mail.example.test/emails",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_FREE_COMPANY", "RN_GOOGLE", "RN_BILLING", "RN_ADMIN_EMAILS"]) delete process.env[k];
globalThis.fetch = (async (url: unknown, init?: { body?: unknown }) => {
  if (String(url) === "https://mail.example.test/emails") {
    const b = JSON.parse(String(init?.body ?? "{}"));
    mails.push({ to: b.to?.[0], subject: b.subject });
  }
  return new Response("{}", { status: 200 });
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};
const settle = () => new Promise((r) => setTimeout(r, 80));

async function main() {
  const t = await import("../lib/table");
  const peers = await import("../lib/peers");
  const core = await import("../lib/peersCore");
  const pub = t.tableInternals.pubId;
  const tok = (id: string) => `tok-${id}`;
  const act = (id: string, a: Record<string, unknown>) => t.perform(tok(id), a as never, "https://post.example.com");
  const refused = async (id: string, a: Record<string, unknown>) => {
    try {
      await act(id, a);
      return null;
    } catch (e) {
      return e instanceof t.ActionError ? e.message : `threw ${String(e)}`;
    }
  };
  const ACME = pub("c_acme");
  const find = async (who: string, q: string, intent: "team" | "refer" = "team") => {
    const r = await peers.peerFind(tok(who), ACME, q, intent);
    if (!r || "error" in r) throw new Error(`find failed: ${JSON.stringify(r)}`);
    return r;
  };
  const names = (r: { results: { name: string }[] }) => r.results.map((x) => x.name);
  const has = (r: { results: { name: string }[] }, n: string) => r.results.some((x) => x.name.startsWith(n));

  /* ---------- the rules ---------- */
  console.log("\nThe rules");
  check("test accounts: Test, Test T., Test Member 3, a +test address, .invalid, a throwaway inbox", ["Test", "Test T.", "Test Member 3"].every((n) => core.looksLikeTestAccount({ name: n })) && core.looksLikeTestAccount({ name: "Ana Ruiz", email: "ana+test@gmail.com" }) && core.looksLikeTestAccount({ name: "Ana Ruiz", email: "x@merlin.invalid" }) && core.looksLikeTestAccount({ name: "Ana Ruiz", email: "a@mailinator.com" }));
  check("not test accounts: real names and addresses, Tess, Contessa, a made-up seed's example.com", !core.looksLikeTestAccount({ name: "Tess Ruiz", email: "tess@acme.co" }) && !core.looksLikeTestAccount({ name: "Contessa Lee", email: "contest@acme.co" }) && !core.looksLikeTestAccount({ name: "Ana Ruiz", email: "ana@example.com" }, true));
  check("example.com is a test address on a real seed", core.looksLikeTestAccount({ name: "Ana Ruiz", email: "ana@example.com" }, false));
  const n1 = core.inviteNote({ first: "Lena", company: "Acme Robotics", intent: "team", myFn: "Sales", theirFn: "Marketing" });
  const n2 = core.inviteNote({ first: "Lena", company: "Acme Robotics", intent: "refer", needs: "Marketing" });
  check("the invite notes name the company and why, no em dash, no AI words", n1.includes("pursue Acme Robotics together") && n2.includes("refer Acme Robotics to you") && ![n1, n2].some((n) => /—|\bAI\b/.test(n)), [n1, n2]);
  check("the alert's words", core.joinedWords({ name: "Sam Lee", company: "Acme", intent: "team" }) === "Sam Lee joined Merlin. Team up on Acme." && /Your referral of Acme is waiting/.test(core.joinedWords({ name: "Sam Lee", company: "Acme", intent: "refer" })));

  /* ---------- search ---------- */
  console.log("\nSearch: members and fractionals not on Merlin yet");
  {
    const r = await find("mem_ana", "car");
    check("members and non-members both come back", has(r, "Cara") && has(r, "Carmen Lowe") && has(r, "Carl"), names(r));
    const cara = r.results.find((x) => x.name.startsWith("Cara"))!;
    const carmen = r.results.find((x) => x.name.startsWith("Carmen"))!;
    check("a member is on Merlin, a seat holder is not", cara.onMerlin && !carmen.onMerlin && carmen.id.startsWith("r:"), [cara, carmen]);
    check("functions that work beside Ana's (Sales) come first: Cara and Carmen (Marketing) before Carl (Sales)", names(r).indexOf("Carl Vance") > names(r).indexOf("Cara Diaz") && names(r).indexOf("Carl Vance") > names(r).indexOf("Carmen Lowe") && cara.best && carmen.best && !r.results.find((x) => x.name.startsWith("Carl"))!.best, names(r));
    check("then the name match: a member before a non-member at the same fit and match", names(r)[0] === "Cara Diaz", names(r));
    const fnq = await find("mem_ana", "cmo");
    check("search by function: CMOs, members and not", has(fnq, "Cara") && has(fnq, "Lena Marsh") && has(fnq, "Carmen Lowe"), names(fnq));
    const short = await find("mem_ana", "c");
    check("one letter runs no search", short.results.length === 0 && !short.more);
    const cap = await find("mem_ana", "okafor");
    check(`at most ${core.FIND_MAX} a search, and it says more match`, cap.results.length === core.FIND_MAX && cap.more, { n: cap.results.length, more: cap.more });
    check("no email in any answer", ![r, fnq, cap].some((x) => JSON.stringify(x).includes("@")));
    const refer = await find("mem_ana", "cmo", "refer");
    check("the referral search finds the same people", has(refer, "Cara") && has(refer, "Lena Marsh"), names(refer));
  }

  /* ---------- privacy ---------- */
  console.log("\nPrivacy");
  {
    const none = async (q: string) => (await find("mem_ana", q)).results.length === 0;
    check("outside the US: never shown (Yuri, at a Toronto company Ana opened)", await none("yuri"));
    check("a Californian by his own location: never shown (Cal)", await none("cal ito"));
    check("at a California company but not a Californian: shown (Cleo)", has(await find("mem_ana", "cleo"), "Cleo Ito"));
    check("known only from a company locked for Ana (Free): never named (Lou)", await none("lou"));
    check("the same person once the company is open (Theo opened it): shown", has(await find("mem_theo", "lou"), "Lou Brandt"));
    check("a member out of the directory: never found (Rae)", await none("rae"));
    check("test accounts: never found (Test T., a throwaway inbox, a 'Test Tester' seat)", (await none("test")) && (await none("mara")));
    const v = (await peers.peersView(tok("mem_ana")))!;
    check("and out of Peers' lists", !JSON.stringify(v).includes("Test T") && !JSON.stringify(v).includes("Mara"), v.serve.map((x) => x.name));
    const picks = (await peers.peerPicks(tok("mem_ana"), ACME, null, true))!;
    check("and out of the sheets' suggestions", !picks.picks.some((p) => /Test|Mara/.test(p.name)), picks.picks.map((p) => p.name));
    const tv = (await peers.peersView(tok("j_testt")))!;
    check("a test account sees no real member as a peer", !tv.serve.some((x) => /Ana|Cara|Carl|Theo/.test(x.name)), tv.serve.map((x) => x.name));
    check("Ravi before Remove my name: shown", has(await find("mem_ana", "ravi"), "Ravi Stone"));
    await t.nameOffByName("Ravi Stone", "Rillstone Data");
    check("after Remove my name: never shown", await none("ravi"));
  }

  /* ---------- the invite step ---------- */
  console.log("\nThe invite step");
  const lena = (await find("mem_ana", "lena marsh")).results.find((x) => x.name === "Lena Marsh")!;
  const carmen = (await find("mem_ana", "carmen", "refer")).results.find((x) => x.name === "Carmen Lowe")!;
  const code = t.inviteCode("mem_ana");
  {
    const to = (await peers.peerInviteTo(tok("mem_ana"), ACME, lena.id, "team"))!;
    check("the member's own link: the seat's claim link with their invite code", /^\/claim\/[^?]+\?ref=/.test(to.link) && to.link.endsWith(encodeURIComponent(code)), to.link);
    check("their address only because Ana has it (her own contact): for the Gmail link", to.to === "lena.marsh@dunemail.example");
    check("the note names the company and why", to.note.includes("Acme Robotics") && to.note.startsWith("Hi Lena,") && to.company === "Acme Robotics", to.note);
    const to2 = (await peers.peerInviteTo(tok("mem_ana"), ACME, carmen.id, "refer"))!;
    check("no address when the member doesn't have one: no Gmail", to2.to === null && /refer Acme Robotics/.test(to2.note), to2);
    const yuri = `r:${"x".repeat(8)}`;
    check("someone who can't be invited from here gets nothing", (await peers.peerInviteTo(tok("mem_ana"), ACME, yuri, "team")) === null);
  }

  /* ---------- the invite, kept; nothing sent ---------- */
  console.log("\nThe invite, kept; nothing sent");
  const mailsBefore = mails.length;
  const convsBefore = ((await t.loadState()).conversations ?? []).length;
  {
    const r = await act("mem_ana", { type: "peer.invite", companyId: ACME, who: lena.id, intent: "team", note: "Hi Lena, want to pursue Acme Robotics with me? Join here.", via: "copy" });
    check("the answer says what happens when they join", /When Lena joins from your link, your team-up is waiting for them/.test(r.message), r.message);
    await act("mem_ana", { type: "peer.invite", companyId: ACME, who: lena.id, intent: "team", note: "Hi Lena, want to pursue Acme Robotics with me? Join here.", via: "linkedin" });
    await act("mem_ana", { type: "peer.invite", companyId: ACME, who: carmen.id, intent: "refer", note: "Hi Carmen, Acme Robotics needs a CMO. Join and it's yours.", via: "copy" });
    const s = await t.loadState();
    const inv = s.peers?.invites ?? [];
    const li = inv.find((i) => i.seat === "e_lena_dune");
    check("one invite per person and company, with the company and the intent", inv.length === 2 && li?.companyId === "c_acme" && li.intent === "team" && inv.find((i) => i.seat === "e_carmen_dune")?.intent === "refer", inv);
    check("each way the member sent it, once", JSON.stringify(li?.via) === JSON.stringify(["copy", "linkedin"]), li?.via);
    check("nothing sent: no email, no message", mails.length === mailsBefore && (s.conversations ?? []).length === convsBefore, { mails: mails.length - mailsBefore });
    check("the search marks Lena invited", (await find("mem_ana", "lena")).results.find((x) => x.name === "Lena Marsh")?.invited === true);
    const no = await refused("mem_ana", { type: "peer.invite", companyId: ACME, who: "r:nobody", intent: "team", note: "x", via: "copy" });
    check("an invite for someone who can't be invited is refused", no === "That fractional can't be invited from here.", no);
    const lock = await refused("mem_ana", { type: "peer.invite", companyId: pub("c_lock"), who: lena.id, intent: "team", note: "x", via: "copy" });
    check("an invite about a company locked for the member is refused", /Open the company first/.test(lock ?? ""), lock);
  }

  /* ---------- the join ---------- */
  console.log("\nThe join, the alert, the team-up waiting");
  {
    // Lena joins through Ana's invite code (the claim link carries it), with her name, and signs in.
    const m = await t.joinMember("Lena Marsh", "lena.new@example.com", code);
    await t.touch(m.token);
    await settle();
    const home = (await peers.peersHome(tok("mem_ana")))!;
    const j = home.joins?.[0];
    check("the inviter's alert: <Name> joined Merlin. Team up on <Company>.", !!j && /^Lena M(arsh|\.) joined Merlin\. Team up on Acme Robotics\.$/.test(j.line) && j.intent === "team", home.joins);
    check("with the team-up to open", !!j?.teamId);
    const s = await t.loadState();
    const team = s.peers!.teams.find((x) => x.id === j?.teamId);
    check("the team-up waits for Lena: Ana asked, Lena to answer", team?.by === "mem_ana" && team.with === m.id && team.status === "invited", team);
    const conv = (s.conversations ?? []).find((c) => c.id === team?.conversationId);
    check("the note carried over: the shared thread's first message", conv?.messages[0]?.text === "Hi Lena, want to pursue Acme Robotics with me? Join here." && conv.messages[0].by === "mem_ana", conv?.messages);
    const lh = (await peers.peersHome(m.token))!;
    check("the new member sees the team-up waiting on Home", lh.teams.some((x) => x.id === team?.id && x.with.id === pub("mem_ana")), lh.teams);
    check("nothing sent by email for any of it", mails.length === mailsBefore, mails.slice(mailsBefore));
    const ans = await t.perform(m.token, { type: "peer.teamAnswer", id: team!.id, join: true } as never, "https://post.example.com");
    check("Lena says yes: they team up", /are a team/.test(ans.message), ans.message);
    await act("mem_ana", { type: "peer.inviteSeen", id: j!.id });
    check("Close: the alert goes", !(await peers.peersHome(tok("mem_ana")))!.joins?.length);
  }
  {
    // Carmen joins and claims her seat through Ana's claim link: the referral waits for her, the company open for her.
    const to = (await peers.peerInviteTo(tok("mem_ana"), ACME, carmen.id, "refer"))!;
    const claim = decodeURIComponent(to.link.split("/claim/")[1].split("?")[0]);
    const m = await t.joinMember("Carmen Lowe", "carmen.new@example.com", code);
    await t.touch(m.token);
    await t.claimByToken(m.token, claim, "https://post.example.com", code).catch(() => null);
    await settle();
    const home = (await peers.peersHome(tok("mem_ana")))!;
    const j = home.joins?.find((x) => x.intent === "refer");
    check("the inviter's alert for a referral", !!j && /^Carmen L(owe|\.) joined Merlin\. Your referral of Acme Robotics is waiting for them\.$/.test(j.line) && !!j.passId, home.joins);
    const ch = (await peers.peersHome(m.token))!;
    const lead = ch.leads.find((l) => l.id === j?.passId);
    check("the referral waits for Carmen, the company named for her (opened free)", !!lead && lead.name === "Acme Robotics" && lead.note === "Hi Carmen, Acme Robotics needs a CMO. Join and it's yours.", ch.leads);
    check("still nothing sent by email", mails.length === mailsBefore);
  }
  {
    // Someone with the invited name who joined without Ana's code is not matched to her invite.
    const before = (await t.loadState()).peers!.invites!.filter((i) => i.joined).length;
    await act("mem_ana", { type: "peer.invite", companyId: ACME, who: (await find("mem_ana", "cleo")).results[0].id, intent: "team", note: "Hi Cleo", via: "copy" });
    const m = await t.joinMember("Cleo Ito", "cleo.other@example.com", "");
    await t.touch(m.token);
    await peers.peersHome(tok("mem_ana"));
    check("a join without the member's invite code isn't theirs", (await t.loadState()).peers!.invites!.filter((i) => i.joined).length === before);
  }

  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
