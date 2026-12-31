/**
 * Inviting a fractional the member knows, email first (owner, Dec 23, 2026: a friend with no address on file only had
 * "Invite on LinkedIn", which copied a note silently and opened LinkedIn):
 *
 *   in process   an address with no name beside it joins the one person whose full name it spells, a shared or first name is
 *                asked, the most recent of several is used and can be switched; LinkedIn links that never land on its home
 *                page; a typed address sends the invite by its rules, and goes on Merlin's record of the person tapped, with a
 *                credit only when one is earned, never for someone on no record or at a company the member can't open
 *   in a browser at 390 and 1280: the search, the field in the row, sent, a bad address, a member's address, several
 *                addresses, the LinkedIn sheet up to "I sent it", and Connect with no address on file
 *
 *   npx tsx scripts/test-invitenow.mts                                        in process
 *   npm run build && INVITENOW_PORT=7391 npx tsx scripts/test-invitenow.mts   both
 *   INVITENOW_SHOTS=<dir>   a picture of each state     INVITENOW_W=390   that width
 *
 * Every person and company is made up, and every email is caught here: none is ever sent.
 */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildWorld, nameOf } from "./networkWorld.mts";
import { stopServer } from "./testServer.mjs";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.INVITENOW_PORT ?? 0);
const SHOTS = process.env.INVITENOW_SHOTS ?? "";
const WIDTHS = (process.env.INVITENOW_W ?? "390,1280").split(",").map(Number);
const DAY = 86_400_000;
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/[^\n]*$/gm, "");
const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();

