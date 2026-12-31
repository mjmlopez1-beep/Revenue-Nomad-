/**
 * Public case study pages and the Proof page on the server (RN_CASE_PAGES; ./types.ts says what is kept, ./address.ts where they are).
 * Nothing is public until its own member presses Publish. What a reader gets is the case study as it was then, without whatever may
 * not be printed now: a client hidden since, a name taken off (lib/evidence/printed.ts), a page an admin took down.
 *
 *   proofView    the member's own: their company, what is public, what changed since
 *   saveCompany  their company, kept for every page. readCompany: what its website says, for them to check
 *   preview      a page as it would look, for the member alone
 *   publish, unpublish, publishHome, unpublishHome
 *   pageAt       what stands at an address, or null
 *   report       a reader's reason and the day. reports, settle: an admin's
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { casePagesServed, loadSeed, loadState, nameOffAt, tableInternals as T, type Member, type Seed, type State } from "../table";
import { ownerOf } from "../caseShare/store";
import { bookingOf, freeCase, FREE_ONE, meOn, mineOf, planOf } from "../cases/store";
import { paperOf, wordsFor, type PaperDoc, type PaperIn } from "../cases/paper";
import { asPrinted, printer } from "../evidence/printed";
import { labelOut } from "../evidence/label";
import { peopleOf, scrubClient, spellingsOf } from "../evidence/scrub";
import { caseParts, usable } from "../evidence/store";
import { EvidenceProblem, NOT_YOURS, type EvidenceCase } from "../evidence/types";
import { publicBase } from "../links";
import { loadSharp, readPhoto, sniffImage } from "../picture";
import { upgradeUrl } from "../plan";
import { siteConnectOn } from "../site/flag";
import { menuLinks } from "../site/read";
import { fetchHomepage } from "../about/fetch";
import { MENU_LIMITS, isOurs, linkOf, type MenuLink } from "./menu";
import { domainOf, readBrand } from "../proposals/p3/brand";
import { isFreeMail } from "../starter/types";
import { caseSlug, casePath, isSlug, memberPath, memberSlug, spent, type Part } from "./address";
import { bookFor, bookIn, freeIn, measureOf, proofOf } from "./core";
import { proofDomainsOn, proofLeadsOn } from "./flag";
import { homePage, type HomeDoc, type HomeItem } from "./home";
import { seamPage, talkForm, type Had, type PageOut, type Talk } from "./html";
import { profileFor, readNomad } from "./nomad";
import { PROOF_PLANS } from "./plan";
import { recordsOn } from "./seen";
import { rnLinkOn } from "../rnlink/client";
import { stampNow } from "./stamp";
import { askOf, ownOf, pitchOf, seamOf, type SeamDoc } from "./seam";
import { HIDES, LETTERS, OFFERS, PROOF_LIMITS as L, REPORTS, type CasePub, type Company, type Hides, type Letters, type Mark, type Offer, type ProofBook, type ProofReport, type ReportWhy } from "./types";

const iso = (ms: number) => new Date(ms).toISOString();
const base = (origin?: string) => (publicBase() ?? origin ?? "").replace(/\/$/, "");
const line = (x: unknown, n: number) => [...String(x ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim()].slice(0, n).join("");
const HEX = /^#[0-9a-f]{6}$/i;

/* ---------- pictures ---------- */

