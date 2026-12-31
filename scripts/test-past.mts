/**
 * Merlin's own dated history (lib/past, RN_HISTORY). Nothing leaves the machine; every company and person is made up.
 *
 *  1. jobs: first and last seen, gone only after two looks 12 hours apart, posted again, a new title on the same link, a moved board;
 *  2. a team page: arrivals and exits by seat, a changed title and a new reader are neither, and nobody's name is ever kept;
 *  3. the menu (a pure rename or a new site is no change), software, plans and prices, dated news, raises and deals;
 *  4. the store: beside the state, only added to, a call sent twice, a line cut short, 24 months, the most kept, joined and removed
 *     companies, the weekly copy, no room on the disk;
 *  5. RN_HISTORY off keeps nothing, and on it changes nothing a reader saves;
 *  6. Monday's frozen lists: written once, never a changed rule under an old number, and counted later.
 *
 *   npx tsx scripts/test-past.mts     exits 1 on any failure
 */
import { createHash } from "node:crypto";
import { appendFileSync, copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 1200)}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
const DAY = 86_400_000;

const dir = mkdtempSync(path.join(tmpdir(), "rn-past-"));
process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
for (const k of ["RN_HISTORY", "RN_NEWS", "RN_NEED", "DATABASE_URL", "RESEND_API_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "RN_VIEWS", "RN_WORKER"]) delete process.env[k];
// A Monday afternoon, and everything counted from it.
const NOW = Date.parse("2027-03-01T15:00:00Z");
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const dago = (d: number) => ago(d).slice(0, 10);

const co = (id: string, name: string, more: Any = {}) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51\u2013200", hq: "Austin, TX", ...more } });
const companies = [co("c_alder", "Alderbrook Labs"), co("c_birch", "Birchwell Software"), co("c_copper", "Coppervale Health"), co("c_dun", "Dunmere Freight"), co("c_harbor", "Harborline Data", { employees: "1\u201310" })];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: ago(300), members: [{ id: "m_admin", name: "Dana Whitfield", email: "dana@example.com", title: "Fractional CRO" }], companies, engagements: [], contacts: [] }));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, unlocks: {} }));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "past-test-id-secret", RN_PUBLIC_URL: "https://merlin.example" });

const F = await import("../lib/past/facts");
const R = await import("../lib/past/read");
const L = await import("../lib/past/looks");
const S = await import("../lib/past/store");
const T = await import("../lib/past/types");
const Rules = await import("../lib/past/rules");
const Lists = await import("../lib/past/lists");
const Tick = await import("../lib/past/tick");
const Tab = await import("../lib/table");
const { safeRel } = await import("../lib/backup");

const line = (c: Any, t: string): Any[] => F.timeline(c).filter((x: Any) => x.t === t);
const one = (c: Any, t: string): Any => line(c, t)[0] ?? {};

/* ---------- 1. jobs ---------- */
{
  const job = (title: string, n: number, more: Any = {}) => ({ title, url: `https://jobs.example/kestrel/${n}?src=x`, ...more });
  const look = (c: Any, d: number, jobs: Any[], more: Any = {}) => F.noteLook(c, { id: "c", day: ago(d), k: "job", jobs, ...more });
  const c = F.noPast();
  look(c, 100, [job("VP Sales", 1, { postedAt: dago(130) }), job("Account Executive", 2)], { known: { [F.jobKey("VP Sales", "https://jobs.example/kestrel/1")]: dago(120) } });
  const vp = one(c, "VP Sales");
  eq("a job there at the first look is marked so, with the day already on file", [vp.b, vp.f, vp.p, vp.fn, vp.lead], [1, dago(120), dago(130), "Sales", 1]);
  const ic = job("Interim Controller", 3, { employment: "Contract", description: "<p>You will move us from QuickBooks to NetSuite.</p>" });
  look(c, 90, [job("VP Sales", 1, { postedAt: dago(130) }), job("Account Executive", 2), ic]);
  const ctl = one(c, "Interim Controller");
  eq("a new one is new, with its function, its words and the software its ad names", [ctl.b, ctl.f, ctl.fn, ctl.w, ctl.s], [undefined, dago(90), "Finance", ["interim", "contract"], ["NetSuite", "QuickBooks"]]);
  look(c, 80, [job("Account Executive", 2), ic]);
  eq("missing once, it is not gone yet", [one(c, "VP Sales").e, one(c, "VP Sales").last], [undefined, dago(90)]);
  F.noteLook(c, { id: "c", day: new Date(NOW - 80 * DAY + 3_600_000).toISOString(), k: "job", jobs: [job("Account Executive", 2), ic] });
  check("nor at a second look an hour later", !one(c, "VP Sales").e);
  look(c, 79, [job("Account Executive", 2), ic]);
  eq("a day later it is, last seen when it last was", [one(c, "VP Sales").e, one(c, "VP Sales").l, one(c, "VP Sales").y], [dago(79), dago(90), "gone"]);
  look(c, 50, [job("Account Executive", 2), ic, job("VP Sales", 9)]);
  const again = line(c, "VP Sales");
  eq("back within 120 days under a new link: posted again, and the first one keeps its days", [again.length, again.find((x) => !x.e)?.again, again.find((x) => x.e)?.f], [2, 1, dago(120)]);
  look(c, 40, [job("Senior Account Executive", 2), ic, job("VP Sales", 9)]);
  eq("a new title on the same link is the same job", [line(c, "Senior Account Executive").length, one(c, "Account Executive").e], [0, undefined]);
  const p = F.noPast();
  look(p, 60, [job("Controller", 1, { postedAt: dago(90) })]);
  look(p, 20, [job("Controller", 1, { postedAt: dago(25) })]);
  eq("a later posted day on the same link is posted again", [one(p, "Controller").again, one(p, "Controller").p, one(p, "Controller").r], [1, dago(90), [dago(25)]]);
  look(c, 10, ["Senior Account Executive", "Interim Controller", "VP Sales"].map((title, n) => ({ title, url: `https://boards.example/kestrel/${n}` })));
  const all = F.timeline(c).filter((x) => x.k === "job");
  check("a board that moved closes nothing and opens nothing", all.filter((x) => !x.e).length === 3 && all.filter((x) => !x.e).every((x) => x.b) && all.filter((x) => x.y === "moved").length === 3, all);
  eq("the same call twice changes nothing", look(c, 10, []).size, 0);
  const many = F.noPast();
  look(many, 20, Array.from({ length: 200 }, (_, i) => job(`Warehouse Associate ${i}`, i)).concat([job("Head of Finance", 900), job("Fractional CMO", 901)]));
  check("no more than the most followed, leaders and part-time work first", many.facts.size === T.PAST_JOBS_MAX && !!one(many, "Head of Finance").f && !!one(many, "Fractional CMO").f && many.looks.job!.n === 202 && many.looks.job!.over === 1);
  const rest = Array.from({ length: 30 }, (_, i) => job(`Warehouse Associate ${i + 150}`, i + 150));
  look(many, 10, rest);
  look(many, 9, rest);
  look(many, 8, rest);
  const open = F.timeline(many).filter((x) => !x.e);
  check("one that was only past the most is not told as new", open.length > 0 && open.filter((x) => x.f === dago(10)).every((x) => x.b === 1), open.slice(0, 3));
  eq("words by the title and the board's own label, never the ad's text", [{ title: "Contract Manager" }, { title: "Controller", employment: "Part-time" }, { title: "Fractional CFO", employment: "Full-time" }, { title: "Bookkeeper", employment: "Contract" }].map(R.jobWords), [[], ["part-time"], ["fractional"], ["contract"]]);
}

