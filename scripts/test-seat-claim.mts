/**
 * Claim a seat, "Are these yours?" (owner, Dec 23, 2026; lib/table.ts foundSeatsOf, lib/seatCode.ts, app/post/FoundSeats.tsx):
 *
 *  - name and email both match (the address Merlin holds for that person, or the claim link it emailed there): every seat is
 *    listed with its company, all checked; Claim takes the checked ones at once, the rest are never offered again;
 *  - nothing is theirs before that: the directory, a seat's holder, their own seats, counts and the connector;
 *  - only the name matches: no company, no count, the same words whether or not an address is on file, a code to the address,
 *    or an admin; wrong codes, too many codes and too many tries stop;
 *  - the impostors: the same name with another email, someone else's claim link, a seat typed by hand, a name joined under
 *    a claim link, two people on one seat at once, double taps;
 *  - every claim is logged and an admin can undo it; members who already hold their seats keep them.
 *
 * In process on a made-up seed in a temporary folder; email goes to a fake. Every name, company and address is made up.
 *
 *   npx tsx scripts/test-seat-claim.mts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { STARTER_BY, starterPersonId } from "../lib/starter/types";

const dir = mkdtempSync(path.join(tmpdir(), "rn-seatclaim-"));
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const KEYS = { noa: "p_5a5a5a5a5a5a5a5a5a21", ira: "p_1e1e1e1e1e1e1e1e1e22", uma: "p_0a0a0a0a0a0a0a0a0a23" };
const co = (id: string, name: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Denver, CO" } });
const seat = (id: string, companyId: string, operator: string, key: string | null, start: string, status: "Active" | "Ended" = "Ended", source = "Seat scan") => ({
  id, companyId, verified: false,
  fields: { source, operator, role: "Fractional CFO", function: "Finance", type: "Fractional", start, status, end: status === "Active" ? "Ongoing" : "2025-01" },
  ...(source === "Seat scan" ? { holderFrom: "public profile" } : {}),
  ...(key ? { holderKey: key } : {}),
});
const NAMES = ["Alderbrook Labs", "Birchwell Foods", "Coppervale Health", "Dunmere Freight", "Elmstead Pay", "Farrowgate Data", "Glenhollow Homes"];
const companies = ["c_a", "c_b", "c_c", "c_d", "c_e", "c_f", "c_g"].map((id, i) => co(id, NAMES[i]));
const engagements = [
  seat("e_noa_1", "c_a", "Noa Fennick", KEYS.noa, "2025-02", "Active"),
  seat("e_noa_2", "c_b", "Noa Fennick", KEYS.noa, "2023-04"),
  seat("e_noa_3", "c_c", "Noa Fennick", KEYS.noa, "2022-01"),
  seat("e_noa_4", "c_d", "Noa Fennick", KEYS.noa, "2021-01"),
  // No address on file for Ira.
  seat("e_ira_1", "c_e", "Ira Vantress", KEYS.ira, "2024-01"),
  // Uma holds a seat in Merlin's own records and joined before the rule; Wren has one and joins after it.
  seat("e_uma_1", "c_f", "Uma Castell", null, "2024-03", "Active", "Member success story"),
  seat("e_wren_1", "c_g", "Wren Halloway", null, "2024-05", "Active", "Member success story"),
];
const members = [
  { id: "m_admin", name: "Ada Orvald", email: "ada@member.example", title: "", token: "tok-admin" },
  { id: "m_view", name: "Vic Tarrow", email: "vic@member.example", title: "Fractional CMO", token: "tok-view" },
];
writeFileSync(path.join(dir, "seed.json"), JSON.stringify({ builtAt: ago(30 * DAY), members, companies, engagements, contacts: [] }));
const J = (id: string, name: string, email: string, proven = true, asks = true) => ({ id, name, email, title: "", token: `tok-${id}`, at: ago(2 * DAY), ipHash: id.padEnd(16, "0").slice(0, 16), ...(proven ? { proven: true } : {}), ...(asks ? { asks: true } : {}) });
const joined = [
  J("j_noa", "Noa Fennick", "noa@fennickco.test"),
  J("j_fake", "Noa Fennick", "someone.else@mailbox.test"),
  J("j_unproven", "Noa Fennick", "noa+x@fennickco.test", false),
  J("j_other", "Kit Marlowe", "kit@mailbox.test"),
  J("j_ira", "Ira Vantress", "ira@mailbox.test"),
  J("j_uma", "Uma Castell", "uma@mailbox.test", true, false),
];
const ids = [...members, ...joined].map((m) => m.id);
const world = () => ({
  ledger: [], values: {}, unlocks: Object.fromEntries(companies.map((c) => [`${c.id}.identity`, ["j_fake"]])), notMine: {},
  seen: Object.fromEntries(ids.map((id) => [id, ago(HOUR)])),
  profiles: Object.fromEntries(ids.map((id) => [id, { onboarded: true, fractionals: true }])),
  members: joined,
  ownEmails: { [KEYS.noa]: { email: "noa@fennickco.test", site: "fennickco.test", at: ago(9 * DAY) } },
});
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(world()));
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"), RN_ADMIN_EMAILS: "ada@member.example",
  RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0",
  RESEND_API_KEY: "re_madeup", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_EMAIL_API_URL: "http://mail.test/emails",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_BILLING"]) delete process.env[k];
const mail: { to: string; text: string }[] = [];
globalThis.fetch = (async (u: unknown, init?: { body?: string }) => {
  if (String(u).startsWith("http://mail.test")) {
    const b = JSON.parse(init?.body ?? "{}");
    mail.push({ to: String([b.to].flat()[0]), text: b.text });
    return new Response(JSON.stringify({ id: "x" }), { status: 200 });
  }
  return new Response("{}", { status: 200 });
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 700)}`}`);
};
const no = async (f: () => Promise<unknown>): Promise<string | null> => f().then(() => null, (e) => String(e?.message ?? e));

async function main() {
  const t = await import("../lib/table");
  const T = t.tableInternals;
  const fr = await import("../lib/fractionals");
  const sc = await import("../lib/seatCode");
  const ct = await import("../lib/claimToken");
  const tools = await import("../lib/mcp/tools");
  const pub = T.pubId;
  const token = (id: string) => ct.claimToken(id)!;
  const meOf = async (tok: string) => (await t.buildView(tok)).me!;
  const holder = async (id: string) => (await t.loadState()).values[`${id}.operator`];
  const reset = async () => {
    await T.mutate((s) => {
      const w = JSON.parse(JSON.stringify(world()));
      s.values = w.values; s.notMine = {}; s.seatAsk = {}; s.seatClaims = []; s.names = undefined as never; s.members = w.members; s.ledger = []; s.ownEmails = w.ownEmails;
    });
    mail.length = 0;
  };
  const settle = () => new Promise((r) => setTimeout(r, 30));
  const codeIn = (m: { text: string }) => /\b\d{6}\b/.exec(m.text)![0];
  const NOA = ["e_noa_1", "e_noa_2", "e_noa_3", "e_noa_4"].map(pub);
  /** Every place that would call these seats someone's: the directory, the holder's cell, the connector, their own seats. */
  const theirsAnywhere = async (tok: string, memberId: string) => {
    const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]);
    const me = t.memberByToken(seed, "tok-view", s)!;
    const recs = fr.fractionalRecords(seed, s, me).filter((r) => r.seats.some((x) => NOA.includes(x.id)));
    const v = await t.buildView(tok);
    const conn = JSON.stringify(await tools.getCompany({ member: (await t.memberForToken("tok-view"))!, origin: "https://post.example.com" }, { company: pub("c_a") }).catch((e) => String(e)));
    const g = T.graph(seed, s);
    return {
      directory: recs.some((r) => !!r.memberId || r.onMerlin),
      yours: v.companies.flatMap((c) => c.engagements).some((e) => e.yours && NOA.includes(e.id)),
      cards: fr.memberSeatCompanies(seed, s, s.members.find((m) => m.id === memberId)!).length,
      count: t.fractionalInternals.personIndex(g, s).groups.filter((x) => x.member === memberId).length,
      connector: new RegExp(pub(memberId)).test(conn),
    };
  };
  const nobody = (x: Awaited<ReturnType<typeof theirsAnywhere>>) => !x.directory && !x.yours && !x.cards && !x.count && !x.connector;

  console.log("\nName and email both match");
  let me = await meOf("tok-j_noa");
  check("every seat is listed with its company, role and dates", me.foundSeats?.length === 4 && me.foundSeats.every((f) => !!f.company && !!f.role && !!f.start) && !me.seatAsk, me.foundSeats);
  let at = await theirsAnywhere("tok-j_noa", "j_noa");
  check("nothing is theirs before they claim: directory, seats, card, counts, connector", nobody(at), at);
  const none = await no(() => t.perform("tok-j_noa", { type: "foundSeats", answer: "mine", skip: NOA }));
  check("Claim with nothing checked is refused, in words", /Check at least one seat/.test(none ?? ""), none);
  const both = await Promise.allSettled([1, 2].map(() => t.perform("tok-j_noa", { type: "foundSeats", answer: "mine", skip: [NOA[3]] })));
  check("a double tap claims once", both.filter((x) => x.status === "fulfilled").length === 1 && (await t.loadState()).seatClaims?.length === 3, both);
  at = await theirsAnywhere("tok-j_noa", "j_noa");
  check("the three checked seats are theirs, in the directory too", at.directory && at.yours && at.cards === 3 && at.count === 1, at);
  me = await meOf("tok-j_noa");
  check("the unchecked one is never offered again, and stays on file as it was", !me.foundSeats?.length && !me.seatAsk && !(await holder("e_noa_4")) && (await t.loadState()).notMine.j_noa.includes("e_noa_4"), me.foundSeats);
  check("each claim is logged with how they were shown to be that person", (await t.loadState()).seatClaims!.every((c) => c.how === "email" && c.memberId === "j_noa"));

  console.log("\nAn admin undoes a claim");
  const undo = { type: "names" as const, op: "undo" as const, engagementId: NOA[0], memberId: pub("j_noa") };
  check("only an admin can", !!(await no(() => t.perform("tok-view", undo))));
  await t.perform("tok-admin", undo);
  check("the seat reads as it was on file", !(await holder("e_noa_1")) && !(await t.buildView("tok-j_noa")).companies.flatMap((c) => c.engagements).some((e) => e.id === NOA[0] && e.yours));
  check("the member isn't offered it again, and the log says it was undone", !(await meOf("tok-j_noa")).foundSeats?.length && !!(await t.loadState()).seatClaims!.find((c) => c.engagementId === "e_noa_1")?.undone);
  check("a second undo changes nothing", /nothing to undo/.test((await no(() => t.perform("tok-admin", undo))) ?? ""));

  await reset();
  await t.perform("tok-j_noa", { type: "foundSeats", answer: "mine", skip: [], seen: NOA.slice(0, 2) });
  me = await meOf("tok-j_noa");
  check("Claim takes only the seats that were on the screen: one found since then still asks", (await t.loadState()).seatClaims?.length === 2 && me.foundSeats?.length === 2 && me.foundSeats.every((f) => NOA.slice(2).includes(f.id)), me.foundSeats);
  await t.perform("tok-j_noa", { type: "foundSeats", answer: "notMine", seen: [NOA[2]] });
  me = await meOf("tok-j_noa");
  check("and None are mine answers for those alone", me.foundSeats?.length === 1 && me.foundSeats[0].id === NOA[3], me.foundSeats);

  console.log("\nHide my name on my seats");
  {
    const hide = (nameHidden: boolean, more = {}) => t.perform("tok-j_noa", { type: "settings", nameHidden, ...more });
    const hidden = async () => { const s = await t.loadState(); return !!s.profiles.j_noa?.nameHidden && !!s.namesHidden?.includes("j_noa") && (await meOf("tok-j_noa")).nameHidden === true; };
    await hide(true);
    check("on is kept", await hidden());
    const old = await hide(false);
    check("an older page or draft that says off changes nothing, and says so", (await hidden()) && /still hidden/.test(old.message), old);
    await hide(false, { tapped: "yes" });
    check("nor does anything but the member's own tap", await hidden());
    await hide(false, { tapped: true });
    check("the member's own tap turns it off", !(await hidden()) && !(await t.loadState()).profiles.j_noa?.nameHidden);
    // The directory switch, with the name hidden: its answer never says members see the name.
    const dir = (fractionals: boolean) => t.perform("tok-j_noa", { type: "settings", fractionals }).then((r) => r.message);
    check("the directory switch on, with the name showing: in, and members see the name", /You're in the Fractionals directory\. Members see your name/.test(await dir(true)));
    await hide(true);
    const still = await dir(true);
    check("on, with the name hidden: it says they stay out, never that members see the name", still === "You stay out of the Fractionals directory while your name is hidden." && (await hidden()), still);
    check("off, with the name hidden: out", /^You're out of the Fractionals directory\./.test(await dir(false)));
    await dir(true);
    const back = (await hide(false, { tapped: true })).message;
    check("the name shown again, the directory on: both are said", back === "Your name shows on your seats and in the Fractionals directory.", back);
    await dir(false);
    await hide(true);
    const seatsOnly = (await hide(false, { tapped: true })).message;
    check("the name shown again, the directory off: the seats alone", seatsOnly === "Your name shows on your seats again.", seatsOnly);
    await T.mutate((s) => { delete s.profiles.j_noa.fractionals; delete s.profiles.j_noa.partnersOff; });
    const src = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
    for (const f of ["app/post/settings/SettingsPage.tsx", "app/post/PartnersSwitch.tsx"]) check(`${f.split("/").pop()}: the directory switch asks before a hidden name shows`, /fractionals === true && !(?:ui\.)?me\.nameHidden/.test(src(f)) && /<AskShowName/.test(src(f)));
    const off = ["app/post/fractionals/FractionalsPage.tsx", "app/post/settings/SettingsPage.tsx", "app/post/PartnersSwitch.tsx", "app/post/seatsPage/YourSeats.tsx"].map((f) => [f, [...src(f).matchAll(/nameHidden: (?:false|!)[^}]*\}/g)].map((x) => x[0])] as const);
    check("every switch that shows it On sends the tap", off.every(([, l]) => l.length > 0 && l.every((x) => /, tapped: true \}/.test(x))), off);
    const auto = src("app/onboard/AutoSetup.tsx");
    check("set-up's lists of seats to claim have the box, saved first", [...auto.matchAll(/<FoundSeats me=\{me\}[^>]*/g)].length === 2 && [...auto.matchAll(/<FoundSeats me=\{me\}[^>]*/g)].every((x) => /hide=\{hideBox\} beforeClaim=\{saveHide\}/.test(x[0])));
    const sheet = src("app/post/rnlink/RnReview.tsx");
    check("so does the Revenue Nomad review in set-up", /<RnSheet\s+hide=\{hideBox\}\s+beforeClaim=\{saveHide\}/.test(auto) && sheet.indexOf("await beforeClaim()") > 0 && sheet.indexOf("await beforeClaim()") < sheet.indexOf('op: "add"') && /\? hide : null/.test(sheet));
  }

  await reset();
  await t.perform("tok-j_noa", { type: "foundSeats", answer: "notMine" });
  check("None are mine: nothing is theirs, nothing is asked again", nobody(await theirsAnywhere("tok-j_noa", "j_noa")) && !(await meOf("tok-j_noa")).foundSeats?.length);

  console.log("\nThe same name with another email");
  await reset();
  me = await meOf("tok-j_fake");
  const raw = JSON.stringify({ f: me.foundSeats, a: me.seatAsk, c: me.claimed });
  check("told only that there may be seats: no company, seat or count", !me.foundSeats?.length && me.seatAsk?.step === "name" && !NAMES.some((n) => raw.includes(n)) && !/\d/.test(JSON.stringify(me.seatAsk)), raw);
  check("nothing is theirs", nobody(await theirsAnywhere("tok-j_fake", "j_fake")));
  check("the list can't be claimed by calling it", !!(await no(() => t.perform("tok-j_fake", { type: "foundSeats", answer: "mine" }))));
  check("an address nobody confirmed proves nothing", (await meOf("tok-j_unproven")).seatAsk?.step === "name" && !(await meOf("tok-j_unproven")).foundSeats?.length);
  const setCell = await no(() => t.perform("tok-j_fake", { type: "set", entity: "engagement", id: NOA[0], field: "operator", value: "Noa Fennick" } as never));
  check("naming themselves on the seat directly doesn't claim it", !(await holder("e_noa_1"))?.memberId, setCell);
  const q = await t.perform("tok-j_fake", { type: "claimSeat", engagementId: NOA[0] });
  check("This is me on one seat waits for an admin", /admin checks/i.test(q.message) && !(await holder("e_noa_1")) && nobody(await theirsAnywhere("tok-j_fake", "j_fake")), q.message);

  console.log("\nThe code");
  await reset();
  await sc.sendSeatCodes("j_fake");
  await settle();
  check("the code goes to the address on file, never to the asker", mail.length === 1 && mail[0].to === "noa@fennickco.test" && !NAMES.some((n) => mail[0].text.includes(n)), mail);
  await sc.sendSeatCodes("j_ira");
  await settle();
  const [a1, a2] = [(await meOf("tok-j_fake")).seatAsk, (await meOf("tok-j_ira")).seatAsk];
  check("with no address on file nothing is sent, and the member sees the same", mail.length === 1 && JSON.stringify(a1) === JSON.stringify(a2) && a1?.step === "code", [a1, a2]);
  const wrongOf = async (tok: string, code = "000000") => t.perform(tok, { type: "seatAsk", op: "code", code });
  const good = codeIn(mail[0]);
  const bad = good === "000000" ? "111111" : "000000";
  const [w1, w2] = [await wrongOf("tok-j_fake", bad), await wrongOf("tok-j_ira", bad)];
  check("a wrong code says the same in both cases", w1.message === w2.message && w1.seatCode === "wrong" && w2.seatCode === "wrong", [w1.message, w2.message]);
  check("someone else can't use the code", (await wrongOf("tok-j_ira", good)).seatCode === "wrong" && !(await meOf("tok-j_ira")).foundSeats?.length);
  for (let i = 0; i < 4; i++) await wrongOf("tok-j_fake", bad);
  check("5 wrong tries end the code, even for the right one", (await wrongOf("tok-j_fake", good)).seatCode === "new" && !(await meOf("tok-j_fake")).foundSeats?.length);
  await sc.sendSeatCodes("j_fake");
  await sc.sendSeatCodes("j_fake");
  await settle();
  const last = codeIn(mail[mail.length - 1]);
  check("a new code replaces the last", mail.length === 3 && (codeIn(mail[1]) === last || (await wrongOf("tok-j_fake", codeIn(mail[1]))).seatCode === "wrong"));
  check("3 codes a day, then it says so", /3 codes today/.test((await no(() => sc.sendSeatCodes("j_fake"))) ?? ""));
  await sc.sendSeatCodes("j_unproven");
  await settle();
  check("one address gets 3 a day whoever asks, and the next asker sees the same step", mail.length === 3 && (await meOf("tok-j_unproven")).seatAsk?.step === "code");
  check("the right code opens the list, and claims nothing by itself", (await wrongOf("tok-j_fake", last)).seatCode === "ok" && (await meOf("tok-j_fake")).foundSeats?.length === 4 && nobody(await theirsAnywhere("tok-j_fake", "j_fake")));
  check("no code or address is kept in the clear", !JSON.stringify((await t.loadState()).seatAsk).includes(last) && !JSON.stringify((await t.loadState()).seatAsk).includes("fennickco"));
  check("nothing about it is in the export", !/"seatAsk"/.test(readFileSync("lib/table.ts", "utf8").match(/export: .*/)?.[0] ?? "") && /seatAsk: _seatAsk/.test(readFileSync("lib/table.ts", "utf8")));

  console.log("\nTwo people, one seat, at once");
  const race = await Promise.allSettled(["tok-j_fake", "tok-j_noa"].map((k) => t.perform(k, { type: "foundSeats", answer: "mine" })));
  const held = await Promise.all(["e_noa_1", "e_noa_2", "e_noa_3", "e_noa_4"].map(async (id) => (await holder(id))?.memberId));
  check("one of them gets the seats, the other is told in words", race.filter((x) => x.status === "fulfilled").length === 1 && new Set(held).size === 1 && !!held[0] && (await t.loadState()).seatClaims!.length === 4, [race, held]);

  await reset();
  await T.mutate((s) => void (((s.grow ??= { invites: [], noMail: [] } as never).noMail ??= []).push(gmk("noa@fennickco.test"))));
  await sc.sendSeatCodes("j_fake");
  await settle();
  check("an address that asked for no more email gets no code, and the member sees the same", mail.length === 0 && (await meOf("tok-j_fake")).seatAsk?.step === "code");
  await T.mutate((s) => void (s.grow!.noMail = []));

  console.log("\nAsk an admin");
  await reset();
  await t.perform("tok-j_fake", { type: "seatAsk", op: "admin" });
  me = await meOf("tok-j_fake");
  check("waiting: no company is named, and nothing is theirs", me.seatAsk?.step === "wait" && !me.claimed?.length && !me.foundSeats?.length && !NAMES.some((n) => JSON.stringify(me.claimed ?? []).includes(n)) && nobody(await theirsAnywhere("tok-j_fake", "j_fake")), me.claimed);
  check("their seats view doesn't mark the companies either", !(await t.buildView("tok-j_fake")).companies.flatMap((c) => c.engagements).some((e) => e.claimWaiting));
  const pend = (await t.loadState()).names!.claims.filter((c) => c.memberId === "j_fake");
  check("each seat is with the admin", pend.length === 4 && pend.every((c) => c.status === "pending"));
  await t.perform("tok-admin", { type: "names", op: "approve", engagementId: NOA[0], memberId: pub("j_fake") });
  me = await meOf("tok-j_fake");
  check("a yes asks Are these yours?, and still claims nothing", me.foundSeats?.length === 4 && !me.seatAsk && nobody(await theirsAnywhere("tok-j_fake", "j_fake")), [me.foundSeats?.length, me.seatAsk]);
  await reset();
  await t.perform("tok-j_ira", { type: "seatAsk", op: "admin" });
  await t.perform("tok-admin", { type: "names", op: "decline", engagementId: pub("e_ira_1"), memberId: pub("j_ira") });
  me = await meOf("tok-j_ira");
  check("a no: never offered again", !me.seatAsk && !me.foundSeats?.length);
  await reset();
  const nope = await t.perform("tok-j_fake", { type: "seatAsk", op: "no" });
  check("Not me: never asked again, and nothing is said about what was there", !(await meOf("tok-j_fake")).seatAsk && !/\d/.test(nope.message));

  console.log("\nClaim links");
  await reset();
  const bare = await t.claimByToken("tok-j_fake", token("e_noa_1"));
  check("someone else's claim link, same name: waits for an admin", bare.waiting && !(await holder("e_noa_1")), bare);
  await reset();
  const kit = await t.claimByToken("tok-j_other", token("e_noa_1"), undefined, undefined, T.claimMailKey("e_noa_1", "noa@fennickco.test"));
  check("even the emailed link, under another name: waits for an admin", kit.waiting && !(await holder("e_noa_1")));
  check("a made-up mark proves nothing", (await t.claimByToken("tok-j_fake", token("e_noa_1"), undefined, undefined, "A".repeat(24))).waiting && (await t.claimByToken("tok-j_fake", token("e_noa_1"), undefined, undefined, T.claimMailKey("e_noa_1", "someone.else@mailbox.test")).catch(() => ({ waiting: true }))).waiting && !(await holder("e_noa_1")));
  await reset();
  const mark = T.claimMailKey("e_noa_1", "noa@fennickco.test");
  const page = await t.claimPage(token("e_noa_1"), null, null, mark);
  check("the emailed link lists every seat with its company", page.person?.seats.length === 4 && page.person.seats.every((x) => !!x.company), page.person?.seats);
  const plain = await t.claimPage(token("e_noa_1"), null, null);
  check("the same link without the mark names no other company", plain.person?.seats.filter((x) => x.company).length! <= 1);
  check("the name to join under is only given with the mark", (await t.seatNameForJoin(token("e_noa_1"), mark)) === "Noa Fennick" && (await t.seatNameForJoin(token("e_noa_1"))) === null);
  await t.activateByToken("tok-j_fake", token("e_noa_1"), { skip: [NOA[3]], pk: mark });
  check("the emailed link's own person claims the checked ones, and the unchecked one is never offered again", (await holder("e_noa_1"))?.memberId === "j_fake" && !(await holder("e_noa_4")) && !(await meOf("tok-j_fake")).foundSeats?.length && (await t.loadState()).seatClaims!.every((c) => c.how === "link"), (await t.loadState()).seatClaims);
  await reset();
  await t.activateByToken("tok-j_fake", token("e_noa_1"), {}).catch(() => null);
  check("activating from a copied link under the same name claims nothing", !(await holder("e_noa_1")) && nobody(await theirsAnywhere("tok-j_fake", "j_fake")));
  await T.mutate((s) => void delete s.ownEmails![KEYS.noa]);
  check("the mark stops when the address on file goes", (await t.seatNameForJoin(token("e_noa_1"), mark)) === null);

  console.log("\nA member's copy of the link: connected at once, the seat waits");
  for (const way of ["activate", "claim"] as const) {
    await reset();
    await T.mutate((s) => {
      s.conversations = []; s.pipeline = {}; s.inviteJoins = [];
      s.seatInvites = [{ by: "m_view", engagementId: "e_noa_1", at: ago(DAY) }, { by: "m_admin", engagementId: "e_noa_2", at: ago(DAY) }];
    });
    const ref = t.inviteCode("m_view");
    const out = way === "activate" ? await t.activateByToken("tok-j_fake", token("e_noa_1"), { ref }) : await t.claimByToken("tok-j_fake", token("e_noa_1"), undefined, ref);
    const conv = async () => (await t.loadState()).conversations ?? [];
    check(`${way}: whoever sent the link is connected with them, and nobody else who invited the person on the seat`, (await conv()).length === 1 && (await conv())[0].a === "m_view" && (await conv())[0].b === "j_fake" && !(await holder("e_noa_1")), { out: out.message, conv: await conv() });
    check(`${way}: nothing earned for the seat`, !(await t.loadState()).ledger.some((l) => l.memberId === "j_fake" || l.memberId === "m_view"), (await t.loadState()).ledger);
    for (let i = 0; i < 40 && !mail.some((m) => m.to === "vic@member.example"); i++) await settle();
    const told = mail.filter((m) => m.to === "vic@member.example").map((m) => m.text.replace(/https?:\S+/g, "")).join(" ");
    const M = await import("../lib/messages");
    const recNow = async (id: string) => { const [sd, st] = [await t.loadSeed(), await t.loadState()]; return M.conversationRec(sd, st, T.memberIndex(sd, st).byId.get(id)!, st.conversations![0]); };
    const rec = await recNow("m_view");
    check(`${way}: the email says they joined, with no seat and no company`, /Noa joined Merlin through your invite/.test(told) && !/claimed|seat|Alderbrook|CFO/i.test(told), told);
    check(`${way}: the inviter's conversation says no more than that either`, !rec.about.companyId && !rec.about.engagementId && !rec.about.company && !rec.about.seat && !rec.about.years && rec.with.first === "Noa" && !/Alderbrook|CFO/.test(JSON.stringify(rec)), rec);
    if (way === "claim") {
      const again = await t.claimByToken("tok-j_fake", token("e_noa_1"), undefined, ref);
      check("the link again: still one conversation, the seat still waits", again.waiting && (await conv()).length === 1, again);
      continue;
    }
    await M.performMessage("tok-view", { type: "message.send", conversationId: (await conv())[0].id, text: "Good to meet you" } as never, "https://post.example.com");
    check("writing to them logs no note to a seat holder in the pipeline", !(await t.loadState()).pipeline?.m_view?.entries?.length, (await t.loadState()).pipeline);
    await t.perform("tok-admin", { type: "names", op: "approve", engagementId: NOA[0], memberId: pub("j_fake") });
    const now = await recNow("m_view");
    check("an admin agrees: the seat is theirs, and the same conversation is about it now", (await holder("e_noa_1"))?.memberId === "j_fake" && (await conv()).length === 1 && now.about.engagementId === NOA[0], now.about);
    check("the invite counts as claimed only now", (await t.loadState()).seatInvites!.find((x) => x.by === "m_view")?.claimedBy === "j_fake");
    await t.perform("tok-admin", { type: "names", op: "undo", engagementId: NOA[0], memberId: pub("j_fake") });
    check("undone: they stay connected, about no seat", (await conv()).length === 1 && !(await recNow("m_view")).about.companyId);
  }
  await reset();
  await T.mutate((s) => { s.conversations = []; s.seatInvites = [{ by: "m_view", engagementId: "e_noa_1", at: ago(DAY) }]; });
  {
    const ref = t.inviteCode("m_view");
    await t.claimByToken("tok-j_other", token("e_noa_1"), undefined, ref);
    check("under another name: no conversation until an admin agrees", !(await t.loadState()).conversations?.length);
    await T.mutate((s) => { s.conversations = []; s.seatInvites = []; });
  }

  console.log("\nSet-up from a profile link");
  {
    // The review lists what is on file (audit.ts), so a name alone is asked there with the same card, and the seats join the list once proven.
    const src = readFileSync(path.join(process.cwd(), "app/onboard/AutoSetup.tsx"), "utf8");
    const review = src.slice(src.indexOf('<main className="as-review"'));
    check("the review asks about a name-only match with the same card, and Looks right stays the one lime button", /<FoundSeats me=\{\{ seatAsk: me\.seatAsk \}\} act=\{act\} quiet /.test(review) && review.indexOf("<FoundSeats") < review.indexOf('className="as-clients"'));
    check("and not again after question 2 asked, unless a code is on its way", /!askedSeats \|\| me\.seatAsk\?\.step === "code"/.test(review));
    const { auditProposal } = await import("../app/onboard/audit");
    const { deriveAll } = await import("../app/post/model");
    const clients = async () => {
      const v = await t.buildView("tok-j_fake");
      return auditProposal(deriveAll(v.companies), v.me!, { link: "https://www.linkedin.com/in/noa-fennick-example" }).clients.filter((c) => c.kind === "found").length;
    };
    await reset();
    check("before the proof the list has none of them", (await clients()) === 0);
    await t.perform("tok-j_fake", { type: "seatAsk", op: "admin" });
    await t.perform("tok-admin", { type: "names", op: "approve", engagementId: NOA[0], memberId: pub("j_fake") });
    check("proven, all four are on it, and nothing is theirs until Looks right", (await clients()) === 4 && nobody(await theirsAnywhere("tok-j_fake", "j_fake")), await clients());
  }

  await reset();
  await T.mutate((s) => void (s.names = { hide: false } as never));
  check("pages open on a state whose name settings hold no claims yet", !!(await t.buildView("tok-j_fake")).me);
  await reset();

  console.log("\nA seat typed by hand");
  await reset();
  const before = (await t.loadState()).engagements.length;
  const add = (tok: string, name: string, operator: string) => t.perform(tok, { type: "add", company: name, newEngagement: true, engagementFields: { operator, function: "Finance", role: "Fractional CFO", start: "2025-02", status: "Active" }, operatorMemberId: "me" } as never);
  const typed = await add("tok-j_fake", "Alderbrook Labs", "Noa Fennick");
  check("one on file under the same name waits for an admin, with no second seat", /admin checks/i.test(typed.message) && (await t.loadState()).engagements.length === before && !(await holder("e_noa_1")) && nobody(await theirsAnywhere("tok-j_fake", "j_fake")), typed.message);
  check("and says nothing of the other companies", !NAMES.some((n) => typed.message.includes(n)), typed.message);
  check("the code is still offered for the rest", (await meOf("tok-j_fake")).seatAsk?.step === "name", (await meOf("tok-j_fake")).seatAsk);
  const own = await add("tok-j_noa", "Alderbrook Labs", "Noa Fennick");
  check("the person it is on file for claims it by typing it", (await holder("e_noa_1"))?.memberId === "j_noa" && (await t.loadState()).engagements.length === before, own.message);
  const late = await add("tok-j_fake", "Alderbrook Labs", "Noa Fennick");
  check("one a member of the same name holds waits for an admin too", /admin checks/i.test(late.message) && (await holder("e_noa_1"))?.memberId === "j_noa", late.message);
  const free = await add("tok-j_fake", "Glenhollow Homes", "Noa Fennick");
  check("a seat of their own elsewhere is added as always", !/admin checks/i.test(free.message), free.message);

  console.log("\nMembers from before the asking began");
  {
    const vic = async (id: string) => {
      const [seed, st] = await Promise.all([t.loadSeed(), t.loadState()]);
      return fr.fractionalRecords(seed, st, t.memberByToken(seed, "tok-view", st)!).filter((r) => r.memberId === pub(id));
    };
    const counts = async () => t.seatKeepCounts(await t.loadSeed(), await t.loadState());
    const old = (id: string, also?: (s: never) => void) => T.mutate((s) => { for (const m of s.members) if (m.id === id) delete m.asks; also?.(s as never); });
    await reset();
    check("nobody but Uma is from before: her seat counts as kept, nobody goes back to being asked", JSON.stringify(await counts()) === JSON.stringify({ keep: 1, byEmail: 0, asked: 0, askedSeats: 0 }), await counts());
    await old("j_noa");
    const kept = await vic("j_noa");
    check("signed in with the address on file: the four seats stay on their card, once", kept.length === 1 && kept[0].seats.length === 4 && kept[0].onMerlin, kept);
    check("and they are still asked to say which are theirs", (await meOf("tok-j_noa")).foundSeats?.length === 4);
    check("counted as kept by email", JSON.stringify(await counts()) === JSON.stringify({ keep: 2, byEmail: 1, asked: 0, askedSeats: 0 }), await counts());
    await reset();
    await old("j_fake");
    check("only the name put them there: off the card, nothing listed, asked by name", !(await vic("j_fake")).length && !(await meOf("tok-j_fake")).foundSeats?.length && (await meOf("tok-j_fake")).seatAsk?.step === "name");
    const c = await counts();
    check("counted as going back to being asked, with their seats", c.asked === 1 && c.askedSeats === 4 && c.keep === 1, c);
    await reset();
    await t.perform("tok-j_noa", { type: "foundSeats", answer: "mine", skip: NOA.slice(1) }, "https://post.example.com");
    await old("j_noa", (s: { notMine: object; ownEmails: object; seatAsk: object }) => { s.notMine = {}; s.ownEmails = {}; s.seatAsk = {}; });
    const part = await vic("j_noa");
    check("one who had claimed part of a record keeps the rest on their card, and is asked about it", part.length === 1 && part[0].seats.length === 4 && (await meOf("tok-j_noa")).foundSeats?.length === 3, [part, (await meOf("tok-j_noa")).foundSeats]);
  }

  console.log("\nThe address is on one seat of the record only");
  for (const way of ["card", "link"] as const) {
    await reset();
    await T.mutate((s) => {
      s.ownEmails = {};
      s.values[`${starterPersonId("e_noa_3")}.email`] = { value: "noa@fennickco.test", by: STARTER_BY, at: ago(9 * DAY), status: "live" };
    });
    if (way === "card") await t.perform("tok-j_noa", { type: "foundSeats", answer: "mine" }, "https://post.example.com");
    else await t.activateByToken("tok-j_noa", token("e_noa_1"), {});
    const vals = (await t.loadState()).values;
    check(`claiming all from the ${way} takes every seat, though each one taken leaves that record`, ["e_noa_1", "e_noa_2", "e_noa_3", "e_noa_4"].every((id) => vals[`${id}.operator`]?.memberId === "j_noa" || vals[`${id}.operator`]?.by === "j_noa"), vals);
  }

  console.log("\nMerlin's own records");
  await reset();
  const uma = await t.buildView("tok-j_uma");
  check("a member from before keeps the seat Merlin's records name them on", uma.companies.flatMap((c) => c.engagements).some((e) => e.id === pub("e_uma_1") && e.yours) && !uma.me!.foundSeats?.length && !uma.me!.seatAsk);
  const w = await t.joinMember("Wren Halloway", "wren.new@mailbox.test", null, "9.9.9.9");
  const wren = await t.buildView(w.token);
  check("someone who joins now under a name in Merlin's records holds nothing by it, and is asked", !wren.companies.flatMap((c) => c.engagements).some((e) => e.yours) && wren.me!.seatAsk?.step === "name", wren.me!.seatAsk);
}
let gmk: (e: string) => string;
import("../lib/grow")
  .then((g) => ((gmk = g.mailKey), main()))
  .catch((e) => (failures++, console.log("FAIL the suite stopped", e)))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
