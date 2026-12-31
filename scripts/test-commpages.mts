/**
 * Community as one row of tabs (owner, Dec 23, 2026): Messages, Fractionals, Referrals, Pods. Made-up people only.
 *
 *   npx tsx scripts/test-commpages.mts                        in process
 *   COMMPAGES_PORT=7467 npx tsx scripts/test-commpages.mts    and the pages in Chromium at 1440, 390 and 320 (after a build)
 *
 *  1. The cards on Fractionals: who can open a door, in which order, one a person and one a company, never a locked name.
 *  2. Connected: everyone linksOf ties the member to, with the reason said the way round it happened; nobody hidden,
 *     blocked, closed or a test account.
 *  3. "Not now" reads the same as "no answer yet" to the one who asked: data, counts, order and badges, and after
 *     hiding, blocking, and closing and restoring an account.
 *  4. The menu's number is the tabs' numbers added up: messages and referrals waiting, never a request to connect.
 *  5. Old addresses, the bell, emails and Back still land.
 *  6. Every action the pages before had is still reachable.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildWorld } from "./networkWorld.mts";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const dir = mkdtempSync(path.join(tmpdir(), "rn-commpages-"));
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RESEND_API_KEY: "test-key", RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_GOOGLE: "1", RN_PATHS: "on", RN_UI3: "on", RN_BILLING: "1", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_ID_SECRET: "commpages-test-id-secret",
  STRIPE_SECRET_KEY: "sk_test_commpages", STRIPE_WEBHOOK_SECRET: "whsec_commpages", STRIPE_PRICE_MONTH: "price_month_commpages", STRIPE_PRICE_YEAR: "price_year_commpages",
});
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `: ${JSON.stringify(got)?.slice(0, 700)}`}`);
};
/* eslint-disable @typescript-eslint/no-explicit-any */
const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

/* ---------- 1. the cards ---------- */
console.log("\n1. Who can open a door");
{
  const D = await import("../app/post/ui3/work/community/doors.ts");
  let k = 0;
  const rec = (first: string, seats: [string | null, boolean][], o: Record<string, unknown> = {}): any => ({ id: `r${++k}`, memberId: `m_${first}`, onMerlin: true, name: `${first} Madeup`, first, title: "Fractional CFO", fn: "Finance", seats: seats.map(([co, now], i) => ({ id: co ? `s${k}${i}` : undefined, ...(co ? { co } : { tags: ["SaaS"] }), now })), now: seats.filter((s) => s[1]).length, past: seats.filter((s) => !s[1]).length, ...o });
  const x = { targets: new Set(["t1", "t2", "t3", "t4"]), hiring: new Set(["h1", "h2", "t1"]) };
  const said = (rs: any[], y: any = x) => D.doorsOf(rs, y).map((d: any) => `${d.r.first}:${d.co}:${d.kind}:${d.now ? "now" : "past"}`).join(" ");
  check("a seat there now comes before one that ended, a target before a company hiring now", said([rec("Ada", [["t1", false]]), rec("Bea", [["h1", true]]), rec("Cy", [["t2", true]])]) === "Cy:t2:target:now Bea:h1:hiring:now Ada:t1:target:past", said([rec("Ada", [["t1", false]]), rec("Bea", [["h1", true]]), rec("Cy", [["t2", true]])]));
  check("on a tie, someone the member is connected with first", said([rec("Ada", [["t1", true]]), rec("Bea", [["t2", true]], { connected: true })]).startsWith("Bea:"));
  check("one card a person: their best company", said([rec("Ada", [["t1", false], ["t2", true], ["h1", true]])]) === "Ada:t2:target:now");
  check("one card a company: the next person needs another", said([rec("Ada", [["t1", true]], { connected: true }), rec("Bea", [["t1", true], ["h2", false]])]) === "Ada:t1:target:now Bea:h2:hiring:past");
  check("a company that is both a target and hiring is the member's target", said([rec("Ada", [["t1", true]])]) === "Ada:t1:target:now");
  check("three cards at most", D.doorsOf(["t1", "t2", "t3", "t4"].map((c, i) => rec(`P${i}`, [[c, true]])), x).length === 3 && D.DOORS_MAX === 3);
  check("a seat with no dates reads as past", D.doorLine("Ada", "Madeup Freight", D.doorsOf([rec("Ada", [["t1", false]])], x)[0].now) === "Ada worked at Madeup Freight.");
  check("a seat known to be going says is at", D.doorLine("Ada", "Madeup Freight", true) === "Ada is at Madeup Freight now.");
  check("a seat at a locked company (no id on it) makes no card", said([rec("Ada", [[null, true]])]) === "");
  check("a company the member can't name reads as a locked company", D.doorLine("Ada", null, true) === "Ada is at a locked company now.");
  check("never the member, a locked name, someone muted, or someone they can't reach", said([rec("Me", [["t1", true]], { you: true }), rec("Lo", [["t2", true]], { locked: true, name: null }), rec("Mu", [["t3", true]]), rec("No", [["t4", true]], { memberId: undefined, onMerlin: false })], { ...x, muted: new Set(["m_Mu"]) }) === "");
  check("someone not on Merlin who can be invited has a card", said([rec("Ivy", [["t1", true]], { memberId: undefined, onMerlin: false, invite: { path: "x", reach: "ask" } })]) === "Ivy:t1:target:now");
  check("a company that is neither makes no card", said([rec("Ada", [["zz", true]])]) === "");
  const F = src("app/post/ui3/work/community/FractionalsView.tsx");
  check("the headline counts the cards shown", D.doorsHead(3) === "3 fractionals can open doors for you." && D.doorsHead(1) === "1 fractional can open a door for you." && /doors: doors\.length/.test(F));
  check("the member's own clients are neither a target nor hiring here", /if \(r\.own\) continue;/.test(F));
}

