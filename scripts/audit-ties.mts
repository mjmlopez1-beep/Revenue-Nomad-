/**
 * What the pages say about who a member knows, checked at every company with a person or a way in, on a made-up world the
 * size of the real one (scripts/tieAuditWorld.mts): what is planted is known, so every claim, every missing path and every
 * wrong address is a fault with a count and one example.
 *
 *   npx tsx scripts/audit-ties.mts                 24,000 companies, five kinds of member
 *   npx tsx scripts/audit-ties.mts --small         3,000 companies: the gate's size (scripts/test-tieaudit.mts runs it)
 *   npx tsx scripts/audit-ties.mts --counts=f.json also writes every path as a line, for a before and after
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { KINDS, MEM, TOKEN, buildWorld, writeAudit, type Kind, type Truth } from "./tieAuditWorld.mts";
import { tiesEnv } from "./tiesWorld.mts";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const small = process.argv.includes("--small");
const countsTo = process.argv.find((x) => x.startsWith("--counts="))?.slice(9);
const t00 = Date.now();
const W0 = small ? buildWorld(3_000, 2) : buildWorld();
const dir = mkdtempSync(path.join(tmpdir(), "audit-ties-"));
writeAudit(dir, W0);
Object.assign(process.env, tiesEnv(dir), { RN_ID_SECRET: "audit-ties-id-secret" });
const quiet = console.log;
console.log = () => {};
const T: Any = await import("../lib/table"), W: Any = await import("../lib/paths/ways"), P: Any = await import("../lib/paths/index"), L: Any = await import("../lib/paths/layers"), M: Any = await import("../lib/mcp/ways"), G: Any = await import("../lib/google/index"), Rec: Any = await import("../lib/company/record");
const seed = await T.loadSeed();
let s: Any;
await T.tableInternals.mutate((d: Any) => void (s = d));
s = await T.loadState?.() ?? s;
console.log = quiet;
const pub = T.tableInternals.pubId as (id: string) => string;

const faults = new Map<string, { n: number; eg: string }>();
const fault = (kind: string, eg: string) => {
  const x = faults.get(kind);
  if (x) x.n++;
  else faults.set(kind, { n: 1, eg: eg.slice(0, 420) });
};
const size = new Map<string, string>(W0.seed.companies.map((c: Any) => [c.id, c.fields.employees]));
const seatsAt = new Map<string, Any[]>();
for (const e of W0.seed.engagements) seatsAt.set(e.companyId, [...(seatsAt.get(e.companyId) ?? []), e.fields]);
const fold = (x: string) => x.normalize("NFKD").replace(/[^A-Za-z ]/g, "").toLowerCase().trim();
const PEER = new Set(["Sales", "RevOps"]);
/** Words never said to a fractional about their own seat or client. */
const THREAT = /introduc|\bintro\b|who decides|your client|replac|take over|your seat|instead of you/i;
const lines: string[] = [];
const totals: Any = {};