{
  const c = F.noPast();
  const url = (x: string) => `https://jobs.example/kestrel/${x}`;
  const jobs = [
    { title: "Executive Assistant to Pat Quillmade", url: url("77-executive-assistant-to-pat-quillmade") },
    { title: "Chief of Staff to Pat (Remote)", url: url("78") },
    { title: "Executive Assistant to the CEO", url: url("79-executive-assistant-to-the-ceo") },
    { title: "Assistant to VP Sales", url: url("80") },
    { title: "Go to Market Manager", url: url("81-go-to-market-manager") },
    { title: "Lead to Cash Analyst", url: url("82") },
  ];
  const look = (d: number, xs = jobs) => F.noteLook(c, { id: "c", day: ago(d), k: "job", jobs: xs });
  look(20), look(10);
  eq("a job's title keeps a role or a team after \"to\", and drops anybody else", F.timeline(c).map((x: Any) => x.t).sort(), ["Assistant to VP Sales", "Chief of Staff (Remote)", "Executive Assistant", "Executive Assistant to the CEO", "Go to Market Manager", "Lead to Cash Analyst"]);
  check("  and so does its link", !/pat|quillmade/i.test(JSON.stringify([...c.facts])) && one(c, "Executive Assistant to the CEO").u === url("79-executive-assistant-to-the-ceo") && one(c, "Executive Assistant").u === url("77-executive-assistant-to-*"), [...c.facts]);
  look(9, jobs.map((j, i) => (i ? j : { ...j, title: "Executive Assistant to Dana Whitfield" })));
  eq("  the same posting under another person's name is still that one job", F.timeline(c).filter((x: Any) => x.e || x.m).length, 0);
}

{
  // One company whose leaders are on file, and one where nobody is.
  const url = (x: string) => `https://jobs.example/kestrel/${x}`;
  const names = ["Pat Quillmade", "Jo Li"];
  const jobs = [
    ["Chief of Staff (Pat Quillmade)", "1-chief-of-staff-pat-quillmade"], ["Assistant for Pat Quillmade", "2-assistant-for-pat-quillmade"], ["Pat Quillmade's Assistant", "pat-quillmades-assistant-3"],
    ["Executive Assistant to the CEO, Pat Quillmade", "4-executive-assistant-to-the-ceo-pat-quillmade"], ["Executive Assistant - Pat Quillmade", "5"], ["Executive Assistant to CEO Pat Quillmade", "6"],
    ["Recruiter", "7-recruiter-patquillmade"], ["VP Sales", "8-vp-sales"], ["Women's Health Lead (Austin, TX)", "9"], ["Account Executive, Enterprise", "10"], ["Driver for Night Shift", "11"], ["Controller (Part-time)", "12"],
  ].map(([title, x]) => ({ title, url: url(x) }));
  const kept = (n: string[] | undefined, xs = jobs) => {
    const c = F.noPast();
    F.noteLook(c, { id: "c", day: ago(20), k: "job", jobs: xs, ...(n ? { names: n } : {}) } as Any);
    return c;
  };
  const known = kept(names);
  const t = (c: Any) => [...c.facts.values()].map((f: Any) => f.t);
  check("a leader on file named in a title or a link: no name and no link, and the job is still counted", !/quillmade|\bpat\b/i.test(JSON.stringify([...known.facts])) && known.facts.size === jobs.length && [...known.facts.values()].filter((f: Any) => !f.u).length === 7, [...known.facts]);
  const plain = kept(undefined);
  eq("nobody on file: only the role part of a title stays", t(plain).sort(), ["Account Executive, Enterprise", "Assistant", "Assistant", "Chief of Staff", "Controller (Part-time)", "Driver for Night Shift", "Executive Assistant", "Executive Assistant to CEO", "Executive Assistant to the CEO", "Recruiter", "VP Sales", "Women's Health Lead (Austin, TX)"]);
  check("  and its link without the words that went", ![...plain.facts.values()].some((f: Any) => f.t !== "Recruiter" && /quillmade/i.test(f.u ?? "")), [...plain.facts.values()].map((f: Any) => f.u));
  const own = kept(names, [["VP Sales", 1], ["Controller", 2]].map(([title, n]) => ({ title: String(title), url: `https://boards.example/quillmade/jobs/${n}` })));
  eq("a company that has its founder's name keeps its jobs' links", [...own.facts.values()].map((f: Any) => !!f.u), [true, true]);
  F.noteLook(plain, { id: "c", day: ago(10), k: "job", jobs, names } as Any);
  check("a name learned later goes from what was kept before", !/quillmade/i.test(JSON.stringify([...plain.facts])) && plain.facts.size === jobs.length, [...plain.facts]);

  const m = F.noPast();
  const menu = [["Product", "/product"], ["Meet Pat Quillmade", "/meet"], ["Our Story", "/about/pat-quillmade"], ["Jo Li", "/jo"], ["Pricing", "/pricing"]].map(([t2, h]) => ({ t: t2, h }));
  F.noteLook(m, { id: "c", day: ago(20), k: "home", page: "https://k.example/", menu, names } as Any);
  eq("a menu item that names a leader is dropped", [...m.facts.values()].map((f: Any) => f.t), ["Product", "Pricing"]);
  check("  names are compared and never kept", !/quillmade/i.test(JSON.stringify([...m.facts, m.looks, ...known.facts])));
}

