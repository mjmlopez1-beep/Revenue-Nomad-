import { readHiringFeed } from "./table";
import { deriveAll, isDemandRole, oneRolePerOpening, rowsFor } from "@/app/post/model";
import type { Cell } from "./tableTypes";
const value = (cell?:Cell) => cell?.s === "value" ? cell.v : null;

export async function feedAnswer(token:string, after:string) {
  const data = await readHiringFeed(token,after);
  if (!data) return null;
  const visible = rowsFor("engagements",deriveAll(data.records)).filter(r=>r.e && isDemandRole(r.e));
  const allowed = new Map(oneRolePerOpening(visible).map(r=>[r.key,r]));
  const items = [];
  for (const key of data.page.rows) {
    const row = allowed.get(key.id);
    // Ambiguous records (including duplicate listings) use the canonical workspace.
    if (!row?.e || row.i.c.id !== key.company) return null;
    const e = row.e, c = row.i.c;
    items.push({ id:e.id, company:c.id, title:value(e.cells.role) || "Fractional role",
      label:c.hidden ? c.shownName || value(c.cells.industry) || "Company details" : c.name,
      locked:c.hidden, fn:value(e.cells.function), date:e.posted || e.opened || null,
      location:value(c.cells.hq), rate:e.cells.rate?.s === "locked" ? "Rate posted" : value(e.cells.rate) });
  }
  return {member:data.member,items,more:data.page.more};
}
