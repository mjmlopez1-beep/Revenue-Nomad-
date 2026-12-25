/**
 * Checks of Connect (owner 2026-12-13, in place of Invite to collaborate): every fractional card or row for someone not
 * on Merlin shows a small "Invite" button (app/post/ConnectInvite.tsx), and the rules behind it (lib/connectCore.ts,
 * lib/grow.ts, lib/growMail.ts connectEmail, lib/peers.ts inviteeFor, lib/fractionals.ts, lib/table.ts connectOk).
 *
 *   npx tsx scripts/test-connect.mts      exits 1 on any failure
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end, and fetch
 * replaced, so every email that would go out is caught here. Every person and address is made up.
 *
 *  1. The button in every view: Fractionals records (both looks and ui3 read them), a seat from our records that isn't
 *     a seat scan (the live "Fractional CMO" card had no button), a company still locked to the member, seat rows on a
 *     company, Your network, peer search, and each screen file.
 *  2. The hidden cases: outside the US, California, Remove my name, "Don't invite me again": no button, no label.
 *  3. Where the email comes from: one Merlin holds (a fellow fractional's, Merlin's starter set), the member's own
 *     contacts, the member typing it (kept as theirs, never in the exchange), and none (copy or open their email).
 *  4. The email: who it's from, the note, why they'd connect, "Find your way in", "Don't invite me again" and
 *     List-Unsubscribe, never the address shown to the member.
 *  5. Pending, the 24-hour resend and the cap of 3.
 *  6. Signup through the link: connected both ways, "Connected" on every card, the member's notification.
 *  7. The copy rules: no em dash, no tool words, Merlin never says "we".
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 900)}`);
};
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const TEST_KEY = Buffer.alloc(32, 5).toString("base64");
const dir = mkdtempSync(path.join(tmpdir(), "rn-connect-"));
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

const K = { sam: "p_5a5a5a5a5a5a5a5a5c01", lee: "p_1e1e1e1e1e1e1e1e1c02", nia: "p_0a1a0a1a0a1a0a1a0c03", rae: "p_2ae02ae02ae02ae02c04", abby: "p_abb1abb1abb1abb1ac05", cal: "p_ca1ca1ca1ca1ca1cac06", opt: "p_0b70b70b70b70b70c07" };
const SAM_MAIL = "sam.brennick@fractional-mail.co";
const ABBY_MAIL = "abby@fairweather-advisory.co";
const KIT_MAIL = "kit.calloway@calloway-growth.co";
const LEE_TYPED = "lee.single@single-finance.co";
const OPT_MAIL = "opal.tern@tern-partners.co";
const co = (id: string, name: string, hq: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq } });
const seat = (id: string, companyId: string, operator: string, role: string, fn: string, start: string, status: "Active" | "Ended", key: string | null, source = "Seat scan") => ({
  id,
  companyId,
  verified: false,
  fields: { source, operator, role, function: fn, type: "Fractional", start, status, end: status === "Active" ? "Ongoing" : "2025" },
  ...(key ? { holderFrom: "public profile", holderKey: key } : {}),
});
const M = (id: string, name: string, title: string) => ({ id, name, email: `${id}@example.com`, title, token: `tok-${id}` });
// Hal: an account on Merlin who never signed in, holding a seat (Revenue Nomad's own members come in this way). The
// directory reads them as not on Merlin yet, and the send refuses their address: no Connect for them on the list.
const members = [M("mem_robin", "Robin Kearney", "Fractional CMO"), M("mem_mo", "Mo Lindqvist", "Fractional VP Sales"), M("mem_hal", "Hal Quietbrook", "Fractional CTO")];
const seed = {
  builtAt: ago(30 * DAY),
  members,
  companies: [
    co("c_bright", "Brightloom Learning", "Raleigh, NC"),
    co("c_pollen", "Pollen Ledger", "Boston, MA"),
    co("c_lantern", "Lanternfield Data", "Pittsburgh, PA"),
    co("c_north", "Northwind Health", "Toronto, ON"),
    co("c_rae", "Sundial Metrics", "Minneapolis, MN"),
    co("c_pine", "Pinecrest Outfitters", "Austin, TX"),
    co("c_sun", "Sunbay Robotics", "San Diego, CA"),
    co("c_opal", "Opal Freight", "Denver, CO"),
    co("c_maple", "Maplerow Health", "Columbus, OH"),
  ],
  engagements: [
    // Robin's own seat: Brightloom, so a shared company is a reason to connect.
    seat("e_robin", "c_bright", "Robin Kearney", "Fractional CMO", "Marketing", "2023-01", "Ended", null, "Member success story"),
    // Sam: two US seats, an address on file at one of their companies (a fellow fractional added it).
    seat("e_sam_bright", "c_bright", "Sam Brennick", "Fractional Head of RevOps", "RevOps", "2024-03", "Ended", K.sam),
    seat("e_sam_pollen", "c_pollen", "Sam Brennick", "Fractional Head of RevOps", "RevOps", "2026-02", "Active", K.sam),
    // Lee: one US seat, no address anywhere: Robin adds one.
    seat("e_lee_one", "c_lantern", "Lee Single", "Fractional CFO", "Finance", "2025-06", "Active", K.lee),
    // Kit: a seat from our records that is no seat scan, at a company still locked to Robin (the live "Fractional CMO" card).
    seat("e_kit", "c_pine", "Kit Calloway", "Fractional CMO", "Marketing", "2025-09", "Active", null, "Published engagement"),
    // Abby: a Fractional Chief of Staff, her address from Merlin's starter set. She joins through Robin's link.
    seat("e_abby", "c_maple", "Abby Fairweather", "Fractional Chief of Staff", "Operations", "2025-01", "Active", K.abby),
    // Nia: one seat in the US and one in Canada: never.
    seat("e_nia_1", "c_lantern", "Nia Northward", "Fractional Head of Growth", "Growth", "2025-02", "Active", K.nia),
    seat("e_nia_2", "c_north", "Nia Northward", "Fractional Growth Lead", "Growth", "2021-02", "Ended", K.nia),
    // Rae: took their name off a seat (Remove my name): never.
    seat("e_rae_1", "c_rae", "Rae Removable", "Fractional VP Marketing", "Marketing", "2025-02", "Active", K.rae),
    // Cal: a seat at a California company: never.
    seat("e_cal", "c_sun", "Cal Coastwise", "Fractional CRO", "Sales", "2025-04", "Active", K.cal),
    // Hal: his own account (mem_hal) holds this seat by his name, and he never signed in.
    seat("e_hal", "c_opal", "Hal Quietbrook", "Fractional CTO", "Technology", "2025-05", "Active", null, "Published engagement"),
    // Opal: taps "Don't invite me again" in Robin's email.
    seat("e_opt", "c_opal", "Opal Tern", "Fractional COO", "Operations", "2024-08", "Active", K.opt),
  ],
  contacts: [
    { id: "p_sam", companyId: "c_pollen", engagementId: null, source: "Member", fields: { name: "Sam Brennick", title: "Fractional Head of RevOps", email: SAM_MAIL } },
    { id: "p_starter_e_abby", companyId: "c_maple", engagementId: "e_abby", source: "Merlin's starter set", fields: { name: "Abby Fairweather", title: "Fractional Chief of Staff", email: ABBY_MAIL } },
    { id: "p_opt", companyId: "c_opal", engagementId: null, source: "Member", fields: { name: "Opal Tern", title: "Fractional COO", email: OPT_MAIL } },
  ],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const unlocks: Record<string, string[]> = {};
// Every company open to both members but Pinecrest, which stays locked to Robin (Kit's seat).
for (const c of ["c_bright", "c_pollen", "c_lantern", "c_north", "c_rae", "c_sun", "c_opal", "c_maple"]) unlocks[`${c}.identity`] = ["mem_robin", "mem_mo"];
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks,
    seen: { mem_robin: ago(DAY), mem_mo: ago(DAY) },
    profiles: {
      mem_robin: { onboarded: true, function: "Marketing", title: "Fractional CMO" },
      mem_mo: { onboarded: true, function: "Sales", title: "Fractional VP Sales" },
    },
    names: { removed: { e_rae_1: { at: ago(5 * DAY), how: "removed" } } },
    // Robin's own LinkedIn connections file: Kit is in it, with an address.
    paths: { mem_robin: { linkedin: { at: ago(2 * DAY), skipped: 0, rows: [{ f: "Kit", l: "Calloway", c: "Pinecrest Outfitters", p: "Fractional CMO", e: KIT_MAIL, d: "2019-04-02" }] } } },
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
});
for (const k of ["RN_EMAIL_API_URL", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ADMIN_EMAILS", "RN_UNVERIFIED_NAMES_UNTIL"]) delete process.env[k];

type Mail = { to: string; from: string; subject: string; text: string; html: string; headers: Record<string, string> };
const mails: Mail[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (String(input) === "https://api.resend.com/emails") {
    const b = JSON.parse(String(init?.body ?? "{}"));
    mails.push({ to: b.to[0], from: b.from, subject: b.subject, text: b.text, html: b.html, headers: b.headers ?? {} });
  }
  return new Response("{}", { status: 200 });
}) as typeof fetch;

const EM_DASH = /—/;
const TOOL_WORDS = /\b(AI|A\.I\.|GPT|LLM|ChatGPT|Claude)\b/;
const WE = /\b(we|We|our|Our|us)\b/;
const VIEWS = [
  "app/post/fractionals/FractionalsPage.tsx",
  "app/post/Fractionals.tsx",
  "app/post/ui3/work/community/FractionalsView.tsx",
  "app/post/Invite.tsx",
  "app/post/company/sections/Seats.tsx",
  "app/post/ui3/CompanyPeople.tsx",
  "app/post/Peers.tsx",
  "app/post/PeerSheets.tsx",
  "app/post/Moves.tsx",
];
// Code lines only. A company's people rows (decision makers, never fractionals) say "Not on Merlin" for someone only in the
// member's own contacts (no person record on file): that line is about a record, not membership, and is left out here.
const code = (src: string) => src.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l) && !/\{!x\.p && <Chip sm>Not on Merlin<\/Chip>\}/.test(l)).join("\n");

async function main() {
  const t = await import("../lib/table.ts");
  const G = await import("../lib/grow.ts");
  const Mm = await import("../lib/growMail.ts");
  const C = await import("../lib/connectCore.ts");
  const fr = await import("../lib/fractionals.ts");
  const P = await import("../lib/peers.ts");
  const L = await import("../lib/paths/links.ts");
  const BASE = "https://post.example.com";
  const T = t.tableInternals;
  const recs = async (who: string) => {
    const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]);
    return fr.fractionalRecords(seed, s, t.memberByToken(seed, `tok-${who}`, s)!);
  };
  const seatRows = async (tok: string) => (await t.buildView(tok, { asMember: true, fresh: true })).companies.flatMap((c) => c.engagements ?? []);
  const recBy = async (who: string, name: string) => (await recs(who)).find((r) => r.name === name);
  const note = (who: string, q: { who: string; email?: string }) => G.growNote(`tok-${who}`, q);
  const send = (who: string, a: Record<string, unknown>) => G.performGrow(`tok-${who}`, { type: "grow.invite", ...a }, BASE);
  const refused = async (f: () => Promise<unknown>) => {
    try {
      await f();
      return "";
    } catch (e) {
      return (e as Error).message;
    }
  };
  // Time passes for one member's Connect to one person: every send of theirs moves back by `ms`.
  const later = (by: string, key: string, ms: number) =>
    T.mutate((s) => {
      for (const x of s.grow?.invites ?? []) if (x.by === by && x.rec === key) x.at = new Date(Date.parse(x.at) - ms).toISOString();
    });

  /* ---------- 1. the button in every view ---------- */
  console.log("\n1. The button in every view");
  const sam = (await recBy("mem_robin", "Sam Brennick"))!;
  const lee = (await recBy("mem_robin", "Lee Single"))!;
  const kit = (await recBy("mem_robin", "Kit Calloway"))!;
  const abby = (await recBy("mem_robin", "Abby Fairweather"))!;
  check("Fractionals: Connect on Sam, Lee and Abby (seat scans, US)", !!sam?.invite && !!lee?.invite && !!abby?.invite, { sam: sam?.invite, lee: lee?.invite, abby: abby?.invite });
  check("Fractionals: Connect on Kit, a Fractional CMO on a seat from our records that is no seat scan (the live card had none)", !!kit?.invite && !kit.onMerlin, kit);
  check("Kit's company is still locked to Robin: the link is the join page with Robin's code, never a claim link naming it", !!kit?.invite && /^\/\?ref=/.test(kit.invite.path), kit?.invite?.path);
  check("a seat the member sees by name and that can be claimed keeps its claim link (they claim it on joining)", /^\/claim\/[A-Za-z0-9_-]{22}\?ref=/.test(lee?.invite?.path ?? ""), lee?.invite?.path);
  check("before any tap: no date, no count, not connected", !lee.invite!.at && !lee.invite!.n && !lee.invite!.connected);
  const rows = await seatRows("tok-mem_robin");
  const leeRow = rows.find((e) => e.id === T.pubId("e_lee_one"));
  check("a company's seat holders: Connect on Lee's seat row", !!leeRow?.invite, leeRow?.invite);
  const pv = await P.peersView("tok-mem_robin");
  const kitKnown = pv?.know.find((r) => r.name === "Kit Calloway");
  check("Your network: Kit, from Robin's own connections, has Connect", !!kitKnown?.invite && !kitKnown.onMerlin, kitKnown);
  const found = await P.peerFind("tok-mem_robin", T.pubId("c_lantern"), "Lee", "team");
  const leeHit = found && "results" in found ? found.results.find((r) => r.name === "Lee Single") : undefined;
  check("peer search: Lee's result carries Connect", !!leeHit?.connect && !leeHit.onMerlin, found);
  // The company page's seat holders draw it through InviteConnect (app/post/Invite.tsx), which is Connect.
  const missing = VIEWS.filter((f) => !/<ConnectInvite\b|<InviteConnect\b/.test(read(f)) && !/RowAction/.test(read(f)));
  check("every look draws Connect: Fractionals (both looks, ui3), seat holders (both looks), Your network, peer search, a warm path", missing.length === 0, missing);
  check("ui3's directory uses the same row action as the new look", /RowAction/.test(read("app/post/ui3/work/community/FractionalsView.tsx")) && /<ConnectInvite\b/.test(read("app/post/fractionals/FractionalsPage.tsx")));
  const ui = read("app/post/ConnectInvite.tsx");
  check("the button reads Invite, then Invite sent (the date its tooltip), then Connected", /CONNECT_WORDS\.button/.test(ui) && /CONNECT_WORDS\.pending/.test(ui) && /`Sent \$\{fmtStamp\(at\)\}\.`/.test(ui) && /title=\{said \|\| undefined\}/.test(ui) && /ConnectedPill/.test(ui) && C.CONNECT_WORDS.button === "Invite" && C.CONNECT_WORDS.pending === "Invite sent" && C.CONNECT_WORDS.connected === "Connected");
  // Owner, Dec 18: "if they hit Connect, they should just send that invite out. Say, connection sent. And that's it."
  {
    const top = ui.slice(ui.indexOf("export function ConnectInvite("), ui.indexOf("export function ConnectWrite("));
    check("one tap sends: Connect calls sendInvite with the default note, no sheet first", /data-connect=\{p\.who\} data-connect-reach=\{p\.reach\} onClick=\{\(e\) => void send\(e\)\}/.test(top) && /await sendInvite\(\{ who: p\.who, how: "send" \}\)/.test(top) && !/onClick=\{tap\}/.test(top));
    check("the button turns to Invite sent before the answer is back, and turns back on a failure", /setAt\(new Date\(\)\.toISOString\(\)\);\s*setN\(\(x\) => x \+ 1\);\s*setJust\(true\);\s*const r = await sendInvite/.test(top) && /if \(r\.error\) \{\s*setAt\(was\.at\);\s*setN\(was\.n\);/.test(top));
    check("only with no address does the sheet open, to ask for one; any other refusal is said", /if \(r\.member\) return setMember\(r\.member\), toast\(r\.error\);[\s\S]{0,200}if \(connectAsks\(r\.error\)\) setAsked\(true\), setOpen\(\{ err: null \}\)/.test(top) && /else toast\(r\.error, true\)/.test(top));
    check("the server's no-address refusal is the words the card listens for", C.connectAsks(C.connectAskWords("Lee")) && !C.connectAsks("You can send again tomorrow.") && /connectAskWords\(first\)/.test(read("lib/grow.ts")));
    check("writing your own note first is under their card, out of the tap's way", /export function ConnectWrite\(/.test(ui) && />\s*Write your own note\s*</.test(read("app/post/ui3/work/community/FractionalsView.tsx")) && /<ConnectWrite\b/.test(read("app/post/ui3/work/community/FractionalsView.tsx")));
    const css = read("app/post/connectInvite.css");
    check("sent is one quiet line the Connect button's height, centered, never a grey slab or a second line", /\.cn-pill \{[^}]*min-height: 44px[^}]*background: transparent[^}]*white-space: nowrap/.test(css) && !/cn-pending/.test(css + ui) && !/<small>Sent/.test(ui));
  }
  check(
    "a big tap: the system's buttons, 44px at least on the card, the large size (48px) in the sheet",
    /\.cn-btn \{[^}]*min-height: 44px/.test(read("app/post/connectInvite.css")) && /className=\{`btn cn-btn /.test(read("app/post/ConnectInvite.tsx")) && /"btn btn-pine btn-lg cn-primary"/.test(read("app/post/ConnectInvite.tsx")),
  );

  /* ---------- 2. the hidden cases ---------- */
  console.log("\n2. The hidden cases");
  {
    const nia = await recBy("mem_robin", "Nia Northward");
    const rae = await recBy("mem_robin", "Rae Removable");
    const cal = await recBy("mem_robin", "Cal Coastwise");
    check("outside the US (a seat in Canada): no Connect", !!nia && !nia.invite && !nia.onMerlin, nia?.invite);
    check("Remove my name: no Connect", !rae || !rae.invite, rae?.invite);
    check("California (a seat at a California company): no Connect", !cal || !cal.invite, cal?.invite);
    check("no note for them either, so nothing can be sent", (await note("mem_robin", { who: nia ? `r:${nia.id}` : "r:none" })) === null && (await note("mem_robin", { who: cal ? `r:${cal.id}` : "r:none" })) === null);
    const bad = rows.filter((e) => [T.pubId("e_rae_1"), T.pubId("e_nia_1"), T.pubId("e_nia_2"), T.pubId("e_cal")].includes(e.id) && e.invite).map((e) => e.id);
    check("no seat row offers it either", bad.length === 0, bad);
    const label = VIEWS.filter((f) => /["'>]\s*Not on Merlin\s*["'<]/.test(code(read(f))));
    check("no fractional card or row reads Not on Merlin in any look, whether or not Connect shows", label.length === 0, label);
    check("where nobody can connect with them, the line is a neutral fact (their title)", /!r\.onMerlin \? \(r\.invite\?\.connected \? "Connected" : leadTitle\(r\)\)/.test(read("app/post/fractionals/FractionalsPage.tsx")));
  }

  /* ---------- 2b. the list offers only a Connect that goes (owner, Dec 18) ---------- */
  console.log("\n2b. Every Connect on the list goes");
  {
    // Before any send: every card the list draws Connect on (FractionalsPage RowAction: a name, an invite, not on Merlin).
    for (const who of ["mem_robin", "mem_mo"]) {
      const view = (await fr.fractionalsView(`tok-${who}`))!;
      const cards = view.records.filter((r) => !r.memberId && !r.you && !r.locked && r.invite && r.name && !r.invite.at && !r.invite.connected);
      const notes = await Promise.all(cards.map((r) => note(who, { who: `r:${r.id}` })));
      const lost = cards.filter((_, i) => !notes[i]).map((r) => r.name);
      check(`${who}: every card showing Connect resolves on the send path (no "can't be invited from here")`, cards.length > 0 && lost.length === 0, { cards: cards.length, lost });
      const wrong = cards
        .map((r, i) => {
          const n = notes[i];
          const want = !n ? "lost" : n.connect?.ask ? "ask" : n.canSend ? "send" : "copy";
          return r.invite!.reach === want ? null : { name: r.name, reach: r.invite!.reach, want };
        })
        .filter(Boolean);
      check(`${who}: each card's reach says what the tap does, as the send decides it (send, ask, copy)`, wrong.length === 0, wrong);
      check(`${who}: the list carries the word only, never an address`, ![SAM_MAIL, ABBY_MAIL, KIT_MAIL, OPT_MAIL, "mem_hal@example.com"].some((m) => JSON.stringify(view).includes(m)));
    }
    const view = (await fr.fractionalsView("tok-mem_robin"))!;
    const at = (name: string) => view.records.find((r) => r.name === name);
    check("Lee (no address anywhere): reach ask, so the tap opens the ask at once", at("Lee Single")?.invite?.reach === "ask", at("Lee Single")?.invite);
    check("Abby (Merlin's starter set) and Kit (Robin's own connections): reach send, one tap sends", at("Abby Fairweather")?.invite?.reach === "send" && at("Kit Calloway")?.invite?.reach === "send", [at("Abby Fairweather")?.invite, at("Kit Calloway")?.invite]);
    // The root cause, kept: an account that never signed in reads "not on Merlin" by the directory's rule, and the send
    // refuses its address ("They're on Merlin already."). The list no longer offers Connect there.
    const halRaw = await recBy("mem_robin", "Hal Quietbrook");
    const halWhy = halRaw ? await refused(() => send("mem_robin", { who: `r:${halRaw.id}`, how: "send" })) : "no record";
    check("Hal's account never signed in: the send refuses his address (the old mismatch)", !!halRaw && !halRaw.onMerlin && /on Merlin already/.test(halWhy), { halRaw: halRaw?.invite, halWhy });
    const hal = at("Hal Quietbrook");
    check("so the list shows no Connect on Hal's card (he gets See card)", !!hal && !hal.invite && !hal.onMerlin, hal);
    const ui = read("app/post/ConnectInvite.tsx");
    const top = ui.slice(ui.indexOf("export function ConnectInvite("), ui.indexOf("export function ConnectWrite("));
    check("reach ask or copy: the tap opens the sheet before anything flips to Invite sent", /if \(p\.reach === "ask" \|\| p\.reach === "copy"\) return setOpen\(\{ err: null \}\);\s*going\.current = true;\s*const was = \{ at, n \};\s*setAt\(new Date/.test(top));
    const pages = ["app/post/fractionals/FractionalsPage.tsx", "app/post/Fractionals.tsx", "app/post/ui3/work/community/FractionalsView.tsx"].filter((f) => !/reach: r\.invite\.reach/.test(read(f)));
    check("every Fractionals look passes the card's reach to Connect", pages.length === 0, pages);
  }

  /* ---------- 3. where the email comes from ---------- */
  console.log("\n3. Where the email comes from");
  {
    const nSam = await note("mem_robin", { who: `r:${sam.id}` });
    check("a fellow fractional's address Merlin holds: Send, said as Merlin has an email for them", !!nSam?.canSend && nSam.connect?.from === "held" && !nSam.connect.ask, nSam?.connect);
    const nAbby = await note("mem_robin", { who: `r:${abby.id}` });
    check("Merlin's starter set: Send", !!nAbby?.canSend && nAbby.connect?.from === "held", nAbby?.connect);
    const nKit = await note("mem_robin", { who: `r:${kit.id}` });
    check("the member's own contacts (their LinkedIn file): Send, said as from your own contacts", !!nKit?.canSend && nKit.connect?.from === "contacts", nKit);
    const nLee = await note("mem_robin", { who: `r:${lee.id}` });
    check("none anywhere: the sheet asks the member to add it", !!nLee && !nLee.canSend && nLee.connect?.ask === true && nLee.connect.from === null, nLee?.connect);
    check("the sheet a refused send falls back to says it: Add Lee's email and Merlin sends it for you, with a clear email field", /Add \{first\}&apos;s email and Merlin sends it for you/.test(ui) && /type="email"/.test(ui) && /inputMode="email"/.test(ui));
    check("or the member sends it themselves: Copy note and link, Open my email", /Copy note and link/.test(ui) && /Open my email/.test(ui) && /mailto:\?subject=/.test(ui));
    const page = JSON.stringify([nSam, nAbby, nKit, await fr.fractionalsView("tok-mem_robin"), pv]);
    check("Merlin never shows the address to the member", ![SAM_MAIL, ABBY_MAIL, KIT_MAIL].some((m) => page.includes(m)));
    check("opening the sheet sends nothing", mails.length === 0);
    check("Send without an address is refused in words the member can act on", /Add Lee's email and Merlin sends it for you\./.test(await refused(() => send("mem_robin", { who: `r:${lee.id}`, how: "send", note: "Hi Lee" }))));
    check("a typo in the address is caught before anything goes", /doesn't look like an email/.test(await refused(() => send("mem_robin", { who: `r:${lee.id}`, how: "send", note: "Hi Lee", email: "lee.single@" }))) && mails.length === 0);
    const r = await send("mem_robin", { who: `r:${lee.id}`, how: "send", note: "Hi Lee,\n\nI saw we both work fractional.\n\nRobin", email: LEE_TYPED });
    check("the member types it: Merlin sends to it on the tap", mails.length === 1 && mails[0].to === LEE_TYPED && /^Merlin emailed Lee your note\./.test(r.message), { to: mails[0]?.to, msg: r.message });
    const s = await t.loadState();
    check("the typed address is kept as the member's own, for that person", s.grow?.own?.mem_robin?.[`r:${lee.id}`] === LEE_TYPED);
    const exchange = JSON.stringify({ values: s.values, contacts: (await t.loadSeed()).contacts });
    check("and never in the exchange: no fact, no person record", !exchange.includes(LEE_TYPED));
    const others = JSON.stringify([await t.buildView("tok-mem_mo", { asMember: true, fresh: true }), await fr.fractionalsView("tok-mem_mo"), await note("mem_mo", { who: `r:${lee.id}` }), await fr.fractionalsView("tok-mem_robin")]);
    check("nobody sees it, Robin included, and Mo's Connect to Lee still asks for an address", !others.includes(LEE_TYPED) && (await note("mem_mo", { who: `r:${lee.id}` }))?.connect?.ask === true);
    const nLee2 = await note("mem_robin", { who: `r:${lee.id}` });
    check("Robin's next send to Lee uses the address Robin added", nLee2?.connect?.from === "typed", nLee2?.connect);
  }

  /* ---------- 3b. the note says how they know each other ---------- */
  console.log("\n3b. The note says how they know each other (only what Merlin holds)");
  {
    const kitNote = await note("mem_robin", { who: `r:${kit.id}` });
    check("someone in the member's own LinkedIn connections: the note leads with that, with the year", /^Hi Kit,\n\nWe've been connected on LinkedIn since 2019\. I'm on Merlin/.test(kitNote?.note ?? ""), kitNote?.note);
    check("and not the line written for a stranger", !/I saw we both work fractional/.test(kitNote?.note ?? ""));
    const samNote = await note("mem_robin", { who: `r:${sam.id}` });
    const leeNote = await note("mem_robin", { who: `r:${lee.id}` });
    check("no signal at all: the existing shared-work line, never an invented tie", /I saw we both work fractional/.test(samNote?.note ?? "") && !/We've|We're/.test(`${samNote?.note}${leeNote?.note}`), [samNote?.note, leeNote?.note]);
    check("a tie is a fact in plain words: connected on Merlin first, then LinkedIn, mail, meetings", C.connectTie({ connected: true }) === "We're already connected on Merlin." && C.connectTie({ linkedin: true, since: "2021-03-01" }) === "We've been connected on LinkedIn since 2021." && C.connectTie({ linkedin: true, emails: 3, both: true }) === "We're connected on LinkedIn and have traded emails." && C.connectTie({ emails: 4, both: true, meetings: 2 }) === "We've traded emails and been in meetings together." && C.connectTie({ emails: 1 }) === "We've been in touch by email before." && C.connectTie({ meetings: 2 }) === "We've been in meetings together before." && C.connectTie({ talked: true }) === "We've talked on Merlin before.");
    check("nothing says they know each other: no tie (a saved contact alone, a pending invitation, zero counts)", C.connectTie({}) === null && C.connectTie({ emails: 0, meetings: 0 }) === null && C.connectTie(null) === null && C.connectTie({ linkedin: false, since: "2020-01-01" }) === null);
    check("the note with a tie keeps the owner's closing and the member's name", C.connectDraft("Eric", "Marketing", "Matt", "We've traded emails before.") === "Hi Eric,\n\nWe've traded emails before. I'm on Merlin, where fractionals refer work to each other and collaborate. Want to connect there?\n\nMatt");
    const Pa = await import("../lib/partners.ts");
    check("a message to a member on Merlin leads with the tie, never 'I found you in the directory' for someone they know", /^Hi Eric, We've traded emails before\. Open to swapping notes/.test(Pa.partnerOpener({ first: "Eric", tie: "We've traded emails before." })) && /I found you in Merlin's Fractionals directory/.test(Pa.partnerOpener({ first: "Eric", myTitle: "Fractional CMO" })));
    const [seed2, s2] = await Promise.all([t.loadSeed(), t.loadState()]);
    const page = JSON.stringify([kitNote, samNote]);
    check("a tie says counts and years only: no address, no word of any message", !page.includes(KIT_MAIL) && !/subject|wrote|said/i.test(kitNote?.note ?? "") && !!seed2 && !!s2);
  }

  /* ---------- 4. the email ---------- */
  console.log("\n4. The email");
  {
    const myNote = "Hi Sam,\n\nI saw we both work fractional in RevOps. I'm on Merlin, where fractionals refer work to each other and collaborate. Want to connect there?\n\nRobin";
    const nSam = await note("mem_robin", { who: `r:${sam.id}` });
    check("the preview says why they'd connect: both held seats at Brightloom", nSam?.connect?.reason === "You and Sam both held fractional seats at Brightloom Learning.", nSam?.connect?.reason);
    check("the drafted note names no function Robin doesn't share (Sam is RevOps, Robin Marketing)", !!nSam?.note && nSam.note.startsWith("Hi Sam,") && !/fractional in /.test(nSam.note) && /\n\nRobin$/.test(nSam.note), nSam?.note);
    const nKit = await note("mem_robin", { who: `r:${kit.id}` });
    check("with no tie it names the function they share (Kit and Robin, Marketing): here Kit is in Robin's LinkedIn, so the note says that and the preview's reason keeps the function", !!nKit?.note && /connected on LinkedIn/.test(nKit.note) && /both work fractional in Marketing/.test(nKit.connect?.reason ?? ""), { note: nKit?.note, reason: nKit?.connect?.reason });
    check("the preview shows the subject: who it's from", nSam?.connect?.subject === "Robin Kearney would like to refer you business", nSam?.connect?.subject);
    const before = mails.length;
    await send("mem_robin", { who: `r:${sam.id}`, how: "send", note: myNote });
    const m = mails[before];
    check("one email, to the address Merlin holds", mails.length === before + 1 && m?.to === SAM_MAIL, mails.map((x) => x.to));
    check("the subject says who it's from", m?.subject === "Robin Kearney would like to refer you business", m?.subject);
    check("from Robin Kearney via Merlin", !!m && /Robin Kearney via Merlin/.test(m.from), m?.from);
    check("the member's note, word for word", !!m && m.text.includes("Want to connect there?") && m.html.includes("Want to connect there?"));
    check("why they'd connect, in the email too", !!m && m.text.includes("You and Robin both held fractional seats at Brightloom Learning."), m?.text);
    check("one button, Accept Robin's invite (owner, Dec 16)", !!m && /Accept Robin(&#39;|'|’)s invite/.test(m.html) && m.text.includes(`Accept Robin's invite: ${BASE}/i/`), m?.text);
    check("Don't invite me again in the footer, with List-Unsubscribe", !!m && /Don(&#39;|'|’)t invite me again/.test(m.html) && m.text.includes(`${BASE}/api/grow/stop?i=`) && /api\/grow\/stop\?i=/.test(m.headers["List-Unsubscribe"] ?? "") && m.headers["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click", m?.headers);
    check("site join buttons say Find your way in; member invites say Accept <first>'s invite", Mm.JOIN_WORDS === "Find your way in" && C.CONNECT_WORDS.join === "Find your way in" && Mm.acceptWords("Robin Kearney") === "Accept Robin's invite" && !/COLLAB_WORDS|"See Merlin"/.test(read("lib/growMail.ts")));
    const own = m.text.slice(m.text.indexOf("Robin asked Merlin"));
    check("the email's own words: no em dash, no tool words, Merlin never says we", ![m.subject, own, "You and Robin both held fractional seats at Brightloom Learning."].some((x) => EM_DASH.test(x) || TOOL_WORDS.test(x) || WE.test(x)), own);
    check("the email never names the address in its words", !m.text.replace(`To: ${SAM_MAIL}`, "").includes(SAM_MAIL));
    const locked = await note("mem_robin", { who: `r:${kit.id}` });
    check("a company still locked to the member is never named in the preview", !JSON.stringify(locked).includes("Pinecrest"), locked?.connect?.reason);
    const stop = read("app/api/grow/stop/route.ts");
    check("the stop page: one tap, a plain GET changes nothing", /Don(&#39;|'|’|\\')t invite me again/.test(stop) && !/stopMail\(/.test(stop.slice(stop.indexOf("export async function GET"), stop.indexOf("export async function POST"))));
  }

  /* ---------- 5. pending, the 24-hour resend, the cap of 3 ---------- */
  console.log("\n5. Pending, sending again, the cap");
  {
    const key = `r:${sam.id}`;
    const r1 = await recBy("mem_robin", "Sam Brennick");
    check("after the send: Connection pending, with the date, for Robin", !!r1?.invite?.at && r1.invite.n === 1 && C.connectStage(r1.invite, Date.now()) === "pending", r1?.invite);
    const rMo = await recBy("mem_mo", "Sam Brennick");
    check("Mo, who didn't tap, still sees Connect", !!rMo?.invite && !rMo.invite.at && C.connectStage(rMo.invite, Date.now()) === "new", rMo?.invite);
    const row = (await seatRows("tok-mem_robin")).find((e) => e.id === T.pubId("e_sam_pollen"));
    check("the company page's seat row reads pending too", !!row?.invite?.at && row.invite.n === 1, row?.invite);
    const n1 = await note("mem_robin", { who: key });
    check("within 24 hours: no Send, and the sheet says You can send again tomorrow", !!n1 && !n1.canSend && n1.connect?.limit === "You can send again tomorrow." && n1.connect.stage === "pending", n1?.connect);
    const sent = mails.length;
    check("a second send within 24 hours is refused, whichever way", /You can send again tomorrow\./.test(await refused(() => send("mem_robin", { who: key, how: "send", note: "Hi again" }))) && /You can send again tomorrow\./.test(await refused(() => send("mem_robin", { who: key, how: "copy" }))) && mails.length === sent);
    await later("mem_robin", key, 25 * HOUR);
    const r2 = await recBy("mem_robin", "Sam Brennick");
    check("after 24 hours: Send again", C.connectStage(r2!.invite!, Date.now()) === "again" && /CONNECT_WORDS\.again/.test(ui));
    await send("mem_robin", { who: key, how: "send", note: "Hi Sam, a second note." });
    check("the second send goes", mails.length === sent + 1 && mails[mails.length - 1].to === SAM_MAIL);
    await later("mem_robin", key, 25 * HOUR);
    // The third: the member copies it themselves. It counts as a send.
    const c3 = await send("mem_robin", { who: key, how: "copy" });
    const r3 = await recBy("mem_robin", "Sam Brennick");
    check("a copied note counts as a send: 3 now", !!c3.id && r3?.invite?.n === 3, r3?.invite);
    await later("mem_robin", key, 25 * HOUR);
    const n3 = await note("mem_robin", { who: key });
    check("at 3: You've sent 3, and that's the limit for one person.", C.connectStage(r3!.invite!, Date.now()) === "capped" && n3?.connect?.limit === "You've sent 3, and that's the limit for one person." && !n3.canSend, n3?.connect);
    check("and a fourth is refused, even days later", /You've sent 3, and that's the limit for one person\./.test(await refused(() => send("mem_robin", { who: key, how: "send", note: "Fourth" }))));
    check("the rule replaced one invite a person in 90 days: Mo can still send to Sam", (await note("mem_mo", { who: key }))?.canSend === true);
    check("the limits as words", C.connectLimit("pending") === "You can send again tomorrow." && C.connectLimit("capped") === "You've sent 3, and that's the limit for one person." && C.CONNECT_MAX === 3 && C.CONNECT_GAP_HOURS === 24);
    check("the sheet says the limit at the moment it applies", /\{limit && <span>\{limit\}<\/span>\}/.test(ui));
    // Don't invite me again, from Opal.
    const opal = (await recBy("mem_robin", "Opal Tern"))!;
    await send("mem_robin", { who: `r:${opal.id}`, how: "send", note: "Hi Opal" });
    const s0 = await t.loadState();
    const inv = s0.grow!.invites.find((x) => x.rec === `r:${opal.id}` && x.sent)!;
    check("Don't invite me again acts", (await G.stopMailKnown(inv.id)) === "collab" && (await G.stopMail(inv.id)));
    await later("mem_robin", `r:${opal.id}`, 3 * DAY);
    const op1 = await recBy("mem_robin", "Opal Tern");
    const op2 = await recBy("mem_mo", "Opal Tern");
    check("never after Don't invite me again: no button for Robin or Mo", !op1?.invite && !op2?.invite, { op1: op1?.invite, op2: op2?.invite });
    check("no note, and no send of any kind", (await note("mem_robin", { who: `r:${opal.id}` })) === null && (await refused(() => send("mem_mo", { who: `r:${opal.id}`, how: "copy" }))).length > 0);
  }

  /* ---------- 6. signup through the link ---------- */
  console.log("\n6. Signup and Connected");
  {
    const key = `r:${abby.id}`;
    await send("mem_robin", { who: key, how: "send", note: "Hi Abby,\n\nI saw we both work fractional.\n\nRobin" });
    const mAbby = mails[mails.length - 1];
    check("Abby gets Robin's email at the starter set's address", mAbby?.to === ABBY_MAIL);
    const s1 = await t.loadState();
    const seatInv = (s1.seatInvites ?? []).find((x) => x.by === "mem_robin" && x.engagementId === "e_abby");
    check("the send reuses the seat invite's record on her seat, with Robin's note (a claim connects them)", !!seatInv && /I saw we both work fractional/.test(seatInv.note ?? ""), seatInv);
    // She joins through Robin's link, with another address.
    const joined = await t.joinMember("Abby Fairweather", "abby.personal@fairweather-home.co", t.inviteCode("mem_robin"), "10.42.0.7");
    check("she joins through Robin's code", (await t.loadState()).members.find((m) => m.id === joined.id)?.referredBy === "mem_robin");
    await G.growTick(Date.now(), BASE);
    const s2 = await t.loadState();
    const inv = s2.grow!.invites.find((x) => x.rec === key && x.by === "mem_robin");
    check("the join is matched to Robin's Connect, though she used another address", inv?.joined === joined.id, inv);
    const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]);
    check("connected on Merlin, both ways", L.linksOf(seed, s, { id: "mem_robin" }).has(joined.id) && L.linksOf(seed, s, { id: joined.id }).has("mem_robin"));
    const rA = (await recs("mem_robin")).find((r) => r.name === "Abby Fairweather" || r.memberId === T.pubId(joined.id));
    check("her card reads Connected for Robin", !!rA && (rA.connected === true || (!!rA.invite && C.connectStage(rA.invite, Date.now()) === "connected")), rA && { connected: rA.connected, invite: rA.invite, onMerlin: rA.onMerlin });
    const rAmo = (await recs("mem_mo")).find((r) => r.name === "Abby Fairweather" || r.memberId === T.pubId(joined.id));
    check("not for Mo, who never connected with her", !!rAmo && !rAmo.connected && !rAmo.invite?.connected, rAmo && { connected: rAmo.connected, invite: rAmo.invite });
    const rowA = (await seatRows("tok-mem_robin")).find((e) => e.id === T.pubId("e_abby"));
    check("her seat row on the company reads Connected (or Message, now that she's on Merlin)", !rowA?.invite || rowA.invite.connected === true, rowA?.invite);
    const bell = ((s as { inbox?: Record<string, { id: string; line: string }[]> }).inbox?.mem_robin ?? []).filter((x) => x.id.startsWith("connect-joined:"));
    check("Robin's notification: Abby joined Merlin and is now connected with you", bell.length === 1 && bell[0].line === "Abby joined Merlin and is now connected with you", bell);
    await G.growTick(Date.now() + 1000, BASE);
    const again = (((await t.loadState()) as { inbox?: Record<string, { id: string }[]> }).inbox?.mem_robin ?? []).filter((x) => x.id.startsWith("connect-joined:"));
    check("once only", again.length === 1);
    check("the invite bonus and its notice run as always (the invite loop)", (s.inviteJoins ?? []).some((j) => j.by === "mem_robin" && j.invitee === joined.id));
  }

  /* ---------- 6b. one standing everywhere (QA retest, Dec 17, 2026) ---------- */
  console.log("\n6b. Connected reads the same in the invite search as in the directory");
  {
    const PC = await import("../lib/peersCore.ts");
    // Both in the directory (their own yes), as members who show to each other.
    await T.mutate((s) => {
      for (const id of ["mem_robin", "mem_mo"]) s.profiles[id] = { ...(s.profiles[id] ?? {}), fractionals: true };
    });
    // Robin and Mo are both members, not linked yet: the invite search says On Merlin with Connect.
    const findMo = async () => {
      const r = await P.joinFind("tok-mem_robin", "Mo");
      return r && !("error" in r) ? r.results.find((x) => x.onMerlin && x.name.startsWith("Mo")) : undefined;
    };
    const mo0 = await findMo();
    const note0 = await G.growNote("tok-mem_robin", { email: "mem_mo@example.com" });
    check("not connected: the search and the email match read On Merlin, Connect (standing new)", !!mo0 && PC.standingOf(mo0) === "new" && !mo0.connected && !!note0?.member && PC.standingOf(note0.member) === "new", { mo0, member: note0?.member });
    // The directory's Connected is linksOf (lib/fractionals.ts rec.connected): not linked yet.
    const [sd0, st0] = await Promise.all([t.loadSeed(), t.loadState()]);
    check("the directory's source agrees: not linked", !L.linksOf(sd0, st0, { id: "mem_robin" }).has("mem_mo"));
    // A conversation from Robin, no reply yet: where it stands, never Connect again.
    await T.mutate((s) => {
      const at = new Date(Date.now() - 2 * DAY).toISOString();
      (s.conversations ??= []).push({ id: "cv_rm", a: "mem_robin", b: "mem_mo", about: { companyId: "", engagementId: "" }, kind: "partners", messages: [{ id: "mg_rm", by: "mem_robin", text: "Hi Mo", at }], readAt: { a: at }, createdAt: at } as never);
    });
    const mo1 = await findMo();
    const note1 = await G.growNote("tok-mem_robin", { email: "mem_mo@example.com" });
    check("a conversation: the search and the email match say where it stands (You wrote ...), with its id", !!mo1 && PC.standingOf(mo1) === "talking" && mo1.thread?.id === "cv_rm" && /^You wrote /.test(PC.standingWords(mo1)) && note1?.member?.thread?.id === "cv_rm", { mo1, member: note1?.member });
    // Linked both ways (each in the other's contacts): Connected, in the directory and in the search alike.
    await T.mutate((s) => {
      ((s.grow ??= { invites: [] } as never) as { pairs?: { a: string; b: string; at: string }[] }).pairs ??= [];
      (s.grow as unknown as { pairs: { a: string; b: string; at: string }[] }).pairs.push({ a: "mem_robin", b: "mem_mo", at: new Date().toISOString(), files: true } as never);
    });
    const [sd, st] = await Promise.all([t.loadSeed(), t.loadState()]);
    const linked = L.linksOf(sd, st, { id: "mem_robin" }).has("mem_mo");
    const mo2 = await findMo();
    const note2 = await G.growNote("tok-mem_robin", { email: "mem_mo@example.com" });
    check(
      "connected: the directory says Connected, and so do the invite search and the email match (never Already on Merlin)",
      linked && mo2?.connected === true && PC.standingWords(mo2) === "Connected" && PC.standingWords(mo2, "Already on Merlin") === "Connected" && note2?.member?.connected === true,
      { linked, mo2, member: note2?.member },
    );
    check("both ways: Mo sees Robin Connected too", await (async () => {
      const r = await P.joinFind("tok-mem_mo", "Robin");
      const hit = r && !("error" in r) ? r.results.find((x) => x.onMerlin) : undefined;
      return hit?.connected === true;
    })());
    const sheet = read("app/post/ui3/work/community/InviteSheet.tsx");
    check(
      "the Invite a fractional sheet: every member row goes through the shared standing (MemberAct), never a bare Connect",
      (sheet.match(/<MemberAct m=\{/g) ?? []).length === 2 && !/label="Connect"/.test(sheet) && /if \(!m\.connected\) return <MemberConnect /.test(sheet) && /label="Message"/.test(sheet) && /standingWords\(mailNote\.member, ALREADY\)/.test(sheet) && /standingWords\(p, ALREADY\)/.test(sheet),
    );
    // Owner, Dec 23, 2026: Connect asks to connect, Message opens a chat, Invite emails someone who isn't on Merlin.
    {
      const { connectTaps } = await import("./connect-words");
      const { readdirSync } = await import("node:fs");
      const files = (readdirSync("app", { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx")).map((f) => `app/${f}`);
      const all = files.flatMap((f) => connectTaps(f, read(f)).map((x) => ({ at: `${f}:${x.line}`, ...x })));
      const wrong = all.filter((x) => x.does);
      check("no button that reads Connect opens a chat or sends an email", wrong.length === 0, wrong);
      const asks = all.filter((x) => x.asks).map((x) => x.at.replace(/:\d+$/, ""));
      check("and the ones about people ask on Merlin: the shared button, and Home's answer to a request", ["app/post/InviteOne.tsx", "app/post/ui3/HomeLoop.tsx"].every((f) => asks.includes(f)), asks);
      const says = (code: string) => connectTaps("x.tsx", code).map((x) => x.does ?? "fine").join();
      check(
        "the reading catches it: a chat in the tap, behind a function, behind a sheet, by a default label, and an email",
        says(`const A = () => <button onClick={() => openConversation(ui, id)}>Connect</button>;`) === "a chat" &&
          says(`function A() { const go = async () => { await post({ type: "message.connect" }); }; return <button onClick={go}>Connect with {first}</button>; }`) === "a chat" &&
          says(`function A({ label = "Connect" }) { const [open, setOpen] = useState(false); return <><button onClick={() => setOpen(true)}>{label}</button>{open && <Compose to={x} />}</>; }`) === "a chat" &&
          says(`const A = () => <ConnectButton member={m} label={x ? "Message" : "Connect"} />;`) === "a chat" &&
          says(`function A() { const send = () => sendInvite({ who }); return <button onClick={() => void send()}>{busy ? "Sending" : "Connect"}</button>; }`) === "an email",
      );
      check("and leaves a request, a tool and other words alone", says(`const A = () => <button onClick={() => void connectMember(id)}>Connect</button>;`) === "fine" && says(`const A = () => <button onClick={() => openGoogle()}>Connect</button>;`) === "fine" && says(`const A = () => <button onClick={() => openConversation(ui, id)}>Message</button>;`) === "");
      const other = files.filter((f) => /<ConnectButton member=[^\n]*label="(?:Say hello|Accept|Connect|Invite)"/.test(read(f)));
      check("a chat's button reads Message", other.length === 0 && /label = "Message",/.test(read("app/post/Messages.tsx")), other);
      check("an invite's button reads Invite, then Invite sent", C.CONNECT_WORDS.button === "Invite" && C.CONNECT_WORDS.pending === "Invite sent");
    }
    check("Home's invite search and the invite dialog say Connected the same way", /standingWords\(p, "On Merlin already"\)/.test(read("app/post/ui3/JourneyInvite.tsx")) && /p\.onMerlin && !p\.connected \? \(\s*<MemberConnect m=\{p\}/.test(read("app/post/ui3/JourneyInvite.tsx")) && /<MemberConnect m=\{m\}/.test(read("app/post/ui3/InviteKnown.tsx")) && /st === "connected" \? "Connected" : "Request sent"/.test(read("app/post/InviteOne.tsx")));
    check("the directory reads the same words (standingWords)", /standingWords\(\{ connected: r\.connected, thread: peerBy\.get\(keyOf\(r\)\)\?\.thread \}/.test(read("app/post/fractionals/FractionalsPage.tsx")));
    check("a long title wraps to two lines in the invite rows, never cut to one", /\.jri-row-t span \{[^}]*-webkit-line-clamp: 2;[^}]*\}/.test(read("app/post/ui3/journey.css")) && !/\.jri-row-t span \{[^}]*white-space: nowrap/.test(read("app/post/ui3/journey.css")) && /\.gw-person-t span \{[^}]*-webkit-line-clamp: 2;/.test(read("app/post/ui3/grow.css")) && !/\.gw-person-t span, \.ui3 \.gw-person-t small \{[^}]*nowrap/.test(read("app/post/ui3/grow.css")));
  }

  /* ---------- 7. the copy rules ---------- */
  console.log("\n7. The copy rules");
  {
    const words = [
      ...Object.values(C.CONNECT_WORDS),
      ...Object.values(C.CONNECT_FROM_WORDS),
      C.connectLimit("pending")!,
      C.connectLimit("capped")!,
      C.connectSubject("Robin Kearney"),
      C.connectWhy({ memberFirst: "Abby", sameCos: [], sameFn: "Marketing", sameInd: [] })!,
      C.connectWhy({ memberFirst: "Abby", sameCos: [], sameFn: null, sameInd: ["SaaS"] })!,
      C.connectWhy({ memberFirst: "Abby", sameCos: [], sameCoLocked: true, sameFn: null, sameInd: [] })!,
      G.connectedLine("Abby Fairweather"),
    ];
    check("Connect's words: no em dash, no tool words, Merlin never says we", !words.some((x) => EM_DASH.test(x) || TOOL_WORDS.test(x) || WE.test(x)), words.filter((x) => EM_DASH.test(x) || TOOL_WORDS.test(x) || WE.test(x)));
    // The note is the member's own words (the owner's copy, unchanged), so "we both" is theirs, not Merlin's.
    const strings = [...code(ui).matchAll(/"([^"\n]{12,})"|`([^`\n]{12,})`|>([^<>{}\n]{12,})</g)].map((m) => m[1] ?? m[2] ?? m[3]).filter((x) => !/^[\w-]+( [\w-]+)*$/.test(x) || / /.test(x));
    check("the sheet's words: no em dash, no tool words", !strings.some((x) => EM_DASH.test(x) || TOOL_WORDS.test(x)), strings.filter((x) => EM_DASH.test(x) || TOOL_WORDS.test(x)));
    check("the sheet's own words never say we (the note is the member's)", !strings.filter((x) => !/I saw we both/.test(x)).some((x) => WE.test(x)), strings.filter((x) => !/I saw we both/.test(x) && WE.test(x)));
    check("the owner's note stays as is", C.connectDraft("Abby", "Marketing", "Robin") === "Hi Abby,\n\nI saw we both work fractional in Marketing. I'm on Merlin, where fractionals refer work to each other and collaborate. Want to connect there?\n\nRobin");
    check("nothing is sent until the member taps: the sheet says so, and opening it sends nothing", /Nothing is sent until you tap\./.test(ui));
    const m = await import("../app/post/fractionalsModel.ts");
    check("the filter reads Not on Merlin", m.FX_CHIPS.find((c) => c.key === "off")?.label === "Not on Merlin");
    const fp = read("app/post/fractionals/FractionalsPage.tsx");
    const cp = read("app/post/ui3/work/community/FractionalsView.tsx");
    check("its count shows only when asked for (no whole-dataset totals): on the old look when filtered, on the new one inside All filters", /chipScoped \? <>/.test(fp) && /const chipScoped = viewNow !== "all" \|\| fxAny\(f\)/.test(fp) && /const pickers = useMemo\(\(\) => \(filters \? fxPickers/.test(cp) && /scoped \? `\$\{plural\(all\.length, "fractional"\)\}/.test(cp));
    check("Gmail is read for addresses only, never a message body", !/messages\.get|format=full|payload\.body/.test(read("lib/grow.ts") + read("lib/peers.ts")));
  }

  rmSync(dir, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
});
