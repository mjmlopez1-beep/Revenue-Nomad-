/**
 * "Rows that are not companies" in Admin (lib/notCompaniesAdmin.ts, app/api/admin/not-companies, app/post/admin3/Odd3.tsx;
 * owner order, Dec 25, 2026). On a made-up list of 3,100 companies with 252 wrong ones (scripts/names-world.mts), each start
 * a process of its own (this file, run again with NAMES_ADMIN_STEP): the switch off, on, on again, off.
 *
 *   npx tsx scripts/test-names-admin.mts      exits 1 on any failure
 *
 * Covered:
 *  - admins only: not a member, not an admin looking as a member, not another site, not signed out
 *  - the numbers are the ones of the start's log line, and each list has just its rows, 50 at a time, none twice
 *  - a row that stays says that something is there, never whose or what
 *  - "Keep it": the row stays through every later start, and is back on the list at once while the switch is on; tapped again,
 *    it is as it was
 *  - with the switch off, "Keep it" changes nothing on the list
 *  - the page says each number once, and draws no list longer than 50
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { namesWorld } from "./names-world.mts";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const w = namesWorld(0.12);
const { at } = w;
const FOLLOWED = at.sale[0];
const [KEEP_OFF, KEEP_ON, KEEP_BACK] = [at.sale[1], at.round[1], at.round[2]];
const [WORDS, COPY] = [at.words[0], at.copy[1]];
const HOST = "https://post.example.com";
const nameOf = (id: string) => (w.state.companies as { id: string; name: string }[]).find((c) => c.id === id)!.name;
const sha = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);

type View = { on: boolean; at: string; counts: Record<string, number>; there: number; kept: number; list?: { of: string; page: number; total: number; rows: { id: string; name: string; kind: string; now?: string; same?: string; kept?: true }[] } };

const step = process.env.NAMES_ADMIN_STEP;
if (step) {
  const said: string[] = [];
  const say = console.log;
  console.log = (...a: unknown[]) => void said.push(a.join(" "));
  const T = await import("../lib/table");
  const { pubId, graph } = T.tableInternals;
  const seed = await T.loadSeed();
  await T.loadState();
  const route = await import("../app/api/admin/not-companies/route");
  const ask = async (q: string, token: string | null, more: { cookie?: string } = {}) => {
    const r: Response = await route.GET(new NextRequest(`${HOST}/api/admin/not-companies${q}`, { headers: token ? { cookie: `rn_table=${token}${more.cookie ?? ""}` } : {} }), undefined as never);
    return { status: r.status, body: (await r.json().catch(() => null)) as View & { error?: string } };
  };
  const tell = async (body: unknown, token: string | null, more: { cookie?: string; origin?: string } = {}) => {
    const r: Response = await route.POST(new NextRequest(`${HOST}/api/admin/not-companies`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", origin: more.origin ?? HOST, ...(token ? { cookie: `rn_table=${token}${more.cookie ?? ""}` } : {}) } }), undefined as never);
    return { status: r.status, body: (await r.json().catch(() => null)) as { kept?: boolean; error?: string } };
  };
  const ADMIN = "tok-names-admin-0001";
  const list = async () => [...graph(seed, await T.loadState()).companies.values()].map((c) => [c.id, c.name]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const shown = async (id: string) => graph(seed, await T.loadState()).companies.get(id)?.name ?? null;
  /** Every page of a list, one after the other. */
  const all = async (of: string) => {
    const rows: NonNullable<View["list"]>["rows"] = [];
    const sizes: number[] = [];
    for (let page = 1; ; page++) {
      const { list: l } = (await ask(`?list=${of}&page=${page}`, ADMIN)).body;
      if (!l || l.page !== page) break;
      rows.push(...l.rows), sizes.push(l.rows.length);
    }
    return { rows, sizes };
  };
  const out: Record<string, unknown> = { line: said.find((l) => l.startsWith("companies: ")) };
  out.list = sha(await list());
  out.home = (await ask("", ADMIN)).body;
  if (step === "off") {
    out.doors = {
      signedOut: (await ask("", null)).status, member: (await ask("", "tok-names-pro-0001")).status, asMember: (await ask("", ADMIN, { cookie: "; rn_as_member=1" })).status, noList: (await ask("?list=everything", ADMIN)).status,
      memberKeeps: (await tell({ id: pubId(KEEP_OFF), keep: true }, "tok-names-pro-0001")).status, asMemberKeeps: (await tell({ id: pubId(KEEP_OFF), keep: true }, ADMIN, { cookie: "; rn_as_member=1" })).status,
      otherSite: (await tell({ id: pubId(KEEP_OFF), keep: true }, ADMIN, { origin: "https://elsewhere.example" })).status, nothing: (await tell({}, ADMIN)).status, unknown: (await tell({ id: pubId(at.plain[0]), keep: true }, ADMIN)).status,
      staysAnyway: (await tell({ id: pubId(FOLLOWED), keep: true }, ADMIN)).status,
    };
    out.lists = Object.fromEntries(await Promise.all(["sale", "round", "label", "line", "ticker", "standin", "copy", "words", "there", "kept"].map(async (k) => [k, await all(k)])));
    out.past = (await ask("?list=words&page=99", ADMIN)).body.list?.page;
    out.keepOff = await tell({ id: pubId(KEEP_OFF), keep: true }, ADMIN);
    out.listAfter = sha(await list());
    out.markedInList = (await all("sale")).rows.filter((r) => r.kept).map((r) => r.id === pubId(KEEP_OFF));
    out.inKept = (await all("kept")).rows.map((r) => r.id === pubId(KEEP_OFF));
    out.homeAfter = (await ask("", ADMIN)).body;
  }
  if (step === "on") {
    /** As the page gets it: a table where every name shows (an admin's), served from what is kept between two saves. */
    const served = async (id: string) => (await T.buildView(ADMIN)).companies.find((c) => c.id === pubId(id))?.name ?? null;
    const s0 = async () => {
      const [row, page] = [await Promise.all([KEEP_ON, KEEP_BACK, WORDS, COPY].map(shown)), await Promise.all([KEEP_ON, KEEP_BACK, WORDS, COPY].map(served))];
      if (JSON.stringify(row) !== JSON.stringify(page)) ((out.apart as unknown[]) ??= []).push([row, page]);
      return row;
    };
    out.before = await s0();
    for (const id of [KEEP_ON, KEEP_BACK, WORDS, COPY]) await tell({ id: pubId(id), keep: true }, ADMIN);
    out.afterKeep = await s0();
    for (const id of [KEEP_BACK, WORDS, COPY]) await tell({ id: pubId(id), keep: false }, ADMIN);
    out.afterBack = await s0();
    const s = await T.loadState();
    out.marks = [KEEP_BACK, COPY].map((id) => [s.companies.find((c) => c.id === id)?.aside?.kind, id in (s.investors?.aside ?? {})]);
  }
  out.kept = [await shown(KEEP_OFF), await shown(KEEP_ON), await shown(KEEP_BACK)];
  say(JSON.stringify(out));
  process.exit(0);
}

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${JSON.stringify(detail).slice(0, 900)}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

