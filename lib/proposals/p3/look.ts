/**
 * Any company's branding on a proposal (RN_P3_BRAND, on top of RN_PROPOSALS3): what a proposal wears, on the server.
 * ../brand/site.ts reads and keeps a website, ../brand/look.ts makes a finished look of it. This file joins the two to a
 * proposal; the ops the Look panel calls are in ./lookOps.ts.
 *
 *   siteFor     which website is the client's: the one found, or the one Merlin has on file
 *   clientLook  what a new proposal wears, or one whose client's website changed
 *   newSite     that look put on a proposal whose client's website was changed by hand
 *   lookNow     both brands as they stand now, and everything the Look panel needs
 *   wear        that look put on the proposal, so what is sent or agreed is what was shown
 *
 * What the member changes on a client's look stays on that proposal. Their own firm's look is in their library
 * (State.p3lib[member].own), private to them, and every proposal that wears "Yours" uses it.
 */
import { createHash } from "node:crypto";
import { viewPatch, type State } from "../../table";
import { ownSiteOf } from "../../starter/types";
import { isSharedHost } from "../../tableFields";
import { PLAIN_LOOK, askWords, inUse, older, pageBrand, withLogo } from "../brand/look";
import { onPicks, packLook, printOf, unpack, unpackLook } from "../brand/logos";
import { itsSite } from "../brand/page";
import { namesIt, oneName, sameClient } from "../brand/whose";
import { brandOf, readingNow, storedBrand } from "../brand/site";
import type { BrandAsk, BrandLogo, BrandPicks, BrandRead, BrandView, KeptLook, OwnBrand, PageBrand, Whose } from "../brand/types";
import { SHARED_MAIL, sitesIn } from "../startCall";
import type { StoredProposal } from "../types";
import { domainOf, readBrand } from "./brand";
import { p3BrandOn } from "./flag";
import type { Brand, P3 } from "./types";

type P = StoredProposal & { p3: P3 };
export interface Me {
  id: string;
  name: string;
  email: string;
}

/** How long a new proposal waits for its look. The read goes on after that, and the page puts it on by itself. */
const FIRST_MS = 6_000;
/** A name longer than this is not written beside a mark: the company's own short name is. */
const NAME_BESIDE = 28;

/** A website in any form a member types it (an address with a path, an email address, capitals, a port), as its bare domain. Null when it is none, or a bare number address. */
export function siteTyped(raw: unknown): string | null {
  const t = String(raw ?? "").trim().replace(/^mailto:/i, "").replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").split(/[/?#\s]/)[0].replace(/^.*@/, "");
  try {
    const host = new URL(`http://${t}`).hostname.replace(/\.$/, "");
    return /\.\d+$/.test(host) ? null : domainOf(host);
  } catch {
    return null;
  }
}

/* ---------- whose look, and from where ---------- */

const PLAIN_TRUST = { logo: 0, color: 0, second: 0, letters: 0, corners: 0 };
/** Nothing read (yet): the clean look. */
const unread = (domain: string, name: string | null, at: string): BrandRead => ({ v: 1, domain, name, source: "plain", logo: null, logos: [], colors: [], look: PLAIN_LOOK, sure: { logo: false, color: false }, trust: PLAIN_TRUST, at });
/** No website on file: the clean look, and the question. */
const noSite = (name: string, whose: Whose, at: string): BrandRead => ({ ...unread("", name, at), ask: [{ what: "company", say: whose === "yours" ? "What is your firm's website?" : `What is the website of ${name || "the client"}?`, choices: [] }] });
/** A draft from before the switch, its website not read again yet: the colors it has. */
const asBefore = (b: Brand, name: string, at: string): BrandRead => ({ ...unread(b.domain ?? "", name, at), source: "site", colors: [b.cover, b.accent].filter((h, i, a) => a.indexOf(h) === i).map((hex) => ({ hex, from: "site" as const })), main: b.cover, look: { ...PLAIN_LOOK, deep: b.cover, accent: b.accent }, sure: { logo: true, color: true } });