{
  // "For up to 24 months": still up, and older than that.
  const c = F.noPast();
  const jobs = [{ title: "VP Sales", url: "https://jobs.example/k/1", postedAt: dago(900) }];
  F.noteLook(c, { id: "c", day: ago(10), k: "job", jobs, known: { [F.jobKey("VP Sales", "https://jobs.example/k/1")]: dago(880) } });
  const edge = (ms: number) => { const d = new Date(ms); d.setUTCMonth(d.getUTCMonth() - 24); return d.toISOString().slice(0, 10); };
  eq("a job up for longer than 24 months begins at the edge, marked so, with no older posted day", [one(c, "VP Sales").f, one(c, "VP Sales").o, one(c, "VP Sales").p], [edge(NOW - 10 * DAY), 1, undefined]);
}

/* ---------- 2. the team page ---------- */
{
  const l = (name: string, title: string, more: Any = {}) => ({ name, title, level: "VP", kind: "full-time", how: "team page", url: "https://alder.example/team", seenAt: ago(1), ...more });
  const top = { ...l("Renee Oduya", "CEO"), rank: 0 };
  const out = (functions: Any, more: Any = {}) => ({ companyId: "c", status: "found", functions, team: true, teamUrl: "https://alder.example/team", shown: ["https://alder.example/team"], top, ...more }) as Any;
  const c = F.noPast();
  let prev: Any;
  const read = (d: number, o: Any, like = true) => {
    const x = L.seatLook(ago(d), o, prev, like && !!prev);
    if (x) F.noteLook(c, x), (prev = o);
  };
  read(200, out({ Sales: l("Vera Tran", "VP Sales", { since: "2025-05" }), Marketing: l("Marcus Bell", "VP Marketing") }));
  check("the first look is what was there", F.timeline(c).every((x) => x.b === 1) && one(c, "VP Sales").f === "2025-05-01" && c.facts.size === 3);
  const cfo = l("Dana Whitfield", "Fractional CFO", { kind: "fractional" });
  read(150, out({ Sales: l("Vera Tran", "Chief Revenue Officer"), Finance: cfo }));
  eq("someone new in a seat is an arrival, by seat", [one(c, "Fractional CFO").f, one(c, "Fractional CFO").b, one(c, "Fractional CFO").fn, one(c, "Fractional CFO").w], [dago(150), undefined, "Finance", ["fractional"]]);
  eq("a seat the page no longer shows is an exit", [one(c, "VP Marketing").e, one(c, "VP Marketing").y, one(c, "VP Marketing").l], [dago(150), "gone", dago(200)]);
  eq("the same person under another title is neither", [one(c, "VP Sales").y, one(c, "Chief Revenue Officer").same], ["title", 1]);
  read(100, out({ Sales: l("Tomas Ferrin", "Chief Revenue Officer"), Finance: cfo }));
  const cro = line(c, "Chief Revenue Officer");
  eq("somebody else in the same seat is both", [cro.length, cro.find((x) => x.e)?.y, cro.find((x) => !x.e)?.f, cro.find((x) => !x.e)?.same], [2, "taken", dago(100), undefined]);
  const was = c.facts.size;
  read(90, out({}, { team: false, shown: [], top: undefined }));
  eq("a read that showed no team says nothing", [c.facts.size, F.timeline(c).filter((x) => x.e === dago(90)).length], [was, 0]);
  read(80, out({ Sales: l("Tomas Ferrin", "Chief Revenue Officer"), Operations: l("Ida Marlow", "COO") }), false);
  check("another reader of the page makes no arrival and no exit", F.timeline(c).filter((x) => x.e === dago(80)).every((x) => x.y === "reader") && one(c, "COO").b === 1);
  // A page of one person, and a title with a name in it.
  const own = (n: string) => `https://alder.example/team/${n}`;
  const solo = F.noPast();
  const o1 = out({ Sales: l("Vera Tran", "VP Sales", { url: own("vera-tran") }), Product: l("Marcus Bell", "Office of Marcus Bell, VP Product", { url: own("marcusbell") }) }, { top: undefined, teamUrl: own("vera-tran"), shown: ["https://alder.example/team", own("vera-tran"), own("marcusbell")] });
  F.noteLook(solo, L.seatLook(ago(40), o1, undefined, false)!);
  check("a page's address or a title that spells a name is kept without it", !/vera|tran|marcus|bell/i.test(JSON.stringify([...solo.facts, solo.looks])) && one(solo, "VP Sales").u === "alder.example/team/*" && one(solo, "Product leader").fn === "Product", [...solo.facts]);
  F.noteLook(solo, L.seatLook(ago(30), out({ Sales: o1.functions.Sales }, { top: undefined, shown: [own("vera-tran")] }), o1, true)!);
  eq("  a seat on a page of its own is no exit while the team page itself was not read", one(solo, "Product leader").e, undefined);
  F.noteLook(solo, L.seatLook(ago(20), out({ Sales: o1.functions.Sales }, { top: undefined }), o1, true)!);
  eq("  and is one once it was", one(solo, "Product leader").y, "gone");
  const kept = JSON.stringify([...c.facts, c.looks]);
  check("no name is kept", !/Vera|Tran|Marcus|Bell|Renee|Oduya|Dana|Whitfield|Tomas|Ferrin|Ida|Marlow/i.test(kept), kept);
}

