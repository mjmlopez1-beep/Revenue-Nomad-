/**
 * Checks of PMF F4, invites in context and referred leads (lib/peers.ts peer.pass / peer.refer / peer.linkOff /
 * peer.linkAgain / peer.offerNo, leadLinkPage, acceptLeadLink, settleLeadLinks; lib/grow.ts referRefusal, takeAddress,
 * sendToAddress; app/post/company/referOffer.ts; the F4 screens' words): no server. lib/table.ts runs in process on a
 * made-up seed in a temporary data dir, with email on and its endpoint, and every other fetch, replaced: nothing leaves
 * the machine. Every person, company and address is made up.
 *
 *   npx tsx scripts/test-f4.mts      exits 1 on any failure
 *
 * Covered:
 *  - the offer card's three offers and when none shows; the prefilled reason; the words;
 *  - pod mates first in the Refer sheet, tagged In your pod;
 *  - a company locked to the sender: referred, described to the sender, never named, nothing opens (no gift);
 *  - someone not on Merlin: one email on the tap (See the lead, Don't email me again, List-Unsubscribe, from "<name> via
 *    Merlin"), never their address in any view, a member's address refused, duplicates refused, the address cap, the
 *    never-email list;
 *  - the private page: the sender's first name, facts, no rates, no addresses, a locked company described; ends after
 *    14 days; Turn off; Send a new link;
 *  - Accept: the join path with the sender's code; the join settles it: connected (their thread), the lead taken and
 *    waiting at Target, the sender sees Accepted (never Opened);
 *  - the 10 a day, shared by members and email;
 *  - Not now twice: the offer rests for 30 days;
 *  - copy: no em dashes, never "we", no tool words, buttons of 2 to 4 words.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-f4-"));
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const TEST_KEY = Buffer.alloc(32, 9).toString("base64");

const co = (id: string, name: string, industry: string, employees: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry, employees, revenue: "$5M–$20M", hq: "Denver, CO" } });
const companies = [co("c_acme", "Acme Robotics", "SaaS", "51–200"), co("c_cedar", "Cedarline Pay", "Fintech", "51–200"), co("c_birch", "Birchway Health", "SaaS", "51–200")];
const seat = (id: string, companyId: string, operator: string | null, role: string, fn: string, start: string, status: string, extra: Record<string, unknown> = {}) => ({
  id,
  companyId,
  verified: false,
  fields: { source: extra.source ?? "Member success story", ...(operator ? { operator } : {}), role, function: fn, type: "Fractional", start, status, ...(status === "Active" ? { end: "Ongoing" } : status === "Ended" ? { end: "2025" } : {}), ...((extra.fields as object) ?? {}) },
});
const engagements = [
  seat("e_acme_role", "c_acme", null, "Fractional CFO", "Finance", "2026-10", "Open role", { source: "Demand scan", fields: { posting: "https://jobs.example/acme-cfo", rate: "$9k/mo" } }),
  seat("e_cara_birch", "c_birch", "Cara Diaz", "Fractional CMO", "Marketing", "2025-06", "Active"),
  seat("e_finn_cedar", "c_cedar", "Finn Holt", "Fractional CFO", "Finance", "2023-02", "Ended"),
];
const M = (id: string, name: string, title: string) => ({ id, name, email: `${id}@example.com`, title, token: `tok-${id}` });
const members = [
  M("mem_ana", "Ana Ruiz", "Fractional VP Sales"),
  M("mem_cara", "Cara Diaz", "Fractional CMO"),
  M("mem_finn", "Finn Holt", "Fractional CFO"),
  M("mem_ivy", "Ivy Moss", "Fractional Head of Product Marketing"),
  M("mem_kai", "Kai Brandt", "Fractional CRO"),
];
const seed = { builtAt: ago(30 * DAY), members, companies, engagements, contacts: [] };
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

const ICP = { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: ["United States"] };
const P = (fn: string, title: string) => ({ onboarded: true, function: fn, title, fractionals: true, icp: ICP });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: { "c_acme.identity": ["mem_ana"], "e_acme_role.posting": ["mem_ana"], "e_acme_role.rate": ["mem_ana"] },
    seen: Object.fromEntries(members.map((m) => [m.id, ago(HOUR)])),
    profiles: { mem_ana: P("Sales", "Fractional VP Sales"), mem_cara: P("Marketing", "Fractional CMO"), mem_finn: P("Finance", "Fractional CFO"), mem_ivy: P("Product Marketing", "Fractional Head of Product Marketing"), mem_kai: P("Sales", "Fractional CRO") },
    members: [],
    conversations: [],
    peers: { passes: [], teams: [], circles: [], mutes: {}, seen: {} },
  }),
);

type Mail = { to: string; subject: string; text: string; html: string; from?: string; headers?: Record<string, string> };
const mails: Mail[] = [];
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RESEND_API_KEY: "re_test_f4",
  RN_EMAIL_FROM: "Merlin <merlin@example.com>",
  RN_EMAIL_API_URL: "https://mail.example.test/emails",
  RN_PODS: "1",
});
for (const k of ["RN_POD_REACH", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_FREE_COMPANY", "RN_GOOGLE", "RN_BILLING"]) delete process.env[k];
globalThis.fetch = (async (url: unknown, init?: { body?: unknown }) => {
  if (String(url) === "https://mail.example.test/emails") {
    const b = JSON.parse(String(init?.body ?? "{}"));
    mails.push({ to: b.to?.[0], subject: b.subject, text: b.text, html: b.html, from: b.from, headers: b.headers });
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

// Made-up addresses on made-up domains (fetch is replaced: nothing is sent).
const PAT = "pat.lane@northfieldadvisors.co";
const JO = "jo.stone@harborpointcfo.co";
const RAY = "ray.oak@quillstonepartners.co";

async function main() {
  const t = await import("../lib/table");
  const peers = await import("../lib/peers");
  const core = await import("../lib/peersCore");
  const grow = await import("../lib/grow");
  const offer = await import("../app/post/company/referOffer");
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
  const ACME = pub("c_acme");
  const CEDAR = pub("c_cedar");
  const BIRCH = pub("c_birch");

  /* ---------- the offer card ---------- */
  console.log("\nThe offer card (referOfferFor)");
  {
    const base = { label: "Acme Robotics", myFn: "Sales", hiring: [] as string[], wayIn: true, wayWait: false, holder: null as string | null, off: false };
    const out = offer.referOfferFor({ ...base, hiring: ["Finance"] });
    check("outside their function: Refer a lead", out?.kind === "outside" && out.head === "Acme Robotics needs a Finance leader, not a Sales one" && out.line === "A Finance fractional you know could take it.", out);
    const two = offer.referOfferFor({ ...base, hiring: ["Sales", "Marketing"] });
    check("two functions hiring, theirs one of them: Team up", two?.kind === "partner" && two.head === "Acme Robotics is hiring in Sales and Marketing", two);
    check("never Team up at a locked company (a team-up names it)", offer.referOfferFor({ ...base, label: "This company", locked: true, hiring: ["Sales", "Marketing"] }) === null);
    const ask = offer.referOfferFor({ ...base, hiring: ["Sales"], wayIn: false, holder: "Finn" });
    check("their function, no way in, a member held a seat: Ask a fractional", ask?.kind === "ask" && ask.head === "Acme Robotics has no way in yet" && ask.line === "Finn held a seat there.", ask);
    check("no ask while the way in is still being worked out", offer.referOfferFor({ ...base, hiring: ["Sales"], wayIn: false, wayWait: true, holder: "Finn" }) === null);
    check("their function with a way in: no card at all", offer.referOfferFor({ ...base, hiring: ["Sales"] }) === null);
    check("nothing hiring: no card", offer.referOfferFor(base) === null);
    check("Not now: no card", offer.referOfferFor({ ...base, hiring: ["Finance"], off: true }) === null);
    const lockedOut = offer.referOfferFor({ ...base, label: "This company", locked: true, hiring: ["Finance"] });
    check("a locked company is offered, named only as This company", lockedOut?.kind === "outside" && /^This company needs/.test(lockedOut.head));
    for (const o of [out, two, ask, lockedOut]) check(`  "${o?.head}": a short line of 12 words or fewer`, !!o && o.line.split(/\s+/).length <= 12);
  }

  /* ---------- the words ---------- */
  console.log("\nThe words");
  check("the prefilled reason names the need", core.referWhy({ fn: "Finance" }) === "You'd be great as their Finance leader." && core.referWhy({ fn: null }) === "You'd do great work here.");
  check("Accept {Name}'s invite, and the line under it", core.acceptWords("Ana") === "Accept Ana's invite" && core.connectedWords("Ana") === "You'll be connected with Ana on Merlin.");
  check("the sender's statuses: Sent, Accepted, In their pipeline, Expired, Turned off, Not for them; never Opened", JSON.stringify(Object.values(core.REFER_STATUS_WORDS)) === JSON.stringify(["Sent", "Accepted", "In their pipeline", "Expired", "Turned off", "Not for them"]) && !JSON.stringify(core.REFER_STATUS_WORDS).includes("Open"));
  check("an address is cleaned and checked", core.cleanAddress(" Pat.Lane@NorthfieldAdvisors.co ") === PAT && core.cleanAddress("pat at north") === null);
  check("the link lasts 14 days", core.LINK_DAYS === 14 && core.linkStatus({ exp: ago(-DAY) }, t0) === "sent" && core.linkStatus({ exp: ago(1) }, t0) === "expired" && core.linkStatus({ exp: ago(-DAY), off: ago(1) }, t0) === "off" && core.linkStatus({ exp: ago(DAY), joined: "m" }, t0) === "accepted");

  /* ---------- pod mates first ---------- */
  console.log("\nThe Refer sheet: pod mates first");
  {
    await t.tableInternals.mutate((st) => {
      (st as { pods?: unknown }).pods = { list: [{ id: "pod_f4", name: "Denver SaaS", leader: "mem_ana", icp: null, createdAt: ago(DAY), link: "", members: [{ id: "mem_ana" }, { id: "mem_ivy" }], invites: [], board: { cards: [], prefs: {} } }] };
    });
    const picks = (await peers.peerPicks(tok("mem_ana"), ACME, null))!;
    check("Ivy, Ana's pod mate, comes first, tagged In your pod", picks.picks[0]?.first === "Ivy" && picks.picks[0]?.pod === true && picks.picks[0]?.why === "In your pod", picks.picks.map((p) => [p.first, p.pod, p.why]));
    check("nobody else is tagged", picks.picks.slice(1).every((p) => !p.pod));
    delete process.env.RN_PODS;
    const podsOff = (await peers.peerPicks(tok("mem_ana"), ACME, null))!;
    check("with pods off (RN_PODS unset), nobody is tagged In your pod", podsOff.picks.every((p) => !p.pod));
    process.env.RN_PODS = "1";
    // The prefilled reason names the function the lead needs (its open role's), never the sender's own.
    check("the default reason names the needed function: Acme needs Finance, Ana is Sales", picks.needs === "Finance" && core.referWhy({ fn: picks.needs }) === "You'd be great as their Finance leader.", picks.needs);
    const withRole = (await peers.peerPicks(tok("mem_ana"), ACME, pub("e_acme_role")))!;
    check("  with the open role picked too", withRole.needs === "Finance");
    const sheet = readFileSync(path.join(process.cwd(), "app/post/PeerSheets.tsx"), "utf8");
    check("  the sheet prefills from that need, never the member's function", /setWhy\(referWhy\(\{ fn: data\.needs \}\)\)/.test(sheet) && !/referWhy\(\{ fn: (ui\.me|me)\./.test(sheet));
    check("a row says the title alone when the reason only restates the function", core.pickLine({ title: "Fractional CMO", fn: "Marketing", why: "A Marketing fractional" }) === "Fractional CMO" && core.pickLine({ title: null, fn: "Finance", why: "A Finance fractional" }) === "Fractional Finance");
    check("  and keeps a reason that adds something", core.pickLine({ title: "Fractional CMO", fn: "Marketing", why: "In your pod" }) === "Fractional CMO · In your pod");
    check("  the sheet's rows use it", (sheet.match(/pickLine\(p\)/g) ?? []).length >= 2 && !/p\.title \|\| \(p\.fn \? `Fractional/.test(sheet));
    check("no search line above the field: the placeholder says it", !/<label className="pe-label pe-find-l"/.test(sheet) && /aria-label=\{FIND_PLACEHOLDER\}/.test(sheet));
    check("no email address in the picks", !JSON.stringify(picks).includes("@"));
    const lockedPicks = (await peers.peerPicks(tok("mem_ana"), CEDAR, null))!;
    check("a company locked to Ana: the sheet opens, the company described, never named", !!lockedPicks && lockedPicks.locked === true && !JSON.stringify(lockedPicks).includes("Cedarline"), lockedPicks && { locked: lockedPicks.locked, label: lockedPicks.label, name: lockedPicks.name });
  }

  /* ---------- a locked company to a member ---------- */
  console.log("\nA company locked to the sender, to a member");
  {
    check("Cedarline is locked to Ana and to Cara", (await hiddenFor("mem_ana", "c_cedar")) === true && (await hiddenFor("mem_cara", "c_cedar")) === true);
    const r = await act("mem_ana", { type: "peer.pass", companyId: CEDAR, memberId: pub("mem_cara"), note: "You'd do great work here.", way: false });
    check("referred: Referred to Cara.", r.message === "Referred to Cara.", r.message);
    check("nothing opens for Cara: she sees it on her own plan (no gift when the sender is locked)", (await hiddenFor("mem_cara", "c_cedar")) === true);
    check("nothing opens for Ana either", (await hiddenFor("mem_ana", "c_cedar")) === true);
    const cara = await view("mem_cara");
    const lead = cara.inbox.find((l) => l.status === "new");
    check("Cara has it waiting, never named", !!lead && !JSON.stringify(cara.inbox).includes("Cedarline"), cara.inbox);
    /* What a lead card, its conversation and the connector say: that it opened free only when this lead opened it. */
    {
      // The page's stylesheets are the bundler's: nothing here.
      const { createRequire } = await import("node:module");
      createRequire(import.meta.url).extensions[".css"] = () => {};
      const React = (await import("react")).default;
      (globalThis as { React?: unknown }).React = React;
      const { renderToStaticMarkup } = await import("react-dom/server");
      const { LeadCard } = await import("../app/post/Peers");
      const { UiCtx } = await import("../app/post/ui");
      const M = await import("../app/post/messages/model");
      const mcp = await import("../lib/mcp/peers");
      const says = async (id: string, by: string, leadId: string) => {
        const l = (await view(id)).inbox.find((y) => y.id === leadId)!;
        const sent = (await view(by)).sent.find((y) => y.id === leadId)!;
        const out = (await mcp.leadsPassedToMe({ member: (await t.memberForToken(tok(id)))!, origin: "https://post.example.com" } as never)).passed_to_you as { lead_id: string; opened_free?: boolean }[];
        const card = renderToStaticMarkup(React.createElement(UiCtx.Provider, { value: { me: {}, busy: new Set() } as never }, React.createElement(LeadCard, { l, openCompany: () => {} })));
        return { opened: l.opened ?? false, card: /Opened free for you/.test(card), theirs: / is open for you, free/.test(M.contextLine({ with: { first: "Pat" }, about: { companyId: "" } } as never, "lead", l)), mine: /opened free/.test(M.contextLine({ with: { first: "Pat" }, about: { companyId: "" } } as never, "lead", sent)), tool: out.find((y) => y.lead_id === leadId)?.opened_free ?? false };
      };
      const shut = await says("mem_cara", "mem_ana", lead!.id);
      check("still locked for Cara: no card, conversation or tool says it opened", Object.values(shut).every((v) => v === false), shut);
      const before = await hiddenFor("mem_cara", "c_acme");
      await act("mem_ana", { type: "peer.pass", companyId: ACME, memberId: pub("mem_cara"), note: "This one is open to me." });
      const got = (await view("mem_cara")).inbox.find((y) => y.company === ACME)!;
      const open = await says("mem_cara", "mem_ana", got.id);
      check("one Ana can see opened for Cara: every one of them says so", before === true && (await hiddenFor("mem_cara", "c_acme")) === false && Object.values(open).every((v) => v === true), { before, open });
      await t.tableInternals.mutate((st) => void (st.peers!.passes = st.peers!.passes.filter((q) => q.id !== got.id)));
    }
    /* Every line in the app that says a referred company opened hangs on that lead; no general line promises it. */
    {
      const { globSync } = await import("node:fs");
      const bad: string[] = [];
      for (const f of globSync("{app,lib}/**/*.{ts,tsx}", { cwd: process.cwd() })) {
        const lines = readFileSync(path.join(process.cwd(), f), "utf8").split("\n");
        lines.forEach((x, i) => {
          if (/^\s*(\*|\/\/|\/\*)/.test(x)) return;
          if (/pened free for (you|them)|open for you, free/.test(x) && !/\.opened/.test(x) && !/\.opened/.test(lines[i - 1] ?? "")) bad.push(`${f}:${i + 1}`);
          if (/refer[^"`]*\bopens free for you|company opens free for (them|the fractional)(?! when)[^"`]*earn|referred to you opens free|"Free for them"/i.test(x)) bad.push(`${f}:${i + 1}`);
        });
      }
      check("no line promises that a referred company opens", !bad.length, bad);
    }
    const mine = (await view("mem_ana")).referred ?? [];
    check("Leads you referred: described, Sent, never named", mine[0]?.kind === "member" && mine[0]?.status === "sent" && /^A Fintech company/.test(mine[0]?.label ?? "") && !JSON.stringify(mine).includes("Cedarline"), mine);
  }

  /* ---------- someone not on Merlin ---------- */
  console.log("\nSomeone not on Merlin: one email, on the tap");
  let patLinkId = "";
  let patKey = "";
  {
    const before = mails.length;
    const r = await act("mem_ana", { type: "peer.refer", companyId: ACME, name: "Pat Lane", email: PAT, why: "You'd be great as their Finance leader.", way: false, roleId: pub("e_acme_role") });
    check("Sent. Merlin emailed Pat the lead.", r.message === "Sent. Merlin emailed Pat the lead.", r.message);
    await new Promise((res) => setTimeout(res, 80));
    const m = mails.slice(before);
    check("one email, to Pat", m.length === 1 && m[0]!.to === PAT, m.map((x) => x.to));
    const e = m[0]!;
    check("its subject: Ana thinks Acme Robotics fits you", /Ana thinks Acme Robotics fits you/.test(e.subject), e.subject);
    check("one button: See the lead, to the private page", /See the lead/.test(e.html) && /https:\/\/post\.example\.com\/l\/[A-Za-z0-9_-]{20,}/.test(e.html));
    check("one tap Don't email me again, and List-Unsubscribe", /Don(&#39;|'|’)t email me again/.test(e.html) && /\/api\/grow\/stop\?i=ll/.test(e.html) && !!Object.entries(e.headers ?? {}).find(([k, v]) => /^list-unsubscribe$/i.test(k) && /\/api\/grow\/stop\?i=ll/.test(v)), e.headers);
    check("from Ana Ruiz via Merlin", /Ana Ruiz via Merlin/.test(e.from ?? ""), e.from);
    check("no reminder promised, no rate, no other address", /No reminder follows/.test(e.text) && !/\$9k/.test(e.text + e.html) && !/mem_ana@example\.com/.test(e.text + e.html));
    check("never an em dash in the email", !/—/.test(e.subject + e.text + e.html));
    const s = await t.loadState();
    const l = s.peers!.links!.find((y) => y.email === PAT)!;
    patLinkId = l.id;
    patKey = l.key;
    check("the link lasts 14 days", Math.abs(Date.parse(l.exp) - Date.parse(l.at) - 14 * DAY) < 1000);
    const v = await view("mem_ana");
    check("Pat's address is in no view", !JSON.stringify(v).includes(PAT) && !JSON.stringify(v).includes("northfield"));
    check("Leads you referred: Acme Robotics to Pat, Sent", v.referred?.find((x) => x.id === patLinkId)?.status === "sent" && v.referred?.find((x) => x.id === patLinkId)?.label === "Acme Robotics");
    check("the same lead to Pat again is refused", /referred this one to Pat already/.test((await refused("mem_ana", { type: "peer.refer", companyId: ACME, name: "Pat Lane", email: PAT })) ?? ""));
    check("a member's address is refused: pick them from the list", /on Merlin already/.test((await refused("mem_ana", { type: "peer.refer", companyId: ACME, name: "Kai Brandt", email: "mem_kai@example.com" })) ?? ""));
    check("their own address is refused", !!(await refused("mem_ana", { type: "peer.refer", companyId: ACME, name: "Ana Ruiz", email: "mem_ana@example.com" })));
    check("a bad address is refused with the format", /like pat@company\.com/.test((await refused("mem_ana", { type: "peer.refer", companyId: ACME, name: "Pat Lane", email: "pat at north" })) ?? ""));
    check("no name is refused", /Add their name/.test((await refused("mem_ana", { type: "peer.refer", companyId: ACME, name: "", email: RAY })) ?? ""));
  }

  /* ---------- the private page ---------- */
  console.log("\nThe private page");
  {
    const pg = (await peers.leadLinkPage(patKey))!;
    check("open, from Ana, Acme named (Ana sees it)", pg.state === "open" && pg.from === "Ana" && pg.head === "Ana thinks Acme Robotics fits you.", pg);
    check("Accept Ana's invite, You'll be connected with Ana on Merlin.", pg.accept === "Accept Ana's invite" && pg.connected === "You'll be connected with Ana on Merlin.");
    check("her reason, the seat, the facts", pg.why === "You'd be great as their Finance leader." && /Finance/.test(pg.seat ?? "") && pg.facts.length > 0, pg);
    check("the page's seat and the default reason name the same function", (pg.seat ?? "").includes("Finance") && core.referWhy({ fn: "Finance" }) === pg.why);
    check("never a rate, an address or another member", !/\$9k|@|Cara|Finn|Kai|Ivy/.test(JSON.stringify(pg)), pg);
    check("an unknown key opens nothing", (await peers.leadLinkPage("nope")) === null);
    // A company locked to the sender: described on the page and in the email.
    const before = mails.length;
    await act("mem_ana", { type: "peer.refer", companyId: CEDAR, name: "Ray Oak", email: RAY, why: "You'd do great work here." });
    await new Promise((res) => setTimeout(res, 80));
    const ray = (await t.loadState()).peers!.links!.find((y) => y.email === RAY)!;
    const rp = (await peers.leadLinkPage(ray.key))!;
    check("a company locked to Ana: described on the page, never named", /^Ana thinks a Fintech company/.test(rp.head) && !JSON.stringify(rp).includes("Cedarline"), rp.head);
    check("  and in the email", mails.length === before + 1 && !/Cedarline/.test(mails[mails.length - 1]!.subject + mails[mails.length - 1]!.html));
  }

  /* ---------- the never-email list and the cap ---------- */
  console.log("\nDon't email me again, and the address cap");
  {
    const ray = (await t.loadState()).peers!.links!.find((y) => y.email === RAY)!;
    await grow.stopMail(ray.id);
    check("Don't email me again: Ray's address is on the never-email list", ((await t.loadState()).grow?.noMail ?? []).length > 0);
    check("  another member's lead to Ray is refused", /asked Merlin not to email them/.test((await refused("mem_finn", { type: "peer.refer", companyId: BIRCH, name: "Ray Oak", email: RAY })) ?? ""));
    const s = await t.loadState();
    const room = grow.referRefusal(await t.loadSeed(), s, members[3] as never, JO, t0);
    check("Jo can be emailed", room === null, room);
  }

  /* ---------- Turn off, ends, Send a new link ---------- */
  console.log("\nTurn off, 14 days, Send a new link");
  {
    check("Send a new link before it ends is refused", /still opens/.test((await refused("mem_ana", { type: "peer.linkAgain", id: patLinkId })) ?? ""));
    await t.tableInternals.mutate((st) => void (st.peers!.links!.find((y) => y.id === patLinkId)!.exp = ago(1)));
    const pg = (await peers.leadLinkPage(patKey))!;
    check("after 14 days the page has ended", pg.state === "expired");
    check("  Accept does nothing", (await peers.acceptLeadLink(patKey)) === null);
    check("  Ana sees Expired", (await view("mem_ana")).referred?.find((x) => x.id === patLinkId)?.status === "expired");
    const before = mails.length;
    const again = await act("mem_ana", { type: "peer.linkAgain", id: patLinkId });
    await new Promise((res) => setTimeout(res, 80));
    check("Send a new link: one more email, the old one gone", /new link/.test(again.message) && mails.length === before + 1 && !(await t.loadState()).peers!.links!.some((y) => y.id === patLinkId));
    const fresh = (await t.loadState()).peers!.links!.find((y) => y.email === PAT)!;
    check("  the new page is open", (await peers.leadLinkPage(fresh.key))?.state === "open");
    const off = await act("mem_ana", { type: "peer.linkOff", id: fresh.id });
    check("Turn off: the link no longer opens", /no longer opens/.test(off.message) && (await peers.leadLinkPage(fresh.key))?.state === "off" && (await peers.acceptLeadLink(fresh.key)) === null);
    check("  Ana sees Turned off", (await view("mem_ana")).referred?.find((x) => x.id === fresh.id)?.status === "off");
    check("only Ana can turn off her link", /isn't there anymore/.test((await refused("mem_finn", { type: "peer.linkOff", id: fresh.id })) ?? ""));
  }

  /* ---------- Accept, join, settle ---------- */
  console.log("\nAccept and the join");
  {
    await act("mem_ana", { type: "peer.refer", companyId: ACME, name: "Jo Stone", email: JO, why: "You'd be great as their Finance leader.", way: false });
    const l = (await t.loadState()).peers!.links!.find((y) => y.email === JO)!;
    check("the link keeps that Ana could see the company when they sent it", l.gift === true, l.gift);
    const to = await peers.acceptLeadLink(l.key);
    const code = new URL(`https://x${to}`).searchParams.get("ref");
    check("Accept: the join with Ana's code, Jo's address filled in", !!to && !!code && to.includes(encodeURIComponent(JO)), to);
    check("  marked tapped", !!(await t.loadState()).peers!.links!.find((y) => y.id === l.id)!.tapped);
    const jo = await t.joinMember("Jo Stone", JO, code);
    check("settled at sign-in", (await peers.settleLeadLinks(jo.id)) === true && (await peers.settleLeadLinks(jo.id)) === false);
    const s = await t.loadState();
    const link = s.peers!.links!.find((y) => y.id === l.id)!;
    const pass = s.peers!.passes.find((q) => q.id === link.passId)!;
    check("the lead is Jo's, taken, no credit paid", !!pass && pass.to === jo.id && pass.by === "mem_ana" && pass.status === "taken");
    const entry = s.pipeline?.[jo.id]?.entries.find((e) => e.companyId === "c_acme");
    check("waiting at Target in Jo's pipeline, Ana's lead on it", entry?.stage === "reach" && entry.lead?.by === "mem_ana", entry);
    check("the company is open for Jo, as a lead passed in the app opens it, and for nobody else", (await t.viewPatch(jo.token, [ACME]))?.companies?.find((c) => c.id === ACME)?.hidden === false && pass.opened === true);
    check("connected: Ana and Jo have a thread", !!pass.conversationId && (s.conversations ?? []).some((c) => c.id === pass.conversationId && [c.a, c.b].includes(jo.id) && [c.a, c.b].includes("mem_ana")));
    const ana = (await view("mem_ana")).referred!.find((x) => x.id === l.id)!;
    check("Ana sees Accepted (never Opened)", ana.status === "accepted" && core.REFER_STATUS_WORDS[ana.status] === "Accepted", ana);
    check("  and the page says it is in their pipeline", (await peers.leadLinkPage(l.key))?.state === "joined");
    // Blocked, by either of them: true while the lead is still in Jo's pipeline, and never "in your pipeline" once it isn't. No word of why.
    const pageNow = async () => { const p = await peers.leadLinkPage(l.key); return p?.state; };
    for (const [a, b] of [["mem_ana", jo.id], [jo.id, "mem_ana"]]) {
      await t.tableInternals.mutate((st) => void (st.blocks = { [a]: [b] }));
      check(`  ${a === jo.id ? "Jo blocks Ana" : "Ana blocks Jo"}: still in the pipeline, still said`, (await pageNow()) === "joined");
    }
    let kept: unknown;
    await t.tableInternals.mutate((st) => { kept = st.pipeline![jo.id]; delete st.pipeline![jo.id]; });
    check("  blocked and not in the pipeline: no longer available", (await pageNow()) === "gone");
    await t.tableInternals.mutate((st) => void (st.blocks = {}));
    check("  not in the pipeline for any other reason: the same words", (await pageNow()) === "gone");
    await t.tableInternals.mutate((st) => void (st.pipeline![jo.id] = kept as never));
    check("  and Turn off does nothing now", /accepted it already/.test((await act("mem_ana", { type: "peer.linkOff", id: l.id })).message));
  }

  /* ---------- the 10 a day, shared ---------- */
  console.log("\nThe 10 a day, members and email together");
  {
    let n = (await view("mem_ana")).passesLeft;
    check("the referrals so far count, by email and to members", n > 0 && n <= core.PASS_DAILY - 4, n);
    const combos = ["mem_finn", "mem_kai", "mem_ivy", "mem_cara"].flatMap((m) => [ACME, BIRCH].map((c) => [m, c] as const));
    for (const [m, c] of combos) {
      if (n <= 0) break;
      await act("mem_ana", { type: "peer.pass", companyId: c, memberId: pub(m) }).catch(() => null);
      n = (await view("mem_ana")).passesLeft;
    }
    check("the limit reached", n === 0, n);
    check("a member referral past it: You can refer 10 leads a day", /You can refer 10 leads a day\. Refer more tomorrow\./.test((await refused("mem_ana", { type: "peer.pass", companyId: CEDAR, memberId: pub("mem_kai") })) ?? ""));
    check("an email referral past it: the same words", /You can refer 10 leads a day/.test((await refused("mem_ana", { type: "peer.refer", companyId: ACME, name: "Lee Park", email: "lee.park@ridgewoodops.co" })) ?? ""));
  }

  /* ---------- Not now ---------- */
  console.log("\nNot now on the offer");
  {
    await act("mem_finn", { type: "peer.offerNo", companyId: ACME });
    let o = (await view("mem_finn")).referOffer;
    check("Not now once: hidden on that company, not resting", !!o && o.cos.includes(ACME) && o.until === null, o);
    await act("mem_finn", { type: "peer.offerNo", companyId: BIRCH });
    o = (await view("mem_finn")).referOffer;
    check("Not now twice: rests 30 days on every company page", !!o?.until && Math.abs(Date.parse(o.until) - t0 - 30 * DAY) < 60_000, o);
    check("another member's offer is untouched", (await view("mem_cara")).referOffer?.until == null);
  }

  /* ---------- copy ---------- */
  console.log("\nThe words on the F4 screens");
  {
    const root = process.cwd();
    const said = (f: string) => readFileSync(path.join(root, f), "utf8").replace(/^\s*(\*|\/\/|\/\*).*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
    const files = ["app/post/company/referOffer.ts", "app/l/[key]/page.tsx", "app/post/PeerSheets.tsx", "app/post/company/sections/Record.tsx", "app/post/ui3/ActNow.tsx", "app/post/seatsPage/ServedWith.tsx", "app/post/ui3/work/community/CommunityPage.tsx"];
    const all = files.map(said).join("\n");
    check("no em dashes", !/—/.test(all), files.filter((f) => /—/.test(said(f))));
    const strings = [...all.matchAll(/"([^"\n]{3,})"|`([^`\n]{3,})`|>\s*([A-Z][^<>{}\n]{3,})\s*</g)].map((m) => m[1] ?? m[2] ?? m[3]!).filter((x) => /\s/.test(x) && /^[A-Z]/.test(x));
    // A member's own words in their draft ("I", "our own part") are theirs; Merlin never says "we".
    check("never \"we\" in member-facing words", !strings.some((x) => /\b[Ww]e\b|\b[Ww]e're\b/.test(x)), strings.filter((x) => /\b[Ww]e\b/.test(x)));
    check("no tool words (AI, Claude, ChatGPT, GPT)", !strings.some((x) => /\bAI\b|Claude|ChatGPT|\bGPT/.test(x)), strings.filter((x) => /\bAI\b|Claude|ChatGPT/.test(x)));
    const buttons = ["Refer it", "Bring in a partner", "Ask a fractional", "Not now", "See the lead", "Turn off", "Send a new link", core.acceptWords("Ana"), "Refer Ana"];
    check("buttons of 2 to 4 words", buttons.every((b) => b.split(/\s+/).length >= 2 && b.split(/\s+/).length <= 4), buttons.filter((b) => b.split(/\s+/).length > 4));
    const rec = said("app/post/company/sections/Record.tsx");
    check("the offer is in the company page's More menu, with its reason under it (owner, Dec 22, 2026: no card of its own)", ((m) => /label: "Refer it to a fractional", sub: offer\?\.kind === "outside" \? offer\.head/.test(m) && /label: "Bring in a partner", sub: offer\?\.kind === "partner" \? offer\.head/.test(m) && /referOfferFor\(/.test(m))(readFileSync(path.join(process.cwd(), "app/post/ui3/Company.tsx"), "utf8")) && !/ReferOfferCard/.test(rec));
    check("no \"Pass\" wording on the F4 screens", !/\bPass (it|a lead|to a|this)\b|Leads you passed/.test(all));
    check("Leads you referred, with Turn off and Send a new link", /Leads you referred/.test(said("app/post/ui3/work/community/CommunityPage.tsx")) && /Turn off/.test(said("app/post/ui3/work/community/CommunityPage.tsx")) && /Send a new link/.test(said("app/post/ui3/work/community/CommunityPage.tsx")));
    check("Act now's Not a fit folds to Know someone it fits? with Refer it", /Off your list\. Know someone it fits\?/.test(said("app/post/ui3/ActNow.tsx")) && /data-refer-fold/.test(said("app/post/ui3/ActNow.tsx")));
    check("the private page is noindex, and its Accept posts (never a GET that changes state)", /robots:\s*\{\s*index:\s*false/.test(readFileSync(path.join(root, "app/l/[key]/page.tsx"), "utf8")) && /method="post"/i.test(readFileSync(path.join(root, "app/l/[key]/page.tsx"), "utf8")) && /export async function POST/.test(readFileSync(path.join(root, "app/l/[key]/accept/route.ts"), "utf8")));
    check("the join settles referred leads at sign-in", /settleLeadLinks\(memberId\)/.test(readFileSync(path.join(root, "app/api/table/route.ts"), "utf8")));
  }

  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