const dir = mkdtempSync(path.join(tmpdir(), "rn-namesadmin-"));
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(w.seed));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({ ...w.state, engagements: [], contacts: [], members: [], unlocks: {}, ledger: [], flags: {}, profiles: {}, follows: { mem_pro: [FOLLOWED] }, seen: {} }),
);
type Out = Record<string, never> & {
  line: string; list: string; home: View; doors: Record<string, number>; lists: Record<string, { rows: NonNullable<View["list"]>["rows"]; sizes: number[] }>; past: number; keepOff: { status: number; body: { kept?: boolean } }; listAfter: string;
  apart?: unknown[]; markedInList: boolean[]; inKept: boolean[]; homeAfter: View; before: (string | null)[]; afterKeep: (string | null)[]; afterBack: (string | null)[]; marks: unknown; kept: (string | null)[];
};
function start(name: string, env: Record<string, string> = {}): Out {
  const keep = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(RN_|STRIPE_|DATABASE_URL|RESEND_)/.test(k)));
  const r = spawnSync("npx", ["tsx", new URL(import.meta.url).pathname], {
    encoding: "utf8",
    timeout: 180_000,
    env: { ...keep, NAMES_ADMIN_STEP: name, RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "names-admin-test-id-secret", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0", RN_ADMIN_EMAILS: "dana@example.com", RN_PUBLIC_URL: HOST, RN_INVESTORS: "1", ...env } as NodeJS.ProcessEnv,
  });
  const last = r.stdout.trim().split("\n").at(-1) ?? "";
  if (!last.startsWith("{")) {
    console.log(`FAIL  the start "${name}" did not answer\n${r.stdout.slice(-1500)}\n${r.stderr.slice(-1500)}`);
    process.exit(1);
  }
  return JSON.parse(last) as Out;
}
const lineNumbers = (l: string) => {
  const n = (re: RegExp) => Number(re.exec(l)?.[1]);
  return [n(/sale notes (\d+)/), n(/rounds (\d+)/), n(/labels (\d+)/), n(/what it does (\d+)/), n(/tickers (\d+)/), n(/names tidied (\d+)/), n(/on file already (\d+)/), n(/stand-ins set aside (\d+)/), n(/member is there (\d+)/), n(/kept by an admin (\d+)/)];
};
const viewNumbers = (v: View) => [v.counts.sale, v.counts.round, v.counts.label, v.counts.line, v.counts.ticker, v.counts.words, v.counts.copy, v.counts.standin, v.there, v.kept];