/** The member's own website: the one they gave, else their email's, unless it is a mail host many people share. */
const ownSite = (own: OwnBrand | undefined, me: Me): string | null => {
  if (own?.site) return own.site;
  const d = me.email.split("@")[1]?.toLowerCase() ?? "";
  return d && !SHARED_MAIL.test(d) ? domainOf(d) : null;
};
/** One of the two brands of a proposal, before it is dressed. */
export interface Wearer {
  whose: Whose;
  /** What the member calls them: the client's name on the proposal, or their own firm's. */
  name: string;
  /** Written when neither the member nor the website gives a name. */
  spare: string;
  site: string | null;
  /** The address was given by the member, or stands on the client's record. Its page still has to name the client. */
  said: boolean;
  /** The member answered: this website is the one, for the client by this very name. */
  sure: boolean;
  picks: BrandPicks;
  /** The member has said this brand is right: a client's always, their own firm's once they picked "Yours" or changed it. */
  known: boolean;
}
export function wearers(s: State, me: Me, p: P): Record<Whose, Wearer> {
  const own = s.p3lib?.[me.id]?.own;
  const site = domainOf(p.p3.site);
  const l = p.p3.look && unpackLook(p.p3.look);
  const said = !!site && l?.said?.site === site && sameClient(l.said.name, p.companyName);
  return {
    client: { whose: "client", name: p.companyName, spare: "", site, said, sure: said && !!l?.said?.sure && oneName(l.said.name, p.companyName), picks: l && sameClient(l.for ?? p.companyName, p.companyName) ? l.picks : {}, known: true },
    yours: { whose: "yours", name: String(p.fields["provider.company"] ?? "").trim(), spare: me.name, site: ownSite(own, me), said: !!own?.site, sure: !!own?.site, picks: own ? onPicks(own.picks, unpack) : {}, known: !!own },
  };
}
/** A page at a site maker's address (larkfield.squarespace.com) is its company's own. */
const HOSTED = /.\.(squarespace\.com|wixsite\.com|godaddysites\.com|webflow\.io|notion\.site|carrd\.co)$/;
const manyShare = (site: string) => !HOSTED.test(site) && (isSharedHost(site) || !ownSiteOf(`https://${site}`, []));
/** A site many companies share (profiles, directories, mail): nobody's own website, unless it is that very company. It is not even opened. */
export const sharedSite = (site: string, name: string): boolean => manyShare(site) && !(name && itsSite(name, site, null));
/**
 * A website may be somebody else's: a tool named in the call, a profile page, a buyer's, a registrar's, one of a company that
 * shares a word. Its look is worn without a question only when its own page names the client (../brand/whose.ts) and the address
 * was given by the member or stands on the client's record. Else nothing on it is worn or shown until the member says it is the
 * one, or gives the right one.
 */
export function doubted(w: Wearer, read: BrandRead, at: string): BrandRead {
  if (w.sure || !w.site || read.ask?.some((q) => q.what === "company")) return read;
  // Nothing of it is worn or shown, so there is nothing to ask about whose it is.
  if (w.said && read.source === "plain" && !read.logos.length && !read.colors.length) return read;
  const blank = noSite(w.name, w.whose, at);
  if (sharedSite(w.site, w.name)) return { ...blank, why: `${w.site} is not ${w.whose === "yours" ? "your firm's" : "the client's"} own website.` };
  // A firm with no name on file: its logo stands on "Yours" before the member taps it.
  if (w.whose === "yours" ? !w.name || [w.name, w.spare].some((n) => n && namesIt(n, read)) : w.said && namesIt(w.name, read)) return read;
  return { ...blank, ...(read.name ? { why: `The name on ${w.site} is ${read.name}.` } : {}), ask: [{ what: "company", say: w.name ? `Is ${w.site} the website of ${w.name}?` : `Is ${w.site} the client's website?`, choices: [{ label: "Yes, it is", pick: { site: w.site } }] }] };
}
/**
 * What a wearer's website says of them. `known`: it was read before. A website never read is waited for this long, and one read
 * too long ago is read again meanwhile. `waitMs` null: no website is opened.
 */
