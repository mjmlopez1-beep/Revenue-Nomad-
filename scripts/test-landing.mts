/**
 * The first screen after an email's button keeps the email's promise (RN_LANDING, lib/landing.ts), on made-up data:
 *
 *   in process   the claim page's fact counted again (hiring, held seats, looked), what it says once a count falls, that a
 *                key only opens its own link's fact, that a link names nobody and no company its page keeps locked, who an
 *                invite is from, the connection both ways and who it leaves out, that all of it is off by default,
 *                that the lead part has its own switch (RN_LANDING_LEAD) and off is as it was,
 *                and what a connection made by an invite never opens (the inviter's file, Google and other connections)
 *   in a browser at 390 and 1280: an invite to the inviter's card and Home, the claim emails' pages, a claim through set-up to
 *                Home (one seat, several, one an admin checks, through the emailed link, left and picked up), a member's
 *                claim, and a referred lead
 *
 *   npx tsx scripts/test-landing.mts                                      in process
 *   npm run build && LANDING_PORT=7391 npx tsx scripts/test-landing.mts   both
 *   LANDING_SHOTS=<dir>   a picture of each step       LANDING_OFF=1   the same links with the switch off, pictures only
 *   LANDING_W=390         that width                   LANDING_ONLY=invite,lead
 *   LANDING_PART=2/4      one of CI's four suites (PARTS below): together they run every check once
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { PEERS, TOK, WORLD_UNSET, worldEnv, writeWorld } from "./homeLoopWorld.mts";
import { stopServer } from "./testServer.mjs";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.LANDING_PORT ?? 0);
const SHOTS = process.env.LANDING_SHOTS ?? "";
const OFF = process.env.LANDING_OFF === "1";
const list = (v: string | undefined) => (v ?? "").split(",").filter(Boolean);
/** Every scene of the browser walk, in its order. */
const SCENES = ["kept", "invite", "demand", "peers", "looked", "gone", "wait", "several", "member", "lead", "leadelse", "leadoff", "mail"];
/* FIRST: pages typed in before their code is up, on a slowed phone: as long as all the others together. */
const FIRST = ["kept"];
const REST = SCENES.filter((x) => !FIRST.includes(x));
/** CI's suites landing, landing-2, landing-3 and landing-4 (scripts/test-all.sh): the whole file, each check in one of them. */
const PARTS = [
  { rules: false, w: 390, scenes: FIRST },
  { rules: true, w: 390, scenes: REST },
  { rules: false, w: 1280, scenes: FIRST },
  { rules: false, w: 1280, scenes: REST },
];
const partOf = process.env.LANDING_PART ?? "";
const part = partOf ? PARTS[Number(partOf.split("/")[0]) - 1] : null;
if (partOf && (!part || partOf.split("/")[1] !== String(PARTS.length))) throw new Error(`LANDING_PART=${partOf}: there are ${PARTS.length} parts`);
if (partOf && (process.env.LANDING_W || process.env.LANDING_ONLY)) throw new Error("LANDING_PART goes alone: it sets the width and the scenes");
const WIDTHS = part ? [part.w] : list(process.env.LANDING_W).map(Number);
const ONLY = part ? part.scenes : list(process.env.LANDING_ONLY);
for (const x of ONLY) if (!SCENES.includes(x)) throw new Error(`LANDING_ONLY=${x}: no such scene`);
const DAY = 86_400_000;
const T0 = Date.now();
const iso = (days: number) => new Date(T0 + days * DAY).toISOString();
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};

const dir = mkdtempSync(path.join(tmpdir(), "rn-landing-"));
const SEED_KEY = Buffer.alloc(32, 7).toString("base64");
for (const k of WORLD_UNSET) delete process.env[k];
Object.assign(process.env, worldEnv(dir), { RN_INTEL_SEED_KEY: SEED_KEY, RN_LANDING: "1", RN_LANDING_LEAD: "1" });

const { emptyGrow } = await import("../lib/growCore");
const { mailKeyOf } = await import("../lib/claimPilot");
const { claimToken } = await import("../lib/claimToken");
const { inviteCode, tableInternals } = (await import("../lib/table")) as any;

const DANA = "mem_loop_dana";
const LONG = "mem_loop_long";
const INV = "ivmadeuptaylor01";
const LEAD = "leadkeymadeup0000000001";
/** The same lead to two more people: one opens it with only the lead part off, one with all of it off. */
/** Leads that go another way: turned off, run out, turned off after Accept, opened by a member, and sent to an address that is a member's now. */
const LEADS_ELSE = { off: "leadkeymadeupoff0000001", old: "leadkeymadeupold0000001", late: "leadkeymadeuplate000001", other: "leadkeymadeupother00001", mine: "leadkeymadeupmine000001" };
const LEADS_OFF = ["leadkeymadeup0000000002", "leadkeymadeup0000000003"];
/** The seats the claim emails went to: [id, company, function, role, name, the fact the email led with, its key]. */
const SEATS = {
  demand: ["e_lnhiring01", "c_lphalcyon", "Sales", "Fractional VP Sales", "Taylor Reedmade", "demand", "cmkeydemand00001"],
  peers: ["e_lnpeers001", "c_lpcedarrow", "Customer Success", "Fractional CCO", "Jules Marchmade", "peers", "cmkeypeers000001"],
  looked: ["e_lnlooked01", "c_lpashgrove", "Finance", "Fractional CFO", "Kit Solmade", "looked", "cmkeylooked00001"],
  // The email said companies were hiring this function; none is now.
  gone: ["e_lngone0001", "c_lppinecrest", "Finance", "Fractional CFO", "Wren Aldermade", "demand", "cmkeygone0000001"],
  // Someone else joins and claims it: an admin checks first.
  wait: ["e_lnwait0001", "c_lpporthaven", "Sales", "Fractional VP Sales", "Nico Waitmade", "demand", "cmkeywait0000001"],
  // Two seats under one name (world adds the second).
  two: ["e_lntwo00001", "c_lptidewater", "Sales", "Fractional CRO", "Ada Twomade", "demand", "cmkeytwo00000001"],
  // Joined through the emailed link; and a member already set up.
  mail: ["e_lnmail0001", "c_lpwillowbk", "Marketing", "Fractional CMO", "Bo Mailmade", "demand", "cmkeymail0000001"],
  member: ["e_lnmember01", "c_lpredcliff", "Sales", "Fractional VP Sales", "Avery Loopmade", "demand", "cmkeymember00001"],
  // The company has an open role, so the page never names it to a visitor.
  shut: ["e_lnshut0001", "c_lpnorthwind", "Marketing", "Fractional CMO", "Remy Oakmade", "looked", "cmkeyshut0000001"],
} as const;
type Seat = keyof typeof SEATS;
const claimPath = (k: Seat) => `/claim/${claimToken(SEATS[k][0])}?cm=${SEATS[k][6]}&pk=${tableInternals.claimMailKey(SEATS[k][0], heldAt(k))}`;
/** Where Merlin emails each seat's person: the link it sends there carries the mark (pk) that claims at once. */
const heldAt = (k: Seat) => `${k}.held@example.com`;

