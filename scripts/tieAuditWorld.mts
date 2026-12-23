/**
 * A made-up world the size of the real one, for scripts/audit-ties.mts: 24,000 companies and five members who bring in
 * different sources (Google only, LinkedIn only, a contacts file only, all of them, none). Every kind of tie is planted many
 * times at companies picked by a seeded draw, with what is true of each written down beside it. Every company, person,
 * address and token is invented here; nothing is read from anywhere.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { calendarSource, contactsSource, gmailSource, makeDirectory, nameMatchKey } from "../lib/google/compute";
import { dice } from "./dice.mjs";

const DAY = 86_400_000;
export const KINDS = ["google", "linkedin", "csv", "all", "none"] as const;
export type Kind = (typeof KINDS)[number];
export const MEM = Object.fromEntries(KINDS.map((k) => [k, `mem_audit_${k}`])) as Record<Kind, string>;
export const TOKEN = Object.fromEntries(KINDS.map((k) => [k, `tok-audit-${k}-0001`])) as Record<Kind, string>;

/** What must be true of one planted person at one company. */
export interface Truth {
  kind: Kind;
  co: string;
  /** The case, in a few words. */
  what: string;
  name: string;
  /** own: their own path. ask: "Is this your contact?" first. quiet: no path and no name anywhere. fact: no tie, an invitation said as one. */
  want: "own" | "ask" | "quiet" | "fact" | "notouch" | "wrote";
  role: "works" | "decides" | "holds" | "held";
  /** Their function, for a seat. */
  fn?: string;
  /** The address the member has for them. */
  email?: string;
  /** An address of someone else of the same name: never theirs. */
  notEmail?: string;
  /** Asked about under the name the seat has. */
  seatName?: string;
}

const A = ["Bar", "Cor", "Dal", "Fen", "Gar", "Hol", "Kel", "Lan", "Mor", "Nor", "Pel", "Quin", "Ros", "Sal", "Tar", "Ver", "Wil", "Yar", "Zel", "Bri"];
const B = ["ber", "da", "fi", "go", "li", "ma", "ni", "po", "ra", "se", "ti", "vo", "wen", "xo", "ye", "zu"];
const Z = ["made", "worth", "ton", "field", "ley", "wick", "brook", "stead", "ford", "by", "mont", "den"];
const FIRST = ["Avon", "Bryn", "Cato", "Dara", "Esme", "Finn", "Gwen", "Hugo", "Iris", "Joss", "Kaya", "Lior", "Mika", "Nell", "Odin", "Pia", "Remy", "Suri", "Tova", "Uma", "Vito", "Wren", "Xena", "Yara", "Zane", "Anouk", "Bodhi", "Calla", "Dov", "Etta"];
export const SIZES = ["1–10", "11–50", "51–200", "201–500", "501–1,000", "1,001+"];
const FNS = ["Sales", "Marketing", "RevOps", "Finance", "Operations", "People", "Product", "Growth", "Customer Success"];

