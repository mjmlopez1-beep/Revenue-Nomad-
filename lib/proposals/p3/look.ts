/**
 * Any company's branding on a proposal (RN_P3_BRAND, on top of RN_PROPOSALS3): what a proposal wears, on the server.
 * ../brand/site.ts reads and keeps a website, ../brand/look.ts makes a finished look of it. This file joins the two to a
 * proposal; the ops the Look panel calls are in ./lookOps.ts.
 *
 *   clientLook  what a new proposal wears, or one whose client's website changed
 *   lookNow     both brands as they stand now, and everything the Look panel needs
 *   wear        that look put on the proposal, so what is sent is what was shown
 *
 * What the member changes on a client's look stays on that proposal. Their own firm's look is in their library
 * (State.p3lib[member].own), private to them, and every proposal that wears "Yours" uses it.
 */
import type { State } from "../../table";
import { PLAIN_LOOK, inUse, older, pageBrand } from "../brand/look";
import { brandOf, readingNow, storedBrand } from "../brand/site";
import type { BrandAsk, BrandLogo, BrandPair, BrandPicks, BrandRead, BrandView, KeptLook, OwnBrand, PageBrand, Whose } from "../brand/types";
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

/** A website in any form a member types it (an address with a path, an email address, capitals, a port), as its bare domain. Null when it is none. */
export function siteTyped(raw: unknown): string | null {
  const t = String(raw ?? "").trim().replace(/^mailto:/i, "").replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").split(/[/?#\s]/)[0].replace(/^.*@/, "");
  try {
    return domainOf(new URL(`http://${t}`).hostname.replace(/\.$/, ""));
  } catch {
    return null;
  }
}

/* ---------- whose look, and from where ---------- */

const PLAIN_TRUST = { logo: 0, color: 0, second: 0, letters: 0, corners: 0 };
const base = (domain: string, name: string | null, at: string): BrandRead => ({ v: 1, domain, name, source: "plain", logo: null, logos: [], colors: [], look: PLAIN_LOOK, sure: { logo: false, color: false }, trust: PLAIN_TRUST, at });
/** No website yet: the clean look, and the question. */
const noSite = (name: string, whose: Whose, at: string): BrandRead => ({ ...base("", name, at), ask: [{ what: "company", say: whose === "yours" ? "What is your firm's website?" : `What is the website of ${name || "the client"}?`, choices: [] }] });
/** A look with no read behind it any more (a page made before this, or a store that was lost): its own colors, so it stays as it was. */
const fromOlder = (b: Brand, name: string, at: string): BrandRead => ({ ...base(b.domain ?? "", name, at), source: "site", colors: [b.cover, b.accent].filter((h, i, a) => a.indexOf(h) === i).map((hex) => ({ hex, from: "site" as const })), main: b.cover, look: { ...PLAIN_LOOK, deep: b.cover, accent: b.accent }, sure: { logo: true, color: true } });

/** The member's own website: the one they gave, else their email's, unless it is a mail host many people share. */
const ownSite = (own: OwnBrand | undefined, me: Me): string | null => {
  if (own) return own.site || null;
  const d = me.email.split("@")[1]?.toLowerCase() ?? "";
  return d && !SHARED_MAIL.test(d) ? domainOf(d) : null;
};
/** One of the two brands of a proposal, before it is dressed. */
interface Wearer {
  whose: Whose;
  /** The name on the page when there is no logo: the client's as the proposal has it, or the member's firm. */
  name: string;
  site: string | null;
  picks: BrandPicks;
}
export function wearers(s: State, me: Me, p: P): { client: Wearer; yours: Wearer & { known: boolean } } {
  const own = s.p3lib?.[me.id]?.own;
  return {
    client: { whose: "client", name: p.companyName, site: domainOf(p.p3.site), picks: p.p3.look?.picks ?? {} },
    yours: { whose: "yours", name: String(p.fields["provider.company"] ?? "").trim(), site: ownSite(own, me), picks: own?.picks ?? {}, known: !!own },
  };
}

/** A wearer's finished look. */
export function pageOf(w: Wearer, read: BrandRead | null, at: string, spare = ""): PageBrand {
  const r = read ?? noSite(w.name || spare, w.whose, at);
  const name = w.name || (r.domain ? "" : spare);
  return pageBrand(r, w.picks, name && (name.length <= NAME_BESIDE || !r.domain) ? name : undefined);
}
/** The look as the older fields say it, for code that reads those. */
export const brandFor = (read: BrandRead | null, site: string | null, page: PageBrand, at: string): Brand => ({ domain: site, source: read?.source === "site" ? "site" : "neutral", ...older(page), logo: null, from: read?.logo ? ["logo"] : [], at });