console.log("\n1. The switch off");
const off = start("off");
eq("admins only: signed out, a member, an admin looking as a member, another site", [off.doors.signedOut, off.doors.member, off.doors.asMember, off.doors.memberKeeps, off.doors.asMemberKeeps, off.doors.otherSite], [401, 403, 403, 403, 403, 403]);
eq("  a list that isn't one, nothing said, a row that isn't on it and one that stays anyway are refused", [off.doors.noList, off.doors.nothing, off.doors.unknown, off.doors.staysAnyway], [404, 400, 400, 400]);
eq("the numbers are those of the start's log line", viewNumbers(off.home), lineNumbers(off.line));
check("  and say they are only counted", off.home.on === false);
eq("  a row a member follows stays, and is counted so", [off.home.there, off.home.counts.sale], [1, w.want.sale - 1]);
const every = Object.values(off.lists).flatMap((l) => l.rows.map((r) => r.id));
eq("each list has as many rows as its number", ["sale", "round", "label", "line", "ticker", "words", "copy", "standin", "there", "kept"].map((k) => off.lists[k].rows.length), viewNumbers(off.home));
check(`  50 at a time (${off.lists.words.sizes.join(", ")} names with a page's words), and no row twice`, off.lists.words.sizes.length > 1 && Object.values(off.lists).every((l) => l.sizes.slice(0, -1).every((n) => n === 50) && l.sizes.at(-1)! <= 50) && new Set(every).size === every.length, off.lists.words.sizes);
eq("  a page past the end is the last one", off.past, off.lists.words.sizes.length);
check("a name with a page's words says what it becomes, a second row what it is the same as", off.lists.words.rows.every((r) => !!r.now && r.now !== r.name) && off.lists.copy.rows.every((r) => !!r.same), off.lists.copy.rows[0]);
eq("a row that stays says no more than its name and what it reads like", off.lists.there.rows.map((r) => Object.keys(r)), [["id", "name", "kind"]]);
check("  nobody's id, name or note is anywhere in what the page gets", !/mem_|Renee|Vera|Marcus|follow/i.test(JSON.stringify([off.lists, off.home])));
eq('"Keep it" is taken', [off.keepOff.status, off.keepOff.body.kept], [200, true]);
eq("  the list of companies is as it was", off.listAfter, off.list);
eq("  the row is marked in its place, and in the list of those kept", [off.markedInList, off.inKept], [[true], [true]]);
eq("  and counted", [off.homeAfter.counts.sale, off.homeAfter.kept], [off.home.counts.sale - 1, 1]);

console.log("\n2. The switch on");
const on = start("on", { RN_NAMES_ASIDE: "1" });
check("the numbers say the rows are off the list", on.home.on === true && viewNumbers(on.home).join() === lineNumbers(on.line).join(), on.home);
eq("  the row kept before stays, through this start", [on.home.kept, on.kept[0]], [1, nameOf(KEEP_OFF)]);
eq("two rounds and a second row are off the list, a name has lost the page's words", on.before, [null, null, w.clean[WORDS], null]);
eq('"Keep it" brings each back at once, as it was on file', on.afterKeep, [nameOf(KEEP_ON), nameOf(KEEP_BACK), nameOf(WORDS), nameOf(COPY)]);
eq("  tapped again, they are as before", on.afterBack, [nameOf(KEEP_ON), null, w.clean[WORDS], null]);
eq("  with the very marks a start gives", on.marks, [["round", true], ["copy", true]]);
eq("  the page has each of these at once too", on.apart ?? [], []);
const again = start("again", { RN_NAMES_ASIDE: "1" });
eq("the next start keeps what was kept, and nothing else", again.kept, [nameOf(KEEP_OFF), nameOf(KEEP_ON), null]);
eq("  and counts it", [again.home.kept, lineNumbers(again.line).at(-1)], [2, 2]);