/* ---------- 3. menu, software, prices, events ---------- */
{
  type Items = [string, string][];
  const page = (items: Items) =>
    `<html><body><header><nav><a href="/">Home</a>${items.map(([t, h]) => `<a href="${h}">${t}</a>`).join("")}<a href="/login">Log in</a><a href="/demo">Book a demo</a><a href="https://other.example/x">Partner</a><a href="/blog/our-big-year">Our big year</a></nav></header><main><a href="/deep">Deep</a></main><footer><nav><a href="/imprint">Imprint</a></nav></footer></body></html>`;
  const menu = (html: string) => R.menuOf(html, "https://alder.example/", (u) => u.hostname === "alder.example");
  const A: Items = [["Product", "/product"], ["Pricing", "/pricing"], ["Customers", "/customers"], ["Company", "/company"]];
  eq("the menu's own items, and nothing else on the page", menu(page(A)), A.map(([t, h]) => ({ t, h })));
  eq("a page with no menu to read says nothing", menu("<html><body><div id=app></div></body></html>"), undefined);
  eq("a person's own page in a menu is no item of it", menu(page([...A, ["Pat Quillmade", "/team/pat-quillmade"], ["Our Founder", "/leadership/pat"]]))?.length, 4);
  eq("a card in a wide menu goes by its first line", menu(`<header><a href="/a"><div><span>Payroll</span><p>Pay everyone on time, in every state</p></div></a><a href="/b">Time</a></header>`)?.[0], { t: "Payroll", h: "/a" });
  const c = F.noPast();
  const look = (d: number, items: Items, soft?: string[]) => F.noteLook(c, { id: "c", day: ago(d), k: "home", page: "https://alder.example/", menu: menu(page(items)), ...(soft ? { soft } : {}) });
  look(300, A, ["hubspot"]);
  look(200, [["Platform", "/product"], ["Pricing", "/plans"], ["Customers", "/customers"], ["Company", "/company"]], ["hubspot", "segment"]);
  eq("a new name for a page, or a page that moved, is no change", [...c.facts.values()].filter((f) => f.k === "menu").length, 4);
  eq("new software is dated, and what was there first is marked so", [one(c, "segment").f, one(c, "segment").b, one(c, "hubspot").b], [dago(200), undefined, 1]);
  const B: Items = [["Product", "/product"], ["Healthcare", "/healthcare"], ["Customers", "/customers"], ["Company", "/company"]];
  look(100, B, ["segment"]);
  eq("an item added is dated", [one(c, "Healthcare").f, one(c, "Healthcare").b], [dago(100), undefined]);
  look(20, B, ["segment"]);
  eq("an item or software missing at two looks is gone, last seen when it last was", [one(c, "Pricing").e, one(c, "Pricing").l, one(c, "hubspot").e, one(c, "hubspot").l], [dago(20), dago(200), dago(20), dago(200)]);
  look(5, [["Solutions", "/s"], ["Resources", "/r"], ["Learn", "/l"], ["Team", "/t"]]);
  const m = F.timeline(c).filter((x) => x.k === "menu");
  check("a new site is a new start, not four changes", m.filter((x) => !x.e).length === 4 && m.filter((x) => !x.e).every((x) => x.b === 1) && m.filter((x) => x.e === dago(5)).every((x) => x.y === "reader"), m);

  const prices = (pro: string) => `<html><body><nav><a>Enterprise</a></nav><h3>Starter</h3><p>$0</p><h3>Pro</h3><p>$${pro}<span>/mo</span></p><h3>Enterprise</h3><p>Our clients raised $40 million and $5M</p></body></html>`;
  eq("plans and prices, never another sum on the page", R.plansOf(prices("29")), "starter, pro, enterprise | $0, $29");
  eq("a page that shows neither says nothing", R.plansOf("<html><body><h1>Contact us for a quote</h1></body></html>"), undefined);
  const price = (d: number, p: string) => F.noteLook(c, { id: "c", day: ago(d), k: "price", page: "https://alder.example/pricing", plans: R.plansOf(prices(p))! });
  price(200, "29");
  price(100, "29");
  price(50, "49");
  const ps = F.timeline(c).filter((x) => x.k === "price");
  eq("a changed price is a new line, and the old one keeps its days", ps.map((x) => [x.t, x.f, x.b ?? 0, x.last, x.e ?? ""]), [["starter, pro, enterprise | $0, $49", dago(50), 0, dago(50), ""], ["starter, pro, enterprise | $0, $29", dago(200), 1, dago(100), dago(50)]]);
  eq("the homepage and the pricing page as the reader hands them over", L.pagePast("alder.example", { url: "https://alder.example/", host: "alder.example", html: page(A) }, { url: "https://alder.example/pricing", html: prices("29") })?.price?.plans, "starter, pro, enterprise | $0, $29");
  eq("a page of another site says nothing", L.pagePast("alder.example", { url: "https://birch.example/", host: "birch.example", html: page(A) }), undefined);

  const st = {
    news: { c_alder: { at: ago(1), page: "https://alder.example/news", ev: [{ k: "joined", side: "buyer", on: dago(30), about: "x1", who: "Vossbrook Supply", read: ago(1) }, { k: "market", place: "Europe", on: dago(60), about: "x2", read: ago(1) }] } },
    investors: { firms: { f: { id: "f", companies: [{ companyId: "c_birch", name: "Birchwell", firstSeen: ago(9), acquired: dago(40), deal: "platform", source: { kind: "portfolio", url: "https://firm.example/p" } }, { companyId: "c_press", name: "Coppervale", firstSeen: ago(9), acquired: dago(41), source: { kind: "press", url: "https://firm.example/news/firm-buys-coppervale-says-pat-quillmade" } }] } } },
  } as Any;
  const ev = L.eventLooks(st, ago(0)) as Any[];
  eq("a company's own news goes in with its day and page, and nothing an investor's page says of it", ev.map((x) => [x.id, x.events.map((e: Any) => [e.t, e.p, e.u])]), [
    ["c_alder", [["joined buyer", dago(30), "https://alder.example/news"], ["market Europe", dago(60), "https://alder.example/news"]]],
  ]);
  check("the other company of a deal is not named", !JSON.stringify(ev).includes("Vossbrook"));
  const e = F.noPast();
  F.noteLook(e, ev[0]);
  eq("told once, however often it is read", F.noteLook(e, { ...ev[0], day: ago(-1) }).size, 0);
}

