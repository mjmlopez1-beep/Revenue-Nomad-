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
  st.members = [];
  const pro = { trialStartedAt: ago(90), trialEndsAt: ago(69), proUntil: ago(-20), interval: "month", paidSince: ago(69), notices: { trialEndedSeen: ago(60), proWelcomeSeen: ago(60) } };
  st.billing = { members: { mem_hub: pro, mem_jo: pro, mem_new: { trialStartedAt: ago(40), trialEndsAt: ago(19), notices: { trialEndedSeen: ago(18) } } }, events: [], payments: [], ended: [] };
  writeFileSync(path.join(d, "intel.json"), JSON.stringify(st));
  return w;
}

async function rules() {
  world(dir);
  const mails: { to: string; from: string; html: string }[] = [];
  globalThis.fetch = (async (u: RequestInfo | URL, i?: RequestInit) => {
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
  check("who owns that address: the name members see, their id and where you stand, nothing else", nameJo.name === "Jo J." && nameJo.first === "Jo" && Object.keys(nameJo).every((k) => ["id", "name", "first", "connected", "thread"].includes(k)), nameJo);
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

  console.log("\n8. The screens");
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
    check(T("it says others can unlock it, and the credit"), /Saved to Merlin\. Other members can unlock it\.\s*\+\d credit/.test((await rowOf(HOLD(20)).innerText()).replace(/\s+/g, " ")), await rowOf(HOLD(20)).innerText());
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
    const msg = p.getByRole("dialog").filter({ hasText: /Jo/ }).last();
    await msg.waitFor();
    check(T("Connect with Jo writes to Jo, who owns the address, never the row's person"), /\bJo\b/.test(await msg.innerText()) && !(await msg.innerText()).includes(first));
    await shot("3c-member-connect");
    await p.keyboard.press("Escape");
    await msg.waitFor({ state: "hidden" }).catch(() => {});
    await field.fill("holder.typed@typed.example.com");
    await field.press("Enter");
    await sheet.locator("[data-row-invited]").waitFor();
    check(T("Enter sends, the row reads Invited, with the credit really earned"), mails.join() === "holder.typed@typed.example.com" && /Invited\s*\+\d credit/.test((await rowOf(HOLD(20)).innerText()).replace(/\s+/g, " ")), { mails, row: await rowOf(HOLD(20)).innerText() });
    await shot("4-sent");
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
    await sheet.locator("[data-row-invite]").click();
    await sheet.locator("[data-invite-linkedin]").click();
    const ls = p.locator("[data-linkedin-sheet]");
    const note = ls.locator("[data-linkedin-note]");
    await note.waitFor();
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
    check(T("Merlin emailed nobody for it"), mails.length === 2, mails);
    // Free, at a company they haven't opened: the invite alone, said so, and no credit shown before or after.
    await ctx.addCookies([{ name: "rn_table", value: "tok-new", url: BASE }]);
    await p.goto(`${BASE}/?p=fractionals`, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await p.locator("input[type=search]:visible, input[placeholder*=ame]:visible").first().fill(HOLD(25));
    await p.waitForTimeout(2500);
    await p.getByRole("button", { name: /^(Connect|Invite)/ }).first().click();
    await os.locator("[data-shares='0']").waitFor();
    const free = ((await os.innerText()) as string).replace(/\s+/g, " ");
    check(T("Free, a company they haven't opened: Used only for this invite, and no credit"), /Used only for this invite\./.test(free) && !/credit|unlock/i.test(free), free);
    await shot("12-free");
    check(T("no page error"), errors.length === 0, errors);
  } catch (e) {
    check(T("the walk finishes"), false, `${(e as Error).message.slice(0, 500)} ${errors.join(" | ")} ${log.slice(-300)}`);
  } finally {
    server.kill();
    box.close();
    rmSync(d, { recursive: true, force: true });
  }
}

try {
  if (process.env.INVITENOW_ONLY !== "web") await rules();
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