/** What a new proposal wears, or one whose client's website was changed. With the switch off: the colors as they were read before, and no `look`. */
export async function clientLook(site: string | null, nowMs: number): Promise<{ brand: Brand; look?: KeptLook }> {
  if (!p3BrandOn()) return { brand: await readBrand(site, nowMs) };
  const at = new Date(nowMs).toISOString();
  const domain = domainOf(site);
  const read = domain ? await brandOf(domain, { waitMs: FIRST_MS, nowMs }) : null;
  const page = pageOf({ whose: "client", name: "", site: domain, picks: {} }, read, at);
  return { brand: brandFor(read, domain, page, at), look: { whose: "client", picks: {}, page } };
}

/* ---------- how it looks now ---------- */

export interface LookNow {
  look: KeptLook;
  brand: Brand;
  view: BrandView;
  pair: BrandPair;
}
/** Questions the member has not settled yet. */
const asks = (r: BrandRead, picks: BrandPicks): BrandAsk[] => (r.ask ?? []).filter((q) => (q.what === "logo" ? picks.logo === undefined : q.what === "color" ? picks.main === undefined : true));

/**
 * Both brands as they stand now, from the reads we keep: a read that came in since the last visit shows at once. Never waits on
 * a website. `may`: a website nobody has read yet may be read now (a draft; the read goes on in the background).
 */
export async function lookNow(s: State, me: Me, p: P, nowMs: number, may: boolean): Promise<LookNow | null> {
  if (!p3BrandOn()) return null;
  const at = new Date(nowMs).toISOString();
  const x = p.p3;
  const whose = x.look?.whose ?? "client";
  const w = wearers(s, me, p);
  const readOf = async (o: Wearer): Promise<BrandRead | null> => (o.site ? (await storedBrand(o.site)) ?? (may && whose === o.whose ? await brandOf(o.site, { waitMs: 0, nowMs }) : null) : null);
  const [cRead, yRead] = await Promise.all([readOf(w.client), readOf(w.yours)]);
  // No read of the client's site to go by: the page keeps the look it had.
  const older3 = !cRead && !x.look && x.brand?.source === "site" ? fromOlder(x.brand, p.companyName, at) : null;
  const client = !cRead && x.look?.whose === "client" && w.client.site ? x.look.page : pageOf(w.client, cRead ?? older3, at);
  const yours = !yRead && x.look?.whose === "yours" && w.yours.site ? x.look.page : w.yours.known || yRead ? pageOf(w.yours, yRead, at, me.name) : null;
  const [on, page, read] = whose === "yours" ? [w.yours, yours ?? pageOf(w.yours, null, at, me.name), yRead] : [w.client, client, cRead ?? older3];
  const r = read ?? noSite(on.name || (whose === "yours" ? me.name : ""), whose, at);
  const found = [on.picks.upload, r.logo, ...r.logos].filter((l): l is BrandLogo => !!l);
  const logo = on.picks.logo === "none" ? null : on.picks.logo && found.some((l) => l.id === on.picks.logo) ? on.picks.logo : r.logo?.id ?? null;
  const colors = r.colors.map((c) => ({ ...c }));
  for (const hex of [on.picks.main, on.picks.second]) if (hex && !colors.some((c) => c.hex === hex)) colors.push({ hex, from: "yours" });
  const tile = (o: Wearer, g: PageBrand | null, name: string) => ({ name, site: o.site, ready: !!o.site, logo: g?.logo?.src ?? null, deep: g?.theme.cover ?? PLAIN_LOOK.deep, strip: !!g?.strip });
  const reading = on.site && readingNow(on.site) ? on.site : null;
  return {
    look: { whose, picks: w.client.picks, page },
    brand: brandFor(read, on.site, page, at),
    pair: { whose, client, yours },
    view: {
      whose,
      client: tile(w.client, client, w.client.name),
      yours: tile(w.yours, yours, w.yours.name || yours?.name || ""),
      page,
      colors,
      ...inUse(r, on.picks),
      logos: [...found].sort((a, b) => Number(b.id === logo) - Number(a.id === logo)),
      logo,
      changed: (["main", "second", "logo", "letters", "corners"] as const).filter((k) => on.picks[k] !== undefined),
      ask: asks(r, on.picks),
      ...(r.why ? { why: r.why } : {}),
      ...(reading ? { reading } : {}),
    },
  };
}
/** The proposal in that look. A copy: the stored one changes only through wear(). */
export const wearing = (p: P, n: LookNow): P => ({ ...p, p3: { ...p.p3, look: n.look, brand: n.brand } });
/** Put on a stored proposal the look it was just shown in. A change that came in between (another tab) stays. */
export function wear(x: P3, n: LookNow | null): void {
  if (!n || (x.look && (x.look.whose !== n.look.whose || JSON.stringify(x.look.picks) !== JSON.stringify(n.look.picks)))) return;
  x.look = n.look;
  x.brand = n.brand;
}