/* ---------- the day it may start: Privacy 1.18, in force for members who joined before it ---------- */
{
  const H = await import("../lib/past/types");
  const { POLICY, atLeast, inForceFor, startsAt } = await import("../lib/policy/core");
  const on = { RN_HISTORY: "1" };
  const out = atLeast(POLICY.version, "1.18");
  eq("no history before Privacy 1.18 is out", H.historyOn(on, Date.parse("2026-12-31T23:00:00Z")), false);
  eq("  nor while 1.18 is out and has not started for members who joined before it", H.historyOn(on, Date.parse("2027-01-04T11:59:59Z")), false);
  eq("  it starts by itself at noon UTC that day, and never while 1.18 is not in the code", [startsAt("2027-01-04"), Date.parse("2027-06-01")].map((x) => H.historyOn(on, x)), [startsAt("2027-01-04"), Date.parse("2027-06-01")].map((x) => out && inForceFor("1.18", undefined, x)));
  if (POLICY.version === "1.18") eq("  to the second", [startsAt(POLICY.starts) - 1000, startsAt(POLICY.starts)].map((x) => H.historyOn(on, x)), [false, true]);
  eq("  and never without RN_HISTORY=1", H.historyOn({}, Date.parse("2027-06-01")), false);
}

/* ---------- 4. the store ---------- */
const job = (id: string, d: number, titles: string[]): Any => ({ id, day: ago(d), k: "job", jobs: titles.map((t) => ({ title: t, url: `https://jobs.example/${id}/${t.replace(/\W/g, "")}` })) });
const files = () => (existsSync(path.join(dir, "history")) ? readdirSync(path.join(dir, "history")).filter((f) => f !== "day.json") : []);
{
  await S.noteLooks([job("c_alder", 700, ["VP Sales"])]);
  eq("off, nothing is kept", files(), []);
  process.env.RN_HISTORY = "1";
  await S.noteLooks([job("c_alder", 700, ["VP Sales"])]);
  if (!(await import("../lib/past/types")).historyOn()) eq("on, and before its day: nothing is kept", files(), []);
  // The rest is as after that day.
  process.env.RN_SCAN_TEST = "1";
  const state = readFileSync(path.join(dir, "intel.json"), "utf8");
  await S.noteLooks([job("c_alder", 700, ["VP Sales", "Controller"]), job("c_birch", 700, ["Head of Marketing"])]);
  await S.noteLooks([job("c_alder", 650, ["VP Sales"])]);
  eq("on, it is beside the state, which is as it was", [files().every((f) => /^[0-9a-f]{2}\.log$/.test(f)), files().length, readFileSync(path.join(dir, "intel.json"), "utf8") === state], [true, 2, true]);
  const log = path.join(dir, "history", files()[0]);
  const before = readFileSync(log, "utf8");
  const next = [job("c_alder", 649, ["VP Sales"]), job("c_birch", 649, ["Head of Marketing"])];
  await S.noteLooks(next);
  check("only added to: what was there is still there, letter for letter", readFileSync(log, "utf8").startsWith(before) && readFileSync(log, "utf8").length > before.length);
  eq("a job gone", [one(await S.pastOf("c_alder"), "Controller").e, one(await S.pastOf("c_alder"), "Controller").l], [dago(649), dago(700)]);
  const size = statSync(log).size;
  await S.noteLooks(next);
  eq("the same looks sent twice add nothing", statSync(log).size, size);
  for (const f of files()) appendFileSync(path.join(dir, "history", f), '["c_alder","jx",{"k":"jo');
  await S.noteLooks([job("c_alder", 640, ["VP Sales", "Data Analyst"])]);
  eq("a line a stop cut short costs only itself", [line(await S.pastOf("c_alder"), "VP Sales").length, line(await S.pastOf("c_alder"), "Data Analyst").length], [1, 1]);

  const same = (id: string) => id;
  const r = await S.foldPast(same, NOW - 630 * DAY);
  check("folded: packed files, no lines left, nothing lost", files().every((f) => f.endsWith(".gz")) && r.companies === 2 && r.facts.job === 4 && line(await S.pastOf("c_alder"), "Data Analyst").length === 1, [files(), r]);
  const copy = path.join(dir, "history-safe", "all.jsonl.gz");
  check("the weekly copy is made, where the off-site backup looks, with everything in it", safeRel("history-safe/all.jsonl.gz") && gunzipSync(readFileSync(copy)).toString().includes("Data Analyst"));

  rmSync(path.join(dir, "history"), { recursive: true });
  S.forgetPast();
  await S.noteLooks([job("c_birch", 600, ["Head of Marketing"])]);
  eq("a lost folder is put back from the copy", [line(await S.pastOf("c_alder"), "VP Sales").length, (await S.pastOf("c_birch"))!.looks.job!.at], [1, ago(600)]);

  await S.foldPast(same, NOW);
  check("inside 24 months it is kept", line(await S.pastOf("c_alder"), "Controller").length === 1);
  await S.noteLooks([job("c_alder", 6, ["VP Sales"])]);
  await S.foldPast(same, NOW + 100 * DAY);
  check("past 24 months it goes, and what still stands stays", line(await S.pastOf("c_alder"), "Controller").length === 0 && line(await S.pastOf("c_alder"), "VP Sales").length === 1);

  const full = F.noPast();
  for (let i = 0; i < 400; i++) full.facts.set(`j${i}`, { k: "job", f: dago(300), t: `Job ${i}`, ...(i < 350 ? { l: dago(200), e: dago(i < 100 ? 190 : 100), y: "gone" as const } : {}) });
  const drop = F.tooOld(full, NOW);
  check("past the most at one company the longest gone go first, and none that stands", drop.length === 400 - T.PAST_FACTS_MAX && drop.every((id) => Number(id.slice(1)) < 100));

  await S.noteLooks([job("c_twin", 20, ["Office Manager"]), job("c_copper", 20, ["Head of People"])]);
  await S.foldPast((id) => (id === "c_twin" ? "c_dun" : id === "c_copper" ? null : id), NOW);
  eq("a joined company's history goes to the one that stays", [line(await S.pastOf("c_dun"), "Office Manager").length, await S.pastOf("c_twin")], [1, null]);
  check("a company away for a moment keeps its history", !!(await S.pastOf("c_copper")));
  await S.foldPast((id) => (id === "c_copper" ? null : id), NOW + 8 * DAY);
  eq("after a week it is gone", await S.pastOf("c_copper"), null);
  await S.dropJobs(["c_dun"]);
  eq("jobs of a board that was another company's go", (await S.pastOf("c_dun"))!.facts.size, 0);

  /* Still up after 24 months: the day's folding moves its first day to the edge. */
  await S.noteLooks([{ id: "c_edge", day: ago(700), k: "home", page: "https://edge.example/", menu: [{ t: "Product", h: "/product" }, { t: "Pricing", h: "/pricing" }] } as Any, { id: "c_edge", day: ago(700), k: "price", page: "https://edge.example/pricing", plans: "pro | $9" } as Any]);
  await S.noteLooks([{ id: "c_edge", day: ago(5), k: "home", page: "https://edge.example/", menu: [{ t: "Product", h: "/product" }, { t: "Pricing", h: "/pricing" }] } as Any]);
  await S.foldPast(same, NOW + 100 * DAY);
  const old = (await S.pastOf("c_edge"))!;
  const edge = "2025-06-09";
  eq("a page still up after 24 months keeps no older day, and says 24 months or longer", [one(old, "Product").f, one(old, "Product").o], [edge, 1]);
  check("  and a page nobody has read since then is let go", ![...old.facts.values()].some((f) => f.k === "price") && !old.looks.price);
  check("no day before the edge is on the disk", !files().some((f) => { const b = readFileSync(path.join(dir, "history", f)); return (b[0] === 0x1f ? gunzipSync(b).toString() : b.toString()).split("\n").filter(Boolean).some((l) => [...l.matchAll(/\d{4}-\d\d-\d\d/g)].some((d) => d[0] < edge)); }));

  /* One damaged file. */
  await S.noteLooks([job("c_h1", 5, ["Controller"]), job("c_h2", 5, ["Head of People"]), job("c_h3", 5, ["Office Manager"])]);
  await S.foldPast(same, NOW);
  const packed = files().filter((f) => f.endsWith(".gz"));
  const gz = path.join(dir, "history", packed[0]);
  const good = readFileSync(gz);
  writeFileSync(gz, good.subarray(0, good.length - 12));
  const others = packed.length - 1;
  const said: string[] = [];
  const err = console.error;
  console.error = (...a: Any[]) => void said.push(a.join(" "));
  const after = await S.foldPast(same, NOW).catch((e) => String(e)) as Any;
  await S.foldPast(same, NOW).catch(() => null);
  console.error = err;
  check("a packed file with its end cut off is put aside, said once, and the day goes on", typeof after === "object" && after.companies >= others && files().some((f) => f.startsWith("aside-") && f.endsWith(packed[0])) && said.filter((x) => x.includes("put aside")).length === 1, [after, files(), said]);
  for (const f of files().filter((x) => x.startsWith("aside-"))) renameSync(path.join(dir, "history", f), path.join(dir, "history", f.replace(/\d{4}-\d\d-\d\d/, "2026-01-01")));
  await S.foldPast(same, NOW).catch(() => null);
  check("  and what was put aside goes after a week", !files().some((f) => f.startsWith("aside-")), files());
  // A copy cut short, with nothing in the folder.
  await S.foldPast(same, NOW);
  const safe = path.join(dir, "history-safe", "all.jsonl.gz");
  const keep = `${dir}-copy`;
  const copyNow = readFileSync(safe);
  writeFileSync(keep, copyNow);
  writeFileSync(safe, copyNow.subarray(0, copyNow.length - 9));
  rmSync(path.join(dir, "history"), { recursive: true });
  S.forgetPast();
  console.error = () => undefined;
  await S.noteLooks([job("c_new", 4, ["Data Analyst"])]);
  console.error = err;
  eq("a weekly copy cut short stops nothing new from being kept", line((await S.pastOf("c_new")) ?? F.noPast(), "Data Analyst").length, 1);
  check("  and what could be read of it is back", files().filter((f) => f.endsWith(".gz")).length > 1, files());
  rmSync(path.join(dir, "history"), { recursive: true });
  copyFileSync(keep, safe);
  rmSync(keep);
  S.forgetPast();

  /* Joined: on the one that stays first. */
  {
    const { promises: fsp } = await import("node:fs");
    const sh = (id: string) => createHash("sha256").update(id).digest("hex").slice(0, 2);
    const from = Array.from({ length: 50 }, (_, i) => `c_from${i}`).find((x) => sh(x) < sh("c_stay"))!;
    await S.noteLooks([job(from, 20, ["Office Manager"])]);
    await S.foldPast(same, NOW);
    const real = fsp.appendFile;
    (fsp as Any).appendFile = async () => { throw Object.assign(new Error("stopped"), { code: "EIO" }); };
    console.error = () => undefined;
    await S.foldPast((id) => (id === from ? "c_stay" : id), NOW).catch(() => null);
    console.error = err;
    (fsp as Any).appendFile = real;
    eq("a stop while two companies join loses nothing", line((await S.pastOf(from)) ?? F.noPast(), "Office Manager").length, 1);
    await S.foldPast((id) => (id === from ? "c_stay" : id), NOW);
    await S.foldPast((id) => (id === from ? "c_stay" : id), NOW);
    eq("  and the next day it is on the one that stays, once", [line((await S.pastOf("c_stay"))!, "Office Manager").length, await S.pastOf(from)], [1, null]);
  }

  /* The weekly copy is in the cap, and has to fit beside the state's reserve. */
  {
    const fill = path.join(dir, "history", "zz.gz");
    writeFileSync(fill, Buffer.alloc((T.PAST_DISK_MAX_MB / 2 + 5) * 1024 * 1024));
    S.forgetPast();
    const before = S.pastStatus().skipped;
    await S.noteLooks([job("c_cap", 5, ["Controller"])]);
    eq("the weekly copy has its place inside the most: past half of it nothing new is written", S.pastStatus().skipped - before, 1);
    rmSync(fill);
    S.forgetPast();
    const { useFreeBytes, RESERVE_MB } = await import("../lib/keptDir");
    rmSync(safe);
    useFreeBytes(() => RESERVE_MB * 1024 * 1024 + 100);
    await S.foldPast(same, NOW);
    check("no copy is made where it would leave less free than the state's reserve", !existsSync(safe));
    useFreeBytes(null);
    await S.foldPast(same, NOW);
    check("  and with room it is", existsSync(safe) && (await S.foldPast(same, NOW)).bytes >= statSync(safe).size);
  }

  const big = path.join(dir, "history", "zz.bin");
  writeFileSync(big, Buffer.alloc((T.PAST_DISK_MAX_MB + 1) * 1024 * 1024));
  S.forgetPast();
  await S.noteLooks([job("c_harbor", 5, ["Controller"])]);
  eq("past its share of the disk nothing new is written, and the read it came with is fine", [await S.pastOf("c_harbor"), S.pastStatus().skipped > 0], [null, true]);
  rmSync(big);
  S.forgetPast();
}

