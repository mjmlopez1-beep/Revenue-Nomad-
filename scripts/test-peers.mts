/**
 * Checks of Peers (lib/peers.ts, lib/peersCore.ts, lib/mcp/peers.ts, the Peers page's place in the
 * app): no server. lib/table.ts runs in process on a made-up seed and seed key in a temporary data
 * dir, with email on and its endpoint, and every other fetch, replaced: nothing leaves the machine.
 * Every person and company is made up.
 *
 *   npx tsx scripts/test-peers.mts      exits 1 on any failure
 *
 * Covered:
 *  - the sections, per member and private: Fractionals you already know (the member's own LinkedIn,
 *    by email and by name at a company, and their conversations; a seat holder not on Merlin named
 *    by the member's own contact only), Peers who serve your kind of clients (complementary
 *    functions, their Crystal Ball first, never someone out of the directory or never signed in),
 *    thread states; another member's view never carries the first member's contacts; no email
 *    addresses; Remove my name takes a seat holder out;
 *  - pass a lead: the company and its open role's posting open free for the peer alone (no credit
 *    history, another member still locked), the line, the conversation, Home, taking it into the
 *    pipeline, the passer's 5 credits once, a passer who can't see the company, duplicates, the 10 a
 *    day, a mute from before (new ones refused), a win credited to the passer in outcomeStats (leads passed, taken, won);
 *  - team up: the invite (the company unnamed for a peer who can't see it), the shared thread,
 *    both pipeline entries "Teamed with", the shared draft, leaving;
 *  - circles: the offer, joining up to 8, the thread and its unread count on Home, the shared view
 *    of the member's own Crystal Ball (locked names unnamed, nobody's contacts), admin counts only;
 *  - email: the lead and team-up emails to the fake endpoint, signed-in links, the Notifications switch;
 *  - the connector: list_peers never names a LinkedIn contact, pass_lead asks first, leads_passed_to_me;
 *  - Target: a lead taken lands there (no follow-up due), the member's note moves it to Sent by
 *    itself, a company with an open deal keeps its stage, the connector's my_pipeline and
 *    leads_passed_to_me say it, the passer never sees it, and the one-time move of stored leads;
 *  - the export without what members wrote; ?p=fractionals opens Peers' Every fractional.
 */
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-peers-"));
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const TEST_KEY = Buffer.alloc(32, 7).toString("base64");

const co = (id: string, name: string, industry: string, employees: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry, employees, revenue: "$5M–$20M", hq: "Denver, CO" } });
const companies = [
  co("c_acme", "Acme Robotics", "SaaS", "51–200"),
  co("c_birch", "Birchway Health", "SaaS", "51–200"),
  co("c_cedar", "Cedarline Pay", "Fintech", "51–200"),
  co("c_dune", "Dune Robotics", "SaaS", "11–50"),
  co("c_elm", "Elmstone Data", "SaaS", "51–200"),
];
const seat = (id: string, companyId: string, operator: string | null, role: string, fn: string, start: string, status: string, extra: Record<string, unknown> = {}) => ({
  id,
  companyId,
  verified: false,
  fields: { source: extra.source ?? "Member success story", ...(operator ? { operator } : {}), role, function: fn, type: "Fractional", start, status, ...(status === "Active" ? { end: "Ongoing" } : status === "Ended" ? { end: "2025" } : {}), ...((extra.fields as object) ?? {}) },
  ...(extra.pub ? { holderFrom: "public profile" } : {}),
});
const engagements = [
  // Acme's open Sales role, with a posting and a posted rate.
  seat("e_acme_role", "c_acme", null, "Fractional VP Sales", "Sales", "2026-10", "Open role", { source: "Demand scan", fields: { posting: "https://jobs.example/acme-vp-sales", rate: "$9k/mo" } }),
  seat("e_cara_birch", "c_birch", "Cara Diaz", "Fractional CMO", "Marketing", "2025-06", "Active"),
  seat("e_finn_cedar", "c_cedar", "Finn Holt", "Fractional CFO", "Finance", "2023-02", "Ended"),
  seat("e_theo_elm", "c_elm", "Theo Park", "Fractional VP Sales", "Sales", "2025-01", "Active"),
  // Not on Merlin: Lena held a CMO seat at Dune (from public profiles).
  seat("e_lena_dune", "c_dune", "Lena Marsh", "Fractional CMO", "Marketing", "2024-03", "Active", { source: "Seat scan", pub: true }),
];
const M = (id: string, name: string, title: string) => ({ id, name, email: `${id}@example.com`, title, token: `tok-${id}` });
const members = [
  M("mem_ana", "Ana Ruiz", "Fractional VP Sales"),
  M("mem_theo", "Theo Park", "Fractional VP Sales"),
  M("mem_cara", "Cara Diaz", "Fractional CMO"),
  M("mem_finn", "Finn Holt", "Fractional CFO"),
  M("mem_rae", "Rae Quinn", "Fractional Head of RevOps"),
  M("mem_gus", "Gus Lee", "Fractional VP Customer Success"),
  M("mem_ivy", "Ivy Moss", "Fractional Head of Product Marketing"),
  M("mem_hal", "Hal Ortiz", "Fractional COO"),
  M("mem_kai", "Kai Brandt", "Fractional CRO"),
  M("mem_ota", "Ota Vance", "Fractional Head of RevOps"),
  M("mem_ned", "Ned Never", "Fractional CMO"),
  M("mem_admin", "Ada Admin", "Admin"),
];
members[members.length - 1].email = "admin-peers@example.com";
const seed = { builtAt: ago(30 * DAY), members, companies, engagements, contacts: [] };
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

const ICP = { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: ["United States"] };
const P = (fn: string, title: string, extra: Record<string, unknown> = {}) => ({ onboarded: true, function: fn, title, fractionals: true, icp: ICP, ...extra });
const signedIn = members.map((m) => m.id).filter((id) => id !== "mem_ned");
const today = new Date(t0).toISOString().slice(0, 10);
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [{ memberId: "mem_ana", delta: -2, reason: "unlock", ref: "c_acme.identity", at: ago(2 * DAY) }],
    values: {},
    unlocks: { "c_acme.identity": ["mem_ana"], "e_acme_role.posting": ["mem_ana"], "e_acme_role.rate": ["mem_ana"] },
    seen: Object.fromEntries(signedIn.map((id) => [id, ago(HOUR)])),
    profiles: {
      mem_ana: P("Sales", "Fractional VP Sales"),
      mem_theo: P("Sales", "Fractional VP Sales"),
      mem_cara: P("Marketing", "Fractional CMO"),
      mem_finn: P("Finance", "Fractional CFO"),
      mem_rae: P("RevOps", "Fractional Head of RevOps", { fractionals: false }),
      mem_gus: P("Customer Success", "Fractional VP Customer Success"),
      mem_ivy: P("Product Marketing", "Fractional Head of Product Marketing"),
      mem_hal: P("Operations", "Fractional COO"),
      mem_kai: P("Sales", "Fractional CRO"),
      mem_ota: P("RevOps", "Fractional Head of RevOps"),
      mem_admin: { onboarded: true },
    },
    members: [],
    // Ana's Crystal Ball today: Acme and Birchway (companies only).
    radar: {
      lastRunAt: null,
      lastRunDay: null,
      members: { mem_ana: { sent: {}, days: { [today]: ["c_acme", "c_birch"].map((c) => ({ k: `t:mem_ana:${c}`, c, kind: "adjacent", l: "Hired a fractional CMO", b: "High", w: "Fractional CMO hired" })) } } },
      stats: { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 },
    },
    // Ana's own LinkedIn: Theo by his email, Lena by her name at Dune. Cara's own: Finn.
    paths: {
      mem_ana: { linkedin: { at: ago(DAY), skipped: 0, rows: [{ f: "Theo", l: "Park", e: "mem_theo@example.com", c: "Elmstone Data" }, { f: "Lena", l: "Marsh", c: "Dune Robotics", p: "Fractional CMO" }] } },
      mem_cara: { linkedin: { at: ago(DAY), skipped: 0, rows: [{ f: "Finn", l: "Holt", e: "mem_finn@example.com" }] } },
    },
    // Ana and Finn already talk: Ana wrote, Finn replied.
    conversations: [
      {
        id: "cv_anafinn",
        a: "mem_ana",
        b: "mem_finn",
        about: { companyId: "", engagementId: "" },
        kind: "partners",
        messages: [
          { id: "m1", by: "mem_ana", at: ago(3 * DAY), text: "Hi Finn, good to meet you." },
          { id: "m2", by: "mem_finn", at: ago(2 * DAY), text: "Likewise, Ana." },
        ],
        readAt: { a: ago(DAY), b: ago(2 * DAY) },
        status: "open",
        createdAt: ago(3 * DAY),
      },
    ],
    // Eight passes Ana made in the last hour (declined), so the daily limit is two away.
    peers: {
      passes: Array.from({ length: 8 }, (_, n) => ({ id: `lp_old${n}`, by: "mem_ana", to: "mem_kai", companyId: "c_birch", from: "record", note: "", at: ago(HOUR), status: "declined", answeredAt: ago(HOUR) })),
      teams: [],
      circles: [],
      mutes: {},
      seen: {},
    },
  }),
);