const dir = mkdtempSync(path.join(tmpdir(), "rn-invitenow-"));
for (const k of ["RN_EMAIL_API_URL", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ADMIN_EMAILS", "RN_GRANOLA", "RN_INTEL_SEED_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
const envOf = (d: string, base: string): Record<string, string> => ({
  RN_DATA_DIR: d, RN_INTEL_SEED: path.join(d, "intel-seed.json"), RN_PUBLIC_URL: base, RN_LOGO_LOOKUP: "off", RESEND_API_KEY: "test-key", RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_GOOGLE: "1", RN_PATHS: "on", RN_UI3: "on", RN_BILLING: "1", RN_FREE_COMPANY: "off", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_STARTER_CREDITS: "25", RN_ID_SECRET: "invitenow-test-id-secret",
  STRIPE_SECRET_KEY: "sk_test_invitenow", STRIPE_WEBHOOK_SECRET: "whsec_test_invitenow", STRIPE_PRICE_MONTH: "price_month_invitenow", STRIPE_PRICE_YEAR: "price_year_invitenow",
});
Object.assign(process.env, envOf(dir, "https://post.example.com"));

/** Seat holders on Merlin's record with no address anywhere, on the member's LinkedIn file by profile link. */
const HOLD = (k: number) => nameOf(1000 + k);
const MADE = "Fairmade";
const NAMELESS = 40;
/** The connected member's world (networkWorld.mts), with the people this suite is about. */
function world(d: string) {
  const w = buildWorld(d, { export: "classic" });
  const st = w.state as any;
  const li = st.paths.mem_hub.linkedin.rows;
  const add = (f: string, u: string, o: Record<string, string> = {}) => li.push({ f, l: MADE, u, d: ago(200).slice(0, 10), p: "Fractional CMO", c: `${f} Advisory`, ...o });
  add("Juno", "juno-fairmade");
  add("Wren", "wren-fairmade");
  add("Oda", "oda-fairmade");
  add("Sol", "sol-fairmade-1");
  add("Sol", "sol-fairmade-2", { p: "Fractional CFO" });
  add("Kit", "kit-fairmade");
  add("Nell", "nell-fairmade");
  add("José", "jos%C3%A9-fairmade");
  const loose = (email: string, o: Record<string, unknown> = {}) => ({ key: email, email, meetings: 2, last: ago(20), src: ["calendar"], domain: email.split("@")[1], ...o });
  st.network.mem_hub.cal.loose.push(
    loose("wren.fairmade@wrenworks.example.com"),
    loose("odafairmade@odaworks.example.com"),
    loose("sol.fairmade@solworks.example.com"),
    loose("kit@kitworks.example.com"),
    loose("nell.fairmade@nellnew.example.com", { last: ago(4) }),
  );
  st.network.mem_hub.con.loose.push(loose("nell@nellold.example.com", { name: "Nell Fairmade", last: ago(700), meetings: 9, src: ["contacts"] }));
  // People on their LinkedIn file met once or twice, whose calendar entry has an address and no name.
  let n = 0;
  for (let i = 0; i < 620 && n < NAMELESS; i++) {
    const r = li[i];
    if (!/Fractional|Interim|Part-time|On-demand|Outsourced/.test(r.p ?? "") || r.e) continue;
    st.network.mem_hub.cal.loose.push(loose(`${r.f}.${r.l}@guest${n}.example.com`.toLowerCase(), { last: ago(30 + n) }));
    n++;
  }
  // Members the hub knows: by their profile link (another address), by the seat they hold, by their address; one out of
  // view, one who blocked the hub, and one who only shares a name with somebody on the LinkedIn file.
  const mem = (id: string, name: string, email: string) => ({ id, name, email, token: `tok-${id}`, title: "Fractional CMO", at: ago(30) });
  st.members = [
    mem("mem_lia", "Lia Linkmade", "lia@signin.example.com"),
    mem("mem_seat", HOLD(30), "holder.thirty@signin.example.com"),
    mem("mem_abe", "Abe Addressmade", "abe@abeworks.example.com"),
    mem("mem_hid", "Hedda Hiddenmade", "hedda@heddaworks.example.com"),
    mem("mem_blk", "Bo Blockmade", "bo@boworks.example.com"),
    mem("mem_same", "Sam Samename", "sam@signin.example.com"),
  ];
  const seenNow = Object.fromEntries(["mem_hub", "mem_jo", "mem_new", ...st.members.map((m: any) => m.id)].map((id) => [id, new Date().toISOString()]));
  st.seen = { ...(st.seen ?? {}), ...seenNow };
  st.profiles = { ...(st.profiles ?? {}), mem_lia: { linkedin: "https://www.linkedin.com/in/lia-linkmade" }, mem_hid: { nameHidden: true }, mem_abe: { onboarded: true, title: "Fractional CMO" } };
  st.blocks = { mem_blk: ["mem_hub"] };
  li.push({ f: "Lia", l: "Linkmade", u: "lia-linkmade", d: ago(90).slice(0, 10), p: "Fractional CMO", c: "Lia Advisory" });
  li.push({ f: "Sam", l: "Samename", u: "another-sam", d: ago(90).slice(0, 10), p: "Fractional CMO", c: "Sam Advisory" });
  for (const [name, email] of [["Abe Addressmade", "abe@abeworks.example.com"], ["Hedda Hiddenmade", "hedda@heddaworks.example.com"], ["Bo Blockmade", "bo@boworks.example.com"]]) st.network.mem_hub.con.loose.push({ key: email, email, name, title: "Fractional CMO", meetings: 0, last: ago(50), src: ["contacts"], domain: email.split("@")[1] });
  // Three seats whose holder's name comes from public profiles, as Merlin's seat scan finds them: a claim link opens those.
  const sf = path.join(d, "intel-seed.json");
  const sd = JSON.parse(readFileSync(sf, "utf8"));
  for (const e of sd.engagements) if (["e_w0", "e_w26", "e_w29"].includes(e.id)) e.holderFrom = "public profile";
  writeFileSync(sf, JSON.stringify(sd));
  // Jo is past set-up, with a target from before today: their Home is the daily loop.
  st.pipeline = { ...(st.pipeline ?? {}), mem_jo: { entries: [{ id: "d_jo", companyId: "c_w1", stage: "reach", channel: "email", to: {}, source: "manual", dates: { reach: ago(10) }, via: {}, due: null, follow: 0, lastOut: ago(10), seen: {}, notes: [], log: [] }], intros: [] } };
  const pro = { trialStartedAt: ago(90), trialEndsAt: ago(69), proUntil: ago(-20), interval: "month", paidSince: ago(69), notices: { trialEndedSeen: ago(60), proWelcomeSeen: ago(60) } };
  st.billing = { members: { mem_hub: pro, mem_jo: pro, mem_new: { trialStartedAt: ago(40), trialEndsAt: ago(19), notices: { trialEndedSeen: ago(18) } } }, events: [], payments: [], ended: [] };
  writeFileSync(path.join(d, "intel.json"), JSON.stringify(st));
  return w;
}

const realFetch = globalThis.fetch;
async function rules() {
  world(dir);
  const mails: { to: string; from: string; html: string }[] = [];
  /** Every request out, by address: Slack or anything else would show here. */
  const calls: string[] = [];
  globalThis.fetch = (async (u: RequestInfo | URL, i?: RequestInit) => {
    calls.push(String(u));
    if (String(u) === "https://api.resend.com/emails") {
      const b = JSON.parse(String(i?.body ?? "{}"));
      mails.push({ to: b.to[0], from: b.from, html: b.html });
    }
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  const t = (await import("../lib/table.ts")) as any;
  const G = await import("../lib/grow.ts");
  const K = await import("../lib/growCandidates.ts");
  const L = await import("../lib/linkedinLink.ts");
  const T = t.tableInternals;
  const { nameKey } = await import("../lib/personName.ts");
  const base = "https://post.example.com";
  const known = async (tok = "tok-hub") => (await G.knownInvite(tok))!;
  const row = async (name: string) => (await known()).people.filter((x) => x.name === name);
  const act = (a: Record<string, unknown>, tok = "tok-hub") => G.performGrow(tok, { type: "grow.invite", how: "send", ...a } as any, base).then((r) => r, (e: Error) => ({ err: e.message }) as any);

  console.log("\n1. The address the member already has");
  const merge = (people: any[]) => K.mergePeople(people, { nowMs: Date.now(), self: "owen.hub@example.com" });
  const li = (name: string, slug: string) => ({ src: "linkedin", name, email: null, title: "Fractional CMO", slug });
  const cal = (email: string, o = {}) => ({ src: "calendar", name: null, email, title: null, meetings: 1, last: ago(9), ...o });
  const one = (people: any[], name: string) => merge(people).find((x) => x.name === name)!;
  check("first.last@ with no name beside it joins the one person it spells", one([li("Wren Fairmade", "w"), cal("wren.fairmade@x.example.com")], "Wren Fairmade").email === "wren.fairmade@x.example.com");
  check("firstlast@ too", one([li("Wren Fairmade", "w"), cal("wrenfairmade@x.example.com")], "Wren Fairmade").email === "wrenfairmade@x.example.com");
  check("an accent or a hyphen in the name is read the same", one([li("Søren Fair-Made", "w"), cal("soren.fairmade@x.example.com")], "Søren Fair-Made").email === "soren.fairmade@x.example.com");
  const two = merge([li("Sol Fairmade", "s1"), li("Sol Fairmade", "s2"), cal("sol.fairmade@x.example.com")]);
  check("a name two people share is asked, never joined", two.length === 2 && two.every((x) => !x.email && x.maybe[0] === "sol.fairmade@x.example.com"), two);
  const kit = one([li("Kit Fairmade", "k"), cal("kit@x.example.com")], "Kit Fairmade");
  check("a first name alone is asked, never joined", !kit.email && kit.maybe[0] === "kit@x.example.com", kit);
  check("a team address is nobody's", !one([li("Sales Support", "k"), cal("sales.support@x.example.com")], "Sales Support").email);
  check("another person's name beside the address: not joined", !one([li("Kit Fairmade", "k"), cal("kit.fairmade@x.example.com", { name: "Lou" })], "Kit Fairmade").email);
  check("an address that is a member's own is never joined", !one([li("Kit Fairmade", "k"), cal("kit.fairmade@x.example.com", { member: "mem_x" })], "Kit Fairmade").email);
  const nell = one([li("Nell Fairmade", "n"), { src: "contacts", name: "Nell Fairmade", email: "nell@old.example.com", title: null, meetings: 9, last: ago(700) }, cal("nell.fairmade@new.example.com", { last: ago(3) })], "Nell Fairmade");
  check("several addresses: the most recent contact, both kept to switch", nell.email === "nell.fairmade@new.example.com" && nell.own.length === 2, nell.own);

  console.log("\n2. Where Message on LinkedIn goes");
  const go = (link: string | null) => L.linkedinGo({ link, name: "José Ruiz", company: "Acme" });
  const prof = (v: string, want: string) => check(`profile: ${v}`, go(v).kind === "profile" && go(v).href === `https://www.linkedin.com/in/${want}/`, go(v));
  prof("https://www.linkedin.com/in/jose-ruiz", "jose-ruiz");
  prof("linkedin.com/in/jose-ruiz/", "jose-ruiz");
  prof("https://uk.linkedin.com/in/jose-ruiz//?trk=x#top", "jose-ruiz");
  prof("https://www.linkedin.com/in/jos%C3%A9-ruiz/", "jos%C3%A9-ruiz");
  prof("https://www.linkedin.com/in/jos%25C3%25A9-ruiz/", "jos%C3%A9-ruiz");
  prof("josé-ruiz", "jos%C3%A9-ruiz");
  for (const v of [null, "", "https://www.linkedin.com", "https://www.linkedin.com/in/", "https://www.linkedin.com/in//", "https://www.linkedin.com/pub/jose-ruiz/1a/2b3/4c5", "https://www.linkedin.com/company/acme", "https://evil.example/linkedin.com/in/x", "https://www.linkedin.com/in/ACoAABCDEFGHIJKLMNOP", "https://www.linkedin.com/in/%E0%A4%A"])
    check(`people search, never the home page: ${v}`, go(v).kind === "search" && go(v).href === "https://www.linkedin.com/search/results/people/?keywords=Jos%C3%A9%20Ruiz%20Acme", go(v));

  console.log("\n3. The list");
  const k0 = await known();
  const tick = k0.people.filter((x) => x.reach === "email");
  check("no address reaches the page with the list", !JSON.stringify(k0).includes("@"));
  check("Wren and Oda have a box now", (await row("Wren Fairmade"))[0]?.reach === "email" && (await row("Oda Fairmade"))[0]?.reach === "email");
  check("Kit and both Sols are asked for", [...(await row("Kit Fairmade")), ...(await row("Sol Fairmade"))].length === 3 && [...(await row("Kit Fairmade")), ...(await row("Sol Fairmade"))].every((x) => x.reach === "linkedin"));
  check("Nell's row says there are 2", (await row("Nell Fairmade"))[0]?.mails === 2);
  check("a seat holder with no address anywhere has no box", (await row(HOLD(20)))[0]?.reach === "linkedin", (await row(HOLD(20)))[0]);
  check("a seat holder Merlin holds an address for has one", (await row(HOLD(11)))[0]?.reach === "email");
  // How many more: the same world read without the nameless addresses.
  const s0 = await t.loadState();
  const mined = await (await import("../lib/growMine.ts")).minePeople(await t.loadSeed(), s0, { id: "mem_hub", name: "Owen Hub", email: "owen.hub@example.com" } as any, Date.now());
  const count = (ps: any[]) => K.mergePeople(ps, { nowMs: Date.now(), self: "owen.hub@example.com", firmDomains: mined.firmDomains }).filter((x) => x.email && !x.member && !x.away).length;
  const [was, is] = [count(mined.people.filter((p) => p.name)), count(mined.people)];
  console.log(`   ${k0.people.length} offered, ${tick.length} with a box. The member's own address known for ${was} before, ${is} now: ${is - was} more, from ${NAMELESS + 5} addresses with no name.`);
  check("the addresses with no name add at least one person each where they spell one", is - was >= NAMELESS - 2, { was, is });

  console.log("\n4. A typed address, for a seat holder on Merlin's record");
  const h = (await row(HOLD(20)))[0];
  const n0 = (await G.growNote("tok-hub", { kc: h.id }))!;
  check("before it is sent the note says what happens: on Merlin, and a credit", n0.shares === true && n0.earns! >= 1, { shares: n0.shares, earns: n0.earns });
  check("the try keeps nothing", !JSON.stringify(await t.loadState()).includes("merlin-tries-this"));
  const ADDR = "holder.twenty@typed.example.com";
  check("a bad address says so", /doesn't look like an email/.test((await act({ kc: h.id, email: "holder@", share: true })).err ?? ""));
  check("the member's own says so", /your own email/.test((await act({ kc: h.id, email: "owen.hub@example.com", share: true })).err ?? ""));
  const nameJo = (await G.growNote("tok-hub", { email: "jo.joined@example.com" }))!.member!;
  check("who owns that address: the name members see, their id and where you stand, nothing else", nameJo.name === "Jo J." && nameJo.first === "Jo" && Object.keys(nameJo).every((k) => ["id", "name", "first", "connected", "asked", "thread"].includes(k)), nameJo);
  await T.mutate((s: any) => void (s.profiles.mem_jo = { ...(s.profiles.mem_jo ?? {}), fractionals: false }));
  check("a member who keeps out of view is never named", !(await G.growNote("tok-hub", { email: "jo.joined@example.com" }))?.member);
  await T.mutate((s: any) => void delete s.profiles.mem_jo.fractionals);
  check("a member's address: on Merlin already, and nothing sent", /on Merlin already/.test((await act({ kc: h.id, email: "jo.joined@example.com", share: true })).err ?? "") && mails.length === 0);
  const bal = (s: any) => T.balance(s, "mem_hub");
  const b0 = bal(await t.loadState());
  const r = await act({ kc: h.id, email: ADDR, share: true });
  const s1 = await t.loadState();
  check("sent, to that address, from the member, with their own link", r.sent === 1 && mails.length === 1 && mails[0].to === ADDR && /Owen Hub via Merlin/.test(mails[0].from) && /\/i\/[\w-]+/.test(mails[0].html), { r, mails: mails.map((m) => m.to) });
  check("saved, and the credit it says is the credit paid", r.saved === true && r.earned >= 1 && r.earned === n0.earns && bal(s1) - b0 === r.earned, { r, paid: bal(s1) - b0 });
  check("they leave the list", (await row(HOLD(20))).length === 0);
  const seed = await t.loadSeed();
  const g = T.graph(seed, s1);
  const recs = [...g.contacts.values()].filter((c: any) => T.live(c, s1, "email") === ADDR) as any[];
  check("on Merlin's record of the person tapped, once, by this member", recs.length === 1 && recs[0].companyId === "c_w20" && T.live(recs[0], s1, "name") === HOLD(20) && T.valueOf(recs[0], s1, "email").by === "mem_hub", recs.map((c) => c.id));
  const joView = JSON.stringify(await t.buildView("tok-jo"));
  check("another member doesn't see it, only that there is one", !joView.includes(ADDR));
  check("nobody else on the record has it", [...g.contacts.values()].filter((c: any) => c.companyId !== "c_w20").every((c: any) => T.live(c, s1, "email") !== ADDR));
  // Not asked to share: the send alone.
  const h2 = (await row(HOLD(21)))[0];
  const r2 = await act({ kc: h2.id, email: "holder.twentyone@typed.example.com" });
  check("without the line on the screen, nothing is added", r2.sent === 1 && !r2.saved && !JSON.stringify((await t.loadState()).values).includes("holder.twentyone"));

  console.log("\n5. Someone on no record");
  const j = (await row("Juno Fairmade"))[0];
  const nj = (await G.growNote("tok-hub", { kc: j.id }))!;
  check("the note says it stays with the invite", !nj.shares && !nj.earns, nj.shares);
  const JM = "juno@junoworks.example.com";
  const rj = await act({ kc: j.id, email: JM, share: true });
  const s2 = await t.loadState();
  check("sent, kept as the member's own, nothing on Merlin's record", rj.sent === 1 && !rj.saved && !rj.earned && !JSON.stringify([s2.values, s2.contacts]).includes(JM) && Object.values(s2.grow.own.mem_hub).includes(JM), rj);
  const kn = (await G.growNote("tok-hub", { kc: (await row("Kit Fairmade"))[0].id }))!;
  check("Kit: their contact is asked about, only to the member", kn.maybe?.[0] === "kit@kitworks.example.com");
  const rk = await act({ kc: (await row("Kit Fairmade"))[0].id, email: "kit@kitworks.example.com", share: true });
  check("one of their own contacts is never added to Merlin", rk.sent === 1 && !rk.saved, rk);
  const nn = (await row("Nell Fairmade"))[0];
  const nm = (await G.growNote("tok-hub", { kc: nn.id }))!;
  check("Nell: both addresses, the most recent first", nm.mails?.map((x) => x.email).join() === "nell.fairmade@nellnew.example.com,nell@nellold.example.com", nm.mails);
  await G.performGrow("tok-hub", { type: "grow.inviteMany", ids: [nn.id], mails: { [nn.id]: "nell@nellold.example.com" } }, base);
  check("the one they pick is the one it goes to", mails.at(-1)?.to === "nell@nellold.example.com", mails.at(-1)?.to);
  const wr = (await row("Wren Fairmade"))[0];
  await G.performGrow("tok-hub", { type: "grow.inviteMany", ids: [wr.id], mails: { [wr.id]: "somebody.else@typed.example.com" } }, base);
  check("ticked people: an address that isn't one of theirs is never used", mails.at(-1)?.to === "wren.fairmade@wrenworks.example.com", mails.at(-1)?.to);

  console.log("\n6. The rules every invite has");
  const st6 = await t.loadState();
  check("5 people from the list, typed or ticked: the 10 credits, once", st6.ledger.filter((l: any) => l.memberId === "mem_hub" && l.reason === "referral").length === 1, st6.ledger.slice(-3));
  await T.mutate((s: any) => void s.grow.noMail.push(G.mailKey("asked.not@typed.example.com")));
  const h3 = (await row(HOLD(22)))[0];
  check("asked not to be emailed: refused, and not added", /asked Merlin not to email/.test((await act({ kc: h3.id, email: "asked.not@typed.example.com", share: true })).err ?? "") && !JSON.stringify((await t.loadState()).values).includes("asked.not"));
  check("invited by anyone in the last 90 days: refused", !!(await act({ kc: h3.id, email: JM, share: true })).err);
  const before = mails.length;
  const nl = (await G.growNote("tok-hub", { kc: h3.id }))!;
  check("LinkedIn: the note, their link and their own profile", /linkedin\.com\/in\/madeup-1022/.test(nl.linkedin?.href ?? "") && nl.link.length > 3 && nl.note.length > 20, nl.linkedin);
  check("reading it marks nothing", (await row(HOLD(22))).length === 1);
  await act({ kc: h3.id, how: "linkedin" });
  check("I sent it: kept as sent, no email from Merlin", (await row(HOLD(22))).length === 0 && mails.length === before);
  // A company the member can't open, someone who took their name off, and someone in California: the invite alone, or nobody.
  const h4 = (await row(HOLD(23)))[0];
  await T.mutate((s: any) => void ((s.leadersRemoved ??= {}).c_w23 = [createHmac("sha256", process.env.RN_ID_SECRET!).update(`leader:c_w23:${nameKey(HOLD(23))}`).digest("base64url").slice(0, 20)]));
  const n4 = await G.growNote("tok-hub", { kc: h4.id });
  check("someone who took their name off is never added", !n4?.shares, n4);
  check("California: never on the list", (await row(HOLD(39))).length === 0);

  console.log("\n7. Connect, the same way");
  const who = h2.who!;
  const free = (await row(HOLD(24)))[0].who!;
  const nw = (await G.growNote("tok-jo", { who: free }))!;
  check("a fractional with no address anywhere is asked for, with what happens to it", !!nw?.connect?.ask && typeof nw.shares === "boolean", nw?.connect);
  const rw = await act({ who: free, email: "holder.twentyfour@typed.example.com", share: true }, "tok-jo");
  check("Connect with a typed address adds it the same way", rw.saved === !!nw.shares && !rw.err, rw);
  void who;
  const locked = (await G.growNote("tok-new", { who: (await row(HOLD(25)))[0].who! }))!;
  check("Free, at a company they haven't opened: the invite alone, and it says so", !!locked.connect?.ask && !locked.shares && !locked.earns, locked.shares);
  const fr = await act({ who: `r:${"x"}` }, "tok-new");
  check("an id that is nobody's is refused", !!fr.err);
  const freeWho = (await row(HOLD(25)))[0].who!;
  const credits0 = T.balance(await t.loadState(), "mem_new");
  const rf = await act({ who: freeWho, email: "holder.twentyfive@typed.example.com", share: true }, "tok-new");
  const sf = await t.loadState();
  check("and even asked to, the server adds nothing and pays nothing", rf.message && !rf.saved && !rf.earned && T.balance(sf, "mem_new") === credits0 && !JSON.stringify([sf.values, sf.contacts]).includes("holder.twentyfive"), rf);

  console.log("\n8. On Merlin already: Connect there, never an email");
  const kn8 = await known();
  const inM = (n: string) => kn8.members.find((m) => m.name.startsWith(n));
  const inP = (n: string) => kn8.people.find((x) => x.name.startsWith(n));
  check("known by their profile link, with another sign-in address", !!inM("Lia") && !inP("Lia"), kn8.members);
  check("known by the seat they hold, with another sign-in address", !!inM(HOLD(30).split(" ")[0]) && !inP(HOLD(30)), kn8.members.map((m) => m.name));
  check("known by their address", !!inM("Abe") && !inP("Abe"));
  check("a shared name alone: the normal invite row", !inM("Sam") && inP("Sam Samename")?.reach === "linkedin", inP("Sam"));
  check("out of view, or a block either way: in no list", !["Hedda", "Bo "].some((n) => inM(n) || inP(n)));
  check("members are never in the count of people to invite", !kn8.people.some((x) => kn8.members.some((m) => m.name === x.name)));
  const none = mails.length;
  const samId = inP("Sam Samename")!.id;
  const vals = JSON.stringify((await t.loadState()).values) + JSON.stringify((await t.loadState()).contacts) + JSON.stringify((await t.loadState()).ledger);
  const caught = (a: any) => G.performGrow("tok-hub", a, base).then((x) => ({ ok: x as any, member: undefined as any, msg: "" }), (e: any) => ({ ok: null, member: e.member, msg: e.message as string }));
  const typedAbe = await caught({ type: "grow.invite", kc: samId, how: "send", email: "abe@abeworks.example.com", share: true });
  check("a typed address that is a member's: refused with that member to connect with, not the row's person", typedAbe.member?.first === "Abe" && typedAbe.msg === "Abe A. is on Merlin already.", typedAbe);
  for (const [who, email] of [["out of view", "hedda@heddaworks.example.com"], ["blocked", "bo@boworks.example.com"]]) {
    const h = await caught({ type: "grow.invite", kc: samId, how: "send", email, share: true });
    const o = await caught({ type: "grow.invite", email, how: "send" });
    check(`a member ${who}: refused, and nothing says they are on Merlin`, [h, o].every((x) => !x.ok && !x.member && !/on Merlin|Hedda|Bo /.test(x.msg)) && !(await G.growNote("tok-hub", { email }))?.member, [h, o]);
  }
  const seatWho = `s:${T.pubId("e_w30")}`;
  const byRec = await caught({ type: "grow.invite", who: seatWho, how: "send", email: "holder.thirty@other.example.com" });
  check("a member's record with another address typed: refused too", !!byRec.member && !byRec.ok, byRec);
  // The list is on screen, then three of them join: by the address, the profile link, and the seat.
  const oda = inP("Oda Fairmade")!;
  const jose = inP("José")!;
  const h31 = inP(HOLD(31))!;
  const gone = inP(HOLD(32))!;
  await T.mutate((s: any) => {
    const add = (id: string, name: string, email: string, linkedin?: string) => (s.members.push({ id, name, email, token: `tok-${id}`, title: "Fractional CMO", at: new Date().toISOString() }), (s.seen[id] = new Date().toISOString()), (s.profiles[id] = linkedin ? { linkedin } : {}));
    add("mem_oda", "Oda Fairmade", "odafairmade@odaworks.example.com");
    add("mem_jose", "José Fairmade", "jose@signin.example.com", "https://www.linkedin.com/in/josé-fairmade");
    add("mem_h31", HOLD(31), "holder.thirtyone@signin.example.com");
  });
  const one8 = await caught({ type: "grow.invite", kc: oda.id, how: "send" });
  check("one tap on an old row: Connect with them, nothing sent", one8.member?.first === "Oda", one8);
  const oldLi = await caught({ type: "grow.invite", kc: jose.id, how: "linkedin" });
  check("I sent it on an old row: the same, and nothing kept", oldLi.member?.first === "José", oldLi);
  const oldRec = await caught({ type: "grow.invite", who: h31.who, how: "send", email: "holder.thirtyone@typed.example.com", share: true });
  check("an old Connect with a typed address: the same", !!oldRec.member, oldRec);
  const all8 = await caught({ type: "grow.inviteMany", ids: [oda.id, jose.id, h31.id] });
  check("Invite 3, all joined since: 3 to connect with, 0 sent", all8.ok?.sent === 0 && all8.ok.members?.length === 3, all8);
  check("no email went for any of it, and nothing was saved or earned", mails.length === none && vals === JSON.stringify((await t.loadState()).values) + JSON.stringify((await t.loadState()).contacts) + JSON.stringify((await t.loadState()).ledger), mails.slice(none));
  const mix = await caught({ type: "grow.inviteMany", ids: [oda.id, inP(HOLD(10))?.id ?? kn8.people.find((x) => x.reach === "email" && x.id !== oda.id)!.id] });
  check("one member among the ticked: the other is sent, the member is not", mix.ok?.sent === 1 && mix.ok.members?.length === 1 && mails.length === none + 1 && !mails.some((m) => m.to === "odafairmade@odaworks.example.com"), mix);
  // A record drawn before: the second member of the pair has no address and no proof, so stays an invite.
  check("someone who didn't join is still asked for", /Add .* email/.test((await caught({ type: "grow.invite", kc: gone.id, how: "send" })).msg));
  console.log("\n8b. Connect: a request on Merlin, and their yes");
  const seed8 = await t.loadSeed();
  const { linksOf } = await import("../lib/paths/links.ts");
  const { bothWays } = await import("../lib/paths/opens.ts");
  const P = await import("../lib/peers.ts");
  const st = () => t.loadState() as Promise<any>;
  const pub = (id: string) => T.pubId(id) as string;
  const ask = (id: string, tok = "tok-hub", type = "grow.connect") => G.performGrow(tok, { type, member: pub(id) } as any, base).then((x: any) => x, (e: Error) => ({ err: e.message }) as any);
  const linkOf = async (x: string, y: string) => linksOf(seed8, await st(), { id: x }).get(y);
  const homeAsks = async (tok: string) => ((await P.homeNetwork(tok, { cos: [], tz: "UTC", nowMs: Date.now() }))?.joins ?? []).filter((j) => j.kind === "request");
  const bell = async (id: string, start: string) => ((await st()).inbox?.[id] ?? []).filter((e: any) => e.id.startsWith(start));
  const standing = async (id: string) => (await known()).members.find((m) => m.id === pub(id));
  // Slack on for the one who is asked: a request must not reach it.
  await T.mutate((s: any) => void ((s.integrations ??= { members: {} }).members.mem_lia = { slack: { url: "https://hooks.slack.com/services/T0/B0/made-up", at: ago(3) }, pending: {} }));
  const quiet = [mails.length, calls.length];
  const talks = (await st()).conversations?.length ?? 0;
  const c1 = await ask("mem_lia");
  check("one tap: the request is kept, and the row reads Request sent after a reload", c1.connect === "asked" && (await standing("mem_lia"))?.asked === true && !(await standing("mem_lia"))?.linked, [c1, await standing("mem_lia")]);
  check("no message is written in the member's name", ((await st()).conversations?.length ?? 0) === talks);
  const h1 = await homeAsks("tok-mem_lia");
  check("they see it on Home", h1.length === 1 && h1[0].id === pub("mem_hub") && h1[0].name === "Owen H.", h1);
  const b1 = await bell("mem_lia", "connect-ask:");
  check("and in the bell", b1.length === 1 && b1[0].line === "Owen H. wants to connect" && b1[0].href === "/?p=peers&conn=1", b1);
  check("nothing opens before their yes, either way", !(await linkOf("mem_hub", "mem_lia")) && !(await linkOf("mem_lia", "mem_hub")) && !bothWays(await st(), "mem_hub", "mem_lia"));
  await ask("mem_lia");
  check("a second tap keeps one request and one bell line", (await st()).grow.connects.length === 1 && (await bell("mem_lia", "connect-ask:")).length === 1);
  const y1 = await ask("mem_hub", "tok-mem_lia");
  check("their one tap connects the two, both ways", y1.connect === "connected" && (await linkOf("mem_hub", "mem_lia"))?.why === "asked" && (await linkOf("mem_lia", "mem_hub"))?.why === "asked" && bothWays(await st(), "mem_lia", "mem_hub"), y1);
  check("both read Connected, and the row and its bell line are gone", (await standing("mem_lia"))?.linked === true && !(await homeAsks("tok-mem_lia")).length && !(await bell("mem_lia", "connect-ask:")).length);
  check("whoever asked hears the yes in the bell", (await bell("mem_hub", "connect-yes:"))[0]?.line === "You and Lia L. are connected now", await bell("mem_hub", "connect-yes:"));
  check("a pair already connected answers Connected", (await ask("mem_lia")).connect === "connected" && (await st()).grow.connects.length === 1);
  // Not now.
  await ask("mem_abe");
  await ask("mem_hub", "tok-mem_abe", "grow.connectNo");
  check("Not now: the row and the bell line go", !(await homeAsks("tok-mem_abe")).length && !(await bell("mem_abe", "connect-ask:")).length);
  const re = await ask("mem_abe");
  check("who asked still reads Request sent, and asking again reaches nobody", re.connect === "asked" && (await standing("mem_abe"))?.asked === true && !(await homeAsks("tok-mem_abe")).length && !(await bell("mem_abe", "connect-ask:")).length && !(await bell("mem_hub", "connect-yes:")).some((e: any) => /Abe/.test(e.line)));
  check("the one who said Not now can still connect later, on their own tap", (await ask("mem_hub", "tok-mem_abe")).connect === "connected" && !!(await linkOf("mem_hub", "mem_abe")));
  // Each asks the other.
  await ask("mem_oda");
  check("each asked the other: connected at once", (await ask("mem_hub", "tok-mem_oda")).connect === "connected" && !!(await linkOf("mem_oda", "mem_hub")));
  // Out of view, and blocks.
  const no = [await ask("mem_hid"), await ask("mem_blk"), await G.performGrow("tok-hub", { type: "grow.connect", member: "m_nobody" } as any, base).catch((e: Error) => ({ err: e.message }))] as any[];
  check("someone hidden, someone who blocked them and nobody at all get the same answer", new Set(no.map((x) => x.err)).size === 1 && !!no[0].err, no);
  // The limits: 5 new a day, 30 waiting.
  const rows = (n: number, at: string) => Array.from({ length: n }, (_, i) => ({ by: "mem_hub", to: `mem_x${i}`, at }));
  const withRows = async (list: any[]) => T.mutate((s: any) => void (s.grow.connects = [...s.grow.connects.filter((x: any) => !/^mem_x/.test(x.to)), ...list]));
  await withRows(rows(5, ago(0.1)));
  check("5 new a day, said when it applies", /^You can ask 5 people a day to connect\. Ask /.test((await ask("mem_jose")).err ?? ""), await ask("mem_jose"));
  await withRows(rows(30, ago(9)));
  check("30 waiting, the same", /^30 of your requests are waiting/.test((await ask("mem_jose")).err ?? ""), await ask("mem_jose"));
  await withRows(rows(29, ago(9)).map((x, i) => (i ? x : { ...x, no: ago(8) })).concat([{ by: "mem_hub", to: "mem_x99", at: ago(9), no: ago(8) } as any]));
  check("a Not now counts as waiting, so the limit never gives one away", /waiting/.test((await ask("mem_jose")).err ?? ""));
  await withRows([]);
  // Block, hide, close, delete.
  const open = async () => (await st()).grow.connects.filter((x: any) => !x.yes && !x.no).map((x: any) => `${x.by}>${x.to}`).sort().join();
  const M = await import("../lib/messages.ts");
  await ask("mem_jose");
  await ask("mem_jose", "tok-jo");
  const cv = await M.performMessage("tok-mem_jose", { type: "message.connect", memberId: pub("mem_hub"), text: "Hi" }, base);
  await new Promise((ok) => setTimeout(ok, 300));
  const afterHello = mails.length;
  await M.performMessage("tok-mem_jose", { type: "message.block", conversationId: cv.id!, on: true } as any, base);
  check("a block clears what waits between the two, and nobody else's", (await open()) === "mem_jo>mem_jose" && (await bell("mem_jose", "connect-ask:")).length === 1, await open());
  await t.perform("tok-mem_jose", { type: "settings", nameHidden: true } as any).catch((e: Error) => check("hiding works", false, e.message));
  check("hiding clears what waits", (await open()) === "" && !(await bell("mem_jose", "connect-ask:")).length, await open());
  check("and a hidden member is told why they can't ask", /^You're hidden/.test((await ask("mem_lia", "tok-mem_jose")).err ?? ""));
  await ask("mem_same");
  const A = await import("../lib/account.ts");
  const beforeClose = await open();
  await A.closeAccount("tok-mem_same", { origin: base });
  check("closing an account clears what waits", /mem_same/.test(beforeClose) && (await open()) === "", [beforeClose, await open()]);
  check("a connected pair stops counting while one of them is away", await (async () => (await T.mutate((s: any) => void (s.blocks.mem_lia = ["mem_hub"])), !(await linkOf("mem_hub", "mem_lia"))))());
  await T.mutate((s: any) => void delete s.blocks.mem_lia);
  await ask("mem_h31");
  await ask("mem_hub", "tok-mem_h31", "grow.connectNo");
  const out = JSON.stringify((await t.exportState()).grow.connects);
  check("the export has who is connected, and never a Not now", /mem_lia/.test(out) && !/mem_h31|"no"/.test(out), out);
  await T.mutate((s: any, sd: any) => void T.purgeMember(s, sd, "mem_abe", new Date().toISOString()));
  check("deleting an account deletes its requests and connections", !JSON.stringify((await st()).grow.connects).includes("mem_abe"));
  // The hello Jose wrote on another screen is the one email; everything else here sent nothing, to anyone, in any app.
  const others = calls.slice(quiet[1]).filter((u) => u !== "https://api.resend.com/emails");
  console.log(`   Connect: ${afterHello - quiet[0]} email(s), all from the one Message written on another screen. Slack or any other service: ${others.length}.`);
  check("zero emails and zero Slack alerts for Connect", mails.slice(quiet[0], afterHello).every((m) => m.to === "owen.hub@example.com") && afterHello - quiet[0] === 1 && others.length === 0, [mails.slice(quiet[0]).map((m) => m.to), others]);

  console.log("\n8c. Wrong email?");
  process.env.RN_INTEL_SEED_KEY = Buffer.from("a made-up key for this suite only").toString("base64");
  await T.mutate((s: any) => void (s.n = (s.n ?? 0) + 1));
  const fix = (id: string, email: string, tok = "tok-hub") => G.performGrow(tok, { type: "grow.fix", id, email } as any, base).then((x: any) => x, (e: any) => ({ err: e.message, member: e.member }) as any);
  const factOf = async (co: string, email: string) => { const s = await st(); return ([...T.graph(await t.loadSeed(), s).contacts.values()] as any[]).filter((c) => c.companyId === co && T.live(c, s, "email") === email); };
  const p26 = (await row(HOLD(26)))[0];
  const s26 = await act({ kc: p26.id, email: "typo.twentysix@wrong.example.com", share: true });
  check("a typed address: Wrong email? is offered, and an address of their own is not", s26.fix === true && !!s26.id && !rk.fix, { s26, rk });
  // What a stranger who got the typo can do.
  const inv = async (id: string) => (await st()).grow.invites.find((x: any) => x.id === id);
  const seat26 = await t.claimPathFor(pub("e_w26"));
  check("a copied claim link never gives the seat's name", !!seat26 && (await t.seatNameForJoin(seat26.split("/claim/")[1])) === null, seat26);
  const str = await t.joinMember(HOLD(29), "a.stranger@wrong.example.com", null, "9.9.9.9");
  const took = await t.activateByToken(str.token, (await t.claimPathFor(pub("e_w29")))!.split("/claim/")[1], {}).catch((e: Error) => ({ message: e.message }));
  check("whoever opens one, even under that person's name, takes no seat", !!took.message && T.valueOf(T.graph(await t.loadSeed(), await st()).engagements.get("e_w29"), await st(), "operator")?.by !== str.id, took);
  await T.mutate((s: any, sd: any) => void T.purgeMember(s, sd, str.id, new Date().toISOString()));
  await T.mutate((s: any) => { s.members = s.members.filter((m: any) => m.id !== str.id); for (const k of Object.keys(s.values)) if (k.startsWith("e_w29.")) delete s.values[k]; });
  const to26 = await G.openInvite(s26.id);
  check("a typed address never gets the seat's claim link: the join page, as themselves", !!to26 && "to" in to26 && to26.to.startsWith("/?ref=") && !/claim/.test(to26.to), to26);
  const sure = (await row(HOLD(0)))[0];
  if (sure) {
    const r9 = await act({ kc: sure.id });
    check("one from their own contacts still opens the seat to claim", (await inv(r9.id)).path.startsWith("/claim/"), [r9, await inv(r9.id)]);
  } else check("someone with an address of their own is left to try", false);
  // The typo is saved on Merlin's record: another member's invite to it is no surer.
  const p26w = p26.who!;
  const byJo = await act({ who: p26w, share: false }, "tok-jo");
  check("an address only one member vouches for never carries the claim link either", !!byJo.id && (await inv(byJo.id)).to === G.mailKey("typo.twentysix@wrong.example.com") && (await inv(byJo.id)).path.startsWith("/?ref="), byJo);
  const bal26 = T.balance(await st(), "mem_hub");
  check("the same address again: refused", /that email already/.test((await fix(s26.id, "typo.twentysix@wrong.example.com")).err ?? ""));
  check("not an email: refused", /doesn't look like/.test((await fix(s26.id, "nope")).err ?? ""));
  check("a member's address: refused with Connect, nothing sent", (await fix(s26.id, "jo.joined@example.com")).member?.first === "Jo");
  check("someone else's invite: refused", !!(await fix(s26.id, "right.twentysix@right.example.com", "tok-jo")).err);
  const m0 = mails.length;
  const f26 = await fix(s26.id, "right.twentysix@right.example.com");
  check("the right address, inside the 24 hours: sent there", f26.sent === 1 && mails.length === m0 + 1 && mails.at(-1)!.to === "right.twentysix@right.example.com", f26);
  check("the saved address is corrected, with no second credit", f26.fixed === "corrected" && (await factOf("c_w26", "right.twentysix@right.example.com")).length === 1 && !(await factOf("c_w26", "typo.twentysix@wrong.example.com")).length && T.balance(await st(), "mem_hub") === bal26, [f26, T.balance(await st(), "mem_hub"), bal26]);
  check("once per person", /once\.$/.test((await fix(s26.id, "third.twentysix@right.example.com")).err ?? "") && /once\.$/.test((await fix(f26.id, "third.twentysix@right.example.com")).err ?? ""), [await fix(s26.id, "third.twentysix@right.example.com")]);
  const old26 = await G.openInvite(s26.id);
  check("the wrong one's link: the plain join page, from nobody", !!old26 && "to" in old26 && old26.to === "/", old26);
  const C = await import("../lib/growCore.ts");
  check("both count as sends to that person", C.connectSends((await st()).grow, "mem_hub", p26w).n === 2);
  // The stranger joins with the typo; then the right person.
  await T.mutate((s: any) => void s.members.push({ id: "mem_str", name: "Stray Stranger", email: "typo.twentysix@wrong.example.com", token: "tok-str", title: "", at: new Date().toISOString() }));
  await T.mutate((s: any) => void (s.seen.mem_str = new Date().toISOString()));
  await G.growTick(Date.now() + 1000, base);
  const jo26 = (await st()).grow.invites.find((x: any) => x.id === byJo.id);
  check("a stranger at the typo is not the person, nor connected by the wrong invite", !(await inv(s26.id)).joined && !(await linkOf("mem_hub", "mem_str")) && !(await inv(f26.id)).joined, await inv(s26.id));
  check("and where the typo was never corrected, they joined as themselves only", jo26.joined !== "mem_str" || C.connectSends((await st()).grow, "mem_jo", p26w).joined === null, jo26);
  // Someone relied on the wrong one: to review, and the invite still goes.
  const p27 = (await row(HOLD(27)))[0];
  const s27 = await act({ kc: p27.id, email: "typo.twentyseven@wrong.example.com", share: true });
  const c27 = (await factOf("c_w27", "typo.twentyseven@wrong.example.com"))[0];
  await T.mutate((s: any) => void (s.unlocks[`${c27.id}.email`] = ["mem_jo"]));
  const f27 = await fix(s27.id, "right.twentyseven@right.example.com");
  const v27 = (await st()).values[`${c27.id}.email`];
  check("another member unlocked it: never changed silently, sent to review, and the invite went", f27.sent === 1 && f27.fixed === "review" && v27.status === "reported" && v27.value === "typo.twentyseven@wrong.example.com" && mails.at(-1)!.to === "right.twentyseven@right.example.com", [f27, v27]);
  // The limits: 3 sends to one person, and the day's room.
  const p28 = (await row(HOLD(28)))[0];
  const s28 = await act({ kc: p28.id, email: "typo.twentyeight@wrong.example.com" });
  await T.mutate((s: any) => { const i = s.grow.invites.find((x: any) => x.id === s28.id); s.grow.invites.push({ ...i, id: "old1", at: ago(20) }, { ...i, id: "old2", at: ago(10) }); });
  check("the 3-send limit holds", /You've sent 3/.test((await fix(s28.id, "right.twentyeight@right.example.com")).err ?? ""), await fix(s28.id, "right.twentyeight@right.example.com"));
  await T.mutate((s: any) => { s.grow.invites = s.grow.invites.filter((x: any) => !/^old/.test(x.id)); for (let i = 0; i < C.MANY_DAILY; i++) s.grow.invites.push({ id: `fill${i}`, by: "mem_hub", to: `f${i}`, src: "contacts", at: new Date().toISOString(), path: "/" }); });
  check("it counts in the day's room", new RegExp(`${C.MANY_DAILY} invites a day`).test((await fix(s28.id, "right.twentyeight@right.example.com")).err ?? ""));
  await T.mutate((s: any) => void (s.grow.invites = s.grow.invites.filter((x: any) => !/^fill/.test(x.id))));
  // Connect with a typed address, from a card.
  const w29 = (await row(HOLD(29)))[0].who!;
  const s29 = await act({ who: w29, email: "typo.twentynine@wrong.example.com", note: "Hello from a made-up friend.", share: true }, "tok-jo");
  const f29 = await fix(s29.id, "right.twentynine@right.example.com", "tok-jo");
  check("Connect from a card: the same, with the member's own note again", s29.fix === true && f29.sent === 1 && mails.at(-1)!.to === "right.twentynine@right.example.com" && /made-up friend/.test(mails.at(-1)!.html), [s29, f29]);
  delete process.env.RN_INTEL_SEED_KEY;

  console.log("\n9. The screens");
  const ik = code("app/post/ui3/InviteKnown.tsx");
  const io = code("app/post/InviteOne.tsx");
  const all = ["app/post/ui3/InviteKnown.tsx", "app/post/ui3/JourneyInvite.tsx", "app/post/PeerSheets.tsx", "app/post/ConnectInvite.tsx", "app/post/ui3/work/community/InviteSheet.tsx"].map(code);
  check("one component everywhere a member invites a fractional", all.every((x) => /<LinkedInInvite/.test(x) || /<InviteOneSheet/.test(x)));
  check("only I sent it marks a LinkedIn invite", !all.some((x) => /how: "linkedin"/.test(x)) && (io.match(/how: "linkedin"/g) ?? []).length === 1 && /onClick=\{\(\) => void sent\(\)\} data-linkedin-sent/.test(io));
  check("nothing says Invite on LinkedIn", ![...all, io].some((x) => /Invite on LinkedIn/.test(x)));
  check("no grey button that says to tick someone", !/Tick who to invite/.test(ik) && /data-tick-all/.test(ik));
  check("the words: they, no dashes, no tool words", !/[\u2014\u2013]|\bAI\b|token|\bhis\b|\bher\b|\bwe\b/i.test(io.replace(/import[^;]+;/g, "")));
}

/* ---------- in a browser ---------- */

async function walk(br: any, w: number) {
  const ph = w < 600;
  const BASE = `http://localhost:${PORT}`;
  const d = mkdtempSync(path.join(tmpdir(), "rn-invitenow-web-"));
  world(d);
  const mails: string[] = [];
  const box = createServer((q, r) => {
    let b = "";
    q.on("data", (x) => (b += x));
    q.on("end", () => {
      try {
        mails.push(JSON.parse(b).to[0]);
      } catch {
        /* not a mail */
      }
      r.setHeader("content-type", "application/json");
      r.end('{"id":"caught"}');
    });
  });
  await new Promise<void>((ok) => box.listen(0, "127.0.0.1", ok));
  const env = { ...process.env, ...envOf(d, BASE), RN_EMAIL_API_URL: `http://127.0.0.1:${(box.address() as any).port}/emails`, TZ: "UTC" } as NodeJS.ProcessEnv;
  const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env });
  let log = "";
  server.stdout?.on("data", (x) => (log += x));
  server.stderr?.on("data", (x) => (log += x));
  const T = (s: string) => `${w}: ${s}`;
  const errors: string[] = [];
  let stuck: (() => Promise<void>) | null = null;
  try {
    let up = false;
    for (let k = 0; k < 240 && !up; k++) {
      up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
      if (!up) await new Promise((r) => setTimeout(r, 500));
    }
    if (!up) return check(T("the server starts"), false, log.slice(-600));
    const ctx = await br.newContext({ viewport: { width: w, height: ph ? 844 : 900 }, timezoneId: "UTC", permissions: ["clipboard-read", "clipboard-write"], ...(ph ? { isMobile: true, hasTouch: true } : {}) });
    const outside: string[] = [];
    await ctx.route((x: URL) => !x.href.startsWith(BASE) && !/^(data|blob):/.test(x.href), (r: any) => (outside.push(r.request().url()), r.abort()));
    await ctx.addInitScript("globalThis.__name = (f) => f;");
    await ctx.addCookies([{ name: "rn_table", value: "tok-hub", url: BASE }]);
    const p = await ctx.newPage();
    p.setDefaultTimeout(30_000);
    p.on("pageerror", (e: Error) => errors.push(e.message));
    const shot = async (name: string) => {
      if (!SHOTS) return;
      mkdirSync(SHOTS, { recursive: true });
      await p.waitForTimeout(700);
      await p.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`) });
    };
    stuck = () => shot("stuck");
    await p.goto(`${BASE}/?p=today`, { waitUntil: "domcontentloaded", timeout: 90_000 });
    // It opens by itself after new contacts; else from its own event.
    const sheet = p.locator("[data-invite-known]");
    await sheet.waitFor({ timeout: 12_000 }).catch(async () => {
      await p.evaluate(() => window.dispatchEvent(new CustomEvent("rn:invite-known", { detail: { ticked: [] } })));
      await sheet.waitFor();
    });
    await sheet.locator("[data-ticked]").waitFor();
    await shot("1-list");
    const find = async (q: string) => {
      await sheet.locator("[data-invite-q]").fill(q);
      await p.waitForTimeout(250);
    };
    const rowOf = (name: string) => sheet.locator("li[data-reach]", { hasText: name });
    // Nobody ticked: one button, and it works.
    const allBox = sheet.locator("[data-select-all]");
    const ticked = () => sheet.locator("[data-ticked]").innerText() as Promise<string>;
    for (const want of [/^(\d+) of \1 /, /^0 of /]) {
      await allBox.click();
      const ok = await p.waitForFunction((x: string) => new RegExp(x).test(document.querySelector<HTMLElement>("[data-ticked]")?.innerText ?? ""), want.source, { timeout: 8000 }).then(() => true, () => false);
      if (!ok) console.log("   ticked:", await ticked(), await allBox.isChecked());
    }
    check(T("nobody ticked: the green button ticks them"), /^Tick all \d+$/.test(((await sheet.locator("[data-tick-all]").innerText()) as string).trim()) && (await sheet.locator("[data-invite-many]").count()) === 0);
    await find(MADE);
    check(T("looking for someone: a button each, no boxes, no count"), (await sheet.locator("li[data-reach] input[type=checkbox]").count()) === 0 && (await sheet.locator("[data-ticked]").count()) === 0 && (await sheet.locator("[data-row-invite]").count()) >= 7 && (await sheet.locator(".gw-foot").count()) === 0);
    await find(HOLD(20));
    await shot("2-search");
    const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll<HTMLElement>("[data-invite-known] button, [data-invite-known] input, [data-linkedin-sheet] a, [data-linkedin-sheet] button")].every((e) => { const b = e.getBoundingClientRect(); return !b.width || (b.left >= -1 && b.right <= window.innerWidth + 1); }));
    check(T("everything fits"), await fits());
    // Their name opens the field.
    await rowOf(HOLD(20)).locator(".gw-who").click();
    const field = sheet.locator("[data-invite-email]");
    await field.waitFor();
    await sheet.locator("[data-shares='1']").waitFor();
    const first = HOLD(20).split(" ")[0];
    check(T("the name opens one field, theirs, with the cursor in it"), (await p.evaluate(() => (document.activeElement as HTMLElement)?.dataset.inviteEmail !== undefined)) && ((await rowOf(HOLD(20)).innerText()) as string).includes(`${first}'s email`));
    check(T("it says others can unlock it, and the credit"), /Other members can unlock this contact once you send\.\s*\+\d credit/.test((await rowOf(HOLD(20)).innerText()).replace(/\s+/g, " ")), await rowOf(HOLD(20)).innerText());
    await shot("3-field");
    await field.fill("not an email");
    await field.press("Enter");
    check(T("a bad address says so at once, and nothing goes"), /Check the email/.test(await rowOf(HOLD(20)).innerText()) && mails.length === 0);
    await field.fill("jo.joined@example.com");
    await field.press("Enter");
    const withJo = rowOf(HOLD(20)).getByRole("button", { name: "Connect with Jo", exact: true });
    await withJo.waitFor();
    check(T("a member's address: good news in plain ink, by the name members see, and nothing sent"), /Jo J\. is on Merlin already\./.test(await rowOf(HOLD(20)).innerText()) && !/Joined/.test(await rowOf(HOLD(20)).innerText()) && (await sheet.locator(".iv1-err").count()) === 0 && mails.length === 0);
    await shot("3b-member");
    await withJo.click();
    await rowOf(HOLD(20)).getByText("Request sent").waitFor();
    check(T("a member's address: no LinkedIn link either"), (await sheet.locator("[data-invite-linkedin]").count()) === 0);
    check(T("Connect with Jo: one tap, on Merlin, to whoever owns the address, and no email"), mails.length === 0);
    await shot("3c-member-connected");
    await field.fill("holder.typed@typed.example.com");
    await field.press("Enter");
    await sheet.locator("[data-row-invited]").waitFor();
    check(T("Enter sends, the row reads Invited, with the credit really earned"), mails.join() === "holder.typed@typed.example.com" && /Invited\s*\+\d credit/.test((await rowOf(HOLD(20)).innerText()).replace(/\s+/g, " ")), { mails, row: await rowOf(HOLD(20)).innerText() });
    await shot("4-sent");
    // Wrong email?: the field again, once.
    await sheet.locator("[data-wrong-email='link']").click();
    const right = sheet.locator("[data-wrong-email='open'] input");
    await right.waitFor();
    check(T("Wrong email? opens the field again, theirs"), /right email/.test(await rowOf(HOLD(20)).innerText()) && (await fits()));
    await shot("4w-wrong");
    await right.fill("holder.right@typed.example.com");
    await right.press("Enter");
    await sheet.locator("[data-wrong-email='done']").waitFor();
    check(T("sent to the right one, and no second try"), mails.join() === "holder.typed@typed.example.com,holder.right@typed.example.com" && (await sheet.locator("[data-wrong-email='link']").count()) === 0, mails);
    await shot("4x-fixed");
    // A member they know: Connect from the start.
    await find("Lia");
    const lr = sheet.locator("[data-known-member]");
    await lr.waitFor();
    check(T("a member's row: Connect, no box, no email field, no LinkedIn"), (await lr.locator("input").count()) === 0 && (await lr.getByRole("button").count()) === 1 && (await sheet.locator("[data-invite-linkedin], [data-row-invite], [data-invite-email], [data-add-email]").count()) === 0 && (await lr.innerText()).includes("Connect") && (await fits()), await sheet.innerText());
    await shot("4b-member-row");
    const sentBefore = mails.length;
    await lr.getByRole("button", { name: "Connect with Lia" }).click();
    await lr.getByText("Request sent").waitFor();
    await p.waitForTimeout(400);
    check(T("after Connect: Request sent, and zero emails"), mails.length === sentBefore);
    await shot("4c-member-after");
    // After a reload the row still says so; the other member finds it on Home, and one tap connects them.
    const asked = (await (await p.request.get(`${BASE}/api/table?grow=known`)).json()) as any;
    check(T("the request is still there on the next read"), asked.members.find((m: any) => m.first === "Lia")?.asked === true, asked.members);
    const hc = await br.newContext({ viewport: { width: w, height: ph ? 844 : 900 }, timezoneId: "UTC", ...(ph ? { isMobile: true, hasTouch: true } : {}) });
    await hc.route((x: URL) => !x.href.startsWith(BASE) && !/^(data|blob):/.test(x.href), (r: any) => r.abort());
    await hc.addInitScript("globalThis.__name = (f) => f;");
    await hc.addCookies([{ name: "rn_table", value: "tok-jo", url: BASE }]);
    const h = await hc.newPage();
    h.setDefaultTimeout(60_000);
    await h.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 90_000 });
    const home = async (name: string) => SHOTS && (await h.waitForTimeout(700), await h.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`) }));
    const rq = h.locator("[data-request]");
    const stuckHub = stuck;
    stuck = async () => void (await home("stuck-home"));
    await rq.waitFor();
    await h.keyboard.press("Escape");
    await rq.scrollIntoViewIfNeeded();
    check(T("their Home: Owen wants to connect, Connect and Not now, all on screen"), /Owen H\. wants to connect/.test(await rq.innerText()) && (await rq.getByRole("button").count()) === 2 && (await h.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)), await rq.innerText());
    await home("4d-home-row");
    await rq.getByRole("button", { name: "Connect with Owen" }).click();
    await rq.getByText("Connected", { exact: true }).waitFor();
    check(T("one tap: Connected, the headline says so, and still zero emails"), mails.length === sentBefore && /You and Owen are connected\./.test(await h.locator("[data-day-network]").innerText()) && !/wants? to connect/.test(await h.locator("[data-day-network]").innerText()));
    await home("4e-home-connected");
    // The bell leads to Community's Connected, where the request waits first. Not now takes it away.
    // Leave the first member's page before the sign-in changes, so nothing it still has open cuts the next one short.
    await h.goto("about:blank");
    await hc.addCookies([{ name: "rn_table", value: "tok-mem_abe", url: BASE }]);
    await p.request.post(`${BASE}/api/table`, { data: { action: { type: "grow.connect", member: asked.members.find((m: any) => m.first === "Abe").id } }, headers: { origin: BASE } });
    await h.goto(`${BASE}/?p=people`, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await h.getByRole("button", { name: /notification/i }).first().click();
    await h.getByText("Owen H. wants to connect").first().click();
    const ans = h.locator('[data-conn="asks"] li');
    await ans.waitFor();
    check(T("the bell line opens Connected, with the request to answer"), (await ans.count()) === 1 && /Owen wants to connect/.test(await ans.innerText()) && (await h.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)));
    await ans.getByRole("button", { name: /^Not now/ }).click();
    await ans.waitFor({ state: "detached" });
    check(T("Not now: the row goes, and no email"), mails.length === sentBefore);
    // A member still in set-up: the row is on their Home too.
    // Abe's page would see that somebody else signed in and load itself again (app/ui/whoseTab.ts), which cut this goto off once.
    await h.goto("about:blank");
    await hc.addCookies([{ name: "rn_table", value: "tok-mem_lia", url: BASE }]);
    await h.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await h.getByRole("button", { name: "Not now", exact: true }).first().click();
    const early = h.locator("[data-home-early] [data-request]");
    await early.waitFor();
    await early.scrollIntoViewIfNeeded();
    check(T("in set-up too: the row is on Home"), (await early.count()) === 1 && (await h.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)));
    await home("4f-home-setup");
    await early.getByRole("button", { name: "Not now, Owen" }).click();
    await early.waitFor({ state: "detached" });
    check(T("answered there, nothing is left behind"), (await h.locator("[data-day-requests]").count()) === 0 && mails.length === sentBefore);
    stuck = stuckHub;
    await hc.close();
    const after = (await (await p.request.get(`${BASE}/api/table?grow=note&email=jo.joined@example.com`)).json()) as any;
    check(T("and the one who asked reads Connected"), after.member?.connected === true, after.member);
    // Several addresses.
    await find("Nell");
    await sheet.locator("[data-several]").click();
    await sheet.locator("[data-invite-mails] label").nth(1).waitFor();
    check(T("several addresses: the most recent picked, both to choose from"), await sheet.locator("[data-invite-mails] input").first().isChecked());
    await shot("5-several");
    await sheet.locator("[data-invite-mails] label").nth(1).click();
    await sheet.locator("[data-row-invite]").click();
    await sheet.locator("[data-row-invited]").waitFor();
    check(T("the picked one is used, on one tap"), mails.at(-1) === "nell@nellold.example.com", mails);
    // A contact with their first name: asked.
    await find("Kit Fairmade");
    await sheet.locator("[data-row-invite]").click();
    await sheet.locator("[data-invite-maybe] button").waitFor();
    check(T("a contact that may be theirs is offered, never used by itself"), /kit@kitworks\.example\.com/.test(await sheet.locator("[data-invite-maybe]").innerText()) && (await field.inputValue()) === "");
    await shot("6-maybe");
    // LinkedIn, second.
    await find("Juno");
    const ls = p.locator("[data-linkedin-sheet]");
    const note = ls.locator("[data-linkedin-note]");
    const isNote = (x: URL) => x.searchParams.get("grow") === "note";
    // The sheet opened before the row's note landed: the row's is used when it comes, and the sheet never waits for good.
    let held = 0;
    const late = async (r: any) => {
      const k = held++;
      await new Promise((ok) => setTimeout(ok, k ? 2500 : 1200));
      await r.continue().catch(() => {});
    };
    await p.route(isNote, late);
    await sheet.locator("[data-row-invite]").click();
    await sheet.locator("[data-invite-linkedin]").click();
    const came = await note.waitFor({ timeout: 15_000 }).then(() => true, () => false);
    check(T("LinkedIn: opened before the row's note landed, the note still comes"), came && held >= 1, { held, says: await ls.innerText().catch(() => null) });
    await p.unroute(isNote, late);
    await p.keyboard.press("Escape");
    await ls.waitFor({ state: "detached" });
    // The note doesn't load, asked for again for 45 seconds (it may be an update of Merlin): it says so, with a button that asks again.
    await find("Kit Fairmade");
    const drop = (r: any) => r.abort();
    await p.route(isNote, drop);
    // Their row is open still, so it asks for its note again as it comes back.
    await find("Juno");
    await sheet.locator("[data-invite-linkedin]").click();
    const again = ls.locator("[data-linkedin-again]");
    const offered = await again.waitFor({ timeout: 70_000 }).then(() => true, () => false);
    await p.unroute(isNote, drop);
    if (offered) await again.click();
    await note.waitFor({ timeout: 30_000 });
    check(T("LinkedIn: a note that didn't load has a Try again, and it works"), offered);
    const said = (await note.inputValue()) as string;
    check(T("LinkedIn: the note and the whole join link to read"), said.includes("Juno") && new RegExp(`${BASE}/\\S*ref=`).test(said), said);
    const a = ls.locator("[data-linkedin-open]");
    check(T("one button, to their own profile"), (await a.getAttribute("href")) === "https://www.linkedin.com/in/juno-fairmade/" && (await a.innerText()).trim() === "Copy and open LinkedIn" && (await fits()));
    await shot("7-linkedin");
    const [tab] = await Promise.all([ctx.waitForEvent("page"), a.click()]);
    await tab.close().catch(() => {});
    await p.bringToFront();
    await ls.locator("[data-linkedin-sent]").waitFor();
    check(T("copied, then: paste it into your message"), (await p.evaluate(() => navigator.clipboard.readText())) === said && /Paste it into your message/.test(await p.locator("body").innerText()));
    const invited = async () => ((await (await p.request.get(`${BASE}/api/table?grow=known`)).json()) as any).people.every((x: any) => x.name !== "Juno Fairmade");
    check(T("opening LinkedIn marks nothing"), !(await invited()));
    await shot("8-paste");
    await ls.locator("[data-linkedin-sent]").click();
    await sheet.locator("[data-row-invited]").waitFor();
    check(T("I sent it: now it counts"), await invited());
    check(T("Merlin emailed nobody for it"), mails.length === 3, mails);
    // Connect in the directory, for someone with no address anywhere: the same field and the same LinkedIn sheet.
    const os = p.locator("[data-invite-one-sheet]");
    const directory = async (token: string, name: string) => {
      // The page of the member before goes first: still open, it sees somebody else is signed in and goes to the front page by itself (whoseTab.ts), past this one.
      await p.goto("about:blank");
      await ctx.addCookies([{ name: "rn_table", value: token, url: BASE }]);
      await p.goto(`${BASE}/?p=fractionals`, { waitUntil: "domcontentloaded", timeout: 90_000 });
      await p.getByPlaceholder("Name, function, industry or client").fill(name);
      await p.waitForFunction(() => document.querySelectorAll("[data-fx-card]").length === 1);
      await p.waitForTimeout(2000);
      await p.locator("[data-fx-card]").getByRole("button", { name: /^Invite/ }).click();
    };
    await directory("tok-jo", HOLD(24));
    await os.locator("[data-shares='1']").waitFor();
    check(T("the sheet is for the person tapped"), (await p.locator("body").innerText()).includes(`Invite ${HOLD(24).split(" ")[0]} to Merlin`));
    check(T("Connect with no address: the same field, and LinkedIn second"), (await os.locator("[data-invite-email]").count()) === 1 && (await os.locator("[data-invite-linkedin]").count()) === 1 && (await fits()));
    await shot("10-connect");
    await os.locator("[data-invite-email]").fill("holder.connect@typed.example.com");
    await os.locator("[data-invite-email]").press("Enter");
    // The row says it whole: "Invite sent", and "Sent" on a phone, where the name keeps its room.
    const pill = p.locator("[data-fx-card] [data-connect-pending]").first();
    await pill.waitFor();
    const says = await pill.evaluate((el: Element) => [...el.querySelectorAll("span")].filter((x) => getComputedStyle(x).display !== "none").map((x) => ({ t: x.textContent!.trim(), whole: x.scrollWidth <= x.clientWidth || getComputedStyle(x).display === "inline" })));
    check(T("sent, and the card says so"), mails.at(-1) === "holder.connect@typed.example.com" && says.length === 1 && says[0].whole && says[0].t === ((await p.evaluate(() => innerWidth)) < 700 ? "Sent" : "Invite sent"), { says, last: mails.at(-1) });
    // The sheet closes after a send, then takes its own entry off the history (app/ui/layer.tsx goBack). That step back would cut
    // the next page's load short, so it is over before another member's page is asked for.
    await os.waitFor({ state: "detached" });
    await p.waitForFunction(() => !(window.history.state as { tpSheet?: string } | null)?.tpSheet);
    // Free, at a company they haven't opened: the invite alone, said so, and no credit shown before or after.
    await directory("tok-new", HOLD(25));
    await os.locator("[data-shares='0']").waitFor();
    const free = ((await os.innerText()) as string).replace(/\s+/g, " ");
    check(T("Free, a company they haven't opened: Used only for this invite, and no credit"), /Used only for this invite\./.test(free) && !/credit|unlock/i.test(free), free);
    await shot("12-free");
    check(T("no page error"), errors.length === 0, errors);
  } catch (e) {
    await stuck?.().catch(() => {});
    check(T("the walk finishes"), false, `${(e as Error).message.slice(0, 500)} ${errors.join(" | ")} ${log.slice(-300)}`);
  } finally {
    await stopServer(server);
    box.close();
    rmSync(d, { recursive: true, force: true });
  }
}

try {
  if (process.env.INVITENOW_ONLY !== "web") await rules();
  // The rules caught every request; the browser part asks a real server here.
  globalThis.fetch = realFetch;
  if (PORT) {
    const pw = createRequire(import.meta.url)(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
    const br = await pw.chromium.launch();
    for (const w of WIDTHS) await walk(br, w);
    await br.close();
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