/** A picture as Merlin keeps it: read, made no taller than a page needs, and written again as a PNG. Null when it is no picture. */
async function markOf(src: unknown): Promise<Mark | null> {
  const m = typeof src === "string" && src.length < 700_000 ? /^data:image\/(png|jpeg|webp|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,([A-Za-z0-9+/]+=*)$/.exec(src) : null;
  if (!m) return null;
  const b = Buffer.from(m[2], "base64");
  const svg = m[1] === "svg+xml";
  if (!svg && !sniffImage(b)) return null;
  const sharp = await loadSharp();
  if (!sharp) return null;
  try {
    for (const height of [152, 96, 64]) {
      const { data, info } = await sharp(b, { failOn: "error", limitInputPixels: 20_000_000, animated: false, ...(svg ? { density: 200 } : {}) }).resize({ height, width: 800, fit: "inside", withoutEnlargement: !svg }).png({ compressionLevel: 9, palette: true }).toBuffer({ resolveWithObject: true });
      const out = `data:image/png;base64,${data.toString("base64")}`;
      if (out.length <= L.logo) return { src: out, ...(info.width / info.height >= 2.2 ? { wide: true as const } : {}) };
    }
  } catch {
    // Not a picture this can read.
  }
  return null;
}
/** A kept picture as a PNG for the PDF, or nothing. */
async function pngFrom(b: Buffer | null, round = false): Promise<Uint8Array | null> {
  const sharp = b ? await loadSharp() : null;
  if (!b || !sharp) return null;
  try {
    const img = sharp(b, { limitInputPixels: 20_000_000 }).resize({ width: 256, height: 256, fit: round ? "cover" : "inside" });
    const mask = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><circle cx="128" cy="128" r="128"/></svg>');
    return new Uint8Array(await (round ? img.composite([{ input: mask, blend: "dest-in" }]) : img).png().toBuffer());
  } catch {
    return null;
  }
}
const bytesOf = (src: string | null) => (src?.startsWith("data:") ? Buffer.from(src.slice(src.indexOf(",") + 1), "base64") : null);

/* ---------- what may be public ---------- */

/** Whether this member's plan lets this case study be public. Free: the one it makes. */
function planLets(s: State, memberId: string, caseId: string, nowMs: number): boolean {
  if (planOf(s, memberId, nowMs) === "all") return true;
  return PROOF_PLANS.page === "free" && freeCase(mineOf(s, memberId))?.id === caseId;
}
/** Their pages have the Talk button. */
export const talkOn = (s: State, memberId: string, nowMs: number) => proofLeadsOn() && (PROOF_PLANS.talk === "free" || !T.freeNow(s, memberId, nowMs));
const live = (s: State, memberId: string, caseId: string) => mineOf(s, memberId).find((x) => x.id === caseId);
/** The page is up: pressed by the member, not taken down, the account open, the case study still theirs and about the same client. */
function isUp(s: State, memberId: string, p: CasePub, nowMs: number): boolean {
  const c = live(s, memberId, p.caseId);
  return p.on && !p.held && !!c && c.clientName === p.snap.clientName && !s.closures?.[memberId] && planLets(s, memberId, p.caseId, nowMs);
}
export const upIn = (s: State, memberId: string, b: ProofBook, nowMs: number): CasePub[] => b.pages.filter((p) => isUp(s, memberId, p, nowMs));

/** A case study without what the member leaves out of its public page. */
function cut(c: EvidenceCase, h: Hides): EvidenceCase {
  if (!h.quote && !h.chart) return c;
  const page = { ...(c.page ?? {}) };
  if (h.quote) delete page.quote2;
  if (h.chart) delete page.chart;
  const { quote, ...rest } = c;
  return { ...rest, ...(quote && !h.quote ? { quote } : {}), page };
}
/** Named only while the member names them on the case study too, now. */
const namedOn = (s: State, memberId: string, c: EvidenceCase, h: Hides) => c.clientNamed && !h.client && live(s, memberId, c.id)?.clientNamed !== false;

/**
 * How every client this member hides is spelled, but the one of `about` (its own page has its own rule, lib/cases/paper.ts): on a page about
 * somebody else and in the member's own headline they are "a client". Whole names shown here, and the member's own, stay.
 */
function hiddenHere(s: State, m: Member, about?: EvidenceCase): { off: string[]; keep: string[]; own: string[]; people: string[] } {
  const b = bookIn(s, m.id);
  const same = (a: string | undefined, z: string | undefined) => !!a?.trim() && a.trim().toLowerCase() === z?.trim().toLowerCase();
  const pages = (b?.pages ?? []).filter((p) => p.on && !p.held);
  const shown = pages.filter((p) => namedOn(s, m.id, p.snap, p.hide)).map((p) => p.snap.clientName ?? "");
  const off = [...mineOf(s, m.id).filter((c) => !c.clientNamed), ...pages.filter((p) => !namedOn(s, m.id, p.snap, p.hide)).map((p) => p.snap)].filter((c) => c.clientName && !same(c.clientName, about?.clientName) && !shown.some((x) => same(x, c.clientName)));
  if (!off.length) return { off: [], keep: [], own: [], people: [] };
  return { keep: [...shown, about?.clientName ?? "", b?.company?.name ?? "", b?.company?.site ?? ""], own: [meOn(s, m).name], people: [...(about ? [about] : []), ...off].flatMap(peopleOf), off: [...new Set(off.flatMap(spellingsOf))].sort((a, z) => z.length - a.length) };
}
const withoutHidden = (s: State, m: Member, about?: EvidenceCase) => (({ off, keep, own, people }) => (x: string) => (off.length ? scrubClient(x, off, "a client", { keep, own, people }) : x))(hiddenHere(s, m, about));

/** `photo`: where it is loaded from. Null: initials. */
function askFor(seed: Seed, s: State, m: Member, c: EvidenceCase, h: Hides, photo: string | null) {
  const say = printer(seed, s, c);
  const me = meOn(s, m);
  const others = withoutHidden(s, m, c);
  return { me: { name: me.name, ...(photo && !h.photo ? { photo } : {}) }, title: me.title, company: bookIn(s, m.id)?.company ?? null, named: namedOn(s, m.id, c, h), say: (x: string) => others(say.t(x)), off: say.off };
}
const docFor = (seed: Seed, s: State, m: Member, c: EvidenceCase, h: Hides, photo: string | null): SeamDoc => seamOf(asPrinted(seed, s, cut(c, h)) as PaperIn, askFor(seed, s, m, c, h, photo));
/** The same case study for its PDF. No email on it: the page is how to reach them. */
function paperOn(seed: Seed, s: State, m: Member, c: EvidenceCase, h: Hides): PaperDoc {
  const a = askFor(seed, s, m, c, h, null);
  return paperOf(asPrinted(seed, s, cut(c, h)) as PaperIn, { ...a, me: { name: a.me.name, email: "" } });
}
const photoV = (s: State, m: Member) => ((p) => (p?.kind === "photo" ? p.v : null))(s.profiles[m.id]?.picture);

/** What Merlin says the member does, from their function and the industries of clients a public page names. */
function suggested(s: State, m: Member, pages: CasePub[]): { head: string; close: string } {
  const first = meOn(s, m).name.split(/\s+/)[0];
  const fn = s.profiles[m.id]?.function || pages[0]?.snap.fn || "";
  return { head: pitchOf(first, fn, pages.filter((p) => namedOn(s, m.id, p.snap, p.hide)).map((p) => p.snap.industry)), close: askOf(first, fn) };
}

/** Where a member's pages stand. */
export interface Around {
  /** The Proof page's whole address. */
  home: string;
  /** What a path in it starts with: "/proof/<member>" on Merlin's address, nothing on their own. */
  under: string;
}
/** `host`: the member's own address, once its record is checked (./domains.ts). */
export const aroundOf = (slug: string, root: string, host?: string): Around => (host ? { home: `https://${host}`, under: "" } : { home: `${root}${memberPath(slug)}`, under: memberPath(slug) });
/** Their own address, once it is theirs and opens. */
export const ownHostOf = (b: ProofBook | undefined) => (proofDomainsOn() && b?.host?.okAt ? b.host.name : undefined);
const homeUnder = (w: Around) => w.under || "/";
const pageUnder = (w: Around, p: CasePub | null) => (p ? `${w.under}/${p.slug}` : w.under);
const urlOf = (w: Around, p: CasePub) => `${w.home}/${p.slug}`;
const fontAt = (f: string) => `/fonts/proof/${f}`;
const photoAt = (s: State, m: Member, w: Around, p: CasePub | null) => ((v) => (v === null ? null : `${pageUnder(w, p)}/photo?v=${encodeURIComponent(v)}`))(photoV(s, m));

const talkAt = (s: State, m: Member, action: string, nowMs: number, seen?: boolean): Talk => ((book) => ({ action, stamp: stampNow(nowMs), ...(seen ? { seen } : {}), ...(book ? { book } : {}) }))(bookingOf(s, m.id));
interface Draw {
  nowMs: number;
  seen?: boolean;
  /** The member's own look before it is public: their photo comes from Merlin, and nothing in it leads anywhere. */
  look?: { photo: string | null; head?: string; menu?: MenuLink[] };
}
const menuFor = (b: ProofBook | undefined) => (siteConnectOn() && b?.menu && b.company?.site && !b.company.solo ? { menu: b.menu.links } : {});
function caseHtml(seed: Seed, s: State, m: Member, p: CasePub, w: Around, o: Draw): PageOut {
  const b = bookIn(s, m.id);
  const d = docFor(seed, s, m, p.snap, p.hide, o.look ? o.look.photo : photoAt(s, m, w, p));
  const up = b ? upIn(s, m.id, b, o.nowMs) : [];
  return seamPage(d, {
    url: urlOf(w, p), pdf: `${pageUnder(w, p)}/pdf`, pitch: withoutHidden(s, m)(b?.home?.head || suggested(s, m, up.some((x) => x.caseId === p.caseId) ? up : [...up, p]).head), published: p.at, updated: p.upAt, font: fontAt,
    ...(talkOn(s, m.id, o.nowMs) ? { talk: talkAt(s, m, `${pageUnder(w, p)}/talk`, o.nowMs, o.seen) } : {}),
    ...(b?.home?.on && !b.home.held && up.length ? { all: homeUnder(w) } : {}),
    ...menuFor(b),
    report: `${pageUnder(w, p)}/report`,
  });
}
let rnMark: string | undefined;
const RN_MARK = () => (rnMark ??= `data:image/png;base64,${readFileSync(path.join(process.cwd(), "public", "brands", "revenue-nomad.png")).toString("base64")}`);

function homeDoc(seed: Seed, s: State, m: Member, pages: CasePub[], w: Around, photo: string | null, head?: string): HomeDoc {
  const b = bookIn(s, m.id);
  const me = meOn(s, m);
  const own = ownOf({ me: { name: me.name, photo }, title: me.title, company: b?.company ?? null });
  const items = pages.map((p): HomeItem => {
    const doc = docFor(seed, s, m, p.snap, p.hide, null);
    const wrong = p.snap.page?.wrong?.[0] ?? "";
    const { t } = wordsFor(p.snap, askFor(seed, s, m, p.snap, p.hide, null));
    return { doc, url: pageUnder(w, p), industry: t(p.snap.industry), problem: doc.named && wrong.length <= 34 ? t(wrong) : "" };
  });
  const sug = suggested(s, m, pages);
  const k = b?.home?.rn;
  // A client hidden anywhere takes what they said along.
  const same = (a: string, x: string | undefined) => !!x && a.trim().toLowerCase() === x.trim().toLowerCase();
  const hidden = (co: string) => mineOf(s, m.id).some((c) => same(co, c.clientName) && !c.clientNamed) || pages.some((p) => same(co, p.snap.clientName) && !namedOn(s, m.id, p.snap, p.hide));
  const t = withoutHidden(s, m);
  const quotes = (k?.quotes ?? []).filter((q) => !hidden(q.co)).slice(0, L.rn).map((q) => ({ text: t(q.text), by: t(nameOffAt(seed, s, { name: q.co })(q.by) ? q.title : [q.by, q.title].filter(Boolean).join(", ")) }));
  return { ...own, head: t(head || b?.home?.head || sug.head), close: sug.close, items, rn: k ? { url: k.url, count: k.count, logo: RN_MARK(), quotes } : null };
}
/** What the member put first, then the newest work. */
const ordered = (pages: CasePub[], first: readonly string[] = []) => ((k, n) => [...pages].sort((a, b) => n(a) - n(b) || k(b).localeCompare(k(a)) || b.at.localeCompare(a.at)))((p: CasePub) => (/^ongoing$/i.test(p.snap.end) ? "9999" : p.snap.end || p.snap.start), (p: CasePub) => ((i) => (i < 0 ? first.length : i))(first.indexOf(p.caseId)));
function homeHtml(seed: Seed, s: State, m: Member, w: Around, o: Draw): PageOut {
  const b = bookIn(s, m.id);
  const pages = ordered(b ? upIn(s, m.id, b, o.nowMs) : [], b?.order);
  const d = homeDoc(seed, s, m, pages, w, o.look ? o.look.photo : photoAt(s, m, w, null), o.look?.head);
  const last = [b?.home?.upAt ?? iso(o.nowMs), ...pages.map((p) => p.upAt)].sort().pop()!;
  return homePage(d, { url: w.home, updated: last, font: fontAt, report: `${w.under}/report`, ...(o.look?.menu ? { menu: o.look.menu } : menuFor(b)), ...(talkOn(s, m.id, o.nowMs) ? { talk: talkAt(s, m, `${w.under}/talk`, o.nowMs, o.seen) } : {}) });
}

/* ---------- the member's own ---------- */

export interface ProofView {
  company: Company | null;
  /** A website to read their company from: the one their sign-in email is at. */
  guess: string;
  home: { on: boolean; url: string; head: string; rn: boolean; held: boolean; up: number } | null;
  /** Merlin's own words for the top of the Proof page. */
  head: string;
  pages: Record<string, { on: boolean; url: string; at: string; hide: Hides; changed: boolean; held: boolean; /** Free: its one page is another case study's. */ waits: boolean }>;
  /** Their website's menu can be on their pages, and the links they saved. */
  menu: { links: MenuLink[] | null } | null;
  /** The case studies on the Proof page, as it lists them. */
  order: string[];
  /** Their pages have the Talk button. "pro": Pro adds it. */
  talk: boolean | "pro";
  /** Offers they said Not now to: never made again. */
  no: Offer[];
  /** Messages from their pages, and how many wait. Null: the form is off and none came. */
  leads: { n: number; open: number } | null;
  /** Merlin counts who reads the pages (./numbers.ts). */
  seen: boolean;
  /** They may use a web address of their own (./domains.ts), and the one that works. */
  own: { host: string | null } | null;
  /** Merlin can put Case studies in their website's menu (lib/site). "on": a look at the website found it there. */
  site: false | "off" | "on";
  /** Reviews on their Revenue Nomad profile. Null: no profile with one is known. */
  reviews: number | null;
}
export async function proofView(token: string | null, o: { origin?: string } = {}, nowMs = Date.now()): Promise<ProofView> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  return viewOf(s, caseParts.meOf(seed, s, token), base(o.origin), nowMs);
}
function viewOf(s: State, me: Member, root: string, nowMs: number): ProofView {
  const b = bookIn(s, me.id);
  const w = aroundOf(b?.slug ?? "", root, ownHostOf(b));
  const mail = (me.email ?? "").split("@")[1] ?? "";
  const up = b ? upIn(s, me.id, b, nowMs) : [];
  const h = b?.home;
  const sug = suggested(s, me, up).head;
  return {
    company: b?.company ? structuredClone(b.company) : null,
    guess: mail && !isFreeMail(mail) ? (domainOf(mail) ?? "") : "",
    home: h ? { on: h.on && !h.held && !!up.length, url: w.home, head: h.head ?? sug, rn: !!h.rn, held: !!h.held, up: up.length } : null,
    head: sug,
    pages: Object.fromEntries((b?.pages ?? []).map((p) => [p.caseId, { on: p.on && !p.held, url: urlOf(w, p), at: p.at, hide: { ...p.hide }, changed: (live(s, me.id, p.caseId)?.updatedAt ?? "") > p.snap.updatedAt, held: !!p.held, waits: p.on && !planLets(s, me.id, p.caseId, nowMs) }])),
    menu: siteConnectOn() && !!b?.company?.site && !b.company.solo ? { links: structuredClone(b.menu?.links ?? null) } : null,
    order: ordered(up, b?.order).map((p) => p.caseId),
    talk: talkOn(s, me.id, nowMs) || (proofLeadsOn() ? "pro" : false),
    no: b?.no ?? [],
    leads: proofLeadsOn() || b?.leads?.length ? { n: b?.leads?.length ?? 0, open: (b?.leads ?? []).filter((l) => !l.done).length } : null,
    seen: recordsOn(),
    own: proofDomainsOn() ? { host: ownHostOf(b) ?? null } : null,
    site: !siteConnectOn() ? false : ["added", "there"].includes(b?.site?.saw?.r ?? "") || ["yes", "said"].includes(b?.built?.saw?.link ?? "") ? "on" : "off",
    reviews: h?.rn?.count ?? ((r) => (rnLinkOn() && r?.found && !r.mine && r.data?.profileUrl ? (r.data.reviews ?? null) : null))(s.rnlink?.[me.id]),
  };
}

