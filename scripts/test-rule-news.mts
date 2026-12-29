/**
 * A new rule of the leaders' reader is no news. The same page, read by the reader that is live and then by this one, makes
 * nobody new and nobody gone, no signal, no alert and no move, and gives credits back only for a person who was never a leader
 * there. Then the same again when a release goes back and forward.
 *
 *   npx tsx scripts/test-rule-news.mts      exits 1 on any failure
 *
 * What the live reader makes of these made-up pages is in scripts/fixtures/leaders-live.json. After a release, write it anew
 * from a checkout of that release:  npx tsx scripts/test-rule-news.mts --write <checkout>
 *
 * RULE_NEWS_FIXTURE names another set of pages with what was made of them (saved pages stay outside the repository).
 * In process, in a temporary folder. Nothing leaves the machine.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const DAY = 86_400_000;
const t0 = Date.now();
const iso = (days: number) => new Date(t0 - days * DAY).toISOString();
const YEAR = new Date(t0).getUTCFullYear();
const FIXTURE = process.env.RULE_NEWS_FIXTURE ?? new URL("./fixtures/leaders-live.json", import.meta.url).pathname;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/* ---------- the pages ---------- */

const card = (n: string, t: string, more = "") => `<div class="card"><h3>${n}</h3><p>${t}</p>${more ? `<p>${more}</p>` : ""}</div>`;
const page = (body: string) => `<!doctype html><html><head><title>Our team</title></head><body><main><h1>Our team</h1>${body}</main></body></html>`;
const base = card("Renee Oduya", "Chief Executive Officer") + card("Marcus Bell", "VP of Marketing");
/** One person with this title beside the two every page has. */
const TITLES = [
  "VP Store Operations", "Director, Payment Operations", "Director of Clinical Operations", "VP Global Operations", "Head of Operations", "VP of People Operations", "Director of HR Operations",
  "Director of HR Services", "VP People Services", "Head of Talent Solutions", "VP of Sales and Recruiting", "Director of Recruiting", "VP, Talent Acquisition", "Director of People", "Head of People", "Chief Talent Officer",
  "Head of Security", "Director of Security Operations", "VP, Cloud Security", "Director of Physical Security", "Chief Information Security Officer",
  "Chief Financial Officer and Director of Finance", "Chief People Officer and Head of People", "CTO, Head of Technology", "Chief Operating Officer and Representative Director", "COO and Tax Specialist", "CFO, Certified Public Accountant",
  "Chief Financial Officer, Senior Accountant", "Chief Technology Officer, Office Coordinator", "Chief Revenue Officer", "VP Sales and Marketing", "VP of Engineering", "Chief Legal Officer", "Chief of Staff", "Vice President",
  "President", "VP of Product", "Director of Customer Success", "Senior Director, Revenue Operations", "Fractional CFO", "Interim COO", "Head of Data", "Director of Supply Chain",
];
const PAGES: { name: string; html: string }[] = [
  ...TITLES.map((x) => ({ name: "Alderbrook Labs", html: page(base + card("Vera Tran", x)) })),
  ...["Vera joined in 2012 and was promoted twice.", "Vera joined in 2012 as an analyst. Vera later became head of sales.", `Vera joined in ${YEAR} as an analyst and was later promoted.`, `Vera joined in ${YEAR}.`, "Vera joined in 2012."].map((x) => ({ name: "Dunmere Freight", html: page(base + card("Vera Tran", "VP of Sales", x)) })),
  { name: "Birchwell Software", html: page(base + card("Harbor Desk", "Director of Harbor Desk Sales")) },
  { name: "Birchwell Software", html: page(base + card("Planning Expertise", "VP of Sales")) },
  { name: "Birchwell Software", html: page(`${base}<script type="application/ld+json">{"@type":"Organization","employee":{"@type":"Person","name":"Arlo","jobTitle":"VP of Sales"}}</script>`) },
  { name: "Birchwell Software", html: page(`${card("Renee Oduya", "President")}<p>Birchwell Outdoor</p>${card("Vera Tran", "President")}<p>Birchwell Indoor</p>${card("Marcus Bell", "VP of Marketing")}`) },
  { name: "Harborline Staffing", html: page(base + card("Vera Tran", "Vice President, Recruiting")) },
  { name: "Harborline Staffing", html: page(base + card("Vera Tran", "Director of HR Services")) },
];
/** Whom members get their credits back for: never leaders there, or no longer on file by the rules. */
const WRONG: Record<string, string[]> = {
  off: [
    "Chief Financial Officer, Senior Accountant, at Alderbrook Labs", "Chief Technology Officer, Office Coordinator, at Alderbrook Labs", "Director of Clinical Operations, at Alderbrook Labs", "Director of HR Services, at Harborline Staffing",
    "Director of Harbor Desk Sales, at Birchwell Software", "Director, Payment Operations, at Alderbrook Labs", "Head of Talent Solutions, at Alderbrook Labs", "President, at Birchwell Software", "VP Store Operations, at Alderbrook Labs", "Vice President, Recruiting, at Harborline Staffing",
  ],
  // The wide reader keeps the others a page lists: they are still on the record, with what was paid.
  on: ["Director of Harbor Desk Sales, at Birchwell Software", "President, at Birchwell Software"],
};
const urlOf = (k: number) => `https://p${k}.test/team`;