function world(d: string, change?: (seed: any, st: any) => void) {
  writeWorld(d, T0);
  const [sf, f] = [path.join(d, "intel-seed.json"), path.join(d, "intel.json")];
  const seed = JSON.parse(readFileSync(sf, "utf8"));
  const st = JSON.parse(readFileSync(f, "utf8"));
  for (const [id, companyId, fn, role, operator] of Object.values(SEATS)) seed.engagements.push({ id, companyId, holderKey: `p_${id}`, holderFrom: "public profile", fields: { source: "Seat scan", role, function: fn, type: "Fractional", status: "Active", start: "2025-02", operator } });
  seed.engagements.push({ id: "e_lntwo00002", companyId: "c_lpoakhaven", holderKey: `p_${SEATS.two[0]}`, holderFrom: "public profile", fields: { source: "Seat scan", role: "Fractional CRO", function: "Sales", type: "Fractional", status: "Active", start: "2025-05", operator: SEATS.two[4] } });
  st.values = { ...st.values, ...Object.fromEntries((Object.keys(SEATS) as Seat[]).map((k) => [`p_starter_${SEATS[k][0]}.email`, { value: heldAt(k), by: "starter", at: iso(-9), status: "live" }])) };
  st.claimPilot = { sends: Object.fromEntries(Object.values(SEATS).map(([seat, , , , , hook, key]) => [key, { to: `h_${key}`, seat, hook, at: iso(-1), sent: iso(-1) }])), stopped: [] };
  const lookers = [...PEERS.slice(0, 5).map((x) => x.id), DANA];
  st.lockedViews = ["c_lpashgrove", "c_lpnorthwind"].flatMap((companyId) => lookers.map((memberId, i) => ({ memberId, companyId, day: iso(-i - 1).slice(0, 10) })));
  const email = "taylor.new@example.com";
  st.grow = { ...emptyGrow(), ...st.grow, invites: [{ id: INV, by: DANA, to: mailKeyOf(email), email, name: "Taylor", src: "one", at: iso(-1), sent: iso(-1), path: `/?ref=${inviteCode(DANA)}` }] };
  // Dana's own network: a LinkedIn file, Google contacts, a shared line of sight, and Leah, connected with Dana.
  st.profiles[DANA] = { ...st.profiles[DANA], sightShare: true };
  st.unlocks = { ...st.unlocks, "c_lpquarryan.identity": [DANA] };
  st.paths = { ...st.paths, [DANA]: { linkedin: { at: iso(-9), skipped: 0, rows: [{ f: "Fritz", l: "Filemade", c: "Quarry Analytics", p: "CEO", d: "2023-01-01", u: "fritz-made-up" }] } } };
  st.network = { ...st.network, [DANA]: { con: { at: iso(-9), unmatched: 0, real: 1, companies: { c_lpjunipergr: { people: [{ key: "gia@junipergrid.example", email: "gia@junipergrid.example", name: "Gia Gmailmade", src: ["contacts"], both: true, emails: 9 }], contacts: 1, emails: 9 } } } } };
  st.grow.pairs = [...(st.grow.pairs ?? []), { a: DANA, b: "mem_loop_leah", at: iso(-20), files: true }];
  st.peers.links = [{ id: "ll_madeup", key: LEAD, by: DANA, companyId: "c_lpfernhill", name: "Lee Novemade", email: "lee.new@example.com", why: "They need a sales lead this quarter.", way: "know", at: iso(-1), exp: iso(6), sent: iso(-1) }];
  LEADS_OFF.forEach((key, i) => st.peers.links.push({ ...st.peers.links[0], id: `ll_madeup${i}`, key, email: `lee.off${i}@example.com` }));
  const base = st.peers.links[0];
  st.peers.links.push(
    { ...base, id: "ll_else_off", key: LEADS_ELSE.off, email: "lee.gone@example.com", off: iso(-0.5) },
    { ...base, id: "ll_else_old", key: LEADS_ELSE.old, email: "lee.old@example.com", exp: iso(-0.5) },
    { ...base, id: "ll_else_late", key: LEADS_ELSE.late, email: "lee.late@example.com" },
    { ...base, id: "ll_else_other", key: LEADS_ELSE.other, email: "lee.other@example.com" },
    { ...base, id: "ll_else_mine", key: LEADS_ELSE.mine, email: "loop-long@example.com" },
    { ...base, id: "ll_gift", key: "leadkeymadeupgift000001", email: "lee.gift@example.com" },
    { ...base, id: "ll_gift2", key: "leadkeymadeupgift000002", email: "lee.gift2@example.com", gift: true },
  );
  // Dana could see the company when they sent this one: it opens for Lee.
  st.peers.links[0].gift = true;
  change?.(seed, st);
  writeFileSync(sf, JSON.stringify(seed));
  writeFileSync(f, JSON.stringify(st));
}

/* ---------- in process ---------- */

