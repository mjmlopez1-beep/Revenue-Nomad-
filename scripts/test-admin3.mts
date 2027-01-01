/**
 * The new admin (RN_ADMIN3; lib/admin3.ts, app/api/admin/people, app/post/admin3):
 *  - off: no people route and nothing about it in the page; on: admins only;
 *  - THE PROMISE: a member's pipeline, network and notes never reach an admin by name while Merlin may not record their
 *    steps (lib/adminPromise.ts). Checked by taking all of it away and seeing that nothing said about a person changes;
 *  - a count that could point to one person is not given; a number with people opens exactly those people;
 *  - names come member by member, when Merlin may record their steps, and a total never says what the few others did;
 *  - every card and tool of the portal before is still reached, and every page draws, on an empty Merlin too;
 *  - 1,000 made-up members are counted without holding the server up (SLOW_MS at a time).
 * In process, on a made-up state. Every person here is made up.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-admin3-"));
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const SLOW_MS = 50;
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got)?.slice(0, 700)}`}`);
};

const entry = (id: string, created: number, dates: Record<string, number> = {}) => ({ id, companyId: `co_${id}`, stage: "sent", channel: "email", to: {}, source: "you", dates: { reach: ago(created), ...Object.fromEntries(Object.entries(dates).map(([k, v]) => [k, ago(v)])) }, via: {}, due: null, follow: 0, lastOut: ago(created), seen: {}, notes: [], log: [], createdAt: ago(created), updatedAt: ago(created) });
/** n made-up members and what they did. */
function world(n: number) {
  const id = (i: number) => `mem_p${i}`;
  const members = Array.from({ length: n }, (_, i) => ({ id: id(i), name: `Person ${String.fromCharCode(65 + (i % 26))}${i}`, email: `p${i}@merlin-people.co`, title: "Fractional CMO", token: `tok-p${i}`, at: ago(i % 40), proven: true, ...(i % 5 === 1 ? { referredBy: id(i - 1) } : i % 5 === 2 ? { beta: { at: ago(i % 40), src: "podcast" } } : {}) }));
  const pick = <T,>(f: (i: number) => T | null) => Object.fromEntries(members.flatMap((m, i) => ((v) => (v === null ? [] : [[m.id, v]]))(f(i)))) as Record<string, T>;
  return {
    companies: [], engagements: [], contacts: [], values: {}, unlocks: {}, verifications: {}, follows: {}, referralPaid: [], reportLog: [], held: [], benchRates: [], notMine: {}, tokens: {},
    members,
    profiles: pick((i) => (i % 4 ? { onboarded: true, ...(i % 6 === 0 ? { journey: { explore: true } } : {}) } : null)),
    seen: pick((i) => ago((i % 40) * (i % 3 === 0 ? 1 : 0.02))),
    firstOpen: pick((i) => (i % 7 ? new Date(Date.parse(ago(i % 40)) + 5 * 60_000).toISOString() : null)),
    pipeline: pick((i) => (i % 3 === 0 ? { entries: Array.from({ length: 1 + (i % 9) }, (_, k) => entry(`d${i}_${k}`, (i % 40) * 0.9, i % 6 === 0 ? { sent: (i % 40) * 0.8, replied: (i % 40) * 0.6, meeting: (i % 40) * 0.5 } : {})), intros: [] } : null)),
    network: pick((i) => (i % 8 === 0 ? { google: { connectedAt: ago(1) } } : null)),
    ledger: members.flatMap((m, i) => [{ memberId: m.id, delta: 10, reason: "welcome", ref: `w${i}`, at: m.at }, ...(i % 4 === 0 ? [{ memberId: m.id, delta: 1, reason: "fill", ref: `co_f${i}.industry`, at: ago((i % 40) * 0.7) }] : []), ...(i % 5 === 0 ? [{ memberId: m.id, delta: -3, reason: "unlock", ref: `co_u${i}.identity`, at: ago((i % 40) * 0.7) }] : [])]),
    signals: members.filter((_, i) => i % 11 === 0).map((m) => ({ memberId: m.id, name: "wall", at: ago(1) })),
    grow: { cap: {}, invites: [], pairs: [], noMail: [], noInvite: [], offer: {}, swept: {}, mapSeen: {}, agreed: {} },
  };
}
const seed = { builtAt: ago(90), members: [{ id: "mem_owner", name: "Olive Owner", email: "owner-a3@merlin-people.co", title: "Fractional CRO", token: "tok-owner" }], companies: [], engagements: [], contacts: [] };
writeFileSync(path.join(dir, "seed.json"), JSON.stringify(seed));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(world(60)));
for (const k of Object.keys(process.env)) if (/^(RN_|DATABASE_URL|RESEND_)/.test(k)) delete process.env[k];
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ADMIN_EMAILS: "owner-a3@merlin-people.co", RN_JOBS: "0", RN_PUBLIC_URL: "https://merlin.example.com" });