/** What a company's own website says: a mark and two colors, for the member to check. Nothing is kept. */
export async function readCompany(token: string | null, raw: unknown, nowMs = Date.now()): Promise<{ site: string; logo: Mark | null; c: string; a: string; found: boolean }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  caseParts.meOf(seed, s, token);
  const site = domainOf(raw);
  if (!site) throw new EvidenceProblem("Enter a website like yourcompany.com.");
  const r = await readBrand(site, nowMs);
  const logo = await markOf(r.logo);
  const own = r.source === "site";
  return { site, logo, c: own ? r.cover : "", a: own && r.accent.toLowerCase() !== r.cover.toLowerCase() ? r.accent : "", found: own || !!logo };
}
export async function saveCompany(token: string | null, p: Record<string, unknown>, o: { origin?: string } = {}, nowMs = Date.now()): Promise<ProofView> {
  const solo = p.solo === true;
  const name = line(p.name, L.name);
  if (!solo && !name) throw new EvidenceProblem("Type your company’s name.");
  const site = p.site ? domainOf(p.site) : "";
  if (site === null) throw new EvidenceProblem("Enter a website like yourcompany.com.");
  const src = (x: unknown) => (x && typeof x === "object" ? (x as Mark).src : x);
  const [logo, dark] = await Promise.all([markOf(src(p.logo)), markOf(src(p.dark))]);
  if ((src(p.logo) && !logo) || (src(p.dark) && !dark)) throw new EvidenceProblem("That picture can’t be read. Try a PNG or a JPG.");
  const hex = (x: unknown) => (typeof x === "string" && HEX.test(x) ? x.toLowerCase() : "");
  const letters = LETTERS.some((l) => l.k === p.letters) ? (p.letters as Letters) : "modern";
  return T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    const b = bookFor(s, me.id);
    // The menu of another website is not theirs any more.
    if (b.company?.site !== site) delete b.menu;
    b.company = { name, site, logo, dark, c: hex(p.c), a: hex(p.a), letters, ...(solo ? { solo: true as const } : {}), at: iso(nowMs) };
    return viewOf(s, me, base(o.origin), nowMs);
  });
}

