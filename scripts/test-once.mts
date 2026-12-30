/**
 * One tap, one run (lib/once.ts, lib/mailOut.ts): a tap that costs or sends something carries an id, and Merlin answers the same id with its
 * first answer, over a restart too.
 *
 *   npx tsx scripts/test-once.mts        exits 1 on any failure
 *
 * In process on a made-up Merlin (pulseRig.mts) with a mail service of its own that keeps keys as Resend does. No network.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { DAY, WEB, check, count, newDir, ownEnv, say, tok, writeData } from "./pulseRig.mts";

const CHILD = process.env.ONCE_DIR;
const dir = CHILD ?? newDir("once");
const HOUR = 3_600_000;
if (!CHILD)
  writeData(dir, {
    unlocks: {},
    // Frankie is on Free, with credits to spend.
    ledger: [{ id: "l_start", memberId: "mem_free", delta: 20, reason: "gift", ref: "start", at: new Date(Date.now() - 2 * DAY).toISOString() }],
  });
ownEnv(dir);
Object.assign(process.env, { RESEND_API_KEY: "test-key", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_PODS: "1", RN_POD_REACH: "1", RN_PROPOSALS: "1", RN_PROPOSALS3: "1", RN_EVIDENCE: "1", RN_ONCE: "1" });
delete process.env.RN_EMAIL_API_URL;

/* ---------- the mail service: a key it has taken answers again and sends nothing ---------- */
const keys = new Map<string, string>();
const mails: { to: string; key: string; subject: string }[] = [];
let mailDoes: "take" | "lose" | "lose1" | "never" | "refuse" = "take";
let tries = 0;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (String(input) !== "https://api.resend.com/emails") return new Response("{}", { status: 404 });
  tries++;
  if (mailDoes === "never") throw new TypeError("fetch failed");
  if (mailDoes === "refuse") return new Response("{}", { status: 422 });
  const key = new Headers(init?.headers).get("idempotency-key") ?? "";
  const text = String(init?.body);
  if (key && keys.has(key) && mailDoes === "lose") throw new TypeError("fetch failed");
  if (key && keys.has(key)) return keys.get(key) === text ? Response.json({ id: "same" }) : Response.json({ name: "invalid_idempotent_request" }, { status: 409 });
  if (key) keys.set(key, text);
  const b = JSON.parse(text) as { to: string[] | string; subject: string };
  mails.push({ to: String(b.to), key, subject: b.subject });
  // Taken, and its answer lost on the way back.
  if (mailDoes === "lose" || mailDoes === "lose1") throw new TypeError("fetch failed");
  return Response.json({ id: `m${mails.length}` });
}) as typeof fetch;

const T = await import("../lib/table");
const O = await import("../lib/once");
const M = await import("../lib/mailOut");
const { NextRequest } = await import("next/server");
type Ans = { status: number; j: Record<string, unknown> };
const routes = {
  table: (await import("../app/api/table/route")).POST,
  pods: (await import("../app/api/pods/route")).POST,
  proposals: (await import("../app/api/proposals/route")).POST,
  proposals3: (await import("../app/api/proposals3/route")).POST,
};
async function tap(route: keyof typeof routes, body: unknown, id: string | null, who = "vera", ask = false): Promise<Ans> {
  const headers: Record<string, string> = { "content-type": "application/json", origin: "https://post.example.com", cookie: `rn_table=${tok(who)}`, "user-agent": WEB, ...(id ? { "x-rn-once": id } : {}), ...(ask ? { "x-rn-ask": "1" } : {}) };
  const r = await (routes[route] as (r: unknown, c: unknown) => Promise<Response>)(new NextRequest(`https://post.example.com/api/${route}`, { method: "POST", headers, body: JSON.stringify(body) }), undefined);
  return { status: r.status, j: (await r.json().catch(() => ({}))) as Record<string, unknown> };
}
let n = 0;
const newId = () => `once-test-${String(++n).padStart(4, "0")}-abcdef`;
const pub = T.tableInternals.pubId;
const st = () => T.loadState();
const credits = async (who: string) => (await st()).ledger.filter((l) => l.memberId === `mem_${who}`).reduce((a, l) => a + l.delta, 0);
const rows = async (who: string) => (await st()).ledger.filter((l) => l.memberId === `mem_${who}`).length;
const same = (a: Ans, b: Ans) => a.status === 200 && b.status === 200 && (a.j.message ?? null) === (b.j.message ?? null);

