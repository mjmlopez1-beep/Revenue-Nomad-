/**
 * The card Revenue Nomad shows a Merlin member (lib/card, POST /api/v1/integrations/members/card, RN_CARD, off by default).
 *
 *   npx tsx scripts/test-rn-card.mts
 *
 * It checks: off is 404; the keys and the next key; 60 a minute and 10,000 a day with Retry-After; the test key's samples,
 * read with no member data loaded; who counts as a member; the picks, their order and what each plan names; that asking
 * changes nothing but which company is Free's free move today, as Home itself does; that no person, email, phone, pay or
 * who-knows-whom is ever in an answer; a company set aside is gone at once; the lengths; the logos; and that nothing is
 * logged. In process, on the made-up world of scripts/homeLoopWorld.mts.
 */
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { CONNECTIONS, DEALS, ID, PEERS, PICKABLE, TOK, WORLD_UNSET, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";
import { oneDay } from "./oneDay.mjs";
import type { CardCompany, DescribedCompany, MemberCard, OpenCompany } from "../lib/card/types";

await oneDay(4); // the picks are a day's

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 1200)}`}`);
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const dir = mkdtempSync(path.join(tmpdir(), "rn-card-"));
const BASE = "https://merlin.example.com";
const URL_ = `${BASE}/api/v1/integrations/members/card`;
const LIVE = "made-up-live-key-for-the-card-suite-0001";
const NEXT = "made-up-next-key-for-the-card-suite-0002";
const TEST = "made-up-test-key-for-the-card-suite-0003";
const ABOUT = "Makes scheduling software for clinics. It was started by Marcus Bell.";
mkdirSync(path.join(dir, "world"));
writeWorld(path.join(dir, "world"));
// Two accounts more: one that never signed in, one that joined and never proved the address.
const stateFile = path.join(dir, "world", "intel.json");
{
  const s = JSON.parse(readFileSync(stateFile, "utf8"));
  const now = new Date().toISOString();
  s.members = [...(s.members ?? []), { id: "mem_card_unproven", name: "Renee Oduya", email: "renee.card@example.com", title: "Fractional CRO", token: "tok-card-unproven-01", at: now }];
  const seedFile = path.join(dir, "world", "intel-seed.json");
  const sd = JSON.parse(readFileSync(seedFile, "utf8"));
  sd.members.push({ id: "mem_card_never", name: "Dana Whitfield", email: "never.card@example.com", title: "Fractional CFO", token: "tok-card-never-0001" });
  for (const c of sd.companies) c.fields.about = ABOUT;
  writeFileSync(seedFile, JSON.stringify(sd));
  const google = (email: string, status = "ok") => ({ google: { email, status, scopes: [], at: now } });
  s.network = { ...s.network, [ID.TRIAL]: google("Morgan.Work@example.com"), [ID.CALM]: google("shared.card@example.com"), [ID.DAY1]: google("shared.card@example.com"), [ID.FREE]: google("robin.old@example.com", "reconnect") };
  writeFileSync(stateFile, JSON.stringify(s));
}
Object.assign(process.env, worldEnv(path.join(dir, "world"), BASE));
for (const k of [...WORLD_UNSET, "RN_CARD", "RN_CARD_KEY", "RN_CARD_KEY_NEXT", "RN_CARD_TEST_KEY"]) delete process.env[k];
let outside = 0;
globalThis.fetch = (async () => (outside++, new Response("{}", { status: 200 }))) as typeof fetch;

const logged: string[] = [];
for (const k of ["log", "error", "warn", "info"] as const) {
  const was = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    const line = a.map(String).join(" ");
    if (!/^(?:PASS|FAIL|\n)/.test(line)) logged.push(line);
    was(...a);
  };
}

