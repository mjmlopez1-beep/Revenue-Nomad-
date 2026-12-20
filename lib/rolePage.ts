import { decodeFilters, deriveAll, hireCounts, namedFn, rowsFor } from "@/app/post/model";
import { chipRows, HIRE_SORTS, sortRoles, type HireChip } from "@/app/post/hiring/hiringModel";
import { ROLE_PAGE_SIZE, type RolePage } from "@/app/post/hiring/roleQuery";
import type { View } from "./tableTypes";
import { packCompany } from "./viewWire";

// Always rank the member's permission-checked rows before slicing. No
// unscoped total or identities from other members travel in a cursor.
export function rolePage(view: View, query: string, after = "") {
  const me = view.me!;
  const q = new URLSearchParams(query);
  const filters = decodeFilters(q.get("f") ?? "");
  const sort = HIRE_SORTS.find(s => s.key === q.get("sort"))?.key ?? "newest";
  const chips = (q.get("chips") ?? "").split(",").filter((c): c is HireChip => c === "rate" || c === "fresh" || c === "icp");
  const hc = hireCounts(rowsFor("engagements", deriveAll(view.companies)), filters, me);
  const scope = q.get("scope") === "all" || !namedFn(me.function) ? hc.all : hc.mine;
  const rows = sortRoles(chipRows(scope, chips, { ways: null, me }), sort, me);
  const from = after ? rows.findIndex(r => r.key === after) + 1 : 0;
  const slice = rows.slice(from, from + ROLE_PAGE_SIZE);
  const ids = new Set(slice.map(r => r.i.c.id));
  const page: RolePage = { query, keys: slice.map(r => r.key), more: from + slice.length < rows.length };
  return { page, ids, reset: !!after && !from };
}

export function roleAnswer(view: View, query: string, after: string) {
  const { page, ids, reset } = rolePage(view, query, after);
  return { page, reset, member: view.me!.id, companies: view.companies.filter(c => ids.has(c.id)).map(packCompany) };
}