/* ---------- after the restart: the same ids in a new process ---------- */
if (CHILD) {
  const ids = JSON.parse(process.env.ONCE_IDS!) as { name: string; route: keyof typeof routes; body: unknown; id: string; who: string; m: unknown }[];
  const before = JSON.stringify([await credits("vera"), await credits("free"), (await st()).benchRates.length, (await st()).proposals?.length]);
  const bad: string[] = [];
  for (const x of ids)
    for (const ask of [true, false]) {
      const r = await tap(x.route, x.body, x.id, x.who, ask);
      if (r.status !== 200 || (r.j.message ?? null) !== x.m) bad.push(`${x.name}${ask ? " asked" : " again"}: ${r.status} ${JSON.stringify(r.j).slice(0, 160)}`);
    }
  const after = JSON.stringify([await credits("vera"), await credits("free"), (await st()).benchRates.length, (await st()).proposals?.length]);
  process.stdout.write(`\nCHILD ${JSON.stringify({ bad, before, after, mails: mails.length })}\n`);
  process.exit(0);
}

const kept: { name: string; route: keyof typeof routes; body: unknown; id: string; who: string; m: unknown }[] = [];
/** The same tap twice with one id, and once more as the page's question; `measure` is what it may change only once. */
async function twice(name: string, route: keyof typeof routes, body: unknown, who: string, measure: () => Promise<unknown>): Promise<Ans> {
  const id = newId();
  const asked = await tap(route, body, id, who, true);
  const start = JSON.stringify(await measure());
  check(`${name}: asked before it ran, the page hears "${O.NOT_SAVED}" and nothing runs`, asked.status === 409 && asked.j.error === O.NOT_SAVED, asked);
  const a = await tap(route, body, id, who);
  const one = JSON.stringify(await measure());
  const b = await tap(route, body, id, who);
  const c = await tap(route, body, id, who, true);
  const end = JSON.stringify(await measure());
  check(`${name}: runs once`, a.status === 200 && one !== start && one === end, { a: [a.status, a.j.error], start, one, end });
  check(`${name}: the second tap and the question get the first answer`, same(a, b) && same(a, c), [a, b, c].map((x) => [x.status, x.j.message ?? x.j.error]));
  kept.push({ name, route, body, id, who, m: a.j.message ?? null });
  return a;
}
const act = (action: Record<string, unknown>) => ({ action });

say("\n1. Credits");
await twice("a rate for the benchmarks", "table", act({ type: "benchRate", function: "Sales", pricing: "Monthly retainer", rate: "$8,000" }), "vera", async () => [(await st()).benchRates.length, await credits("vera")]);
{
  const s = await st();
  check("a rate for the benchmarks: one rate and one credit", s.benchRates.filter((b) => b.by === "mem_vera").length === 1 && (await credits("vera")) === 1, [s.benchRates.length, await credits("vera")]);
}
await twice("unlocking a company", "table", act({ type: "unlock", entity: "company", id: pub("c_juni"), field: "identity" }), "free", async () => [await credits("free"), await rows("free")]);
{
  const before = await credits("free");
  const id = newId();
  const body = act({ type: "unlock", entity: "company", id: pub("c_dun"), field: "identity" });
  const two = await Promise.all([tap("table", body, id, "free"), tap("table", body, id, "free")]);
  check("two taps in the same moment with one id: one run, one answer", same(two[0], two[1]) && before - (await credits("free")) === 3, [two.map((x) => [x.status, x.j.message ?? x.j.error]), before, await credits("free")]);
}

say("\n2. What it adds");
const vera = async () => (await st()).engagements.filter((e) => (e as { by?: string }).by === "mem_vera").length;
await twice("a seat with only a function", "table", act({ type: "add", company: "Coppervale Health", website: "coppervale.example", newEngagement: true, engagementFields: { function: "Sales", operator: "Vera Tran" }, operatorMemberId: "me" }), "vera", async () => [await vera(), await credits("vera")]);
await twice("a new pod", "pods", { op: "start", icp: { industries: ["Energy"] } }, "vera", async () => (await st()).pods?.list.length ?? 0);
await twice("a new proposal", "proposals", { op: "create", title: "Sales leadership", company: "Dunmere Freight" }, "vera", async () => (await st()).proposals?.length ?? 0);
const pid = (await st()).proposals?.[0]?.id ?? "";
await twice("a copy of a proposal", "proposals", { op: "duplicate", id: pid }, "vera", async () => (await st()).proposals?.length ?? 0);

