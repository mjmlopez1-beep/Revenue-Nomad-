/**
 * Whose full name a member sees (owner, Dec 23, 2026: "Yes full names"): members who are connected, where both took
 * part. Made-up people only, in process.
 *
 *   npx tsx scripts/test-fullnames.mts
 *
 *  1. Every reason two are connected, read from both sides; a referral nobody took and a team-up nobody answered give no name away.
 *  2. Hiding a name, leaving the directory, a block either way and a closed account end it, and the seat row keeps its own rule.
 *  3. A request to connect: short while it waits, the same after "Not now", full on both sides after a yes.
 *  4. One name on every page for the same pair, and the words where the member chooses.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildWorld } from "./networkWorld.mts";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const dir = mkdtempSync(path.join(tmpdir(), "rn-fullnames-"));
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RESEND_API_KEY: "test-key", RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_GOOGLE: "1", RN_PATHS: "on", RN_UI3: "on", RN_BILLING: "1", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_ID_SECRET: "fullnames-test-id-secret",
  STRIPE_SECRET_KEY: "sk_test_fullnames", STRIPE_WEBHOOK_SECRET: "whsec_fullnames", STRIPE_PRICE_MONTH: "price_month_fullnames", STRIPE_PRICE_YEAR: "price_year_fullnames",
});
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `: ${JSON.stringify(got)?.slice(0, 700)}`}`);
};
/* eslint-disable @typescript-eslint/no-explicit-any */
const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();


const st = buildWorld(dir, { export: "classic" }).state as any;
const HUB = "mem_hub";
const PEOPLE = { mem_mut: "Mo Mutmade", mem_inv: "Ina Invmade", mem_byi: "Bly Colmade", mem_new: "Rae Newmade", mem_to: "Ola Outmade", mem_got: "Gus Gotmade", mem_took: "Tess Tookmade", mem_tea: "Tia Teammade", mem_tme: "Tom Teamwell", mem_end: "Enzo Endmade", mem_dec: "Dee Decmade", mem_two: "Tilly Twomade", mem_way: "Wynn Waitmade", mem_nay: "Nico Notmade", mem_ask: "Asa Askmade", mem_non: "Noa Nonemade", mem_all: "Ali Allmade" } as Record<string, string>;
st.members = [...(st.members ?? []).filter((m: any) => !PEOPLE[m.id]), ...Object.entries(PEOPLE).map(([id, name]) => ({ id, name, email: `${id}@example.com`, token: `tok-${id}`, title: "Fractional CMO", at: ago(60) }))];
st.seen = { ...(st.seen ?? {}), ...Object.fromEntries([HUB, ...Object.keys(PEOPLE)].map((id) => [id, new Date().toISOString()])) };
const seedFile = JSON.parse(readFileSync(path.join(dir, "intel-seed.json"), "utf8"));
const co = seedFile.companies[0].id as string;
// Three of them hold a seat on file, so the directory has a record of its own for them.
for (const id of ["mem_mut", "mem_non", "mem_all"]) seedFile.engagements.push({ id: `e_${id}`, companyId: co, verified: true, fields: { source: "Member", operator: PEOPLE[id], role: "Fractional CMO", function: "Marketing", type: "Fractional", status: "Active", start: "2025-03", end: "Ongoing" } });
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seedFile));
const pass = (id: string, by: string, to: string, d: number, status = "new") => ({ id, by, to, companyId: co, from: "record", note: "", at: ago(d), status, opened: false, conversationId: `cv_${id}` });
const team = (id: string, by: string, w: string, d: number, status: string) => ({ id, companyId: co, by, with: w, status, at: ago(d), conversationId: `cv_${id}`, draft: null });
st.peers = {
  passes: [pass("p1", "mem_new", HUB, 9), pass("p2", HUB, "mem_to", 9), pass("p3", "mem_got", HUB, 8, "taken"), pass("p4", HUB, "mem_took", 8, "taken"), pass("p5", "mem_dec", HUB, 7, "declined"), pass("p6", "mem_two", HUB, 30)],
  teams: [team("t1", "mem_tea", HUB, 5, "invited"), team("t2", HUB, "mem_tme", 5, "active"), team("t3", "mem_end", HUB, 5, "ended")],
  circles: [], mutes: {}, seen: {}, invites: [{ id: "iv_1", by: HUB, name: "Ina", at: ago(20), joined: "mem_inv", joinedAt: ago(19) }, { id: "iv_2", by: HUB, name: "Noa", at: ago(20) }],
};
st.grow = { noMail: [], cap: {}, offer: {}, swept: {}, mapSeen: {}, ...(st.grow ?? {}), invites: [{ id: "gi_1", by: "mem_byi", email: "hub@example.com", at: ago(30), collab: true, joined: HUB, joinedAt: ago(29) }],
  // Tilly referred a company nobody took, and is in the member's contacts too: the later reason counts, whichever came first.
  pairs: [{ a: HUB, b: "mem_mut", at: ago(15), files: true }, { a: "mem_two", b: HUB, at: ago(3), files: true }] };