async function rules() {
  world(dir);
  const { claimPromise } = await import("../lib/claimPilot");
  const { buildView, claimByToken, claimPage, joinMember, tableInternals: T, loadSeed, loadState } = (await import("../lib/table")) as any;
  const { inviteFace, openInvite } = await import("../lib/grow");
  const { linksOf } = await import("../lib/paths/links");
  const { claimWords, promiseWords } = await import("../lib/claimMail");
  const read = async (k: Seat) => {
    const page = await claimPage(claimToken(SEATS[k][0]), null);
    return { page, p: await claimPromise(claimToken(SEATS[k][0]), SEATS[k][6], page.seat?.company ?? null) };
  };

  check("the page's line is the email's, word for word, for each fact", promiseWords("demand", 5, { company: "Acme", fn: "sales" }).line === claimWords("Acme", { k: "demand", n: 5, fn: "sales" }).line && (["peers", "looked"] as const).every((k) => promiseWords(k, 6, { company: "Acme", fn: null }).line === claimWords("Acme", { k, n: 6 }).line));

  const d = await read("demand");
  check("hiring: counted now", d.p?.k === "demand" && d.p.line === "5 companies are hiring a fractional sales leader now.", d.p);
  const p = await read("peers");
  check("held seats: counted now", p.p?.k === "peers" && p.p.line === "2 fractionals who held seats there are on Merlin.", p.p);
  const l = await read("looked");
  check("looked: counted now", l.p?.k === "looked" && l.p.line === "6 fractionals looked at Ashgrove Works in the last 30 days.", l.p);
  const g = await read("gone");
  check("nobody hiring that function now: no number, the seat itself", g.p?.k === "control" && g.p.line === "Make sure it's right." && /p=seats/.test(g.p.go), g.p);
  check("under the email's minimum: the smaller true number, right in the singular", promiseWords("demand", 2, { company: "Acme", fn: "sales" }).line === "2 companies are hiring a fractional sales leader now." && promiseWords("demand", 1, { company: "Acme", fn: "sales" }).line === "1 company is hiring a fractional sales leader now.");
  check("one fellow holder, or four lookers: never said", promiseWords("peers", 1, { company: "Acme", fn: null }).k === "control" && promiseWords("looked", 4, { company: "Acme", fn: null }).k === "control");

  check("a member is taken to their own seat from every one of them", [d, p, l, g].every((x) => x.p?.button === "Open your seat" && /^\/\?p=seats&seat=e_/.test(x.p.go)), [d, p, l, g].map((x) => x.p?.go));

  const s = await read("shut");
  check("a company with an open role: counted, never named to whoever holds the link", s.page.seat.company === null && s.p?.k === "looked" && !JSON.stringify([s.page, s.p]).includes("Northwind"), s);
  const all = JSON.stringify([d, p, l, g, s]);
  check("a forwarded claim link names nobody", !new RegExp([...Object.values(SEATS).map((x) => x[4]), "Dana", ...PEERS.map((x) => x.name)].join("|")).test(all), all);
  check("another email's key opens nothing", (await claimPromise(claimToken(SEATS.demand[0]), SEATS.peers[6], null)) === null);
  check("a made-up key opens nothing", (await claimPromise(claimToken(SEATS.demand[0]), "cmkeynotonfile01", null)) === null);
  check("no em dash on any of it", !/[—–]/.test(JSON.stringify([d.p, p.p, l.p, g.p, s.p])));

  const face = await inviteFace(INV);
  check("an invite: the email's headline, name and title, and nothing else", !!face && face.head === "Dana invited you to Merlin" && face.name === "Dana Whitmade" && face.cta === "Accept Dana's invite" && Object.keys(face).sort().join() === "cta,head,name,title", face);
  const to = ((await openInvite(INV)) as any)?.to as string;
  check("its link carries the invite's id", to.includes(`iv=${INV}`) && to.includes("ref="), to);
  check("no invite by that id: nothing", (await inviteFace("ivnotonfile")) === null);

  const { leadFace } = await import("../lib/peers");
  const lf = await leadFace(LEAD);
  check("a referred lead: the sender and the email's button, and nothing else", !!lf && lf.name === "Dana Whitmade" && lf.cta === "See the lead" && Object.keys(lf).sort().join() === "cta,name,title" && !/Fernhill/.test(JSON.stringify(lf)), lf);
  check("no lead by that key: nothing", (await leadFace("leadkeynotonfile")) === null);

  // The invited person joins with the address it went to; someone it was forwarded to joins with another.
  const taylor = await joinMember("Taylor Newmade", "taylor.new@example.com", inviteCode(DANA), "10.0.0.1");
  const other = await joinMember("Sasha Elsemade", "sasha.else@example.com", inviteCode(DANA), "10.0.0.2");
  const links = async (id: string) => {
    const [seed, st] = await Promise.all([loadSeed(), loadState()]);
    return linksOf(seed, st, T.memberIndex(seed, st).byId.get(id));
  };
  const has = (x: any, id: string) => (x instanceof Map ? x.has(id) : JSON.stringify(x).includes(id));
  check("joined at the invited address: connected both ways", has(await links(taylor.id), DANA) && has(await links(DANA), taylor.id));
  check("joined from a forwarded invite: not connected to Dana's network", !has(await links(other.id), DANA));

  // What the connection opens for the new member: Dana's own seats, and nothing from Dana's LinkedIn file, Google or other connections.
  const { warmLayersOf } = await import("../lib/paths/layers");
  const layers = async (id: string) => {
    const [seed, st] = await Promise.all([loadSeed(), loadState()]);
    return warmLayersOf(seed, st, T.memberIndex(seed, st).byId.get(id));
  };
  {
    const st = await loadState();
    const leah = await layers("mem_loop_leah");
    check("(Dana shares a line of sight, has a LinkedIn file and Google contacts, and is connected with Leah, who sees that line: the file's company, never the Google one)", st.profiles[DANA].sightShare === true && !!st.paths[DANA].linkedin && !!st.network[DANA] && leah.cos.has("c_lpquarryan") && !leah.cos.has("c_lpjunipergr"), [...leah.cos.keys()]);
    const w = await layers(taylor.id);
    check("the new member: ways in at Dana's own seats only", [...w.cos.keys()].sort().join() === "c_lpcedarrow,c_lphalcyon" && [...w.links.keys()].join() === DANA && !w.sightFrom.length, { cos: [...w.cos.keys()], links: [...w.links.keys()], sight: w.sightFrom });
    const vt = await buildView(taylor.token);
    const more = (vt.me.arrive as any)?.more;
    check("the invited member's quiet link is Dana's card", more?.label === "See Dana's card" && more.href === `/?p=peers&who=${T.pubId(DANA)}&first=1`, vt.me.arrive);
    const seen = JSON.stringify(vt);
    check("nobody from Dana's file or Google anywhere in what the new member is sent", seen.length > 2000 && !/Filemade|Gmailmade/.test(seen), seen.slice(0, 300));
    const o = await layers(other.id);
    check("someone the invite was forwarded to: no way in from Dana at all", !o.cos.size && !o.links.size, [...o.cos.keys()]);
  }

  // The seat a new member claimed is in set-up already, theirs or being checked.
  const halc = await joinMember("Taylor Reedmade", "reedmade@example.com", null, "10.0.0.4");
  await claimByToken(halc.token, claimToken(SEATS.demand[0]), undefined, undefined, T.claimMailKey(SEATS.demand[0], heldAt("demand")));
  const vh = await buildView(halc.token);
  check("claimed: set-up holds the seat, named, as theirs", vh.me.claimed?.length === 1 && vh.me.claimed[0].company === "Halcyon Freight" && vh.me.claimed[0].role === "Fractional VP Sales" && !vh.me.claimed[0].checking && !!vh.me.arrive && !vh.me.arrive.more, vh.me.claimed);
  const wm = await joinMember("Robin Othermade", "other.wait@example.com", null, "10.0.0.5");
  const wr = await claimByToken(wm.token, claimToken(SEATS.wait[0]));
  const vw = await buildView(wm.token);
  check("waiting for an admin: there too, as being checked, and no seat of theirs yet", wr.waiting === true && vw.me.claimed?.length === 1 && vw.me.claimed[0].checking === true && vw.me.claimed[0].company === "Porthaven Soft" && !vw.companies.some((c: any) => c.engagements.some((e: any) => e.yours)), vw.me.claimed);
  check("nobody else's set-up holds them", !(await buildView(other.token)).me.claimed);
  const { auditProposal, claimedFn, confirmPlan } = await import("../app/onboard/audit");
  const { deriveAll } = await import("../app/post/model");
  for (const [k, v] of [["claimed", vh], ["waiting", vw]] as const) {
    const infos = deriveAll(v.companies);
    const same = v.me.claimed[0].company as string;
    const pr = auditProposal(infos, v.me, { roles: [{ company: same, title: "" }] });
    const plan = confirmPlan(infos, v.me, pr);
    check(`${k}: the first past client, once, though typed again; its function is set, and nothing is sent for it again`, pr.clients.filter((c) => c.company === same).length === 1 && pr.clients[0].company === same && pr.fn === "Sales" && claimedFn(v.me) === "Sales" && !plan.seats.length, { clients: pr.clients, fn: pr.fn, seats: plan.seats });
  }

  // The quiet link opens a card that is there: an inviter with no seat on file has none.
  {
    const { fractionalsView } = (await import("../lib/fractionals")) as any;
    const links = async (by: string, i: number) => {
      const m = await joinMember(`Morgan ${["Onemade", "Twomade", "Threemade", "Fourmade"][i]}`, `morgan.${i}@example.com`, inviteCode(by), `10.0.2.${i}`);
      const more = (await buildView(m.token)).me.arrive?.more ?? null;
      const card = (await fractionalsView(m.token)).records.some((x: any) => x.memberId === T.pubId(by));
      return { arrive: more, card };
    };
    const bare = await joinMember("Noel Seatlessmade", "noel.seatless@example.com", null, "10.0.2.9");
    await buildView(bare.token);
    await T.mutate((s: any) => void ((s.seen ??= {})[bare.id] = new Date().toISOString()));
    const a = await links(DANA, 0);
    const b = await links(bare.id, 1);
    check("the inviter has a card: the quiet link, and the card is listed for the new member", a.card && a.arrive?.label === "See Dana's card", a);
    check("the inviter has no seats: no card is listed, and no link", !b.card && b.arrive === null, b);
    const c = await Promise.all(PEERS.map((x, i) => (i < 2 ? links(x.id, i + 2) : null)));
    check("the link shows exactly when the card is listed", c.filter(Boolean).every((x: any) => x.card === !!x.arrive), c);
  }

  // Accept by a member who is signed in, on a lead sent to their own address: in their pipeline at once, once.
  {
    const { acceptOwnLead } = (await import("../lib/peers")) as any;
    const at = async () => {
      const st = await loadState();
      return { mine: (st.pipeline?.[LONG]?.entries ?? []).filter((e: any) => e.companyId === "c_lpfernhill").length, passes: (st.peers.passes ?? []).filter((q: any) => q.to === LONG && q.companyId === "c_lpfernhill").length, link: st.peers.links.find((l: any) => l.key === LEADS_ELSE.mine), other: st.peers.links.find((l: any) => l.key === LEADS_ELSE.other) };
    };
    const was = await at();
    check("a lead sent to someone else: not theirs to take, and nothing changes", (await acceptOwnLead(LEADS_ELSE.other, LONG)) === null && !(await at()).other.joined && (await at()).mine === was.mine);
    check("a lead turned off or run out: nothing", (await acceptOwnLead(LEADS_ELSE.off, LONG)) === null && (await acceptOwnLead(LEADS_ELSE.old, LONG)) === null);
    const tos = await Promise.all([1, 2, 3].map(() => acceptOwnLead(LEADS_ELSE.mine, LONG)));
    tos.push(await acceptOwnLead(LEADS_ELSE.mine, LONG));
    const now = await at();
    check("theirs, tapped four times: in the pipeline once, passed once, and each tap goes to the company", was.mine === 0 && now.mine === 1 && now.passes === was.passes + 1 && now.link.joined === LONG && tos.every((x) => x === `/?c=${T.pubId("c_lpfernhill")}`), { was: [was.mine, was.passes], now: [now.mine, now.passes], tos });
    check("another member taking it after: nothing", (await acceptOwnLead(LEADS_ELSE.mine, DANA)) === null);
  }

  // The company opens for the person the lead was sent to, exactly as one passed to them in the app: free, once, for them alone.
  {
    const { performPeer, acceptOwnLead, settleLeadLinks } = (await import("../lib/peers")) as any;
    const CO = "c_lpfernhill";
    const held = async (id: string) => {
      const st = await loadState();
      return { keys: Object.entries(st.unlocks).filter(([k, l]: any) => (k.startsWith(CO) || /fernhill/.test(k)) && l.includes(id)).map(([k]) => k).sort(), history: (st.credits?.[id] ?? []).length };
    };
    const seen = async (token: string) => {
      const v = await buildView(token);
      return { locked: v.companies.find((c: any) => c.id === T.pubId(CO)).hidden, credits: v.me.credits, left: v.me.proOpens?.left ?? null };
    };
    // Locked to Dana too: described, never named, and nothing opens, by the link as in the app.
    const shut = { app: T.accessFor(await loadState(), LONG), pass: (await loadState()).peers.passes.find((q: any) => q.to === LONG && q.companyId === CO), keys: (await held(LONG)).keys };
    check("a lead whose company is locked to Dana, accepted by Jordan: it opens nothing", !!shut.pass && !shut.pass.opened && !shut.keys.length, shut);
    // A plan change after sending takes nothing back: Dana could see it when they sent this one.
    const later = await joinMember("Lee Laterseen", "lee.gift2@example.com", inviteCode(DANA), "10.0.8.2");
    await settleLeadLinks(later.id);
    check("Dana could see it when they sent it, and can't now: it still opens", (await seen(later.token)).locked === false);
    await T.mutate((s: any) => void (s.unlocks[`${CO}.identity`] = [...(s.unlocks[`${CO}.identity`] ?? []), DANA]));
    const free = await seen(TOK.FREE);
    await performPeer("tok-loop-dana-0001", { type: "peer.pass", memberId: T.pubId("mem_loop_free"), companyId: T.pubId(CO), note: "Yours." });
    const app = await held("mem_loop_free");
    const appSeen = await seen(TOK.FREE);
    check("passed in the app: the company opens, for no credits", app.keys.includes(`${CO}.identity`) && !appSeen.locked && appSeen.credits === free.credits, { app, free, appSeen });
    const other = await held(LONG);
    const m = await joinMember("Lee Giftmade", "lee.gift@example.com", inviteCode(DANA), "10.0.8.1");
    const before = await seen(m.token);
    await settleLeadLinks(m.id);
    const got = await held(m.id);
    const after = await seen(m.token);
    check("joined from the link: opens the same as in the app, no more and no less, for no credits", before.locked && !after.locked && JSON.stringify(got.keys) === JSON.stringify(app.keys) && after.credits === before.credits, { got, app, before, after });
    check("  for them alone", JSON.stringify(await held(LONG)) === JSON.stringify(other));
    check("  once: signing in again changes nothing", (await settleLeadLinks(m.id)) === false && JSON.stringify(await held(m.id)) === JSON.stringify(got));
    // A member on the trial, signed in: none of the day's opens are used.
    await T.mutate((s: any) => void s.peers.links.push({ ...s.peers.links.find((l: any) => l.id === "ll_gift"), id: "ll_gift3", key: "leadkeymadeupgift000003", email: "loop-trial@example.com", joined: undefined, joinedAt: undefined, passId: undefined, tapped: undefined }));
    const t0 = await seen(TOK.TRIAL);
    const to = await acceptOwnLead("leadkeymadeupgift000003", "mem_loop_trial");
    const t1 = await seen(TOK.TRIAL);
    check("accepted by a member on the trial: open, none of the day's opens used", to === `/?c=${T.pubId(CO)}` && t0.locked && !t1.locked && t1.left === t0.left && t1.left !== null && JSON.stringify((await held("mem_loop_trial")).keys) === JSON.stringify(app.keys), { to, t0, t1 });

    // A lead that ended is never set-up's way on: Lee has the invite's ending instead, or none.
    const arrive = async (f?: (s: any) => void, undo?: (s: any) => void) => {
      if (f) await T.mutate((s: any) => void f(s));
      const a = (await buildView(m.token)).me.arrive as any;
      if (undo) await T.mutate((s: any) => void undo(s));
      return a;
    };
    const pass = (s: any) => s.peers.passes.find((q: any) => q.id === s.peers.links.find((l: any) => l.id === "ll_gift").passId);
    const ended = (a: any) => !!a && !a.lead && !/lead/.test(a.more?.label ?? "");
    const up = await arrive();
    check("a lead that stands: set-up ends on it", up?.lead === true && up.more?.label === "See Dana's lead", up);
    const role = "e_lpfernhill";
    const open = await arrive((s) => void (pass(s).roleId = role));
    check("  for an open role: the same", open?.lead === true, open);
    const cases: [string, (s: any) => void, (s: any) => void][] = [
      ["its role is closed", (s) => void (s.scan.roles[CO].closedAt = iso(0)), (s) => ((s.scan.roles[CO].closedAt = null), void delete pass(s).roleId)],
      ["they said no to it", (s) => void (pass(s).status = "declined"), (s) => void (pass(s).status = "taken")],
      ["its company is gone from Merlin", (s) => void (pass(s).companyId = "c_nolongerhere"), (s) => void (pass(s).companyId = CO)],
      ["Dana closed their account", (s) => void ((s.closures ??= {})[DANA] = { at: iso(0) }), (s) => void delete s.closures[DANA]],
      ["Dana blocked them", (s) => void ((s.blocks ??= {})[DANA] = [m.id]), (s) => void delete s.blocks[DANA]],
      ["they blocked Dana", (s) => void ((s.blocks ??= {})[m.id] = [DANA]), (s) => void delete s.blocks[m.id]],
    ];
    for (const [k, f, undo] of cases) {
      const a = await arrive(f, undo);
      check(`  ${k}: set-up ends as for everyone, with no lead`, ended(a), a);
      if (/closed their|blocked/.test(k)) check("    and no card of Dana's either", !a?.more, a);
    }
    check("  (and it stands again once each is put back)", (await arrive())?.lead === true);
    await T.mutate((s: any) => void (s.unlocks[`${CO}.identity`] = s.unlocks[`${CO}.identity`].filter((x: string) => x !== DANA)));
  }

  // The lead part has its own switch: with only that off, a lead is told, accepted and ended as with everything off.
  {
    const { acceptLeadLink, referEmail, settleLeadLinks } = (await import("../lib/peers")) as any;
    const seen = async (key: string, i: number) => {
      const face = await leadFace(key);
      const mail = referEmail({ from: "Dana Whitmade", head: "Dana thinks a SaaS company of 51–200 people fits you", facts: "", why: "", link: "https://merlin.example/l/x", stopUrl: "https://merlin.example/s" }).html;
      const to = String(await acceptLeadLink(key)).replace(`lee.off${i}`, "lee.off");
      const m = await joinMember("Lee Offmade", `lee.off${i}@example.com`, inviteCode(DANA), `10.0.1.${i}`);
      await settleLeadLinks(m.id);
      const joined = (await loadState()).peers.links.find((l: any) => l.key === key)?.joined === m.id;
      return { face, mail, to, joined, arrive: (await buildView(m.token)).me.arrive ?? null };
    };
    process.env.RN_LANDING_LEAD = "";
    const part = await seen(LEADS_OFF[0], 0);
    check("lead part off, the rest on: an invite's face and set-up's last screen stay", !!(await inviteFace(INV)) && !!(await buildView(taylor.token)).me.arrive);
    process.env.RN_LANDING = "";
    const all = await seen(LEADS_OFF[1], 1);
    process.env.RN_LANDING = "1";
    process.env.RN_LANDING_LEAD = "1";
    check("lead part off, the rest on: a lead's email, link, join page and set-up's end are as with everything off", part.joined && part.face === null && part.arrive === null && !/ld=/.test(part.to) && JSON.stringify(part) === JSON.stringify(all), { part: { ...part, mail: part.mail.length }, all: { ...all, mail: all.mail.length } });
    process.env.RN_LANDING = "";
    check("the lead part does nothing alone", (await leadFace(LEAD)) === null);
    process.env.RN_LANDING = "1";
  }

  process.env.RN_LANDING = "";
  // Links are worked out once per state: another join makes a new one.
  await joinMember("Pat Lastmade", "pat.last@example.com", null, "10.0.0.3");
  const offTo = ((await openInvite(INV)) as any)?.to as string;
  check("off: no fact on the claim page and no invite face", (await read("demand")).p === null && (await inviteFace(INV)) === null);
  check("off: the link as it was", !offTo.includes("iv="), offTo);
  check("off: set-up holds no claimed seat", !(await buildView(halc.token)).me.claimed);
  check("off: the connection as it was, Dana's side only", !has(await links(taylor.id), DANA) && has(await links(DANA), taylor.id));
  process.env.RN_LANDING = "1";
}