await twice("a proposal started without a call", "proposals3", { op: "blank", companyName: "Alderbrook Labs" }, "vera", async () => [(await st()).proposals?.length ?? 0, (await st()).proposals?.filter((p) => p.p3).length ?? 0]);
{
  const from = (await st()).proposals!.find((p) => p.p3)!.id;
  await twice("a copy of it", "proposals3", { op: "duplicate", id: from }, "vera", async () => [(await st()).proposals!.length, (await st()).proposals!.filter((p) => p.p3).length]);
  // Stopped between the copy and its page: the same tap ends what was left, on the same draft.
  const id = newId();
  const a = await tap("proposals3", { op: "blank", companyName: "Kestrel Bio" }, id);
  await T.tableInternals.mutate((x) => void delete x.proposals!.find((p) => p.client?.company === "Kestrel Bio" || JSON.stringify(p).includes("Kestrel Bio"))!.p3);
  const n0 = (await st()).proposals!.length;
  const b = await tap("proposals3", { op: "blank", companyName: "Kestrel Bio" }, id);
  check("stopped halfway: the same tap ends it on the same draft", a.status === 200 && b.status === 200 && (await st()).proposals!.length === n0 && !!(await st()).proposals!.find((p) => JSON.stringify(p).includes("Kestrel Bio"))!.p3, [b.j.error, n0]);
}

say("\n3. What it sends");
{
  // One invite from Frankie to an address nobody has.
  const a = await twice("an invite by email", "table", act({ type: "grow.invite", email: "renee.oduya@quillfern-post.co", name: "Renee Oduya", how: "send" }), "vera", async () => [mails.length, (await st()).grow?.invites.length ?? 0]);
  check("an invite by email: the words say it was emailed", /^Merlin emailed /.test(String(a.j.message)) && !(await st()).mailOut, [a.j, (await st()).mailOut]);
}
{
  const before = ((await st()).conversations ?? []).reduce((x, c) => x + c.messages.length, 0);
  const body = act({ type: "message.connect", memberId: pub("mem_dana"), text: "Can we compare notes on Dunmere Freight?" });
  const id = newId();
  const a = await tap("table", body, id);
  const b = await tap("table", body, id);
  const after = ((await st()).conversations ?? []).reduce((x, c) => x + c.messages.length, 0);
  check("a note from a screen that gives it no id: one note", a.status === 200 && b.status === 200 && after - before === 1, [a.j.error, b.j.error, before, after]);
}