export async function readOf(w: Wearer, nowMs: number, waitMs: number | null): Promise<{ read: BrandRead; known: boolean }> {
  const at = new Date(nowMs).toISOString();
  if (!w.site) return { read: noSite(w.name || w.spare, w.whose, at), known: false };
  if (!w.said && sharedSite(w.site, w.name)) return { read: doubted(w, unread(w.site, null, at), at), known: true };
  const kept = await storedBrand(w.site);
  const now = waitMs === null ? kept : await brandOf(w.site, { waitMs: kept ? 0 : waitMs, nowMs });
  return { read: now ? doubted(w, now, at) : unread(w.site, null, at), known: !!kept };
}

/** The name to write beside a mark or alone, when the member's own words are short enough for it. */
const nameFor = (w: Wearer, read: BrandRead): string | undefined => {
  const n = w.name || (read.domain ? "" : w.spare);
  return n && (n.length <= NAME_BESIDE || !read.domain) ? n : undefined;
};
/** A wearer's finished look. */
export function pageOf(w: Wearer, read: BrandRead | null, at: string): PageBrand {
  const r = read ?? (w.site ? unread(w.site, null, at) : noSite(w.name || w.spare, w.whose, at));
  return pageBrand(r, w.picks, nameFor(w, r));
}
/** The look as the older fields say it, for code that reads those. */
export const brandFor = (read: BrandRead | null, site: string | null, page: PageBrand, at: string): Brand => ({ domain: site, source: read?.source === "site" ? "site" : "neutral", ...older(page), logo: null, from: read?.logo ? ["logo"] : [], at });

/**
 * The client's website as a call has it: the one whose address agrees with their name, wherever it is said; else the signer's own
 * address, else the first site named that is nobody's in particular. Whichever it is, Merlin asks before its look is worn.
 */
export function siteHeard(call: string, me: { email?: string }, signerEmail: string | undefined, client: string): string | null {
  const mine = me.email?.split("@")[1]?.toLowerCase();
  const mails = [signerEmail, ...(call.match(/[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}/gi) ?? []).slice(0, 50)].map((e) => e?.split("@")[1]?.toLowerCase() ?? "").filter((d) => d && !SHARED_MAIL.test(d)).map((d) => domainOf(d));
  const all = [...new Set([mails[0] && signerEmail ? mails[0] : null, ...sitesIn(call), ...mails])].filter((d): d is string => !!d && d !== mine && !sharedSite(d, client));
  return (client ? all.find((d) => itsSite(client, d, null)) : null) ?? all[0] ?? null;
}
/**
 * The website to read for a client: the one on their record, as the member's own table shows it (never a locked company's), else
 * the one found. `filed`: it came from the record.
 */
export async function siteFor(token: string | null, client: { id: string | null; name: string }, found: string | null): Promise<{ site: string | null; filed: boolean }> {
  if (!p3BrandOn() || !client.id) return { site: found, filed: false };
  const c = (await viewPatch(token, [client.id], { asMember: true }))?.companies?.find((x) => x.id === client.id);
  const w = c?.cells.website;
  const site = c && !c.hidden && w?.s === "value" ? domainOf(String(w.v)) : null;
  return site && !sharedSite(site, client.name) ? { site, filed: true } : { site: found, filed: false };
}
/**
 * What a new proposal wears, or one whose client's website was changed. `given`: the member typed this website as the client's, or
 * it stands on the client's record.
 * With the switch off: the colors as they were read before, and no `look`.
 */
export async function clientLook(site: string | null, nowMs: number, name = "", given = false): Promise<{ brand: Brand; look?: KeptLook }> {
  if (!p3BrandOn()) return { brand: await readBrand(site, nowMs) };
  const at = new Date(nowMs).toISOString();
  const domain = domainOf(site);
  const said = given && domain && !sharedSite(domain, name) ? { site: domain, name } : undefined;
  const w: Wearer = { whose: "client", name, spare: "", site: domain, said: !!said, sure: false, picks: {}, known: true };
  const { read } = await readOf(w, nowMs, FIRST_MS);
  const page = pageOf(w, read, at);
  return { brand: brandFor(read, domain, page, at), look: { whose: "client", picks: {}, page, ...(said ? { said } : {}), ...(name ? { for: name } : {}) } };
}

