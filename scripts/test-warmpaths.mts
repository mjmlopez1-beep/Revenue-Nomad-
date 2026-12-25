/**
 * Checks of warm paths, one number in three layers (rel20: lib/paths/layers.ts, lib/paths/links.ts, lib/grow.ts's map,
 * lib/growCore.ts's words):
 *
 *   npx tsx scripts/test-warmpaths.mts
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end, and fetch
 * replaced, so every email that would go out is caught here. Every person and company is made up.
 *
 *  1. One number: the map, Home's tile, the weekly email's counts and line, Ways in (GET /api/paths and ?map=1) agree.
 *  2. Layer 1: someone from the member's own file holds a seat there and is not on Merlin: counted, You know them.
 *  3. Layer 2: they join and link (a pair), and the company moves up to Connected on Merlin and ranks above layer 1;
 *     a connected fractional's own seats are layer 2; the bell says the path is stronger, once.
 *  4. Layer 3: only from a connected fractional who turned it on; off, not linked, or off again shows nothing.
 *  5. Layer 3 never says who: no name, title or email of the person behind it anywhere in the member's answers.
 *  6. Free: layer 3 and layer 1 companies still locked are described, never named; file-based ones are held, counted.
 *  7. Invite <First> to make this path stronger: not members, not California, the single invite's daily room and the
 *     3-a-week cap, nothing sent without the member's tap.
 *  8. The state is not written when nothing changed (the bell's look), and the costs: at most 25 lines of sight, and a
 *     read never waits past its budget (partial, then whole).
 *  9. The screens: the opt-in copy and switch, the map's one line, Ask <First> for an intro sends only on a tap, no em
 *     dash, no tool words.
 * 10. rel21: the sidebar's Warm Paths count is the map's number (Free too), read from ways in, held until it is in.
 * 13. fix3: the count the import's answer, My Network and Home say is that number too, its open and locked parts add
 *     up, and every open company where the member knows someone is in Warm Paths' list, whether or not it fits.
 * 14. The map of every company: a name never covers another company, and nothing in the list or the bar is cut off.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { dice } from "./dice.mjs";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 900)}`);
};
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const TEST_KEY = Buffer.alloc(32, 9).toString("base64");
const dir = mkdtempSync(path.join(tmpdir(), "rn-warmpaths-"));
const DAY = 24 * 60 * 60 * 1000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

const people = [
  ["mem_ann", "Ann Layers", "Fractional VP Sales"],
  ["mem_fay", "Fay Freebie", "Fractional VP Sales"],
  ["mem_bob", "Bob Linked", "Fractional CRO"],
  ["mem_cal", "Cal Quiet", "Fractional CFO"],
  ["mem_dot", "Dot Stranger", "Fractional CMO"],
  ["mem_quin", "Quin Later", "Fractional CMO"],
] as const;
const mail = (name: string) => `${name.toLowerCase().replace(/\s+/g, ".")}@example.com`;
const co = (id: string, name: string, hq = "Austin, TX") => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", hq } });
const seat = (id: string, companyId: string, operator: string) => ({ id, companyId, fields: { source: "Published engagement", function: "Sales", role: "Fractional CRO", start: "2024-03", status: "Active", type: "Fractional", operator } });
const seed = {
  builtAt: ago(60 * DAY),
  members: people.map(([id, name, title]) => ({ id, name, email: mail(name), title, token: `tok-${id}` })),
  companies: [co("c_pat", "Patfield Robotics"), co("c_quin", "Quinward Health"), co("c_bob", "Bobworks Freight"), co("c_sight", "Sightline Analytics"), co("c_cal", "Calmwater Labs"), co("c_dot", "Dotmark Retail"), co("c_rae", "Raeburn Energy"), co("c_ca", "Pacifica Grove", "San Diego, CA")],
  engagements: [
    seat("e_pat", "c_pat", "Pat Outsider"),
    seat("e_quin", "c_quin", "Quin Later"),
    seat("e_bob", "c_bob", "Bob Linked"),
    seat("e_sid", "c_sight", "Sid Secret"),
    seat("e_cora", "c_cal", "Cora Hidden"),
    seat("e_dex", "c_dot", "Dex Unlinked"),
    seat("e_rae", "c_rae", "Rae Outsider"),
    seat("e_cai", "c_ca", "Cali Coastal"),
  ],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const at0 = ago(40 * DAY);
const row = (name: string, company: string, title = "Fractional CRO") => ({ f: name.split(" ")[0], l: name.split(" ")[1], e: mail(name), c: company, p: title });
const li = (rows: ReturnType<typeof row>[]) => ({ at: at0, skipped: 0, rows });
// Ann and Fay know the same people: Pat and Rae (not on Merlin), Quin (on Merlin, not linked yet), and Cali at a California company.
const annRows = [row("Pat Outsider", "Patfield Robotics"), row("Quin Later", "Quinward Health"), row("Rae Outsider", "Raeburn Energy"), row("Cali Coastal", "Pacifica Grove")];
const profiles: Record<string, Record<string, unknown>> = {};
for (const [id, , title] of people) profiles[id] = { onboarded: true, fractionals: true, title, function: "Sales" };
Object.assign(profiles.mem_bob, { sightShare: true });
Object.assign(profiles.mem_dot, { sightShare: true });
const all = seed.companies.map((c) => c.id);
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    // Ann has every company open (as on Pro); Fay has none (Free). Bob, Cal and Dot have their own companies open.
    unlocks: Object.fromEntries(all.map((c) => [`${c}.identity`, ["mem_ann", ...(c === "c_sight" ? ["mem_bob"] : c === "c_cal" ? ["mem_cal"] : c === "c_dot" ? ["mem_dot"] : [])]])),
    seen: Object.fromEntries(people.map(([id]) => [id, at0])),
    profiles,
    paths: {
      mem_ann: { linkedin: li(annRows) },
      mem_fay: { linkedin: li(annRows) },
      // Sid (Sightline), Cora (Calmwater) and Dex (Dotmark) are known only to Bob, Cal and Dot.
      mem_bob: { linkedin: li([row("Sid Secret", "Sightline Analytics", "Chief Revenue Officer")]) },
      mem_cal: { linkedin: li([row("Cora Hidden", "Calmwater Labs", "Head of Finance")]) },
      mem_dot: { linkedin: li([row("Dex Unlinked", "Dotmark Retail", "VP Marketing")]) },
    },
    grow: {
      cap: {},
      invites: [],
      // Ann and Fay are each linked with Bob and Cal. Nobody is linked with Dot, or (yet) with Quin.
      pairs: [
        { a: "mem_ann", b: "mem_bob", at: ago(3 * DAY), files: true },
        { a: "mem_ann", b: "mem_cal", at: ago(30 * DAY), files: true },
        { a: "mem_fay", b: "mem_bob", at: ago(3 * DAY), files: true },
        { a: "mem_fay", b: "mem_cal", at: ago(30 * DAY), files: true },
      ],
      noMail: [],
      offer: {},
      swept: {},
      mapSeen: {},
    },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RESEND_API_KEY: "test-key",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
  // The checks work every line of sight out in the read (the server's budget is a quarter of a second).
  RN_SIGHT_BUDGET_MS: "60000",
});
for (const k of ["RN_EMAIL_API_URL", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ADMIN_EMAILS", "RN_UNVERIFIED_NAMES_UNTIL", "RN_PATHS", "RN_LOCKED_MATCHES"]) delete process.env[k];

type Mail = { to: string; subject: string; text: string; html: string };
const mails: Mail[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const body = JSON.parse(String(init?.body ?? "{}"));
  if (String(input) === "https://api.resend.com/emails") mails.push({ to: body.to[0], subject: body.subject, text: body.text, html: body.html });
  return new Response("{}", { status: 200 });
}) as typeof fetch;

async function main() {
  const t = await import("../lib/table.ts");
  const G = await import("../lib/grow.ts");
  const C = await import("../lib/growCore.ts");
  const P = await import("../lib/paths/index.ts");
  const W = await import("../lib/paths/ways.ts");
  const L = await import("../lib/paths/layers.ts");
  const LT = await import("../lib/paths/types.ts");
  const T = t.tableInternals;
  const pub = T.pubId;
  const load = () => t.loadState();
  const now = () => Date.now();
  const member = async (id: string) => (await t.loadSeed()).members.find((m) => m.id === id)!;
  const layersOf = async (id: string) => L.warmLayersOf(await t.loadSeed(), await load(), await member(id), now());
  const layerAt = async (id: string, co: string) => (await layersOf(id)).cos.get(co)?.layer ?? null;
  const bells = async (id: string) => (((await load()) as { inbox?: Record<string, { id: string; line?: string }[]> }).inbox?.[id] ?? []).filter((x) => x.id.startsWith("map:"));

  /* ---------- 1. one number ---------- */
  console.log("\n1. One number everywhere");
  {
    const map = await G.growMap("tok-mem_ann");
    const tile = await G.growTile("tok-mem_ann");
    const view = await P.pathsView("tok-mem_ann");
    const getIn = await W.getInView("tok-mem_ann");
    const counts = G.mapCountsOf(await t.loadSeed(), await load(), await member("mem_ann"), now());
    const n = map!.counts.paths;
    const warm = view && "warm" in view ? view.warm : null;
    const layers = getIn && "layers" in getIn ? getIn.layers : null;
    check("the map, Home's tile, the weekly email's counts, Ways in and Where you can get in: one number", n > 0 && tile!.counts.paths === n && counts.paths === n && warm?.paths === n && layers?.paths === n, { map: n, tile: tile!.counts.paths, email: counts.paths, waysIn: warm?.paths, getIn: layers?.paths });
    check("and the same layers in each", [tile!.counts, counts, warm, layers].every((c) => c?.known === map!.counts.known && c?.linked === map!.counts.linked && c?.sight === map!.counts.sight && c?.held === map!.counts.held));
    check("the layers add up to the number", map!.counts.known + map!.counts.linked + map!.counts.sight + map!.counts.held === n, map!.counts);
    const line = C.mapWeekWords({ ...counts, newWeek: Math.max(1, counts.newWeek) });
    check("the weekly email's line says that number, and the layers", !!line && line.line.includes(`${n} ${n === 1 ? "way" : "ways"} in`) && line.line.includes(C.layerLine(counts)!), line);
    check("Home's tile says the layers", tile!.words.layers === C.layerLine(map!.counts) && !!tile!.words.layers);
    check("the sidebar's Warm Paths count is the map's number (rel21)", LT.warmPathsTotal(view && "warm" in view ? view : null) === n && LT.warmPathsTotal(null) === null && LT.warmPathsTotal({}) === null, { map: n, nav: LT.warmPathsTotal(view && "warm" in view ? view : null) });
    const tb = read("lib/table.ts");
    check("the weekly email passes the map's own counts, layers included", /mapCountsOf\(seed, s, m, nowMs\)/.test(tb) && /known: mc\.known, linked: mc\.linked, sight: mc\.sight, held: mc\.held/.test(tb));
  }

  /* ---------- 2. layer 1 ---------- */
  console.log("\n2. You know them (layer 1)");
  {
    check("Pat, in Ann's file and not on Merlin, holds a seat: Patfield is a warm path, layer 1", (await layerAt("mem_ann", "c_pat")) === 1);
    check("Quin is on Merlin but not linked: Quinward is layer 1 too", (await layerAt("mem_ann", "c_quin")) === 1);
    const map = await G.growMap("tok-mem_ann");
    const pat = map!.cos.find((c) => c.id === pub("c_pat"));
    check("on the map: named (Ann has it open), You know them, 1 way in, never new", !!pat && pat.name === "Patfield Robotics" && pat.layer === 1 && pat.know === 1 && !pat.isNew, pat);
    check("a company Ann holds a seat at is never on her map (none here), and no company twice", new Set(map!.cos.map((c) => c.id)).size === map!.cos.length);
  }

  /* ---------- 3. layer 2 ---------- */
  console.log("\n3. Connected on Merlin (layer 2)");
  {
    check("Bob, whom Ann is linked with, holds a seat at Bobworks: layer 2", (await layerAt("mem_ann", "c_bob")) === 2);
    // The bell's first look notes what is there and rings nothing.
    await G.mapBells(now());
    check("the first look at a map rings nothing", (await bells("mem_ann")).length === 0);
    const before = await G.growMap("tok-mem_ann");
    const rank = (m: typeof before, id: string) => m!.cos.findIndex((c) => c.id === pub(id));
    // Quin and Ann find each other: a pair, as the mutual sweep keeps it.
    await T.mutate((s) => void (s.grow!.pairs.push({ a: "mem_ann", b: "mem_quin", at: new Date(now()).toISOString(), files: true } as never)));
    check("Quin linked: Quinward moves up to layer 2", (await layerAt("mem_ann", "c_quin")) === 2);
    const after = await G.growMap("tok-mem_ann");
    const q = after!.cos.find((c) => c.id === pub("c_quin"));
    check("and ranks above every layer 1 company (it was below Bobworks' layer before)", rank(after, "c_quin") < rank(after, "c_pat") && rank(before, "c_quin") > rank(before, "c_bob") && q?.layer === 2 && q.via.includes(pub("mem_quin")) && q.isNew, { before: before!.cos.map((c) => [c.name, c.layer]), after: after!.cos.map((c) => [c.name, c.layer]) });
    check("the number stays one: Quinward counted once, at its strongest layer", after!.counts.paths === before!.counts.paths && after!.counts.linked === before!.counts.linked + 1 && after!.counts.known === before!.counts.known - 1, [before!.counts, after!.counts]);
    const cl = await P.companyLayers("tok-mem_ann", pub("c_quin"));
    check("the company page names the connected fractional (members see each other's names)", !!cl && "layer" in cl && cl.layer === 2 && cl.links.some((x) => x.first === "Quin") && cl.know === 1, cl);
    const rung = await G.mapBells(now());
    const bell = await bells("mem_ann");
    check("the bell: one, and it says the path is stronger now", rung >= 1 && bell.length === 1 && /stronger now/.test(bell[0].line ?? "") && !/new warm path/.test(bell[0].line ?? ""), bell);
    check("the bell's words", C.mapBellLine("Quin L.", 3, 1, true, 2) === "Quin L. joined Merlin. 1 new way in opened for you. 2 of your ways in are stronger now. 1 is on your target list." && C.mapBellLine("Ann M.", 1, 0, false, 1) === "Ann M. added a seat. 1 of your ways in is stronger now.");
  }

  /* ---------- 4. layer 3 ---------- */
  console.log("\n4. Their line of sight (layer 3)");
  {
    L.forgetSights();
    check("Bob turned it on and is linked with Ann: Sightline is layer 3", (await layerAt("mem_ann", "c_sight")) === 3);
    check("Cal is linked but left it off: Calmwater is nowhere", (await layerAt("mem_ann", "c_cal")) === null);
    check("Dot turned it on but isn't linked with Ann: Dotmark is nowhere", (await layerAt("mem_ann", "c_dot")) === null);
    check("off by default: a member who never chose shows nothing", (await load()).profiles.mem_cal?.sightShare === undefined && (await load()).profiles.mem_ann?.sightShare === undefined);
    const map = await G.growMap("tok-mem_ann");
    const sl = map!.cos.find((c) => c.id === pub("c_sight"));
    check("on the map: layer 3, through Bob, nobody Ann knows there, ranked below layers 2 and 1", !!sl && sl.layer === 3 && sl.sight.includes(pub("mem_bob")) && sl.know === 0 && sl.via.length === 0 && map!.cos.indexOf(sl) > map!.cos.findIndex((c) => c.layer === 1), sl);
    check("Bob's card counts where he can help", map!.frs.find((f) => f.id === pub("mem_bob"))?.sees === 1);
    // Bob turns it off in Settings.
    const off = await t.perform("tok-mem_bob", { type: "settings", sightShare: false } as never);
    check("Settings: off says what changed", /no longer see where you can help/.test(off.message ?? ""), off);
    check("off: Sightline goes from Ann's map", (await layerAt("mem_ann", "c_sight")) === null);
    const on = await t.perform("tok-mem_bob", { type: "settings", sightShare: true } as never);
    check("on again: it comes back, and Settings says they never see who", (await layerAt("mem_ann", "c_sight")) === 3 && /never see who you know/.test(on.message ?? ""), on);
    // Bob unlinks (blocks Ann): his line of sight goes too.
    await T.mutate((s) => void ((s.blocks ??= {}).mem_bob = ["mem_ann"]));
    check("only links both ways: Bob blocks Ann and Sightline goes", (await layerAt("mem_ann", "c_sight")) === null && (await layerAt("mem_ann", "c_bob")) === null);
    await T.mutate((s) => void delete s.blocks!.mem_bob);
    check("and comes back when he unblocks", (await layerAt("mem_ann", "c_sight")) === 3);
  }

  /* ---------- 5. never who ---------- */
  console.log("\n5. Layer 3 never says who");
  {
    const answers = [
      await G.growMap("tok-mem_ann"),
      await G.growTile("tok-mem_ann"),
      await P.pathsView("tok-mem_ann"),
      await W.getInView("tok-mem_ann"),
      await P.companyLayers("tok-mem_ann", pub("c_sight")),
      await P.companyPaths("tok-mem_ann", pub("c_sight")),
      await P.knownView("tok-mem_ann"),
      await G.growMap("tok-mem_fay"),
      await P.companyLayers("tok-mem_fay", pub("c_sight")),
    ];
    const json = JSON.stringify(answers);
    const secret = ["Sid", "Secret", "Chief Revenue Officer", "sid.secret", "Cora", "Hidden", "Head of Finance", "Dex", "Unlinked"];
    check("no name, title or email of who Bob, Cal or Dot know, in any of Ann's or Fay's answers", secret.every((w) => !json.includes(w)), secret.filter((w) => json.includes(w)));
    const cl = await P.companyLayers("tok-mem_ann", pub("c_sight"));
    check("the company page says only that Bob can reach someone there", !!cl && "sight" in cl && cl.layer === 3 && cl.sight.length === 1 && Object.keys(cl.sight[0]).sort().join() === "first,id" && cl.sight[0].first === "Bob" && cl.links.length === 0 && cl.know === 0, cl);
    check("the words: <First> can reach someone at this company, Ask <First> for an intro", C.sightWords("Bob").line === "Bob can reach someone at this company" && C.sightWords("Bob").ask === "Ask Bob for an intro");
    const ask = C.sightAsk("Bob Linked", null, "SaaS, 51–200 people");
    check("the intro note names the company (or describes it), never a person", ask === "Hi Bob, Merlin shows you can reach someone at a company I'm looking at (SaaS, 51–200 people). Would you be open to introducing me?", ask);
  }

  /* ---------- 6. Free ---------- */
  console.log("\n6. Free: described, never named");
  {
    const fay = await G.growMap("tok-mem_fay");
    const sl = fay!.cos.find((c) => c.id === pub("c_sight"));
    check("layer 3 at a locked company: described by its free facts, never named", !!sl && sl.layer === 3 && sl.name === null && sl.locked && sl.about === "SaaS, 51–200 people", sl);
    const bw = fay!.cos.find((c) => c.id === pub("c_bob"));
    // Owner decision 2026-12-10 (lib/paths/opens.ts): on Free a warm path opens the company. Fay is connected both ways with Bob,
    // who holds Bobworks' seat, and Pat, Quin and Rae in her own file are the named seat holders at their companies, so those
    // are open to her at no credit, Pacifica through Cali too (the California rule goes by a person's own location, never
    // the company's state: lib/california.ts). Sightline (a connection's line of sight only) stays locked.
    check("layer 2 where a fractional she is connected with holds the seat: open to her, named (it was locked before the decision)", !!bw && bw.name === "Bobworks Freight" && !bw.locked, bw);
    const json = JSON.stringify(fay);
    check("no locked company's name anywhere in Fay's map (a connection's line of sight alone opens nothing)", !json.includes("Sightline") && fay!.cos.filter((c) => c.locked).length === 1 && fay!.cos.every((c) => c.locked === (c.name === null)), fay!.cos.map((c) => [c.name, c.layer, c.locked]));
    check("ways in from her own file through a named seat holder open the company: listed by name, nothing held back", fay!.counts.held === 0 && [["c_pat", "Patfield Robotics"], ["c_rae", "Raeburn Energy"]].every(([id, name]) => fay!.cos.some((c) => c.id === pub(id) && c.name === name && !c.locked && c.layer === 1)), { counts: fay!.counts, nudges: fay!.nudges.length });
    // Bob can also reach someone at Patfield: for Fay it stays held (her own file, layer 1), never layer 3.
    await T.mutate((s) => void (s.paths as Record<string, { linkedin: { rows: unknown[] } }>).mem_bob.linkedin.rows.push(row("Pat Outsider", "Patfield Robotics")));
    await T.mutate((s) => void ((s.unlocks["c_pat.identity"] ??= []).push("mem_bob")));
    L.forgetSights();
    const fay2 = await G.growMap("tok-mem_fay");
    check("a company from her own file and in a connection's line of sight counts once, as her own (layer 1 ranks above 3)", fay2!.counts.held === fay!.counts.held && fay2!.counts.paths === fay!.counts.paths && fay2!.cos.find((c) => c.id === pub("c_pat"))?.layer === 1, [fay!.counts, fay2!.counts]);
    const ann3 = await layersOf("mem_ann");
    check("and for Ann (open) Patfield stays layer 1, with Bob's line of sight beside it", ann3.cos.get("c_pat")?.layer === 1 && ann3.cos.get("c_pat")!.sight.includes("mem_bob"));
    const fv = await P.pathsView("tok-mem_fay");
    check("and her Ways in says the same number", !!fv && "warm" in fv && fv.warm?.paths === fay!.counts.paths);
    check("and her sidebar too: a count, never a name (rel21)", LT.warmPathsTotal(fv && "warm" in fv ? fv : null) === fay!.counts.paths);
  }

  /* ---------- 7. invite nudges ---------- */
  console.log("\n7. Invite <First> to make this path stronger");
  {
    const map = await G.growMap("tok-mem_ann");
    const firsts = map!.nudges.map((x) => x.first).sort();
    check("offered: Pat and Rae (not on Merlin); never Quin (a member) or Cali (a California company)", firsts.join() === "Pat,Rae", map!.nudges);
    check("the nudge carries no address: an id, a first name and the company", map!.nudges.every((x) => Object.keys(x).sort().join() === "co,first,id") && !JSON.stringify(map).includes("@example.com"));
    check("the words", C.nudgeWords("Pat") === "Invite Pat to make this path stronger");
    const pat = map!.nudges.find((x) => x.first === "Pat")!;
    const note = await G.growNote("tok-mem_ann", { cand: pat.id });
    check("the invite note: the rel18 favor note, and Send offered", !!note && note.canSend && note.name === "Pat Outsider");
    const m0 = mails.length;
    check("nothing is sent by looking", mails.length === m0);
    const sent = await G.performGrow("tok-mem_ann", { type: "grow.invite", cand: pat.id, how: "send" });
    check("Send: one email, to Pat, through the single invite", /Sent/.test(sent.message) && mails.length === m0 + 1 && mails[mails.length - 1].to === "pat.outsider@example.com");
    const again = await G.growMap("tok-mem_ann");
    check("invited: Pat is no longer offered", !again!.nudges.some((x) => x.first === "Pat"));
    // Ann has sent today's single invites (the daily room): Rae's nudge says so and Send is refused.
    const rae = again!.nudges.find((x) => x.first === "Rae")!;
    const room = again!.inviteRoom;
    await T.mutate((s) => {
      for (let i = 0; i < C.ONE_DAILY; i++) s.grow!.invites.push({ id: `fill${i}`, by: "mem_ann", to: `fill-${i}`, src: "one", at: new Date(now()).toISOString(), sent: new Date(now()).toISOString() } as never);
    });
    const full = await G.growMap("tok-mem_ann");
    const m1 = mails.length;
    const refused = await G.performGrow("tok-mem_ann", { type: "grow.invite", cand: rae.id, how: "send" }).then(() => "sent", (e: Error) => e.message);
    check("the day's room: the map says none left, and Send is refused with the limit, nothing sent", room > 0 && full!.inviteRoom === 0 && /invites a day/.test(refused) && mails.length === m1, [room, full!.inviteRoom, refused]);
    await T.mutate((s) => void (s.grow!.invites = s.grow!.invites.filter((x) => !x.id.startsWith("fill"))));
    // The 3-a-week cap on Rae's address: Merlin emailed her enough this week.
    await T.mutate((s) => void ((s.grow!.cap as Record<string, string[]>)[`e:${G.mailKey("rae.outsider@example.com")}`] = Array.from({ length: C.CAP_MAX }, () => new Date(now()).toISOString())));
    const capped = await G.performGrow("tok-mem_ann", { type: "grow.invite", cand: rae.id, how: "send" }).then(() => "sent", (e: Error) => e.message);
    const left = await G.growMap("tok-mem_ann");
    check("the 3-a-week cap holds: never bypassed from the map, and Rae is no longer offered", capped !== "sent" && mails.length === m1 && !left!.nudges.some((x) => x.first === "Rae"), capped);
    const gm = read("app/post/ui3/GrowMap.tsx");
    check("the map sends an invite only on the member's tap, with the room said when it runs out", /data-nudge-send/.test(gm) && /sendInvite\(\{ cand: x\.id, how: "send" \}\)/.test(gm) && /You've sent today's invites\. More tomorrow\./.test(gm) && !/useEffect\([^)]*sendInvite/.test(gm));
  }

  /* ---------- 8. writes and costs ---------- */
  console.log("\n8. No write when nothing changed, and the costs");
  {
    await G.mapBells(now());
    const s0 = await load();
    const n = await G.mapBells(now());
    check("the bell's look with nothing changed writes nothing", n === 0 && (await load()) === s0);
    const links = new Map(Array.from({ length: 30 }, (_, i) => [`m${i}`, { why: "mutual" as const, since: new Date(Date.UTC(2026, 0, 1 + i)).toISOString() }]));
    const prof = Object.fromEntries([...links.keys()].map((id) => [id, { sightShare: true }]));
    const from = L.sightFromOf({ profiles: prof } as never, links);
    check("at most 25 connections' lines of sight, the longest connected first", L.SIGHT_LINKS_MAX === 25 && from.length === 25 && from[0] === "m0" && !from.includes("m29"));
    // A read never waits: with no time to spare, the answer says partial, and the next has it.
    process.env.RN_SIGHT_BUDGET_MS = "0";
    L.forgetSights();
    await T.mutate((s) => void (s.profiles.mem_ann.title = "Fractional VP Sales and RevOps"));
    const quick = await G.growMap("tok-mem_ann");
    check("past its budget: the map comes back without waiting, and says partial", quick!.partial === true && !quick!.cos.some((c) => c.layer === 3), quick!.counts);
    await new Promise((r) => setTimeout(r, 50));
    await T.mutate((s) => void (s.profiles.mem_ann.title = "Fractional VP Sales"));
    const whole = await G.growMap("tok-mem_ann");
    check("a moment later: whole", !whole!.partial && whole!.cos.some((c) => c.layer === 3));
    process.env.RN_SIGHT_BUDGET_MS = "60000";
  }

  /* ---------- 9. the screens ---------- */
  console.log("\n9. The screens");
  {
    const st = read("app/post/settings/SettingsPage.tsx");
    check("the opt-in, in the owner's words, in Privacy, off by default", LT.SIGHT_SETTING === "Let fractionals I'm connected with see where I can help. They never see who I know." && /t=\{SIGHT_SETTING\}/.test(st) && /sightShare: !me\.sightShare/.test(st) && /on=\{!!me\.sightShare\}/.test(st));
    const gm = read("app/post/ui3/GrowMap.tsx");
    check("the map: the three layers and the one line about the setting", /\{SIGHT_MAP_LINE\}/.test(gm) && /LAYER_WORDS\[l\]/.test(gm) && C.SIGHT_MAP_LINE.includes("in Settings") && C.SIGHT_MAP_LINE.split(" ").length <= 12 && LT.LAYER_WORDS[1] === "Through your contacts" && LT.LAYER_WORDS[2] === "Connected on Merlin" && LT.LAYER_WORDS[3] === "Their line of sight");
    const wl = read("app/post/company/sections/WarmLayers.tsx");
    check("Ask <First> for an intro opens a message the member edits; it sends only on Send", /data-ask-intro/.test(wl) && /data-ask-send/.test(wl) && /message\.connect/.test(wl) && !/useEffect\([^)]*message\.connect/.test(wl) && /data-ask-intro/.test(gm));
    check("the company page shows the layers on Ways in", /<WarmLayers i=\{i\} \/>/.test(read("app/post/company/CompanyPage.tsx")));
    const words = [gm, wl, read("app/post/ui3/GrowTile.tsx"), read("lib/growCore.ts"), read("lib/paths/layers.ts"), read("lib/paths/types.ts")].join("\n");
    // "We both" is the member's own invite note, in their voice (rel18). Merlin itself never says "we".
    check("no em dash, no tool words, no \"we\" in the new copy", !/—/.test(words) && !/["'`>][^"'`<]*\b(AI(?! GTM| go-to-market)|artificial intelligence)\b/.test(words) && !/["'`>]\s*We\b(?! both)|\bwe'll\b|\bwe're\b/.test(words));
  }

  /* ---------- 10. under the brand (app/post/ui3/skin.css) ---------- */
  console.log("\n10. Under the brand");
  {
    const skin = read("app/post/ui3/skin.css").replace(/\/\*[\s\S]*?\*\//g, "");
    const rules = skin.split("}").map((r) => r.split("{")).filter((x) => x.length === 2).map(([sel, body]) => ({ sel: sel.trim(), body }));
    const ruleFor = (re: RegExp) => rules.filter((r) => r.sel.includes('[data-skin="merlin"]') && re.test(r.sel));
    const gold = (b: string) => /var\(--wp-|var\(--m-gold/.test(b);
    // Every warm paths piece has a skinned rule, in the gold family (--wp-* / --m-gold*), never amethyst or cobalt.
    const pieces: [string, RegExp][] = [
      ["the map's layer 2 point", /\.gm-co\.l2\b/], ["the map's layer 1 point", /\.gm-co\.l1\b/], ["the map's layer 3 point", /\.gm-co\.l3\b/],
      ["the map's paths from you", /\.gm-e0\b/], ["the map's line-of-sight paths", /\.gm-e3\b/], ["New this week's ring", /\.gm-ring\b/],
      ["the legend and the lists' marks, layer 2", /\.gm-dot.*\.l2\b/], ["layer 1", /\.gm-dot.*\.l1\b/], ["layer 3", /\.gm-dot.*\.l3\b/],
      ["the counts by layer", /\.gm-stats \.gm-l3\b/], ["Ways in's badge, layer 2", /\.wl-badge\.l2\b/], ["layer 3", /\.wl-badge\.l3\b/], ["Ways in's dot", /\.wl-dot\b/],
    ];
    for (const [name, re] of pieces) {
      const rs = ruleFor(re);
      check(`brand: ${name} is drawn from the skin's tokens`, rs.length > 0 && rs.some((r) => gold(r.body) || /var\(--m-ink\)|var\(--m-panel\)/.test(r.body)) && rs.every((r) => !/--m-(amethyst|am-|cobalt|co-)/.test(r.body)), rs.map((r) => r.sel));
    }
    const warm = rules.filter((r) => /\.(gm-|wl-|gt-|gi-warm)/.test(r.sel) && r.sel.includes('[data-skin="merlin"]'));
    check("brand: no warm paths rule reaches for an amethyst or cobalt token", warm.length > 10 && warm.every((r) => !/--m-(amethyst|am-|cobalt|co-)/.test(r.body)));
    // The three layers differ by strength: solid, gold with an edge, dashed and hollow; New this week is the evergreen ring.
    const body = (re: RegExp) => ruleFor(re).map((r) => r.body).join(";");
    check("brand: Connected on Merlin is the solid deep gold, Their line of sight hollow and dashed", /fill:\s*var\(--wp-2\)/.test(body(/\.gm-co\.l2\b/)) && /stroke-dasharray/.test(body(/\.gm-co\.l3\b/)) && /fill:\s*var\(--m-panel\)/.test(body(/\.gm-co\.l3\b/)) && /dashed/.test(body(/\.wl-badge\.l3\b/)));
    const tok = (n: string) => (skin.match(new RegExp(`--wp-${n}:\\s*(#[0-9a-f]{6})`)) ?? [])[1];
    check("brand: the layer tokens are the brand's gold and gold ink, New this week the evergreen", tok("2") === "#7a540c" && tok("1") === "#f2b63a" && tok("new") === "#0b1d18", { l2: tok("2"), l1: tok("1"), n: tok("new") });
    check("brand: New this week is a ring on the map and a word in the lists, so never colour alone", /stroke:\s*var\(--wp-new\)/.test(body(/\.gm-ring\b/)) && />New</.test(read("app/post/ui3/GrowMap.tsx")));
    // The brand's amethyst and cobalt tokens, wherever an older rule still reads them, are gold and sage: no purple or blue.
    const hue = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx === mn) return 0; const d = mx - mn; const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return h * 60; };
    const head = skin.slice(0, skin.indexOf("}"));
    const am = [...head.matchAll(/--m-(amethyst|am-[a-z0-9]+|cobalt|co-[a-z0-9]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2], Math.round(hue(m[2]))] as const);
    check("brand: the amethyst and cobalt tokens under the brand are no purple or blue (gold and sage)", am.length >= 9 && am.every(([, , h]) => h < 190 || h > 340), am);
    check("brand: the brand's tokens outweigh the dark theme's (:root and a doubled class), and a sheet that is its own .ui3 box inside the app takes them too", /:root \.ui3\.ui3\[data-skin="merlin"\], :root \.ui3\[data-skin="merlin"\] \.ui3\.ui3 \{/.test(skin));
  }

  /* ---------- 11. rel21: one number in the sidebar ---------- */
  console.log("\n11. One number in the sidebar");
  {
    const shell = read("app/post/ui3/Shell.tsx");
    const counts = shell.slice(shell.indexOf("function useCounts()"), shell.indexOf("export function useUi3Groups"));
    check("the sidebar's Warm Paths reads the one layered number (the page's own map once it is read, else ways in), held until it is in", /warm: holdCount\(held\.warm, paths\.ready, mapN \?\? warmPathsTotal\(paths\.view\)\)/.test(counts) && !/warmTotal\(/.test(counts));
    check("ways in carries the layered count the map, Home's tile and the email read", /const warm = \(yield\* warmLayersSteps\(seed, s, m, nowMs\)\)\.counts;[\s\S]{0,1500}\n    warm,\n/.test(read("lib/paths/index.ts")));
  }

  /* ---------- 12. rel22: the Warm Paths page says the same number ---------- */
  console.log("\n12. The Warm Paths page says the same number");
  {
    const M = await import("../app/post/ui3/importModel");
    const src = { google: false, linkedin: 5, csv: null };
    const t = { paths: 42, known: 20, linked: 10, sight: 7, held: 5 };
    const line = M.warmSourceLine(src, { fit: 12, locked: 3, total: t }).line;
    check("the page's line leads with the layered total, not the fit-filtered count", line.startsWith("42 companies have a way in") && !/\b12\b/.test(line), line);
    check("the part still locked is said as part of that total", /5 of them wait until you open them\./.test(line), line);
    check("one company, one locked: singular words", /^1 company has a way in.* It waits until you open it\./.test(M.warmSourceLine(src, { fit: 0, total: { paths: 1, known: 0, linked: 0, sight: 0, held: 1 } }).line));
    check("no total yet: the old line stands", M.warmSourceLine(src, { fit: 12 }).line.startsWith("12 companies that fit you have a way in"));
    const page = read("app/post/ui3/Warm.tsx");
    // My Network is part of Warm Paths (owner, 2026-12-11): the network strip at the top says the number (Network.tsx NetStrip).
    const home = read("app/post/ui3/Network.tsx");
    check("the page's strip leads with GET /api/paths' layered count", /paths=\{pathsNow\.view\?\.warm\?\.paths \?\? map\.m\?\.counts\.paths \?\? 0\}/.test(home) && /<b data-n="paths">/.test(home));
    check("the page's count attribute is the layered number", /data-warm-count=\{paths\}/.test(home));
    check("with layered paths the page never shows the before-any-import list or a first-run picture", /const noPaths = !!map\.m && !map\.m\.counts\.paths;/.test(home) && /\{noPaths && past\}/.test(home) && /const emptyNode = noPaths \? empty\?\.\(/.test(home) && /empty=\{\(connect, google\) =>\s*lockedN \? null : \(/.test(page) && !/skinArt/.test(page) && (page.match(/wp-garden/g) ?? []).length === 1); // the first-run picture (Warm.tsx's empty) draws only through emptyNode, with no path
  }

  /* ---------- 13. fix3: every screen's count is the layered number, and what it counts is listed ---------- */
  console.log("\n13. The import's answer, My Network and Warm Paths' list agree with that number");
  {
    // The audit: a file with people at companies outside the ideal client said "warm way in at 4 companies", Warm Paths
    // listed none of them, and the open company where the member knew five people was nowhere. The count read its own
    // rows (only companies that fit), and a locked way in at any company.
    const UM = await import("../app/post/ui3/model");
    for (const who of ["mem_ann", "mem_fay"] as const) {
      const tok = `tok-${who}`;
      const view = await P.pathsView(tok);
      const A = view && "warm" in view ? view.warm! : null;
      const wv = (await W.warmView(tok)) as import("../lib/paths/types.ts").WarmView;
      const lay = await layersOf(who);
      const f = P.foundFor(await t.loadSeed(), await load(), await member(who), now());
      check(`${who}: the pages' count (the import's answer, My Network, Home) is the layered number`, !!A && A.paths > 0 && wv.warmCount?.companies === A.paths && UM.warmTotal(wv) === A.paths && UM.warmPathCount(wv, 99) === A.paths, { layered: A, count: wv.warmCount });
      check(`${who}: open and locked add up to it`, wv.warmCount!.open + wv.warmCount!.locked === wv.warmCount!.companies && wv.warmCount!.open >= 0, wv.warmCount);
      check(`${who}: the locked companies Warm Paths offers to open are the locked part of the count`, (wv.lockedAt ?? []).length === wv.warmCount!.locked && UM.lockedWarm(wv) === wv.warmCount!.locked, { at: wv.lockedAt, count: wv.warmCount });
      // Every company the count holds through someone the member knows, that they can see, is in the warm list by name.
      const listed = new Set(UM.warmList(wv).map((r) => r.id));
      const known = [...lay.cos].filter(([id, x]) => x.keys.length > 0 && f.me.visible(id)).map(([id]) => pub(id));
      // (A fractional in the member's own function at their current client is never a route, so such a company has no way in to list.)
      check(`${who}: each open company where they know someone is a row of Every way in, fit or not`, known.length === 0 || known.every((id) => wv.rows.some((r) => r.id === id && !r.locked)), { known, listed: [...listed] });
      check(`${who}: and the ones with a way in through that person are in Warm Paths' list`, wv.rows.filter((r) => known.includes(r.id) && UM.isWarm(r)).every((r) => listed.has(r.id)));
    }
    // Ann set no ideal client, so no company "fits". Her file gains someone who works at Dotmark (not a fractional there).
    const before = ((await W.warmView("tok-mem_ann")) as import("../lib/paths/types.ts").WarmView).warmCount!.companies;
    await T.mutate((s) => void (s as unknown as { paths: Record<string, { linkedin: { rows: unknown[] } }> }).paths.mem_ann.linkedin.rows.push(row("Eve Insider", "Dotmark Retail", "VP Operations")));
    const annWv = (await W.warmView("tok-mem_ann")) as import("../lib/paths/types.ts").WarmView;
    const annView = await P.pathsView("tok-mem_ann");
    const dotm = annWv.rows.find((r) => r.id === pub("c_dot"));
    check("someone she knows at an open company outside any ideal client: the company is a warm path she can act on, by name", !!dotm && !dotm.locked && dotm.name === "Dotmark Retail" && UM.isWarm(dotm) && /Eve Insider/.test(dotm.via ?? "") && UM.warmList(annWv).some((r) => r.id === pub("c_dot")), dotm);
    check("...and the one number moved with it, on every screen", annWv.warmCount!.companies === before + 1 && annView && "warm" in annView && annView.warm!.paths === before + 1, { before, now: annWv.warmCount });
    const fayWv = (await W.warmView("tok-mem_fay")) as import("../lib/paths/types.ts").WarmView;
    // Owner decision 2026-12-10: the companies her warm paths open are named; only Sightline (line of sight alone) waits locked.
    check("Fay (Free, nothing paid for): the companies her warm paths open are named, the one without a real path waits locked", fayWv.warmCount!.locked === 1 && fayWv.warmCount!.open === fayWv.warmCount!.companies - 1 && JSON.stringify(fayWv).includes("Patfield") && !JSON.stringify(fayWv).includes("Sightline"), { n: fayWv.warmCount, list: UM.warmList(fayWv).length });
    const ways = read("lib/paths/ways.ts");
    check("the count is worked out from the layers, never from the list's own rows", /const warmCount = warmCountOf\(layers, cx\.f\.me\.visible, cores\.length\);/.test(ways) && /coresSteps\(cx, L, layers\.cos\.keys\(\), true\)/.test(ways));
  }

  console.log("\n14. The map of every company: names, the list's rows and the plan line are never cut off or covered");
  {
    const N = await import("../app/post/network/mapNames");
    const K = await import("../lib/paths/rank");
    const NAMES = ["Alderbrook Labs", "Birchwell Software", "Coppervale Health", "Dunmere Freight", "Harborline Data", "Juniper Field", "Kestrel Bio", "Larkfield Energy", "Millbrook AI", "Norwood Dental", "Pinecrest Labs", "Mapleton Regional Logistics Partners"];
    const rnd = dice(7);
    // A mark is 32px wide on a field 540px high; a name's letters are at most 7.2px wide.
    const face = (m: { x: number; y: number }, w: number) => [(m.x / 100) * w - 16, N.FIELD_H * (1 - m.y / 100) - 16, (m.x / 100) * w + 16, N.FIELD_H * (1 - m.y / 100) + 16];
    const nameBox = (m: { x: number; y: number; name: string }, { side, dx }: { side: string; dx: number }, w: number) => {
      const [x, y, l] = [(m.x / 100) * w, N.FIELD_H * (1 - m.y / 100), m.name.length * 7.2 + 8];
      return side === "right" ? [x + 22, y - 9, x + 22 + l, y + 9] : side === "left" ? [x - 22 - l, y - 9, x - 22, y + 9] : side === "under" ? [x + dx - l / 2, y + 20, x + dx + l / 2, y + 38] : [x + dx - l / 2, y - 38, x + dx + l / 2, y - 20];
    };
    const over = (a: number[], b: number[]) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0;
    const bad: string[] = [];
    let maps = 0;
    let shown = 0;
    const clear = { few: 0, full: 0 };
    for (const w of [420, 660, 1100])
      for (const n of [1, 2, 6, 13, 24])
        for (let k = 0; k < 12; k++) {
          const marks = K.spreadBox(Array.from({ length: n }, (_, i) => ({ id: `m${i}`, name: NAMES[(i + k) % NAMES.length], x: 8 + rnd() * 86, y: 19 + rnd() * 62, box: [3, 95, 19, 81] as [number, number, number, number] })), 7.5);
          const picked = marks[Math.floor(rnd() * n)].id;
          const got = N.mapNames(marks, picked, w);
          maps++;
          shown += got.size;
          if (!got.has(picked)) bad.push(`${n} at ${w}: the picked one has no name`);
          if (got.size > N.NAMED) bad.push(`${n} at ${w}: ${got.size} names`);
          for (const [id, spot] of got) {
            const m = marks.find((x) => x.id === id)!;
            const b = nameBox(m, spot, w);
            const covers = marks.filter((x) => x.id !== id && over(b, face(x, w))).length;
            if (b[0] < 0 || b[2] > w || b[1] < 0 || b[3] > N.FIELD_H) bad.push(`${n} at ${w}: ${m.name} ${spot.side} leaves the map`);
            if (id === picked) clear[n === 24 ? "full" : "few"] += covers || w < 660 ? 0 : 1;
            else if (covers) bad.push(`${n} at ${w}: ${m.name} ${spot.side}`);
          }
        }
    check(`${maps} made-up maps, 1 to 24 companies on three widths: the picked company is always named, no other name covers a company, and none leaves the map`, maps === 180 && bad.length === 0, bad.slice(0, 6));
    // The picked company always shows its name. With 24 on the map there may be no free side left: it takes the one covering the least.
    check(`on a computer the picked company's name covers nobody, with up to 13 on the map (${clear.few} of 96 maps)`, clear.few === 96, clear.few);
    check(`...and with 24 on it, nobody on most maps (${clear.full} of 24)`, clear.full >= 20, clear.full);
    check(`names still show (${(shown / maps).toFixed(1)} a map)`, shown / maps > 3, shown);
    // The best company often stands at the right edge, with others just left of it: its name goes under, leaning in.
    const edge = N.mapNames([{ id: "a", name: "Dunmere Freight", x: 93, y: 62.7 }, { id: "b", x: 81.1, y: 67.3 }, { id: "c", x: 77.3, y: 60.8 }, { id: "d", x: 71.3, y: 65.5 }], "a", 624).get("a")!;
    check("a picked company at the map's right edge has its whole name on the map", edge.side === "under" && edge.dx < 0, edge);
    const warm = { at: 90, words: "Warm intro" };
    check(
      "a word along the bottom gives way to the picked company's own only where they would touch",
      N.givesWay(73, "Good path to Warm intro", warm, 624) && !N.givesWay(29, "Long shot", warm, 624) && !N.givesWay(73, "Good path", warm, 1100) && N.givesWay(6.5, "No route", { at: 10, words: "No way in yet" }, 624) && !N.givesWay(73, "Good path to Warm intro", null, 624),
    );
    const page = read("app/post/network/WarmPaths.tsx");
    const css = read("app/post/network/warm.css");
    check("the name on the map is the name alone: the way in is on the line below and in the list", /<span className=\{cx\("wp-mlab", named\.get\(r\.id\)!\.side, on && "on"\)\} style=\{[^>]*\} aria-hidden>\s*\{nameOf\(r\)\}\s*<\/span>/.test(page));
    check("a long company name in the list gives way, never the way in beside it", /\.wp-est \{\s*flex: none;/.test(css));
    check("the plan line wraps on a phone", /@media \(max-width: 760px\) \{[\s\S]*\.wp-plan-bar \{\s*border-radius: 12px;\s*white-space: normal;/.test(css));
  }

  console.log(`\n${passed} passed, ${failed} failed`);
}

main()
  .catch((e) => {
    console.error(e);
    failed++;
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    process.exit(failed ? 1 : 0);
  });