say("\n4. The mail service gives no answer");
const invite = (email: string, name: string) => act({ type: "grow.invite", email, name, how: "send" });
{
  mailDoes = "lose1";
  const m0 = mails.length;
  const a = await tap("table", invite("kit.moss@quillfern-post.co", "Kit Moss"), newId());
  check("one answer lost: the second try hears it was taken, one email went out and Merlin says so", /^Merlin emailed Kit /.test(String(a.j.message)) && mails.length - m0 === 1 && !(await st()).mailOut, [a.j, mails.length - m0]);
}
{
  mailDoes = "lose";
  const m0 = mails.length;
  const id = newId();
  const a = await tap("table", invite("marcus.bell@quillfern-post.co", "Marcus Bell"), id);
  check("taken, its answer lost: Merlin says it is sending, never that it emailed", a.status === 200 && a.j.message === "Merlin is sending your email.", a.j);
  check("the email is kept, and went out once for two tries", (await st()).mailOut?.length === 1 && mails.length - m0 === 1, [(await st()).mailOut?.length, mails.length - m0]);
  mailDoes = "take";
  check("the scheduler leaves it alone for two minutes", (await M.finishMail()) === 0 && (await st()).mailOut?.length === 1);
  check("then ends it with the same key: nobody gets it twice", (await M.finishMail(Date.now() + 3 * 60_000)) === 1 && !(await st()).mailOut && mails.length - m0 === 1, [(await st()).mailOut, mails.length - m0]);
  const inv = (await st()).grow!.invites.find((i) => i.email === "marcus.bell@quillfern-post.co");
  check("and the invite stands as sent", !!inv?.sent && !inv.queued, inv);
}
{
  mailDoes = "never";
  const a = await tap("table", invite("dale.orr@quillfern-post.co", "Dale Orr"), newId());
  check("the mail service away: the same words, and the email kept", a.j.message === "Merlin is sending your email." && (await st()).mailOut?.length === 1, a.j);
  const m0 = mails.length;
  check("still away: kept", (await M.finishMail(Date.now() + 3 * 60_000)) === 0 && (await st()).mailOut?.length === 1);
  mailDoes = "take";
  const t0 = tries;
  check("after 23 hours it is never tried again, since the key no longer holds", (await M.finishMail(Date.now() + 23.5 * HOUR)) === 0 && tries === t0 && mails.length === m0 && !(await st()).mailOut);
  const inv = (await st()).grow!.invites.find((i) => i.name === "Dale Orr" || i.email === "dale.orr@quillfern-post.co");
  check("and the invite no longer says it was sent", !inv?.sent, inv);
}
{
  mailDoes = "refuse";
  const id = newId();
  const r = await tap("table", invite("vic.lane@quillfern-post.co", "Vic Lane"), id);
  mailDoes = "take";
  check("refused by the mail service: said, and nothing kept", r.status >= 400 && !(await st()).mailOut && !(await st()).onceDone?.mem_vera?.some((x) => x.id === id), [r, (await st()).mailOut]);
  const again = await tap("table", invite("vic.lane@quillfern-post.co", "Vic Lane"), id);
  check("the next tap is a new run, not the old refusal", again.status === 200 || again.j.error !== r.j.error, [r.j, again.j]);
}

say("\n5. What is kept, and how long");
{
  await T.saved();
  const file = readFileSync(path.join(dir, "intel.json"), "utf8");
  const disk = JSON.parse(file) as { onceDone?: Record<string, { id: string; m: string }[]> };
  const all = Object.values(disk.onceDone ?? {}).flat();
  check("the ids are on the disk with the work", kept.every((k) => all.some((x) => x.id === k.id)), all.length);
  check("only Merlin's own words are kept beside them, never an address", !/quillfern-post|compare notes/.test(JSON.stringify(disk.onceDone)));
  check("a request with no id, or a bad one, runs as before and keeps nothing", (await tap("table", act({ type: "unlock", entity: "company", id: pub("c_juni"), field: "identity" }), "x'; bad", "free")).status !== 500 && !JSON.stringify((await st()).onceDone).includes("bad"));
  await T.tableInternals.mutate((s) => {
    const list = (s.onceDone!.mem_vera ??= []);
    for (let i = 0; i < 260; i++) list.push({ id: `filler-filler-${i}`, at: new Date().toISOString(), m: "" });
    list.unshift({ id: "old-old-old-old-old", at: new Date(Date.now() - 25 * HOUR).toISOString(), m: "" });
  });
  await tap("table", act({ type: "benchRate", function: "Marketing", pricing: "Hourly", rate: "$210" }), newId());
  const l = (await st()).onceDone!.mem_vera;
  check("a day, and at most 200 a member", l.length === O.KEEP_MAX && !l.some((x) => x.id.startsWith("old-")), l.length);
}

say("\n6. A restart");
{
  const id = newId();
  const body = act({ type: "benchRate", function: "Finance", pricing: "Monthly retainer", rate: "$9,000" });
  const a = await tap("table", body, id);
  const again = [...kept.filter((k) => k.route === "table" && k.who === "free"), { name: "a rate for the benchmarks", route: "table" as const, body, id, who: "vera", m: a.j.message ?? null }];
  await T.saved();
  const r = spawnSync(process.execPath, ["--import", "tsx", "scripts/test-once.mts"], { cwd: path.resolve(import.meta.dirname, ".."), env: { ...process.env, ONCE_DIR: dir, ONCE_IDS: JSON.stringify(again) }, encoding: "utf8", timeout: 240_000 });
  const line = /CHILD (\{.*\})/.exec(r.stdout)?.[1];
  const o = line ? (JSON.parse(line) as { bad: string[]; before: string; after: string; mails: number }) : null;
  check("a new process answers the same ids with the first answers, and changes nothing", !!o && !o.bad.length && o.before === o.after && o.mails === 0, o ?? r.stderr.slice(-800));
}

