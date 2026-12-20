import { useEffect } from "react";
import type { FirstResult } from "./ui/shared";
import type { Cell } from "@/lib/tableTypes";

const value = (cell?: Cell) => cell?.s === "value" ? cell.v : null;

// Only the signed-in response, in the server's exact order. Do not import
// the workspace model, derive a second ranking or infer locked identities.
export function startRoles({ first, view }: FirstResult) {
  const me = view.me;
  const keys = first?.rolePage?.keys;
  if (!me?.onboarded || !me.ui2 || !me.ui3 || me.admin || !keys?.length) return [];
  const rows = new Map(view.companies.flatMap(c => c.engagements.map(e => [e.id, { c, e }] as const)));
  if (!keys.every(key => rows.has(key))) return [];
  return keys.map(key => {
    const { c, e } = rows.get(key)!;
    const fn = value(e.cells.function);
    const title = value(e.cells.role) || (fn && fn !== "Other" ? "Fractional " + fn : "A fractional role");
    const company = c.hidden ? c.shownName || value(c.cells.industry) || "Company details" : c.name;
    return { key, title, company, id: c.id };
  });
}

export function HiringStart({ rows }: { rows: ReturnType<typeof startRoles> }) {
  useEffect(() => { performance.mark("merlin:role-links"); }, []);
  return (
    <main className="role-start">
      <style>{`
        .role-start{margin:auto;max-width:62rem;padding:clamp(20px,4vw,56px);color:#073f2f}
        .role-start h1{margin:0 0 8px;font-size:clamp(28px,4vw,42px)}
        .role-start p{font-size:14px;margin:0 0 20px;color:#52675e}
        .role-start a{display:grid;grid-template-columns:1fr auto;align-items:center;gap:4px 16px;padding:14px 8px;border-top:1px solid #dce6e0;color:inherit;text-decoration:none;overflow-wrap:anywhere}
        .role-start a:hover,.role-start a:focus-visible{background:#ebf8ef}
        .role-start small{grid-column:1;color:#52675e;font-size:14px}
        .role-start span{grid-column:2;grid-row:1/3;font-size:20px}
      `}</style>
      <h1>Hiring Now</h1>
      <p role="status">Open a company now. Filters and role details are loading.</p>
      {rows.map(r => (
        <a key={r.key} href={"?c=" + encodeURIComponent(r.id)}>
          <strong>{r.title}</strong><small>{r.company}</small><span aria-hidden>→</span>
        </a>
      ))}
    </main>
  );
}
