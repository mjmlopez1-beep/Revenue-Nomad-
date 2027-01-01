/**
 * Connect between two members (lib/connectAsk.ts): made-up people, in process, every outgoing request caught.
 *
 *   npx tsx scripts/test-connectreq.mts
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildWorld } from "./networkWorld.mts";
import { oneDay } from "./oneDay.mjs";

await oneDay(1); // "Today" for both of the people compared

const dir = mkdtempSync(path.join(tmpdir(), "rn-connectreq-"));
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RESEND_API_KEY: "test-key", RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_GOOGLE: "1", RN_PATHS: "on", RN_UI3: "on", RN_BILLING: "1", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_ID_SECRET: "connectreq-test-id-secret",
  STRIPE_SECRET_KEY: "sk_test_connectreq", STRIPE_WEBHOOK_SECRET: "whsec_connectreq", STRIPE_PRICE_MONTH: "price_month_connectreq", STRIPE_PRICE_YEAR: "price_year_connectreq",
});
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `: ${JSON.stringify(got)}`}`);
};
const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

const st = buildWorld(dir, { export: "classic" }).state as any;
const PEOPLE = { mem_way: "Wynn Waitmade", mem_nay: "Nico Notmade", mem_yes: "Yara Yesmade", mem_two: "Tully Twomade", mem_off: "Ollie Offmade", mem_end: "Enzo Endmade", mem_six: "Sora Sixmade" } as Record<string, string>;
st.members = Object.entries(PEOPLE).map(([id, name]) => ({ id, name, email: `${id}@example.com`, token: `tok-${id}`, title: "Fractional CMO", at: ago(30) }));
st.seen = { ...(st.seen ?? {}), ...Object.fromEntries(["mem_hub", "mem_jo", "mem_new", ...Object.keys(PEOPLE)].map((id) => [id, new Date().toISOString()])) };
st.integrations = { members: Object.fromEntries(Object.keys(PEOPLE).map((id) => [id, { slack: { url: "https://hooks.slack.com/services/T0/B0/made-up", at: ago(3) } }])), pending: {} };
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(st));

const calls: string[] = [];
globalThis.fetch = (async (u: RequestInfo | URL) => {
  calls.push(String(u));
  return new Response('{"id":"caught"}', { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;

const t = await import("../lib/table.ts");
const T = t.tableInternals;
const G = await import("../lib/grow.ts");
const C = await import("../lib/growCore.ts");
const M = await import("../lib/messages.ts");
const A = await import("../lib/account.ts");
const P = await import("../lib/peers.ts");
const { linksOf } = await import("../lib/paths/links.ts");
const { bothWays } = await import("../lib/paths/opens.ts");
const base = "https://post.example.com";
const tok = (id: string) => (id === "mem_hub" ? "tok-hub" : `tok-${id}`);
const state = () => t.loadState() as Promise<any>;
const pub = (id: string) => T.pubId(id) as string;
const act = (type: string, by: string, to: string) => G.performGrow(tok(by), { type, member: to.startsWith("mem_") ? pub(to) : to }, base).then((x: any) => x, (e: Error) => ({ err: e.message }) as any);
const ask = (by: string, to: string) => act("grow.connect", by, to);
const nope = (by: string, to: string) => act("grow.connectNo", by, to);
const link = async (a: string, b: string) => linksOf(await t.loadSeed(), await state(), { id: a }).get(b);
const bell = async (id: string, start: string) => ((await state()).inbox?.[id] ?? []).filter((e: any) => e.id.startsWith(start));
const set = (id: string, on: boolean) => t.perform(tok(id), { type: "settings", nameHidden: on, tapped: true } as any);

try {
  // Two conversations from before, so there is something to block from. What they sent is not counted below.
  for (const id of ["mem_way", "mem_nay"]) await M.performMessage(tok(id), { type: "message.connect", memberId: pub("mem_hub"), text: "Hi Owen" }, base);
  await new Promise((ok) => setTimeout(ok, 300));
  calls.length = 0;
  console.log("\n1. A request, and a yes");
  const talks = (await state()).conversations?.length ?? 0;
  const a1 = await ask("mem_hub", "mem_yes");
  check("asked: kept, once, with one bell line for the other member", a1.connect === "asked" && (await ask("mem_hub", "mem_yes")).connect === "asked" && (await state()).grow.connects.length === 1 && (await bell("mem_yes", "connect-ask:")).map((e: any) => e.line).join() === "Owen H. wants to connect", a1);
  check("the one asked has it to answer; the one who asked has it as sent", C.asksTo((await state()).grow, "mem_yes").length === 1 && C.asksBy((await state()).grow, "mem_hub").length === 1);
  check("nothing opens before the yes, either way", !(await link("mem_hub", "mem_yes")) && !(await link("mem_yes", "mem_hub")) && !bothWays(await state(), "mem_hub", "mem_yes"));
  check("the yes connects both, both ways", (await ask("mem_yes", "mem_hub")).connect === "connected" && (await link("mem_hub", "mem_yes"))?.why === "asked" && (await link("mem_yes", "mem_hub"))?.why === "asked" && bothWays(await state(), "mem_hub", "mem_yes"));
  check("nothing waits any more; the one who asked hears the yes", !C.asksTo((await state()).grow, "mem_yes").length && !C.asksBy((await state()).grow, "mem_hub").length && !(await bell("mem_yes", "connect-ask:")).length && (await bell("mem_hub", "connect-yes:"))[0]?.line === "You and Yara Y. are connected now", await bell("mem_hub", "connect-yes:"));
  check("asking someone connected answers connected", (await ask("mem_hub", "mem_yes")).connect === "connected" && (await state()).grow.connects.length === 1);
  await ask("mem_hub", "mem_two");
  check("each asked the other: connected at once", (await ask("mem_two", "mem_hub")).connect === "connected" && !!(await link("mem_two", "mem_hub")));
  check("a Not now with nothing to answer does nothing", (await nope("mem_two", "mem_hub")).message === "" && !!(await link("mem_two", "mem_hub")));

  console.log("\n2. Not now is the same as still waiting, everywhere the one who asked can look");
  // Two people asked at once: Wynn never answers, Nico says Not now. Every view of Owen's is read for each, with the person's own name and id taken out, and must be equal.
  const seen = async (id: string) => {
    const s = await state();
    const name = PEOPLE[id];
    const [first, last] = name.split(" ");
    const me = "tok-hub";
    const all = {
      ask: C.askOf(s.grow, "mem_hub", id) ? { yes: !!C.askOf(s.grow, "mem_hub", id)!.yes } : null,
      list: C.asksBy(s.grow, "mem_hub").filter((x) => x.to === id).map((x) => Object.keys(x)),
      link: linksOf(await t.loadSeed(), s, { id: "mem_hub" }).get(id) ?? null,
      bell: (s.inbox?.mem_hub ?? []).filter((e: any) => JSON.stringify(e).includes(first) || e.id.includes(pub(id))),
      view: JSON.stringify(await t.buildView(me)).split(pub(id)).length,
      known: JSON.stringify(await G.knownInvite(me)).split(first).length,
      find: JSON.stringify(await P.joinFind(me, first)).replaceAll(first[0] + last[0], "FL").replaceAll(first.toLowerCase(), "FIRST"),
      home: ((await P.homeNetwork(me, { cos: [], tz: "UTC", nowMs: Date.now() }))?.joins ?? []).filter((j) => j.id === pub(id)),
      out: JSON.stringify((await t.exportState()).grow.connects).includes(id),
    };
    return JSON.stringify(all).replace(/cv[0-9a-f]{16}/g, "CONV").replaceAll(id, "ID").replaceAll(pub(id), "PUB").replaceAll(first, "FIRST").replaceAll(last[0] + ".", "L.");
  };
  const same = async (when: string) => {
    const [w, n] = [await seen("mem_way"), await seen("mem_nay")];
    check(`${when}: the same for both`, w === n, [w, n]);
  };
  const room = async () => C.askRoom((await state()).grow, "mem_hub", Date.now(), { perDay: 5, open: 30 });
  const both = async (when: string) => {
    const r = [await ask("mem_hub", "mem_way"), await ask("mem_hub", "mem_nay")].map((x, i) => JSON.stringify(x).replaceAll(i ? "Nico" : "Wynn", "FIRST"));
    check(`${when}: the same answer, word for word`, r[0] === r[1] && /"asked"/.test(r[0]), r);
  };
  await both("asking");
  await nope("mem_nay", "mem_hub");
  check("Not now: gone for the one who said it", !C.asksTo((await state()).grow, "mem_nay").length && !(await bell("mem_nay", "connect-ask:")).length);
  await same("after Not now");
  await both("asking again");
  check("and asking again reaches nobody", !C.asksTo((await state()).grow, "mem_nay").length && !(await bell("mem_nay", "connect-ask:")).length);
  const list = async () => C.asksBy((await state()).grow, "mem_hub").map((x) => x.to).sort().join();
  check("Waiting has both, and carries no sign of the answer", (await list()) === "mem_nay,mem_way" && !/"no"|"off"/.test(JSON.stringify(C.asksBy((await state()).grow, "mem_hub"))), await list());

  // Everything that takes a waiting request back must take a declined one back too, or what is left would tell.
  const round = async (when: string, away: (id: string) => Promise<unknown>, back: (id: string) => Promise<unknown>, who: string[]) => {
    for (const id of who) await away(id);
    await same(`${when}, away`);
    for (const id of who) await back(id);
    await same(`${when}, back`);
    check(`${when}: neither waits any more`, (await list()) === "", await list());
    await both(`${when}, asked again`);
    await same(`${when}, asked again`);
    check(`${when}: the one who said Not now is still never asked`, !C.asksTo((await state()).grow, "mem_nay").length && !(await bell("mem_nay", "connect-ask:")).length && C.asksTo((await state()).grow, "mem_way").length === 1);
    // The day's room starts over for the next round: only the clock of what was asked moves.
    await T.mutate((s: any) => void s.grow.connects.forEach((x: any) => (x.at = ago(2))));
  };
  await round("the one who asked hides", () => set("mem_hub", true), () => set("mem_hub", false), ["mem_hub"]);
  await round("the two asked hide", (id) => set(id, true), (id) => set(id, false), ["mem_way", "mem_nay"]);
  const block = (on: boolean) => async (id: string) => {
    const c = (await state()).conversations.find((x: any) => [x.a, x.b].includes("mem_hub") && [x.a, x.b].includes(id));
    return M.performMessage("tok-hub", { type: "message.block", conversationId: c.id, on } as any, base);
  };
  await round("the one who asked blocks both", block(true), block(false), ["mem_way", "mem_nay"]);
  await round(
    "both close their account, and restore it",
    (id) => A.closeAccount(tok(id), { origin: base }),
    async (id) => T.mutate((s: any) => (delete s.closures[id], T.memberIndexReset(), void (s.members.find((m: any) => m.id === id).token = `tok-${id}`))),
    ["mem_way", "mem_nay"],
  );

  console.log("\n3. The limits");
  const fill = (n: number, at: string, no: (i: number) => boolean) => T.mutate((s: any) => void (s.grow.connects = [...s.grow.connects.filter((x: any) => !/^mem_x/.test(x.to)), ...Array.from({ length: n }, (_, i) => ({ by: "mem_hub", to: `mem_x${i}`, at, ...(no(i) ? { no: at } : {}) }))]));
  const said = async (n: number, at: string, no: (i: number) => boolean) => (await fill(n, at, no), (await ask("mem_hub", "mem_six")).err ?? "none");
  const day = [await said(5, ago(0.1), () => false), await said(5, ago(0.1), () => true)];
  check("5 new a day, said when it applies, in the same words with 5 waiting or 5 Not now", day[0] === day[1] && /^You can ask 5 people a day to connect\. Ask Sora tomorrow\.$/.test(day[0]), day);
  const wait = [await said(28, ago(9), () => false), await said(28, ago(9), () => true)];
  check("30 waiting, the same", wait[0] === wait[1] && /^30 of your requests are waiting/.test(wait[0]), wait);
  await fill(28, ago(9), () => true);
  await both("asking the two again at the limit");
  await fill(0, "", () => false);
  check("and with room again there is no limit", (await room()) === null);

  console.log("\n4. The one who said Not now changes their mind");
  check("their own Connect connects the two", (await ask("mem_nay", "mem_hub")).connect === "connected" && !!(await link("mem_hub", "mem_nay")));
  await ask("mem_hub", "mem_off");
  await nope("mem_off", "mem_hub");
  await set("mem_hub", true);
  await set("mem_hub", false);
  check("after the request was taken back, theirs is a new request, never a yes nobody gave", (await ask("mem_off", "mem_hub")).connect === "asked" && !(await link("mem_hub", "mem_off")));
  check("and the other's yes to it connects them", (await ask("mem_hub", "mem_off")).connect === "connected");

  console.log("\n5. Blocks, view, closing and deleting");
  await block(true)("mem_nay");
  check("a block stops a connection counting, both ways", !(await link("mem_hub", "mem_nay")) && !(await link("mem_nay", "mem_hub")));
  await block(false)("mem_nay");
  await set("mem_yes", true);
  check("so does hiding", !(await link("mem_hub", "mem_yes")));
  const gone = [await ask("mem_hub", "mem_yes"), await ask("mem_hub", "m_nobody"), await ask("mem_hub", "mem_hub")].map((x) => x.err);
  check("someone out of view, nobody at all and yourself: one answer", new Set(gone).size === 1 && !!gone[0], gone);
  check("a member who hid is told why they can't ask", /^You're hidden/.test((await ask("mem_yes", "mem_hub")).err ?? ""));
  await set("mem_yes", false);
  await ask("mem_hub", "mem_end");
  await ask("mem_end", "mem_six");
  await A.closeAccount("tok-mem_end", { origin: base });
  check("closing takes back what they sent and what waits for them", !(await state()).grow.connects.some((x: any) => [x.by, x.to].includes("mem_end")) && !(await bell("mem_six", "connect-ask:")).length);
  await nope("mem_way", "mem_hub");
  const out = JSON.stringify((await t.exportState()).grow.connects);
  check("the export has connected pairs, and nothing of a Not now or a request that waits", /mem_yes/.test(out) && !/mem_way|"no"|"off"/.test(out), out);
  await T.mutate((s: any, sd: any) => (T.purgeMember(s, sd, "mem_nay", new Date().toISOString()), void T.purgeMember(s, sd, "mem_way", new Date().toISOString())));
  check("deleting an account deletes its requests, answers and connections", !/mem_nay|mem_way/.test(JSON.stringify((await state()).grow.connects)));

  console.log("\n6. Nothing goes out");
  await new Promise((ok) => setTimeout(ok, 300));
  const mails = calls.filter((u) => u === "https://api.resend.com/emails").length;
  const closed = 3;
  console.log(`   ${calls.length} request(s) out: ${mails} email(s), the restore links of the ${closed} accounts closed above. Slack: ${calls.filter((u) => /slack/.test(u)).length}.`);
  check("zero emails and zero Slack alerts for Connect", mails === closed && calls.length === closed, calls);
  check("no conversation is written", (await state()).conversations.length <= talks && !(await state()).conversations.some((c: any) => c.messages.some((m: any) => m.by === "mem_hub")));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
