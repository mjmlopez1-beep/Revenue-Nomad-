/**
 * Undo takes back the one unlock it was tapped on (lib/table.ts undoUnlock, the credits review of Dec 25, 2026).
 *
 * Changes that arrive together are made in one go, so two unlocks of one member often share their millisecond. Undo used to
 * go by member and time: it gave both back and locked one. Each unlock now has an undo id of its own, that names exactly
 * the ledger lines it wrote and exactly what it opened.
 *
 *   npx tsx scripts/test-undo-unlock.mts                                    in process
 *   npm run build && UNDO_PORT=4722 npx tsx scripts/test-undo-unlock.mts    and over HTTP, on a server of its own
 *
 * Forty members a kind, each with two unlocks at the same moment: two paid emails; a paid email and one of Your first
 * reply's free ones; "Open all" and a single email; a company and an email there, and one somewhere else; two companies the
 * trial opens; one of those with a paid email, alone and in one tap. After each: the later one's Undo gives back its own
 * credits, locks what it opened and nothing else; the earlier one's is refused while the later stands; no Undo works twice;
 * a page from before undo ids (it sends the time) still works when one unlock has that time, and is refused when two do;
 * the credits are the ledger's own sum. In process the clock stands still, so every pair shares its millisecond. The
 * server's clock ticks once a second, so there most do, and a restart in between gives nothing away.
 * Every company, person and token is made up (scripts/firstReplyWorld.mts).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { firstReplyEnv, oneDay, writeFirstReplyWorld } from "./firstReplyWorld.mts";
import { ID, WORLD_UNSET } from "./homeLoopWorld.mts";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.UNDO_PORT ?? 0);
const DAY = 86_400_000;
const PAIRS = 40;
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 1200)}`}`);
};
/** One line for many: every one of them holds, or the first few that don't. */
const all = <T,>(name: string, xs: T[], ok: (x: T) => boolean, say: (x: T) => unknown = (x) => x) => check(`${name} (${xs.length})`, xs.length > 0 && xs.every(ok), xs.filter((x) => !ok(x)).slice(0, 3).map(say));

/* ---------- the clock, stopped by hand ---------- */
const RealDate = Date;
let stopped: number | null = null;
const Clock = new Proxy(RealDate, {
  construct: (T, a, N) => Reflect.construct(T, a.length ? a : [stopped ?? RealDate.now()], N === Clock ? T : N) as object,
  get: (T, k) => (k === "now" ? () => stopped ?? RealDate.now() : Reflect.get(T, k)),
}) as DateConstructor;
globalThis.Date = Clock;

/* ---------- the members: each with one pair of unlocks ---------- */
type Item = { entity: "company" | "contact"; ref: string; free?: true };
/** One tap: what it buys (a ledger line each), its credits, and what else it asks for that opens with a company it buys (no line). */
type Tap = { items: Item[]; cost: number; also?: Item[] };
type Kind = { key: string; say: string; plan: "pro" | "trial" | "free"; open: string[]; a: Tap; b: Tap };
const email = (p: string, free?: true): Item => ({ entity: "contact", ref: `${p}.email`, ...(free ? { free } : {}) });
const company = (c: string): Item => ({ entity: "company", ref: `${c}.identity` });
const tap = (cost: number, ...items: Item[]): Tap => ({ items, cost });
/** The person whose email the plan gives free is read from the member's own plan (FREE_ONE, freeOf). */
const FREE_ONE = "(the plan's)";
const TIDE = "c_lptidewater";
const KINDS: Kind[] = [
  { key: "paid", say: "two paid emails", plan: "pro", open: [], a: tap(3, email("p_tom")), b: tap(3, email("p_ana")) },
  { key: "reply", say: "a paid email and a free one", plan: "trial", open: ["c_lpnorthwind", "c_lpbrightline", "c_lpfernhill", "c_lpcobaltrob", "c_lphalcyon", TIDE], a: tap(3, email("p_tide")), b: tap(0, email(FREE_ONE, true)) },
  { key: "bulk", say: "Open all and a single email", plan: "pro", open: [], a: tap(9, email("p_tom"), email("p_ana"), email("p_ivo")), b: tap(3, email("p_tide")) },
  { key: "there", say: "a company and an email there", plan: "free", open: [], a: tap(3, company("c_lphalcyon")), b: tap(3, email("p_ana")) },
  { key: "apart", say: "a company and an email somewhere else", plan: "free", open: [TIDE], a: tap(3, company("c_lphalcyon")), b: tap(3, email("p_tide")) },
  { key: "opens", say: "two companies the trial opens", plan: "trial", open: [], a: tap(0, company("c_lpquarryan")), b: tap(0, company("c_lphalcyon")) },
  { key: "mixed", say: "a company the trial opens and a paid email", plan: "trial", open: [TIDE], a: tap(0, company("c_lphalcyon")), b: tap(3, email("p_tide")) },
  { key: "both", say: "Open all at a company the trial opens, and another company", plan: "trial", open: [], a: { ...tap(3, company("c_lphalcyon"), email("p_ana")), also: [{ entity: "contact", ref: "p_ana.name" }] }, b: tap(0, company("c_lpquarryan")) },
];
type M = { id: string; tok: string; k: Kind; n: number };
const group = (tag: string, k: Kind, n = PAIRS): M[] => Array.from({ length: n }, (_, i) => ({ id: `mem_undo_${tag}_${k.key}_${i}`, tok: `tok-undo-${tag}-${k.key}-${i}-0001`, k, n: i }));
/** In parallel; one right after the other, both ways round (still in the same millisecond); and the ones over HTTP. */
const TOGETHER = KINDS.flatMap((k) => group("t", k));
const IN_ROW = KINDS.flatMap((k) => group("r", k, 6));
const OVER_HTTP = KINDS.flatMap((k) => group("h", k));
const PAID = KINDS[0];
const ALONE = [...group("one", PAID, 12), ...group("late", PAID, 3), ...group("off", PAID, 6), ...group("day", KINDS[3], 4)];
const MIXED = group("mix", KINDS[5], 4);
const EVERYONE = [...TOGETHER, ...IN_ROW, ...OVER_HTTP, ...ALONE, ...MIXED];