/** One reader's list of a page: the functions, the top leader and the others, as the run hands them to saveLeaders. */
async function readBy(root: string, name: string, html: string, k: number, wide: boolean, now: string) {
  const [x, pick, recruits] = await Promise.all([import(`${root}/lib/leaders/extract`), import(`${root}/lib/leaders/pick`), import(`${root}/lib/leaders/recruits`).catch(() => null)]);
  const firm = !!(recruits as Any)?.recruitsForOthers({ name, html });
  const refused: Any[] = [];
  const cands = x.extractLeaders(html, urlOf(k), false, undefined, { cards: 0, refused }, name, wide, firm);
  const functions = pick.pickFunctions(cands, now);
  const top = pick.pickTop(cands, now);
  const more = wide ? pick.pickMore(cands, functions, top, now) : [];
  return { functions, ...(top ? { top } : {}), ...(more.length ? { more } : {}), ...(firm ? { recruits: true } : {}), ...(refused.length ? { refused } : {}) };
}

if (process.argv[2] === "--write") {
  const root = path.resolve(process.argv[3]);
  // The pages say the year it is now: so does what is kept.
  const out: Record<string, string[]> = { off: [], on: [] };
  for (const how of ["off", "on"]) for (const [k, p] of PAGES.entries()) out[how].push(JSON.stringify({ ...(await readBy(root, p.name, p.html, k, how === "on", "AT")), refused: undefined }).replaceAll(`"${YEAR}"`, '"YEAR"'));
  writeFileSync(FIXTURE, `{"off":[\n${out.off.join(",\n")}\n],"on":[\n${out.on.join(",\n")}\n]}\n`);
  console.log(`${PAGES.length} pages read twice by the reader at ${root}`);
  process.exit(0);
}