/* ---------- 5. the readers' own saves ---------- */
{
  const leader = (name: string, title: string) => ({ name, title, level: "VP", kind: "full-time", how: "team page", url: "https://birch.example/team", seenAt: ago(0) });
  const items = [{ t: "Product", h: "/product" }, { t: "Pricing", h: "/pricing" }];
  const outcome = (functions: Any): Any => ({ companyId: "c_birch", status: "found", functions, pages: 1, team: true, teamUrl: "https://birch.example/team", shown: ["https://birch.example/team"], press: false, robots: 0, past: { page: "https://birch.example/", menu: items, soft: ["hubspot"] } });
  await Tab.saveLeaders([outcome({ Sales: leader("Vera Tran", "VP Sales") })], null, ago(60));
  await Tab.saveLeaders([outcome({ Marketing: leader("Marcus Bell", "VP Marketing") })], null, ago(10));
  const c = await S.pastOf("c_birch");
  eq("the leaders' save notes who came and who went, by seat", [one(c, "VP Sales").y, one(c, "VP Sales").e, one(c, "VP Marketing").f, one(c, "VP Marketing").b], ["gone", dago(10), dago(10), undefined]);
  eq("and the homepage it opened", [c!.looks.menu?.n, one(c, "hubspot").k], [2, "soft"]);
  await Tab.saveAbout([{ companyId: "c_birch", s: "skipped", why: "no description", past: { page: "https://birch.example/", menu: [...items, { t: "Healthcare", h: "/healthcare" }], price: { page: "https://birch.example/pricing", plans: "pro, team | $9, $19" } } }], null, ago(5));
  const d = await S.pastOf("c_birch");
  eq("the About read notes its menu and prices too", [one(d, "Healthcare").f, F.timeline(d!).find((x) => x.k === "price")?.t], [dago(5), "pro, team | $9, $19"]);
  const onDisk = files().map((f) => readFileSync(path.join(dir, "history", f))).map((b) => (b[0] === 0x1f ? gunzipSync(b) : b).toString()).join("");
  check("no name of a person is on the disk", onDisk.includes("VP Marketing") && !/Vera|Marcus|Tran|Bell/.test(onDisk));
  check("and none of it is in the state", !JSON.stringify(await Tab.loadState()).includes("healthcare"));
}