say("\n7. An answer goes after its day by itself");
{
  await T.tableInternals.mutate((s) => void ((s.onceDone ??= {}).mem_admin = [{ id: "old-old-old-old-old", at: new Date(Date.now() - 25 * HOUR).toISOString(), m: "" }]));
  const had = (await st()).onceDone!.mem_vera.length;
  await O.sweepOnce();
  check("a member who never taps again has none left, and today's stay", !(await st()).onceDone!.mem_admin && (await st()).onceDone!.mem_vera.length === had, (await st()).onceDone!.mem_admin);
  await T.tableInternals.mutate((x) => void (x.mailOut = [{ key: "invite-export", kind: "invite", ref: "r", by: "mem_vera", at: new Date().toISOString(), to: "someone@made-up.example", subject: "s", text: "t", html: "h" }]));
  const out = JSON.stringify(await T.exportState());
  check("the admin's export has neither the answers nor an email on its way", !/"onceDone"|"mailOut"|invite-export/.test(out) && !!(await st()).onceDone!.mem_vera.length);
  await T.tableInternals.mutate((x) => void delete x.mailOut);
}

say("\n8. RN_ONCE off");
{
  await T.tableInternals.mutate((s) => void (delete s.onceDone, delete s.mailOut));
  delete process.env.RN_ONCE;
  const rate = (f: string, r: string) => act({ type: "benchRate", function: f, pricing: "Hourly", rate: r });
  const id = newId();
  const a = await tap("table", rate("Sales", "$310"), id, "dana");
  const asked = await tap("table", rate("Sales", "$310"), id, "dana", true);
  check("a tap runs, and no id or answer is written down", a.status === 200 && !(await st()).onceDone, [a.j, (await st()).onceDone]);
  check("asked about it later, Merlin says it couldn't check, never that it didn't save", asked.status === 409 && asked.j.error === O.NOT_KNOWN, asked);
  const n0 = await credits("free");
  const two = newId();
  const unlock = act({ type: "unlock", entity: "company", id: pub("c_lark"), field: "identity" });
  const both = await Promise.all([tap("table", unlock, two, "free"), tap("table", unlock, two, "free")]);
  check("two taps in the same moment still run once", same(both[0], both[1]) && n0 - (await credits("free")) === 3, [both.map((x) => [x.status, x.j.message ?? x.j.error]), n0, await credits("free")]);
  mailDoes = "never";
  const lost = await tap("table", invite("noa.reid@quillfern-post.co", "Noa Reid"), newId());
  mailDoes = "take";
  await T.saved();
  check("an email the mail service never took is in no record, and never said to be sent", !(await st()).mailOut && !/^Merlin (emailed|is sending)/.test(String(lost.j.message)) && !readFileSync(path.join(dir, "intel.json"), "utf8").includes("mailOut"), lost.j);
  const m0 = mails.length;
  const went = await tap("table", invite("ola.finch@quillfern-post.co", "Ola Finch"), newId());
  check("one it takes goes out once", /^Merlin emailed Ola/.test(String(went.j.message)) && mails.length === m0 + 1 && !(await st()).mailOut, went.j);
  process.env.RN_ONCE = "1";
}

say("\n9. Gone with the account");
{
  await tap("table", act({ type: "benchRate", function: "Finance", pricing: "Monthly retainer", rate: "$7,000" }), newId(), "dana");
  const had = !!(await st()).onceDone?.mem_dana?.length;
  await T.tableInternals.mutate((s) => void (s.mailOut = [{ key: "k", kind: "invite", ref: "x", by: "mem_dana", at: new Date().toISOString(), to: "a@quillfern-post.co", subject: "", text: "", html: "" }]));
  const { closeAccount } = await import("../lib/account");
  await closeAccount(tok("dana"));
  check("closing an account takes its ids and its waiting emails", had && !(await st()).onceDone?.mem_dana && !(await st()).mailOut?.length, [had, (await st()).mailOut]);
}

rmSync(dir, { recursive: true, force: true });
say(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
