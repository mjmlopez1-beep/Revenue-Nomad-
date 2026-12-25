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
import { viewPatch, type State } from "../../table";
import { ownSiteOf } from "../../starter/types";
import { isSharedHost } from "../../tableFields";
import { PLAIN_LOOK, askWords, inUse, older, pageBrand, withLogo } from "../brand/look";
import { itsSite } from "../brand/page";
import { brandOf, readingNow, storedBrand } from "../brand/site";
import type { BrandAsk, BrandLogo, BrandPicks, BrandRead, BrandView, KeptLook, OwnBrand, PageBrand, Whose } from "../brand/types";
import { SHARED_MAIL } from "../startCall";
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
  /** The member said this website is the one. Else its address, or the name on it, must agree with `name`. */
  said: boolean;
  picks: BrandPicks;
  /** The member has said this brand is right: a client's always, their own firm's once they picked "Yours" or changed it. */
  known: boolean;
}
export function wearers(s: State, me: Me, p: P): Record<Whose, Wearer> {
  const own = s.p3lib?.[me.id]?.own;
  const site = domainOf(p.p3.site);
  const said = p.p3.look?.said;
  return {
    client: { whose: "client", name: p.companyName, spare: "", site, said: !!site && said?.site === site && said.name === p.companyName, picks: p.p3.look?.picks ?? {}, known: true },
    yours: { whose: "yours", name: String(p.fields["provider.company"] ?? "").trim(), spare: me.name, site: ownSite(own, me), said: !!own?.site, picks: own?.picks ?? {}, known: !!own },
  };
}
/** A page at a site maker's address (larkfield.squarespace.com) is its company's own. */
const HOSTED = /.\.(squarespace\.com|wixsite\.com|godaddysites\.com|webflow\.io|notion\.site|carrd\.co)$/;
const manyShare = (site: string) => !HOSTED.test(site) && (isSharedHost(site) || !ownSiteOf(`https://${site}`, []));
/** A site many companies share (profiles, directories, mail): nobody's own website, unless it is that very company. It is not even opened. */
export const sharedSite = (site: string, name: string): boolean => manyShare(site) && !(name && itsSite(name, site, null));
/**
 * A website Merlin found by itself may be somebody else's: a tool named in the call, a profile page, the company a member's email
 * is with. Nothing on it is worn or shown until the member says it is the one, or gives the right one.
 */
function doubted(w: Wearer, read: BrandRead, at: string): BrandRead {
  if (w.said || !w.site || read.ask?.some((q) => q.what === "company")) return read;
  const blank = noSite(w.name, w.whose, at);
  if (sharedSite(w.site, w.name)) return { ...blank, why: `${w.site} is not ${w.whose === "yours" ? "your firm's" : "the client's"} own website.` };
  // A firm with no name on file: its logo stands on "Yours" before the member taps it.
  if (w.name ? [w.name, w.spare].some((n) => n && itsSite(n, w.site!, read.name)) : w.whose === "yours") return read;
  return { ...blank, ...(read.name ? { why: `The name on it is ${read.name}.` } : {}), ask: [{ what: "company", say: w.name ? `Is ${w.site} the website of ${w.name}?` : `Is ${w.site} the client's website?`, choices: [{ label: "Yes, it is", pick: { site: w.site } }] }] };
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
 * The website to read for a client: the one found, unless its address is not theirs by name and Merlin has theirs on file, as the
 * member's own table shows it (never a locked company's).
 */
export async function siteFor(token: string | null, client: { id: string | null; name: string }, found: string | null): Promise<string | null> {
  if (!p3BrandOn() || !client.id || (found && itsSite(client.name, found, null))) return found;
  const c = (await viewPatch(token, [client.id], { asMember: true }))?.companies?.find((x) => x.id === client.id);
  const w = c?.cells.website;
  const site = c && !c.hidden && w?.s === "value" ? domainOf(String(w.v)) : null;
  return site && !sharedSite(site, client.name) ? site : found;
}
/**
 * What a new proposal wears, or one whose client's website was changed. `byHand`: the member typed this website as the client's.
 * With the switch off: the colors as they were read before, and no `look`.
 */
