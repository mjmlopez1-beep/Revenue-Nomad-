"use client";

import { useEffect, useState } from "react";
import { unpackCompany } from "@/lib/viewWire";
import type { CompanyRec } from "@/lib/tableTypes";
import { CardList } from "../Cards";
import { ListLoading } from "../loadState";
import { deriveAll, rowsFor, type CoInfo, type Row } from "../model";
import { useApp } from "../shell/pages";
import type { RolePage } from "./roleQuery";

function ordered(page: RolePage, infos: CoInfo[]) {
  const rows = new Map(rowsFor("engagements", infos).map(r => [r.key, r]));
  return page.keys.map(k => rows.get(k)).filter((r): r is Row => !!r);
}

// Keyed by the full query so a changed sort or filter abandons the old list.
// The full view takes over with the same selection and number of visible rows.
type Results = { rows: Row[]; more: boolean };
export function RoleResults({ query, onLimit, restored, onOpen }: {
  query: string; onLimit: (n: number) => void; restored?: Results; onOpen: (row: Row, data: Results) => void;
}) {
  const c = useApp();
  const [data, setData] = useState(() => {
    if (restored) return restored;
    if (c.rolePage?.query !== query) return null;
    const rows = ordered(c.rolePage, c.infos);
    return rows.length === c.rolePage.keys.length ? { rows, more: c.rolePage.more } : null;
  });
  const [request, setRequest] = useState<{ after: string } | null>(() => data ? null : { after: "" });
  const [failed, setFailed] = useState(false);
  const last = data?.rows.at(-1)?.key ?? "";
  const id = c.me.id;
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let active = true;
    const params = new URLSearchParams({ rolePage: query, after: request.after });
    if (new URLSearchParams(location.search).get("as") === "member") params.set("as", "member");
    fetch("/api/table?" + params, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw Error();
        const j: { member: string; page: RolePage; companies: CompanyRec[]; reset: boolean } = await response.json();
        if (!active) return;
        if (j.member !== id || j.page.query !== query) throw Error();
        const next = ordered(j.page, deriveAll(j.companies.map(unpackCompany)));
        if (next.length !== j.page.keys.length || (!next.length && j.page.more)) throw Error();
        const prev = j.reset ? [] : data?.rows ?? [];
        const seen = new Set(prev.map(r => r.key));
        const rows = prev.concat(next.filter(r => !seen.has(r.key)));
        setData({ rows, more: j.page.more });
        onLimit(Math.max(50, rows.length));
      })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { clearTimeout(timer); if (active) setRequest(null); });
    return () => { active = false; clearTimeout(timer); controller.abort(); };
    // The request captures the preceding rows. Their replacement must not start another fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, id, query]);

  return <div className="hn-results" aria-busy={!!request}>
    {data && (data.rows.length
      ? <CardList type="engagements" rows={data.rows} me={c.me} tab="hiring" onOpen={row => onOpen(row, data)} />
      : <p role="status">No open roles match this view. Try another function or remove a filter.</p>)}
    {!data && request && <ListLoading line="Loading open roles" />}
    {failed && <p role="alert">We couldn’t load these roles. Your filters are still in place.</p>}
    {(failed || data?.more) && <button className="btn wb-more" type="button" disabled={!!request}
      onClick={() => { setFailed(false); setRequest({ after: last }); }}>
      {request ? "Loading roles…" : failed ? "Try again" : "Show more roles"}
    </button>}
    {c.fullFailed && <button type="button" className="btn" onClick={c.fullFailed}>Retry full workspace</button>}
  </div>;
}
