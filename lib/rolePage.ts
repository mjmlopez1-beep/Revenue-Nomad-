import { hiringOrder } from "./hiringOrder";
import { openSince, decodeFilters, deriveAll, hireCounts, isDemandRole, namedFn, rowsFor, splitByFn, type Row } from "@/app/post/model";
import { chipRows, HIRE_SORTS, sortRoles, type HireChip } from "@/app/post/hiring/hiringModel";
import { ROLE_PAGE_SIZE, type RolePage } from "@/app/post/hiring/roleQuery";
import type { View } from "./tableTypes";
import { packCompany } from "./viewWire";

// Retain order only. Never cache a member's records, fields or access
// decisions here. Every response packs the caller's current view.
type Rank = { key: string; company: string };
type Order = { rows: Rank[]; positions: Map<string, number> };
const orders = new Map<string, { at: number; order: Order }>();
const KEEP_MS = 15_000;
const MAX_ORDERS = 32;
const windows = new Map<string, { version: string; key: string }>();
const windowKey = (member: string, query: string) => JSON.stringify([member, query]);

// Reuse only server-ranked IDs for the unfiltered newest list. Every
// record is read again for the authenticated viewer, never from this map.
export function roleWindow(member: string, query: string, after: string) {
  if (!after || process.env.RN_ROLE_WINDOWS === "off") return null;
  const window = windows.get(windowKey(member, query));
  const hit = window && orders.get(window.key);
  const now = Date.now();
  if (!window || !hit || now < hit.at || now - hit.at >= KEEP_MS ||
      Math.floor(now / 86400000) !== Math.floor(hit.at / 86400000)) return null;
  const pos = hit.order.positions.get(after);
  if (pos === undefined) return null;
  const slice = hit.order.rows.slice(pos + 1, pos + 1 + ROLE_PAGE_SIZE);
  const page = { query, keys: slice.map(r => r.key), more: pos + 1 + slice.length < hit.order.rows.length };
  return { version: window.version, ids: new Set(slice.map(r => r.company)), page };
}

function ranked(view: View, query: string, prepared?: Row[]): Order {
  const me = view.me!;
  const q = new URLSearchParams(query);
  const filters = decodeFilters(q.get("f") ?? "");
  const sort = HIRE_SORTS.find(s => s.key === q.get("sort"))?.key ?? "newest";
  const chips = (q.get("chips") ?? "").split(",").filter((c): c is HireChip => c === "rate" || c === "fresh" || c === "icp");
  const all = q.get("scope") === "all" || !namedFn(me.function);
  const now = Date.now();
  // Date windows and ad-hoc filters are always evaluated live. Only
  // versioned, unfiltered lists are reused, across cursor reads and sorts.
  const key = view.version && !q.get("f") && !chips.length
    ? JSON.stringify([view.version, me.id, me.admin, me.plan, me.function, me.icp, Math.floor(now / 86400000), all, sort])
    : null;
  if (key) {
    const hit = orders.get(key);
    if (hit && now >= hit.at && now - hit.at < KEEP_MS) return hit.order;
  }
  // The hiring tab accepts only demand roles. Skip unrelated company
  // histories before deriving seat rows, keeping their order intact.
  let scope: Row[];
  if (prepared) scope = all ? prepared : splitByFn(prepared, namedFn(me.function)).mine;
  else {
    const candidates = view.companies.filter(c => c.engagements.some(isDemandRole));
    const hc = hireCounts(rowsFor("engagements", deriveAll(candidates)), filters, me);
    scope = all ? hc.all : hc.mine;
  }
  const candidates = chipRows(scope, chips, { ways: null, me });
  const projected = process.env.RN_HIRING_PAGED === "1" && !me.admin && sort === "newest" && all && !chips.length && !q.get("f")
    ? hiringOrder.project(candidates, r => r.e?.closed ? r.e.closedAt ?? r.e.closed : openSince(r.e!) ?? "")
    : null;
  const rows = (projected?.rows ?? sortRoles(candidates, sort, me))
    .map(r => ({ key: r.key, company: r.i.c.id }));
  const order = { rows, positions: new Map(rows.map((r, i) => [r.key, i])) };
  if (key && rows.length <= 10000 && key.length <= 8192) {
    if (sort === "newest" && !me.admin && view.version && query.length < 1024 && process.env.RN_ROLE_WINDOWS !== "off") {
      const address = windowKey(me.id, query);
      windows.delete(address);
      windows.set(address, { version: view.version, key });
      if (windows.size > MAX_ORDERS) windows.delete(windows.keys().next().value!);
    }
    orders.delete(key);
    orders.set(key, { at: now, order });
    if (orders.size > MAX_ORDERS) orders.delete(orders.keys().next().value!);
  }
  return order;
}

export function rolePage(view: View, query: string, after = "", prepared?: Row[]) {
  const { rows, positions } = ranked(view, query, prepared);
  const from = after ? (positions.get(after) ?? -1) + 1 : 0;
  const slice = rows.slice(from, from + ROLE_PAGE_SIZE);
  const ids = new Set(slice.map(r => r.company));
  const page: RolePage = { query, keys: slice.map(r => r.key), more: from + slice.length < rows.length };
  return { page, ids, reset: !!after && !from };
}

export async function readRoleWindow(token: string, query: string, after: string) {
  if (!after || !windows.size || process.env.RN_ROLE_WINDOWS === "off") return null;
  const { memberForToken, readRoleCompanies } = await import("./table");
  const me = await memberForToken(token);
  const window = me && roleWindow(me.id, query, after);
  if (!me || !window) return null;
  const companies = await readRoleCompanies(token, me.id, window.version, window.ids);
  if (!companies) return null;
  const keys = new Set(companies.flatMap(c => c.engagements.filter(isDemandRole).map(e => e.id)));
  if (!window.page.keys.every(k => keys.has(k))) return null;
  return { member: me.id, page: window.page, reset: false, companies: companies.map(packCompany) };
}

export function roleAnswer(view: View, query: string, after: string) {
  const { page, ids, reset } = rolePage(view, query, after);
  return { page, reset, member: view.me!.id, companies: view.companies.filter(c => ids.has(c.id)).map(packCompany) };
}