for (const k of KINDS) {
  const me = seed.members.find((m: Any) => m.id === MEM[k]);
  const mine = W0.truth.filter((x) => x.kind === k);
  const names = { google: new Set<string>(), li: new Set<string>(), csv: new Set<string>(), inv: new Set<string>(), deal: new Set<string>() };
  const x = W0.sources[k];
  for (const e of x.events) for (const a of e.attendees) if (a.displayName) names.google.add(fold(a.displayName));
  for (const c of [...x.saved, ...x.other]) names.google.add(fold(c.names[0].displayName));
  for (const t of mine) if (/^emailed/.test(t.what)) names.google.add(fold(t.name));
  for (const r of x.li) names.li.add(fold(`${r.f} ${r.l}`));
  for (const r of x.csv) names.csv.add(fold(r.n));
  for (const r of x.invites) names.inv.add(fold(r.n));
  const f = P.foundFor(seed, s, me, Date.now());
  const layers = L.warmLayersOf(seed, s, me);
  const cos = new Set<string>([...f.byCompany.keys(), ...layers.cos.keys(), ...mine.map((t) => t.co)]);
  const view: Any = await P.knownView(TOKEN[k]);
  const known = new Map<string, Any[]>();
  for (const p of [...view.people, ...(view.holders ?? [])]) known.set(fold(p.name), [...(known.get(fold(p.name)) ?? []), p]);
  const asks = view.asks ?? [];
  // Met by address alone: named by the seat they hold, not by the member's own calendar.
  const bare = new Set(mine.filter((t) => /no name/.test(t.what)).map((t) => fold(t.name)));
  const net: Any = await G.myNetworkForClaude(me, Date.now(), Infinity);
  const netBy = new Map<string, Any>([...(net?.companies ?? []), ...(net?.from_your_other_sources ?? [])].map((c: Any) => [c.company_id, c]));
  let own = 0, untouched = 0, strictOut = 0;
  const views = new Map<string, Any>();
  for (const co of cos) {
    const v = W.wayInOf(seed, s, me, co);
    views.set(co, v);
    const at = `${k}, ${W0.nameOf[co]}`;
    const say = (r: Any) => `${r.nodes.map((n: Any) => n.label).join(" > ")} [${r.links.map((l: Any) => l.words).join("; ")}]`;
    const mineR = v.routes.filter((r: Any) => r.src !== "direct" && r.src !== "fellow");
    for (const r of v.routes) if (countsTo) lines.push(`${k}|${co}|${r.nodes.slice(1).map((n: Any) => n.label).join(">")}|${r.src === "direct" || r.src === "fellow" ? r.src : r.links[0].none ? "untouched" : "known"}`);
    own += mineR.filter((r: Any) => !r.links[0].none).length;
    untouched += mineR.filter((r: Any) => r.links[0].none).length;
    if (layers.cos.has(co) && mineR.length && mineR.every((r: Any) => r.links[0].none) && !v.routes.some((r: Any) => r.src === "fellow")) strictOut++;
    const firsts = v.routes.filter((r: Any) => r.between <= 1).map((r: Any) => r.nodes[1].label);
    if (new Set(firsts).size !== firsts.length) fault("6. one person on two rows", `${at}: ${v.routes.map(say).join(" | ")}`);
    v.routes.forEach((r: Any, i: number) => {
      if (r.links[0].none && r.src !== "direct" && (r.way === "Warm intro" || (r.between > 0 && (r.way !== "Long shot" || r.type !== "Long shot")))) fault("D. never in touch, and its type and band disagree", `${at}: ${r.type} and ${r.way}, ${say(r)}`);
      const ppl = r.nodes.slice(1).filter((n: Any) => !n.company && !n.locked).map((n: Any) => fold(n.label));
      if (new Set(ppl).size !== ppl.length) fault("6. a person drawn as their own introducer", `${at}: ${say(r)}`);
      const n1 = fold(r.nodes[1].label), w0 = r.links[0].words as string;
      if (/meeting|email/i.test(w0) && !names.google.has(n1) && !bare.has(n1)) fault("1. mail or meetings with someone not in their Google", `${at}: ${say(r)}`);
      if (/^Connected|connected/.test(w0) && !names.li.has(n1) && !/Merlin/.test(w0)) fault("1. connected, with no connection on file", `${at}: ${say(r)}`);
      if (/In your contacts/.test(w0) && !names.google.has(n1) && !names.csv.has(n1)) fault("1. in your contacts, and not", `${at}: ${say(r)}`);
      if (/never in touch/.test(w0) && names.google.has(n1)) fault("1. never in touch, with mail or meetings on file", `${at}: ${say(r)}`);
      if (/invited/i.test(w0) && r.between > 0) fault("C. an unanswered invitation used as a way in", `${at}: ${say(r)}`);
      if (r.links[0].none && /can introduce|\byou know\b/i.test(`${r.why} ${r.how.join(" ")}`)) fault("D. never in touch, called someone they know", `${at}: ${r.why} ${r.how.join(" ")}`);
      for (const l of r.links.slice(1)) if (l.knows && /works? together|worked together|same company/i.test(l.words) && W0.seed.companies.some((q: Any) => q.fields.employees === "1,001+" && l.words.includes(`at ${q.fields.name}`) && l.words.endsWith(q.fields.name)) && !/seat/i.test(l.words)) fault("1. knows, on a shared employer of over 1,000", `${at}: ${say(r)}`);
      if (r.between >= 2 && r.links[1]?.knows) { const c = x.li.find((q: Any) => fold(`${q.f} ${q.l}`) === n1); const cid = c && W0.seed.companies.find((q: Any) => q.fields.name === c.c)?.id; if (cid && size.get(cid) === "1,001+") fault("1. an introduction through a very large shared employer", `${at}: ${say(r)}`); }
      for (const n of r.nodes.slice(1)) {
        const st = (seatsAt.get(co) ?? []).find((e) => fold(e.operator) === fold(n.label));
        if (n.at === "holds" && (!st || st.status === "Ended")) fault("6. a seat that ended shown as held now", `${at}: ${say(r)} ${n.sub}`);
        if (n.at === "holds" && st && !st.status && !st.start && !st.end) fault("6. a seat with no dates shown as held now", `${at}: ${say(r)} ${n.sub}`);
      }
      if (i > 0 && r.links[0].none === undefined && v.routes[i - 1].links[0].none && r.src !== "fellow" && r.src !== "direct" && v.routes[i - 1].src !== "direct" && !v.routes[i - 1].wrote) fault("D. never in touch ranked above a real tie", `${at}: ${v.routes.map(say).join(" | ")}`);
      const seat = (seatsAt.get(co) ?? []).find((e) => fold(e.operator) === n1);
      if (seat && r.between >= 1 && (r.nodes[1].at === "holds" || r.nodes[1].undated) && PEER.has(seat.function) && r.src !== "direct") {
        const text = [r.title, r.why, ...r.how, r.because, ...r.steps.flatMap((q: Any) => [q.title, q.detail, q.note?.subject, q.note?.body])].filter(Boolean).join(" ");
        const bad = THREAT.exec(text);
        if (bad) fault("4. a peer in the same or a neighbouring seat asked about their own client", `${at}: "${text.slice(Math.max(0, bad.index - 90), bad.index + 60)}"`);
      }
    });
    // The network and the ways in agree.
    const n = netBy.get(pub(co)), kn = mineR.filter((r: Any) => !r.links[0].none).length;
    if (n && !kn && !n.set_aside && !n.client) fault("B. my_network names someone, the ways in have nobody", `${at}: ${JSON.stringify(n).slice(0, 200)} ${v.routes.map(say).join(" | ")}`);
    const day = Rec.routeWay(W0.nameOf[co], v, "Sales");
    if (day && v.routes.length && kn && !v.routes[0].wrote && !v.routes.some((r: Any) => !r.links[0].none && r.src !== "direct" && (/^You know the .+ directly\.$/.test(day.head) || day.head.includes(r.nodes[1].label.split(" ")[0])))) fault("5. the headline is not someone they know", `${at}: ${day.head} | ${v.routes.map(say).join(" | ")}`);
  }
  for (const t of mine) {
    const v = views.get(t.co), at = `${k}, ${W0.nameOf[t.co]}, ${t.what}`;
    const show = v.routes.map((r: Any) => `${r.nodes.map((n: Any) => n.label).join(" > ")} [${r.links[0].words}]`).join(" | ") || "no ways in";
    const row = v.routes.find((r: Any) => r.between <= 1 && fold(r.nodes[1].label) === fold(t.seatName ?? t.name) && r.src !== "direct");
    const cold = v.routes.find((r: Any) => r.src === "direct" && fold(r.nodes[1].label) === fold(t.name));
    if (t.want === "own" && !row) fault(`2. missing path: ${t.what}`, `${at}: ${show}`);
    if (t.want === "own" && row?.links[0].none) fault(`2. known, called never in touch: ${t.what}`, `${at}: ${show}`);
    if (t.want === "notouch" && !row) fault(`2. missing path: ${t.what}`, `${at}: ${show}`);
    if (t.want === "notouch" && row && !row.links[0].none) fault("D. a bare connection called a tie", `${at}: ${show}`);
    if (t.want === "fact" && (row || !cold || !/invited/i.test(cold.links[0].words))) fault("C. an unanswered invitation is not said as a plain fact", `${at}: ${show}`);
    if (t.want === "wrote" && !(v.routes[0]?.wrote && /^Follow up/.test(v.routes[0].steps[0]?.title ?? ""))) fault("E. a note went out, and the route is still a first note", `${at}: ${show}`);
    if (t.want === "quiet" && !/large past employer/.test(t.what) && JSON.stringify(v).includes(t.name)) fault(`7. not silent: ${t.what}`, `${at}: ${show}`);
    if (t.want === "quiet" && /large past employer/.test(t.what) && v.routes.some((r: Any) => r.links[1]?.knows && !x.li.some((q: Any) => fold(`${q.f} ${q.l}`) === fold(r.nodes[1].label) && q.c === W0.nameOf[t.co]))) fault("1. an introduction through a very large shared employer", `${at}: ${show}`);
    if ((t.want === "own" || t.want === "notouch") && t.email) {
      const p = known.get(fold(t.name)) ?? [];
      if (!p.some((q) => q.email === t.email) && !/set aside/.test(t.what)) fault(`3. no email, and their own contacts have it: ${t.what}`, `${at}: ${JSON.stringify(p.map((q) => [q.name, q.email]))}`);
    }
    if (t.want === "ask" && t.role === "decides") {
      // Who decides, met at another address: never "You have never met", and never taken for them.
      if (row) fault(`3. taken for the same person without asking: ${t.what}`, `${at}: ${show}`);
      if (cold && /never met/i.test(JSON.stringify(cold))) fault(`3. "never met", and their own mail has the name: ${t.what}`, `${at}: ${show}`);
    } else if (t.want === "ask") {
      const who = fold(t.seatName ?? t.name);
      const q = asks.find((a: Any) => fold(a.name) === who);
      if (!q) fault(`3. not asked: ${t.what}`, `${at}: "${t.name}" ${t.email} beside ${t.seatName ?? t.name}; ${show}`);
      else if (!q.options.some((o: Any) => o.email === t.email)) fault(`3. asked, without the address: ${t.what}`, `${at}: ${JSON.stringify(q)}`);
      if (row) fault(`3. taken for the same person without asking: ${t.what}`, `${at}: ${show}`);
      if ((known.get(who) ?? []).some((p) => p.email && (p.seats?.length || p.company === pub(t.co)))) fault(`3. an address shown before they said it is theirs: ${t.what}`, `${at}`);
    }
  }
  // The connector says the same, at every planted company.
  for (const t of mine) {
    const v = views.get(t.co), w: Any = await M.waysIn({ member: me, origin: "https://post.example.com" }, { company_id: pub(t.co) });
    const kn = v.routes.filter((r: Any) => r.src !== "direct" && r.src !== "fellow" && !r.links[0].none).length;
    if ((w.routes ?? []).length !== v.routes.length && !(w.more_on_merlin > 0)) fault("G. the connector lists a different number of ways in", `${k}, ${W0.nameOf[t.co]}: ${w.routes?.length} and ${v.routes.length}`);
    if ((w.ways_in_through_people_you_know ?? 0) < Math.min(kn, 1)) fault("5. the connector has fewer people they know than the page", `${k}, ${W0.nameOf[t.co]}: ${w.ways_in_through_people_you_know} and ${kn}`);
    const n = netBy.get(pub(t.co));
    if (t.want === "own" && !n && !/other seat/.test(t.what)) fault("B. a path through someone they know, and my_network leaves the company out", `${k}, ${W0.nameOf[t.co]}, ${t.what}`);
    if (t.want === "own" && t.role === "decides" && n && !n.decision_makers) fault("F. someone who decides is not counted as one", `${k}, ${W0.nameOf[t.co]}: ${JSON.stringify(n).slice(0, 200)}`);
  }
  totals[k] = { companies: cos.size, planted: mine.length, own_paths: own, never_in_touch: untouched, warm_total: layers.cos.size, would_leave_total: strictOut, asks: asks.length };
}
rmSync(dir, { recursive: true, force: true });
if (countsTo) writeFileSync(countsTo, JSON.stringify({ totals, lines }));
console.log(JSON.stringify(totals, null, 1).replace(/\n\s{2,}/g, " "));
const list = [...faults].sort((a, b) => a[0].localeCompare(b[0]));
for (const [w, x] of list) console.log(`FAIL ${String(x.n).padStart(5)}  ${w}\n        e.g. ${x.eg}`);
const all = list.reduce((a, [, x]) => a + x.n, 0);
console.log(`${all ? `${all} faults of ${list.length} kinds` : "ok   no faults"}, ${W0.seed.companies.length.toLocaleString("en-US")} companies, ${((Date.now() - t00) / 1000).toFixed(0)} s`);
process.exit(all ? 1 : 0);