console.log("\n3. The switch off again");
const back = start("back");
check("every row is back, under the name it had", back.list === off.list);
eq("  what was kept is still noted", back.home.kept, 2);

console.log("\n4. The page");
{
  const React = await import("react");
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const O = await import("../app/post/admin3/Odd3");
  const P = await import("../app/post/admin3/Portal3");
  const draw = (x: unknown) => renderToStaticMarkup(x as never).replace(/<svg.*?<\/svg>/g, "");
  const text = (h: string) => h.replace(/<[^>]+>/g, "\n").replace(/&#x27;/g, "'").split("\n").map((x) => x.trim()).filter(Boolean);
  const group = P.CONTROLS.find((g) => g.group === "Data upkeep")!;
  check('"Rows that are not companies" is in Controls, under Data upkeep', group.items.some((x) => x.key === "notcompanies" && x.title === "Rows that are not companies"));
  const home = draw(React.createElement(O.OddNumbers, { v: off.home }));
  const says = text(home);
  const goes = viewNumbers(off.home).slice(0, 5).reduce((a, b) => a + b, 0) + off.home.counts.copy + off.home.counts.standin;
  check("the numbers: how many would leave, and one line a kind that opens its list", says.includes(`${goes} rows would leave the company list.`) && (home.match(/href="#\/c\/notcompanies\/\w+"/g) ?? []).length === viewNumbers(off.home).filter(Boolean).length, says);
  check("  with the switch on they say the rows are off", text(draw(React.createElement(O.OddNumbers, { v: on.home })))[1].endsWith("rows are off the company list."));
  check("  and with none, that every row is a company", text(draw(React.createElement(O.OddNumbers, { v: { ...off.home, counts: Object.fromEntries(Object.keys(off.home.counts).map((k) => [k, 0])) } as never }))).includes("Every row is a company."));
  const pageOf = (of: string, page: number): View => ({ ...off.home, list: { of, page, total: off.lists[of].rows.length, rows: off.lists[of].rows.slice((page - 1) * 50, page * 50) } });
  const l1 = draw(React.createElement(O.OddRows, { v: pageOf("words", 1) as never, busy: null, keep: () => {} }));
  const l2 = draw(React.createElement(O.OddRows, { v: pageOf("words", off.lists.words.sizes.length) as never, busy: null, keep: () => {} }));
  check('a list: 50 rows, each with "Keep it", and the way to the next 50', (l1.match(/>Keep it<\/button>/g) ?? []).length === 50 && /href="#\/c\/notcompanies\/words\.2"/.test(l1) && !/before/.test(l1) && text(l1).includes("Rows 1 to 50"), text(l1).slice(-6));
  check("  the last page leads back, and no further", /The 50 before/.test(text(l2).join(" ")) && !/Next 50/.test(l2));
  const th = draw(React.createElement(O.OddRows, { v: pageOf("there", 1) as never, busy: null, keep: () => {} }));
  check("  a row that stays has no button, and the reason stands once", !/<button/.test(th) && (th.match(/a seat or a member is there/gi) ?? []).length === 1, text(th));
  const un = draw(React.createElement(O.OddRows, { v: { ...off.home, unsure: 1, list: { of: "unsure", page: 1, total: 1, rows: [{ id: "c_made", name: "Open Alder Pump", kind: "words", now: "Alder Pump" }] } } as never, busy: null, keep: () => {} }));
  check("  a name nothing tells about is only shown, with both readings and no button", !/<button/.test(un) && text(un).includes("1 name may carry a page's word.") && text(un).includes("Alder Pump, or its whole name"), text(un));
  const lines = [...says, ...text(l1), ...text(th)];
  check("no line says a person's name or a dash", !lines.some((x) => /\u2014|Renee|Vera|Marcus/.test(x)));
}

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