const mails: { to: string; subject: string; text: string; html: string }[] = [];
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-peers@example.com",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RESEND_API_KEY: "re_test_peers",
  RN_EMAIL_FROM: "Merlin <merlin@example.com>",
  RN_EMAIL_API_URL: "https://mail.example.test/emails",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_FREE_COMPANY", "RN_GOOGLE", "RN_BILLING"]) delete process.env[k];
globalThis.fetch = (async (url: unknown, init?: { body?: unknown }) => {
  if (String(url) === "https://mail.example.test/emails") {
    const b = JSON.parse(String(init?.body ?? "{}"));
    mails.push({ to: b.to?.[0], subject: b.subject, text: b.text, html: b.html });
    return new Response("{}", { status: 200 });
  }
  return new Response("{}", { status: 200 });
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};
const settle = () => new Promise((r) => setTimeout(r, 60));

async function main() {
  const t = await import("../lib/table");
  const peers = await import("../lib/peers");
  const core = await import("../lib/peersCore");
  const P = await import("../lib/pipeline");
  const pa = await import("../lib/pipelineActions");
  const mcp = await import("../lib/mcp/peers");
  const nav = await import("../app/post/navModel");
  const place = await import("../app/post/place");
  const pub = t.tableInternals.pubId;
  const tok = (id: string) => `tok-${id}`;
  const act = (id: string, a: Record<string, unknown>) => t.perform(tok(id), a as never, "https://post.example.com");
  const refused = async (id: string, a: Record<string, unknown>) => {
    try {
      await act(id, a);
      return null;
    } catch (e) {
      return e instanceof t.ActionError ? e.message : `threw ${String(e)}`;
    }
  };
  const view = async (id: string) => (await peers.peersView(tok(id)))!;
  const hiddenFor = async (id: string, companyId: string) => (await t.viewPatch(tok(id), [pub(companyId)]))?.companies?.find((c) => c.id === pub(companyId))?.hidden;
  const bal = async (id: string) => t.balance(await t.loadState(), id);
  const ACME = pub("c_acme");
  const ROLE = pub("e_acme_role");

  /* ---------- pure ---------- */
  console.log("\nThe rules");
  // The invite search narrows as the second word is typed: every word starts a DIFFERENT word of the name, any order.
  {
    const ok = (n: string, q: string, e?: string) => core.nameTokensScore(n, q, e) > 0;
    check("'eric c' finds Eric Chen and Eric Cho, never Eric Ahn or Eric Baker", ok("Eric Chen", "eric c") && ok("Eric Cho", "eric c") && !ok("Eric Ahn", "eric c") && !ok("Eric Baker", "eric c"));
    check("a second word narrows further: 'eric ch' keeps Chen and Cho, 'eric che' only Chen", ok("Eric Cho", "eric ch") && !ok("Eric Cho", "eric che") && ok("Eric Chen", "eric che"));
    check("either order: 'chen e' finds Eric Chen, and 'c eric' finds Eric Chen", ok("Eric Chen", "chen e") && ok("Eric Chen", "c eric"));
    check("each typed word takes a different name word: 'e e' is not Eric alone", !ok("Eric Ahn", "e e") && ok("Eric Edwards", "e e"));
    check("the name's own order scores above another order, the whole name above its start", core.nameTokensScore("Eric Chen", "eric c") > core.nameTokensScore("Eric Chen", "c eric") && core.nameTokensScore("Eric Chen", "eric chen") > core.nameTokensScore("Eric Chen", "eric c"));
    check("accents, case and extra spaces don't matter", ok("Éric  Chen", "  ERIC   c "));
    check("an address's start counts as one more word, where the caller may match addresses", ok("Eric Chen", "eric ec", "ecohen") && !ok("Eric Chen", "eric ec", "pat") && core.nameTokensScore("Pat Smith", "psm", "psmith") > 0);
    check("one word works as it always did: start of a word, inside a name, nothing", core.nameTokensScore("Eric Chen", "chen") === 4 && core.nameTokensScore("Eric Chen", "ric") === 2 && core.nameTokensScore("Eric Chen", "zebra") === 0);
    check("the invite search (peers.nameScore) is the same matcher", peers.nameScore("Eric Ahn", "eric c") === 0 && peers.nameScore("Eric Chen", "eric c") > 0);
    check("the invite sheet narrows what it shows by the same matcher while the next answer loads", /nameTokensOk\(p\.name, t\)/.test(readFileSync(new URL("../app/post/ui3/work/community/InviteSheet.tsx", import.meta.url), "utf8")));
  }
  check("a VP Sales and a CMO complement each other, two VPs Sales don't", core.complements("Sales", "Marketing") && core.complements("Marketing", "Sales") && !core.complements("Sales", "Sales"));
  check("the lead line", core.leadLine({ from: "Ana Ruiz", company: "Acme", role: "Sales", rate: "$9k/mo" }) === "Ana referred Acme to you: open Sales role, posted $9k/mo");
  check("a circle never takes a ninth", core.circleFit({ size: 8, fns: [], shape: ICP }, { fn: "Sales", shape: ICP }) === null && core.circleFit({ size: 3, fns: ["Sales", "Sales"], shape: ICP }, { fn: "Sales", shape: ICP }) === null);
  check("the month's prompt", core.promptFor("2026-11").length > 10 && core.promptFor("2026-11") !== core.promptFor("2026-12"));
  check("thread words", core.threadWords("you", ago(2 * DAY), t0) === "You wrote 2 days ago" && core.threadWords("replied", ago(DAY), t0) === "Replied");

  /* ---------- the sections ---------- */
  console.log("\nThe sections, per member and private");
  {
    const v = await view("mem_ana");
    const know = (n: string) => v.know.find((r) => r.name.startsWith(n));
    const serve = (n: string) => v.serve.find((r) => r.name.startsWith(n));
    check("Fractionals you already know: Theo from Ana's own LinkedIn (by email)", !!know("Theo")?.known?.from.includes("linkedin") && know("Theo")!.onMerlin, v.know);
    check("Lena, not on Merlin: named by Ana's own contact, and marked not on Merlin", know("Lena Marsh")?.onMerlin === false && know("Lena Marsh")?.known?.from.includes("linkedin"), v.know);
    check("Finn from their conversation, the thread state Replied", know("Finn")?.known?.from.includes("messages") && know("Finn")?.thread?.state === "replied", know("Finn"));
    check("Peers who serve your kind of clients: Cara (Marketing) first, serving a Crystal Ball company", v.serve[0]?.name.startsWith("Cara") && serve("Cara")?.why === "Serves 1 company in your Crystal Ball", v.serve.map((r) => [r.name, r.why]));
    check("Cara's current seat is what she's working on, its company unnamed while locked for Ana", serve("Cara")?.working[0]?.name === null && serve("Cara")?.working[0]?.kind === "SaaS company of 51–200 people", serve("Cara")?.working);
    check("no one in the same function (Kai), nobody out of the directory (Rae), nobody who never signed in (Ned)", !serve("Kai") && !serve("Rae") && !serve("Ned") && !know("Rae") && !know("Ned"));
    check("someone in Already know isn't listed twice", !serve("Theo") && !serve("Finn"));
    {
      // Hide my name on my seats takes a member out of Peers as it takes them out of the directory (the earlier gap: Peers read only the switch).
      await act("mem_cara", { type: "settings", nameHidden: true });
      const h = await view("mem_ana");
      const ctxH = { member: (await t.memberForToken(tok("mem_ana")))!, origin: "https://post.example.com" };
      const picksH = (await peers.peerPicks(tok("mem_ana"), pub("c_acme"), null, false))!;
      check("Hide my name: Cara is out of Peers for Ana, in every part", !h.serve.some((r) => r.name.startsWith("Cara")) && !h.know.some((r) => r.name.startsWith("Cara")) && !picksH.picks.some((p) => p.first === "Cara") && !JSON.stringify(await mcp.listPeers(ctxH)).includes("Cara"), h.serve.map((r) => r.name));
      const fr = await import("../lib/fractionals");
      const dirA = (await fr.fractionalsView(tok("mem_ana")))!;
      check("and out of the directory entirely: no row, never named", !JSON.stringify(dirA).includes("Cara Diaz") && !dirA.records.some((r) => r.memberId === pub("mem_cara") || r.id.startsWith("h_")));
      await act("mem_cara", { type: "settings", nameHidden: false, tapped: true });
      check("off again: Cara is back", (await view("mem_ana")).serve.some((r) => r.name.startsWith("Cara")));
    }
    check("no email address anywhere in the view", !JSON.stringify(v).includes("@example.com"));
    const theo = await view("mem_theo");
    const cara = await view("mem_cara");
    check("Theo's view carries none of Ana's contacts", !JSON.stringify(theo).includes("Lena") && !theo.know.length, theo.know);
    check("Cara's own LinkedIn finds Finn for her alone", cara.know.some((r) => r.name.startsWith("Finn")) && !cara.know.some((r) => r.name.includes("Lena")) && !JSON.stringify(cara).includes("Lena"));
    check("sources are the member's own", v.sources.linkedin && !theo.sources.linkedin);
    const ctx = { member: (await t.memberForToken(tok("mem_ana")))!, origin: "https://post.example.com" };
    const list = JSON.stringify(await mcp.listPeers(ctx));
    check("the connector never names someone Ana knows only from her LinkedIn: counted, not named", !list.includes("Theo") && !list.includes("Lena") && list.includes("Finn") && /2 more fractionals the member knows/.test(list), list);
  }

  /* ---------- names: the Fractionals directory's rule ---------- */
  console.log("\nNames, as the Fractionals directory gives them");
  {
    const FR = await import("../lib/fractionals");
    const dirNameFor = async (viewer: string, of: string) => {
      const me = (await t.memberForToken(tok(viewer)))!;
      return FR.fractionalRecords(await t.loadSeed(), await t.loadState(), me).find((r) => r.memberId === pub(of))?.name ?? null;
    };
    // Cara hasn't chosen yet: Peers names her as the directory does for Ana.
    const caraWas = (await t.loadState()).profiles.mem_cara;
    const unlocksWas = (await t.loadState()).unlocks["c_birch.identity"];
    await t.tableInternals.mutate((st) => void (st.profiles.mem_cara = { ...st.profiles.mem_cara, fractionals: undefined }));
    const caraIn = async () => (await view("mem_ana")).serve.find((r) => r.name.startsWith("Cara"))?.name ?? null;
    const short = await caraIn();
    check("a member who hasn't chosen, her seat's company locked for Ana: first name and last initial, as the directory", short === "Cara D." && (await dirNameFor("mem_ana", "mem_cara")) === "Cara D.", [short, await dirNameFor("mem_ana", "mem_cara")]);
    // Ana sees Birchway now: seeing the company never overrides Cara's own choice (lib/memberName.ts): still her first name and last initial, in Peers as in the directory.
    await t.tableInternals.mutate((st) => void (st.unlocks["c_birch.identity"] = ["mem_ana"]));
    const full = await caraIn();
    check("once Ana sees her seat's company: still first name and last initial until Cara chooses, in Peers as in the directory", full === "Cara D." && (await dirNameFor("mem_ana", "mem_cara")) === "Cara D.", [full, await dirNameFor("mem_ana", "mem_cara")]);
    check("a member with no seats who hasn't chosen: first name and last initial", (await (async () => {
      await t.tableInternals.mutate((st) => void (st.profiles.mem_gus = { ...st.profiles.mem_gus, fractionals: undefined }));
      const g = [...(await view("mem_ana")).serve, ...(await view("mem_ana")).know].find((r) => r.name.startsWith("Gus"));
      return !g || g.name === "Gus L.";
    })()));
    await t.tableInternals.mutate((st) => {
      st.profiles.mem_cara = caraWas;
      st.profiles.mem_gus = { ...st.profiles.mem_gus, fractionals: true };
      if (unlocksWas) st.unlocks["c_birch.identity"] = unlocksWas;
      else delete st.unlocks["c_birch.identity"];
    });
  }

  /* ---------- pass a lead ---------- */
  console.log("\nRefer it to a fractional (peer.pass)");
  {
    check("Acme is locked for Theo and Cara before", (await hiddenFor("mem_theo", "c_acme")) === true && (await hiddenFor("mem_cara", "c_acme")) === true);
    const picks = (await peers.peerPicks(tok("mem_ana"), ACME, ROLE))!;
    check("the best fits for the open Sales role: Sales peers first", picks.needs === "Sales" && picks.picks[0]?.best && ["Theo", "Kai"].includes(picks.picks[0].first) && picks.role?.rate === "$9k/mo", picks);
    check("nobody out of the directory in the picks, and no admin", !picks.picks.some((p) => p.first === "Rae" || p.first === "Ned" || p.first === "Ada"));
    const theoLedger = (await t.loadState()).ledger.filter((l) => l.memberId === "mem_theo").length;
    const anaBefore = await bal("mem_ana");
    mails.length = 0;
    const r = await act("mem_ana", { type: "peer.pass", companyId: ACME, memberId: pub("mem_theo"), roleId: ROLE, note: "They want someone who has built a team from scratch.", from: "role" });
    check("referred, with the words", /^Referred to Theo\. It opens free for them/.test(r.message), r.message);
    check("Acme opens for Theo, free: nothing on his credit history", (await hiddenFor("mem_theo", "c_acme")) === false && (await t.loadState()).ledger.filter((l) => l.memberId === "mem_theo").length === theoLedger);
    const theoCo = (await t.viewPatch(tok("mem_theo"), [ACME]))!.companies!.find((c) => c.id === ACME)!;
    const roleRec = theoCo.engagements.find((e) => e.id === ROLE)!;
    check("its open role's posting and posted rate open with it", roleRec.cells.posting?.s === "value" && roleRec.cells.rate?.s === "value", roleRec.cells);
    check("Cara's Acme stays locked", (await hiddenFor("mem_cara", "c_acme")) === true);
    const theo = await view("mem_theo");
    const lead = theo.inbox[0];
    check("Theo's lead line", lead?.line === "Ana referred Acme Robotics to you: open Sales role, posted $9k/mo" && lead.status === "new" && lead.fresh === true, lead);
    const conv = (await t.loadState()).conversations!.find((c) => c.id === lead.conversationId)!;
    check("it is in their Messages, with Ana's note", conv && conv.messages.at(-1)!.by === "mem_ana" && conv.messages.at(-1)!.text.includes("Referring Acme Robotics to you: open Sales role") && conv.messages.at(-1)!.text.includes("built a team"));
    const home = (await peers.peersHome(tok("mem_theo")))!;
    check("on Theo's Home: From your peers", home.leads[0]?.id === lead.id && home.leads[0].side === "to-you");
    await settle();
    const m = mails.find((x) => x.to === "mem_theo@example.com");
    check("the lead email: the line as the subject, a signed-in link, no address", m?.subject === "Ana referred Acme Robotics to you: open Sales role, posted $9k/mo" && /\/api\/go\?/.test(m.text) && !m.text.includes("mem_ana@example.com"), m);
    check("Ana's credits unchanged until Theo takes it", (await bal("mem_ana")) === anaBefore);
    check("passing it again to Theo is refused", /already/.test((await refused("mem_ana", { type: "peer.pass", companyId: ACME, memberId: pub("mem_theo") })) ?? ""));
    const take = await act("mem_theo", { type: "peer.answer", id: lead.id, take: true });
    check("Theo takes it: into his pipeline", /^In your pipeline\. Ana earns 5 credits/.test(take.message), take.message);
    check("Ana earns 5 credits", (await bal("mem_ana")) === anaBefore + 5);
    const pv = await pa.pipelineViewOf(await t.loadSeed(), await t.loadState(), (await t.memberForToken(tok("mem_theo")))!);
    const entry = pv.entries.find((e) => e.company === ACME);
    check("his entry says who passed it", entry?.lead?.by === "Ana Ruiz" && entry.source === "peer" && entry.merlinDefault, entry);
    check("it lands at Target: the first stage, nothing out yet, no follow-up due, Write your note", entry?.stage === "reach" && P.STAGE_WORDS.reach === "Target" && P.LINE[0] === "reach" && !entry.dates.sent && entry.due === null && entry.next === "Write your note" && pv.counts.reach === 1 && !pv.due.some((f) => f.id === entry.id), entry);
    const tools = await import("../lib/mcp/tools");
    const theoCtx = { member: (await t.memberForToken(tok("mem_theo")))!, origin: "https://post.example.com" };
    const myPipe = await tools.myPipeline(theoCtx);
    const pe = (myPipe.entries as { company_id: string; stage: string; passed_by_peer?: string }[]).find((x) => x.company_id === ACME);
    check("my_pipeline: Target, passed by Ana, and the count", pe?.stage === "Target" && pe.passed_by_peer === "Ana" && (myPipe.counts as Record<string, number>)["Target"] === 1 && /Target/.test(String(myPipe.how_to_use)), pe);
    const theoLeads = await mcp.leadsPassedToMe(theoCtx);
    check("leads_passed_to_me: the lead's stage in his pipeline", (theoLeads.passed_to_you as { lead_id: string; pipeline_stage?: string }[]).find((x) => x.lead_id === lead.id)?.pipeline_stage === "Target", theoLeads.passed_to_you);
    check("update_pipeline takes Lost or Not now on it like any deal, never a stage", /action is one of move \(with stage\)/.test((await tools.updatePipeline(theoCtx, { entry_id: entry!.id, action: "sent" }).then(() => "", (e: Error) => e.message))));
    // His note goes out: Merlin moves it to Sent by itself, as a new deal lands there.
    await pa.performPipeline(tok("mem_theo"), { type: "pipeline.sent", companyId: ACME, channel: "email" } as never);
    const pv2 = await pa.pipelineViewOf(await t.loadSeed(), await t.loadState(), (await t.memberForToken(tok("mem_theo")))!);
    const sentNow = pv2.entries.find((e) => e.id === entry!.id);
    check("his note goes out: Sent by itself, from his note, with a follow-up due, the Target date kept", sentNow?.stage === "sent" && sentNow.via.sent === "note" && !!sentNow.due && !!sentNow.dates.reach && !!sentNow.dates.sent && sentNow.channel === "email" && pv2.counts.reach === 0, sentNow);
    check("  one entry still, the lead on it", pv2.entries.filter((e) => e.company === ACME).length === 1 && sentNow?.lead?.by === "Ana Ruiz");
    check("  leads_passed_to_me says Sent now", (await mcp.leadsPassedToMe(theoCtx)).passed_to_you && ((await mcp.leadsPassedToMe(theoCtx)).passed_to_you as { lead_id: string; pipeline_stage?: string }[]).find((x) => x.lead_id === lead.id)?.pipeline_stage === "Sent");
    check("Ana sees it taken, with her credits", (await view("mem_ana")).sent.find((l) => l.id === lead.id)?.credited === 5);
    check("never where Theo's deal stands, his notes or who he wrote to", !JSON.stringify((await view("mem_ana")).sent).match(/\"stage\"|Sent|notes/));
    check("Ana's ledger line", (await t.buildView(tok("mem_ana"))).me!.ledger?.some((l) => l.reason === "A peer took the company you referred" && l.delta === 5) ?? true);
    // A win at Acme is credited to the passer.
    await pa.recordPipelineEvent("mem_theo", ACME, "signed");
    const stats = P.outcomeStats(await t.loadState());
    check("outcomeStats: leads passed, taken, won", stats.leads.taken === 1 && stats.leads.won === 1 && stats.leads.passed === 9, stats.leads);
    check("Ana sees the win", (await view("mem_ana")).sent.find((l) => l.id === lead.id)?.won === true);
    // A company locked to Ana goes too (PMF F4, owner): described to her, never named, and the tenth of the day.
    const lockedGo = await act("mem_ana", { type: "peer.pass", companyId: pub("c_cedar"), memberId: pub("mem_kai") });
    check("a company the passer can't see goes, described to her", /^Referred to Kai\.$/.test(lockedGo.message) && lockedGo.peers?.passesLeft === 0 && !/Cedar/.test(JSON.stringify(lockedGo.peers?.referred ?? [])), lockedGo.message);
    check("the eleventh is refused", /You can refer 10 leads a day/.test((await refused("mem_ana", { type: "peer.pass", companyId: ACME, memberId: pub("mem_gus") })) ?? ""));
    // Mute was removed (owner, Dec 22, 2026): a new one is refused, one from before keeps working until it is lifted.
    check("a new mute is refused, whatever `on` says", (await Promise.all([true, undefined, "false", 1].map((on) => refused("mem_kai", { type: "peer.mute", memberId: pub("mem_ana"), on })))).every((r) => /Mute isn't on Merlin anymore/.test(r ?? "")) && !(await t.loadState()).peers!.mutes.mem_kai?.length);
    await t.tableInternals.mutate((st) => void (st.peers!.mutes.mem_kai = ["mem_ana"]));
    check("one from before still stops a lead and a team-up", /not taking/i.test((await refused("mem_ana", { type: "peer.pass", companyId: ACME, memberId: pub("mem_kai") })) ?? "") && /not taking team-ups/.test((await refused("mem_ana", { type: "peer.team", companyId: ACME, memberId: pub("mem_kai") })) ?? ""));
    const kaiPicks = (await peers.peerPicks(tok("mem_ana"), ACME, null))!;
    check("a peer who muted you isn't in your picks", !kaiPicks.picks.some((p) => p.first === "Kai"));
    // A second accept by the same peer at the same company never pays twice.
    const kaiLead = (await view("mem_kai")).inbox.find((l) => l.status === "new")!;
    const before = await bal("mem_ana");
    await act("mem_kai", { type: "peer.answer", id: kaiLead.id, take: false });
    check("declining pays nothing", (await bal("mem_ana")) === before);
  }

  /* ---------- team up ---------- */
  console.log("\nTeam up");
  let teamId = "";
  {
    mails.length = 0;
    const r = await act("mem_ana", { type: "peer.team", companyId: ACME, memberId: pub("mem_cara") });
    check("asked", /^You asked Cara to team up/.test(r.message), r.message);
    const cara = await view("mem_cara");
    const t1 = cara.teams[0];
    teamId = t1.id;
    check("Cara sees the ask, the company unnamed (locked for her)", t1?.status === "invited" && t1.name === null && !t1.invited, t1);
    const conv = (await t.loadState()).conversations!.find((c) => c.id === t1.conversationId)!;
    check("the shared thread is a team conversation, and never names Acme to Cara", conv.kind === "team" && conv.teamId === t1.id && !conv.messages[0].text.includes("Acme"), conv.messages[0]);
    await settle();
    const m = mails.find((x) => x.to === "mem_cara@example.com");
    check("the team-up email never names Acme to her", !!m && /^Ana wants to team up on a SaaS/.test(m.subject) && !m.text.includes("Acme"), m?.subject);
    check("on Cara's Home", (await peers.peersHome(tok("mem_cara")))!.teams[0]?.id === t1.id);
    await act("mem_cara", { type: "peer.teamAnswer", id: t1.id, join: true });
    const ana = await view("mem_ana");
    check("a team now, with a shared draft", ana.teams.find((x) => x.id === t1.id)?.status === "active" && /We're two fractional leaders/.test(ana.teams.find((x) => x.id === t1.id)!.draft!.text) && !/done this/.test(ana.teams.find((x) => x.id === t1.id)!.draft!.text));
    const seed = await t.loadSeed();
    const s = await t.loadState();
    const anaPl = pa.pipelineViewOf(seed, s, (await t.memberForToken(tok("mem_ana")))!).entries.find((e) => e.company === ACME);
    const caraPl = pa.pipelineViewOf(seed, s, (await t.memberForToken(tok("mem_cara")))!).entries.find((e) => e.company === ACME);
    check("both pipelines hold Acme, marked Teamed with", anaPl?.team?.with === "Cara" && caraPl?.team?.with === "Ana", [anaPl?.team, caraPl?.team]);
    const sent = await t.perform(tok("mem_cara"), { type: "message.send", conversationId: t1.conversationId, text: "I'll take the brand side." } as never);
    check("either can write in the shared thread", sent.conversation?.kind === "team" && sent.conversation.messages.length === 2);
    await act("mem_cara", { type: "peer.teamDraft", id: t1.id, text: "Hi there, we're a CMO and a VP Sales who've done this together before." });
    check("the draft is shared", (await view("mem_ana")).teams.find((x) => x.id === t1.id)?.draft?.by === "them");
    {
      // Stage 6, an owner default: a member who hides their name stays off the Fractionals list even for a teammate. Peers keeps the team and says so (unlisted).
      check("a teammate in the directory is not unlisted", !(await view("mem_ana")).unlisted?.includes(pub("mem_cara")));
      await act("mem_cara", { type: "settings", nameHidden: true });
      const va = await view("mem_ana");
      const fmod = await import("../app/post/fractionalsModel");
      const dirH = (await (await import("../lib/fractionals")).fractionalsView(tok("mem_ana")))!;
      const merged = fmod.withPeers(dirH.records, va.teams.map((t) => ({ memberId: t.with.id, name: t.with.name, first: t.with.first, fn: t.with.fn })), va.unlisted ?? []);
      check("Hide my name: the team stays, she is unlisted, and the Fractionals list has no row for her", !!va.teams.find((x) => x.id === t1.id) && !!va.unlisted?.includes(pub("mem_cara")) && !merged.some((r) => r.memberId === pub("mem_cara")) && !dirH.records.some((r) => r.memberId === pub("mem_cara")), va.unlisted);
      await act("mem_cara", { type: "settings", nameHidden: false, tapped: true });
    }
    check("the same team twice is refused", /already/.test((await refused("mem_ana", { type: "peer.team", companyId: ACME, memberId: pub("mem_cara") })) ?? ""));
    await act("mem_cara", { type: "peer.teamLeave", id: t1.id });
    const after = (await view("mem_ana")).teams.find((x) => x.id === t1.id);
    const c2 = (await t.loadState()).conversations!.find((c) => c.id === t1.conversationId)!;
    check("either can leave: the team ends, the thread closes, the deals stay", after?.status === "ended" && after.left === "them" && c2.status === "closed" && !!pa.pipelineViewOf(await t.loadSeed(), await t.loadState(), (await t.memberForToken(tok("mem_cara")))!).entries.find((e) => e.company === ACME));
    const stats = P.outcomeStats(await t.loadState());
    check("outcomeStats counts teams", stats.teams.formed === 1 && stats.teams.active === 0, stats.teams);
  }

  /* ---------- circles ---------- */
  console.log("\nCircles");
  {
    const offer0 = (await view("mem_ana")).offer!;
    check("no circle yet: start one around Ana's kind of client", offer0.id === null && offer0.name === "SaaS, 51–200 people", offer0);
    await act("mem_ana", { type: "peer.circleJoin", circleId: null });
    const join = async (id: string) => {
      const o = (await view(id)).offer!;
      await act(id, { type: "peer.circleJoin", circleId: o.id });
      return o;
    };
    const oc = await join("mem_cara");
    check("Cara is offered Ana's circle", oc.id !== null && oc.members.some((m) => m.first === "Ana"), oc);
    for (const id of ["mem_finn", "mem_gus", "mem_ivy", "mem_hal", "mem_kai", "mem_ota"]) await join(id);
    const full = (await view("mem_ana")).circle!;
    check("eight members: no longer forming", full.size === 8 && !full.forming, full.members.map((m) => m.first));
    const theoOffer = (await view("mem_theo")).offer!;
    check("a full circle (or one with two of your function) isn't offered", theoOffer.id === null);
    check("joining a full circle is refused", !!(await refused("mem_theo", { type: "peer.circleJoin", circleId: full.id })));
    await act("mem_cara", { type: "peer.circlePost", text: "Birchway is hiring a RevOps lead next quarter." });
    const home = (await peers.peersHome(tok("mem_ana")))!;
    check("Ana's Home: a new post in her circle", home.circle?.unread === 1 && home.circle.latest?.first === "Cara", home.circle);
    await act("mem_ana", { type: "peer.circleRead" });
    check("read, it's quiet", (await peers.peersHome(tok("mem_ana")))!.circle === null);
    const ana = (await view("mem_ana")).circle!;
    // Locked for Ana: the line describes Birchway and carries no company id (owner 2026-12-10: a seat holder is never joined to a locked company's row).
    const way = ana.ways.find((w) => w.who.includes("Cara"));
    check("Ana's Crystal Ball through her circle: Cara holds a seat at Birchway, unnamed and unlinked while locked for Ana", !!way && way.name === null && way.company === null && way.kind === "SaaS company of 51–200 people" && way.now && !JSON.stringify(ana).includes(pub("c_birch")), ana.ways);
    const finn = (await view("mem_finn")).circle!;
    check("Finn's circle view is his own: none of Ana's Crystal Ball, none of anyone's contacts", finn.ways.length === 0 && !JSON.stringify(finn).includes("Lena") && !JSON.stringify(await view("mem_finn")).includes("Birchway Health"));
    await t.tableInternals.mutate((st) => void (st.peers!.mutes.mem_finn = ["mem_cara"]));
    check("a muted member's posts don't reach you", (await view("mem_finn")).circle!.posts.length === 0 && (await view("mem_ana")).circle!.posts.length === 1);
    const lifted = await act("mem_finn", { type: "peer.mute", memberId: pub("mem_cara"), on: false });
    check("Unmute lifts it, and their posts are back", lifted.message === "Unmuted Cara." && (await view("mem_finn")).circle!.posts.length === 1 && (await view("mem_finn")).muted.length === 0, lifted.message);
    const stats = P.outcomeStats(await t.loadState());
    check("admin counts only: circles, members, posts", stats.circles.n === 1 && stats.circles.members === 8 && stats.circles.posts === 1, stats.circles);
    await act("mem_ota", { type: "peer.circleLeave" });
    check("leaving makes room", (await view("mem_ana")).circle!.size === 7);
  }

  /* ---------- someone a member blocked: no route opens a conversation ---------- */
  console.log("\nBlocked: Cara blocked Finn, route by route");
  {
    const S = () => t.loadState();
    const blocks = (b: Record<string, string[]>) => t.tableInternals.mutate((d) => void (d.blocks = b));
    const threads = async () => (await S()).conversations!.filter((c) => [c.a, c.b].includes("mem_finn") && [c.a, c.b].includes("mem_cara"));
    const told = async () => {
      const [v, h] = [await view("mem_cara"), (await peers.peersHome(tok("mem_cara")))!];
      return { leads: v.inbox.filter((l) => l.who.first === "Finn").length + h.leads.filter((l) => l.who.first === "Finn").length, teams: v.teams.filter((x) => x.with.first === "Finn" && x.status === "invited").length + h.teams.filter((x) => x.with.first === "Finn").length, posts: v.circle!.posts.filter((x) => x.who.first === "Finn").length, home: h.circle?.latest?.first === "Finn" };
    };
    const quiet = async () => { const x = await told(); return !x.leads && !x.teams && !x.posts && !x.home; };
    const said = (m: string | null) => !!m && !/block/i.test(m);
    // Before the block: a team ask from each side, and a post.
    await act("mem_finn", { type: "unlock", entity: "company", id: ACME, field: "identity" }).catch(() => null);
    const ask = await act("mem_finn", { type: "peer.team", companyId: pub("c_cedar"), memberId: pub("mem_cara") }).catch((e: Error) => ({ message: e.message }));
    check("before: Finn asks Cara to team up, and she sees it", /^You asked Cara/.test(ask.message) && (await told()).teams === 2, [ask.message, await told()]);
    await act("mem_cara", { type: "peer.circleRead" });
    await settle();
    await act("mem_finn", { type: "peer.circlePost", text: "Words from Finn" });
    check("before: his circle post reaches her page and her Home", (await told()).posts === 1 && (await told()).home, await told());
    const n0 = (await threads()).length;
    await blocks({ mem_cara: ["mem_finn"] });
    mails.length = 0;
    check("blocked: his waiting team ask and his post are gone for her, on her page and her Home", await quiet(), await told());
    check("  the rest of the circle still reads him", (await view("mem_ana")).circle!.posts.some((x) => x.who.first === "Finn"));
    const pass = await refused("mem_finn", { type: "peer.pass", companyId: pub("c_cedar"), memberId: pub("mem_cara") });
    check("a referred lead is refused, in the words for anyone who isn't in Peers", pass === "Cara isn't in Peers right now." && said(pass), pass);
    const team = await refused("mem_finn", { type: "peer.team", companyId: pub("c_birch"), memberId: pub("mem_cara") });
    check("a team-up is refused", !!team && said(team), team);
    const byMail = await refused("mem_finn", { type: "peer.refer", companyId: pub("c_cedar"), name: "Cara Diaz", email: "mem_cara@example.com" });
    check("a lead by email to her address is refused", !!byMail && said(byMail), byMail);
    const hello = await refused("mem_finn", { type: "message.connect", memberId: pub("mem_cara"), text: "Hi Cara" });
    check("a connect request is refused", hello === "They're not taking intros right now.", hello);
    const mcpPick = await mcp.passLead({ member: (await t.memberForToken(tok("mem_finn")))!, origin: "https://post.example.com" } as never, { company_id: pub("c_cedar"), peer_id: pub("mem_cara"), confirm: true } as never).then(() => null, (e: Error) => e.message);
    check("the connector's pass_lead is refused", !!mcpPick && said(mcpPick), mcpPick);
    const circle = (await view("mem_cara")).circle!.id;
    await act("mem_finn", { type: "peer.circleLeave" });
    const rejoin = await refused("mem_finn", { type: "peer.circleJoin", circleId: circle });
    check("her circle isn't offered to him, and joining it is refused", (await view("mem_finn")).offer?.id !== circle && !!rejoin && said(rejoin), rejoin);
    await settle();
    check("nothing reached her: no conversation, no email, nothing on her page", (await threads()).length === n0 && !mails.some((m) => m.to === "mem_cara@example.com") && (await quiet()), [n0, (await threads()).length, mails.map((m) => m.to)]);

    // A team they were on when she blocked him: the shared draft is no way to write to her.
    await blocks({});
    const tid = (await S()).peers!.teams.find((x) => x.by === "mem_finn" && x.with === "mem_cara" && x.status === "invited")!.id;
    await act("mem_cara", { type: "peer.teamAnswer", id: tid, join: true });
    await blocks({ mem_cara: ["mem_finn"] });
    const draft = await refused("mem_finn", { type: "peer.teamDraft", id: tid, text: "Words from Finn" });
    check("the team's shared draft takes nothing more from him, and she can still write or leave", !!draft && said(draft) && !(await view("mem_cara")).teams.find((x) => x.id === tid)!.draft!.text.includes("Words from Finn") && !(await refused("mem_cara", { type: "peer.teamDraft", id: tid, text: "Mine" })) && !(await refused("mem_cara", { type: "peer.teamLeave", id: tid })), draft);
    // Her own ask from before the block: he can't join it now.
    await t.tableInternals.mutate((d) => void d.peers!.teams.push({ id: "tm_blocked", companyId: "c_birch", by: "mem_cara", with: "mem_finn", status: "invited", at: new Date().toISOString(), conversationId: "none", draft: null }));
    const late = await refused("mem_finn", { type: "peer.teamAnswer", id: "tm_blocked", join: true });
    check("her team ask from before the block can't be joined", late === "That team-up is closed.", late);
    // Both blocked, he lifted his: hers still holds in a conversation he had closed first.
    await blocks({});
    const own = await t.perform(tok("mem_finn"), { type: "message.connect", memberId: pub("mem_cara"), text: "Hi Cara" } as never) as { id?: string; conversation?: { id: string } };
    const cid = own.conversation?.id ?? own.id!;
    await act("mem_finn", { type: "message.close", conversationId: cid });
    await act("mem_cara", { type: "message.block", conversationId: cid, on: true });
    await act("mem_finn", { type: "message.block", conversationId: cid, on: true });
    await act("mem_finn", { type: "message.block", conversationId: cid, on: false });
    const back = await refused("mem_finn", { type: "message.send", conversationId: cid, text: "Me again" });
    check("both blocked and he lifted his: her block still holds", back === "They're not taking intros right now.", back);
    // Lifted the way a member lifts it (Messages, Unblock): every route opens again.
    const lift = await act("mem_cara", { type: "message.block", conversationId: cid, on: false });
    check("Unblock: said so, and no block or mark is left between them", lift.message === "Unblocked Finn." && !(await S()).blocks!.mem_cara.includes("mem_finn") && (await threads()).every((c) => !c.blockedBy && !c.shutByBlock));
    check("  his own Not now from before the blocks is his to undo", !(await refused("mem_finn", { type: "message.send", conversationId: cid, text: "Me again" })));
    await act("mem_cara", { type: "message.block", conversationId: cid, on: true });
    check("  blocked again, the open conversation closes", (await threads()).every((c) => c.status === "closed") && (await refused("mem_finn", { type: "message.send", conversationId: cid, text: "Hi" })) === "They're not taking intros right now.");
    await act("mem_cara", { type: "message.block", conversationId: cid, on: false });
    const tries: Record<string, string | null> = {
      write: await refused("mem_finn", { type: "message.send", conversationId: cid, text: "Hi" }),
      connect: await refused("mem_finn", { type: "message.connect", memberId: pub("mem_cara"), text: "Hi Cara" }),
      lead: await refused("mem_finn", { type: "peer.pass", companyId: pub("c_cedar"), memberId: pub("mem_cara") }),
      team: await refused("mem_finn", { type: "peer.team", companyId: pub("c_cedar"), memberId: pub("mem_cara") }),
      circle: await refused("mem_finn", { type: "peer.circleJoin", circleId: circle }),
      joinTeam: await refused("mem_finn", { type: "peer.teamAnswer", id: "tm_blocked", join: true }),
      draft: await refused("mem_finn", { type: "peer.teamDraft", id: "tm_blocked", text: "Words from Finn" }),
    };
    const again = await told();
    check("  lifted: writing, connecting, a lead, a team-up, her circle, her team ask and its draft all go through", Object.values(tries).every((x) => x === null), tries);
    check("  and she sees his lead, his ask and his post again", again.leads > 0 && again.teams > 0 && again.posts === 1, again);
    // Two members with no block between them, while someone else is blocked: nothing changes for them.
    await blocks({ mem_cara: ["mem_finn"], mem_hal: ["mem_kai"] });
    await act("mem_rae", { type: "unlock", entity: "company", id: pub("c_cedar"), field: "identity" });
    const free = { connect: await refused("mem_rae", { type: "message.connect", memberId: pub("mem_ivy"), text: "Hi Ivy" }), lead: await refused("mem_rae", { type: "peer.pass", companyId: ACME, memberId: pub("mem_ivy") }), team: await refused("mem_rae", { type: "peer.team", companyId: pub("c_cedar"), memberId: pub("mem_ivy") }) };
    const ivy = await view("mem_ivy");
    check("two members with no block between them: a connect request, a lead and a team-up go through and show", !free.connect && !free.lead && !free.team && !!ivy.inbox.find((l) => l.who.first === "Rae") && !!ivy.teams.find((x) => x.with.first === "Rae"), free);
    await blocks({});
    mails.length = 0;
  }

  /* ---------- the Notifications switch ---------- */
  console.log("\nEmail switch");
  {
    await act("mem_gus", { type: "settings", peerEmail: false });
    check("Me.peerEmail off", (await t.buildView(tok("mem_gus"))).me!.peerEmail === false);
    mails.length = 0;
    await act("mem_cara", { type: "peer.team", companyId: pub("c_birch"), memberId: pub("mem_gus") });
    await settle();
    check("no email with peer emails off; the ask is still there", !mails.some((m) => m.to === "mem_gus@example.com") && (await view("mem_gus")).teams.some((x) => x.status === "invited"));
  }

  /* ---------- Remove my name ---------- */
  console.log("\nRemove my name");
  {
    const n = await t.nameOffByName("Lena Marsh", "Dune Robotics");
    check("Lena's name comes off her seat", n === 1, n);
    check("and she is gone from Ana's Already know", !(await view("mem_ana")).know.some((r) => r.name.includes("Lena")));
  }

  /* ---------- the connector ---------- */
  console.log("\nThe connector");
  {
    const ctx = { member: (await t.memberForToken(tok("mem_ana")))!, origin: "https://post.example.com" };
    const list = await mcp.listPeers(ctx);
    const text = JSON.stringify(list);
    check("list_peers: a member Ana now talks to on Merlin is named, a LinkedIn contact never", !text.includes("Lena") && JSON.stringify(list.members_you_already_talk_to).includes("Theo") && text.includes("Finn"), list);
    check("no emails through the connector", !text.includes("@example.com"));
    const ask = await mcp.passLead({ ...ctx, member: (await t.memberForToken(tok("mem_cara")))! }, { company_id: pub("c_birch"), peer_id: pub("mem_hal") });
    check("pass_lead without confirm passes nothing", ask.confirmed === false && /opens free for Hal/.test(String(ask.what_happens)), ask);
    check("nothing passed yet", !(await view("mem_hal")).inbox.length);
    const done = await mcp.passLead({ ...ctx, member: (await t.memberForToken(tok("mem_cara")))! }, { company_id: pub("c_birch"), peer_id: pub("mem_hal"), confirm: true });
    check("with confirm it passes", done.confirmed === true && (await view("mem_hal")).inbox[0]?.from === "connector", done);
    const mine = await mcp.leadsPassedToMe({ ...ctx, member: (await t.memberForToken(tok("mem_hal")))! });
    check("leads_passed_to_me", (mine.passed_to_you as { from: string; company: string }[])[0]?.from === "Cara" && (mine.passed_to_you as { company: string }[])[0]?.company === "Birchway Health", mine);
    // A company locked to the member can be referred through the connector too (PMF F4): it asks first.
    const lockedAsk = (await mcp.passLead(ctx, { company_id: pub("c_cedar"), peer_id: pub("mem_hal") }).catch((e) => ({ error: String(e) }))) as Record<string, unknown>;
    check("a company the member can't see is described through the connector, never named", !/Cedar/.test(JSON.stringify(lockedAsk)), lockedAsk);
  }

  /* ---------- the export ---------- */
  console.log("\nThe export");
  {
    const ex = await t.exportState();
    const ps = ex.peers!;
    check("the export keeps who and what, never what members wrote", ps.passes.every((p) => p.note === "") && ps.circles.every((c) => c.posts.every((x) => x.text === "")) && ps.teams.every((x) => x.draft === null));
  }

  /* ---------- the app's way there ---------- */
  console.log("\nThe address");
  {
    const me = (await t.buildView(tok("mem_ana"))).me!;
    const old = place.parsePlace(me, "?p=fractionals", new Set());
    const partners = place.parsePlace(me, "?p=partners", new Set());
    const now = place.parsePlace(me, "?p=peers", new Set());
    check("?p=fractionals opens Peers' Every fractional", old.p === "peers" && old.pt === true);
    check("?p=partners too", partners.p === "peers" && partners.pt === true);
    check("?p=peers opens Peers", now.p === "peers" && !now.pt);
    const items = nav.navItems({
      page: "peers", recordType: "companies", tab: "all", currentView: null,
      hrefs: { today: "/", companies: "/?p=table", engagements: "/", people: "/", hiring: "/", following: "/", page: (p) => `/?p=${p}` },
      admin: false, network: false, unread: 0, radarNew: 0, totals: null, hiringN: null, followingN: null, seatsMissing: null, credits: 0, views: [], inviteBonus: 10, peersNew: 2,
    });
    const it = items.find((x) => x.key === "peers");
    check("the nav item is Peers, on, with its badge, and Fractionals is gone from the nav", it?.label === "Peers" && it.current && it.badge === 2 && !items.some((x) => x.key === "fractionals"));
    check("the directory's old page lights Peers", nav.currentKey({ page: "fractionals", recordType: "companies", tab: "all", currentView: null }) === "peers");
  }

  /* ---------- Target, pure: Gmail, an open deal kept, the one-time move ---------- */
  {
    const P = await import("../lib/pipeline");
    const DAYMS = 86_400_000;
    const now = Date.parse("2026-11-20T15:00:00Z");
    const lead = { passId: "lp1", by: "mem_x" };
    const lg = P.emptyPipeline();
    const { entry } = P.openLead(lg, { id: "e1", companyId: "c1", nowMs: now, lead });
    check("openLead: Target, no follow-up, logged", entry.stage === "reach" && entry.due === null && entry.dates.reach === new Date(now).toISOString() && entry.via.reach === "peer");
    P.detectEntry(entry, { outAt: new Date(now + DAYMS).toISOString() }, now + 2 * DAYMS);
    check("an email out to the company in their Gmail moves it to Sent, as a new deal lands", entry.stage === "sent" && entry.via.sent === "gmail" && !!entry.due, entry);
    const open = P.emptyPipeline();
    P.openEntry(open, { id: "e2", companyId: "c2", channel: "email", source: "move", via: "note", nowMs: now });
    const kept = P.openLead(open, { id: "e3", companyId: "c2", nowMs: now + DAYMS, lead });
    check("a company with an open deal keeps it and its stage; the lead is noted on it", !kept.created && kept.entry.id === "e2" && kept.entry.stage === "sent" && kept.entry.lead?.passId === "lp1" && open.entries.length === 1);
    const old = P.emptyPipeline();
    const mk = (id: string, extra: Partial<import("../lib/pipeline").PipelineEntry>) => {
      const at = new Date(now - 5 * DAYMS).toISOString();
      old.entries.push({ id, companyId: `c_${id}`, stage: "sent", channel: "intro", to: {}, source: "peer", dates: { sent: at }, via: { sent: "message" }, due: "2026-11-18", follow: 0, lastOut: at, seen: {}, notes: [], log: [], lead, createdAt: at, updatedAt: at, ...extra });
    };
    mk("untouched", {});
    mk("followed", { follow: 1 });
    mk("noted", { via: { sent: "note" } });
    mk("replied", { stage: "replied", dates: { sent: new Date(now - 5 * DAYMS).toISOString(), replied: new Date(now - DAYMS).toISOString() }, via: { sent: "message", replied: "gmail" } });
    mk("notpeer", { source: "move", lead: undefined });
    const moved = P.migrateLeadsToReach(old);
    const st = (id: string) => old.entries.find((e) => e.id === id)!;
    check("the one-time move: a stored lead still at Sent as it was opened goes to Target", moved === 1 && st("untouched").stage === "reach" && !st("untouched").dates.sent && st("untouched").due === null, old.entries.map((e) => [e.id, e.stage]));
    check("  a lead followed up, sent from a note, or further on, and every other deal, stay as they are", st("followed").stage === "sent" && st("noted").stage === "sent" && st("replied").stage === "replied" && st("notpeer").stage === "sent");
    check("  run again, nothing moves", P.migrateLeadsToReach(old) === 0);
    check("outcomeStats counts Target apart, and not as Sent", P.outcomeStats({ pipeline: { m: old } }).byStage.reach === 1 && P.outcomeStats({ pipeline: { m: old } }).reached.sent === 4);
  }


  /* ---------- the words: "Refer it to a fractional" (the owner's rename of "Pass it to...") ---------- */
  console.log("\nThe words: Refer it to a fractional");
  {
    const root = process.cwd();
    const walk = (d: string): string[] => readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(`${d}/${f.name}`) : /\.(ts|tsx)$/.test(f.name) ? [`${d}/${f.name}`] : []));
    // A client handing a proposal to someone else to sign (app/sign, lib/proposals, lib/close) is another "pass", and stays; so do
    // the words Ask Merlin still understands from a member (fractionalsModel.ts take(/.../)).
    const files = [...walk("app"), ...walk("lib")].filter((f) => !/^(app\/sign|app\/api\/sign|lib\/proposals|lib\/close)\//.test(f));
    const said = (f: string) => readFileSync(path.join(root, f), "utf8").replace(/^\s*(\*|\/\/|\/\*).*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
    const OLD = /Pass it to|Pass it on|Pass it\b|Pass a lead|Pass to a|Pass as a lead|Passed to you|Passed to \$|Passed by|Passed before|Leads passed|Lead passed|Leads you passed|leads passed to you|passes left|passed you|took the lead you passed|You passed|passed on it|passed it\b/;
    const left = files.flatMap((f) => said(f).split("\n").map((l, k) => [f, k + 1, l] as const).filter(([, , l]) => OLD.test(l) && !/passedFrom|passed_to_you|you_passed|leads_passed_to_me|pass_lead|take\(\//.test(l)));
    check("no member-facing \"Pass it to\", \"Pass a lead\", \"Passed to you\" or \"Leads passed\" left (tool names pass_lead and leads_passed_to_me stay)", files.length > 300 && left.length === 0, left.slice(0, 8).map(([f, k, l]) => `${f}:${k} ${l.trim().slice(0, 120)}`));
    const sheets = said("app/post/PeerSheets.tsx");
    check("the button and the sheet: Refer it to a fractional, Refer <name>, Referred before, No referrals left today", /Refer it to a fractional/.test(sheets) && /`Refer \$\{toName\}`/.test(sheets) && /Referred before/.test(sheets) && /No referrals left today/.test(sheets));
    check("the lists: Referrals for you and Referrals sent", /"Referrals for you"/.test(said("app/post/fractionals/FractionalsPage.tsx")) && /"Referrals sent"/.test(said("app/post/fractionals/FractionalsPage.tsx")) && /Referrals for you/.test(said("app/post/Peers.tsx")) && /leads: "Referrals sent"/.test(said("app/post/credits/creditsModel.ts")));
    check("past tense: Referred to <name> and Referred to you by <name>", /`Referred to \$\{first\}\./.test(said("lib/peers.ts")) && /Referred to you by/.test(said("app/post/Pipeline.tsx")) && /Referred to you by/.test(said("app/post/WonSheet.tsx")));
    check("the email, the bell and the ledger say it too", /referred \$\{flat\(o\.company\)/.test(said("lib/peersCore.ts")) && /"See the referral"/.test(said("lib/peers.ts")) && /referral or team-up/.test(said("app/post/shell/Bell.tsx")) && /"A peer took the company you referred"/.test(said("lib/table.ts")));
    const mcp = said("lib/mcp/peers.ts") + said("lib/mcp/agentTools.ts");
    check("the connector: tool names unchanged, their words say refer and referrals", /"pass_lead"/.test(mcp) && /"leads_passed_to_me"/.test(mcp) && /title: "Refer it to a fractional"/.test(mcp) && /title: "Referrals for you"/.test(mcp) && !/Pass a lead|Leads passed/.test(mcp));
    check("Sign's own hand-off to another signer keeps its words", /passed this/.test(readFileSync(path.join(root, "app/sign/Sign.tsx"), "utf8")));

    // With a peer on the new design's company view (owner 2026-12-04): Team up without drilling into the Full record.
    const co3 = said("app/post/ui3/Company.tsx");
    // PMF F4 (owner approved the placement): the card is the Refer offer, one at most, in the same slot, on a locked company too.

    const rec = said("app/post/company/sections/Record.tsx");
    check(
      "Refer it and Bring in a partner are in the company page's More menu, once each, on a locked company too for Refer it (owner, Dec 22, 2026)",
      co3.split('label: "Refer it to a fractional"').length === 2 &&
        co3.split('label: "Bring in a partner"').length === 2 &&
        /<TeamSheet company=\{id\}/.test(co3) &&
        /<PassButton company=\{id\} from="record" open/.test(co3) &&
        !/<PeerSection/.test(co3) &&
        /With a peer/.test(rec) &&
        /Refer it to a fractional/.test(sheets) &&
        /Team up/.test(sheets),
    );
    check(
      // One scroll (owner, Dec 22, 2026): the old look's record is never drawn on it.
      "never twice on one screen: one company page, the old look's record not on it",
      !/CompanyPage|<Record\b/.test(co3) && /<PeerSection i=\{i\} crystal=\{crystal\} \/>/.test(said("app/post/company/CompanyPage.tsx")),
    );
  }

  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

