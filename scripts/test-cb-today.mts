/**
 * Crystal Ball and Today work together (owner, Dec 16, 2026): one ranking feeds both, so the top of Crystal Ball is
 * Today's moves, in the same order, on the same day; Free gets one move (owner, Dec 16, 2026): its first move opens free
 * in full, with no preview of the others, and one line says Pro opens all 3; a company hiring now (an open role in the
 * member's function) ranks first in Today's moves, Crystal Ball and Free's free move; Free's Crystal Ball list is its top 10, described; Gmail moves the pipeline by itself on Pro
 * and the trial only, with the line that says so on Free; and no "Crystal Ball company a day" wording is left.
 * No server: lib/table.ts runs in process on a made-up seed in a temporary data dir, with fetch replaced. Billing is
 * live with made-up Stripe settings (nothing reaches Stripe).
 *
 *   npx tsx scripts/test-cb-today.mts      exits 1 on any failure
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-cbtoday-"));
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
const today = iso(0).slice(0, 10);
const monthAgo = (n: number) => {
  const d = new Date(t0);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
};

/* ---------- the made-up seed: 14 companies, each with a fractional CRO seat nobody is named on ---------- */
const NAMES = ["Alderbank Tools", "Brightwater Labs", "Cindergate Health", "Dovetail Freight", "Eastmere Software", "Fernhollow Pay", "Glasswing Media", "Hollowbrook Energy", "Ironvale Robotics", "Juniper Quay", "Kestrel Ridge", "Lumenfield Bio", "Mossgrove Retail", "Northcairn Data"];
const companies = NAMES.map((name, k) => ({ id: `c_${k}`, fields: { name, website: `${name.split(" ")[0].toLowerCase()}.example`, industry: k % 2 ? "SaaS" : "Fintech", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } }));
// One company outside every Crystal Ball, where the member's Gmail shows a note out and a reply.
const GM_CO = { id: "c_gm", fields: { name: "Ospreyline Partners", website: "ospreyline.example", industry: "SaaS", employees: "11–50", revenue: "$1M–$5M", hq: "Denver, CO" } };
const engagements = companies.map((c) => ({ id: `e_${c.id}`, companyId: c.id, verified: false, fields: { source: "Member success story", role: "Fractional CRO", function: "Sales", type: "Fractional", start: monthAgo(2), status: "Active", end: "Ongoing" } }));
// Hiring now (owner, Dec 16, 2026): the last company in every Crystal Ball (a Low band) has an open role in the members' function.
const HIRING = "c_13";
engagements.push({ id: "e_c_13_open", companyId: HIRING, verified: false, fields: { source: "Demand scan", role: "Fractional Head of RevOps", function: "RevOps", type: "Fractional", status: "Open role" } as never });
const member = (id: string, name: string) => ({ id, name, email: `${id.slice(4)}.cbt@example.com`, title: "Fractional Head of RevOps", token: `tok-${id.slice(4)}-cbt` });
const members = [member("mem_fre", "Fay Free"), member("mem_pro", "Pia Pro"), member("mem_tri", "Tia Trial")];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members, companies: [...companies, GM_CO], engagements, contacts: [] }));