export async function clientLook(site: string | null, nowMs: number, name = "", byHand = false): Promise<{ brand: Brand; look?: KeptLook }> {
  if (!p3BrandOn()) return { brand: await readBrand(site, nowMs) };
  const at = new Date(nowMs).toISOString();
  const domain = domainOf(site);
  const said = byHand && domain && !sharedSite(domain, name) ? { site: domain, name } : undefined;
  const w: Wearer = { whose: "client", name, spare: "", site: domain, said: !!said, picks: {}, known: true };
  const { read } = await readOf(w, nowMs, FIRST_MS);
  const page = pageOf(w, read, at);
  return { brand: brandFor(read, domain, page, at), look: { whose: "client", picks: {}, page, ...(said ? { said } : {}) } };
}

/** The client's website, changed by hand: their look starts again from there. A page in the member's own firm's look keeps it. */
export function newSite(x: P3, n: { brand: Brand; look?: KeptLook }): void {
  x.site = n.brand.domain;
  if (n.look && x.look?.whose === "yours") {
    const { said: _, ...rest } = x.look;
    return void (x.look = { ...rest, picks: {}, other: n.look.page, ...(n.look.said ? { said: n.look.said } : {}) });
  }
  x.brand = n.brand;
  if (n.look) x.look = n.look;
  else delete x.look;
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
}
/** Both brands as they stand now, from the reads we keep: one that came in since the last visit shows at once. Null with the switch off. */
export async function lookNow(s: State, me: Me, p: P, nowMs: number, o: NowOpts = {}): Promise<LookNow | null> {
  if (!p3BrandOn()) return null;
  const at = new Date(nowMs).toISOString();
  const x = p.p3;
  const whose = x.look?.whose ?? "client";
  const w = wearers(s, me, p);
  const had: BrandRead | null = x.look || x.brand?.source !== "site" ? null : asBefore(x.brand, p.companyName, at);
  const one = async (y: Wearer): Promise<{ w: Wearer; read: BrandRead; page: PageBrand }> => {
    const { read, known } = await readOf(y, nowMs, !o.read ? null : y.whose === whose ? o.waitMs ?? 0 : 0);
    // Never read, or lost: the page keeps the look it had.
    if (!known && read.source === "plain") {
      const last = x.look && y.whose === whose ? x.look.page : x.look?.other;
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
  const agreed = x.accepted ? x.look : undefined;
  const page = agreed?.page ?? on.page;
  const other = agreed ? agreed.other : by.w.known ? by.page : undefined;
  const found = [picks.upload, read.logo, ...read.logos].filter((l): l is BrandLogo => !!l);
  const logo = picks.logo === "none" ? null : picks.logo && found.some((l) => l.id === picks.logo) ? picks.logo : read.logo?.id ?? null;
  const colors = read.colors.map((c) => ({ ...c }));
  for (const hex of [picks.main, picks.second]) if (hex && !colors.some((c) => c.hex === hex)) colors.push({ hex, from: "yours" });
  const tile = (y: typeof on) => ({ name: y.w.name || y.page.name, site: y.w.site, ready: !!y.w.site || !!y.page.logo, logo: y.page.logo?.src ?? null, deep: y.page.theme.cover, strip: y.page.strip });
  return {
    look: { whose, picks: w.client.picks, page, ...(x.look?.said ? { said: x.look.said } : {}), ...(other ? { other } : {}) },
    brand: brandFor(read, site, page, at),
    view: {
      whose,
      client: tile(client),
      yours: tile(yours),
      page,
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
export function wear(x: P3, n: LookNow | null): void {
  const chosen = (l: KeptLook) => JSON.stringify([l.whose, l.said ?? null, l.picks]);
  if (!n || (x.look && chosen(x.look) !== chosen(n.look))) return;
  x.look = n.look;
  x.brand = n.brand;
}