/** Their website's menu as it is today, for them to check: what they changed or turned off stays so. Nothing is kept. */
export async function readMenu(token: string | null): Promise<{ links: MenuLink[] }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const b = bookIn(s, caseParts.meOf(seed, s, token).id);
  if (!siteConnectOn() || !b?.company?.site || b.company.solo) throw new EvidenceProblem("Add your company’s website first.", 409);
  const p = await fetchHomepage(b.company.site);
  const off = new Set((b.menu?.links ?? []).filter((x) => !x.on).map((x) => x.u));
  return { links: p.ok ? menuLinks(p.html, p.url).flatMap((x) => linkOf(x) ?? []).map((x) => ({ ...x, on: !off.has(x.u) })) : [] };
}
const linksOf = (raw: unknown): MenuLink[] => {
  if (!Array.isArray(raw)) return [];
  if (raw.length > MENU_LIMITS.links) throw new EvidenceProblem(`Your menu holds up to ${MENU_LIMITS.links} links.`);
  return raw.map((x) => {
    const l = linkOf(x);
    if (!l) throw new EvidenceProblem("Enter an address like yourcompany.com/about.");
    return l;
  }).filter((l) => !isOurs(l.t));
};
/** On their public pages from now on. */
export async function saveMenu(token: string | null, raw: unknown, o: { origin?: string } = {}, nowMs = Date.now()): Promise<ProofView> {
  const links = linksOf(raw);
  return T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    const b = bookFor(s, me.id);
    if (!siteConnectOn() || !b.company?.site || b.company.solo) throw new EvidenceProblem("Add your company’s website first.", 409);
    if (links.length) b.menu = { links, at: iso(nowMs) };
    else delete b.menu;
    return viewOf(s, me, base(o.origin), nowMs);
  });
}

