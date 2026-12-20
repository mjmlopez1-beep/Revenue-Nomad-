import { decodeFilters, deriveAll, hireCounts, isDemandRole, namedFn, rowsFor, splitByFn, type Row } from "@/app/post/model";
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
const MAX_ORDERS = 16;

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
  const rows = sortRoles(chipRows(scope, chips, { ways: null, me }), sort, me)
    .map(r => ({ key: r.key, company: r.i.c.id }));
  const order = { rows, positions: new Map(rows.map((r, i) => [r.key, i])) };
  if (key && rows.length <= 10000 && key.length <= 8192) {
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

export function roleAnswer(view: View, query: string, after: string) {
  const { page, ids, reset } = rolePage(view, query, after);
  return { page, reset, member: view.me!.id, companies: view.companies.filter(c => ids.has(c.id)).map(packCompany) };
}