/**
 * Puts a look on a stored proposal: its logos kept once and pointed at (../brand/logos.ts). What it wore before the switch
 * (`x.brand`, with no `look` beside it) stays as it was, so switching off gives it back.
 */
export function dressIn(x: P3, memberId: string, look: KeptLook, brand: Brand): void {
  const had = x.look ? x.look.had : x.brand ? (true as const) : undefined;
  const { had: _, ...rest } = look;
  x.look = { ...packLook(memberId, rest), ...(had ? { had } : {}) };
  if (!had) x.brand = brand;
}
/** The client's website, changed by hand: their look starts again from there. A page in the member's own firm's look keeps it. */
export function newSite(x: P3, memberId: string, n: { brand: Brand; look?: KeptLook }): void {
  x.site = n.brand.domain;
  if (n.look && x.look?.whose === "yours") {
    const { said: _, ...rest } = x.look;
    return void (x.look = packLook(memberId, { ...rest, picks: {}, other: n.look.page, ...(n.look.said ? { said: n.look.said } : {}), ...(n.look.for ? { for: n.look.for } : {}) }));
  }
  if (n.look) return dressIn(x, memberId, n.look, n.brand);
  x.brand = n.brand;
  delete x.look;
}

/* ---------- how it looks now ---------- */

export interface LookNow {
  look: KeptLook;
  brand: Brand;
  view: BrandView;
}
/** A question about the look, for the ready check: optional, so it never holds a share back (the page is safe without it). */
export const lookReady = (n: LookNow | null): { id: string; label: string; soft: true; at: "look" }[] => (n && !n.view.reading ? n.view.ask.slice(0, 1).map((q) => ({ id: "look", label: q.say, soft: true, at: "look" })) : []);
/** The member gave the logo and the color is known: nothing is needed of a website any more. */
const settled = (r: BrandRead, picks: BrandPicks) => picks.logo !== undefined && (picks.main !== undefined || r.sure.color);
/** Questions the member has not settled yet, about the company by the name on the proposal. */
const asks = (r: BrandRead, { picks, name, whose }: Wearer): BrandAsk[] =>
  (r.ask ?? [])
    .filter((q) => (q.what === "logo" ? picks.logo === undefined : q.what === "color" ? picks.main === undefined : !settled(r, picks)))
    .map((q) => {
      const who = name || r.name || (whose === "yours" ? "your firm" : "");
      if (!who || (q.what === "company" && !q.choices.length && !name)) return q;
      return { ...q, say: q.what === "company" && q.choices.length ? q.say.replace("the company's website", `the website of ${who}`) : askWords(q.what, who, q.choices.length) };
    });