const hidesOf = (x: unknown): Hides => Object.fromEntries(HIDES.filter((k) => (x as Record<string, unknown> | null | undefined)?.[k] === true).map((k) => [k, true])) as Hides;
function gate(s: State, memberId: string, caseId: string, nowMs: number, origin?: string): EvidenceCase {
  const c = live(s, memberId, caseId);
  if (!c) throw new EvidenceProblem(NOT_YOURS, 404);
  if (!planLets(s, memberId, caseId, nowMs)) throw new EvidenceProblem(FREE_ONE(), 403, upgradeUrl(base(origin), "evidence"));
  if (!usable(c)) throw new EvidenceProblem("Finish this case study to publish it.", 409);
  return c;
}
const HELD = "Merlin took this page down after a report. Write to us to put it back.";

/** The page as it would stand, for its own member. No `caseId`: the Proof page. */
export async function preview(token: string | null, p: { caseId?: unknown; hide?: unknown; head?: unknown; menu?: unknown }, o: { origin?: string } = {}, nowMs = Date.now()): Promise<PageOut> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = caseParts.meOf(seed, s, token);
  const b = bookIn(s, me.id);
  const v = photoV(s, me);
  const photo = v === null ? null : `/api/picture/${T.pubId(me.id)}?v=${encodeURIComponent(v)}`;
  const w = aroundOf(b?.slug ?? "you", base(o.origin));
  if (!p.caseId) return homeHtml(seed, s, me, w, { nowMs, look: { photo, head: line(p.head, L.head), ...(siteConnectOn() && p.menu !== undefined ? { menu: linksOf(p.menu) } : {}) } });
  const c = gate(s, me.id, String(p.caseId), nowMs, o.origin);
  const had = b?.pages.find((x) => x.caseId === c.id);
  return caseHtml(seed, s, me, { caseId: c.id, slug: had?.slug ?? "case-study", named: false, on: true, at: had?.at ?? iso(nowMs), upAt: iso(nowMs), hide: hidesOf(p.hide), snap: c }, w, { nowMs, look: { photo } });
}