/* ---------- in a browser ---------- */

async function walk(br: any, w: number) {
  const ph = w < 600;
  const BASE = `http://localhost:${PORT}`;
  const d = mkdtempSync(path.join(tmpdir(), "rn-landing-web-"));
  world(d);
  let log = "";
  let server: ChildProcess;
  const stop = () => stopServer(server);
  const boot = async (more: Record<string, string> = {}) => {
    const env = { ...process.env, ...worldEnv(d, BASE), RN_LANDING: OFF ? "" : "1", RN_LANDING_LEAD: OFF ? "" : "1", TZ: "UTC", ...more } as NodeJS.ProcessEnv;
    server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env });
    server.stdout?.on("data", (x) => (log += x));
    server.stderr?.on("data", (x) => (log += x));
    for (let k = 0; k < 240; k++) {
      if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) return true;
      await new Promise((r) => setTimeout(r, 500));
    }
    return false;
  };
  const errors: string[] = [];
  const T = (s: string) => `${w}: ${s}`;
  let last: any = null;
  const waits = new Map<unknown, string>();
  const visit = async (u: string, token?: string) => {
    const ctx = await br.newContext({ viewport: { width: w, height: ph ? 844 : 900 }, timezoneId: "UTC", ...(ph ? { isMobile: true, hasTouch: true } : {}) });
    await ctx.route((x: URL) => !x.href.startsWith(BASE) && !/^(data|blob):/.test(x.href), (r: any) => r.abort());
    await ctx.addInitScript("globalThis.__name = (f) => f;");
    if (token) await ctx.addCookies([{ name: "rn_table", value: token, url: BASE }]);
    const p = await ctx.newPage();
    // What the last page still waits on, for a walk that stops (told in its failure).
    last = p;
    waits.clear();
    p.on("request", (r: any) => waits.set(r, `${r.method()} ${r.url().replace(BASE, "")}`));
    for (const ev of ["requestfinished", "requestfailed"]) p.on(ev, (r: any) => waits.delete(r));
    // A step that never comes still fails; a busy machine gets the time it needs.
    p.setDefaultTimeout(60_000);
    p.on("pageerror", (e: Error) => errors.push(`${u}: ${e.message}`));
    p.on("response", (r: any) => r.status() >= 500 && errors.push(`${r.status()} ${r.url()}`));
    await p.goto(BASE + u, { waitUntil: "domcontentloaded", timeout: 60_000 });
    return p;
  };
  const shot = async (p: any, name: string) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await p.waitForTimeout(1500);
    await p.screenshot({ path: path.join(SHOTS, `${name}-${OFF ? "before" : "after"}-${w}.png`) });
  };
  const text = (p: any, sel = "body") => p.evaluate((x: string) => (document.querySelector<HTMLElement>(x)?.innerText ?? "").replace(/\s+/g, " ").trim(), sel) as Promise<string>;
  // A page still being opened has no body yet: that is not seen yet, and no error of the page (the check on page errors would count it).
  const sees = (p: any, re: RegExp, ms = 20_000) => p.waitForFunction(([x, fl]: string[]) => !!document.body && new RegExp(x, fl).test(document.body.innerText.replace(/\s+/g, " ")), [re.source, re.flags], { timeout: ms }).then(() => true, () => false) as Promise<boolean>;
  const want = (name: string, ok: boolean, detail?: unknown) => (OFF ? undefined : check(T(name), ok, detail));
  /** Set-up, to its end (as scripts/test-joined.mts walks it). `own`: the seat they claimed is in it already, so no company is typed. `last`: the last button's words, when it isn't Home. */
  const setUp = async (p: any, o: { own?: RegExp; last?: string; shots?: string; home?: boolean; lead?: boolean; /** As it was: the daily email leads straight Home. */ old?: boolean; /** On the last screen, before its button is tapped. */ atLast?: () => Promise<void> } = {}) => {
    const go = (!o.home && o.last) || "Show me companies";
    const own = !!o.own && !OFF;
    await p.getByRole("button", { name: own ? /Add your other fractional clients/ : /Add your best fractional clients/ }).click();
    await p.locator(".as-fn-grid").waitFor();
    if (own) {
      const q = await text(p, ".as-quick");
      want(`${o.shots}: set-up's questions hold the seat, and its function`, o.own!.test(q) && (await p.locator('.as-fn[aria-checked="true"]').innerText()) === "Sales", q.slice(0, 700));
      if (o.shots) await shot(p, `${o.shots}-4-questions`);
    } else {
      await p.locator("button:visible", { hasText: /^Sales$/ }).first().click();
      await p.locator("input:visible").first().click();
      await p.keyboard.type("Halc", { delay: 50 });
      await p.getByText("Halcyon Freight").first().click();
      await p.locator("button:visible", { hasText: /^United States$/ }).first().click();
    }
    await p.getByRole("button", { name: /Show me my matches/ }).click();
    await p.getByRole("button", { name: /Looks right/ }).first().waitFor();
    if (own) {
      const c = await text(p, ".as-clients");
      want(`${o.shots}: the review lists the seat, once`, o.own!.test(c) && (await p.locator(".as-client").count()) === (o.shots === "several" ? 2 : 1), c);
      if (o.shots) await shot(p, `${o.shots}-5-review`);
    }
    await p.getByRole("button", { name: /Looks right/ }).first().click();
    await p.getByRole("button", { name: /Get alerts by email/ }).waitFor();
    if (o.shots) await shot(p, `${o.shots}-6-picks`);
    await p.getByRole("button", { name: /Get alerts by email/ }).click();
    if (!OFF && !o.old) {
      const b = p.getByRole("button", { name: go, exact: true });
      await b.waitFor();
      const lime = await p.locator(".as-slack .m-btn-primary").allInnerTexts();
      const quiet = await p.locator("[data-arrive]").allInnerTexts();
      const ends = o.lead ? [o.last!, "Show me companies"] : ["Show me companies", o.last ?? ""];
      want(`${o.shots ?? go}: set-up's last button is ${ends[0]}, ${ends[1] ? `with one quiet link, ${ends[1]}` : "with no other link"}`, lime.join() === ends[0] && quiet.join() === ends[1], { lime, quiet });
      if (o.shots) await shot(p, `${o.shots}-7-last`);
      await o.atLast?.();
      await b.click();
    }
  };
  /** The page itself, not a guess at how long it takes: nothing says it is still loading and the join address is gone. Then four seconds more, so a page that moves on by itself is seen moving. */
  const settled = async (p: any) => {
    await p.waitForFunction(() => !!document.body && !/Opening Merlin|Loading/.test(document.body.innerText) && !/[?&]join=/.test(location.search) && !!document.querySelector("h1")?.textContent?.trim(), null, { timeout: 60_000 }).catch(() => null);
    await p.waitForTimeout(4000);
  };
  const home = async (p: any, k: string, name: string) => {
    await settled(p);
    const body = await text(p);
    want(`${k}: set-up ends on Home, with companies to target today`, /to target today/.test(body) && !/[?&](p|c|v)=/.test(p.url()), { at: p.url(), body: body.slice(0, 700) });
    await shot(p, name);
  };
  /** An invite's or a lead's address is put in the box once the page is up. */
  const filled = (p: any) => p.waitForFunction(() => !!document.querySelector<HTMLInputElement>('.mk-hero input[type="email"]')?.value).catch(() => null);
  const join = async (p: any, name: string) => {
    const f = p.locator(".mk-hero");
    await filled(p);
    await f.locator('button[type="submit"]').click();
    await f.locator('input[autocomplete="name"]').fill(name);
    await f.locator('button[type="submit"]').click();
  };
  const claim = async (p: any, email: string, name: string, go = /Join and claim it/) => {
    await p.getByRole("button", { name: /Claim it, join free/ }).click();
    await p.locator('input[type="email"]').fill(email);
    await p.locator('input[autocomplete="name"]').fill(name);
    if (email.startsWith("demand")) await shot(p, "demand-2-join");
    await p.getByRole("button", { name: go }).click();
    if (OFF) await p.locator(".cl-done").waitFor();
  };
  /** Set-up's first screen, straight after the claim, with the seat on it. */
  const inSetup = async (p: any, k: string, seat: RegExp) => {
    await p.locator(".as-claimed").first().waitFor();
    const body = await text(p);
    want(`${k}: straight into set-up from the claim, the seat on it`, seat.test(await text(p, ".as-claimed")) && /Let's set up your Merlin/.test(body), body.slice(0, 600));
  };
  let scene = "";
  let began = Date.now();
  /** Done with every page so far. Left open, each one's moving pictures slow all that comes after: a click here once waited 20 seconds behind them. */
  const shut = () => Promise.all(br.contexts().map((c: any) => c.close()));
  /** A scene that is over: its pages closed, and its seconds told. */
  const over = async () => {
    await shut();
    if (scene) console.log(`  ${w} ${scene}: ${Math.round((Date.now() - began) / 1000)} s`);
    scene = "";
    began = Date.now();
  };
  const on = (k: string) => !ONLY.length || ONLY.includes(k);
  /** The scene is asked for: the one before it is over. */
  const start = async (k: string) => {
    if (!on(k)) return false;
    await over();
    scene = k;
    return true;
  };
  /** The page's code is up: the join form answers. */
  const ready = (p: any) => p.waitForFunction(() => { const b = document.querySelector(".mk-hero form"); return !!b && Object.keys(b).some((k) => k.startsWith("__reactProps")) && (!window.earlyTap || window.earlyTap.ready); });

  try {
    if (!(await boot())) return check(T("the server starts"), false, log.slice(-800));

    // The homepage's own hero, as a visitor sees it: an invite's and a lead's join page say the same.
    const heroOf = async (p: any) => `${await text(p, ".mk-hero h1")} | ${await text(p, ".mk-hero .mk-lead")}`;
    const plain = await visit("/");
    await plain.locator(".mk-hero h1").waitFor();
    const standard = await heroOf(plain);
    await plain.close();
    // First: its claims need their seats still free (the scenes after it claim them).
    if (!OFF && (await start("kept"))) {
      // Typed before the page is ready: its scripts held back, then a slow phone. The box keeps the text, and it is what is sent.
      const early = async (u: string, slow = 12) => {
        const p = await visit("/robots.txt");
        let go = () => {};
        const ready = new Promise<void>((ok) => (go = ok));
        await p.route("**/_next/static/**/*.js*", async (r: any) => (await ready, r.continue()));
        const cdp = await p.context().newCDPSession(p);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: slow });
        const sent: any[] = [];
        for (const api of ["**/api/table*", "**/api/table/names*"]) await p.route(api, (r: any) => (r.request().method() === "POST" ? (sent.push(r.request().postDataJSON()), r.fulfill({ status: 400, contentType: "application/json", body: '{"error":"Stopped here."}' })) : r.continue()));
        await p.goto(BASE + u, { waitUntil: "commit" });
        return { p, go, sent, asked: async (n = 1) => { for (let i = 0; i < 100 && sent.length < n; i++) await p.waitForTimeout(200); return sent; } };
      };
      {
        const { p, go, sent, asked } = await early("/");
        const box = p.locator('.mk-hero input[type="email"]');
        await box.fill("early@example.com");
        go();
        await p.waitForFunction(() => { const b = document.querySelector(".mk-hero form"); return !!b && Object.keys(b).some((k) => k.startsWith("__reactProps")); });
        want("join: an email typed before the page is ready stays", (await box.inputValue()) === "early@example.com", await box.inputValue());
        await p.locator('.mk-hero button[type="submit"]').click();
        await p.locator('.mk-hero input[autocomplete="name"]').fill("Early Typedmade");
        await p.locator('.mk-hero button[type="submit"]').click();
        await asked();
        want("join: what was typed early is what is sent", sent[0]?.join?.email === "early@example.com" && sent[0]?.join?.name === "Early Typedmade", { sent, says: await text(p, ".mk-hero-copy") });
        await p.locator(".mk-hero").getByRole("button", { name: "Change email" }).click();
        want("join: Change email shows the email typed, ready to fix", (await box.inputValue()) === "early@example.com", await box.inputValue());
        await box.fill("second@example.com");
        await p.locator('.mk-hero button[type="submit"]').click();
        want("join: a changed email, and an empty name box", (await sees(p, /Joining as second@example\.com/)) && (await p.locator('.mk-hero input[autocomplete="name"]').inputValue()) === "", await text(p, ".mk-hero-copy"));
      }
      await shut();
      {
        const { p, go, sent, asked } = await early("/");
        go();
        await p.getByRole("button", { name: /^Sign in$/ }).first().click();
        const box = p.locator('.lp-dialog input[placeholder="Paste it here"]');
        await box.fill("made-up-link-0001");
        await p.locator(".lp-dialog form button[type=submit]").click();
        await asked();
        want("sign in: the link typed is the link sent", sent[0]?.signIn === "made-up-link-0001", { sent, says: await text(p, ".lp-dialog") });
      }
      await shut();
      {
        // Tapped before any of the page's code is there: never lost. And a tap elsewhere after it means they moved on.
        const { p, go } = await early("/");
        await p.getByRole("button", { name: /^Sign in$/ }).first().click();
        go();
        want("sign in: tapped before the page is ready, the box opens once it is", await p.locator(".lp-dialog").waitFor().then(() => true, () => false), await text(p, "body"));
        const q = await early("/");
        await q.p.getByRole("button", { name: /^Sign in$/ }).first().click();
        await q.p.locator('.mk-hero input[type="email"]').click();
        q.go();
        await q.p.waitForFunction(() => { const b = document.querySelector(".mk-hero form"); return !!b && Object.keys(b).some((k) => k.startsWith("__reactProps")); });
        await q.p.waitForTimeout(500);
        want("sign in: then a tap on the email box, and the box stays closed", (await q.p.locator(".lp-dialog").count()) === 0);
      }
      await shut();
      {
        // The hero's own button, tapped before any of the page's code is there: the email step moves on once, with the email typed.
        const { p, go, sent, asked } = await early("/");
        let loads = 0;
        p.on("request", (r: any) => void (r.isNavigationRequest() && r.frame() === p.mainFrame() && loads++));
        await p.locator('.mk-hero input[type="email"]').fill("early.tap@example.com");
        const tap = p.locator('.mk-hero form button[type="submit"]');
        await tap.click();
        await tap.click();
        want("join: an early tap never loads the page again, nor puts the email in its address", loads === 0 && !/early\.tap/.test(p.url()), { loads, url: p.url() });
        go();
        const name = p.locator('.mk-hero input[autocomplete="name"]');
        want("join: tapped before the page is ready, the name step opens once it is, with the email typed", (await name.waitFor().then(() => true, () => false)) && (await sees(p, /Joining as early\.tap@example\.com/, 60_000)), await text(p, ".mk-hero-copy"));
        await p.waitForTimeout(500);
        want("join: tapped twice, it moves one step: nothing sent, no name asked for yet", sent.length === 0 && (await p.locator(".mk-hero .lp-join-err").count()) === 0, { sent, says: await text(p, ".mk-hero-copy") });
        await name.fill("Tapped Earlymade");
        await p.locator('.mk-hero form button[type="submit"]').click();
        await asked();
        await p.waitForTimeout(500);
        want("join: and the join goes out once", sent.filter((x) => x?.join).length === 1 && sent[0].join.email === "early.tap@example.com", sent);
        const q = await early("/");
        await q.p.locator('.mk-hero input[type="email"]').fill("early.key@example.com");
        await q.p.locator('.mk-hero input[type="email"]').press("Enter");
        q.go();
        want("join: Enter pressed early does the same", (await q.p.locator('.mk-hero input[autocomplete="name"]').waitFor().then(() => true, () => false)) && q.sent.length === 0, await text(q.p, ".mk-hero-copy"));
        const r = await early("/");
        await r.p.locator('.mk-hero form button[type="submit"]').click();
        r.go();
        want("join: an early tap with no email asks for it", await r.p.locator(".mk-hero .lp-join-err", { hasText: "Type your email first." }).waitFor().then(() => true, () => false), await text(r.p, ".mk-hero-copy"));
      }
      await shut();
      {
        const { p, go, sent } = await early(claimPath("two"));
        const box = p.locator('.cl-form input[type="email"]');
        await box.fill("early.claim@example.com");
        go();
        await p.waitForFunction(() => { const b = document.querySelector(".cl-form"); return !!b && Object.keys(b).some((k) => k.startsWith("__reactProps")); });
        await p.locator('.cl-form button[type="submit"]').click();
        const act = async () => { for (let i = 0; i < 100 && !sent.some((x) => x?.op === "activate"); i++) await p.waitForTimeout(200); return sent.find((x) => x?.op === "activate"); };
        want("claim, several seats: an email typed before the page is ready is the one sent", (await act())?.email === "early.claim@example.com", { sent, says: (await text(p)).slice(0, 500) });
      }
      await shut();
      {
        const { p, go } = await early(claimPath("demand"));
        await p.getByRole("button", { name: /^Claim it, join free$/ }).click();
        go();
        want("claim: tapped before the page is ready, the form opens once it is", await p.locator('.cl-form input[type="email"]').waitFor().then(() => true, () => false), await text(p));
      }
      await shut();
      {
        const { p, go, sent } = await early(claimPath("demand"));
        go();
        await p.getByRole("button", { name: /claim|yes|mine/i }).first().click();
        await p.locator('.cl-form input[type="email"]').fill("one.claim@example.com");
        await p.locator('.cl-form input[autocomplete="name"]').fill("Claire Typedmade");
        await p.locator('.cl-form button[type="submit"]').click();
        for (let i = 0; i < 100 && !sent.some((x) => x?.op === "join"); i++) await p.waitForTimeout(200);
        const j = sent.find((x) => x?.op === "join");
        want("claim: the email and name typed are what is sent", j?.email === "one.claim@example.com" && j?.name === "Claire Typedmade", { sent, says: (await text(p)).slice(0, 500) });
        await p.getByRole("button", { name: /Already on Merlin\? Sign in/ }).click();
        const link = p.locator('.cl-form input[inputmode="url"]');
        want("claim: the sign-in box starts empty, never with the email in it", (await link.inputValue()) === "", await link.inputValue());
        await link.fill("made-up-link-0002");
        await p.locator('.cl-form button[type="submit"]').last().click();
        for (let i = 0; i < 100 && !sent.some((x) => x?.signIn); i++) await p.waitForTimeout(200);
        want("claim: the link typed is the link sent", sent.some((x) => x?.signIn === "made-up-link-0002"), sent);
      }
    }
    if (await start("invite")) {
      const p = await visit(`/i/${INV}`);
      await p.locator(".mk-hero h1").waitFor();
      await ready(p);
      const hero = await text(p, ".mk-hero-copy");
      want("invite: the join page is the homepage's hero, word for word, under Dana", /^The fractional world\. Connected\. \| Know who is likely to hire/.test(standard) && (await heroOf(p)) === standard && /^DW Dana Whitmade.*The fractional world/.test(hero) && !/wants to|Dana thinks/.test(await p.content()), { hero, standard });
      const top = await p.locator("a:visible, button:visible").evaluateAll((els: HTMLElement[]) => els.map((e) => e.innerText.trim()).filter((x) => /^Find your way in|invite/i.test(x)));
      want("invite: every join button is the email's own", top.length > 0 && top.every((x: string) => x === "Accept Dana's invite"), top);
      want("invite: no credits before the promise", !/credits/i.test(hero), hero);
      await shot(p, "invite-1-join");
      await join(p, "Taylor Newmade");
      await p.getByRole("button", { name: /Add your best fractional clients/ }).waitFor();
      if (!OFF) {
        const ic = await p.evaluate(() => [...document.querySelectorAll(".as-way")].map((e) => ({ t: e.querySelector("strong")?.textContent, d: e.querySelector(".as-way-ic svg")?.innerHTML ?? "", w: e.querySelector(".as-way-ic")!.getBoundingClientRect().width })));
        want("set-up's first way in has the crystal ball, in a tile like the others", /cx="12" cy="10.5" r="6.5"/.test(ic[0].d) && ic[0].w === ic[1].w, ic.map((x: any) => [x.t, x.w, x.d.slice(0, 60)]));
        const how = p.locator(".as-hero-t [data-how]");
        const shut = !(await how.isVisible());
        await p.locator(".as-hero-t .how-this-b").click();
        want("set-up says both get 10 credits, and How this works says when no bonus is paid", /You both get 10 credits when you finish set-up/.test(await text(p, ".as-invite")) && shut && (await how.innerText()) === "No bonus is paid when you and Dana join from the same internet connection.", await text(p, ".as-hero-t"));
        await p.locator(".as-hero-t .how-this-b").click();
      }
      await shot(p, "invite-2-setup");
      // The phone taps the quiet link; the desktop, the button everyone has.
      const main = !OFF && w !== 390;
      await setUp(p, { last: "See Dana's card", shots: "invite", home: main });
      if (main) {
        await home(p, "invite, Show me companies", "invite-9-home");
        await p.goto(`${BASE}/?p=peers&who=${((await import("../lib/table")) as any).tableInternals.pubId(DANA)}&first=1`);
      }
      if (!OFF) await p.waitForURL(/p=peers|who=/, { timeout: 20_000 }).catch(() => null);
      want("invite: after set-up, Dana's card, connected, with what Dana's companies open", await sees(p, /Dana Whitmade/), (await text(p)).slice(0, 800));
      await shot(p, "invite-8-card");
      if (!OFF) {
        await p.getByRole("button", { name: "Show me companies" }).click();
        await home(p, "invite", "invite-9-home");
      }
    }
    for (const k of ["demand", "peers", "looked", "gone"] as const) {
      if (!(await start(k))) continue;
      const p = await visit(claimPath(k));
      await p.locator(".cl-h").waitFor();
      const card = await text(p, ".cl-card");
      const line = { demand: "5 companies are hiring a fractional sales leader now.", peers: "2 fractionals who held seats there are on Merlin.", looked: "6 fractionals looked at Ashgrove Works in the last 30 days.", gone: "Make sure it's right." }[k];
      want(`${k}: the claim page asks about the seat first, then says the email's line`, /^Is this your seat\?/.test(card) && card.includes(line), card);
      if (!OFF) {
        want(`${k}: the claim page is short, where the seat was found is behind How this works, and Remove my name shows once`, !/Merlin found|data exchange/.test(card) && /How this works/.test(card) && (await p.locator("main :text-is('Remove my name'):visible").count()) === 1, card);
        if (k === "demand") {
          await p.getByRole("button", { name: "How this works" }).click();
          want("demand: How this works says where the seat was found, and what Merlin is", /Merlin found this seat in public sources.*Merlin is a data exchange/.test(await text(p, ".cl-card")));
          await p.getByRole("button", { name: "How this works" }).click();
        }
      }
      await shot(p, `claim-${k}-1-page`);
      if (k !== "demand") continue;
      await claim(p, "demand.new@example.com", SEATS.demand[4]);
      if (OFF) {
        await shot(p, "demand-2-claimed");
        await p.locator(".cl-card a.btn").click();
        await settled(p);
        await shot(p, "demand-3-next");
        continue;
      }
      await inSetup(p, "demand", /Halcyon Freight Fractional VP Sales Claimed/);
      await shot(p, "demand-3-setup");
      // Left half way: signing in again (another browser, the same member) picks set-up up, the seat still there.
      const tok = (await p.context().cookies()).find((c: any) => c.name === "rn_table")?.value;
      const again = await visit("/", tok);
      await inSetup(again, "demand, left and back later", /Halcyon Freight/);
      await again.context().close();
      await setUp(p, { own: /Halcyon Freight.*VP Sales/, shots: "demand" });
      await home(p, "demand", "demand-7-home");
      const me = await p.evaluate(() => fetch("/api/table").then((r) => r.json()).then((j) => ({ plan: j.me?.plan?.name, fn: j.me?.function, claimed: j.me?.claimed ?? null })));
      want("demand: the trial started when set-up was saved, and the function is the seat's", me.plan === "trial" && me.fn === "Sales" && !me.claimed, me);
    }
    if (!OFF && (await start("wait"))) {
      const p = await visit(claimPath("wait"));
      await claim(p, "wait.new@example.com", "Robin Elsemade");
      await inSetup(p, "waiting", /Porthaven Soft Fractional VP Sales Being checked/);
      await shot(p, "waiting-3-setup");
      const back = await visit(claimPath("wait"), (await p.context().cookies()).find((c: any) => c.name === "rn_table")?.value);
      await back.locator(".cl-h").waitFor();
      const said = await text(back, ".cl-card");
      want("waiting: the claim page says what happens next, and goes on to set-up", /Porthaven Soft/.test(said) && /It shows on Your seats once an admin checks it\./.test(said) && /Set up Merlin/.test(said), said);
      await shot(back, "waiting-claimpage");
      await back.context().close();
      await setUp(p, { own: /Porthaven Soft.*Being checked/, shots: "waiting" });
      await home(p, "waiting", "waiting-7-home");
    }
    if (!OFF && (await start("several"))) {
      const p = await visit(claimPath("two"));
      await p.locator(".cl-seats").waitFor();
      await shot(p, "several-1-page");
      await p.locator('input[type="email"]').fill("two.new@example.com");
      await p.getByRole("button", { name: /Activate my profile/ }).click();
      await inSetup(p, "several", /Tidewater Apps.*Claimed.*Oakhaven Pay.*Claimed/);
      await shot(p, "several-3-setup");
      await setUp(p, { own: /Tidewater Apps[^]*Oakhaven Pay|Oakhaven Pay[^]*Tidewater Apps/, shots: "several" });
      await home(p, "several", "several-7-home");
    }
    if (!OFF && (await start("member"))) {
      const p = await visit(claimPath("member"), TOK.NEW);
      await p.locator(".cl-h").waitFor();
      await p.getByRole("button", { name: /mine|claim/i }).first().click();
      await p.locator(".cl-done").waitFor();
      await shot(p, "member-2-claimed");
      await p.locator(".cl-card a.btn").click();
      await p.waitForURL(/p=seats/, { timeout: 20_000 }).catch(() => null);
      await settled(p);
      const body = await text(p);
      want("a member already: their own seat, never set-up again", /p=seats/.test(p.url()) && (await p.evaluate(() => [...document.querySelectorAll<HTMLElement>("main *")].some((e) => !e.children.length && e.innerText === "Redcliff Metrics" && e.getBoundingClientRect().top > 0 && e.getBoundingClientRect().top < innerHeight * 0.75))) && !/set up your Merlin/.test(body), { at: p.url(), body: body.slice(0, 500) });
      await shot(p, "member-3-seat");
    }
    if (await start("lead")) {
      const p = await visit(`/l/${LEAD}`);
      await p.locator("[data-accept]").waitFor();
      const page = await p.evaluate(() => {
        const box = (e: Element) => e.getBoundingClientRect();
        const foot = [...document.querySelectorAll<HTMLElement>(".cl-foot a, .cl-foot .cl-dot")].filter((e) => box(e).width > 0);
        const lines = new Map<number, string[]>();
        for (const e of foot) {
          const y = Math.round((box(e).top + box(e).bottom) / 2 / 20);
          lines.set(y, [...(lines.get(y) ?? []), e.innerText.trim()]);
        }
        const h = document.querySelector("h1")!;
        const t = h.firstChild as Text;
        const at = t.data.search(/\d+\u2060/);
        const range = document.createRange();
        range.setStart(t, at);
        range.setEnd(t, at + t.data.slice(at).search(/ /));
        return { tag: box(document.querySelector(".ld-tag")!).width, card: box(document.querySelector(".cl-card")!).width, foot: [...lines.values()], size: at < 0 ? 0 : new Set([...range.getClientRects()].map((x) => Math.round(x.top))).size };
      });
      want("lead: a small tag, the size on one line, and no foot line starts or ends on a dot", page.tag < page.card / 2 && page.size === 1 && page.foot.flat().includes("Terms") && page.foot.every((l) => l[0] !== "·" && l[l.length - 1] !== "·"), page);
      await shot(p, "lead-1-page");
      await p.locator("[data-accept]").click();
      await p.locator(".mk-hero h1").waitFor();
      await ready(p);
      await filled(p);
      const lh = await text(p, ".mk-hero-copy");
      want("lead: the join page is the homepage's hero under Dana, with See the lead", (await heroOf(p)) === standard && /^DW Dana Whitmade Fractional CFO The fractional world.*See the lead$/.test(lh) && !(await p.getByRole("button", { name: "Find your way in", exact: true }).count()) && !/Fernhill/.test(lh), lh);
      if (!OFF) {
        await p.waitForFunction(() => !!document.querySelector<HTMLInputElement>('.mk-hero input[type="email"]')?.value).catch(() => {});
        const box = await p.locator('.mk-hero input[type="email"]').evaluate((e: HTMLInputElement) => ({ typed: e.value.length, needs: e.scrollWidth, has: e.clientWidth }));
        want("lead: the join field shows the whole address", box.typed > 5 && box.needs <= box.has, box);
      }
      await shot(p, "lead-2-join");
      await join(p, "Lee Novemade");
      await setUp(p, { last: "See Dana's lead", shots: "lead", lead: true });
      if (!OFF) await p.waitForURL(/[?&]c=/, { timeout: 20_000 }).catch(() => null);
      await settled(p);
      const body = await text(p);
      want("lead: after set-up, the lead's company comes first", /[?&]c=/.test(p.url()) && /Fernhill Data/.test(body) && /Dana/.test(body), { at: p.url(), body: body.slice(0, 900) });
      want("lead: the company is open, for free, with nothing left to open", !/Open Fernhill Data to see|left today|Unlock/.test(body.replace(/Trial:.*?left today/g, "")) && !(await p.locator("[data-co-unlock]").count()), body.slice(0, 900));
      await shot(p, "lead-3-first");
    }
    if (!OFF && (await start("leadelse"))) {
      for (const k of ["off", "old"] as const) {
        const p = await visit(`/l/${LEADS_ELSE[k]}`);
        const body = await text(p, ".cl-card");
        want(`lead ${k === "off" ? "turned off" : "run out"}: the page says it ended and who to ask, with no Accept and no company`, /^This link has ended Ask Dana for a new one\./.test(body) && !(await p.locator("[data-accept]").count()) && !/Fernhill|SaaS/.test(await p.content()), body);
        await shot(p, `else-${k}`);
      }
      {
        const p = await visit(`/l/${LEADS_ELSE.late}`);
        await p.locator("[data-accept]").click();
        await p.locator(".mk-hero h1").waitFor();
        const r = await fetch(`${BASE}/api/table`, { method: "POST", headers: { "content-type": "application/json", cookie: "rn_table=tok-loop-dana-0001", origin: BASE }, body: JSON.stringify({ action: { type: "peer.linkOff", id: "ll_else_late" } }) });
        want("(Dana turns it off after Accept)", r.ok, await r.text().then((x) => x.slice(0, 200)));
        await p.reload();
        await p.locator(".mk-hero h1").waitFor();
        await p.waitForTimeout(1200);
        want("lead turned off after Accept: the ordinary join page", (await heroOf(p)) === standard && !/See the lead/.test(await text(p)), await text(p, ".mk-hero-copy"));
        await shot(p, "else-late-1-join");
        if (!(await p.locator('.mk-hero input[type="email"]').inputValue())) await p.locator('.mk-hero input[type="email"]').fill("lee.late@example.com");
        await join(p, "Lee Latemade");
        await setUp(p, { last: "See Dana's card", shots: "else-late", home: true });
        await home(p, "lead turned off after Accept", "else-late-9-home");
      }
      {
        // Signed in already, and the lead was sent to someone else.
        const p = await visit(`/l/${LEADS_ELSE.other}`, TOK.LONG);
        await p.locator("[data-accept]").click();
        await p.waitForURL((u: URL) => u.pathname === "/", { timeout: 20_000 });
        await settled(p);
        const body = await text(p);
        want("lead opened by a member it wasn't sent to: their own Home, never the join page or set-up", !(await p.locator(".mk-hero").count()) && !/set up your Merlin/.test(body) && /Jordan|target today|today/.test(body), { at: p.url(), body: body.slice(0, 500) });
        await shot(p, "else-other");
      }
      {
        // Sent to an address that is a member's now, opened signed out: told to sign in, never a second account.
        const p = await visit(`/l/${LEADS_ELSE.mine}`);
        await p.locator("[data-accept]").click();
        const f = p.locator(".mk-hero");
        await f.locator("h1").waitFor();
        await join(p, "Jordan Loopmade");
        want("lead to someone who is a member already: asked to sign in", await sees(p, /already belongs to a member\. Sign in/), await text(p, ".mk-hero-copy"));
        await shot(p, "else-mine");
        const q = await visit(`/l/${LEADS_ELSE.mine}`, TOK.LONG);
        await q.locator("[data-accept]").click();
        await q.waitForURL(/[?&]c=/, { timeout: 20_000 }).catch(() => null);
        await settled(q);
        const body = await text(q);
        want("lead to a member who is signed in: Accept opens the company, already in their pipeline", /[?&]c=/.test(q.url()) && /Fernhill Data/.test(body) && /Dana/.test(body), { at: q.url(), body: body.slice(0, 900) });
        await shot(q, "else-mine-in");
        const v = await visit(`/l/${LEADS_ELSE.mine}`, TOK.LONG);
        want("lead to a member who is signed in: the link then says it is in their pipeline", /This lead is in your pipeline/.test(await text(v)), (await text(v)).slice(0, 300));
        // Closed before the server stops (the next part starts its own), so nothing it loads later fails.
        for (const x of [p, q, v]) await x.context().close();
      }
    }
    if (!OFF && (await start("leadoff"))) {
      // The lead part off (the rest on), then everything off: the same lead, step by step, on two servers.
      const walks: string[][] = [];
      for (const [i, key] of LEADS_OFF.entries()) {
        await stop();
        if (!(await boot({ RN_LANDING_LEAD: "", ...(i ? { RN_LANDING: "" } : {}) }))) return want("lead part off: the server started", false, log.slice(-600));
        const same = (x: string) => x.replaceAll(key, "KEY").replaceAll(`lee.off${i}`, "lee.off");
        const at = (p: any) => same(p.url().replace(BASE, ""));
        const p = await visit(`/l/${key}`);
        await p.locator("[data-accept]").waitFor();
        const out = [same(await p.locator(".cl").evaluate((e: HTMLElement) => e.outerHTML)), String(await p.locator(".ld-tag").evaluate((e: HTMLElement) => e.offsetWidth))];
        await p.locator("[data-accept]").click();
        await p.locator(".mk-hero h1").waitFor();
        await ready(p);
        // The member whose link it is is asked for once the page is up, and named when the answer is in.
        await p.waitForFunction(() => /Dana/.test(document.querySelector<HTMLElement>(".mk-hero-copy")?.innerText ?? "")).catch(() => null);
        // The page takes the invite's code (ref) out of the address once it has kept it: read after that, however slow the machine.
        const gone = await p.waitForFunction(() => !new URLSearchParams(window.location.search).has("ref"), undefined, { timeout: 15_000 }).then(() => true, () => false);
        if (!gone) want(`lead part off (${i ? "everything off" : "the rest on"}): the invite's code leaves the address within 15 seconds`, false, at(p));
        out.push(at(p), await text(p, ".mk-hero-copy"), String(await p.locator(".mk-hero .lp-join-row").getAttribute("class")));
        await join(p, "Lee Offmade");
        await setUp(p, { old: true });
        await p.waitForFunction(() => !document.querySelector(".as-slack"));
        await settled(p);
        out.push(at(p), String(await p.locator("[data-arrive]").count()), await text(p, "h1"));
        walks.push(out);
        // Closed before the server stops, so nothing it loads later fails.
        await p.context().close();
      }
      const n = walks[0].findIndex((x, i) => x !== walks[1][i]);
      want("lead part off, the rest on: the lead's page, join page and set-up's end are the same as with everything off", n < 0 && /The fractional world/.test(walks[0][3]) && !/ld=/.test(walks[0][2]), { n, part: walks[0][n], all: walks[1][n], page: walks[0].slice(2) });
      await stop();
      if (!(await boot())) return want("the server started again", false, log.slice(-600));
    }
    if (!OFF && (await start("mail"))) {
      // Email on (caught here, sent nowhere): the join goes through the emailed link, opened in another browser.
      const mails: any[] = [];
      const box = createServer((req, res) => {
        let b = "";
        req.on("data", (x) => (b += x));
        req.on("end", () => (mails.push(JSON.parse(b)), res.setHeader("content-type", "application/json"), void res.end('{"id":"made-up"}')));
      });
      await new Promise<void>((ok) => box.listen(0, "127.0.0.1", ok));
      try {
        await stop();
        await boot({ RESEND_API_KEY: "made-up-key", RN_EMAIL_FROM: "Merlin <made-up@example.com>", RN_EMAIL_API_URL: `http://127.0.0.1:${(box.address() as any).port}/emails` });
        const p = await visit(claimPath("mail"));
        await claim(p, "mail.new@example.com", SEATS.mail[4], /Email me my link/);
        await sees(p, /inbox/i);
        await shot(p, "mail-2-inbox");
        const m = mails.find((x) => String(x.to).includes("mail.new@example.com"));
        const link = /https?:\/\/[^\s"<>]+\/claim\/[^\s"<>]+/.exec(m?.text ?? "")?.[0] ?? "";
        const u = link ? new URL(link) : null;
        want("emailed link: comes back to the same seat, with its email's key", !!u && u.pathname.startsWith("/claim/") && u.searchParams.get("cm") === SEATS.mail[6], link.replace(/k=[^&]+/, "k=…"));
        const q = await visit(u ? u.pathname + u.search : "/");
        await inSetup(q, "emailed link", /Willowbrook AI Fractional CMO Claimed/);
        await shot(q, "mail-3-setup");

        // The ask about the other device: seen, answerable, and never over a button, from the first screen to the last.
        const a = await visit("/");
        const f = a.locator(".mk-hero");
        await f.locator('input[type="email"]').fill("note.new@example.com");
        await join(a, "Lee Notemade");
        await sees(a, /inbox/i);
        const n = mails.find((x) => String(x.to).includes("note.new@example.com"));
        const nl = /https?:\/\/[^\s"<>]+[?&]k=[^\s"<>]+/.exec(n?.text ?? "")?.[0] ?? "";
        const b = await visit("/robots.txt");
        // The note's 30 seconds, held for the whole walk.
        await b.addInitScript("{ const t = window.setTimeout; window.setTimeout = (f, ms, ...a) => t(f, ms === 30000 ? 600000 : ms, ...a); }");
        await b.goto(nl ? BASE + new URL(nl).pathname + new URL(nl).search : BASE);
        const note = async (where: string) => {
          await b.locator(".toast", { hasText: /another device/ }).waitFor();
          const r = await b.evaluate(async () => {
            const box = document.querySelector<HTMLElement>(".toast .toast-t")!.closest<HTMLElement>(".toast")!;
            const over = new Set<string>();
            const end = document.documentElement.scrollHeight;
            for (let y = 0; y <= end; y += 200) {
              window.scrollTo(0, y);
              await new Promise((ok) => requestAnimationFrame(() => ok(0)));
              const t = box.getBoundingClientRect();
              for (const e of document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [role=button], [role=radio], [role=checkbox]")) {
                const x = e.getBoundingClientRect();
                if (!box.contains(e) && x.width > 1 && x.height > 1 && getComputedStyle(e).visibility !== "hidden" && x.left < t.right - 1 && t.left < x.right - 1 && x.top < t.bottom - 1 && t.top < x.bottom - 1) over.add(e.innerText || e.getAttribute("aria-label") || e.tagName);
              }
            }
            window.scrollTo(0, 0);
            return { over: [...over], says: box.innerText.replace(/\s+/g, " "), wide: document.documentElement.scrollWidth > window.innerWidth };
          });
          want(`the note about another device, ${where}: covers no button, and asks with its own`, !r.over.length && !r.wide && /Did you ask for this link on another device just now\? .*Yes, sign it in/.test(r.says), r);
        };
        await note("set-up's first screen");
        await shot(b, "note-1-first");
        await setUp(b, { atLast: async () => (await note("set-up's last screen"), await shot(b, "note-2-last"), await b.getByRole("button", { name: "Yes, sign it in" }).click(), want("  Yes, sign it in: the other device is told it is signing in", await sees(b, /Your other device is signing in now/)), want("  and it signs in there", await a.locator(".mk-hero").waitFor({ state: "detached" }).then(() => true, () => false))) });
      } finally {
        box.close();
      }
    }
    await over();
    // Every part looks at its own pages. A width in two parts counts the check once, and a fault in either fails.
    if (!OFF && (errors.length || !part || part.scenes === REST)) check(T("no page error and no failed answer"), !errors.length, errors);
  } catch (e) {
    check(T("the walk finishes"), false, `${String((e as Error).stack ?? e).slice(0, 700)} ${log.slice(-300)}`);
    if (last) console.log(`  the page: ${last.url()}\n  asked for and not answered: ${[...waits.values()].join(", ") || "nothing"}\n  it says: ${(await text(last).catch(() => "")).slice(0, 600)}`);
  } finally {
    await stop();
    rmSync(d, { recursive: true, force: true });
  }
}

try {
  if (!OFF && (!part || part.rules)) await rules();
  if (PORT && existsSync(path.join(ROOT, ".next/BUILD_ID"))) {
    const { execSync } = await import("node:child_process");
    const pw = createRequire(import.meta.url)(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
    const br = await pw.chromium.launch();
    try {
      for (const w of [390, 1280]) if (!WIDTHS.length || WIDTHS.includes(w)) await walk(br, w);
    } finally {
      await br.close();
    }
  } else console.log("SKIP the browser: set LANDING_PORT and run npm run build");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