/* ---------- 6. Monday's lists ---------- */
{
  // The words of each rule as they were when its number was given. A rule that changes gets a new number and a new line here; an old line is never touched.
  const FROZEN: Record<string, string> = { "need-1": "3ac05ee01d2a6a23", "two-1": "14b8f5cdb59a64ef" };
  const src = readFileSync(new URL("../lib/past/rules.ts", import.meta.url), "utf8");
  for (const r of Rules.RULES) {
    const body = src.split(`// RULE ${r.id} >>>`)[1]?.split(`// <<< ${r.id}`)[0] ?? "";
    eq(`rule ${r.id} says what it said when lists were made with it (another idea is another number)`, createHash("sha256").update(body).digest("hex").slice(0, 16), FROZEN[r.id]);
  }

  const two = (facts: Any[], beside: Any = {}) => Rules.twoFacts(facts.map((f, i) => ({ id: String(i), last: dago(1), ...f })), { leaders: [], raises: [], hired: false, partLeader: false, employees: null, ...beside }, NOW);
  check("two different changes and one fact of outside help", two([{ k: "job", t: "Part-time Bookkeeper", f: dago(20), w: ["part-time"] }], { leaders: [ago(90)], raises: [dago(200)] }).pick);
  check("two of the same kind are one", !two([], { leaders: [ago(90), ago(10)], partLeader: true }).pick);
  check("two changes with no such fact are not enough", !two([], { leaders: [ago(90)], raises: [dago(200)] }).pick);
  check("what was there at the first look is no change", !two([{ k: "seat", t: "VP Sales", f: dago(30), b: 1 }], { raises: [dago(200)], partLeader: true }).pick);
  check("a menu item is not one of them", two([{ k: "menu", t: "Healthcare", f: dago(30) }], { raises: [dago(200)], partLeader: true }).changes.length === 1);
  check("nothing older than 12 months counts", !two([], { leaders: [ago(400)], raises: [dago(200)], partLeader: true }).pick);

  // c_harbor: small, a leader gone and money raised.
  await Tab.tableInternals.mutate((s: Any) => {
    s.leaderDepartures = [{ companyId: "c_harbor", fn: "Finance", kind: "full-time", level: "VP", at: ago(12), seenAt: ago(60) }];
    s.funding = { ...s.funding, raises: [{ companyId: "c_harbor", fileNum: "021-1", accessions: ["a1"], filed: dago(100), lastFiled: dago(100), firstSale: null, sold: 3e6, offered: null, band: "$1M\u2013$5M", round: null, industry: null, rule: "name", at: ago(100), via: "daily", source: "SEC" }], events: [] };
  });
  check("not before Monday noon", (await Lists.freezeWeek(Date.parse("2027-03-01T09:00:00Z"))) === null && (await Lists.weeks()).length === 0);
  const began = path.join(dir, "history-safe", "began.json");
  const wasBegan = existsSync(began) ? readFileSync(began) : null;
  writeFileSync(began, JSON.stringify({ at: ago(6) }));
  check("no lists while the history is younger than a week", (await Lists.freezeWeek(NOW)) === null && (await Lists.weeks()).length === 0, await Lists.weeks());
  for (const w0 of await Lists.weeks()) rmSync(path.join(dir, "history-safe", "lists", `${w0}.json.gz`));
  if (wasBegan) writeFileSync(began, wasBegan);
  // A file a stop left empty or cut short: read as none, and never the end of the day's work.
  const saidBefore = console.error;
  console.error = () => undefined;
  const oldest = await (async () => {
    const days: string[] = [];
    await S.eachPast((_id, c) => { for (const x of [...[...c.facts.values()].map((f) => f.f), ...Object.values(c.looks).map((l) => l!.at)]) days.push(x.slice(0, 10)); });
    return days.sort()[0];
  })();
  for (const [how, text] of [["empty", ""], ["cut short", '{"at":"2026-'], ["with no day in it", "null"]]) {
    writeFileSync(began, text);
    eq(`the day it began, ${how}: the oldest day on file instead`, [((await S.pastBegan().catch((e) => String(e))) ?? "").slice(0, 10), (await S.pastBegan().catch((e) => String(e)))?.slice(0, 10)], [oldest, oldest]);
    writeFileSync(began, text);
    await S.noteLooks([job("c_broken", 1, ["Data Analyst"])]);
    eq("  and a look noted then does not make it brand new", (await S.pastBegan().catch((e) => String(e)))?.slice(0, 10), oldest);
    check("  and it is written whole again", (() => { try { return JSON.parse(readFileSync(began, "utf8")).at.slice(0, 10) === oldest; } catch { return false; } })());
  }
  rmSync(began);
  eq("the day it began, gone altogether: the same", (await S.pastBegan().catch((e) => String(e)))?.slice(0, 10), oldest);
  const markOf = path.join(dir, "history", "day.json");
  for (const [how, text] of [["empty", ""], ["cut short", '{"companies":3,"at":"20'], ["with no day in it", "{}"]]) {
    writeFileSync(markOf, text);
    check(`the last day's mark, ${how}: counts as none`, (await Tick.lastFold().catch(() => "broken")) === null);
    const ran = await Tick.pastTick(Date.parse("2027-03-01T09:00:00Z")).catch(() => null);
    check("  and the day folds, and writes it whole", !!ran && (await Tick.lastFold().catch(() => null))?.at === "2027-03-01T09:00:00.000Z" && !existsSync(`${markOf}.tmp`));
  }
  rmSync(markOf);
  console.error = saidBefore;
  if (wasBegan) writeFileSync(began, wasBegan);
  check("the day it began is kept, and goes off-site", !!wasBegan && safeRel("history-safe/began.json"));
  const r = await Tick.pastTick(NOW);
  check("the day folds and Monday's lists are made", !!r && (await Lists.weeks()).join() === "2027-03-01", [r, await Lists.weeks()]);
  const w = (await Lists.readWeek("2027-03-01"))!;
  const list = (rule: string, fn: string | null) => w.lists.find((l) => l.rule === rule && l.fn === fn)!;
  const { FUNCTIONS } = await import("../lib/tableFields");
  eq("each function's rule, by id, with its day and its number", [w.of, w.lists.length, list("two-1", null).ids, w.at], [5, FUNCTIONS.length, ["c_harbor"], new Date(NOW).toISOString()]);
  check("Finance's own rule picks the company its finance leader left", list("need-1", "Finance").ids.includes("c_harbor"), w.lists.filter((l) => l.n));
  eq("the raise is in the history too", one(await S.pastOf("c_harbor"), "raise $1M\u2013$5M").p, dago(100));
  const f = path.join(dir, "history-safe", "lists", "2027-03-01.json.gz");
  const bytes = readFileSync(f);
  utimesSync(f, new Date(0), new Date(0));
  await Tick.pastTick(NOW + 2 * DAY);
  check("a list is never made twice", readFileSync(f).equals(bytes) && statSync(f).mtimeMs === 0);
  check("and goes off-site with the backup", safeRel("history-safe/lists/2027-03-01.json.gz"));

  // Two weeks later two companies ask for a fractional: one on the list, one not.
  await Tab.tableInternals.mutate((s: Any) => {
    for (const [k, c] of [["e1", "c_harbor"], ["e2", "c_alder"]]) {
      s.engagements.push({ id: k, companyId: c, by: "scan", at: ago(-14), fields: { function: "Finance", title: "Fractional CFO" } });
      s.scan.roles[k] = { engagementId: k, companyId: c, firstSeen: ago(-14), lastSeen: ago(-14), closedAt: null, url: "https://jobs.example/z", source: "scan" };
    }
  });
  const n = (await Lists.countWeeks()).filter((x) => x.rule === "two-1")[0];
  eq("counted later: who asked on the list, and who did of all the others", [n.picked, n.already, n.asked, n.others, n.othersAsked], [1, 0, 1, 4, 1]);
  const lists = path.join(dir, "history-safe", "lists");
  const full = await Lists.countWeeks();
  for (const [how, b] of [["empty", Buffer.alloc(0)], ["cut short", bytes.subarray(0, bytes.length >> 1)], ["with no list in it", gzipSync("null")]] as const) {
    writeFileSync(path.join(lists, "2027-02-22.json.gz"), b);
    eq(`a list ${how}: read as none, and the others are counted as before`, [await Lists.readWeek("2027-02-22").catch(() => "broken"), await Lists.countWeeks().catch(() => "broken")], [null, full]);
  }
  rmSync(path.join(lists, "2027-02-22.json.gz"));
  await Lists.dropOldWeeks(NOW + 740 * DAY);
  eq("lists go after 24 months", await Lists.weeks(), []);

  delete process.env.RN_HISTORY;
  const sizes = () => files().map((x) => statSync(path.join(dir, "history", x)).size).join();
  const was = sizes();
  await S.noteLooks([job("c_alder", -20, ["Controller"])]);
  eq("switched off again, nothing new is kept", sizes(), was);
  await Tick.pastTick(NOW + 900 * DAY);
  check("and what is past its time still goes", !(await S.pastOf("c_harbor"))?.facts.size);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