st.profiles = { ...(st.profiles ?? {}), ...Object.fromEntries(Object.keys(PEOPLE).map((id) => [id, { onboarded: true, function: "Marketing", title: "Fractional CMO", ...(id === "mem_all" ? { fractionals: true } : {}) }])), [HUB]: { ...(st.profiles?.[HUB] ?? {}), fractionals: undefined, partnersOff: undefined, nameHidden: undefined } };
st.blocks = {}; st.closures = {};
const talk = (id: string, a: string, b: string) => ({ id, a, b, about: { companyId: "", engagementId: "" }, kind: "partners", messages: [{ id: `${id}m`, by: b, at: ago(2), text: "Hello there" }], readAt: {}, status: "open", createdAt: ago(3) });
st.conversations = Object.keys(PEOPLE).map((id) => talk(`cv${id}`, HUB, id));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(st));
globalThis.fetch = (async () => new Response('{"id":"caught"}', { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;

const t = await import("../lib/table.ts");
const T = t.tableInternals;
const N = await import("../lib/memberName.ts");
const G = await import("../lib/grow.ts");
const M = await import("../lib/messages.ts");
const A = await import("../lib/account.ts");
const P = await import("../lib/peers.ts");
const FR = await import("../lib/fractionals.ts");
const IN = await import("../lib/inbox.ts");
const { linksOf } = await import("../lib/paths/links.ts");
const base = "https://post.example.com";
const seed = await t.loadSeed();
const state = () => t.loadState() as Promise<any>;
const pub = (id: string) => T.pubId(id) as string;
const tok = (id: string) => (id === HUB ? "tok-hub" : `tok-${id}`);
const act = (type: string, by: string, to: string) => G.performGrow(tok(by), { type, member: pub(to) }, base).catch((e: Error) => ({ err: e.message }) as any);
const hubName = T.memberIndex(seed, await state()).byId.get(HUB)!.name as string;
const full = (id: string) => (id === HUB ? hubName : PEOPLE[id]);
const short = (id: string) => N.nameForOthers(full(id), {});
/** How `viewer` reads `id`'s name: "full", "short", or what it says. */
const reads = async (viewer: string, id: string) => {
  const n = T.memberNameById(seed, await state(), id, viewer);
  return n === full(id) ? "full" : n === short(id) ? "short" : n;
};
const both = async (id: string) => `${await reads(HUB, id)}/${await reads(id, HUB)}`;
/** Every place that names `id` to `viewer`, found by their public id in what each page is sent. */
const everywhere = async (viewer: string, id: string) => {
  const s = await state();
  const them = pub(id);
  const out: Record<string, string[]> = {};
  const walk = (x: any, at: string) => {
    if (!x || typeof x !== "object") return;
    if (Array.isArray(x)) return x.forEach((y) => walk(y, at));
    if ((x.id === them || x.memberId === them) && typeof x.name === "string") (out[at] ??= []).push(x.name);
    if (at === "messages" && x.with?.id === them) (out[at] ??= []).push(x.with.name);
    for (const v of Object.values(x)) walk(v, at);
  };
  const v = await P.peersView(tok(viewer));
  walk({ ...v, connected: null }, "peers");
  walk(v!.connected, "connected list");
  walk((await FR.fractionalsView(tok(viewer)))?.records, "fractionals");
  walk(await P.peersHome(tok(viewer)), "home");
  walk(await G.growMap(tok(viewer)), "warm paths");
  const c = s.conversations.find((x: any) => [x.a, x.b].includes(viewer) && [x.a, x.b].includes(id));
  if (c) out.messages = [M.conversationRec(seed, s, T.memberIndex(seed, s).byId.get(viewer)!, c).with.name];
  return out;
};

try {
  console.log("\n1. Every reason, both sides");
  const FULL = { mem_mut: "in each other's contacts", mem_byi: "a Connect invite they joined through", mem_got: "a referral the member took", mem_took: "a referral they took", mem_tme: "a team-up they accepted", mem_end: "a team that ended after they were in it" };
  for (const [id, why] of Object.entries(FULL)) check(`${why}: full names both ways`, (await both(id)) === "full/full", await both(id));
  check("joined from the member's invite: the member sees their full name", (await reads(HUB, "mem_inv")) === "full");
  check("the one who joined reads the inviter by the same list their own Connected list reads", (await reads("mem_inv", HUB)) === (linksOf(seed, await state(), { id: "mem_inv" }).has(HUB) ? "full" : "short"));
  const SHORT = { mem_new: "a referral nobody took yet", mem_to: "a referral they have not taken", mem_dec: "a referral turned down", mem_tea: "a team-up nobody answered", mem_non: "nothing between them, though they write to each other" };
  for (const [id, why] of Object.entries(SHORT)) check(`${why}: short both ways`, (await both(id)) === "short/short", await both(id));
  check("a referral nobody took still counts as a link (the engine's rule is as it was)", linksOf(seed, await state(), { id: HUB }).get("mem_new")?.why === "partner");
  check("an untaken referral with a shared contact as well: full, by the shared contact", linksOf(seed, await state(), { id: HUB }).get("mem_two")?.why === "partner" && (await both("mem_two")) === "full/full", await both("mem_two"));
  check("a third member reads neither in full", (await reads("mem_non", "mem_mut")) === "short" && (await reads("mem_mut", "mem_got")) === "short");
  check("no reader (a public page, an export): the member's own choice alone", T.memberNameFor(seed, await state(), { id: "mem_mut", name: PEOPLE.mem_mut }, null) === "Mo M.");
  check("the member reads their own name in full, whoever they are", (await reads("mem_non", "mem_non")) === "full");
  await T.mutate((s: any) => void (s.peers.passes.find((x: any) => x.id === "p1").status = "taken"));
  check("the referral is taken: full names both ways from then on", (await both("mem_new")) === "full/full", await both("mem_new"));
  const inside = await T.mutate((s: any, sd: any) => {
    const was = T.memberNameById(sd, s, "mem_to", HUB);
    s.peers.passes.find((x: any) => x.id === "p2").status = "taken";
    return [was, T.memberNameById(sd, s, "mem_to", HUB)];
  });
  check("read inside the change that takes it: short before, full after, nothing kept from before", inside.join() === "Ola O.,Ola Outmade" && (await reads(HUB, "mem_to")) === "full", inside);

  console.log("\n2. What ends it");
  const set = (id: string, a: Record<string, unknown>) => t.perform(tok(id), { type: "settings", ...a } as any);
  const said = async (id: string) => (await everywhere(HUB, id)).messages?.[0] ?? null;
  for (const id of ["mem_mut", "mem_got", "mem_tme"]) {
    await set(id, { nameHidden: true });
    check(`${PEOPLE[id].split(" ")[0]} hides their name: short, in Messages too`, (await reads(HUB, id)) === "short" && (await said(id)) === short(id), await said(id));
    await set(id, { nameHidden: false, tapped: true });
    await set(id, { fractionals: false });
    check(`${PEOPLE[id].split(" ")[0]} leaves the directory: short`, (await reads(HUB, id)) === "short");
    await T.mutate((s: any) => void (delete s.profiles[id].fractionals, (s.profiles[id].partnersOff = true)));
    check(`${PEOPLE[id].split(" ")[0]} has the older switch off: short`, (await reads(HUB, id)) === "short");
    await T.mutate((s: any) => void delete s.profiles[id].partnersOff);
    check(`${PEOPLE[id].split(" ")[0]} is back: full again`, (await reads(HUB, id)) === "full");
    const c = (await state()).conversations.find((x: any) => x.b === id).id;
    for (const [who, by] of [["the member blocks them", HUB], ["they block the member", id]] as const) {
      await M.performMessage(tok(by), { type: "message.block", conversationId: c, on: true } as any, base);
      check(`${who}: short both ways, in Messages too`, (await both(id)) === "short/short" && (await said(id)) === short(id), [await both(id), await said(id)]);
      await M.performMessage(tok(by), { type: "message.block", conversationId: c, on: false } as any, base);
    }
    await A.closeAccount(tok(id), { origin: base });
    check("a closed account is not named", !JSON.stringify(await everywhere(HUB, id)).includes(PEOPLE[id]), await everywhere(HUB, id));
    await T.mutate((s: any) => (delete s.closures[id], T.memberIndexReset(), void (s.members.find((m: any) => m.id === id).token = tok(id))));
  }
  check("a test account: short", await (async () => {
    await T.mutate((s: any) => void (s.members.find((m: any) => m.id === "mem_took").test = true));
    const r = (await reads(HUB, "mem_took")) === "short";
    await T.mutate((s: any) => void delete s.members.find((m: any) => m.id === "mem_took").test);
    return r;
  })());
  const tb = src("lib/table.ts");
  check("who held a seat keeps the seat rule: the member's own choice, whoever looks", (tb.match(/out\.v = .*seatHolderName\(s, [mf], me\?\.id\)/g) ?? []).length === 2 && !/out\.v = .*memberNameFor/.test(tb));

  console.log("\n3. A request to connect");
  await act("grow.connect", HUB, "mem_way");
  await act("grow.connect", HUB, "mem_nay");
  const asked = async () => (await P.peersView(tok(HUB)))!.asked!.map((p) => p.name).sort().join();
  check("short while they wait", (await asked()) === "Nico N.,Wynn W." && (await both("mem_way")) === "short/short", await asked());
  await act("grow.connectNo", "mem_nay", HUB);
  check("the same after Not now, on every page", (await asked()) === "Nico N.,Wynn W." && (await both("mem_nay")) === "short/short" && !JSON.stringify([await everywhere(HUB, "mem_nay"), await everywhere(HUB, "mem_way")]).match(/Notmade|Waitmade/), await asked());
  await act("grow.connect", "mem_ask", HUB);
  check("the one asked reads the asker short too", (await P.peersView(tok(HUB)))!.asks!.map((p) => p.name).join() === "Asa A.");
  await act("grow.connect", HUB, "mem_ask");
  check("after the yes: full both ways", (await both("mem_ask")) === "full/full", await both("mem_ask"));
  const bell = async () => (await IN.inboxFor(tok("mem_ask")))!.items.find((x) => x.id === `connect-yes:${pub(HUB)}`)?.line;
  const kept = () => state().then((s) => s.inbox.mem_ask.find((x: any) => x.id === `connect-yes:${pub(HUB)}`).line);
  check("the bell says the full name, and keeps only the short one", (await bell()) === `You and ${hubName} are connected now` && (await kept()) === `You and ${short(HUB)} are connected now`, [await bell(), await kept()]);
  await set(HUB, { nameHidden: true });
  check("the same bell line after they hide: short", (await bell()) === `You and ${short(HUB)} are connected now`, await bell());
  await set(HUB, { nameHidden: false, tapped: true });

  console.log("\n4. One name on every page");
  for (const id of ["mem_mut", "mem_got", "mem_tme", "mem_byi", "mem_tea", "mem_non", "mem_dec", "mem_all"]) {
    const want = T.memberNameById(seed, await state(), id, HUB);
    const at = await everywhere(HUB, id);
    const names = Object.values(at).flat();
    check(`${PEOPLE[id].split(" ")[0]} is ${want} on every page that names them (${Object.keys(at).join(", ")})`, names.length > 1 && names.every((n) => n === want), at);
    check(`${PEOPLE[id].split(" ")[0]} reads the member by one name too`, await (async () => {
      const w = T.memberNameById(seed, await state(), HUB, id);
      return Object.values(await everywhere(id, HUB)).flat().every((n) => n === w);
    })(), await everywhere(id, HUB));
  }
  check("those pages include the directory and Warm Paths", !!(await everywhere(HUB, "mem_mut")).fractionals && !!(await everywhere(HUB, "mem_mut"))["warm paths"] && !!(await everywhere(HUB, "mem_non")).fractionals, Object.keys(await everywhere(HUB, "mem_mut")));
  // Nothing in the server names a member to another past the one helper.
  for (const f of ["messages", "peers", "grow", "growMine", "fractionals", "hiringNow", "pipelineActions", "connectAsk", "pods/index", "paths/index"]) check(`lib/${f}.ts names members through the one helper`, /memberName(For|ById)/.test(src(`lib/${f}.ts`)) && !/nameAsSeenBy|nameForOthers/.test(src(`lib/${f}.ts`)));
  check("the words where they choose: not chosen yet", N.nameShowWords({}) === "Members you're connected with see your full name. Others see your first name and last initial.");
  check("the words stay true for a hidden name and for someone out of the directory", N.nameShowWords({ nameHidden: true }).endsWith("Anywhere else, other members see your first name and last initial.") && N.nameShowWords({ fractionals: false }) === "Other members see your first name and last initial.");
  check("Settings, Privacy says it", /Not chosen yet\. \$\{NOT_CHOSEN_SEE\}/.test(src("app/post/settings/SettingsPage.tsx")));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