// Each signal dated today, and the members' ideal client set: the first three's floor (lib/firstThree.ts, owner Dec 21,
// 2026) keeps a move only when it is Strong on fit or need and one more part.
const hired = (m: string, c: string, band: string) => ({ k: `t:${m}:${c}`, c, a: today, kind: "adjacent", l: "Hired a fractional CRO 2 months ago · Sales usually comes before RevOps", b: band, w: "Fractional CRO hired 2 months ago · RevOps usually follows in 1–4 months" });
const role = (m: string) => ({ k: `role:${m}:${HIRING}`, c: HIRING, a: today, kind: "role", l: "Posted a fractional Head of RevOps role", b: "Low", w: "Open role in RevOps · posted this week" });
const ball = (m: string) => [...companies.map((c, k) => hired(m, c.id, k < 5 ? "High" : k < 10 ? "Medium" : "Low")), role(m)];
const link = (email: string) => ({ token: "sealed-not-a-real-token", email, scopes: ["openid", "email", "https://www.googleapis.com/auth/gmail.metadata"], connectedAt: iso(-3 * DAY), syncedAt: iso(-HOUR), status: "ok" });
// Gmail headers at one company: a note out yesterday, a reply today. Pro and the trial move on them; Free does not.
const gm = { at: iso(-HOUR), unmatched: 0, real: 1, companies: { c_gm: { domain: "ospreyline.example", people: [{ key: "rory@ospreyline.example", name: "Rory Vale", title: "CEO", sent: 1, src: ["gmail"] }], outAt: iso(-DAY), outFirstAt: iso(-DAY), inAt: iso(-HOUR) } } };
const network = Object.fromEntries(members.map((m) => [m.id, { google: link(m.email), gmail: link(m.email), gm }]));
const trial = { trialStartedAt: iso(-5 * DAY), trialEndsAt: iso(16 * DAY) };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: Object.fromEntries(members.map((m) => [m.id, iso(-HOUR)])),
    profiles: Object.fromEntries(members.map((m) => [m.id, { function: "RevOps", title: m.title, onboarded: true, icp: { industries: ["SaaS", "Fintech"], employees: [], revenue: [], countries: [] } }])),
    billing: {
      members: {
        mem_fre: { trialStartedAt: iso(-30 * DAY), trialEndsAt: iso(-9 * DAY) },
        mem_pro: { trialStartedAt: iso(-130 * DAY), trialEndsAt: iso(-109 * DAY), proUntil: iso(20 * DAY), interval: "month", paidSince: iso(-100 * DAY), subscriptionId: "sub_pro" },
        mem_tri: trial,
      },
      events: [],
      payments: [],
      ended: [],
    },
    radar: {
      lastRunAt: null,
      lastRunDay: null,
      members: Object.fromEntries(members.map((m) => [m.id, { sent: {}, days: { [today]: ball(m.id) } }])),
      seen: Object.fromEntries(members.flatMap((m) => ball(m.id).map((x) => [x.k, today]))),
      stats: { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 },
    },
    network,
  }),
);

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-not-real",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_cbt",
  STRIPE_WEBHOOK_SECRET: "whsec_test_cbt",
  STRIPE_PRICE_MONTH: "price_month_cbt",
  STRIPE_PRICE_YEAR: "price_year_cbt",
  RN_GOOGLE: "1",
  RN_GOOGLE_GMAIL: "1",
  GOOGLE_CLIENT_ID: "client-test",
  GOOGLE_CLIENT_SECRET: "secret-test",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY"]) delete process.env[k];
const HOOK = "https://hooks.slack.com/services/T0/B0/";
const posts: string[] = [];
let slackSays = 200;
const bodies: { m: string; raw: string }[] = [];
const mailsOut: string[] = [];
globalThis.fetch = (async (i: RequestInfo | URL, o?: RequestInit) => {
  const u = String(i instanceof Request ? i.url : i);
  if (!u.startsWith(HOOK)) {
    if (u.includes("resend") || u.includes("/emails")) mailsOut.push(String(o?.body ?? ""));
    return new Response(JSON.stringify({ id: "m1" }), { status: 200 });
  }
  posts.push(u.slice(HOOK.length));
  bodies.push({ m: u.slice(HOOK.length), raw: String(o?.body ?? "") });
  return new Response(slackSays === 200 ? "ok" : "server_error", { status: slackSays });
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 700)}`}`);
};
const named = (x: unknown) => {
  const s = JSON.stringify(x).toLowerCase();
  return NAMES.filter((n) => s.includes(n.toLowerCase()) || s.includes(`${n.split(" ")[0].toLowerCase()}.example`));
};