export interface NowOpts {
  /** A website nobody has read yet may be read now, in the background (a draft). */
  read?: boolean;
  /** Wait this long for a website that is being read. */
  waitMs?: number;
  /** The page is out or agreed: it is what the client was given, whatever the two websites say since. */
  fixed?: boolean;
}
/** A page's look in a few letters: what is shared must be what was last shown. */
export const lookMark = (page: PageBrand): string => createHash("sha256").update(JSON.stringify([page, page.logo ? printOf(page.logo.src) : ""].map((v) => (typeof v === "string" ? v : { ...v, logo: v.logo ? { ...v.logo, src: "" } : null })))).digest("hex").slice(0, 16);
/** Both brands as they stand now, from the reads we keep: one that came in since the last visit shows at once. Null with the switch off. */
export async function lookNow(s: State, me: Me, p: P, nowMs: number, o: NowOpts = {}): Promise<LookNow | null> {
  if (!p3BrandOn()) return null;
  const at = new Date(nowMs).toISOString();
  const x = p.p3.look ? { ...p.p3, look: unpackLook(p.p3.look) } : p.p3;
  const still = !!x.accepted || !!o.fixed;
  // Out or agreed before there were looks: it stays as it was, and there is no look to change.
  if (still && !x.look) return null;
  const whose = x.look?.whose ?? "client";
  const w = wearers(s, me, p);
  const had: BrandRead | null = x.look || x.brand?.source !== "site" ? null : asBefore(x.brand, p.companyName, at);
  const one = async (y: Wearer): Promise<{ w: Wearer; read: BrandRead; page: PageBrand }> => {
    const { read, known } = await readOf(y, nowMs, !o.read ? null : y.whose === whose ? o.waitMs ?? 0 : 0);
    // Never read, or lost: the page keeps the look it had.
    if (!known && read.source === "plain") {
      const theirs = y.whose === "client" && x.look?.for !== undefined && !sameClient(x.look.for, p.companyName);
      const last = theirs ? undefined : x.look && y.whose === whose ? x.look.page : x.look?.other;
      if (last && y.site) return { w: y, read, page: { ...last, name: nameFor(y, read) ?? last.name } };
      if (had && y.whose === "client") return { w: y, read: { ...had, ...(read.why ? { why: read.why } : {}) }, page: pageOf(y, had, at) };
    }
    return { w: y, read, page: pageOf(y, read, at) };
  };
  const [client, yours] = await Promise.all([one(w.client), one(w.yours)]);
  const [on, by] = whose === "yours" ? [yours, client] : [client, yours];
  const { picks, site } = on.w;
  const read = withLogo(on.read, picks);
  // What was agreed stays as it was agreed, whatever the two websites say since.
  const agreed = still ? x.look : undefined;
  const page = agreed?.page ?? on.page;
  const other = agreed ? agreed.other : by.w.known ? by.page : undefined;
  const found = [picks.upload, read.logo, ...read.logos].filter((l): l is BrandLogo => !!l);
  const logo = picks.logo === "none" ? null : picks.logo && found.some((l) => l.id === picks.logo) ? picks.logo : read.logo?.id ?? null;
  const colors = read.colors.map((c) => ({ ...c }));
  for (const hex of [picks.main, picks.second]) if (hex && !colors.some((c) => c.hex === hex)) colors.push({ hex, from: "yours" });
  const tile = (y: typeof on) => ({ name: y.w.name || y.page.name, site: y.w.site, ready: !!y.w.site || !!y.page.logo, logo: y.page.logo?.src ?? null, deep: y.page.theme.cover, strip: y.page.strip });
  return {
    look: { whose, picks: w.client.picks, page, for: p.companyName, ...(w.client.said && x.look?.said ? { said: x.look.said } : {}), ...(other ? { other } : {}) },
    brand: brandFor(read, site, page, at),
    view: {
      whose,
      client: tile(client),
      yours: tile(yours),
      page,
      mark: lookMark(page),
      colors,
      ...inUse(read, picks),
      logos: [...found].sort((a, b) => Number(b.id === logo) - Number(a.id === logo)),
      logo,
      changed: (["main", "second", "logo", "letters", "corners"] as const).filter((k) => picks[k] !== undefined),
      ask: asks(read, on.w),
      ...(read.why && !settled(read, picks) ? { why: read.why } : {}),
      ...(site && readingNow(site) ? { reading: site } : {}),
      ...(by.w.site && by.w.site !== site && readingNow(by.w.site) ? { soon: true } : {}),
    },
  };
}
/** The proposal in that look. A copy: the stored one changes only through wear(). */
export const wearing = (p: P, n: LookNow): P => ({ ...p, p3: { ...p.p3, look: n.look, brand: n.brand } });
/** Put on a stored proposal the look it was just shown in. A change that came in between (another tab) stays. */
export function wear(x: P3, memberId: string, n: LookNow | null): void {
  const chosen = (l: KeptLook) => JSON.stringify([l.whose, l.said ?? null, onPicks(l.picks, printOf)]);
  // Picks made for another client were left out on purpose.
  const same = !x.look || !n || !sameClient(x.look.for ?? n.look.for ?? "", n.look.for ?? "") || chosen(x.look) === chosen(n.look);
  if (n && same) dressIn(x, memberId, n.look, n.brand);
}