const { POST } = await import("../app/api/v1/integrations/members/card/route");
const K = await import("../lib/card/keys");
const ask = async (body: unknown, key: string | null = LIVE, headers: Record<string, string> = {}) => {
  const r = await POST(new NextRequest(URL_, { method: "POST", headers: { "content-type": "application/json", ...(key === null ? {} : { "x-api-key": key }), ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));
  const text = await r.text();
  return { status: r.status, text, body: JSON.parse(text), retry: r.headers.get("retry-after"), cache: r.headers.get("cache-control") };
};
const emailOf = (k: Who) => `loop-${k.toLowerCase()}@example.com`;
const card = async (email: string) => (await ask({ email })).body as MemberCard;
const P = await import("../lib/card/pick");
const { POST: openPost } = await import("../app/api/pick/route");
const codeIn = (c: CardCompany) => new URL(c.url).searchParams.get("pick") ?? "";
/** The company a card's link opens: its id, or what its code says to the one member it is for. */
const idIn = (c: CardCompany) => new URL(c.url).searchParams.get("c") ?? Object.values(ID).map((m) => P.openPick(codeIn(c), m, Date.now())).find(Boolean) ?? null;
/** The app asking what a code opens, as this member (null: signed out). */
const pick = async (code: unknown, who: Who | null) => {
  const r = await openPost(new NextRequest(`${BASE}/api/pick`, { method: "POST", headers: { "content-type": "application/json", ...(who ? { cookie: `rn_table=${TOK[who]}` } : {}) }, body: JSON.stringify({ code }) }), undefined as never);
  return { status: r.status, body: await r.json() };
};

try {
  console.log("\nOff, and the keys");
  check("off: a link's code opens nothing either, 404", (await pick("x", "NEW")).status === 404);
  check("off: 404, whatever the key", (await ask({ email: emailOf("NEW") })).status === 404);
  process.env.RN_CARD = "1";
  check("on with no key set: still 404", (await ask({ email: emailOf("NEW") }, "")).status === 404);
  process.env.RN_CARD_KEY = "short";
  check("a short key counts as not set", (await ask({ email: emailOf("NEW") }, "short")).status === 404);
  Object.assign(process.env, { RN_CARD_KEY: LIVE, RN_CARD_TEST_KEY: TEST });
  check("no key and a wrong key: 401, never kept", await (async () => {
    const xs = [await ask({ email: "a@example.com" }, null), await ask({ email: "a@example.com" }, "wrong"), await ask({ email: "a@example.com" }, NEXT), await ask({ email: "a@example.com" }, "not set")];
    return xs.every((x) => x.status === 401 && x.cache === "private, no-store");
  })());
  process.env.RN_CARD_KEY_NEXT = NEXT;
  check("while the key changes, the old and the next both work", K.keyKind(LIVE) === "live" && K.keyKind(NEXT) === "next" && K.keyKind(TEST) === "test");
  check("a test key also set as the live key is the test key", K.keyKind(TEST, { RN_CARD_KEY: TEST, RN_CARD_TEST_KEY: TEST }) === "test");
  delete process.env.RN_CARD_KEY_NEXT;

  console.log("\nThe test key's samples");
  const T0 = await import("../lib/card/types");
  const fits = (c: CardCompany): boolean => c.view === "open"
    ? c.name.length <= 60 && (c.description?.length ?? 0) <= 110 && c.facts.length <= 4 && c.facts.every((f) => f.length <= 28) && c.signal.length <= 60
    : c.description.length <= 110 && c.detail.length <= 90;
  const sample = async (who: string) => ask({ email: `${who}@example.com` }, TEST);
  const [three, two, one, zero, longest] = await Promise.all(["three", "two", "one", "zero", "longest"].map(sample));
  check("3, 2, 1 and no companies", same([three, two, one, zero, longest].map((x) => [x.status, x.body.member, x.body.companies.length]), [[200, true, 3], [200, true, 2], [200, true, 1], [200, true, 0], [200, true, 3]]));
  check("the first is open and the rest described", [three, two, one, longest].every((x) => x.body.companies.every((c: CardCompany, i: number) => c.view === (i ? "described" : "open"))));
  check("a sample with no logo and one with no description", three.body.companies[0].logo !== null && one.body.companies[0].logo === null && one.body.companies[0].description === null);
  const L = longest.body.companies as [OpenCompany, DescribedCompany, DescribedCompany];
  check("the longest sample is at every length, never past it", same([L[0].name.length, L[0].description!.length, ...L[0].facts.map((f) => f.length), L[0].signal.length], [60, 110, 28, 28, 28, 28, 60]) && L.slice(1).every((c) => (c as DescribedCompany).description.length === 110 && (c as DescribedCompany).detail.length >= 88) && L.every(fits), L.map((c) => [c.view === "open" ? c.name.length : 0, c.description?.length, c.view === "described" ? c.detail.length : c.signal.length]));
  check("a described sample's link has a code's shape, never a company's", longest.body.companies.slice(1).every((c: CardCompany) => /&pick=sample_\d$/.test(c.url) && !/[?&]c=/.test(c.url)));
  check("no described sample has a logo, as no described company does", [three, two, longest].every((x) => x.body.companies.slice(1).every((c: CardCompany) => c.logo === null)) && longest.body.companies[0].logo.background === "#0F172B");
  check("the samples' logos are files Merlin serves", [three, two, longest].flatMap((x) => x.body.companies as CardCompany[]).every((c) => !c.logo || (c.logo.url.startsWith(`${BASE}/`) && existsSync(path.join(import.meta.dirname, "..", "public", new URL(c.logo.url).pathname)) && /^#[0-9A-F]{6}$/.test(c.logo.background))));
  const lim = await sample("limited");
  const down = await sample("down");
  check("429 and 503, each with Retry-After in seconds", lim.status === 429 && lim.retry === "30" && down.status === 503 && down.retry === "60");
  check("anyone else is not a member, a real member's address included", await (async () => {
    const xs = [await sample("nobody"), await ask({ email: emailOf("NEW") }, TEST), await ask({ email: "constructor@example.com" }, TEST)];
    return xs.every((x) => x.status === 200 && same(x.body, { version: 1, member: false, join_url: `${BASE}/founding` }));
  })());
  const read = readFileSync(path.join(import.meta.dirname, "..", "lib/card/samples.ts"), "utf8");
  check("the samples import nothing of Merlin's but the card's shape", same([...read.matchAll(/from "([^"]+)"/g)].map((m) => m[1]), ["./types"]) && !/import\(/.test(read));
  const route = readFileSync(path.join(import.meta.dirname, "..", "app/api/v1/integrations/members/card/route.ts"), "utf8");
  check("what reads a member is loaded only after the test key was answered", route.indexOf('import("@/lib/card")') > route.indexOf('kind === "test"') && !/from "@\/lib\/(?:card"|table)/.test(route));

  console.log("\nWhat may be asked");
  const bad = [{}, { email: "" }, { email: "not one" }, { email: ["a@example.com", "b@example.com"] }, [{ email: "a@example.com" }], "{", "null", { email: `${"a".repeat(300)}@example.com` }, { email: "a@example.com", pad: "x".repeat(3000) }];
  const said = [];
  for (const b of bad) said.push((await ask(b)).status);
  check("no address, a list, a broken or a big body: 400", said.every((s) => s === 400), said);
  check("only POST is there", Object.keys(await import("../app/api/v1/integrations/members/card/route")).filter((k) => /^[A-Z]+$/.test(k)).join() === "POST");

  console.log("\nHow many");
  K.forgetTurns();
  const D0 = Date.UTC(2026, 0, 5);
  const t = D0 + 10 * 3_600_000 + 15_000;
  const turns = Array.from({ length: K.CARD_PER_MINUTE }, () => K.takeTurn("live", t));
  check("60 a minute pass and the 61st waits for the next minute", turns.every((x) => x === 0) && K.takeTurn("live", t) === 45 && K.takeTurn("live", t + 45_000) === 0);
  check("each key has its own count", K.takeTurn("test", t) === 0);
  K.forgetTurns();
  let n = 0;
  for (let m = 0; n < K.CARD_PER_DAY; m++) for (let i = 0; i < 60 && n < K.CARD_PER_DAY; i++) n += K.takeTurn("live", D0 + m * 60_000) === 0 ? 1 : 0;
  check("10,000 a day pass, the next waits for the new UTC day, and then goes on", K.takeTurn("live", D0 + 86_400_000 - 90_000) === 90 && K.takeTurn("live", D0 + 86_400_000) === 0);
  K.forgetTurns();
  await oneMinute();
  for (let i = 0; i < 60; i++) await ask({ email: "" });
  const over = await ask({ email: emailOf("NEW") });
  check("the 61st request is told 429 with the seconds to wait", over.status === 429 && Number(over.retry) >= 1 && Number(over.retry) <= 60 && over.cache === "private, no-store", over);
  K.forgetTurns();

  const T = await import("../lib/table");
  const I = T.tableInternals;
  const C = await import("../lib/card");
  const { homeDay } = await import("../lib/dayList");
  const W = await import("../lib/card/words");

  console.log("\nWho is a member");
  const seed = await T.loadSeed();
  const st = async () => T.loadState();
  const who = async (e: string) => C.memberOf(seed, await st(), e)?.id ?? null;
  check("the sign-in address, in any case", (await who(emailOf("NEW"))) === ID.NEW && (await who("  LOOP-New@Example.com ")) === ID.NEW);
  check("a connected Google account's address", (await who("morgan.work@example.com")) === ID.TRIAL);
  check("one Google address on two accounts matches nobody", (await who("shared.card@example.com")) === null);
  check("a Google account that needs connecting again matches nobody", (await who("robin.old@example.com")) === null);
  check("an address nobody proved, and one that never signed in, are not members", (await who("renee.card@example.com")) === null && (await who("never.card@example.com")) === null);
  const none = await ask({ email: "nobody.here@example.com" });
  // The member's own switches, as Settings sends them. Each is undone before the next.
  const set = (a: Record<string, unknown>) => T.perform(TOK.TRIAL, { type: "settings", ...a } as never, BASE);
  const reads = async () => [(await ask({ email: emailOf("TRIAL") })).body, (await ask({ email: "morgan.work@example.com" })).body];
  check("a member who has not chosen the directory yet is found", (await reads()).every((b) => b.member === true));
  await set({ fractionals: false });
  check("said no to the Fractionals directory: not a member, word for word, by either address", (await reads()).every((b) => same(b, none.body)), await reads());
  await set({ fractionals: true });
  check("back in the directory: a member again on the next ask", (await reads()).every((b) => b.member === true));
  await set({ nameHidden: true });
  check("hides their name on their seats: not a member, though in the directory", (await reads()).every((b) => same(b, none.body)), await reads());
  await set({ nameHidden: false, tapped: true });
  check("the name shown again: a member again", (await reads()).every((b) => b.member === true));
  {
    const shared = structuredClone(await st());
    shared.profiles[ID.CALM] = { ...shared.profiles[ID.CALM], fractionals: false };
    check("one of two accounts on a shared Google address hides: the address still matches nobody", C.memberOf(seed, shared, "shared.card@example.com") === null);
  }
  check("not a member: only that, and where to join", none.status === 200 && same(none.body, { version: 1, member: false, join_url: `${BASE}/founding` }), none.body);
  const t1 = Date.now();
  await ask({ email: "nobody.here@example.com" });
  check("a quick no still takes its time", Date.now() - t1 >= 240, Date.now() - t1);

  console.log("\nThe picks");
  const stateBefore = JSON.stringify(await st());
  const pro = (await ask({ email: emailOf("NEW") })).body as MemberCard;
  const stateAfter = JSON.stringify(await st());
  const home = (await homeDay(TOK.NEW, "UTC"))!;
  check("a Pro member's card: the shape promised", pro.version === 1 && pro.member === true && /^\d{4}-\d\d-\d\d$/.test(pro.day) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(pro.refresh_after) && Date.parse(pro.refresh_after) > Date.now() && Date.parse(pro.refresh_after) <= Date.now() + 3_600_000 && pro.today_url === `${BASE}/?p=table&sig=${pro.day}` && same(Object.keys(pro), ["version", "member", "day", "refresh_after", "today_url", "companies"]), pro);
  const homeIds = home.picks.map((p) => p.co.id);
  check("the companies are Home's own picks", pro.companies.length === 3 && same(pro.companies.map((c) => idIn(c)).sort(), [...homeIds].sort()), [pro.companies.map(idIn), homeIds]);
  check("the first is named and open, the others described", pro.companies.map((c) => c.view).join() === "open,described,described" && same(Object.keys(pro.companies[0]), ["view", "url", "logo", "name", "description", "facts", "signal", "connection"]) && same(Object.keys(pro.companies[1]), ["view", "url", "logo", "description", "detail"]), pro.companies);
  check("the named company's link is its own, a described one's is a code", pro.companies[0].url === `${BASE}/?sig=${pro.day}&c=${idIn(pro.companies[0])}` && pro.companies.slice(1).every((c) => /^[A-Za-z0-9_-]{86}$/.test(codeIn(c)) && c.url === `${BASE}/?sig=${pro.day}&pick=${codeIn(c)}`), pro.companies.map((c) => c.url));

  check("Pro: what the company does, in its first sentence, with the person in the next one left out", (pro.companies[0] as OpenCompany).description === "Makes scheduling software for clinics.", pro.companies[0]);
  const quiet = async (k: Who) => {
    const a = JSON.stringify(await st());
    const c = await card(emailOf(k));
    return { a, b: JSON.stringify(await st()), c };
  };
  const q = await quiet("TRIAL");
  check("the trial: named and described as Pro is, and asking changes nothing at all", q.a === q.b && q.c.companies[0]?.view === "open" && q.c.companies.length === 3, q.c);
  check("asking for Pro's changed nothing either", stateBefore === stateAfter);

  const f = await quiet("FREE");
  // Without the free move, and without the empty marks it was put beside.
  const strip = (s: string) => {
    const { moves, ...x } = JSON.parse(s) as { moves?: Record<string, Record<string, unknown>> };
    delete moves?.[ID.FREE]?.free;
    const kept = Object.entries(moves ?? {}).filter(([, v]) => Object.values(v).some((y) => Object.keys(y as object).length));
    return JSON.stringify([kept, Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))]);
  };
  check("Free: only which company is today's free move may be settled, as Home does", strip(f.a) === strip(f.b) && f.a !== f.b);
  if (process.env.CARD_SHOW) for (const x of [pro, q.c, f.c]) console.log("\n" + JSON.stringify(x, null, 1));
  const freeHome = (await homeDay(TOK.FREE, "UTC"))!;
  check("Free: the one named is the one Home opens free", f.c.companies.length === 3 && idIn(f.c.companies[0]) === freeHome.picks[0].co.id, [f.c.companies.map(idIn), freeHome.picks.map((p) => p.co.id)]);
  const allNames = new Map([...PICKABLE.map((p) => [I.pubId(p[0]), p[1]] as const), ...DEALS.map((d) => [I.pubId(d[0]), d[1]] as const)]);
  const first = f.c.companies[0] as OpenCompany;
  check("Free: its name is its own, and its About stays in Merlin until it is opened, on the trial too", first.name === allNames.get(idIn(first)!) && first.description === null && (q.c.companies[0] as OpenCompany).description === null, first);

  // The same Free member with Google connected, which knows someone at one company. `home` first: Home settles the day's free move.
  const metAt = (co: string) => {
    const [at, last] = [new Date(Date.now() - 86_400_000).toISOString(), new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10)];
    const person = { key: "vera@made-up.example", email: "vera@made-up.example", name: "Vera Tran", title: "CEO", meetings: 6, months: 3, first: last, last, src: ["calendar"] };
    const data = { at, companies: { [co]: { domain: "made-up.example", meetings: 6, first: last, last, people: [person] } }, unmatched: 0, real: 1 };
    return { google: { email: "robin.now@example.com", status: "ok", scopes: ["https://www.googleapis.com/auth/calendar.events.readonly"], at }, found: at, cal: data, con: data };
  };
  const freeDay = async (net: unknown, home: boolean) => {
    await I.mutate(((x: { network: Record<string, unknown>; moves?: Record<string, { free?: unknown }> }) => {
      if (net) x.network[ID.FREE] = net;
      else delete x.network[ID.FREE];
      delete x.moves?.[ID.FREE]?.free;
    }) as never);
    const homes = home ? (await homeDay(TOK.FREE, "UTC"))!.picks[0].co.id : null;
    return { homes, c: (await card(emailOf("FREE"))).companies };
  };
  const without = await freeDay(null, false);
  const lead = idIn(without.c[0]);
  check("Free, no Google: the card's first company is named", without.c.length === 3 && without.c[0].view === "open", without.c);
  const days = [];
  for (const [co] of PICKABLE) days.push({ co: I.pubId(co), asked: await freeDay(metAt(co), false), after: await freeDay(metAt(co), true) });
  const moved = days.filter((d) => d.after.homes !== lead);
  check("Free with Google: who they know can change Home's free move", moved.length > 0, days.map((d) => [d.co, d.after.homes]));
  check("the card, asked first, has the companies and order it has without Google", days.every((d) => same(d.asked.c.map(idIn), without.c.map(idIn))), days.map((d) => d.asked.c.map(idIn)));
  check("Home settled another by Google: that one never leads the card, and the card's own stays locked and unnamed", moved.every((d) => d.after.c.length === 0), moved.map((d) => d.after.c));
  check("Home settled the same one: the same card", days.filter((d) => d.after.homes === lead).every((d) => same(d.after.c.map(idIn), without.c.map(idIn))));

  const calm = await card(emailOf("CALM"));
  check("nothing fits: a member with no companies", calm.member === true && calm.companies.length === 0, calm);

  console.log("\nWhat never leaves");
  const cards = [pro, q.c, f.c, await card(emailOf("LONG")), await card(emailOf("CAL")), await card(emailOf("DAY1"))];
  const people = [...CONNECTIONS.map((c) => c.l), ...PEERS.map((p) => p.name), "Loopmade", "Whitmade", "Marcus", "Priya", "Lena", "Noor"];
  const every = JSON.stringify(cards);
  check("no person, no email, no phone, no pay", !people.some((p) => every.includes(p)) && !/@/.test(every) && !/\/hr|per month|a month|an hour/i.test(every));
  check("connection is always null", cards.every((c) => c.companies.every((x) => x.view !== "open" || x.connection === null)));
  check("a described company's texts never name it", cards.every((c) => c.companies.every((x) => x.view === "open" || !W.says(`${x.description} ${x.detail}`, [allNames.get(idIn(x)!) ?? "?"], true))));
  check("every text fits, with no long dash, and no bare It or This", cards.every((c) => c.companies.every(fits)) && !/[\u2013\u2014]/.test(every) && !/"(?:It|This|Its) /.test(every));

  console.log("\nA described company's link");
  const ids = [...PICKABLE, ...DEALS].flatMap(([x]) => [x, I.pubId(x)]);
  const bytes = (c: string) => Buffer.from(c, "base64url").toString("latin1");
  check("no id of a described company, inside or public, anywhere in the answer, its code read as bytes too", cards.every((c) => {
    const rest = JSON.stringify({ ...c, companies: c.companies.slice(1) }) + c.companies.slice(1).map((x) => bytes(codeIn(x))).join();
    const all = JSON.stringify(c);
    return !ids.some((x) => rest.includes(x)) && c.companies.slice(1).every((x) => !all.includes(idIn(x)!));
  }));
  const [d1, d2] = f.c.companies.slice(1);
  const code = codeIn(d1);
  check("the member it was made for: that company, signed in", same(await pick(code, "FREE"), { status: 200, body: { c: idIn(d1) } }) && same(await pick(codeIn(d2), "FREE"), { status: 200, body: { c: idIn(d2) } }));
  check("signed out: 401, and nothing about the company", same(await pick(code, null), { status: 401, body: { error: "Sign in first." } }));
  const no = { status: 200, body: { c: null } };
  const flipped = code.slice(0, 40) + (code[40] === "A" ? "B" : "A") + code.slice(41);
  check("another member, a changed code, a sample, a list, none: all the same no", (await Promise.all([pick(code, "NEW"), pick(flipped, "FREE"), pick("sample_2", "FREE"), pick([code], "FREE"), pick(undefined, "FREE"), pick(idIn(d1), "FREE"), pick("x".repeat(5000), "FREE")])).every((x) => same(x, no)));
  const D = Date.UTC(2026, 0, 5);
  const made = (h: number) => P.pickCode(ID.FREE, idIn(d1)!, D + h * 3_600_000)!;
  const opens = (x: string, h: number) => P.openPick(x, ID.FREE, D + h * 3_600_000) === idIn(d1);
  check("it works past midnight UTC, until 06:00, whenever that day it was made", [made(0), made(23.99)].every((x) => opens(x, 1) && opens(x, 24) && opens(x, 29.99) && !opens(x, 30) && !opens(x, 48)));
  check("made twice, it is two codes of one length", made(1) !== made(1) && made(1).length === P.pickCode(ID.NEW, "c", D)!.length);
  const { logoDomain } = T;
  check("the code gives no logo", (await logoDomain(code)) === null && (await logoDomain(idIn(d1)!)) !== null);
  const { returnQuery } = await import("../lib/radar");
  check("it survives the sign-in email", returnQuery(new URL(d1.url).pathname + new URL(d1.url).search) === `&${new URL(d1.url).search.slice(1)}`);
  check("today_url names no company", cards.every((c) => c.today_url === `${BASE}/?p=table&sig=${c.day}`));

  console.log("\nA company set aside");
  const gone = pro.companies[0];
  await T.perform(TOK.NEW, { type: "move", id: idIn(gone)!, op: "snooze" } as never, BASE);
  const after = await card(emailOf("NEW"));
  check("the company is gone on the very next ask", !after.companies.some((c) => idIn(c) === idIn(gone)) && after.companies.length > 0, after.companies.map(idIn));

  console.log("\nThe words");
  const X = T0.TEXT;
  check("cut at a word, marked, never past the length", (() => {
    const s = "Makes scheduling software for the clinics that see patients every day of the week and on most holidays as well, from the first call.";
    const c = W.cutWords(s, X.description);
    return c.length <= X.description && c.endsWith("…") && s.startsWith(c.slice(0, -1)) && /[\s,.]/.test(s[c.length - 1]) && W.cutWords("Alderbrook Labs", 60) === "Alderbrook Labs" && W.cutWords("x".repeat(80), 60) === "";
  })());
  check("a cut never ends on a small word", W.cutWords("Makes tools for the clinics", 20) === "Makes tools…", W.cutWords("Makes tools for the clinics", 20));
  check("every cut from 20 to 110 characters fits", Array.from({ length: 91 }, (_, i) => i + 20).every((m) => W.cutWords("Runs freight lanes across Texas, Ohio and Maine for shippers that move cold goods, and bills them the same day they land there.", m).length <= m));
  const sig = (kind: string, line: string, more: Partial<Parameters<typeof W.signalOf>[0]> = {}) => W.signalOf({ row: { kinds: [kind], lines: [line], sigs: [{ kind, line }] } as never, hiring: false, fn: "Sales", gapUnchecked: false, people: ["Vera Tran"], ...more });
  check("who the member knows, their investor and another member's word are never the signal", ["connection-moved", "member-need", "investor-new-company", "investor-add-on"].every((k) => sig(k, "Raised a Series B · x") === null) && sig("seat-need", "Hired someone you know as VP Sales · x") === null && sig("funding", "Raised a Series B from an investor you worked with · x") === null);
  check("a person, their address, a phone or pay in a signal is never sent", [sig("news", "Named Vera Tran as chair · x"), sig("news", "Write to jobs@example.com · x"), sig("news", "Call 415 555 0100 now · x"), sig("news", "Pays $200/hr for the work · x"), sig("news", "New CEO Marcus Bell · x")].every((x) => x === null));
  check("an open role whose title can't be said is still an open role", sig("role", "Open role: Sales lead, $200/hr · x") === "Has an open Sales role", sig("role", "Open role: Sales lead, $200/hr · x"));
  check("an empty seat Merlin has not checked is only a maybe", sig("gap", "Lists no Sales leader on its team page · x", { gapUnchecked: true }) === "May need a Sales leader" && sig("gap", "Lists no Sales leader on its team page · x") === "Lists no Sales leader on their team page");
  check("a company's own line with a person in it is left out", W.about("Coppervale Health was founded by Vera Tran to help clinics.", []) === null && W.about("Coppervale Health helps clinics run on time. Vera Tran leads the company.", ["Vera Tran"]) === "Coppervale Health helps clinics run on time.");
  check("facts read as promised", same(W.factsOf({ industry: "SaaS", employees: "11–50", revenue: "$5M–$20M", region: null, country: "United States" }), ["SaaS", "11 to 50 people", "$5M to $20M revenue", "United States"]));
  check("described from free facts alone", W.describe({ industry: "SaaS", employees: null, revenue: null, region: "Texas", country: null }) === "A SaaS company in Texas" && W.describe({ industry: null, employees: null, revenue: null, region: null, country: "United States" }) === "A company that fits your ideal client");
  const when = (h: number, m: number, sec = 0) => T0.refreshAfter(Date.UTC(2026, 11, 31, h, m, sec, 500));
  check("ask again in an hour, or at 00:00 UTC when that comes first", when(9, 15) === "2026-12-31T10:15:00Z" && when(22, 59, 59) === "2026-12-31T23:59:59Z" && when(23, 0) === "2027-01-01T00:00:00Z" && when(23, 59, 59) === "2027-01-01T00:00:00Z" && T0.refreshAfter(Date.UTC(2027, 0, 1)) === "2027-01-01T01:00:00Z");
  check("a member's card and the samples say the same time", Math.abs(Date.parse(three.body.refresh_after) - Date.parse(pro.refresh_after)) < 180_000 || new Date().getUTCHours() === 23 || new Date().getUTCHours() === 0);

  console.log("\nThe logos");
  const Lg = await import("../lib/logo");
  const G = await import("../lib/card/logos");
  const { loadSharp } = await import("../lib/picture");
  const sharp = (await loadSharp())!;
  const png = async (svg: string) => new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer());
  const pale = await png('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><path d="M48 8 88 80H8Z" fill="#fff"/></svg>');
  const dark = await png('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><path d="M48 8 88 80H8Z" fill="#123"/></svg>');
  const img = (b: Uint8Array) => ({ body: new Uint8Array(b).buffer as ArrayBuffer, type: "image/png" });
  check("a white logo sits on a dark tile, a dark one on white", (await G.tileFor(img(pale))) === "#0F172B" && (await G.tileFor(img(dark))) === "#FFFFFF");
  check("a file that is no picture sits on white, with no error", (await G.tileFor(img(new Uint8Array([1, 2, 3])))) === "#FFFFFF");
  check("no logo on file: null, never a link to nothing", cards.every((c) => c.companies.every((x) => x.logo === null)));
  const site = createServer((rq, rs) => {
    if (rq.url === "/") return void rs.writeHead(200, { "content-type": "text/html" }).end('<html><head><link rel="icon" sizes="96x96" href="/i.png"></head></html>');
    if (rq.url === "/i.png") return void rs.writeHead(200, { "content-type": "image/png" }).end(Buffer.from(pale));
    rs.writeHead(404).end();
  });
  await new Promise<void>((done) => site.listen(0, "127.0.0.1", done));
  Lg.iconTest.opts = { resolve: async () => ["127.0.0.1"], allow: { loopback: true, port: (site.address() as AddressInfo).port } } as never;
  Lg.iconTest.dir = path.join(dir, "icons");
  process.env.RN_LOGO_LOOKUP = "on";
  Lg.forgetIcons();
  const id = idIn(after.companies[0])!;
  check("a logo Merlin has: the color for behind it", (await G.iconFor(id, 5000)) === "#0F172B");
  check("a slow look-up is left out, not waited for", (await G.iconFor(I.pubId("c_lpnobody"), 5000)) === null);
  // Every company on file has a logo now: the member's next card, worked out again on a new state.
  await T.perform(TOK.NEW, { type: "move", id: idIn(gone)!, op: "undo" } as never, BASE);
  for (const c of pro.companies) await G.iconFor(idIn(c)!, 5000);
  K.forgetTurns();
  const drawn = await card(emailOf("NEW"));
  check("the named company has its logo, and a described one never does, though Merlin has it", drawn.companies.length === 3 && same(drawn.companies[0].logo, { url: `${BASE}/api/logo/${idIn(drawn.companies[0])}`, background: "#0F172B" }) && (await G.iconFor(idIn(drawn.companies[1])!, 5000)) === "#0F172B" && drawn.companies.slice(1).every((c) => c.logo === null && !/api\/logo/.test(JSON.stringify(c))), drawn.companies);
  process.env.RN_LOGO_LOOKUP = "off";
  site.close();
  check("the picture may show on another site only while the card is on", (() => {
    const on = Lg.iconResponse(img(dark)).headers.get("cross-origin-resource-policy");
    delete process.env.RN_CARD;
    const off = Lg.iconResponse(img(dark)).headers.get("cross-origin-resource-policy");
    process.env.RN_CARD = "1";
    return on === "cross-origin" && off === "same-origin";
  })());

  console.log("\nQuiet");
  K.forgetTurns();
  const all = logged.join("\n");
  check("no key, address or company was logged", ![LIVE, NEXT, TEST, "example.com", ...allNames.values()].some((x) => all.includes(x)), logged.slice(0, 5));
  check("nothing outside Merlin was asked", outside === 0, outside);
  // Its own email is not sent: the world has no key for one.
  const { closeAccount } = await import("../lib/account");
  await closeAccount(TOK.NEW);
  check("a closed account is not a member, at once", (await ask({ email: emailOf("NEW") })).body.member === false);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

/** The next 60 requests in one clock minute: waits when fewer than 15 seconds of it are left. */
async function oneMinute() {
  const left = 60_000 - (Date.now() % 60_000);
  if (left < 15_000) await new Promise((r) => setTimeout(r, left + 50));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