/** Public from now, or its changes are. An address stays as it is for good, until it would name a client the page hides. */
export async function publish(token: string | null, idRaw: unknown, hide: unknown, o: { origin?: string } = {}, nowMs = Date.now()): Promise<ProofView> {
  return T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    const c = gate(s, me.id, String(idRaw ?? ""), nowMs, o.origin);
    const b = bookFor(s, me.id);
    const all = proofOf(s);
    b.slug ??= memberSlug(meOn(s, me).name, (x) => !all.spent.includes(spent(x)) && !Object.values(all.by).some((y) => y.slug === x));
    const h = hidesOf(hide);
    const named = c.clientNamed && !!c.clientName && !h.client;
    const had = b.pages.find((x) => x.caseId === c.id);
    if (had?.held) throw new EvidenceProblem(HELD, 403);
    const snap = structuredClone(c);
    const name = () => caseSlug({ client: named ? c.clientName! : null, measure: measureOf(c), hide: { name: c.clientName, site: c.clientSite }, others: [...hiddenHere(s, me, c).off, ...(named ? [] : spellingsOf(c))] }, freeIn(b, had));
    if (had) {
      if (had.named && !named) {
        b.spent.push(spent(had.slug));
        had.slug = name();
        had.named = false;
      }
      Object.assign(had, { on: true, upAt: iso(nowMs), hide: h, snap });
    } else b.pages.push({ caseId: c.id, slug: name(), named, on: true, at: iso(nowMs), upAt: iso(nowMs), hide: h, snap });
    return viewOf(s, me, base(o.origin), nowMs);
  });
}
/** Down at once, on any plan. */
export async function unpublish(token: string | null, idRaw: unknown, o: { origin?: string } = {}, nowMs = Date.now()): Promise<ProofView> {
  return T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    const p = bookIn(s, me.id)?.pages.find((x) => x.caseId === idRaw);
    if (!p) throw new EvidenceProblem(NOT_YOURS, 404);
    p.on = false;
    return viewOf(s, me, base(o.origin), nowMs);
  });
}
/** This case study leads the Proof page. The others keep their order. */
export async function putFirst(token: string | null, idRaw: unknown, o: { origin?: string } = {}, nowMs = Date.now()): Promise<ProofView> {
  return T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    const b = bookIn(s, me.id);
    const up = b ? ordered(upIn(s, me.id, b, nowMs), b.order).map((p) => p.caseId) : [];
    if (!b || !up.includes(String(idRaw))) throw new EvidenceProblem(NOT_YOURS, 404);
    b.order = [String(idRaw), ...up.filter((x) => x !== idRaw)];
    return viewOf(s, me, base(o.origin), nowMs);
  });
}
/** "Not now" to an offer, for good. What it offers stays where it always is. */
export async function noOffer(token: string | null, what: unknown, o: { origin?: string } = {}, nowMs = Date.now()): Promise<ProofView> {
  const x = OFFERS.find((k) => k === what);
  if (!x) throw new EvidenceProblem("Nothing to put away.", 400);
  return T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    const b = bookFor(s, me.id);
    b.no = [...new Set([...(b.no ?? []), x])];
    return viewOf(s, me, base(o.origin), nowMs);
  });
}
export async function publishHome(token: string | null, p: { head?: unknown; rn?: unknown }, o: { origin?: string } = {}, nowMs = Date.now()): Promise<ProofView> {
  const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
  const me0 = caseParts.meOf(seed0, s0, token);
  const had = bookIn(s0, me0.id)?.home?.rn;
  let rn = p.rn === false ? undefined : had;
  if (p.rn === true && !had) {
    const at = await profileFor(token, me0.id, nowMs);
    const got = at ? await readNomad(at.url, at.jobs, meOn(s0, me0).name.split(/\s+/)[0], nowMs) : null;
    if (got === "later") throw new EvidenceProblem("Try Revenue Nomad again in a few minutes.", 503);
    if (!got) throw new EvidenceProblem("Revenue Nomad has no client review of you yet.", 409);
    rn = got;
  }
  return T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    const b = bookIn(s, me.id);
    const up = b ? upIn(s, me.id, b, nowMs) : [];
    if (!b || !up.length) throw new EvidenceProblem("Publish a case study first.", 409);
    if (b.home?.held) throw new EvidenceProblem(HELD, 403);
    const head = line(p.head, L.head);
    // Merlin's own words stay Merlin's: they follow the case studies.
    const own = p.head === undefined ? b.home?.head : head && head !== suggested(s, me, up).head ? head : undefined;
    b.home = { on: true, at: b.home?.at ?? iso(nowMs), upAt: iso(nowMs), ...(own ? { head: own } : {}), ...(rn ? { rn } : {}) };
    return viewOf(s, me, base(o.origin), nowMs);
  });
}
export async function unpublishHome(token: string | null, o: { origin?: string } = {}, nowMs = Date.now()): Promise<ProofView> {
  return T.mutate((s, seed) => {
    const me = caseParts.meOf(seed, s, token);
    const h = bookIn(s, me.id)?.home;
    if (!h) throw new EvidenceProblem("Your Proof page isn’t published.", 404);
    h.on = false;
    delete h.rn;
    return viewOf(s, me, base(o.origin), nowMs);
  });
}

