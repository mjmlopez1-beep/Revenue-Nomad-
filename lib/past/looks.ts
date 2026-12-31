/** What the readers' own results say for the history (lib/past). Pure: no page is asked for here, and none is asked for because of it. */
import { registrable, startUrl } from "../about/fetch";
import { pageJunk } from "../about/extract";
import { stackOf } from "../about/stack";
import type { State } from "../table";
import { raiseDay } from "../funding/types";
import { raisesInState } from "../funding/raises";
import { companyOf } from "../investors/types";
import type { LeaderFn, LeadersOutcome, LeadersRecord } from "../leaders/types";
import { LEADERS_MORE_MAX, pageKey } from "../leaders/types";
import { sameName } from "../personName";
import { menuOf, plansOf } from "./read";
import type { Look, MenuItem, SeatSeen } from "./types";

/** The homepage as a reader hands it over (AboutOutcome.past, LeadersOutcome.past): its menu, its software, and the pricing page when that reader opened it. */
export interface PagePast {
  page: string;
  menu?: MenuItem[];
  soft?: string[];
  price?: { page: string; plans: string };
}
type Got = { url: string; host: string; html: string; truncated?: boolean };

/** Undefined when it is not the company's own page: another site's, a login page, a wall. */
export function pagePast(domain: string, home: Got, pricing?: { url: string; html: string }, allow?: Parameters<typeof startUrl>[1]): PagePast | undefined {
  const own = startUrl(domain, allow);
  const site = registrable(home.host);
  if (!own || registrable(own.hostname) !== site || pageJunk(home.html)) return undefined;
  const menu = menuOf(home.html, home.url, (u) => registrable(u.hostname) === site);
  const plans = pricing && plansOf(pricing.html);
  // A page cut short says nothing of the software after the cut.
  return { page: home.url, ...(menu ? { menu } : {}), ...(home.truncated ? {} : { soft: stackOf(home.html) }), ...(plans ? { price: { page: pricing!.url, plans } } : {}) };
}
export const pageLooks = (id: string, day: string, p: PagePast | undefined): Look[] =>
  p
    ? [
        ...(p.menu || p.soft ? [{ id, day, k: "home" as const, page: p.page, ...(p.menu ? { menu: p.menu } : {}), ...(p.soft ? { soft: p.soft } : {}) }] : []),
        ...(p.price ? [{ id, day, k: "price" as const, ...p.price }] : []),
      ]
    : [];