const fixture = JSON.parse(readFileSync(FIXTURE, "utf8").replaceAll('"YEAR"', `"${YEAR}"`)) as { pages?: { name: string; html: string }[]; off: Any[]; on: Any[] };
const pages = fixture.pages ?? PAGES;
// Merlin puts nobody on file whose name has no first and last name to know them by ("V.T. Tran": lib/table.ts leaderOff), so
// what the live release has on file of these pages has none of them, and nobody can have opened one.
const { nameKey } = await import("../lib/personName");
let unkept = 0;
for (const r of [...fixture.off, ...fixture.on]) {
  const known = (l: Any) => !l?.name || !!nameKey(l.name) || (unkept++, false);
  for (const [fn, l] of Object.entries(r.functions as Record<string, Any>)) if (!known(l)) delete l.name, delete l.title, delete l.page, (r.functions[fn] = l);
  if (!known(r.top)) delete r.top;
  if (r.more) r.more = r.more.filter(known);
  if (r.more && !r.more.length) delete r.more;
}
if (unkept) console.log(`never on file, for a name of initials: ${unkept}`);

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `\n      got ${JSON.stringify(detail)?.slice(0, 1200)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

/* ---------- the world: one company a page, of the size and stage a gap is told at ---------- */

const { GAP_STAGES } = await import("../lib/radar/predict");
const dir = mkdtempSync(path.join(tmpdir(), "rn-rulenews-"));
const seed = {
  builtAt: iso(400),
  members: [
    { id: "m1", name: "Dana Whitfield", email: "dana@example.com", title: "Fractional VP Sales", token: "tok-dana" },
    { id: "m2", name: "Jonah Whitlock", email: "jonah@example.com", title: "Fractional CMO", token: "tok-jonah" },
  ],
  companies: ["f", "n"].flatMap((w) => pages.map((p, k) => ({ id: `c_${w}${k}`, fields: { name: p.name, website: `p${k}.test`, hq: "Denver, Colorado", employees: "51–200", revenue: GAP_STAGES[1] } }))),
  engagements: [], contacts: [],
};
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "rule-news-test", RN_LOGO_LOOKUP: "off", RN_LEADERS: "1", RN_PEOPLE_MOVES: "1", RN_SITE_FACTS: "0" });
for (const k of ["RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "RN_SCAN", "RESEND_API_KEY", "RN_TIERS", "DATABASE_URL"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 404 })) as typeof fetch;
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], unlocks: {}, seen: { m1: iso(1) }, values: {}, follows: {} }));

const t = await import("../lib/table");
const T = t.tableInternals;
const { loadState, loadSeed } = t as unknown as { loadState: () => Promise<Any>; loadSeed: () => Promise<Any> };
const { detectSignals, standingSignals } = await import("../lib/radar/signals");
const { newLeadersIn } = await import("../lib/notify/knownView");
const { normUrl } = await import("../lib/leaders/extract");
const { READER_VERSION } = await import("../lib/leaders/types");
const HERE = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const at = (o: Any, when: string) => JSON.parse(JSON.stringify(o).replaceAll('"AT"', JSON.stringify(when)));

const named = (r: Any): Any[] => [...Object.values(r.functions as object), ...(r.top ? [r.top] : []), ...(r.more ?? [])].filter((l: Any) => l.name);

for (const how of ["off", "on"] as const) {
  process.env.RN_SITE_FACTS = how === "on" ? "1" : "0";
  const w = how === "on" ? "n" : "f";
  const live = how === "on" ? 7 : 6;
  const say = how === "on" ? "people part on" : "switch off";
  const ids = pages.map((_, k) => `c_${w}${k}`);
  const email = (id: string, name: string) => `${T.leaderPersonId(id, name)}.email`;
  /** What the live reader stored on `days` ago, its first read of the same page long before. */
  const stored = async (days: number) =>
    T.mutate((s: Any) => {
      for (const [k, id] of ids.entries()) {
        const r = at(fixture[how][k], iso(days));
        const team = Object.values(r.functions as object).length > 0 || !!r.top || !!r.more;
        (s.leaders ??= {})[id] = {
          status: Object.keys(r.functions).length ? "found" : "none", checkedAt: iso(days), readAt: iso(days), ok: true, v: live, by: live, hash: "live-reading", hashAt: iso(90), pages: 1,
          ...(team ? { team: true, teamAt: iso(days), teamUrl: urlOf(k) } : {}), functions: r.functions, ...(r.top ? { top: r.top } : {}), ...(r.more ? { more: r.more } : {}),
        };
      }
    });
  await stored(20);
  await T.mutate((s: Any) => {
    for (const id of ids)
      for (const l of named(s.leaders[id])) {
        const f = email(id, l.name);
        if (s.unlocks[f]) continue;
        s.values[f] = { value: "someone@example.com", by: "seed", at: iso(18), status: "live" };
        s.unlocks[f] = ["m2"];
        s.ledger.push({ memberId: "m2", delta: -3, reason: "unlock", ref: f, at: iso(18) });
      }
  });
  const mine = (x: { companyId?: string }) => !!x.companyId && ids.includes(x.companyId);
  const seedNow = await loadSeed();
  const events = async () => detectSignals(seedNow, await loadState(), t0 - 15 * DAY, t0).filter(mine).map((x) => `${x.kind}:${x.companyId}:${x.fn}`);
  const standing = async () => standingSignals(seedNow, await loadState(), t0).filter(mine).map((x) => x.key).sort();
  const news = async () => {
    const s = await loadState();
    return { arrivals: (s.leaderArrivals ?? []).filter(mine), departures: (s.leaderDepartures ?? []).filter(mine), seen: (s.peopleSeen ?? []).filter(mine), alerts: newLeadersIn(s, T.graph(seedNow, s), (x) => !!x && x > iso(15)).filter(mine) };
  };
  const none = { arrivals: [], departures: [], seen: [], alerts: [] };
  const values = async () => Object.entries((await loadState()).values as Record<string, Any>).filter(([, v]) => v.at > iso(15)).map(([k]) => k);
  const before = { events: await events(), standing: await standing() };
  check(`${say}: the pages tell of gaps to begin with, or this says nothing`, before.standing.filter((x) => /gap:/.test(x)).length > pages.length / 4, before.standing.length);
  const read = async (days: number) => {
    const out = [];
    for (const [k, id] of ids.entries()) {
      const r = await readBy(HERE, pages[k].name, pages[k].html, k, how === "on", iso(days));
      const any = Object.keys(r.functions).length > 0 || !!r.top || !!(r as Any).more;
      out.push({ companyId: id, status: Object.keys(r.functions).length ? "found" : "none", ...r, pages: 1, team: any, press: false, robots: 0, ...(any ? { teamUrl: urlOf(k), shown: [normUrl(new URL(urlOf(k)))] } : {}) });
    }
    await t.saveLeaders(out as never, null, iso(days));
  };
  const paid = async () => ((await loadState()).ledger as Any[]).filter((l) => l.delta > 0 && ids.some((id) => named(at(fixture[how][ids.indexOf(id)], "")).some((x) => l.ref === email(id, x.name)))).map((l) => l.ref as string);

  await read(10);
  eq(`${say}: the same page read by the live reader and then by this one: nobody new, nobody gone, no alert, no move`, await news(), none);
  eq("  no signal says anything happened", await events(), before.events);
  eq("  no company shows a gap it did not show before", (await standing()).filter((x) => !before.standing.includes(x)), []);
  eq("  nothing else on file turned new", await values(), []);
  const s1 = await loadState();
  /** Whoever had their credits back, with the title they were under. */
  const back = await paid();
  const titleOf = (ref: string) => ids.flatMap((id, k) => named(fixture[how][k]).filter((l) => email(id, l.name) === ref).map((l) => `${l.title}, at ${pages[k].name}`))[0];
  const goneFor = [...new Set(back.map(titleOf))].sort();
  if (fixture.pages) console.log(`refunds ${back.length} of ${s1.ledger.filter((l: Any) => l.reason === "unlock" && l.delta < 0).length} opened; reasons kept out of the log`), writeFileSync(`${FIXTURE}.${how}.refunds.json`, JSON.stringify(goneFor));
  else eq("  credits come back only for who leads nothing there", goneFor, WRONG[how]);
  eq("  and once each", back.length, new Set(back).size);
  const still = ids.filter((id) => named(s1.leaders[id]).some((l) => back.includes(email(id, l.name))));
  eq("  never for someone who is still on the record", still, []);

  const lost = ids.flatMap((id, k) => named(at(fixture[how][k], "")).filter((l) => !named(s1.leaders[id]).some((x) => x.name === l.name) && !back.includes(email(id, l.name))).map((l) => `${l.title}, at ${pages[k].name}`));
  if (fixture.pages) console.log(`off the record with nothing back: ${lost.length}`);
  else eq("  whoever is off the record had them back", lost, []);

  await read(8);
  eq("  the second look of this reader: still no news", [await news(), await events(), (await paid()).length], [none, before.events, back.length]);

  // Back to the live release for a day, and forward again.
  await stored(6);
  await read(4);
  await stored(3);
  await read(2);
  eq("  back a release and forward again, twice: no news, and nothing paid back twice", [await news(), await events(), (await paid()).length], [none, before.events, back.length]);
}

/* ---------- and what did happen is still told ---------- */

if (!fixture.pages) {
  process.env.RN_SITE_FACTS = "0";
  const id = "c_f0";
  const save = async (html: string, days: number) => {
    const r = await readBy(HERE, "Alderbrook Labs", html, 0, false, iso(days));
    await t.saveLeaders([{ companyId: id, status: "found", ...r, pages: 1, team: true, press: false, robots: 0, teamUrl: urlOf(0), shown: [normUrl(new URL(urlOf(0)))] }] as never, null, iso(days));
  };
  const fns = async () => ((s) => [(s.leaderArrivals ?? []).filter((x: Any) => x.companyId === id).map((x: Any) => x.fn), (s.leaderDepartures ?? []).filter((x: Any) => x.companyId === id).map((x: Any) => x.fn)])(await loadState());
  await save(page(base), 1.9);
  await save(page(card("Renee Oduya", "Chief Executive Officer") + card("Vera Tran", "VP of Sales", "Vera joined in 2012 and was promoted twice.") + card("Dana Whitfield", "Chief Financial Officer", `Dana joined in ${YEAR}.`)), 0.5);
  eq("two looks of one reader: a new finance leader and a marketing leader gone are news, one who joined long ago and moved up is not", await fns(), [["Finance"], ["Marketing"]]);
  const l = (await loadState()).leaders[id].functions.Sales;
  eq("  the year they joined is no start of this job", [l.name, l.since ?? null, l.joined], ["Vera Tran", null, "2012"]);

  // A president of one part, taken for the top leader by an earlier reader, was never that. The one president who left has left.
  const two = page(`${card("Renee Oduya", "President")}<p>Alderbrook Outdoor</p>${card("Vera Tran", "President")}<p>Alderbrook Indoor</p>${card("Marcus Bell", "VP of Marketing")}`);
  const without = page(card("Marcus Bell", "VP of Marketing") + card("Dana Whitfield", "Chief Financial Officer"));
  const president = async (k: number, by: number, html: string) => {
    const co = `c_f${k}`;
    const f = `${T.leaderPersonId(co, "Vera Tran")}.email`;
    const seen = iso(1);
    const top = { name: "Vera Tran", title: "President", level: "C-level", kind: "unclear", how: "team page", url: urlOf(k), seenAt: seen, firstSeen: seen };
    await T.mutate((s: Any) => {
      s.leaders[co] = { status: "none", checkedAt: seen, readAt: seen, ok: true, v: by, by, hash: "x", hashAt: seen, pages: 1, team: true, teamAt: seen, teamUrl: urlOf(k), functions: {}, top };
      s.leaderDepartures = (s.leaderDepartures ?? []).filter((x: Any) => x.companyId !== co);
      s.values[f] = { value: "someone@example.com", by: "seed", at: seen, status: "live" };
      s.unlocks[f] = ["m2"];
      s.ledger = [...s.ledger.filter((x: Any) => x.ref !== f), { memberId: "m2", delta: -3, reason: "unlock", ref: f, at: seen }];
    });
    for (const days of [0.4, 0.3]) {
      const r = await readBy(HERE, "Alderbrook Labs", html, k, false, iso(days));
      await t.saveLeaders([{ companyId: co, status: Object.keys(r.functions).length ? "found" : "none", ...r, pages: 1, team: true, press: false, robots: 0, teamUrl: urlOf(k), shown: [normUrl(new URL(urlOf(k)))] }] as never, null, iso(days));
    }
    const s = await loadState();
    return { onRecord: named(s.leaders[co]).some((x) => x.name === "Vera Tran"), aside: s.leaders[co].aside?.top?.name ?? null, back: s.ledger.filter((x: Any) => x.ref === f && x.delta > 0).map((x: Any) => x.delta), opened: !!s.unlocks[f]?.includes("m2") };
  };
  eq("a president of one part, whom the live reader took for the top leader: set aside, and the credits come back once", await president(1, 6, two), { onRecord: false, aside: "Vera Tran", back: [3], opened: false });
  const stays = { onRecord: false, aside: null, back: [], opened: true };
  eq("  the one president, no longer on the page, has left: nothing set aside and nothing paid back", [await president(2, 6, without), await president(3, READER_VERSION, without)], [stays, stays]);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