/* ---------- the world ---------- */
const st = buildWorld(dir, { export: "classic" }).state as any;
const PEOPLE = { mem_way: "Wynn Waitmade", mem_nay: "Nico Notmade", mem_ask: "Asa Askmade", mem_ref: "Rae Refmade", mem_got: "Gus Gotmade", mem_tea: "Tia Teammade", mem_tme: "Tom Teammade", mem_inv: "Ina Invmade", mem_byi: "Bly Invmade", mem_mut: "Mo Mutmade", mem_hid: "Hal Hidmade", mem_blk: "Bo Blockmade", mem_end: "Enzo Endmade" } as Record<string, string>;
const HUB = "mem_hub";
st.members = Object.entries(PEOPLE).map(([id, name]) => ({ id, name, email: `${id}@example.com`, token: `tok-${id}`, title: "Fractional CMO", at: ago(60) }));
st.seen = { ...(st.seen ?? {}), ...Object.fromEntries([HUB, "mem_jo", "mem_new", ...Object.keys(PEOPLE)].map((id) => [id, new Date().toISOString()])) };
const cos = JSON.parse(readFileSync(path.join(dir, "intel-seed.json"), "utf8")).companies as { id: string }[];
const pass = (id: string, by: string, to: string, d: number, status = "new") => ({ id, by, to, companyId: cos[0].id, from: "record", note: "", at: ago(d), status, opened: false, conversationId: `cv_${id}` });
st.peers = {
  ...(st.peers ?? {}),
  passes: [pass("p_ref", "mem_ref", HUB, 9), pass("p_got", HUB, "mem_got", 8), pass("p_hid", HUB, "mem_hid", 7), pass("p_blk", "mem_blk", HUB, 6, "taken"), pass("p_end", "mem_end", HUB, 6, "taken")],
  teams: [{ id: "t_tea", by: "mem_tea", with: HUB, companyId: cos[0].id, at: ago(5), status: "invited", conversationId: "cv_t1" }, { id: "t_tme", by: HUB, with: "mem_tme", companyId: cos[0].id, at: ago(4), status: "active", conversationId: "cv_t2" }],
  circles: st.peers?.circles ?? [], mutes: st.peers?.mutes ?? {}, seen: st.peers?.seen ?? {},
  invites: [{ id: "iv_1", by: HUB, name: "Ina", at: ago(20), joined: "mem_inv", joinedAt: ago(19) }],
};
st.grow = { ...(st.grow ?? {}), invites: [...(st.grow?.invites ?? []), { id: "gi_1", by: "mem_byi", email: "hub@example.com", at: ago(30), collab: true, joined: HUB, joinedAt: ago(29) }], pairs: [{ a: HUB, b: "mem_mut", at: ago(15), files: true }], noMail: st.grow?.noMail ?? [], cap: st.grow?.cap ?? {}, offer: st.grow?.offer ?? {}, swept: st.grow?.swept ?? {}, mapSeen: st.grow?.mapSeen ?? {} };
st.blocks = { ...(st.blocks ?? {}), mem_blk: [HUB] };
st.profiles = { ...(st.profiles ?? {}), mem_hid: { ...(st.profiles?.mem_hid ?? {}), nameHidden: true } };
st.closures = { ...(st.closures ?? {}), mem_end: { at: ago(1), purgeAt: ago(-29), by: "mem_end" } };
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(st));
globalThis.fetch = (async () => new Response('{"id":"caught"}', { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;

const t = await import("../lib/table.ts");
const T = t.tableInternals;
const G = await import("../lib/grow.ts");
const M = await import("../lib/messages.ts");
const A = await import("../lib/account.ts");
const P = await import("../lib/peers.ts");
const C = await import("../lib/peersCore.ts");
const { linksOf } = await import("../lib/paths/links.ts");
const FR = await import("../lib/fractionals.ts");
const base = "https://post.example.com";
const state = () => t.loadState() as Promise<any>;
const pub = (id: string) => T.pubId(id) as string;
const tok = (id: string) => (id === HUB ? "tok-hub" : `tok-${id}`);
const view = async (id = HUB) => (await P.peersView(tok(id)))!;
const act = (type: string, by: string, to: string) => G.performGrow(tok(by), { type, member: pub(to) }, base).catch((e: Error) => ({ err: e.message }) as any);

const PORT = Number(process.env.COMMPAGES_PORT || 0);
try {
  console.log("\n2. Connected");
  {
    const v = await view();
    const why = (id: string) => v.connected!.find((p) => p.id === pub(id))?.why;
    const line = (id: string) => { const p = v.connected!.find((x) => x.id === pub(id)); return p ? C.connectedLine(p.why, p.first) : null; };
    check("a referral reads the way round it went", line("mem_ref") === "Rae referred you a company" && line("mem_got") === "You referred Gus a company", [line("mem_ref"), line("mem_got")]);
    check("a team-up reads the way round it was asked", line("mem_tea") === "Tia asked you to team up" && line("mem_tme") === "You asked Tom to team up", [line("mem_tea"), line("mem_tme")]);
    check("an invite says who invited whom", line("mem_inv") === "Joined from your invite" && line("mem_byi") === "You joined from their invite", [why("mem_inv"), why("mem_byi")]);
    check("a shared contact says so", line("mem_mut") === "In each other's contacts", why("mem_mut"));
    check("nobody hidden, blocked or closed, though a referral ties them", ["mem_hid", "mem_blk", "mem_end"].every((id) => !why(id)));
    const all = linksOf(await t.loadSeed(), await state(), { id: HUB });
    check("the hidden one is still tied for the paths engine: the list is stricter, not the engine", all.has("mem_hid"));
    const internal = [...Object.keys(PEOPLE), HUB].filter((id) => JSON.stringify(v).includes(`"${id}"`));
    check("no internal id, email or phone is on the page", !internal.length && !/@example\.com|"phone"|"email"/.test(JSON.stringify([v.connected, v.asks, v.asked])), internal);
    check("newest first, each person once", new Set(v.connected!.map((p) => p.id)).size === v.connected!.length && v.connected![0].id === pub("mem_tme"), v.connected!.map((p) => p.first));
    const map = await G.growMap(tok(HUB));
    check("Warm Paths' number is the same list's length", map?.counts.fractionals === v.connected!.length, [map?.counts, v.connected!.length]);
    const them = await view("mem_ref");
    check("the other side reads it from theirs", them.connected!.find((p) => p.id === pub(HUB))?.why === "you-referred");
  }

  console.log("\n3. Not now is told to nobody");
  {
    for (const id of ["mem_way", "mem_nay"]) await M.performMessage(tok(id), { type: "message.connect", memberId: pub(HUB), text: "Hi there" }, base);
    await act("grow.connect", "mem_ask", HUB);
    check("a request to the member waits for their answer, and is not a connection", (await view()).asks!.map((p) => p.first).join() === "Asa" && !(await view()).connected!.some((p) => p.id === pub("mem_ask")));
    const seenBy = async (id: string) => {
      const v = await view();
      const [first, last] = PEOPLE[id].split(" ");
      const fr = await FR.fractionalsView(tok(HUB));
      const all = {
        asked: v.asked!.filter((p) => p.id === pub(id)),
        n: v.asked!.length,
        conn: v.connected!.length,
        asks: v.asks!.length,
        in: v.connected!.some((p) => p.id === pub(id)),
        badge: v.inbox.filter((l) => l.status === "new").length + v.teams.filter((x) => !x.invited && x.status === "invited").length,
        rest: JSON.stringify({ ...v, asked: null, connected: null }).split(pub(id)).length,
        card: (fr?.records ?? []).filter((r: any) => r.memberId === pub(id)),
        bell: ((await state()).inbox?.[HUB] ?? []).filter((e: any) => JSON.stringify(e).includes(first)),
      };
      return JSON.stringify(all).replace(/cv[0-9a-f]{16}/g, "CONV").replace(/"(at|id|pic|n|since)":("[^"]*"|\{[^}]*\})/g, '"$1":0').replaceAll(id, "ID").replaceAll(pub(id), "PUB").replaceAll(first, "FIRST").replaceAll(last, "LAST").replaceAll(`${last[0]}.`, "L.");
    };
    const same = async (when: string) => {
      const [w, n] = [await seenBy("mem_way"), await seenBy("mem_nay")];
      check(`${when}: the page is the same for both`, w === n, [w, n]);
    };
    const order = async () => (await view()).asked!.map((p) => p.first).join();
    await act("grow.connect", HUB, "mem_way");
    await new Promise((ok) => setTimeout(ok, 5));
    await act("grow.connect", HUB, "mem_nay");
    const before = await order();
    await act("grow.connectNo", "mem_nay", HUB);
    await same("after Not now");
    check("the order is by when each was asked, and an answer never moves it", before === "Nico,Wynn" && (await order()) === before, [before, await order()]);
    check("the one who said it no longer has it to answer", !(await view("mem_nay")).asks!.length && (await view("mem_way")).asks!.length === 1);
    check("no word of the answer, or when, is on the page", !/"(no|off|yes|at)"/.test(JSON.stringify((await view()).asked)));
    const round = async (when: string, away: (id: string) => Promise<unknown>, back: (id: string) => Promise<unknown>, who: string[]) => {
      for (const id of who) await away(id);
      await same(`${when}, away`);
      for (const id of who) await back(id);
      await same(`${when}, back`);
      check(`${when}: neither waits any more`, (await order()) === "", await order());
      await T.mutate((s: any) => void s.grow.connects.forEach((x: any) => (x.at = ago(2))));
      await act("grow.connect", HUB, "mem_way");
      await new Promise((ok) => setTimeout(ok, 5));
      await act("grow.connect", HUB, "mem_nay");
      await same(`${when}, asked again`);
      check(`${when}, asked again: the same order`, (await order()) === "Nico,Wynn", await order());
    };
    const set = (id: string, on: boolean) => t.perform(tok(id), { type: "settings", nameHidden: on, tapped: true } as any);
    await round("the two asked hide", (id) => set(id, true), (id) => set(id, false), ["mem_way", "mem_nay"]);
    await round("the one who asked hides", (id) => set(id, true), (id) => set(id, false), [HUB]);
    const block = (on: boolean) => async (id: string) => {
      const c = (await state()).conversations.find((x: any) => [x.a, x.b].includes(HUB) && [x.a, x.b].includes(id));
      return M.performMessage(tok(HUB), { type: "message.block", conversationId: c.id, on } as any, base);
    };
    await round("the one who asked blocks both", block(true), block(false), ["mem_way", "mem_nay"]);
    await round(
      "both close their account, and restore it",
      (id) => A.closeAccount(tok(id), { origin: base }),
      async (id) => T.mutate((s: any) => (delete s.closures[id], T.memberIndexReset(), void (s.members.find((m: any) => m.id === id).token = tok(id)))),
      ["mem_way", "mem_nay"],
    );
    const x = JSON.stringify((await t.exportState()).grow?.connects ?? []);
    check("the export holds neither", !x.includes("mem_way") && !x.includes("mem_nay"));
    const V = src("app/post/ui3/work/community/FractionalsView.tsx");
    check("the page reads both lists from the server's own words, and says Request sent for each", /asked\.map\(\(p\) => person\(p, `Waiting for \$\{p\.first\}`, titleOf\(p\), <span className="cmx-sent">Request sent/.test(V) && !/connects/.test(V));
    check("the server reads asksTo and asksBy, never the kept requests", /asksTo\(x\.s\.grow, x\.me\.id\)/.test(src("lib/peers.ts")) && /asksBy\(x\.s\.grow, x\.me\.id\)/.test(src("lib/peers.ts")) && !/\.connects/.test(src("lib/peers.ts")));
    // Hiding took Asa's request back: they ask again.
    await act("grow.connect", "mem_ask", HUB);
    const got = await act("grow.connect", HUB, "mem_ask");
    const v = await view();
    check("Connect on theirs connects the two, says so, and it leaves Needs your answer", got.connect === "connected" && !v.asks!.length && v.connected!.find((p) => p.id === pub("mem_ask"))?.why === "merlin" && C.connectedLine("merlin", "Asa") === "Connected on Merlin", got);
  }

  console.log("\n4. The numbers on the menu and the tabs");
  {
    const store = await import("../app/post/peersStore.ts");
    const v = await view();
    const home = await P.peersHome(tok(HUB));
    check("referrals waiting: the page and the number read before it opens agree", store.peersWaiting(v) === 2 && (home ? home.leads.filter((l) => l.side === "to-you").length + home.teams.length : 2) === 2, [store.peersWaiting(v), home?.leads.length, home?.teams.length]);
    check("a request to connect is not in the number", store.peersWaiting({ ...v, asks: v.connected } as any) === 2);
    const sh = src("app/post/ui3/Shell.tsx");
    check("Community's number is Messages' and Referrals' added up, from the same two", /community: \{ badge: \(msgBadge \?\? 0\) \+ \(refBadge \?\? 0\) \|\| null \}/.test(sh) && /messages: \{ badge: msgBadge \}/.test(sh) && /referrals: \{ badge: refBadge \}/.test(sh));
    check("the Referrals number is kept over a reload, like the others", /keepCount\(member, "refBadge", refLive\)/.test(sh));
    const nav = await import("../app/post/ui3/navGroups.ts");
    check("one row of tabs, in order", nav.viewsFor("referrals", () => true).map((x: any) => x.label).join("|") === "Messages|Fractionals|Referrals|Pods" && nav.viewsFor("fractionals", () => true).length === 4, nav.viewsFor("referrals", () => true));
  }

  console.log("\n5. Old addresses");
  {
    const { parsePlace } = await import("../app/post/place.ts");
    const me = (await t.buildView(tok(HUB)))!.me;
    const at = (q: string, ui3 = true) => parsePlace(me, q, new Set(), undefined, { ui2: true, ui3 }).p;
    check("Fractionals' old addresses still open Fractionals", ["?p=peers", "?p=peers&who=m_x&first=1", "?p=fractionals", "?p=partners"].every((q) => ["peers", "fractionals", "partners"].includes(at(q) as string)), ["?p=peers", "?p=fractionals", "?p=partners"].map((q) => at(q)));
    check("an email's referral or team opens Referrals", at("?p=peers&lead=p_1") === "referrals" && at("?p=peers&team=t_1") === "referrals" && at("?p=referrals") === "referrals");
    check("the look before keeps them on Fractionals", at("?p=peers&lead=p_1", false) === "peers");
    check("Messages, Pods and a request to connect keep theirs", at("?p=messages") === "messages" && at("?p=pods") === "pods" && at("?p=peers&conn=1") === "peers");
    const bell = src("app/post/shell/Bell.tsx");
    check("the bell opens Referrals for a referral or a team, and Connected for a request", /q\.get\("conn"\) \? \{ view: "connected" \}/.test(bell) && /referralsPage\(ui\.me\)/.test(bell) && /openShellPage\(ui3 \? "referrals" : "peers"\)/.test(src("app/post/TradingPost.tsx")) && /href: "\/\?p=peers&conn=1"/.test(src("lib/connectAsk.ts")));
    check("Home's cards and a team's page open Referrals", (src("app/post/HomePeers.tsx").match(/referralsPage\(ui\.me\)/g) ?? []).length === 2 && /referralsPage\(ui\.me\)/.test(src("app/post/PeerSheets.tsx")));
    check("Warm Paths' connected number opens the Connected list", /openPeersAt\(\{ view: "connected" \}\), c\.openPage\("peers"\)/.test(src("app/post/ui3/Network.tsx")));
  }

  console.log("\n6. No action lost");
  {
    const F = src("app/post/ui3/work/community/FractionalsView.tsx");
    const R = src("app/post/ui3/work/community/ReferralsView.tsx");
    const X = src("app/post/fractionals/FractionalsPage.tsx");
    const has = (name: string, where: string, ...re: RegExp[]) => check(name, re.every((r) => r.test(where)), re.filter((r) => !r.test(where)).map(String));
    has("Fractionals: Message, Connect or See who, See card", F, /<ConnectButton member=/, /<RowAction r=\{r\}/, /See card/);
    has("Fractionals: Refer it, Team up and Unmute are on the card", X, /<PassButtonFor r=\{r\} className="btn fy-btn-line fy-big"/, /Team up on a company/, /Unmute \{fnm\}/);
    has("Fractionals: Write your own note is under the card", F, /<OwnNote r=\{openRec\}/, /<ConnectWrite p=/);
    has("Fractionals: Connect with a member asks on Merlin, never by email", F, /connectMember\(id\)/, /<MemberConnect id=\{openRec\.memberId\}/);
    has("Fractionals: every filter, with its count", F, /FX_CHIPS\.filter/, /fxPickers\(textRecs, viewNow, ctx, true\)/, /fn: "Function", level: "Level", industry: "Industry they serve", region: "Region they serve"/);
    has("Fractionals: Invite, Your card, Muted, How credits work, the first card's Show me companies", F, /<InviteSheetBody \/>/, /<YourCard me=/, /<MutedList list=/, /<HowCredits \/>/, /Show me companies/);
    has("Referrals: Take it, Not for me with its reason, Open pipeline, Thank", R, />\s*Take it\s*</, /<NotForMe /, /Open pipeline/, /Thank \$\{l\.who\.first\}/);
    has("Referrals: Team up, Not now, the team space", R, />\s*Team up\s*</, />\s*Not now\s*</, /See team space/);
    has("Referrals: Refer a company, Message, Turn off, Send new link, See all, the limit when it applies", R, /<PassSheet from="record"/, /peer\.linkOff/, /peer\.linkAgain/, /See all/, /peers\.passesLeft <= 3/);
    has("Referrals: partners, the circle and the teams open in place", R, /<Partners groups=/, /<CircleSection /, /<Teams teams=/, /<InviteConnect e=/, /See partners/);
    const HD = await import("../app/post/ui3/work/community/heads.ts");
    const l = (first: string) => ({ who: { first } });
    const h = (x: any) => HD.referralsHead({ leads: [], asks: [], taken: null, ...x });
    check("Referrals' headline says what waits, then what was taken, then that nothing does", h({ leads: [l("Ada")] }) === "Ada referred a company to you." && h({ leads: [l("Ada"), l("Bea")] }) === "2 companies were referred to you." && h({ taken: { name: "Madeup Freight", kind: null } }) === "Madeup Freight is in your pipeline." && h({ asks: [{ with: { first: "Cy" } }] }) === "Cy wants to pitch with you." && h({}) === "No referrals are waiting for you.");
    check("You referred says what paid, else how many went", HD.referredHead([{ credited: 5, who: { first: "Ada" }, at: ago(1) } as any], 2) === "Ada took your referral. You earned 5 credits." && HD.referredHead([], 2) === "You referred 2 companies." && HD.referredHead([], 0) === "Refer a company that isn't your fit.");
    const fh = (x: any) => HD.fractionalsHead({ view: "all", doors: 0, rows: 9, scoped: false, connected: 2, ...x });
    check("Fractionals' headline is true for what is on the page", fh({}) === "Meet other fractionals." && fh({ doors: 2 }) === "2 fractionals can open doors for you." && fh({ view: "same", scoped: true, doors: 2 }) === "9 fractionals work with your kind of company." && fh({ view: "know", scoped: true, rows: 1 }) === "1 fractional is in your contacts." && fh({ scoped: true, rows: 0 }) === "Meet other fractionals." && fh({ view: "connected" }) === "You're connected with 2 fractionals." && fh({ view: "connected", connected: 0 }) === "You're not connected with a fractional yet.");
  }
  if (PORT) await browser();
  else console.log("SKIP the pages in Chromium: set COMMPAGES_PORT (after a build)");
} finally {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* the server that just stopped may still be writing there */
  }
}

/* ---------- 7. the pages, in Chromium ---------- */
async function browser() {
  console.log("\n7. The pages");
  const { createRequire } = await import("node:module");
  const H = await import("./homeLoopWorld.mts");
  const served = path.join(dir, "served");
  mkdirSync(served, { recursive: true });
  const t0 = Date.now();
  H.writeWorld(served, t0);
  const f = path.join(served, "intel.json");
  const s = JSON.parse(readFileSync(f, "utf8"));
  const me = H.ID.LONG;
  const iso = (d: number) => new Date(t0 - d * 86_400_000).toISOString();
  const p1 = (id: string, by: string, to: string, companyId: string, d: number, status: string, note: string) => ({ id, by, to, companyId, from: "record", note, at: iso(d), status, opened: true, conversationId: `cv${id}`, ...(status === "taken" ? { answeredAt: iso(d - 0.1), paid: true } : {}) });
  s.peers.passes = [p1("lpmaya", "mem_loop_maya", me, "c_lpbrightline", 1, "new", "They need a sales lead before marketing."), p1("lpowen", me, "mem_loop_owen", "c_lpporthaven", 6, "taken", "Needs a finance lead.")];
  s.peers.teams = [];
  s.grow ??= {};
  s.grow.connects = [{ by: me, to: "mem_loop_dana", at: iso(21), yes: iso(20) }, { by: "mem_loop_leah", to: me, at: iso(1) }, { by: "mem_loop_theo", to: me, at: iso(2) }];
  // Casey is connected with nobody, and has two members in their own contacts: Maya chose her full name, Dana has not chosen.
  const own = s.paths[H.ID.CAL].linkedin;
  const inFile = (name: string, c: string, p: string) => ({ f: name.split(" ")[0], l: name.split(" ")[1], c, p, d: "2024-02-02", u: `${name.split(" ")[0].toLowerCase()}-in-file` });
  s.paths[H.ID.CAL] = { ...s.paths[H.ID.CAL], linkedin: { ...own, rows: [...own.rows, inFile("Maya Chenmade", "Brightline Health", "Fractional CMO"), inFile("Dana Whitmade", "Halcyon Freight", "Fractional CFO")] } };
  for (const id of ["mem_loop_theo"]) delete s.profiles[id].fractionals;
  // Dana (said yes to the member's request) and Leah (a request that waits) wrote to the member and have not chosen how their names show.
  for (const id of ["mem_loop_dana", "mem_loop_leah"]) delete s.profiles[id].fractionals;
  const people = JSON.parse(readFileSync(path.join(served, "intel-seed.json"), "utf8")).members;
  const whole = (id: string) => people.find((m: any) => m.id === id).name as string;
  const NAMES = { dana: whole("mem_loop_dana"), leah: whole("mem_loop_leah").replace(/ (\S)\S*$/, " $1.") };
  writeFileSync(f, JSON.stringify(s));
  const BASE = `http://localhost:${PORT}`;
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production", TZ: "UTC", ...H.worldEnv(served, BASE) } as any;
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: "ignore" });
  const req = createRequire(import.meta.url);
  const pw = (() => {
    try {
      return req("playwright");
    } catch {
      return req(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
    }
  })();
  let b: any;
  try {
    let up = false;
    for (let i = 0; i < 120 && !up; i++) (await new Promise((r) => setTimeout(r, 500)), (up = await fetchReal(`${BASE}/api/health`)));
    check("the server started", up);
    b = await pw.chromium.launch();
    for (const [w, h] of [[1440, 900], [390, 844], [320, 700]] as const) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, timezoneId: "UTC", ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) });
      await ctx.addInitScript("window.__name = (f) => f;");
      await ctx.addCookies([{ name: "rn_table", value: H.TOK.LONG, url: BASE }]);
      const p = await ctx.newPage();
      const errs: string[] = [];
      p.on("pageerror", (e: Error) => errs.push(e.message));
      const go = async (q: string, wait: string) => {
        await p.goto(`${BASE}/${q}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
        await p.locator(wait).first().waitFor({ timeout: 60_000 });
      };
      const h1 = async () => (await p.locator("main h1").first().innerText()).trim();
      const fits = async (where: string) => check(`${w}: nothing on ${where} is wider than the page`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll<HTMLElement>("main .cmx-card, main .cmx-list, main .cmx-find, main h1")].every((e) => e.getBoundingClientRect().right <= window.innerWidth + 1)));
      await go("?p=peers", "[data-door]");
      const doors = await p.locator("[data-door]").count();
      // One column, and the cards came after the people: they stand under people already on screen, and the headline stays the line it was.
      const under = w < 1000 && (await p.evaluate(() => !!(document.querySelector("[data-fx-list]")!.compareDocumentPosition(document.querySelector("[data-doors]")!) & Node.DOCUMENT_POSITION_FOLLOWING)));
      check(`${w}: the headline counts the cards${under ? ", or stays as it was over people already there" : ""}`, (await h1()) === (under ? "Meet other fractionals." : doors === 1 ? "1 fractional can open a door for you." : `${doors} fractionals can open doors for you.`) && doors <= 3, [doors, await h1(), under]);
      check(`${w}: one lime button on the page`, (await p.locator("main .m-btn-primary:visible").count()) === 1);
      await fits("Fractionals");
      const tabs = await p.locator(".u3-views [data-view]").evaluateAll((els: HTMLElement[]) => els.map((e) => [e.dataset.view, Number(e.innerText.match(/\d+/)?.[0] ?? 0)] as [string, number]));
      check(`${w}: Messages, Fractionals, Referrals, Pods over the page`, tabs.map((x: any) => x[0]).join() === "messages,fractionals,referrals,pods", tabs);
      if (w === 1440) {
        await p.waitForFunction(() => /1/.test(document.querySelector<HTMLElement>('.u3-views [data-view="referrals"]')?.innerText ?? ""), null, { timeout: 15_000 }).catch(() => undefined);
        const n = await p.evaluate(() => {
          const num = (e: Element | null) => Number((e as HTMLElement | null)?.innerText.match(/\d+/)?.[0] ?? 0);
          return { menu: num([...document.querySelectorAll("nav a, aside a")].find((a) => /^\s*Community/.test((a as HTMLElement).innerText)) ?? null), m: num(document.querySelector('.u3-views [data-view="messages"]')), r: num(document.querySelector('.u3-views [data-view="referrals"]')) };
        });
        check("1440: Community's number is Messages' and Referrals' added up", n.r === 1 && n.menu === n.m + n.r, n);
      }
      await p.locator('[data-fx-view="connected"]').click();
      await p.locator("[data-conn]").first().waitFor();
      const inTab = Number((await p.locator('[data-fx-view="connected"]').innerText()).match(/\((\d+)\)/)?.[1]);
      check(`${w}: Connected (N) is its rows, and the headline says it`, inTab === (await p.locator('[data-conn="connected"] li').count()) && (await h1()).includes(`connected with ${inTab} fractional`), [inTab, await h1()]);
      const dana = await p.locator('[data-conn="connected"] li', { hasText: whole("mem_loop_dana") }).innerText();
      check(`${w}: a connected row says their title, as the All list does`, /Fractional CFO/.test(dana) && /Connected on Merlin/.test(dana), dana);
      check(`${w}: a request waits on top, with nothing under Waiting to show`, (await p.locator("[data-conn]").first().getAttribute("data-conn")) === "asks" && (await p.locator('[data-conn="waiting"]').count()) === 0 && /Leah wants to connect/.test(await p.locator('[data-conn="asks"]').innerText()));
      await fits("Connected");
      await p.locator("[data-fx-filters]").click();
      check(`${w}: All filters opens every filter`, (await p.locator("[data-fx-chip]").count()) >= 8 && (await p.locator("[data-fx-pick]").count()) > 2);
      await p.keyboard.press("Escape");
      await p.locator("[data-fx-chip]").first().waitFor({ state: "detached", timeout: 15_000 });
      // Closing it steps the address back; the next page waits for that.
      await p.waitForTimeout(500);
      await go("?p=peers&lead=lpmaya", "[data-lead]");
      check(`${w}: a referral's old address opens Referrals`, (await h1()) === "Maya referred a company to you.", await h1());
      await fits("Referrals");
      for (const [way, inside] of [["partners", ".cm-pcard, .cmx-mut"], ["circle", ".pe-circle"]] as const) {
        await p.locator(`[data-way="${way}"] .cmx-go button`).click();
        check(`${w}: ${way} opens in place`, (await p.locator(`[data-way="${way}"] .cmx-in :is(${inside})`).count()) > 0);
      }
      await fits("Referrals, opened");
      if (w === 320) {
        await p.locator("[data-lead]").getByRole("button", { name: "Take it" }).click();
        await p.getByRole("button", { name: "Open pipeline" }).waitFor({ timeout: 15_000 });
        check("Take it: in the pipeline, with Open pipeline and Thank Maya", /is in your pipeline\.$/.test(await h1()) && (await p.getByRole("button", { name: "Thank Maya" }).count()) === 1, await h1());
        await go("?p=peers&conn=1", '[data-conn="asks"]');
        const asks = p.locator('[data-conn="asks"] li');
        await asks.filter({ hasText: "Leah" }).getByRole("button", { name: "Not now" }).click();
        await asks.filter({ hasText: "Leah" }).waitFor({ state: "detached", timeout: 15_000 });
        check("Not now takes the request off the page", !/Leah/.test(await p.locator(".cmx-conn").innerText()));
        // Theo has not chosen how his name shows: short while he asks, in full from the yes on.
        const theo = whole("mem_loop_theo");
        const card = async () => {
          await p.locator(".cmx-conn .cmx-open", { hasText: "Theo" }).first().click();
          const t = await p.getByRole("dialog").first().innerText();
          await p.keyboard.press("Escape");
          await p.waitForTimeout(500);
          return t;
        };
        const was = await card();
        await asks.filter({ hasText: "Theo" }).getByRole("button", { name: /^Connect/ }).click();
        const now = await p.locator('[data-conn="connected"] li', { hasText: theo }).first().waitFor({ timeout: 15_000 }).then(() => true, () => false);
        const after = now ? await card() : "";
        check("a yes turns Theo G. into his full name, on the list and on his card", was.includes("Theo G.") && !was.includes(theo) && now && after.includes(theo), { was: was.slice(0, 80), now, after: after.slice(0, 80) });
      }
      if (w === 1440) {
        // A wide monitor: one, two or three cards fill the row, never an empty column (owner's rule on card rows).
        await p.setViewportSize({ width: 2560, height: 1300 });
        await go("?p=peers", "[data-door]");
        const fills = async (n: number) =>
          p.evaluate((n: number) => {
            const row = document.querySelector<HTMLElement>("[data-doors]")!;
            const first = row.querySelector("[data-door]")!;
            const had = row.innerHTML;
            row.replaceChildren(...Array.from({ length: n }, () => first.cloneNode(true)));
            row.dataset.n = String(n);
            const r = row.getBoundingClientRect();
            const cards = [...row.children].map((c) => c.getBoundingClientRect());
            const ok = cards.length === n && Math.abs(cards[0].left - r.left) < 2 && Math.abs(cards[n - 1].right - r.right) < 2 && new Set(cards.map((c) => Math.round(c.top))).size === 1;
            const wide = [...document.querySelectorAll("main .cmx-list")].every((l) => Math.abs(l.getBoundingClientRect().right - r.right) < 2);
            row.innerHTML = had;
            return ok && wide;
          }, n);
        for (const n of [1, 2, 3]) check(`2560: ${n} door card${n > 1 ? "s fill" : " fills"} the row`, await fills(n));
        await go("?p=referrals", "[data-lead]");
        await p.locator('[data-way="partners"] .cmx-go button').click();
        await p.locator(".cm-partners .cm-pcard").first().waitFor({ timeout: 15_000 });
        for (const n of [1, 2, 3]) {
          const ends = await p.evaluate((n: number) => {
            const row = document.querySelector<HTMLElement>(".cm-partners")!;
            const first = row.firstElementChild!;
            const had = row.innerHTML;
            row.replaceChildren(...Array.from({ length: n }, () => first.cloneNode(true)));
            const out = { row: Math.round(row.getBoundingClientRect().right), last: Math.round(row.lastElementChild!.getBoundingClientRect().right) };
            row.innerHTML = had;
            return out;
          }, n);
          check(`2560: ${n} referral partner${n > 1 ? "s fill" : " fills"} the row`, Math.abs(ends.row - ends.last) < 2, ends);
        }
        await p.setViewportSize({ width: w, height: h });
      }
      if (w !== 320) {
        // Nobody connected yet: people the member knows, in their contacts first, each with Connect.
        const z = await b.newContext({ viewport: { width: w, height: h }, timezoneId: "UTC", ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) });
        await z.addInitScript("window.__name = (f) => f;");
        await z.addCookies([{ name: "rn_table", value: H.TOK.CAL, url: BASE }]);
        const zp = await z.newPage();
        await zp.goto(`${BASE}/?p=peers&conn=1`, { waitUntil: "domcontentloaded" });
        await zp.locator('[data-conn="known"] li').first().waitFor({ timeout: 60_000 });
        // The once-only offer to invite people from their file may open over the page: closed, as a member would.
        await zp.locator(".gw-scrim").waitFor({ timeout: 6_000 }).then(() => zp.keyboard.press("Escape"), () => undefined);
        await zp.locator(".gw-scrim").waitFor({ state: "detached" });
        const rows = () => zp.locator('[data-conn="known"] li').evaluateAll((els: HTMLElement[]) => els.map((e) => ({ name: e.querySelector(".cmx-open")!.textContent!.trim(), pill: e.querySelector(".cmx-pill")?.textContent ?? "", act: e.querySelector(".cmx-go")!.textContent!.trim(), top: Math.round(e.getBoundingClientRect().top) })));
        const first = await rows();
        const inContacts = first.filter((x: any) => x.pill === "In your contacts");
        check(`${w}: nobody connected yet lists up to 5 people they know, in their contacts first, each with Connect`, first.length >= 2 && first.length <= 5 && inContacts.length === (w === 1440 ? 2 : 1) && first.slice(0, inContacts.length).every((x: any) => x.pill === "In your contacts") && first.every((x: any) => /^Connect/.test(x.act)), first);
        if (w === 1440) {
          check("1440: Dana has not chosen, so she shows short beside Maya in full", first.some((x: any) => x.name === "Dana W.") && first.some((x: any) => x.name === whole("mem_loop_maya")), first);
          await zp.locator('[data-conn="known"] li', { hasText: "Dana W." }).getByRole("button", { name: /^Connect/ }).click();
          await zp.locator('[data-conn="known"] li', { hasText: "Dana W." }).getByText("Request sent").waitFor({ timeout: 15_000 });
          const then = await rows();
          check("1440: asked, the row says Request sent where it stands, still short, and no other row moves", then.map((x: any) => x.name).join() === first.map((x: any) => x.name).join() && then.every((x: any, i: number) => Math.abs(x.top - first[i].top) < 2) && (await zp.locator('[data-conn="waiting"]').count()) === 0, then);
        } else check(`${w}: the one asked before waits under it, still by the short name`, /Waiting for Dana/.test(await zp.locator('[data-conn="waiting"]').innerText()) && !(await zp.locator("main").innerText()).includes(whole("mem_loop_dana")));
        await z.close();
        for (const [k, name] of Object.entries(NAMES)) {
          // The same address again counts as a reload, and a phone then keeps the conversation open: each starts from the list.
          await p.goto("about:blank");
          await go("?p=messages", ".ms2-rows");
          const row = p.locator(".ms2-rows button", { hasText: name }).first();
          await row.waitFor({ timeout: 15_000 }).catch(() => undefined);
          const list = (await row.count()) > 0;
          await p.locator("button.ms2-find").click();
          await p.locator(".ms2-qs input").fill(name.split(" ")[0]);
          const found = await p.locator('.ms2-qs [role="option"]', { hasText: name }).first().waitFor({ timeout: 10_000 }).then(() => true, () => false);
          await p.keyboard.press("Escape");
          await p.locator(".ms2-qs").waitFor({ state: "detached" });
          await p.waitForTimeout(500);
          await row.click();
          const thread = await p.locator(".ms2-th .ms2-who", { hasText: name }).first().waitFor({ timeout: 10_000 }).then(() => true, () => false);
          const about = p.getByRole("button", { name: `About ${name.split(" ")[0]}` });
          if ((await p.locator(".ms2-dt").count()) === 0) await about.click();
          const details = await p.locator(".ms2-dt .ms2-who", { hasText: name }).first().waitFor({ timeout: 10_000 }).then(() => true, () => false);
          const last = whole(`mem_loop_${k}`).split(" ").pop()!;
          const said = (await p.locator("body").innerText()).includes(last);
          check(`${w}: Messages names ${name} the same in the list, find, the conversation and the details`, list && found && thread && details && said === (k === "dana"), { list, found, thread, details, said });
        }
      }
      check(`${w}: no page errors`, !errs.length, errs);
      await ctx.close();
    }
  } finally {
    await b?.close();
    server.kill("SIGTERM");
  }
}
function fetchReal(url: string): Promise<boolean> {
  return import("node:http").then(({ get }) => new Promise((ok) => get(url, (r) => (r.resume(), ok(r.statusCode === 200))).on("error", () => ok(false))));
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