function writeUndoWorld(dir: string, t0: number): void {
  writeFirstReplyWorld(dir, t0);
  const iso = (ms: number) => new RealDate(ms).toISOString();
  const [sf, f] = [path.join(dir, "intel-seed.json"), path.join(dir, "intel.json")];
  const seed = JSON.parse(readFileSync(sf, "utf8"));
  const s = JSON.parse(readFileSync(f, "utf8"));
  const bill = {
    trial: { trialStartedAt: iso(t0 - 2 * DAY), trialEndsAt: iso(t0 + 12 * DAY), notices: { trialStartedSeen: iso(t0) } },
    free: { trialStartedAt: iso(t0 - 40 * DAY), trialEndsAt: iso(t0 - 26 * DAY), notices: { trialEndedSeen: iso(t0) } },
    pro: { proUntil: iso(t0 + 20 * DAY), paidSince: iso(t0 - 76 * DAY), interval: "month", trialStartedAt: iso(t0 - 90 * DAY), trialEndsAt: iso(t0 - 76 * DAY), notices: { trialEndedSeen: iso(t0), proWelcomeSeen: iso(t0) } },
  };
  for (const m of EVERYONE) {
    seed.members.push({ id: m.id, name: "Avery Undomade", email: `${m.id}@example.com`, title: "Fractional VP Sales", token: m.tok });
    for (const at of ["profiles", "paths", "network"]) s[at][m.id] = structuredClone(s[at][ID.NEW]);
    s.pipeline[m.id] = structuredClone(s.pipeline[ID.NEW]);
    s.seen[m.id] = iso(t0 - DAY);
    s.billing.members[m.id] = { ...bill[m.k.plan], ...(m.k.plan === "pro" ? { subscriptionId: `sub_${m.id}` } : {}) };
    // What they had open before: a trial's by the plan, on Free a company bought a while ago.
    if (m.k.plan === "trial") (s.planOpens ??= {})[m.id] = Object.fromEntries(m.k.open.map((c) => [c, iso(t0 - DAY)]));
    else
      for (const c of m.k.open) {
        (s.unlocks[`${c}.identity`] ??= []).push(m.id);
        s.ledger.push({ memberId: m.id, delta: -3, reason: "unlock", ref: `${c}.identity`, at: iso(t0 - 60 * DAY) });
      }
  }
  writeFileSync(sf, JSON.stringify(seed));
  writeFileSync(f, JSON.stringify(s));
}