try {
  const { NextRequest } = await import("next/server");
  const t = await import("../lib/table");
  const A = await import("../lib/admin3");
  const P = await import("../lib/adminPortal");
  const route = await import("../app/api/admin/people/route");
  const get = async (tok: string | null, q = "", more = "") => {
    const r = await route.GET(new NextRequest(`https://merlin.example.com/api/admin/people${q}`, { headers: tok ? { cookie: `rn_table=${tok}${more}` } : {} }));
    return { status: r.status, j: (await r.json()) as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };

  /* off, and for whom */
  check("off: the route is not there, for an admin too, and the page is told nothing", (await get("tok-owner")).status === 404 && !("v3" in (await t.buildView("tok-owner")).admin!));
  process.env.RN_ADMIN3 = "1";
  check("on: admins only", (await get("tok-owner")).status === 200 && (await get("tok-p1")).status === 403 && (await get(null)).status === 403 && (await get("tok-owner", "", "; rn_as_member=1")).status === 403 && (await get("tok-p1", "?id=x")).status === 403);
  check("on: an admin's page has the new pages; a member's says nothing of them", (await t.buildView("tok-owner")).admin!.v3 === true && !JSON.stringify(await t.buildView("tok-p1")).includes('"v3"'));

  {
    // The page learns it from the metrics' own route (app/post/Admin.tsx): the tables it asks for carry none of the block.
    const M = await import("../app/api/admin/metrics/route");
    const metrics = async (tok: string, more = "") => {
      const r = await M.GET(new NextRequest("https://merlin.example.com/api/admin/metrics", { headers: { cookie: `rn_table=${tok}${more}` } }));
      return { status: r.status, text: await r.text() };
    };
    const on = await metrics("tok-owner");
    delete process.env.RN_ADMIN3;
    const off = await metrics("tok-owner");
    process.env.RN_ADMIN3 = "1";
    const again = await metrics("tok-owner");
    check("the metrics say the new pages are on, and stop at once when they are off", JSON.parse(on.text).admin.v3 === true && !("v3" in JSON.parse(off.text).admin) && JSON.parse(again.text).admin.v3 === true);
    const no = [await metrics("tok-p1"), await metrics("tok-owner", "; rn_as_member=1")];
    check("and say nothing of them to a member, or to an admin looking as one", no.every((r) => r.status === 403 && !r.text.includes("v3")));
    check("a table made for a page carries no metrics", !("admin" in (await t.buildView("tok-owner", { metrics: false }))));
  }

  /* the promise */
  type S = Awaited<ReturnType<typeof t.loadState>>;
  const seedNow = await t.loadSeed();
  const count = async (s: S, now = NOW) => A.countPeople(seedNow, s, P.portalReport(seedNow, s, now), now);
  const full = structuredClone(await t.loadState()) as S;
  // Everyone here keeps their steps to themselves, on whichever day this runs: from January 1, 2027 that is the switch off.
  const quiet = (but: number[]) => ({ off: Object.fromEntries(Array.from({ length: 60 }, (_, i) => i).filter((i) => !but.includes(i)).map((i) => [`mem_p${i}`, ago(3)])) });
  full.grow!.steps = quiet([]);
  const bare = structuredClone(full) as S;
  bare.pipeline = {};
  (bare as unknown as { network: object }).network = {};
  for (const p of Object.values(bare.profiles)) delete (p as { journey?: unknown }).journey;
  const F = await count(full);
  const B = await count(bare);
  const said = (k: typeof F) => k.a.people.map((p) => ({ ...p, page: k.page(p.id) }));
  check("there is something to keep: the totals see pipelines, networks and warm paths", F.a.did.save > 5 && F.a.did.meeting > 0 && F.a.did.google > 0 && F.a.did.warm > 0 && B.a.did.save === 0);
  check("THE PROMISE: with every pipeline, network and warm path taken away, nothing said about any person changes", JSON.stringify(said(F)) === JSON.stringify(said(B)));
  const nameless = (k: typeof F) => Object.fromEntries(Object.entries(k.a.counts).map(([x, c]) => [x, c.who && [...c.who].sort()]));
  const fa = nameless(F);
  const ba = nameless(B);
  const moved = Object.keys(fa).filter((k) => JSON.stringify(fa[k]) !== JSON.stringify(ba[k]) && fa[k] !== null);
  check("...nor who stands behind any number", moved.length === 0, moved);
  check("first value and habit are totals with nobody behind them", F.a.counts.st2.n > 5 && F.a.counts.st2.who === null && F.a.counts.st3.who === null);
  const pages = said(F);
  check("a stage is New, Set up or Paying, and no private step is on a page or in the list of steps not taken", pages.every((p) => [0, 1, 4].includes(p.stage) && !p.open && p.page!.dealsMoved === null && ![...p.page!.done.map((d) => d.key), ...p.page!.todo].some((k) => A.PRIVATE.has(k))));
  check("no company, deal, contact or note leaves the server", !/co_|\bd\d+_|notes|contact"/.test(JSON.stringify(F.a) + JSON.stringify(pages)));
  check("a private count is not given for a small group, for none or for all", A.countFor(3, 4) === null && A.countFor(0, 9) === null && A.countFor(9, 9) === null && A.countFor(4, 9) === 4);
  check("Journey counts what each step says: saved a first company is the same number wherever it shows", F.a.counts.st2.n === F.a.did.save, [F.a.counts.st2.n, F.a.did.save]);
  check("each source's first value follows that rule", F.a.sources.every((s) => s.first === null || (s.n >= A.GROUP_MIN && s.first > 0 && s.first < s.n)), F.a.sources);

  /* names come member by member: joined with Privacy 1.9, or from January 1, 2027, with the switch on (lib/policy/steps.ts) */
  const told = (who: number[], more: object = {}) => {
    const x = structuredClone(full) as S;
    x.grow!.agreed = Object.fromEntries(who.map((i) => [`mem_p${i}`, { v: "1.9", at: ago(1), how: "join" }])) as never;
    x.grow!.steps = quiet(who);
    Object.assign(x.grow!, more);
    return x;
  };
  const pubOf = (i: number) => t.tableInternals.pubId(`mem_p${i}`);
  const O = await count(told([6]));
  const six = O.page(pubOf(6))!;
  check("told, and theirs to show: their pipeline steps are on their page with a date, and no company is", six.open && ["save", "note", "reply", "meeting"].every((k) => six.done.some((d) => d.key === k && d.at)) && six.dealsMoved !== null && !/co_|d6_/.test(JSON.stringify(six)));
  const rest = (k: typeof F) => said(k).filter((p) => p.id !== pubOf(6));
  check("...and everyone else's page is exactly as it was", JSON.stringify(rest(O)) === JSON.stringify(rest(F)));
  check("...they alone stand behind the private numbers", ["did:save", "did:meeting", "st2"].every((k) => O.a.counts[k].who?.join() === pubOf(6)) && O.a.counts["did:save"].n > 1 && O.a.someOpen && !O.a.allOpen, O.a.counts["did:save"]);
  const early = { agreed: {} };
  const DAY1 = Date.parse("2027-01-01T12:00:00Z");
  check("from before, the moment before January 1, 2027: nothing about them shows", !(await count(told([6], early), DAY1 - 1)).page(pubOf(6))!.open);
  check("...and from then on their steps show, theirs alone", (await count(told([6], early), DAY1)).page(pubOf(6))!.open && !(await count(told([6], early), DAY1)).page(pubOf(7))!.open);
  check("the switch off puts them back", JSON.stringify(said(await count(told([6], { steps: { off: { ...quiet([6]).off, mem_p6: ago(0) } } })))) === JSON.stringify(said(F)));
  // All but three may be named: a total that counted the three would say, by what is left, what they did.
  const three = [0, 3, 1];
  const nearly = told(Array.from({ length: 60 }, (_, i) => i).filter((i) => !three.includes(i)));
  const without = structuredClone(nearly) as S;
  for (const i of three) delete without.pipeline![`mem_p${i}`];
  const [G, H2] = [await count(nearly), await count(without)];
  const nums = (k: typeof F) => JSON.stringify([k.a.counts, k.a.did, k.a.week, k.a.stayed, k.a.sources]);
  check("the last few with their steps to themselves are in no private total: with or without their deals, every number is the same", nums(G) === nums(H2) && G.a.did.save > 5);

  /* the numbers agree */
  const who = Object.entries(F.a.counts).filter(([, c]) => c.who);
  const ids = new Set(F.a.people.map((p) => p.id));
  check("every number with people is as many as its people, each once, each with a page", who.length > 12 && who.every(([, c]) => c.who!.length === c.n && new Set(c.who).size === c.n && c.who!.every((x) => ids.has(x))), who.filter(([, c]) => c.who!.length !== c.n).map(([k]) => k));
  check("the admin's own account is in no number", !F.a.people.some((p) => p.name === "Olive Owner") && F.a.hidden === 1 && F.a.counts.st0.n === 60);
  check("the funnel never grows on its way down", [1, 2, 3].every((i) => F.a.counts[`st${i}`].n <= F.a.counts[`st${i - 1}`].n));
  check("people who moved a deal this week is the portal's own number for the week", F.a.week.moved.at(-1)!.n === P.portalReport(seedNow, full, NOW).weeks.at(-1)!.advancing);
  const pid = F.a.people[0].id;
  check("one person's page, and a plain line for someone who isn't there", (await get("tok-owner", `?id=${encodeURIComponent(pid)}`)).j.person?.id === pid && (await get("tok-owner", "?id=nobody")).status === 400);

  /* what one person has: apps, connections, invites */
  const has = told([0, 1, 2]);
  const link = (a: number, b: number) => ({ by: `mem_p${a}`, to: `mem_p${b}`, at: ago(9), yes: ago(8) });
  Object.assign(has, {
    signins: undefined,
    network: { ...has.network, mem_p1: { google: { connectedAt: ago(30), status: "ok" } }, mem_p2: { google: { connectedAt: ago(30), status: "reconnect", goneAt: ago(2) } } },
    paths: { mem_p1: { linkedin: { at: ago(12), rows: [{ name: "Private Contact" }], skipped: 0 } } },
    integrations: { members: { mem_p1: { slack: { kind: "slack", url: "https://hooks.example.com/secret", addedAt: ago(5) }, alerts: {}, lastSent: {}, pending: {} } }, stats: { sent: {}, failed: 0, connects: 0, removes: 0 } },
    granola: { mem_p1: { connectedAt: ago(4), badAt: ago(1) } },
    connector: { clients: [], alerts: {}, grants: [{ id: "g1", memberId: "mem_p1", clientId: "x", clientName: "Claude", resource: null, scope: "", createdAt: ago(3), lastUsedAt: ago(1), access: [], refresh: { hash: "h", exp: ago(-9) } }, { id: "g2", memberId: "mem_p1", clientId: "y", clientName: "ChatGPT", resource: null, scope: "", createdAt: ago(80), lastUsedAt: ago(70), access: [], refresh: { hash: "h", exp: ago(9) } }] },
    peers: { passes: [{ id: "ps", by: "mem_p1", to: "mem_p7", at: ago(3) }], invites: [], teams: [] },
  });
  for (const m of has.members) delete (m as { referredBy?: string }).referredBy;
  Object.assign(has.grow!, { connects: [link(1, 2), link(5, 1), { ...link(1, 8), yes: undefined }], pairs: [{ a: "mem_p1", b: "mem_p9", at: ago(4), files: true }], invites: [{ id: "i1", by: "mem_p1", to: "hashed", name: "Rae Outside", email: "rae@merlin-people.co", src: "one", at: ago(6), path: "/", sent: ago(6) }, { id: "i2", by: "mem_p1", to: "hashed2", src: "one", at: ago(20), path: "/", joined: "mem_p6", joinedAt: ago(15) }, { id: "i3", by: "mem_p3", to: "hashed3", src: "one", at: ago(6), path: "/" }] });
  const HAS = await count(has);
  const pg1 = HAS.page(t.tableInternals.pubId("mem_p1"))!;
  const pubN = (i: number) => t.tableInternals.pubId(`mem_p${i}`);
  const app = (p: typeof pg1, k: string) => p.apps!.find((x) => x.key === k)!;
  check("connected apps come from what is saved, with the day, and one that stopped says so", pg1.apps!.length === 7 && app(pg1, "google").on && app(pg1, "google").at === ago(30) && app(pg1, "linkedin").at === ago(12) && !app(pg1, "csv").on && app(pg1, "slack").at === ago(5) && !app(pg1, "granola").on && !!app(pg1, "granola").broken && !app(pg1, "clay").on && app(pg1, "agent").at === ago(3) && app(pg1, "agent").brands!.join() === "claude" && !!app(HAS.page(pubN(2))!, "google").broken, pg1.apps);
  check("connected with: Connect said yes to, and joined from an invite; no contact, no passed lead, no open request; unnamed while the other may not be", pg1.links!.named.map((x) => x.id).join() === [pubN(2), pubN(6)].join() && pg1.links!.more === 1 && !JSON.stringify(pg1.links).includes(pubN(5)) && HAS.page(pubN(2))!.links!.named[0]?.id === pubN(1), pg1.links);
  check("invited: what Every invite says, only theirs", pg1.invites.length === 2 && pg1.invites[0].to === "Rae Outside (rae@merlin-people.co)" && pg1.invites[0].status === "Sent" && pg1.invites[1].joined === pubN(6) && JSON.stringify(pg1.invites.map((x) => [x.to, x.how, x.status])) === JSON.stringify(P.inviteLogOf(seedNow, has, new Set()).filter((x) => x.byId === pubN(1)).map((x) => [x.to, x.how, x.status])), pg1.invites);
  check("nothing from inside an app is on the page", !/Private Contact|hooks\.example|hashed|"h"/.test(JSON.stringify(pg1)));
  const shutOf = async (more: object) => { const x = structuredClone(has) as S; Object.assign(x.grow!, more); return (await count(x)).page(pubN(1))!; };
  const offNow = await shutOf({ steps: { off: { mem_p1: ago(0) } } });
  check("their switch off: no apps and no connections, for them or on anyone else's page by name", offNow.apps === null && offNow.links === null && offNow.invites.length === 2 && !(await count(Object.assign(structuredClone(has), { grow: { ...has.grow!, steps: { off: { mem_p1: ago(0) } } } }) as S)).page(pubN(2))!.links!.named.length);

  /* nothing the old portal had is lost */
  const React = await import("react");
  (globalThis as { React?: unknown }).React = React;
  const el = React.createElement;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const UI = await import("../app/post/admin3/Portal3");
  const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
  const old = src("app/post/admin2/Portal.tsx");
  const slotKeys = [...old.match(/export type SlotKey = ([^;]+);/)![1].matchAll(/"([\w.]+)"/g)].map((m) => m[1]);
  const view = await t.buildView("tok-owner");
  const report = (await P.portalFor("tok-owner")) as never;
  const slots = Object.fromEntries(slotKeys.map((k) => [k, el("i", { "data-slot": k })]));
  const items = UI.CONTROLS.flatMap((g) => g.items);
  const drawn = Object.fromEntries(items.map((x) => [x.key, renderToStaticMarkup(el("div", null, x.draw({ r: report, a: view.admin!, up: true, slots, open: () => {} } as never)) as never)]));
  const all = Object.values(drawn).join("");
  check("every tool the portal before drew has a page in Controls", slotKeys.length === 10 && slotKeys.every((k) => all.includes(`data-slot="${k}"`)), slotKeys.filter((k) => !all.includes(`data-slot="${k}"`)));
  const { PORTAL_SECTIONS: S0 } = await import("../app/post/admin2/Portal");
  const cards = (h: string) => [...h.matchAll(/data-ap-card="([^"]+)"/g)].map((m) => m[1]);
  const before = [el(S0.Growth, { r: report, a: view.admin!, slots: {} } as never), el(S0.DataQuality, { r: report, a: view.admin!, slots: {} } as never), el(S0.SystemHealth, { a: view.admin!, up: true } as never), el(S0.Tools, { slots: {} } as never), el(S0.Members, { r: report, open: () => {}, focus: null, slots: {}, go: () => {}, view: "test", setView: () => {} } as never)].flatMap((x) => cards(renderToStaticMarkup(x as never)));
  const lost = [...new Set(before)].filter((k) => !cards(all).includes(k));
  check("every card of Growth, Data, Health, Tools and Test accounts is on a page in Controls", before.length > 30 && !lost.length, lost);
  check("no control is empty, and each has a name of its own", items.every((x) => drawn[x.key].length > 30) && new Set(items.map((x) => x.key)).size === items.length, items.filter((x) => drawn[x.key].length <= 30).map((x) => x.key));
  check("a control that shows some cards shows only those", cards(drawn.invites).join() === "invite-log" && cards(drawn.backup).join() === "backup" && cards(drawn.slack).every((k) => k === "slack"), [cards(drawn.invites), cards(drawn.backup)]);
  check("the old pages stay one tap away", /href="#\/old"/.test(src("app/post/admin3/Portal3.tsx")) && /at !== "old"/.test(src("app/post/Admin.tsx")));

  /* the pages draw, and say nothing that isn't recorded */
  const draw = (a: typeof F.a) => {
    const c = { a, by: new Map(a.people.map((p) => [p.id, p])), now: NOW, view, stats: view.admin!, up: true };
    const people = { ...c, seg: "all", setSeg: () => {}, q: "", setQ: () => {}, focus: false };
    return { today: el(UI.PAGES3.Today, c as never), people: el(UI.PAGES3.People, people as never), number: el(UI.PAGES3.NumberPage, { ...c, k: "here" } as never), journey: el(UI.PAGES3.Journey, c as never), growth: el(UI.PAGES3.Growth, c as never) };
  };
  const html = Object.fromEntries(Object.entries(draw(F.a)).map(([k, x]) => [k, renderToStaticMarkup(x as never)]));
  const empty = structuredClone(full) as S;
  Object.assign(empty, { members: [], pipeline: {}, seen: {}, ledger: [], signals: [], firstOpen: {}, profiles: {} });
  const E = await count(empty);
  const none = Object.values(draw(E.a)).map((x) => renderToStaticMarkup(x as never)).join("");
  check("every page draws, with 60 people and with nobody", Object.values(html).every((h) => h.length > 200) && !/NaN|undefined|Infinity/.test(Object.values(html).join("") + none), none.match(/.{40}(NaN|undefined|Infinity).{40}/)?.[0]);
  const adm = (x: object) => ({ errors: { on: true, now: { errors: 0 } }, storage: { warn: false, volume: { usedPct: 12 } }, ...x }) as never;
  check("the line at the foot of Today names what is wrong", UI.wrongWith(adm({}), true).length === 0 && UI.wrongWith(adm({ storage: { warn: true, volume: { usedPct: 78.2 } } }), true).join() === "Merlin's disk is 78% full." && UI.wrongWith(adm({ errors: { now: { errors: 2 } }, storage: { warn: true, volume: { usedPct: 78.2 } } }), false).length === 3);
  check("People hides the Saved a first company and Habit filters until they can be named", !/data-a3-seg="s2"/.test(html.people) && !/data-a3-seg="s3"/.test(html.people) && /data-a3-seg="s4"/.test(html.people));
  // Some may be named and some not (told: everyone but the last 9): the faces and the number after them make the headline.
  // Their moves are of now, so the week holds them on a Monday too.
  const thisWeek = told(Array.from({ length: 60 }, (_, i) => i).filter((i) => i > 8), { });
  for (const i of [0, 3, 6, 9, 12, 15, 18]) thisWeek.pipeline![`mem_p${i}`]!.entries!.push(entry(`now${i}`, 1, { sent: 0 }) as never);
  const some = await count(thisWeek);
  const hero = renderToStaticMarkup(draw(some.a).today as never).match(/data-a3-hero.*?<\/section>/s)![0];
  const faces = (h: string) => (h.match(/class="[^"]*\ba3-av\b(?![^"]*a3-more)/g) ?? []).length + Number(h.match(/>\+(\d+)</)?.[1] ?? 0);
  const inWeek = some.a.week.moved.at(-1)!.n;
  check("Today's faces and the number after them are as many as the headline says, named or not", inWeek === some.a.counts.moved.n && inWeek > some.a.counts.moved.who!.length && some.a.counts.moved.who!.length > 0 && faces(hero) === inWeek, [inWeek, some.a.counts.moved.who!.length, faces(hero)]);
  const [un, out] = [some.a.people.filter((x) => !x.open).length, inWeek - some.a.counts.moved.who!.length];
  check("...and what is left of the headline is some of a group of 5 or more, never one of them", un >= A.GROUP_MIN && out > 0 && out < un, [out, un]);
  check("a number without names is no link", !/href="#\/n\/st2"/.test(html.journey) && /href="#\/n\/st0"/.test(html.journey));
  const W = await import("../app/post/admin3/words");
  check("a beta link reads as a person would say it", W.betaWords("linkedin") === "LinkedIn beta link" && W.betaWords("podcast") === "Podcast beta link" && W.betaWords("founders-club") === "Founders-club beta link" && W.betaWords("") === "Beta link" && F.a.sources.some((x) => x.label === "Podcast beta link"));
  const words = src("app/post/admin3/Portal3.tsx") + src("app/post/admin3/words.ts");
  check("no em dash, and no Give credits (there is no tool for it)", !/\u2014/.test(words) && !/Give credits|Hollow dot/i.test(words));

  /* how people signed up */
  {
    const k = structuredClone(full) as S;
    const mine = (i: number) => `mem_p${i}`;
    const trial = { trialStartedAt: ago(30), trialEndsAt: ago(16) };
    k.billing = { members: Object.fromEntries(Array.from({ length: 50 }, (_, i) => [mine(i), { ...(i % 5 === 0 ? { founding: { at: ago(i % 40) } } : {}), ...(i % 9 ? trial : {}), ...(i % 10 === 0 ? { proUntil: ago(-20), paidSince: ago(5) } : {}) }])) } as never;
    for (const [i, m] of k.members.entries()) if (i % 6 === 0) (m as { beta?: unknown }).beta = { at: m.at };
    process.env.RN_BILLING = "1";
    const G = await count(k);
    delete process.env.RN_BILLING;
    const all = G.a.signs;
    const sum = (f: (x: (typeof all)[number]) => number) => all.reduce((n, x) => n + f(x), 0);
    const paid = G.a.counts.paying.n;
    check("how people signed up adds up to everyone, to who joined this week and to who pays", all.length === 4 && paid > 0 && sum((x) => x.n.all) === G.a.people.length && sum((x) => x.n.week) === G.a.counts.new.n && sum((x) => x.paying) === paid && all.every((x) => x.n.week <= x.n.month || x.n.week <= x.n.all), all);
    const seen = all.flatMap((x) => G.a.counts[`sign:${x.kind}:all`].who!);
    check("each person signed up one way, and their page says the same", new Set(seen).size === seen.length && all.every((x) => G.a.counts[`sign:${x.kind}:all`].who!.every((id) => G.page(id)!.kind === x.kind)));
    const founding = all.find((x) => x.kind === "founding")!;
    check("founding members are the old portal's number, and come before the beta link", founding.n.all === P.portalReport(seedNow, k, NOW).revenue.founding.signups && G.page(t.tableInternals.pubId(mine(0)))!.kind === "founding", founding);
    check("nothing on file is said to be not recorded, never guessed", A.signKindOf(undefined, undefined) === "none" && A.signKindOf({}, null) === "none" && A.signKindOf(trial, null) === "standard" && A.signKindOf(trial, { at: ago(1) }) === "beta");
    const shown = renderToStaticMarkup(el(UI.PAGES3.Growth, { a: G.a, by: new Map(G.a.people.map((p) => [p.id, p])), now: NOW, view, stats: view.admin!, up: true } as never) as never);
    check("Growth shows each kind, opening its people", all.every((x) => shown.includes(`data-a3-sign="${x.kind}"`) && shown.includes(`href="#/n/sign:${x.kind}:all"`)) && /Standard trial/.test(shown) && /Not recorded/.test(shown));
  }

  /* Data */
  {
    const D = await import("../lib/adminData");
    const D3 = await import("../app/post/admin3/Data3");
    const d = structuredClone(full) as S;
    const v = (days: number, by = "mem_p1") => ({ value: "x", by, at: ago(days), status: "live" });
    Object.assign(d, {
      companies: [{ id: "co_new", name: "Made Up Co", by: "mem_p1", at: ago(1) }],
      contacts: [{ id: "ct_1", engagementId: null, companyId: "co_new", by: "mem_p1", at: ago(2) }, { id: "ct_2", engagementId: null, companyId: "co_new", by: "mem_p1", at: ago(20) }, { id: "ct_3", engagementId: null, companyId: "co_new", by: "mem_owner", at: ago(1) }],
      values: { "co_new.hq": v(1), "co_new.industry": v(30), "co_new.about": v(2, "website"), "co_new.website": { ...v(1), status: "removed" }, "ct_1.name": v(1), "co_new.revenue": v(1, "mem_owner"), "co_new.size": v(-3) },
      funding: { days: { "2026-12-01": ago(3) }, lastRunAt: ago(1), last: { error: "SEC said no" }, raises: [{ at: ago(1) }, { at: ago(40) }] },
      leaders: { co_new: { status: "failed", checkedAt: ago(1), readAt: ago(6), functions: {} } },
      scan: { lastRunAt: ago(1), lastOkAt: ago(4), sources: [], roles: {} },
      about: { companies: {}, lastRun: { startedAt: ago(1), endedAt: null, total: 5, done: 5, failed: 5 } },
    });
    const rows = Object.fromEntries((await D.freshFor({ companies: [] }, d, new Set(["mem_owner"]), NOW)).map((r) => [r.key, r]));
    check("a read that failed is not a read: each date is the last one that worked", rows.roles.read === ago(4) && rows.people.read === ago(6) && rows.funding.read === ago(3) && rows.facts.read === null, rows);
    check("new is the last 7 days alone, with no removed fact, person's fact, future date or test account", rows.people.added === 1 && rows.funding.added === 1 && rows.facts.added === 2 && rows.roles.added === null, rows);
    const blank = await D.freshFor({ companies: [] }, { contacts: [], companies: [], values: {} } as never, new Set(), NOW);
    check("nothing read yet has no date and no number", blank.every((r) => r.read === null && !r.added));
    check("the Data page's dates come with the report, and only with the new admin on", Array.isArray((report as { data: { fresh?: unknown[] } }).data.fresh));
    const job = (o: object) => ({ id: "about", name: "About texts", what: "", every: "daily", hourUtc: 9, off: null, running: false, canRun: true, lastAt: ago(0.5), lastNote: null, lastFailed: false, nextAt: ago(-0.5), ...o }) as never;
    const said = (...o: object[]) => D3.dataTitle(o.map(job), false, NOW);
    check("the headline is what the jobs say: failed and late are named, off is not a fault", said({}, {}) === "Merlin's data is up to date." && said({}, { lastFailed: true }) === "1 job needs a look." && said({ lastAt: ago(3) }, { lastFailed: true }, { every: "weekly", lastAt: ago(7) }) === "2 jobs need a look." && said({ off: "Off", lastAt: ago(90) }) === "No job is switched on." && said({ off: "Off", lastAt: ago(90) }, {}) === "Merlin's data is up to date.");
    const jobs = renderToStaticMarkup(el(D3.Jobs, { jobs: [job({ lastFailed: true }), job({ id: "radar", name: "Crystal Ball" })], timerOn: true, busy: null, run: () => {} } as never) as never);
    check("each job has its last run, its next run and Run now", (jobs.match(/Last run/g) ?? []).length === 2 && (jobs.match(/Next run/g) ?? []).length === 2 && (jobs.match(/Run now/g) ?? []).length === 2 && />Failed</.test(jobs));
    const J = await import("../app/post/AdminJobs");
    check("a run that sends email asks first, on the Data page as on the jobs' own card", !!J.SENDS.radar && !!J.SENDS.scan && /SENDS\[r\.id\] \? setAsk\(true\) : run\(\)/.test(src("app/post/admin3/Data3.tsx")) && (src("app/post/AdminJobs.tsx").match(/<RunAsk/g) ?? []).length === 1);
    const todo = D3.toClean({ reported: [{}, {}] as never }, { pendingSeats: [{}], names: { claims: [{}], forget: [] } } as never);
    check("what waits is counted, and every line opens a control that is there", todo.map((x) => x.n).join() === "2,1,1,0" && todo.every((x) => items.some((y) => y.key === x.to)));
    const portal = src("app/post/admin3/Portal3.tsx");
    check("a button in an old page opens a control that is there, and none does nothing", !/\bgo=\{noop\}/.test(portal) && [...portal.matchAll(/goTo\("c\/(\w+)"\)/g)].length >= 2 && [...portal.matchAll(/goTo\("c\/(\w+)"\)/g)].every((m) => items.some((y) => y.key === m[1])));
    check("Create a test member, on Test accounts, opens New test member", /key: "tests"[^\n]*goTo\("c\/newtest"\)/.test(portal));
    check("the links on Data go to controls that are there", [...src("app/post/admin3/Data3.tsx").matchAll(/href="#\/c\/(\w+)"|to: "(\w+)"/g)].every((m) => items.some((y) => y.key === (m[1] ?? m[2]))));
  }

  /* The scan's boards */
  {
    const { boardRows } = await import("../app/post/Admin");
    const at = "2026-12-04T12:00:00Z";
    const src1 = (source: string, fetched: number, matched: number, error?: string) => ({ source, fetched, matched, ...(error ? { error } : {}) });
    const b = (source: string, healthy: boolean, o: object = {}) => ({ source, healthy, lastOkAt: at, baseline: 20, workedAt: at, ...o });
    const rows = boardRows({
      scan: { sources: [src1("quiet", 0, 0, "No postings read"), src1("few", 5, 5), src1("fine", 40, 20), src1("first", 0, 0, "HTTP 403 from jobs.example")] },
      boards: [b("quiet", false), b("few", true, { low: true }), b("fine", true), b("first", false, { baseline: 0, lastOkAt: null, workedAt: null })],
    } as never);
    const of = (s: string) => rows.find((r) => r.source === s)?.problem ?? null;
    check("a board that stopped giving postings says so, with the day it last worked", /^No postings read\. Last worked Dec 4, .*It usually matches 20 roles\.$/.test(of("quiet") ?? ""), of("quiet"));
    check("one under half of its usual twice says so, a clean one says nothing", of("few") === "Under half of its usual, two runs in a row." && of("fine") === null, [of("few"), of("fine")]);
    check("one that never worked says so", (of("first") ?? "").startsWith("HTTP 403 from jobs.example. Never worked."), of("first"));
  }

  /* What each run came to */
  {
    const O = await import("../lib/jobOutcome");
    const JB = await import("../lib/jobs");
    const f = (o: object) => ({ at: ago(1), read: 40, tried: 50, failed: 0, got: 3, ...o });
    const says = (job: string, o: object) => O.outcomeOf(job as never, f(o)).said;
    check("a run says what it read and what came of it", says("scan", { read: 5210, tried: 5210, got: 37 }) === "Read 5,210 job boards. 37 new roles." && says("funding", { read: 1, tried: 1, got: 0 }) === "Read 1 filing. Found nothing new." && says("radar", { got: 1 }) === "Sent to 1 person." && says("about", { read: 0, tried: 0, got: 0 }) === "Had nothing to read.");
    check("some boards that did not answer are said", says("scan", { read: 11, tried: 13, failed: 2, got: 1 }) === "Read 11 of 13 job boards. 1 new role.");
    const cut = O.outcomeOf("leaders" as never, f({ cut: true, read: null, tried: 90, of: 200 }));
    const no = O.outcomeOf("funding" as never, f({ read: 0, tried: 0, got: 0, stopped: "SEC refused the request (403) for /Archives/x; the run stopped" }));
    check("a failed run says why, then what it still managed, never the raw error", cut.failed && cut.said === "Merlin restarted. Checked 90 of 200 companies." && no.failed && no.said === "The SEC site refused Merlin. Nothing was read." && says("about", { stopped: "error: boom at 10.0.0.1" }) === "Merlin hit an error. Read 40 companies.", { cut, no });
    check("a run of before the counts were kept says only what it went through", says("about", { read: null, got: null }) === "Checked 50 companies.");
    const s0 = structuredClone(full) as S;
    const rec = (id: string, days: number, o: object = {}) => ({ id, job: "about", where: "web", startedAt: ago(days), endedAt: ago(days), done: 9, failed: 0, pages: 0, paidCalls: 0, paidCredits: 0, paidUsd: 0, ...o });
    Object.assign(s0, {
      about: { companies: {}, lastRun: { startedAt: new Date(NOW - DAY + 40).toISOString(), endedAt: ago(1), total: 9, done: 9, filled: 2, unchanged: 5, skipped: 1, failed: 1 } },
      jobRuns: [rec("a", 7, { endedAt: null }), rec("b", 6), rec("c", 5, { read: 8, got: 0 }), rec("d", 4), rec("e", 3), rec("f", 2), rec("g", 1), { ...rec("h", 0.1), job: "leaders" }],
    });
    const runs = JB.runsOf(s0, "about", false);
    check("the last five runs, newest first, the last one once", runs.length === 5 && runs[0].said === "Read 7 companies. 2 About texts added." && runs[3].said === "Checked 9 companies." && runs.every((x, i) => !i || x.at < runs[i - 1].at), runs);
    check("a run going now is not told as one that ended", JB.runsOf({ ...s0, about: undefined, jobRuns: [rec("a", 2), rec("b", 0, { endedAt: null })] } as never, "about", true).length === 1 && JB.runsOf({ ...s0, about: undefined, jobRuns: [rec("a", 2), rec("b", 0, { endedAt: null })] } as never, "about", false)[0].failed);
    const err = { ...s0, about: { companies: {}, lastRun: { startedAt: ago(1), endedAt: null, total: 20, done: 6, filled: 1, unchanged: 2, skipped: 0, failed: 3 } }, jobRuns: [rec("a", 1, { done: 6, stopped: "error: boom" })] };
    check("a run its own log says hit an error is not told as a restart", JB.runsOf(err as never, "about", false)[0].said === "Merlin hit an error. Checked 6 of 20 companies.", JB.runsOf(err as never, "about", false));
    check("a job with nothing on file has no outcome", JB.runsOf({ ...s0, funding: undefined, jobRuns: [] } as never, "funding", false).length === 0);
    const { noteJobRun } = await import("../lib/worker/runs");
    await noteJobRun("scan", ago(0), { done: 13, failed: 1, read: 12, got: 4 });
    const kept = (await t.loadState()).jobRuns?.filter((r) => r.job === "scan").pop();
    check("the scan, Crystal Ball and the portfolio reader keep each run from now on", kept?.got === 4 && kept.read === 12 && !!kept.endedAt && ["lib/table.ts", "lib/radar/index.ts", "lib/investors/run.ts"].every((x) => /noteJobRun\(/.test(src(x))), kept);
  }

  /* New York's days */
  const NY = await import("../lib/nyTime");
  const wall = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const hours = Array.from({ length: 366 * 24 * 3 }, (_, i) => Date.UTC(2026, 0, 1) + i * 3_600_000 + 30 * 60_000);
  check("New York's clock, every hour of three years", hours.every((t) => wall.format(t).replace(", ", "T") === new Date(NY.nyWall(t)).toISOString().slice(0, 16)));
  const eve = Date.parse("2026-12-24T01:30:00Z");
  check("8:30 in the evening in New York is still that day", NY.when("2026-12-24T00:30:00Z", eve) === "Today" && NY.when("2026-12-23T14:00:00Z", eve) === "Today" && NY.when("2026-12-23T02:00:00Z", eve) === "Yesterday" && NY.when("2026-12-22T02:00:00Z", eve) === "Dec 21" && NY.day("2026-12-21") === "Dec 21" && NY.when(null, eve) === "Not yet");
  const sunday = structuredClone(full) as S;
  const [late, start] = ["2026-12-21T03:00:00Z", "2026-12-21T06:00:00Z"];
  sunday.members = [0, 1].map((i) => ({ ...sunday.members[0], id: `mem_p${i}`, name: `Week ${i}`, token: `tok-w${i}`, email: `w${i}@merlin-people.co`, referredBy: undefined, at: [late, start][i] })) as never;
  Object.assign(sunday, { seen: { mem_p0: late, mem_p1: start }, pipeline: Object.fromEntries([late, start].map((iso, i) => [`mem_p${i}`, { entries: [{ ...entry(`w${i}`, 1), createdAt: iso, dates: { reach: iso, sent: iso } }], intros: [] }])) });
  const Wk = await count(sunday, eve);
  check("Sunday at 10 PM in New York is last week, in every number on Today and in the old portal's", Wk.a.counts.here.n === 1 && Wk.a.counts.new.n === 1 && Wk.a.week.moved.at(-1)!.n === 1 && Wk.a.week.moved.at(-2)!.n === 1 && Wk.a.week.first === 1 && Wk.a.cohorts.length === 2 && P.portalReport(seedNow, sunday, eve).weeks.at(-1)!.advancing === 1 && P.portalReport(seedNow, sunday, eve).weeks.at(-1)!.signups === 1, [Wk.a.counts.here, Wk.a.counts.new, Wk.a.week, Wk.a.cohorts]);
  const css = src("app/post/admin3/admin3.css");
  check("a tile's faces and the number after them are everyone, on a phone too", /<Faces list=\{who\} max=\{2\} \/>/.test(src("app/post/admin3/Portal3.tsx")) && !/\.a3-t3 \.a3-faces[^{]*\{ display: none/.test(css));

  /* 1,000 people */
  const big = world(1000) as unknown as S;
  P.portalReport(seedNow, structuredClone(big) as S, NOW);
  const report0 = P.portalReport(seedNow, big, NOW);
  let last = performance.now();
  let worst = 0;
  const pause = () => {
    worst = Math.max(worst, performance.now() - last);
    return new Promise<void>((r) => setImmediate(() => ((last = performance.now()), r())));
  };
  const runs: { all: number; held: number }[] = [];
  for (let i = 0; i < 5; i++) {
    worst = 0;
    const s0 = structuredClone(big) as S;
    const from = (last = performance.now());
    await A.countPeople(seedNow, s0, report0, NOW, pause);
    await pause();
    runs.push({ all: performance.now() - from, held: worst });
  }
  const mid = (k: "all" | "held") => +runs.map((r) => r[k]).sort((a, b) => a - b)[2].toFixed(1);
  const rep: { all: number; held: number }[] = [];
  for (let i = 0; i < 5; i++) {
    worst = 0;
    const s0 = structuredClone(big) as S;
    await new Promise((r) => setImmediate(r));
    const from = (last = performance.now());
    await P.portalReportSliced(seedNow, s0, NOW, {}, pause);
    await pause();
    rep.push({ all: performance.now() - from, held: worst });
  }
  const midR = (k: "all" | "held") => +rep.map((r) => r[k]).sort((a, b) => a - b)[2].toFixed(1);
  check("the report in slices is the report", JSON.stringify(await P.portalReportSliced(seedNow, big, NOW, {}, pause)) === JSON.stringify(report0));
  console.log(`\n1,000 members, middle of 5 runs: people and counts ${mid("all")} ms in all, at most ${mid("held")} ms at a time; the report they read ${midR("all")} ms in all, at most ${midR("held")} ms at a time.\n`);
  check(`1,000 members: never more than ${SLOW_MS} ms at a time`, mid("held") <= SLOW_MS && midR("held") <= SLOW_MS, { runs, rep });
} catch (e) {
  failed++;
  console.log("FAIL  the suite stopped:", e);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