const letters = (s: string) => s.normalize("NFD").replace(/[^A-Za-z]/g, "").toLowerCase();
const nameWords = (n: string) => n.split(/[\s.,'\u2019-]+/).map(letters).filter((w) => w.length > 2);
/** Words that spell this person's name: their last name on its own, or the whole of it written together. */
const spells = (text: string, name: string): boolean => {
  const own = nameWords(name);
  const words = text.split(/[^\p{L}]+/u).map(letters);
  return own.length > 0 && (words.includes(own[own.length - 1]) || (own.length > 1 && letters(text).includes(own.join(""))));
};
/** A page's address without the part that is somebody's name: "x.example/team/*". */
function plainPage(url: string | null | undefined, names: readonly string[]): string | undefined {
  const key = url ? pageKey(url) : null;
  if (!key) return undefined;
  const [host, ...path] = key.split("/");
  const at = path.findIndex((p) => {
    let word = p;
    try { word = decodeURIComponent(p); } catch { /* read as it stands */ }
    return names.some((n) => spells(word, n));
  });
  return [host, ...(at < 0 ? path : [...path.slice(0, at), "*"])].join("/");
}
type Read = Pick<LeadersRecord, "functions" | "top" | "more">;
const namesOf = (r: Read): string[] => [...Object.values(r.functions), r.top, ...(r.more ?? [])].flatMap((l) => (l?.name ? [l.name] : []));
/** The seats a team page shows, each by its place: a function's leader, the top leader, and the others by their title. */
function seatsOf(r: Read): SeatSeen[] {
  const names = namesOf(r);
  const out: SeatSeen[] = [];
  const have = new Set<string>();
  const add = (at: string, l: LeaderFn & { fn?: string }, fn?: string) => {
    if (l.how !== "team page" || have.has(at)) return;
    have.add(at);
    const page = plainPage(l.page ?? l.url, names);
    const title = l.title && !names.some((n) => spells(l.title!, n)) ? l.title : `${fn ?? "Company"} leader`;
    const since = /^\d{4}-\d{2}/.test(l.since ?? "") ? `${l.since!.slice(0, 7)}-01` : undefined;
    out.push({ at, title, ...(fn ? { fn } : {}), ...(page ? { page } : {}), ...(l.kind !== "full-time" ? { kind: l.kind } : {}), ...(l.name ? { name: l.name } : {}), ...(since ? { since } : {}) });
  };
  for (const [fn, l] of Object.entries(r.functions)) add(fn, l, fn);
  if (r.top) add("top", r.top);
  for (const l of r.more ?? []) if (!names.some((n) => spells(l.title, n))) add(`more:${l.title.toLowerCase().replace(/\s+/g, " ").trim()}`, l, l.fn);
  return out;
}
/** A read that showed a team page, beside the one before it. Null when it showed none: that says nothing of who is there. */
export function seatLook(day: string, o: Pick<LeadersOutcome, "companyId" | "status" | "team" | "teamUrl" | "shown"> & Read, prev: Read | undefined, like: boolean): Look | null {
  if (!o.team || (o.status !== "found" && o.status !== "none")) return null;
  const now = seatsOf(o);
  if (!now.length) return null;
  const before = prev ? seatsOf(prev) : [];
  // One person written two ways is one person.
  for (const s of now) s.name = (s.name && before.find((b) => b.name && sameName(b.name, s.name!))?.name) || s.name;
  const names = namesOf(o);
  const shown = [...new Set((o.shown ?? []).map((u) => plainPage(u, names) ?? ""))].filter(Boolean);
  const page = plainPage(o.teamUrl, names);
  return { id: o.companyId, day, k: "seat", ...(page ? { page } : {}), before, now, like, shown, ...((o.more?.length ?? 0) >= LEADERS_MORE_MAX ? { full: true } : {}) };
}

/** A release's address is its headline, so only its site is kept. */
const siteOf = (u: string): string | undefined => {
  try { return `${new URL(u).origin}/`; } catch { return undefined; }
};
/** The dated news, raises and deals already on file, a look for each company that has any. The other company of a deal is not named. */
export function eventLooks(s: Pick<State, "news" | "funding" | "investors">, day: string): Look[] {
  const by = new Map<string, (Look & { k: "event" })["events"]>();
  const add = (id: string | null | undefined, e: (Look & { k: "event" })["events"][number]) => {
    if (id && /^\d{4}-\d{2}-\d{2}$/.test(e.p) && e.p <= day.slice(0, 10)) by.set(id, [...(by.get(id) ?? []), e]);
  };
  for (const [id, r] of Object.entries(s.news ?? {})) for (const e of r.ev ?? []) add(id, { t: [e.k, e.side, e.place].filter(Boolean).join(" "), p: e.on, about: `${e.k}|${e.about}`, ...(r.page ? { u: r.page } : {}) });
  for (const r of raisesInState(s.funding)) add(r.companyId, { t: `raise ${r.band}`.trim(), p: raiseDay(r), about: `raise|${r.fileNum || r.accessions[0]}` });
  for (const f of Object.values(s.investors?.firms ?? {}))
    for (const c of f.companies) if (c.acquired && !c.scrap) add(companyOf(s.investors!, c.companyId), { t: c.stake === "minority" ? "stake" : ["owner", c.deal].filter(Boolean).join(" "), p: c.acquired, about: `owner|${f.id}`, u: c.source.kind === "press" ? siteOf(c.source.url) : c.source.url });
  return [...by].map(([id, events]) => ({ id, day, k: "event", events }));
}