/* ---------- for anyone ---------- */

export interface Found {
  m: Member;
  b: ProofBook;
  p: CasePub | null;
  slug: string;
}
/** What is public at this address. Null for everything else, always the same. */
export function findAt(seed: Seed, s: State, member: unknown, c: unknown, nowMs: number): Found | null {
  if (!isSlug(member) || (c !== null && !isSlug(c))) return null;
  const hit = Object.entries(s.proof?.by ?? {}).find(([, b]) => b.slug === member);
  const m = hit ? ownerOf(seed, s, hit[0]) : null;
  if (!hit || !m || s.closures?.[hit[0]] || !casePagesServed(seed, s, m, nowMs)) return null;
  const [id, b] = hit;
  if (c === null) return b.home?.on && !b.home.held && upIn(s, id, b, nowMs).length ? { m, b, p: null, slug: member } : null;
  const p = b.pages.find((x) => x.slug === c);
  return p && isUp(s, id, p, nowMs) ? { m, b, p, slug: member } : null;
}
export interface Stands {
  /** Null: it stands at `url`, the member's own address. */
  page: PageOut | null;
  url: string;
  picture: string;
}
export interface Where {
  origin?: string;
  /** The reader is on the member's own address. */
  host?: string;
  /** This visit is recorded (./seen.ts). */
  seen?: boolean;
}
export async function pageAt(member: unknown, c: unknown, o: Where = {}, nowMs = Date.now()): Promise<Stands | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const f = findAt(seed, s, member, c, nowMs);
  if (!f) return null;
  const w = aroundOf(f.slug, base(o.origin), o.host);
  // One address for one page: with an address of their own, Merlin's leads there.
  const own = o.host ? undefined : ownHostOf(f.b);
  if (own) return { page: null, url: ((x) => (f.p ? urlOf(x, f.p) : x.home))(aroundOf(f.slug, "", own)), picture: "" };
  const page = f.p ? caseHtml(seed, s, f.m, f.p, w, { nowMs, seen: o.seen }) : homeHtml(seed, s, f.m, w, { nowMs, seen: o.seen });
  const url = f.p ? urlOf(w, f.p) : w.home;
  return { page, url, picture: `${url}/picture` };
}
/** The same page with its form open again over it, holding what was typed and one sentence on what is wrong. */
export async function formAgain(member: unknown, c: unknown, had: Had, o: Where = {}, nowMs = Date.now()): Promise<PageOut | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const f = findAt(seed, s, member, c, nowMs);
  if (!f) return null;
  const w = aroundOf(f.slug, base(o.origin), o.host);
  const me = meOn(s, f.m);
  const own = ownOf({ me: { name: me.name, photo: f.p?.hide.photo ? null : photoAt(s, f.m, w, f.p) }, title: me.title, company: f.b.company ?? null });
  const t = talkAt(s, f.m, `${pageUnder(w, f.p)}/talk`, nowMs, o.seen);
  const page = f.p ? caseHtml(seed, s, f.m, f.p, w, { nowMs }) : homeHtml(seed, s, f.m, w, { nowMs });
  const shut = page.body.indexOf('<div class="mpf mpt"');
  return { ...page, body: (shut < 0 ? page.body : page.body.slice(0, shut)) + talkForm(own, t, had) };
}
/** Whose page this is and which case study, for a report that it was read. */
export async function whoseAt(member: unknown, c: unknown, nowMs = Date.now()): Promise<{ id: string; caseId: string | null } | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const f = findAt(seed, s, member, c, nowMs);
  return f ? { id: f.m.id, caseId: f.p?.caseId ?? null } : null;
}
/** A case study as a list says it: the client while they show by name, else the label. "" when it is gone. */
export function titleOf(s: State, memberId: string, caseId: string): string {
  const p = bookIn(s, memberId)?.pages.find((x) => x.caseId === caseId);
  const c = p?.snap ?? live(s, memberId, caseId);
  return c ? (namedOn(s, memberId, c, p?.hide ?? {}) && c.clientName) || labelOut(c) || c.role || "" : "";
}
/** What a page loads: the member's photo, the picture a shared link shows, the PDF. */
export async function partAt(member: unknown, c: unknown, part: Part, nowMs = Date.now()): Promise<{ bytes: Uint8Array; type: string; name?: string } | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const f = findAt(seed, s, member, c, nowMs);
  if (!f) return null;
  const { m, p } = f;
  if (part === "picture") {
    const { drawPicture, drawHomePicture } = await import("./picture");
    const w = aroundOf(f.slug, "");
    return { bytes: p ? await drawPicture(docFor(seed, s, m, p.snap, p.hide, null)) : await drawHomePicture(homeDoc(seed, s, m, ordered(upIn(s, m.id, f.b, nowMs), f.b.order), w, null)), type: "image/png" };
  }
  const photo = photoV(s, m) !== null && !p?.hide.photo ? await readPhoto(m.id) : null;
  if (part === "photo") return photo ? { bytes: new Uint8Array(photo), type: "image/webp" } : null;
  if (!p) return null;
  const d = paperOn(seed, s, m, p.snap, p.hide);
  const { drawPaper } = await import("../cases/pdf");
  return { bytes: await drawPaper(d, { photo: await pngFrom(photo, true), logo: await pngFrom(bytesOf(d.logo)) }), type: "application/pdf", name: `${p.slug}.pdf` };
}

