/**
 * Which of a member's own Pipeline deals a reader belongs to: by company alone, and only a company whose name the member can see.
 * Nothing about a reader is stored for it: it is worked out each time from the name the member typed or the company on the visit.
 */
import { tableInternals as T, type Member, type Seed, type State } from "../table";
import { isOpen, type PipelineEntry } from "../pipeline";
import { domainOf } from "../proposals/p3/brand";

export interface DealAt {
  /** The entry's id. */
  id: string;
  /** Public id of the company. */
  co: string;
  company: string;
}
const END = /[\s,]+(inc|llc|ltd|limited|corp|corporation|co|company|gmbh|plc|pbc)\.?$/i;
/** "Birchwell Software, Inc." and "birchwell software" are one company. */
export const coKey = (name: string): string => name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(END, "").replace(/[^a-z0-9]+/g, "");

export interface Deals {
  /** The member's open deal at this company (internal id), when they can see its name. */
  at(companyId: string | null | undefined): DealAt | null;
  /** A company as the member typed it, a name or a website: only one they can see. */
  find(typed: string | undefined): { id: string; co: string; name: string } | null;
  nameOf(companyId: string): string | null;
  open: { e: PipelineEntry; name: string }[];
}
export function dealsOf(seed: Seed, s: State, me: Member): Deals {
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  const names = new Map<string, string | null>();
  const nameOf = (id: string): string | null => {
    const had = names.get(id);
    if (had !== undefined) return had;
    const c = g.companies.get(id);
    const n = c && !T.identityHidden(g, s, idx, tracks, me, id) ? c.name : null;
    names.set(id, n);
    return n;
  };
  const entries = s.pipeline?.[me.id]?.entries ?? [];
  const open = entries.filter((e) => isOpen(e.stage)).flatMap((e) => ((name) => (name ? [{ e, name }] : []))(nameOf(e.companyId)));
  const byKey = new Map<string, string>();
  for (const e of entries) {
    const n = nameOf(e.companyId);
    if (n) byKey.set(coKey(n), e.companyId);
  }
  let hosts: ReadonlyMap<string, string> | null = null;
  let all: Map<string, string | null> | null = null;
  const at = (id: string | null | undefined): DealAt | null => {
    const x = id ? open.find((y) => y.e.companyId === id) : undefined;
    return x ? { id: x.e.id, co: T.pubId(x.e.companyId), company: x.name } : null;
  };
  return {
    at,
    nameOf,
    open,
    find(typed) {
      const t = (typed ?? "").trim();
      const key = coKey(t);
      if (!key) return null;
      const out = (id: string | null | undefined) => ((n) => (id && n ? { id, co: T.pubId(id), name: n } : null))(id ? nameOf(id) : null);
      const mine = byKey.get(key);
      if (mine) return out(mine);
      const site = domainOf(t);
      if (site) return out((hosts ??= T.sitesAndNames(seed, s).host).get(site));
      // Two companies with one name: nobody knows which.
      if (!all) {
        all = new Map();
        for (const c of g.companies.values()) ((k) => k && all!.set(k, all!.has(k) ? null : c.id))(coKey(c.name));
      }
      return out(all.get(key));
    },
  };
}