export function buildWorld(n = 24_000, each = 12, t0 = Date.now(), seedNo = 7) {
  const r = dice(seedNo);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
  const iso = (d: number) => new Date(t0 - d * DAY).toISOString();
  const day = (d: number) => iso(d).slice(0, 10);
  const used = new Set<string>();
  /** A full name nobody else here has. */
  const person = (first?: string): string => {
    for (;;) {
      const x = `${first ?? pick(FIRST)} ${pick(A)}${pick(B)}${r() < 0.5 ? pick(B) : ""}${pick(Z)}`;
      const k = nameMatchKey(x)!;
      if (!used.has(k)) return used.add(k), x;
    }
  };
  const dom = (id: string) => `${id.replace(/_/g, "")}.example`;
  const at = (name: string, d: string) => `${name.normalize("NFKD").replace(/[^A-Za-z ]/g, "").toLowerCase().trim().replace(/\s+/g, ".")}@${d}`;

  const companies: any[] = [], engagements: any[] = [], contacts: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  const nameOf: Record<string, string> = {}, bossOf: Record<string, string> = {};
  const seat = (co: string, name: string, fn: string, o: { status?: "Active" | "Ended" | null; start?: string; end?: string; hk?: string; member?: boolean } = {}) =>
    engagements.push({ id: `e_a${engagements.length}`, companyId: co, verified: true, ...(o.hk ? { holderKey: o.hk } : {}), fields: { source: "Seat scan", operator: name, role: `Fractional ${fn} lead`, function: fn, type: "Fractional", ...(o.status ? { status: o.status } : {}), ...(o.start ? { start: o.start } : {}), ...(o.end ? { end: o.end } : {}) } });
  const NOW = { status: "Active" as const, start: "2025-03", end: "Ongoing" }, PAST = { status: "Ended" as const, start: "2022-01", end: "2023-06" };
  for (let i = 0; i < n; i++) {
    const id = `c_a${i}`, name = `${pick(A)}${pick(B)}${pick(B)} ${pick(["Works", "Foods", "Health", "Media", "Systems", "Supply"])} ${i}`;
    nameOf[id] = name;
    companies.push({ id, fields: { name, website: dom(id), industry: "SaaS", businessModel: "B2B", motion: "Inside sales", customerSize: "Mid-market", hq: "Denver, CO", revenue: "$5M–$10M", employees: i < n * 0.05 ? "1,001+" : pick(SIZES.slice(0, 5)) } });
    if (r() < 0.8) contacts.push({ id: `p_a${i}`, companyId: id, fields: { name: (bossOf[id] = person()), title: pick(["CEO", "Founder & CEO", "President", "Co-Founder and Chief Executive Officer"]), relationship: "Decision maker" } });
    // Background seats: three in ten companies have one nobody planted.
    if (r() < 0.3) seat(id, person(), pick(FNS), pick([NOW, PAST, {}, PAST]));
  }

  /* ---------- the plants ---------- */
  let next = Math.ceil(n * 0.05);
  const fresh = (boss = true): string => {
    for (;;) {
      const id = `c_a${next++}`;
      if (next >= n) throw new Error("not enough companies");
      if (!boss || bossOf[id]) return id;
    }
  };
  const giant = () => `c_a${Math.floor(r() * n * 0.05)}`;
  const truth: Truth[] = [];
  const src = Object.fromEntries(KINDS.map((k) => [k, { events: [] as any[], saved: [] as any[], other: [] as any[], mail: [] as any[], li: [] as any[], csv: [] as any[], invites: [] as any[] }])); // eslint-disable-line @typescript-eslint/no-explicit-any
  const deals: Record<string, any[]> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  const intros: Record<string, any[]> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  const blocks: Record<string, string[]> = {};
  const members: any[] = KINDS.map((k) => ({ id: MEM[k], name: `Audit ${k.charAt(0).toUpperCase()}${k.slice(1)}made`, email: `${k}@audit${k}.example`, title: "Fractional CRO", token: TOKEN[k] })); // eslint-disable-line @typescript-eslint/no-explicit-any
  const profiles: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any

  const g = (k: Kind) => k === "google" || k === "all", l = (k: Kind) => k === "linkedin" || k === "all", c = (k: Kind) => k === "csv" || k === "all";
  const meet = (k: Kind, name: string | undefined, email: string, ago = 40) => {
    for (const d of [ago + 30, ago]) src[k].events.push({ status: "confirmed", start: { dateTime: iso(d) }, attendees: [{ self: true, email: `${k}@audit${k}.example` }, { email, ...(name ? { displayName: name } : {}) }] });
  };
  const save = (k: Kind, name: string, email: string, org?: string, title?: string) => src[k].saved.push({ names: [{ displayName: name }], emailAddresses: [{ value: email }], ...(org || title ? { organizations: [{ ...(org ? { name: org } : {}), ...(title ? { title } : {}) }] } : {}) });
  const other = (k: Kind, name: string, email: string) => src[k].other.push({ names: [{ displayName: name }], emailAddresses: [{ value: email }] });
  const slug = (name: string) => at(name, "x").split("@")[0].replace(/\./g, "-") + "-made-up";
  const link = (k: Kind, name: string, co: string, title: string, year = 2018, e?: string) => src[k].li.push({ f: name.split(" ")[0], l: name.split(" ").slice(1).join(" "), c: nameOf[co], p: title, d: `${year}-02-03`, u: slug(name), ...(e ? { e } : {}) });
  const file = (k: Kind, name: string, e: string | undefined, co: string | null, t?: string) => src[k].csv.push({ n: name, ...(e ? { e } : {}), ...(co ? { c: nameOf[co] } : {}), ...(t ? { t } : {}) });
  const t = (x: Truth) => void truth.push(x);
  let hkN = 1;
  const hk = () => `p_${(hkN++).toString(16).padStart(10, "0")}`;

  for (const k of KINDS) for (let i = 0; i < each; i++) {
    if (g(k)) {
      { const co = fresh(), p = person(), e = at(p, dom(co)); meet(k, p, e); t({ kind: k, co, what: "met, works there", name: p, want: "own", role: "works", email: e }); }
      { const co = fresh(), p = bossOf[co], e = at(p, dom(co)); meet(k, p, e); t({ kind: k, co, what: "met, decides there", name: p, want: "own", role: "decides", email: e }); }
      { const co = fresh(), p = person(), e = at(p, dom(co)); src[k].mail.push({ internalDate: String(t0 - 30 * DAY), labelIds: ["SENT"], headers: { from: `${k}@audit${k}.example`, to: `${p} <${e}>` } }, { internalDate: String(t0 - 29 * DAY), labelIds: ["INBOX"], headers: { from: `${p} <${e}>`, to: `${k}@audit${k}.example` } }); t({ kind: k, co, what: "emailed, works there", name: p, want: "own", role: "works", email: e }); }
      for (const [fnName, fn] of [["same function", "Sales"], ["neighbouring function", "RevOps"], ["another function", "Finance"]]) for (const [when, o] of [["now", NOW], ["undated", {}], ["past", PAST]] as const) {
        const co = fresh(), two = fresh(), p = person(), key = hk(), e = at(p, "ownfirm" + truth.length + ".example");
        seat(co, p, fn, { ...o, hk: key }); seat(two, p, fn, { ...PAST, hk: key });
        meet(k, p, e); save(k, p, e, undefined, `Fractional ${fn} lead`);
        t({ kind: k, co, what: `met, holds a seat ${when}, ${fnName}`, name: p, want: "own", role: when === "now" ? "holds" : "held", fn, email: e });
        t({ kind: k, co: two, what: "met, the same person's other seat", name: p, want: "own", role: "held", fn, email: e });
      }
      // A fractional on Merlin, met by calendar: an address with no name on it, seats with no dates at three companies.
      for (const fn of ["RevOps", "Marketing", "Sales"]) for (const linked of [true, false]) {
        const p = person(), id = `mem_hol_${k}${i}${fn}${linked ? 1 : 0}`, e = at(p, `solo${truth.length}.example`), key = hk();
        members.push({ id, name: p, email: e, title: `Fractional ${fn}`, token: `tok-${id}-0001` }); profiles[id] = { function: fn, onboarded: true, fractionals: true };
        meet(k, undefined, e);
        for (let j = 0; j < 3; j++) { const co = fresh(j < 2); seat(co, p, fn, linked ? { hk: key } : {}); t({ kind: k, co, what: `calendar only, an address with no name, undated ${fn} seats at three companies${linked ? "" : ", unlinked records"}`, name: p, want: "own", role: "holds", fn, email: e }); }
      }
      { // not on Merlin, met by calendar at the company's own address: no name, a first name only, or the whole name in the address
        const plant = (what: string, first: string | undefined, local: (n: string) => string, want: Truth["want"], big = false) => {
          const co = big ? giant() : fresh(false), p = person(), e = `${local(p.toLowerCase())}@${dom(co)}`;
          if (big && truth.some((x) => x.co === co)) return;
          seat(co, p, "RevOps", {}); meet(k, first ? p.split(" ")[0] : undefined, e);
          t({ kind: k, co, what: `calendar only, not on Merlin: ${what}`, name: p, seatName: p, want, role: "holds", fn: "RevOps", email: e });
        };
        plant("a first name", "y", (n) => n.split(" ")[0], "ask"); plant("no name, a first name in the address", undefined, (n) => n.split(" ")[0], "ask");
        plant("no name, an initial and surname in the address", undefined, (n) => n[0] + n.split(" ")[1], "ask"); plant("no name, both names in the address", undefined, (n) => n.replace(" ", "."), "own");
        plant("a first name, a company set aside", "y", (n) => n.split(" ")[0], "ask", true); plant("no name, a company set aside", undefined, (n) => n.split(" ")[0], "ask", true);
      }
      { // one person met at two addresses
        const co = fresh(), two = fresh(), p = person(), key = hk(); seat(co, p, "RevOps", { hk: key }); seat(two, p, "RevOps", { ...PAST, hk: key });
        meet(k, p, at(p, dom(co))); meet(k, p, at(p, dom(two))); t({ kind: k, co, what: "met at the addresses of two companies they hold seats at", name: p, want: "own", role: "holds", fn: "RevOps", email: at(p, dom(co)) });
      }
      { // records nothing links: asked once
        const co = fresh(), two = fresh(), p = person(), e = at(p, "splitfirm" + truth.length + ".example");
        seat(co, p, "Marketing", NOW); seat(two, p, "Marketing", PAST); other(k, p, e);
        t({ kind: k, co, what: "a name and an address only, two unlinked seats", name: p, want: "ask", role: "holds", fn: "Marketing", email: e });
      }
      { const co = fresh(), p = person(), e = at(p, "gmail.com"); seat(co, p, "Finance", NOW); other(k, p, e); t({ kind: k, co, what: "a personal address, no company", name: p, want: "ask", role: "holds", fn: "Finance", email: e }); }
      { const co = fresh(), p = person(), e1 = at(p, "one" + truth.length + ".example"), e2 = at(p, "two" + truth.length + ".example"); seat(co, p, "Finance", NOW); other(k, p, e1); other(k, p, e2); t({ kind: k, co, what: "two contacts of one name", name: p, want: "ask", role: "holds", fn: "Finance", email: e1 }); }
      const variant = (what: string, seatName: string, mine: string, d: string) => { const co = fresh(), e = at(mine, d); seat(co, seatName, "Marketing", NOW); other(k, mine, e); meet(k, mine, e); t({ kind: k, co, what, name: mine, seatName, want: "ask", role: "holds", fn: "Marketing", email: e }); };
      { const last = person("Bob").split(" ")[1]; variant("a nickname", `Robert ${last}`, `Bob ${last}`, `nick${truth.length}.example`); }
      { const last = person("Maren").split(" ")[1]; variant("a middle name", `Maren Lou ${last}`, `Maren ${last}`, `mid${truth.length}.example`); }
      { const last = person().split(" ")[1]; variant("accents", `Zoë ${last}é`, `Zoe ${last}e`, `acc${truth.length}.example`); }
      { const last = person("Soren").split(" ")[1]; variant("a letter with a stroke", `Søren ${last}`, `Soren ${last}`, `str${truth.length}.example`); }
      { const last = person("Kaya").split(" ")[1], was = person("Kaya").split(" ")[1]; variant("a changed surname, both kept", `Kaya ${was}-${last}`, `Kaya ${was}`, `sur${truth.length}.example`); }
      { const p = person(), co = fresh(), e = at(p, `noname${truth.length}.example`); seat(co, p, "Marketing", NOW); meet(k, undefined, e); t({ kind: k, co, what: "an address with no name on it", name: p, seatName: p, want: "ask", role: "holds", fn: "Marketing", email: e }); }
      { // the decider, known at an old work address
        const old = fresh(), co = fresh(), p = bossOf[co], e = at(p, dom(old)); meet(k, p, e);
        t({ kind: k, co, what: "decides there, met at an old work address", name: p, want: "ask", role: "decides", email: e }); }
      { // set aside as a vendor, and a LinkedIn connection too
        if (l(k)) { const co = fresh(), p = person(), e = at(p, dom(co)); meet(k, p, e); save(k, p, e, nameOf[co], "Account Executive"); link(k, p, co, "Account Executive"); t({ kind: k, co, what: "met but set aside as a seller, and connected on LinkedIn", name: p, want: "notouch", role: "works", email: e }); } }
      { // blocked: a member on Merlin the reader blocked
        const co = fresh(), p = person(), id = `mem_blk_${k}${i}`, e = at(p, `blk${truth.length}.example`); members.push({ id, name: p, email: e, title: "Fractional CFO", token: `tok-${id}-0001` }); profiles[id] = { function: "Finance", onboarded: true, fractionals: true };
        seat(co, p, "Finance", NOW); meet(k, p, e); save(k, p, e, undefined, "Fractional CFO"); (i % 2 ? (blocks[MEM[k]] ??= []) : (blocks[id] ??= [])).push(i % 2 ? id : MEM[k]); t({ kind: k, co, what: i % 2 ? "blocked by the member" : "blocked the member", name: p, want: "quiet", role: "holds", fn: "Finance", email: e }); }
      { const co = fresh(), p = bossOf[co]; contacts.splice(contacts.findIndex((x) => x.companyId === co), 1); t({ kind: k, co, what: "opted out", name: p, want: "quiet", role: "decides" }); }
      { // a note already sent to who decides
        const co = fresh(), p = bossOf[co]; (deals[MEM[k]] ??= []).push({ id: `pla${truth.length}`, companyId: co, stage: "sent", channel: "email", source: "move", to: { name: p, role: "CEO", memberId: null, seatId: null }, dates: { sent: iso(2) }, via: { sent: "gmail" }, due: day(-3), follow: 0, lastOut: iso(2), seen: {}, notes: [], log: [], createdAt: iso(2), updatedAt: iso(2) }); t({ kind: k, co, what: "a note already sent", name: p, want: "wrote", role: "decides" }); }
    }
    if (l(k)) {
      { // an introduction already asked for: the deal waits on the person asked, and names nobody at the company
        const co = fresh(), p = person(), id = `pla${truth.length}`; link(k, p, co, "Account Executive"); (intros[MEM[k]] ??= []).push({ id: `int${id}`, companyId: co, introducer: { name: p, role: "introducer" }, status: "asked", askedAt: iso(2), entryId: id }); (deals[MEM[k]] ??= []).push({ id, companyId: co, stage: "sent", channel: "intro", source: "network", to: {}, introId: `int${id}`, dates: { sent: iso(2) }, via: { sent: "note" }, due: day(-3), follow: 0, lastOut: iso(2), seen: {}, notes: [], log: [], createdAt: iso(2), updatedAt: iso(2) }); t({ kind: k, co, what: "an introduction already asked for", name: p, want: "wrote", role: "works" }); }
      { const co = fresh(), p = person(), e = at(p, dom(co)); link(k, p, co, "Account Manager", 2016, e); t({ kind: k, co, what: "connected, works there", name: p, want: "notouch", role: "works", email: e }); }
      { const co = fresh(), p = bossOf[co]; link(k, p, co, "CEO"); t({ kind: k, co, what: "connected, decides there", name: p, want: "notouch", role: "decides" }); }
      { // a holder by their profile link
        const co = fresh(), p = person(), key = hk(); seat(co, p, "Marketing", { ...NOW, hk: key }); link(k, p, co, "Fractional CMO"); t({ kind: k, co, what: "connected, holds a seat now", name: p, want: "notouch", role: "holds", fn: "Marketing" }); }
      { // four connections at a giant where the seat holder once was: no introduction
        const big = giant(), co = fresh(), h = person(), key = hk(); seat(big, h, "Marketing", { ...PAST, hk: key }); seat(co, h, "Marketing", { ...NOW, hk: key });
        for (let j = 0; j < 4; j++) link(k, person(), big, "Buyer"); t({ kind: k, co, what: "connections at a large past employer of the holder", name: h, want: "quiet", role: "holds", fn: "Marketing" }); }
      { const co = fresh(), p = bossOf[co]; contacts.find((x) => x.companyId === co)!.fields.linkedin = `https://www.linkedin.com/in/${slug(p)}`; src[k].invites.push({ u: slug(p), n: p, out: r() < 0.5 }); t({ kind: k, co, what: "an unanswered invitation", name: p, want: "fact", role: "decides" }); }
    }
    if (c(k)) {
      { const co = fresh(), p = person(), e = at(p, dom(co)); file(k, p, e, co, "Head of Operations"); t({ kind: k, co, what: "in the contacts file, works there", name: p, want: "own", role: "works", email: e }); }
      { const co = fresh(), p = bossOf[co], e = at(p, dom(co)); file(k, p, e, co, "CEO"); t({ kind: k, co, what: "in the contacts file, decides there", name: p, want: "own", role: "decides", email: e }); }
      { const co = fresh(), p = person(), e = at(p, "gmail.com"); seat(co, p, "Finance", PAST); file(k, p, e, null, "Consultant"); t({ kind: k, co, what: "in the contacts file, held a seat", name: p, want: "ask", role: "held", fn: "Finance", email: e }); }
      { const co = fresh(), last = person("Liz").split(" ")[1], e = `liz.${last.toLowerCase()}@filenick${truth.length}.example`; seat(co, `Elizabeth ${last}`, "Finance", NOW); file(k, `Liz ${last}`, e, null); t({ kind: k, co, what: "in the contacts file by a nickname", name: `Liz ${last}`, seatName: `Elizabeth ${last}`, want: "ask", role: "holds", fn: "Finance", email: e }); }
    }
    if (k === "all") { const co = fresh(), p = person(), e = at(p, dom(co)); meet(k, p, e); link(k, p, co, "Head of Operations"); file(k, p, e, co, "Head of Operations"); t({ kind: k, co, what: "the same person in three sources", name: p, want: "own", role: "works", email: e }); }
  }
  // Background connections: anyone, anywhere.
  for (const k of KINDS) if (l(k)) for (let i = 0; i < 900; i++) link(k, person(), `c_a${Math.floor(r() * n)}`, pick(["Buyer", "Account Manager", "Engineer", "Head of Operations", "VP Marketing"]), 2015 + Math.floor(r() * 9));

  /* ---------- as Merlin keeps them ---------- */
  const dir = { ...makeDirectory(companies.map((x) => ({ id: x.id, website: x.fields.website, name: x.fields.name }))), holders: new Set(engagements.map((x) => nameMatchKey(x.fields.operator)!).filter(Boolean)) };
  const network: Record<string, unknown> = {}, paths: Record<string, unknown> = {}, pro = { proUntil: iso(-20), paidSince: iso(76), subscriptionId: "sub_made_up", interval: "month", trialStartedAt: iso(90), trialEndsAt: iso(76) };
  for (const k of KINDS) {
    const x = src[k], own = new Set([`audit${k}.example`]);
    if (g(k)) network[MEM[k]] = { google: { token: "made-up", email: `${k}@audit${k}.example`, scopes: ["https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/contacts.other.readonly"], connectedAt: iso(40), syncedAt: iso(0), status: "ok" }, found: iso(39), cal: calendarSource(x.events, dir, own, t0), con: contactsSource(x.saved, x.other, dir, own, t0), gm: gmailSource(x.mail, new Set([`${k}@audit${k}.example`]), dir, own, t0) };
    if (l(k) || c(k)) paths[MEM[k]] = { ...(l(k) ? { linkedin: { at: iso(5), skipped: 0, rows: x.li }, lix: { invites: x.invites } } : {}), ...(c(k) ? { csv: { at: iso(5), skipped: 0, rows: x.csv } } : {}) };
    profiles[MEM[k]] = { function: "Sales", onboarded: true, icp: { industries: ["SaaS"], employees: ["11–50", "51–200", "201–500"], countries: ["United States"], businessModel: ["B2B"] } };
  }
  const seed = { builtAt: iso(300), members, companies, engagements, contacts };
  const state = {
    ledger: [], values: {}, unlocks: {}, seen: Object.fromEntries(members.map((m) => [m.id, iso(1)])), profiles, paths, network, blocks,
    pipeline: Object.fromEntries(Object.entries(deals).map(([m, entries]) => [m, { entries, intros: intros[m] ?? [] }])),
    billing: { members: Object.fromEntries(members.map((m) => [m.id, pro])), events: [], payments: [], ended: [] },
  };
  return { seed, state, truth, nameOf, bossOf, sources: src };
}
export type World = ReturnType<typeof buildWorld>;
export function writeAudit(dir: string, w: World): void {
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(w.seed));
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify(w.state));
}