async function main() {
  const T = await import("../lib/table");
  const { movesFor, crystalPage } = await import("../lib/movesView");
  const { todayView } = await import("../lib/today");
  const M = await import("../lib/moves");
  const R = await import("../lib/radar/types");
  const PA = await import("../lib/pipelineActions");
  const TM = await import("../app/post/todayModel");
  const HM = await import("../app/post/ui3/homeMovesModel");
  const BASE = "https://post.example.com";
  const FRE = "tok-fre-cbt";
  const PRO = "tok-pro-cbt";
  const TRI = "tok-tri-cbt";
  const act = (tok: string, a: Record<string, unknown>) => T.perform(tok, a as never, BASE);
  const refused = async (p: Promise<unknown>) => p.then(() => null, (e: Error) => e.message);

  /* ================= one ranking: the top of Crystal Ball is Today's moves ================= */
  console.log("\none ranking");
  for (const [who, tok] of [["Pro", PRO], ["Trial", TRI], ["Free", FRE]] as const) {
    const mv = (await movesFor(tok))!;
    const ids = mv.wire.list.map((w) => w.id);
    const page = (await crystalPage(tok))!;
    // Free gets one move (owner, Dec 16, 2026); Pro and the trial get all three.
    check(`${who}: ${who === "Free" ? "one move" : "three moves"} today`, ids.length === (who === "Free" ? 1 : 3), ids);
    check(`${who}: the company hiring now is move 1`, ids[0] === T.tableInternals.pubId(HIRING), { first: ids[0], hiring: T.tableInternals.pubId(HIRING) });
    check(`${who}: hiring now leads Crystal Ball too`, page.rows[0]?.id === T.tableInternals.pubId(HIRING) && M.rowHiring(page.rows[0]), page.rows.slice(0, 3).map((r) => [r.id, r.kinds]));
    check(`${who}: Crystal Ball leads with Today's moves, in the same order`, JSON.stringify(page.rows.slice(0, ids.length).map((r) => r.id)) === JSON.stringify(ids), { page: page.rows.slice(0, 4).map((r) => r.id), ids });
    check(`${who}: Crystal Ball marks them as Today's moves`, JSON.stringify(page.todayMoves) === JSON.stringify(ids), page.todayMoves);
    const inBall = new Set(page.rows.map((r) => r.id));
    check(`${who}: no move outside that day's Crystal Ball`, ids.every((id) => inBall.has(id)));
    const t = (await todayView(tok))!;
    check(`${who}: Home's Crystal Ball card starts with the same moves`, JSON.stringify(t.radar.rows.slice(0, ids.length).map((r) => r.id)) === JSON.stringify(ids) && JSON.stringify(t.radar.today) === JSON.stringify(ids), { home: t.radar.rows.map((r) => r.id), ids });
    check(`${who}: Home's moves are the same moves`, JSON.stringify(t.moves!.list.map((w) => w.id)) === JSON.stringify(ids));
  }

  /* ================= Free gets one move: move 1 open in full, free; no preview of the others ================= */
  console.log("\nFree's move");
  const fv = (await T.buildView(FRE)).me!;
  check("Free: Crystal Ball mode is one (billing live, after the trial)", fv.crystal === "one", fv.crystal);
  const fm = (await movesFor(FRE))!;
  const [m1] = fm.wire.list;
  check("Free: one move, no preview of moves 2 and 3", fm.wire.list.length === 1 && fm.moves.length === 1 && fm.companies.length === 1, fm.wire.list.map((w) => w.id));
  check("Free: the wire says Pro would open 2 more today, for the one upsell line", fm.wire.more === 2, fm.wire.more);
  check("Free: today's free move is move 1, the company hiring now", !!fm.wire.free && fm.wire.free === m1.id && m1.id === T.tableInternals.pubId(HIRING) && fm.moves[0].hiring, { free: fm.wire.free, first: m1.id });
  const fme = (await T.buildView(FRE)).me!;
  check("Free: the member knows which move is free (Me.freeMove)", fme.freeMove === m1.id, fme.freeMove);
  check("Free: move 1 says it opens free, with all but rates, emails and phones", fm.moves[0].hidden && fm.moves[0].line === M.FREE_MOVE_LINE && /all but rates, emails and phones/.test(M.FREE_MOVE_LINE), fm.moves[0].line);
  check("Free: no move is named before it opens", named(fm.wire).length === 0 && fm.moves.every((m) => !m.name), named(fm.wire));
  check("Free: move 1 is described (industry, size, region; why now)", /SaaS|Fintech/.test(fm.moves[0].facts) && /51/.test(fm.moves[0].facts) && /TX/.test(fm.moves[0].facts) && fm.moves[0].why.length > 0, [fm.moves[0].facts, fm.moves[0].why]);
  // Changed (the daily loop, owner Dec 21, 2026): Home draws Free's one pick from the day's list, described, never named.
  const pick = (await (await import("../lib/dayList")).homeDay(FRE))!.picks[0];
  check("Home's own pick on Free is that move: its size, region and why now, no name, opened free", pick.co.id === m1.id && pick.co.name === null && /51–200/.test(pick.facts ?? "") && /TX/.test(pick.facts ?? "") && /^This company /.test(pick.head) && pick.can === "open-free" && named(pick).length === 0, pick);
  // Other Crystal Ball companies: the ordinary unlock, never a silent no.
  const others = (await crystalPage(FRE))!.rows.filter((r) => r.id !== m1.id).map((r) => r.id);
  const [o2, o3] = others;
  const b1 = TM.crystalButton(fme, undefined, m1.id);
  const b2 = TM.crystalButton(fme, undefined, o2);
  check("Free: move 1's button opens it free", b1?.kind === "crystal" && b1.label === R.CRYSTAL_OPEN_ONE, b1);
  check("Free: another Crystal Ball company's button is its unlock, with the price", b2?.kind === "unlock" || b2?.kind === "wall", b2);
  check("Free: a click on another company never opens it free; on move 1 it does", !TM.rowOpensFree(fme, o2) && TM.rowOpensFree(fme, m1.id));
  const credits0 = fme.credits;
  const no = await refused(act(FRE, { type: "unlock", entity: "company", id: o2, field: "identity", from: "crystal" }));
  check("Free: another company can't open as the free move, and the refusal says why", no === T.CRYSTAL_NOT_FIRST, no);
  await act(FRE, { type: "unlock", entity: "company", id: m1.id, field: "identity", from: "crystal" });
  const after = (await T.buildView(FRE)).me!;
  const fm2 = (await movesFor(FRE))!;
  check("Free: move 1 opened free, with no credit spent", after.credits === credits0 && !fm2.moves.find((m) => m.id === m1.id)?.hidden, { before: credits0, after: after.credits });
  check("Free: once move 1 is open, today's free open is used", after.crystal === "used", after.crystal);
  check("Free: move 1 stays the one move, now named", fm2.wire.list.length === 1 && fm2.wire.list[0].id === m1.id && !!fm2.moves[0].name, fm2.moves.map((m) => [m.name, m.hidden]));
  const again = await refused(act(FRE, { type: "unlock", entity: "company", id: o3, field: "identity", from: "crystal" }));
  check("Free: a second free open the same day is refused, with words", !!again, again);
  check("the upgrade line names what Pro opens", M.MORE_MOVES_LINE === "Pro opens all 3 moves.");

  /* ================= Free's one move in the morning email, Slack and todays_moves ================= */
  console.log("\nFree's move, everywhere");
  const fmt = await import("../lib/radar/format");
  const card = (id: string, o: Record<string, unknown> = {}) => ({ id, co: id, kind: "role" as const, headline: "New open role: Fractional Head of RevOps", facts: ["51–200 people", "SaaS"], why: "An open RevOps role, at a company in your profile", company: null, locked: true, url: `${BASE}/day`, at: iso(0), subject: "A SaaS company", signal: "New open role", band: "High" as const, whyNow: "Hiring now", ...o });
  const PRO_URL = `${BASE}/?p=plans&from=radar_moves`;
  const day1 = { cards: [card("k1", { opens: "one" }), card("k2")], total: 2, companies: 2, day: today, url: `${BASE}/day`, mode: "daily" as const, moves: ["k1"], pro: PRO_URL };
  const mail = fmt.renderRadarEmail({ name: "Fay", day: day1, unsubscribeUrl: `${BASE}/u`, appUrl: BASE });
  check("the email: one move, then one line that Pro opens all 3, with See Pro", mail.text.includes("YOUR MOVE TODAY") && mail.text.includes(fmt.proLine(PRO_URL)) && mail.html.includes(M.MORE_MOVES_LINE) && mail.html.includes(">See Pro</a>"), mail.text);
  check("the email: the line is said once", mail.text.split(M.MORE_MOVES_LINE).length === 2 && mail.html.split(M.MORE_MOVES_LINE).length === 2);
  const slack = fmt.radarAlert([{ kind: "radar", at: iso(0), day: day1 }], BASE)!;
  check("Slack: the line comes right after the one move", slack.lines[0].startsWith("Move 1:") && slack.lines[1] === fmt.proLine(PRO_URL), slack.lines);
  const proMail = fmt.renderRadarEmail({ name: "Pia", day: { ...day1, pro: undefined, moves: ["k1", "k2"] }, unsubscribeUrl: `${BASE}/u`, appUrl: BASE });
  check("Pro's email has no such line", !proMail.text.includes(M.MORE_MOVES_LINE));
  const tools = await import("../lib/mcp/tools");
  const ctxOf = async (tok: string) => ({ member: (await T.memberForToken(tok))!, origin: BASE }) as never;
  const fTools = (await tools.todaysMoves(await ctxOf(FRE))) as { moves: unknown[]; pro?: string };
  check("todays_moves on Free: one move, and the line that Pro opens all 3", fTools.moves.length === 1 && !!fTools.pro && fTools.pro.startsWith(M.MORE_MOVES_LINE) && /See Pro: https?:\/\//.test(fTools.pro), { n: fTools.moves.length, pro: fTools.pro });
  const pTools = (await tools.todaysMoves(await ctxOf(PRO))) as { moves: unknown[]; pro?: string };
  check("todays_moves on Pro: all 3, no line", pTools.moves.length === 3 && !pTools.pro, { n: pTools.moves.length, pro: pTools.pro });

  /* ================= Pro and trial: all three open ================= */
  console.log("\nPro and trial");
  const pm = (await movesFor(PRO))!;
  check("Pro: all 3 moves are open and named", pm.moves.length === 3 && pm.moves.every((m) => !m.hidden && !!m.name), pm.moves.map((m) => [m.name, m.hidden]));
  check("Pro: no free move is pinned", !pm.wire.free);
  const tm = (await movesFor(TRI))!;
  check("Trial: all 3 moves open free", tm.moves.every((m) => !m.hidden || m.line.startsWith("Free from your Crystal Ball")), tm.moves.map((m) => m.line));
  const tme = (await T.buildView(TRI)).me!;
  check("Trial: every move's button opens it free", tm.wire.list.every((w) => TM.rowOpensFree(tme, w.id)));
  check("live moves on Pro are capped", M.MOVES_LIVE_MAX === 3);

  /* ================= Free's Crystal Ball: its top 10, described, never named ================= */
  console.log("\nFree's list");
  const fp = (await crystalPage(FRE))!;
  check("Free: Crystal Ball shows its top 10", fp.rows.length === R.FREE_LIST_MAX && R.FREE_LIST_MAX === 10, fp.rows.length);
  check("Free: it says how many there are", fp.total === companies.length && R.freeCapWords(fp.total!) === `Your top 10. Pro shows all ${companies.length}, named.`, [fp.total, fp.total && R.freeCapWords(fp.total)]);
  const lockedRows = fp.rows.filter((r) => r.id !== m1.id);
  check("Free: only the one move is marked as Today's move", JSON.stringify(fp.todayMoves) === JSON.stringify([m1.id]), fp.todayMoves);
  check("Free: locked companies are described, never named", lockedRows.every((r) => !r.name) && named(lockedRows).length === 0, named(lockedRows));
  const pp = (await crystalPage(PRO))!;
  check("Pro: the full list, named", pp.rows.length === companies.length && !pp.total && pp.crystalNames !== "none", [pp.rows.length, pp.total, pp.crystalNames]);
  const ft = (await todayView(FRE))!;
  check("Free: Home's Crystal Ball names nothing locked", named(ft.radar.rows.filter((r) => r.id !== m1.id)).length === 0);

  /* ================= the pipeline: Gmail moves deals on Pro and the trial only ================= */
  console.log("\nGmail and the pipeline");
  const seed = await T.loadSeed();
  const s = await T.loadState();
  const mem = (id: string) => seed.members.find((m) => m.id === id)!;
  check("Free: Gmail's headers move nothing by themselves", !PA.signalsFor(seed, s, mem("mem_fre")).get("c_gm")?.outAt && !PA.gmailOnPlan(s, mem("mem_fre")));
  check("Pro: Gmail's headers move the deal", !!PA.signalsFor(seed, s, mem("mem_pro")).get("c_gm")?.outAt && PA.gmailOnPlan(s, mem("mem_pro")));
  check("Trial: Gmail's headers move the deal", !!PA.signalsFor(seed, s, mem("mem_tri")).get("c_gm")?.inAt && PA.gmailOnPlan(s, mem("mem_tri")));
  const fpv = (await PA.pipelineViewFor(FRE))!;
  const ppv = (await PA.pipelineViewFor(PRO))!;
  check("Free: the pipeline says Pro moves it from Gmail, where it applies", fpv.sees.gmailPro === true && PA.GMAIL_PRO_LINE === "Pro moves your pipeline from Gmail on its own.", fpv.sees);
  check("Free: the pipeline itself is free and full", Array.isArray(fpv.entries));
  check("Pro: no such line", !ppv.sees.gmailPro, ppv.sees);
  // Moving a deal by hand stays free on Free.
  const add = await PA.performPipeline(FRE, { type: "pipeline.add", companyIds: [m1.id] } as never);
  check("Free: a company goes into the pipeline by hand", /^Added 1 company/.test(add.message ?? ""), add.message);

  /* ================= sent means Slack accepted it (Dec 30, 2026) ================= */
  console.log("\nsent is what Slack accepted");
  const { runRadar } = await import("../lib/radar");
  const N = await import("../lib/notify");
  const X = T.tableInternals;
  const ALL = ["mem_fre", "mem_pro", "mem_tri"];
  await X.mutate((d) => {
    d.integrations = { ...(d.integrations ?? {}), members: Object.fromEntries(ALL.map((m) => [m, { slack: { url: HOOK + m, channel: "me", at: iso(-DAY) }, alerts: {}, pending: {}, lastSent: {} }])) } as never;
    for (const m of ALL) d.radar!.members[m] = { sent: {} };
  });
  const recorded = async () => {
    await N.settled();
    const st = await T.loadState();
    return Object.fromEntries(ALL.map((m) => [m, { sent: Object.keys(st.radar!.members[m]?.sent ?? {}).length, shown: Object.keys(st.radar!.members[m]?.shown ?? {}).length, via: st.radar!.members[m]?.lastVia ?? null, log: (st.alertLog?.[m] ?? []).filter((x) => x.alert === "radar" && x.channel === "slack").length }]));
  };
  slackSays = 500;
  const refusedRun = await runRadar({ force: true });
  const a1 = await recorded();
  check("Slack refused: nothing is written as sent, to anyone", refusedRun.slack === 0 && ALL.every((m) => !a1[m].sent && !a1[m].shown && !a1[m].log), { refusedRun, a1 });
  const bell = async (m: string) => ((await T.loadState()).inbox?.[m] ?? []).filter((x) => x.kind === "radar");
  const rang = await bell("mem_pro");
  const keptDay = (await T.loadState()).radar!.members.mem_pro?.days ?? {};
  check("Slack refused: the bell still says the day, once, and Crystal Ball has it", rang.length === 1 && /[?&]sig=/.test(rang[0].href ?? "") && Object.values(keptDay).some((x) => (x as unknown[]).length > 0), { rang, days: Object.keys(keptDay) });
  posts.length = 0;
  slackSays = 200;
  await X.mutate((d) => void ALL.forEach((m) => (d.integrations!.members[m].lastSent = {})));
  const takenRun = await runRadar({ force: true });
  const a2 = await recorded();
  check("the next run posts it, to Pro and the trial, and writes each down once", takenRun.slack === 2 && ["mem_pro", "mem_tri"].every((m) => posts.filter((x) => x === m).length === 1 && a2[m].sent > 0 && a2[m].via === "slack" && a2[m].log === 1), { takenRun, posts, a2 });
  check("...and the bell says that day once, whichever run carried it", (await bell("mem_pro")).length === 1, await bell("mem_pro"));
  check("Free: its plan posts no Crystal Ball to Slack, and nothing says one went", !posts.includes("mem_fre") && !a2.mem_fre.sent && !a2.mem_fre.shown && !a2.mem_fre.log, a2.mem_fre);

  /* ================= Free: one company a day in Slack, its name hidden (RN_FREE_SLACK, Dec 30, 2026) ================= */
  console.log("\none company a day on Free");
  process.env.RN_FREE_SLACK = "1";
  const RX = await import("../lib/radar");
  const ONE = await import("../lib/radar/one");
  const reset = () => X.mutate((d) => void ALL.forEach((m) => (d.integrations!.members[m].lastSent = {})));
  const mark = async () => (await T.loadState()).radar!.members.mem_fre?.one ?? {};
  const before = JSON.stringify({ ...(await T.loadState()).radar!.members.mem_fre, days: 0, one: 0 });
  await reset();
  bodies.length = 0;
  slackSays = 500;
  await runRadar({ force: true });
  await N.settled();
  check("Slack refused the described post: nothing is written down", !Object.keys(await mark()).length);
  bodies.length = 0;
  slackSays = 200;
  await reset();
  await runRadar({ force: true });
  await N.settled();
  const free1 = bodies.filter((b) => b.m === "mem_fre");
  const got = await mark();
  const text = free1.map((b) => b.raw).join("");
  console.log(`  ${text}`);
  check("Free gets one post, and one company is written down", free1.length === 1 && Object.keys(got).length === 1, { n: free1.length, got });
  const pub = T.tableInternals.pubId(Object.keys(got)[0]);
  const oneBell = (await bell("mem_fre")).find((x) => x.id.startsWith("one:"));
  check("the bell says the described post in the same words, and opens the same company", !!oneBell && text.includes(oneBell.line) && oneBell.href === `/?one=${ONE.oneKey("mem_fre", Object.keys(got)[0])}`, oneBell);
  const key = ONE.oneKey("mem_fre", Object.keys(got)[0]);
  check("the post gives nothing away: no name, site, city, state, id or logo", !!text && !named(text).length && !/austin|texas|\bTX\b|logo|image_url|\$\d/i.test(text) && !text.includes(pub) && !text.includes(Object.keys(got)[0]), text);
  check("it says a kind of company, the function and one address", /^A .*company may need a Fractional /.test(JSON.parse(text).title) && /\/api\/radar\/one\?k=[\w-]{22}/.test(text), text);
  const freeMove = (await movesFor(FRE))!.wire.free;
  check("never the day's free move, and never one already open to them", pub !== freeMove, { pub, freeMove });
  check("nothing else is marked: the email goes on as it was", JSON.stringify({ ...(await T.loadState()).radar!.members.mem_fre, days: 0, one: 0 }) === before);
  await reset();
  bodies.length = 0;
  await runRadar({ force: true });
  await N.settled();
  check("a second run the same day posts nothing more", !bodies.some((b) => b.m === "mem_fre"));
  const yesterday = Object.fromEntries(Object.keys(got).map((k) => [k, iso(-DAY)]));
  await X.mutate((d) => void (d.radar!.members.mem_fre.one = { ...yesterday }));
  await reset();
  bodies.length = 0;
  await runRadar({ force: true });
  await N.settled();
  const two = await mark();
  check("the next day that company is never posted again", !bodies.some((b) => b.raw.includes(ONE.oneKey("mem_fre", Object.keys(got)[0]))) && two[Object.keys(got)[0]] === Object.values(yesterday)[0], two);
  await X.mutate((d) => void (d.radar!.members.mem_fre.one = { c_other: iso(-DAY) }));
  await reset();
  bodies.length = 0;
  await runRadar({ force: true });
  await N.settled();
  check("with another posted yesterday, the best locked one goes today", bodies.filter((b) => b.m === "mem_fre").length === 1 && Object.keys(got)[0] in (await mark()), await mark());
  const inSlack = JSON.stringify((await import("../lib/notify/format")).slackBody(fmt.radarAlert([{ kind: "radar", at: iso(0), one: { head: "A software company may need a Fractional CRO.", line: "51 to 200 people. South.", key }, day: { cards: [], total: 1, companies: 1, day: today, url: "/", mode: "daily" } } as never], BASE)!));
  check("in Slack: the described company in the post and in its notification, the button to its own address", JSON.parse(inSlack).text.startsWith("A software company may need a Fractional CRO.") && inSlack.includes("See who it is") && inSlack.includes(`k=${key}`) && !/image|logo/i.test(inSlack), inSlack);
  const opened = await RX.oneOpened(FRE, key);
  check("the button opens that company for them", !!opened && opened.includes(`c=${pub}`) && /&one=new$/.test(opened), opened);
  check("and for nobody else, signed in or not", (await RX.oneOpened(PRO, key)) === null && (await RX.oneOpened(null, key)) === null && (await RX.oneOpened(FRE, "x".repeat(22))) === null);
  await X.mutate((d) => void (d.radar!.members.mem_fre.one![Object.keys(got)[0]] = iso(-9 * DAY)));
  check("after a week the page is told the news is old", /&one=old$/.test((await RX.oneOpened(FRE, key)) ?? ""));
  // The same morning's email and Slack never list the same company twice.
  const raised = { name: "made-up", events: async () => ["c_1", "c_2", "c_3"].map((companyId) => ({ companyId, at: iso(-HOUR), round: "Series A", amount: "$12M", source: "test" })) };
  const slackSaid = async (one: Record<string, string>, mailed?: { at: string; c: string[] }) => {
    await X.mutate((d) => void Object.assign(d.radar!.members.mem_fre, { one, mailed, sent: {}, shown: {}, lastAt: undefined, lastMailAt: undefined }));
    await reset();
    bodies.length = 0;
    await runRadar({ force: true, funding: raised as never });
    await N.settled();
    return Object.keys(await mark()).filter((k) => !(k in one));
  };
  // Three raised money: for a Marketing fractional each is worth a post, so there is a next one.
  await X.mutate((d) => void (d.profiles.mem_fre = { ...d.profiles.mem_fre, function: "Marketing" }));
  const best = (await slackSaid({}))[0];
  const other = (await slackSaid({}, { at: iso(-HOUR), c: [T.tableInternals.pubId(best)] }))[0];
  check("this morning's email listed it: Slack describes another company", !!best && !!other && other !== best, { best, other });
  const every = companies.map((x) => T.tableInternals.pubId(x.id));
  check("the email listed them all: Slack still posts the best one", (await slackSaid({}, { at: iso(-HOUR), c: every }))[0] === best);
  check("yesterday's email changes nothing", (await slackSaid({}, { at: iso(-DAY), c: every.slice() }))[0] === best);
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.RN_EMAIL_FROM = "Merlin <post@example.com>";
  const mailed = async (on: boolean, best2?: string) => {
    process.env.RN_FREE_SLACK = on ? "1" : "";
    mailsOut.length = 0;
    await X.mutate((d) => void ((d.grow as { cap?: unknown } | undefined) && ((d.grow as { cap: Record<string, string[]> }).cap = {})));
    const said = await slackSaid({});
    const raw = mailsOut.filter((x) => x.includes("fre.cbt@example.com")).join("");
    const lists = (id: string) => raw.includes(T.tableInternals.pubId(id));
    return { said: said[0], sent: !!raw, lists: lists(best2 ?? said[0]), n: companies.filter((x) => lists(x.id)).length };
  };
  const mOff = await mailed(false, best);
  const mOn = await mailed(true);
  check("switch off: the morning email lists that company, as before", mOff.sent && !mOff.said && mOff.lists, mOff);
  check("switch on: Slack describes it, the same morning's email leaves it out and keeps the rest", mOn.sent && mOn.said === best && !mOn.lists && mOn.n >= 1, { mOff, mOn });
  delete process.env.RESEND_API_KEY;
  process.env.RN_FREE_SLACK = "1";
  const LONE = { kind: "Aerospace", size: "11 to 50 people", area: "West", said: "Raised money this month." };
  const cut = ONE.cutToFloor(LONE, (f) => (f.kind ? 1 : f.size && f.said ? 3 : 9));
  check("too few companies fit: the most telling parts go, until five or more do", !cut.kind && !(cut.size && cut.said), cut);
  const BC = await import("../lib/billing/compare");
  const inPlans = (freeSlack: boolean) => JSON.stringify([BC.featureRows({ closeHidden: true, soon: [], freeSlack }), BC.planCards({ closeHidden: true, soon: [], freeSlack })]);
  check("the plans say it while the switch is on, and only then", inPlans(true).includes(BC.FREE_SLACK) && inPlans(true).includes(BC.PRO_SLACK) && !inPlans(false).includes(BC.FREE_SLACK));
  const SO = await import("../lib/soon");
  const landing = (freeSlack: boolean) => (SO.setPlanShow({ closeHidden: true, soon: [], freeSlack }), JSON.stringify(BC.landingMoreRows(false)));
  const [landOn, landOff] = [landing(true), landing(false)];
  check("the landing page's plan table says it while the switch is on, and only then", landOn.includes(BC.FREE_SLACK) && landOn.includes(BC.PRO_SLACK) && !landOff.includes(BC.FREE_SLACK));
  check("the server's first draw follows the switch", SO.planShowNow().freeSlack === true);
  const React = await import("react");
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const TV = await import("../app/terms/Terms");
  const terms = (freeSlack: boolean) => (SO.setPlanShow({ closeHidden: true, soon: [], freeSlack }), renderToStaticMarkup(React.createElement(TV.TermsView, { support: null, starter: 25 })));
  const PO = await import("../lib/policy/core");
  const RealDate = Date;
  const on = (day: string) => {
    const at = RealDate.parse(`${day}T12:00:00Z`);
    globalThis.Date = class extends RealDate { constructor(...a: unknown[]) { super(...((a.length ? a : [at]) as [number])); } static now() { return at; } } as DateConstructor;
    try { return [terms(true), terms(false)]; } finally { globalThis.Date = RealDate; }
  };
  const [startOn, startOff] = on(PO.TERMS.starts);
  const [noticeOn, noticeOff] = on(PO.TERMS.released);
  check("the Terms say it before 1.7 starts, as its notice, whatever the switch says", noticeOn === noticeOff && noticeOn.includes(TV.FREE_SLACK_TERMS) && noticeOn.includes("Starts"), PO.TERMS);
  check("from 1.7's day the Terms say it while the switch is on, and nothing else in them changes", startOn.includes(TV.FREE_SLACK_TERMS) && !startOff.includes(TV.FREE_SLACK_TERMS) && startOn.replace(` ${TV.FREE_SLACK_TERMS}`, "") === startOff && startOn.includes("Effective"));
  SO.setPlanShow(SO.planShowNow());
  process.env.RN_FREE_SLACK = "";
  await X.mutate((d) => void (d.radar!.members.mem_fre.one = {}));
  await reset();
  bodies.length = 0;
  await runRadar({ force: true });
  await N.settled();
  check("switch off: Free gets no such post", !bodies.some((b) => b.m === "mem_fre") && (await RX.oneOpened(FRE, key)) === null);

  /* ================= the words ================= */
  console.log("\nthe words");
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const OLD = [/crystal ball company a day/i, /\$\{FEATURE_NAME\} company a day/, /\bone \$\{FEATURE_NAME\} company/, /\bone Crystal Ball company\b/i, /Crystal Ball company of the day/i, /\$\{FEATURE_NAME\} company of the day/, /Open free · 1 left today/, /Open free · 1 a day/, /1 \$\{feature\} company free a day/];
  const hits: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      if (f === "node_modules" || f.startsWith(".")) continue;
      const p = path.join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|md|mdx)$/.test(f)) {
        const txt = readFileSync(p, "utf8");
        for (const re of OLD) if (re.test(txt)) hits.push(`${path.relative(root, p)}: ${re}`);
      }
    }
  };
  for (const d of ["app", "lib", "plugin"]) {
    try {
      walk(path.join(root, d));
    } catch {
      /* a folder that isn't there */
    }
  }
  check('no "Crystal Ball company a day" wording left in the app, emails, plans, help or the server instructions', hits.length === 0, hits);
  const mcp = readFileSync(path.join(root, "lib/mcp/server.ts"), "utf8");
  check("the server instructions say Today's first move opens free", /first move/i.test(mcp));
  check("the new words carry no em dash", ![M.FREE_MOVE_LINE, M.LOCKED_MOVE_LINE, M.MORE_MOVES_LINE, R.CRYSTAL_OPEN_ONE, R.CRYSTAL_FREE_TODAY, R.CRYSTAL_USED_LINE, R.freeCapWords(40), PA.GMAIL_PRO_LINE, T.CRYSTAL_NOT_FIRST].some((w) => w.includes("—")));

  console.log(`\n${passes} passed, ${failures} failed`);
  rmSync(dir, { recursive: true, force: true });
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
});