/* ---------- what one member has, read from the state itself ---------- */
/* eslint-disable @typescript-eslint/no-explicit-any */
type Has = { lines: string[]; sum: number; keys: string[]; opens: string[] };
const reader = (s: any): ((id: string) => Has) => {
  const by = new Map<string, Has>();
  const of = (id: string) => by.get(id) ?? (by.set(id, { lines: [], sum: 0, keys: [], opens: Object.keys(s.planOpens?.[id] ?? {}).sort() }), by.get(id)!);
  for (const l of s.ledger) (of(l.memberId).lines.push(`${l.ref} ${l.delta}${l.why ? ` ${l.why}` : ""}`), (of(l.memberId).sum += l.delta));
  for (const [k, who] of Object.entries(s.unlocks) as [string, string[]][]) for (const id of who) of(id).keys.push(k);
  for (const x of by.values()) x.keys.sort();
  return of;
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
type Ans = { ok: boolean; message: string; undo?: string; undoId?: string; me?: any; ledgerNew?: any[]; cells?: any[] };
/** The tap with its free person filled in, as the page sends it, and the refs of the lines it writes. */
const filled = (t: Tap, free: string): Tap => ({ ...t, items: t.items.map((x) => (x.ref.startsWith(FREE_ONE) ? { ...x, ref: `${free}.email` } : x)) });
const actionOf = (t: Tap, pub: (id: string) => string): Record<string, unknown> => {
  const items = [...t.items, ...(t.also ?? [])].map((x) => ({ entity: x.entity, id: pub(x.ref.slice(0, x.ref.lastIndexOf("."))), field: x.ref.slice(x.ref.lastIndexOf(".") + 1) }));
  return items.length > 1 ? { type: "unlockMany", contactPrice: 3, items } : { type: "unlock", contactPrice: 3, ...items[0], ...(t.items[0].free ? { free: true } : {}) };
};
const wrote = (has: Has, t: Tap) => t.items.every((x) => has.lines.some((l) => l.startsWith(`${x.ref} `)));
/** Companies the tap opened in the trial: they cost nothing, so its Undo leaves them open and counted for the day (why "plan"). */
const staysOpen = (t: Tap, i: Item) => i.entity === "company" && t.also !== undefined;
const paidOf = (t: Tap) => t.items.filter((i) => !staysOpen(t, i));
const keptOf = (t: Tap) => t.items.length - paidOf(t).length;
/** The two taps each wrote a line that an Undo could mean, so a time alone names neither. */
const bothCount = (k: Kind) => k.plan !== "trial" || k.key === "reply";
const place = (has: Has, t: Tap) => has.lines.findIndex((l) => l.startsWith(`${paidOf(t)[0]?.ref ?? t.items[0].ref} `));
/** What is left once a tap is taken back: what it paid for gone, with its lines and keys. Companies the trial opened, and everything else, as they were. */
const without = (h: Has, t: Tap): Has => {
  const mine = (x: string) => paidOf(t).some((i) => x === i.ref || x.startsWith(`${i.ref} `) || `${x}.identity` === i.ref);
  // A paid company brings its open roles' facts with it (their keys start with the seat's id, e_<company>): they go too.
  const seat = (k: string) => paidOf(t).some((i) => i.entity === "company" && k.startsWith(`e_${i.ref.slice(2, i.ref.lastIndexOf("."))}.`));
  return { lines: h.lines.filter((l) => !mine(l)), sum: h.sum + t.cost, keys: h.keys.filter((k) => !mine(k) && !seat(k)), opens: h.opens.filter((c) => !mine(c)) };
};

const BASE = "https://post.example.com";
const TOO_LATE = "It's too late to undo that unlock, so it stays yours.";
const AFTER = "You've done more since that unlock, so it stays yours.";
const said = (cost: number, what = "this") => `Your ${cost === 1 ? "credit is" : `${cost} credits are`} back, and ${what} is locked again.`;
/** A tap that opened a trial company too says what locks again: the email alone. */
const saidOf = (t: Tap) => said(t.cost, keptOf(t) ? "the email" : "this");

await oneDay(6);
const t0 = RealDate.now();
const root = mkdtempSync(path.join(tmpdir(), "rn-undo-"));
const dir = path.join(root, "here");
mkdirSync(dir);
writeUndoWorld(dir, t0);
Object.assign(process.env, firstReplyEnv(dir, BASE));
for (const k of WORLD_UNSET) delete process.env[k];
globalThis.fetch = PORT ? globalThis.fetch : ((async () => new Response("{}", { status: 200 })) as typeof fetch);

const T = await import("../lib/table");
const R = await import("../lib/firstReplyServer");
const pub = T.tableInternals.pubId;
const back = new Map([...["p_tom", "p_ivo", "p_cob", "p_fern", "p_ana", "p_tide", "p_map"]].map((p) => [pub(p), p]));
/** Whose email this member's plan gives free now. */
const freeOf = async (m: M): Promise<string> => (m.k.key === "reply" ? (back.get([...(await R.planPeople(m.tok))][0] ?? "") ?? "nobody") : "");
const act = async (m: M, a: Record<string, unknown>): Promise<Ans> => {
  try {
    return { ok: true, ...((await T.perform(m.tok, a as never, BASE)) as object) } as Ans;
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
};
const now = async () => reader(await T.loadState());

async function inProcess(): Promise<void> {
  const free = new Map<string, string>();
  for (const m of [...TOGETHER, ...IN_ROW, ...OVER_HTTP]) if (m.k.key === "reply") free.set(m.id, await freeOf(m));
  check("the members' plans each give an email free", [...free.values()].every((p) => p !== "nobody"), [...new Set(free.values())]);
  frees = free;
  const start = await now();
  const was = new Map(EVERYONE.map((m) => [m.id, structuredClone(start(m.id))]));
  const credits = async (m: M) => (await T.buildView(m.tok)).me!.credits;
  const c0 = new Map<string, number>();
  for (const k of KINDS) for (const g of [TOGETHER, IN_ROW]) for (const m of g.filter((x) => x.k === k).slice(0, 1)) c0.set(k.key, await credits(m));

  // From here the clock is moved by hand: every unlock below is made in one millisecond.
  const at = RealDate.now();
  stopped = at;
  type Done = { m: M; a: Tap; b: Tap; ra: Ans; rb: Ans };
  const both = async (m: M): Promise<Done> => {
    const [a, b] = [filled(m.k.a, free.get(m.id)!), filled(m.k.b, free.get(m.id)!)];
    const [ra, rb] = await Promise.all([act(m, actionOf(a, pub)), act(m, actionOf(b, pub))]);
    return { m, a, b, ra, rb };
  };
  const inRow = async (m: M): Promise<Done> => {
    const [a, b] = [filled(m.k.a, free.get(m.id)!), filled(m.k.b, free.get(m.id)!)];
    // Both ways round. An email waits for its company, so that pair has one way only.
    if (m.n % 2 && m.k.key !== "there") {
      const rb = await act(m, actionOf(b, pub));
      return { m, a, b, rb, ra: await act(m, actionOf(a, pub)) };
    }
    const ra = await act(m, actionOf(a, pub));
    return { m, a, b, ra, rb: await act(m, actionOf(b, pub)) };
  };
  const pairs = await Promise.all(TOGETHER.map(both));
  const rows: Done[] = [];
  for (const m of IN_ROW) rows.push(await inRow(m));

  for (const k of KINDS)
    for (const [how, xs] of [["at once", pairs.filter((x) => x.m.k === k)], ["one after the other, both ways round", rows.filter((x) => x.m.k === k)]] as const) {
      console.log(`\n${k.say}, ${how}`);
      let has = await now();
      all("both open", xs, (x) => x.ra.ok && x.rb.ok && wrote(has(x.m.id), x.a) && wrote(has(x.m.id), x.b), (x) => [x.m.id, x.ra.message, x.rb.message, has(x.m.id)]);
      const lines = (await T.loadState()).ledger.filter((l) => xs.some((x) => x.m.id === l.memberId) && l.at === new RealDate(at).toISOString());
      check(`all in the same millisecond (${lines.length} lines)`, lines.length === xs.length * (k.a.items.length + k.b.items.length), lines.length);
      all("one that spends answers with its time and an id of its own; one that doesn't has neither", xs, (x) =>
        [[x.a, x.ra], [x.b, x.rb]].every(([t, r]: any) => (t.cost ? !!r.undo && !!r.undoId : !r.undo && !r.undoId)) && (!x.ra.undoId || x.ra.undoId !== x.rb.undoId), (x) => [x.ra.undo, x.ra.undoId, x.rb.undo, x.rb.undoId]);
      const full = new Map(xs.map((x) => [x.m.id, structuredClone(has(x.m.id))]));
      all("the ledger takes both prices", xs, (x) => full.get(x.m.id)!.sum === was.get(x.m.id)!.sum - k.a.cost - k.b.cost, (x) => full.get(x.m.id));
      const later = new Map(xs.map((x) => [x.m.id, place(full.get(x.m.id)!, x.b) > place(full.get(x.m.id)!, x.a) ? ("b" as const) : ("a" as const)]));
      const side = (x: Done, w: "a" | "b") => (w === "a" ? { t: x.a, r: x.ra } : { t: x.b, r: x.rb });
      const last = (x: Done) => side(x, later.get(x.m.id)!);
      const first = (x: Done) => side(x, later.get(x.m.id)! === "a" ? "b" : "a");
      const unchanged = async (name: string, f: (x: Done) => Promise<Ans>, words: string) => {
        const rs = await Promise.all(xs.map(f));
        has = await now();
        all(name, xs.map((x, i) => ({ x, r: rs[i] })), ({ x, r }) => !r.ok && r.message === words && same(has(x.m.id), full.get(x.m.id)), ({ x, r }) => [r.message, has(x.m.id), full.get(x.m.id)]);
      };
      const time = xs.map((x) => x.ra.undo ?? x.rb.undo).find(Boolean);
      if (time && bothCount(k)) {
        await unchanged("a page from before undo ids sends the time two unlocks share: refused, nothing changes", (x) => act(x.m, { type: "undoUnlock", at: time }), TOO_LATE);
      }
      if (time) {
        await unchanged("another member's id takes nothing back", (x) => act(xs[(xs.indexOf(x) + 1) % xs.length].m, { type: "undoUnlock", at: time, undoId: (last(x).r.undoId ?? first(x).r.undoId)! }), TOO_LATE);
      } else await unchanged("neither has an Undo, and the time of a page from before takes nothing back", (x) => act(x.m, { type: "undoUnlock", at: new RealDate(at).toISOString() }), TOO_LATE);
      if (xs.some((x) => first(x).t.cost)) {
        const ys = xs.filter((x) => first(x).t.cost);
        const rs = await Promise.all(ys.map((x) => act(x.m, { type: "undoUnlock", at: first(x).r.undo, undoId: first(x).r.undoId })));
        has = await now();
        all("the earlier one can't be undone while the later stands: refused, nothing changes", ys.map((x, i) => ({ x, r: rs[i] })), ({ x, r }) => !r.ok && r.message === AFTER && same(has(x.m.id), full.get(x.m.id)), ({ x, r }) => [r.message, has(x.m.id), full.get(x.m.id)]);
      }
      const ys = xs.filter((x) => last(x).t.cost);
      if (ys.length) {
        // Beside a company the trial opened, the time names the one that spent: every other member's page is from before undo ids.
        const rs = await Promise.all(ys.map((x, i) => act(x.m, { type: "undoUnlock", at: last(x).r.undo, ...(i % 2 && !bothCount(k) ? {} : { undoId: last(x).r.undoId }) })));
        has = await now();
        all("Undo on the later one: its own credits are back, what it opened is locked, the other stays open and paid", ys.map((x, i) => ({ x, r: rs[i] })), ({ x, r }) =>
          r.ok && r.message === saidOf(last(x).t) && same(has(x.m.id), without(full.get(x.m.id)!, last(x).t)) && wrote(has(x.m.id), first(x).t), ({ x, r }) => [r.message, has(x.m.id), without(full.get(x.m.id)!, last(x).t)]);
        const view = (await T.buildView(ys[0].m.tok))!;
        const sees = (i: Item) => {
          const [id, f] = [pub(i.ref.slice(0, i.ref.lastIndexOf("."))), i.ref.slice(i.ref.lastIndexOf(".") + 1)];
          const co = view.companies.find((c) => c.id === id);
          return i.entity === "company" ? !co?.hidden : view.companies.flatMap((c) => c.people).find((p) => p.id === id)?.cells[f]?.s === "value";
        };
        check("and their own page shows it: the later one locked, the earlier one open, the credits right", !paidOf(last(ys[0]).t).some(sees) && last(ys[0]).t.items.filter((i) => staysOpen(last(ys[0]).t, i)).every(sees) && first(ys[0]).t.items.every(sees) && view.me!.credits === c0.get(k.key)! - first(ys[0]).t.cost, [last(ys[0]).t.items.map(sees), first(ys[0]).t.items.map(sees), view.me!.credits, c0.get(k.key)]);
        const half = new Map(ys.map((x) => [x.m.id, structuredClone(has(x.m.id))]));
        const two = await Promise.all(ys.map((x) => act(x.m, { type: "undoUnlock", at: last(x).r.undo, undoId: last(x).r.undoId })));
        has = await now();
        all("the same Undo again gives nothing", ys.map((x, i) => ({ x, r: two[i] })), ({ x, r }) => !r.ok && r.message === TOO_LATE && same(has(x.m.id), half.get(x.m.id)), ({ x, r }) => [r.message, has(x.m.id)]);
        // Then the earlier one: now nothing came after it. Every other member's page is from before undo ids: one unlock has that time now.
        const zs = ys.filter((x) => first(x).t.cost);
        if (zs.length) {
          const rs = await Promise.all(zs.map((x, i) => act(x.m, { type: "undoUnlock", at: first(x).r.undo, ...(i % 2 ? {} : { undoId: first(x).r.undoId }) })));
          has = await now();
          all("then the earlier one, by its id or by a time only it has now: everything is as before the two", zs.map((x, i) => ({ x, r: rs[i] })), ({ x, r }) =>
            r.ok && r.message === saidOf(first(x).t) && same(has(x.m.id), was.get(x.m.id)), ({ x, r }) => [r.message, has(x.m.id), was.get(x.m.id)]);
        }
      }
      const fs = xs.filter((x) => !last(x).t.cost && first(x).t.cost);
      if (fs.length) all("a free one after a paid one: both stay, and the paid one stays paid", fs, (x) => same(has(x.m.id), full.get(x.m.id)), (x) => has(x.m.id));
      if (k.key === "reply") {
        const s = await T.loadState();
        all("the free one keeps its line, so one of the three is used", xs, (x) => R.freeEmails(s.ledger, x.m.id).length === 1, (x) => R.freeEmails(s.ledger, x.m.id));
      }
    }

  console.log("\nCompanies the trial opens and an email in one tap, then Undo");
  {
    const cos = ["c_lphalcyon", "c_lpquarryan"];
    // The email sits between the companies, so lines of the same tap come after its own.
    const mix: Tap = { ...tap(3, company(cos[0]), email("p_ana"), ...cos.slice(1).map(company)), also: [{ entity: "contact", ref: "p_ana.name" }] };
    const left = async (m: M) => (await T.buildView(m.tok)).me!.proOpens?.left;
    const before = await Promise.all(MIXED.map(left));
    const o = await Promise.all(MIXED.map((m) => act(m, actionOf(mix, pub))));
    const between = await Promise.all(MIXED.map(left));
    all("two companies open for nothing and the email for 3 credits, and the message names the email alone as bought", MIXED.map((m, i) => ({ r: o[i], used: before[i]! - between[i]! })), ({ r, used }) => r.ok && !!r.undoId && used === 2 && /^Unlocked the email for 3 credits\. 2 companies opened\. Free in your trial\./.test(r.message), ({ r, used }) => [r.message, used]);
    const u = await Promise.all(MIXED.map((m, i) => act(m, { type: "undoUnlock", at: o[i].undo, ...(i % 2 ? {} : { undoId: o[i].undoId }) })));
    const after = await Promise.all(MIXED.map(left));
    const has = await now();
    all("Undo, by its id or by its time: the credits are back and the email is locked", MIXED.map((m, i) => ({ m, r: u[i] })), ({ m, r }) => r.ok && r.message === said(3, "the email") && has(m.id).sum === was.get(m.id)!.sum && !has(m.id).keys.includes("p_ana.email"), ({ m, r }) => [r.message, has(m.id)]);
    all("0 of the day's trial opens come back, and the two companies stay open", MIXED.map((m, i) => ({ m, back: after[i]! - between[i]! })), ({ m, back }) => back === 0 && same(has(m.id).opens, [...cos].sort()) && has(m.id).lines.filter((l) => l.endsWith(" plan")).length === 2, ({ m, back }) => [back, has(m.id)]);
    const page = (await T.buildView(MIXED[0].tok)).companies;
    check("and the page shows them open, with the email locked", cos.every((c) => !page.find((x) => x.id === pub(c))!.hidden) && page.flatMap((c) => c.people).find((p) => p.id === pub("p_ana"))?.cells.email?.s === "locked", page.flatMap((c) => c.people).find((p) => p.id === pub("p_ana"))?.cells.email);
  }

  console.log("\nOne unlock, and the pages around it");
  const [one, late, off] = [ALONE.slice(0, 12), ALONE.slice(12, 15), ALONE.slice(15, 21)];
  const open = (m: M, p: string) => act(m, actionOf(tap(3, email(p)), pub));
  const o1 = await Promise.all(one.map((m) => open(m, "p_tom")));
  const u1 = await Promise.all(one.map((m, i) => act(m, { type: "undoUnlock", at: o1[i].undo })));
  let has = await now();
  all("a page from before undo ids sends the time of its one unlock: undone, as before", one.map((m, i) => ({ m, r: u1[i] })), ({ m, r }) => r.ok && r.message === said(3) && same(has(m.id), was.get(m.id)), ({ m, r }) => [r.message, has(m.id)]);
  const none = await Promise.all(one.map((m) => act(m, { type: "undoUnlock", at: o1[0].undo, undoId: "made-up" })));
  all("an id no unlock has is refused, whatever time comes with it", none, (r) => !r.ok && r.message === TOO_LATE, (r) => r.message);
  // A change that is refused makes the others of its batch run again: Undo holds, and so does the time of an unlock made in one.
  const o2 = await Promise.all(off.flatMap((m) => [open(m, "p_tom"), act(m, { type: "nothing" })]));
  const u2 = await Promise.all(off.flatMap((m, i) => [act(m, { type: "undoUnlock", at: o2[2 * i].undo, ...(i % 2 ? {} : { undoId: o2[2 * i].undoId }) }), act(m, { type: "nothing" })]));
  has = await now();
  all("Undo beside a request that is refused still undoes, once", off.map((m, i) => ({ m, r: u2[2 * i] })), ({ m, r }) => r.ok && same(has(m.id), was.get(m.id)), ({ m, r }) => [r.message, has(m.id)]);
  const o3 = await Promise.all(late.map((m) => open(m, "p_tom")));
  stopped = at + T.UNLOCK_UNDO_MS + 3001;
  const u3 = await Promise.all(late.map((m, i) => act(m, { type: "undoUnlock", at: o3[i].undo, ...(i ? { undoId: o3[i].undoId } : {}) })));
  has = await now();
  all("after its ten seconds an Undo is refused, by id or by time", late.map((m, i) => ({ m, r: u3[i] })), ({ m, r }) => !r.ok && r.message === TOO_LATE && has(m.id).sum === was.get(m.id)!.sum - 3, ({ r }) => r.message);

  // A member has 3 undos a UTC day (Dec 25, 2026).
  const day = ALONE.slice(21);
  const midnight = (Math.floor(at / DAY) + 1) * DAY;
  const co = actionOf(tap(3, company("c_lphalcyon")), pub);
  const undo = (m: M, r: Ans) => act(m, { type: "undoUnlock", at: r.undo ?? new RealDate(stopped!).toISOString(), undoId: r.undoId });
  const used = async (m: M) => (await T.buildView(m.tok)).me!.undosUsed;
  stopped = midnight - 60_000;
  for (let i = 1; i <= T.UNLOCK_UNDOS_DAILY; i++) {
    stopped += 1000;
    const o = await Promise.all(day.map((m) => act(m, co)));
    // Beside a request that is refused, so the batch runs again: the undo still counts once.
    const u = await Promise.all(day.flatMap((m, j) => [undo(m, o[j]), act(m, { type: "nothing" })]));
    has = await now();
    all(`undo ${i} of ${T.UNLOCK_UNDOS_DAILY} today: the credits are back and it is locked`, day.map((m, j) => ({ m, r: u[2 * j] })), ({ m, r }) => r.ok && r.message === said(3) && same(has(m.id), was.get(m.id)), ({ m, r }) => [r.message, has(m.id)]);
    const u1st = await used(day[0]);
    check(`after ${i} the page ${i < T.UNLOCK_UNDOS_DAILY ? "still offers one" : "offers none"}`, u1st === (i < T.UNLOCK_UNDOS_DAILY ? undefined : true), u1st);
  }
  stopped += 1000;
  const o4 = await Promise.all(day.map((m) => act(m, co)));
  all("the next one opens, is paid and offers no Undo", o4, (r) => r.ok && !r.undo && !r.undoId && r.me?.undosUsed === true, (r) => [r.message, r.undo, r.me?.undosUsed]);
  const u4 = await Promise.all(day.map((m) => act(m, { type: "undoUnlock", at: new RealDate(stopped!).toISOString() })));
  has = await now();
  all("asked for all the same, by its time, it is refused in words and stays paid", day.map((m, i) => ({ m, r: u4[i] })), ({ m, r }) => !r.ok && r.message === T.UNDOS_USED && has(m.id).sum === was.get(m.id)!.sum - 3, ({ m, r }) => [r.message, has(m.id)]);
  const other = await act(off[0], actionOf(tap(3, email("p_ana")), pub));
  check("another member's undos are their own", other.ok && !!other.undoId, other);
  stopped = midnight + 60_000;
  const next = await act(day[0], actionOf(tap(3, email("p_ana")), pub));
  const back1 = await undo(day[0], next);
  check("after UTC midnight an Undo is offered again, and works", !!next.undoId && back1.ok && (await used(day[0])) === undefined, [next.message, back1.message]);
  stopped = null;
}
/** Whose email each member's plan gives free, for the server's own copy of the same world. */
let frees = new Map<string, string>();

/* ---------- over HTTP ---------- */
async function overHttp(): Promise<void> {
  if (!existsSync(path.join(ROOT, ".next/BUILD_ID"))) return check("a build to serve (npm run build)", false);
  console.log("\nOver HTTP");
  const served = path.join(root, "served");
  mkdirSync(served);
  writeUndoWorld(served, RealDate.now());
  const file = path.join(served, "intel.json");
  const was = reader(JSON.parse(readFileSync(file, "utf8")));
  // The server's clock ticks once a second: requests that arrive together share their time, as they often do within a millisecond.
  const clock = path.join(root, "clock.cjs");
  writeFileSync(clock, `const R = Date; const t = () => Math.floor(R.now() / 1000) * 1000; const P = new Proxy(R, { construct: (T, a, N) => Reflect.construct(T, a.length ? a : [t()], N === P ? T : N), get: (T, k) => (k === "now" ? t : Reflect.get(T, k)) }); globalThis.Date = P;`);
  const base = `http://localhost:${PORT}`;
  let log = "";
  const boot = async (): Promise<ChildProcess> => {
    const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production", TZ: "UTC", ...firstReplyEnv(served, base), RN_RADAR: "0", RN_JOBS: "0", NODE_OPTIONS: `--require ${clock}` };
    const srv = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    srv.stdout?.on("data", (x) => (log += x));
    srv.stderr?.on("data", (x) => (log += x));
    process.on("exit", () => srv.kill("SIGTERM"));
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => setTimeout(r, 500));
      if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) return srv;
    }
    throw new Error(`the server did not start on ${PORT}: ${log.slice(-600)}`);
  };
  const stop = (srv: ChildProcess) => new Promise<void>((r) => (srv.once("exit", () => r()), srv.kill("SIGTERM")));
  const post = async (m: M, action: Record<string, unknown>): Promise<Ans> => {
    const r = await fetch(`${base}/api/table`, { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${m.tok}` }, body: JSON.stringify({ action }) });
    const j: any = await r.json().catch(() => ({ error: `not JSON (${r.status})` }));
    return j.error ? { ok: false, message: j.error } : { ok: true, ...j };
  };
  let srv = await boot();
  /** The later one's Undo works, the earlier one's is refused: which is which is the server's to say. `keep`: what each member should be left with. */
  const keep = new Map<string, Has>();
  try {
    for (const k of KINDS) {
      const ms = OVER_HTTP.filter((m) => m.k === k);
      const done: { m: M; a: Tap; b: Tap; ra: Ans; rb: Ans; un: { t: Tap; r: Ans; u: Ans }[] }[] = [];
      for (let i = 0; i < ms.length; i += 10)
        done.push(
          ...(await Promise.all(
            ms.slice(i, i + 10).map(async (m) => {
              const [a, b] = [filled(m.k.a, frees.get(m.id) ?? ""), filled(m.k.b, frees.get(m.id) ?? "")];
              const [ra, rb] = await Promise.all([post(m, actionOf(a, pub)), post(m, actionOf(b, pub))]);
              const un: { t: Tap; r: Ans; u: Ans }[] = [];
              // The first answer's Undo, then, only if that was refused, the other's.
              for (const [t, r] of [[a, ra], [b, rb]] as const) if (r.undoId && !un.some((x) => x.u.ok)) un.push({ t, r, u: await post(m, { type: "undoUnlock", at: r.undo, undoId: r.undoId }) });
              return { m, a, b, ra, rb, un };
            }),
          )),
        );
      const shared = done.filter((x) => (x.ra.undo && x.rb.undo ? x.ra.undo === x.rb.undo : x.ra.ledgerNew?.some((l) => x.rb.ledgerNew?.some((n) => n.at === l.at)))).length;
      console.log(`  ${k.say}: ${shared} of ${done.length} pairs in the same moment`);
      // An email whose company had not opened yet when it arrived is refused, and nothing is spent: its company alone was opened.
      all(`${k.say}, sent at once: both open, or an email that came before its company is refused`, done, (x) => x.ra.ok && (x.rb.ok || (k.key === "there" && !x.rb.undo)), (x) => [x.ra.message, x.rb.message]);
      if (k.a.cost && k.b.cost) check("most of them shared their moment", shared >= PAIRS / 2, shared);
      if (k.a.cost || k.b.cost)
        all("one Undo, exactly its own credits back", done, (x) => {
          const u = x.un.at(-1);
          // A free one that came after a paid one: nothing can be undone.
          if (!u?.u.ok) return !(k.a.cost && k.b.cost) && u?.u.message === AFTER;
          const other = u.t === x.a ? { t: x.b, r: x.rb } : { t: x.a, r: x.ra };
          return u.u.message === saidOf(u.t) && u.u.me.credits === 25 + was(x.m.id).sum - (other.r.ok ? other.t.cost : 0) && x.un.slice(0, -1).every((y) => y.u.message === AFTER);
        }, (x) => x.un.map((y) => [y.t.items[0].ref, y.u.message, y.u.me?.credits]));
      // The answer an Undo sends brings the rows of its time that stay, so the page's history loses the undone ones only.
      /** The moment of an unlock, by its own answer: one that spends says it; a free one's is the oldest of the new rows, as a later unlock's can be among them already. */
      const momentOf = (r: Ans) => r.undo ?? r.ledgerNew?.at(-1)?.at;
      const seen = done.filter((x) => x.un.at(-1)?.u.ok && x.ra.ok && x.rb.ok && momentOf(x.un.at(-1)!.t === x.a ? x.rb : x.ra) === x.un.at(-1)!.r.undo);
      if (seen.length)
        all("the answer keeps the other one's lines of that moment in the credit history", seen, (x) => {
          const u = x.un.at(-1)!;
          return u.u.ledgerNew?.filter((l) => l.at === u.r.undo).length === (u.t === x.a ? x.b : x.a).items.length + keptOf(u.t);
        }, (x) => x.un.at(-1)!.u.ledgerNew);
      for (const x of done) {
        const h = structuredClone(was(x.m.id));
        const gone = x.un.find((y) => y.u.ok)?.t;
        for (const [t, r] of [[x.a, x.ra], [x.b, x.rb]] as const) if (r.ok && t === gone) h.lines.push(...t.items.filter((i) => staysOpen(t, i)).map((i) => `${i.ref} 0 plan`));
        else if (r.ok) (h.lines.push(...t.items.map((i) => i.ref)), (h.sum -= t.cost));
        keep.set(x.m.id, h);
      }
    }

    // An old page, and a restart in between.
    const [one, late, off] = [ALONE.slice(0, 12), ALONE.slice(12, 15), ALONE.slice(15, 21)];
    const two = (m: M) => Promise.all([post(m, actionOf(tap(3, email("p_tom")), pub)), post(m, actionOf(tap(3, email("p_ana")), pub))]);
    const o1 = await Promise.all(one.map((m) => post(m, actionOf(tap(3, email("p_tom")), pub))));
    const u1 = await Promise.all(one.map((m, i) => post(m, { type: "undoUnlock", at: o1[i].undo })));
    all("a page from before undo ids: its one unlock is undone by its time", u1, (r) => r.ok && r.message === said(3) && r.me.credits === 25, (r) => r.message);
    const o2 = await Promise.all(off.map(two));
    const u2 = await Promise.all(off.map((m, i) => post(m, { type: "undoUnlock", at: o2[i][0].undo })));
    all("and with two in one moment it is refused: both stay open and paid", off.map((_, i) => ({ o: o2[i], r: u2[i] })), ({ o, r }) => (o[0].undo === o[1].undo ? !r.ok && r.message === TOO_LATE : r.ok || r.message === AFTER), ({ o, r }) => [o.map((x) => x.undo), r.message]);
    for (const [i, m] of off.entries()) {
      const h = structuredClone(was(m.id));
      // Not in the same moment after all: the time named one of them, and it may have been the later.
      const gone = u2[i].ok ? "p_tom.email" : "";
      for (const ref of ["p_tom.email", "p_ana.email"]) if (ref !== gone) (h.lines.push(ref), (h.sum -= 3));
      keep.set(m.id, h);
    }
    const o3 = await Promise.all(late.map(two));
    await stop(srv);
    srv = await boot();
    const u3 = await Promise.all(late.flatMap((m, i) => [post(m, { type: "undoUnlock", at: o3[i][1].undo, undoId: o3[i][1].undoId }), post(m, { type: "undoUnlock", at: o3[i][0].undo })]));
    all("the server started again in between: every Undo is refused, by id or by time", u3, (r) => !r.ok && r.message === TOO_LATE, (r) => r.message);
    for (const m of late) keep.set(m.id, { ...structuredClone(was(m.id)), lines: [...was(m.id).lines, "p_tom.email", "p_ana.email"], sum: was(m.id).sum - 6 });
    for (const m of one) keep.set(m.id, was(m.id));
  } finally {
    await stop(srv);
  }
  // What the server left on the disk: for each member exactly the unlocks not taken back, paid for, and nothing else.
  const has = reader(JSON.parse(readFileSync(file, "utf8")));
  const refs = (h: Has) => h.lines.map((l) => l.split(" ")[0]).sort();
  const members = [...keep.keys()].map((id) => ({ id, h: has(id), k: keep.get(id)! }));
  all("on the disk: each member's ledger holds exactly the unlocks not taken back, and sums to their prices", members, ({ h, k }) => same(refs(h), refs(k)) && h.sum === k.sum, ({ id, h, k }) => [id, h, k]);
  all("and what is open is what the ledger says, no more and no less", members, ({ h, id }) => {
    const paid = new Set(refs(h).filter((r) => !h.lines.some((l) => l.startsWith(`${r} `) && / plan$/.test(l))));
    const opened = h.lines.filter((l) => / plan$/.test(l)).map((l) => l.slice(0, l.indexOf(".")));
    return h.keys.every((k) => paid.has(k) || k.startsWith("e_")) && [...paid].every((r) => h.keys.includes(r)) && same([...was(id).opens, ...opened].sort(), h.opens);
  }, ({ id, h }) => [id, h]);
  check("no line of the server's log says a cold pass or an error", !/COLD PASS|Unhandled|TypeError/.test(log), log.split("\n").filter((l) => /COLD PASS|Unhandled|TypeError/.test(l)).slice(0, 5));
}

try {
  await inProcess();
  if (PORT) await overHttp();
  else console.log("\nOver HTTP: not run (set UNDO_PORT with a build).");
} finally {
  stopped = null;
  rmSync(root, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed, ${Math.round((RealDate.now() - t0) / 1000)} s`);
process.exit(failed ? 1 : 0);