export const REPORT_WORDS = { thanks: "Merlin will look at this page.", pick: "Pick a reason." } as const;
/** Why and which page, never who. A page reported twice for one reason in a day is one report. */
export async function report(member: unknown, c: unknown, why: unknown, nowMs = Date.now()): Promise<boolean> {
  const w = REPORTS.find((x) => x.k === why)?.k as ReportWhy | undefined;
  const [seed, s0] = await Promise.all([loadSeed(), loadState()]);
  const f = w ? findAt(seed, s0, member, c, nowMs) : null;
  if (!f || !w) return false;
  const at = f.p ? casePath(f.slug, f.p.slug) : memberPath(f.slug);
  await T.mutate((s) => {
    const r = proofOf(s).reports;
    if (r.some((x) => x.path === at && x.why === w && x.status === "open" && nowMs - Date.parse(x.at) < 86_400_000)) return;
    r.unshift({ id: `pr_${randomBytes(6).toString("base64url")}`, path: at, why: w, at: iso(nowMs), status: "open" });
    // The oldest settled one goes first, an open one only when all are.
    while (r.length > L.reports) ((k) => r.splice(k < 0 ? r.length - 1 : k, 1))(r.map((x) => x.status !== "open").lastIndexOf(true));
  });
  return true;
}

/* ---------- an admin's ---------- */

export interface ReportRow extends Omit<ProofReport, "why"> {
  why: string;
  up: boolean;
}
export async function reports(nowMs = Date.now()): Promise<ReportRow[]> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  return (s.proof?.reports ?? []).map((r) => {
    const [, , member, c] = r.path.split("/");
    return { ...r, why: REPORTS.find((x) => x.k === r.why)!.t, up: !!findAt(seed, s, member, c ?? null, nowMs) };
  });
}
/** Keep the page as it is, take it down (its member can't put it back), or let one back. */
export async function settle(id: unknown, how: "keep" | "remove" | "back"): Promise<boolean> {
  return T.mutate((s) => {
    const all = s.proof?.reports ?? [];
    const r = all.find((x) => x.id === id);
    if (!r) return false;
    const [, , member, c] = r.path.split("/");
    const b = Object.values(s.proof!.by).find((x) => x.slug === member);
    const at = c ? b?.pages.find((x) => x.slug === c) : b?.home;
    if (at && how === "remove") at.held = true;
    if (at && how === "back") delete at.held;
    for (const x of all) if (x === r || (x.path === r.path && x.status === "open")) x.status = how === "remove" ? "removed" : "kept";
    return true;
  });
}
